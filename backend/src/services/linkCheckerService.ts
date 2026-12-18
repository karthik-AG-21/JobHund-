import { env } from "../config/env.js";
import { type IJob, Job } from "../models/Job.js";
import {
  assertSafeExternalUrl,
  classifyHttpResult,
  type DnsLookupFn,
  type LinkStatus,
} from "./linkValidation.js";

const LINK_CHECK_TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 5;
const CONCURRENCY = 4;
const PER_DOMAIN_DELAY_MS = 450;
const BROKEN_CONFIRM_THRESHOLD = 2;
const NETWORK_FAILURE_DAYS_THRESHOLD = 3;

const REALISTIC_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export interface SingleLinkProbeResult {
  outcome: LinkStatus | "network_error";
  httpStatus: number | null;
  finalUrl: string;
  isTransientFailure: boolean;
  isNetworkError: boolean;
  reason: string;
}

export interface ProbeOptions {
  allowLocalhostForTest?: boolean;
  dnsLookupFn?: DnsLookupFn;
  timeoutMs?: number;
}

async function fetchHop(
  url: string,
  method: "HEAD" | "GET",
  timeoutMs: number,
  useRange: boolean
): Promise<Response> {
  const headers: Record<string, string> = {
    "User-Agent": REALISTIC_USER_AGENT,
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
  };
  if (method === "GET" && useRange) {
    headers.Range = "bytes=0-16383";
  }

  return fetch(url, {
    method,
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function followRedirectsWithSsrf(
  startUrl: string,
  initialMethod: "HEAD" | "GET",
  options?: ProbeOptions
): Promise<{ response: Response; finalUrl: string }> {
  const timeoutMs = options?.timeoutMs ?? LINK_CHECK_TIMEOUT_MS;
  let currentUrl = startUrl;
  let hops = 0;

  while (true) {
    await assertSafeExternalUrl(currentUrl, {
      allowLocalhostForTest: options?.allowLocalhostForTest,
      dnsLookupFn: options?.dnsLookupFn,
    });

    const response = await fetchHop(
      currentUrl,
      initialMethod,
      timeoutMs,
      initialMethod === "GET"
    );

    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.get("location")
    ) {
      if (hops >= MAX_REDIRECTS) {
        return { response, finalUrl: currentUrl };
      }
      const nextLoc = response.headers.get("location")!;
      currentUrl = new URL(nextLoc, currentUrl).toString();
      hops += 1;
      continue;
    }

    return { response, finalUrl: currentUrl };
  }
}

export async function probeJobUrl(
  rawUrl: string,
  options?: ProbeOptions
): Promise<SingleLinkProbeResult> {
  try {
    await assertSafeExternalUrl(rawUrl, {
      allowLocalhostForTest: options?.allowLocalhostForTest,
      dnsLookupFn: options?.dnsLookupFn,
    });
  } catch (err) {
    return {
      outcome: "broken",
      httpStatus: null,
      finalUrl: rawUrl,
      isTransientFailure: false,
      isNetworkError: false,
      reason: err instanceof Error ? err.message : "Invalid or unsafe URL",
    };
  }

  try {
    let { response, finalUrl } = await followRedirectsWithSsrf(
      rawUrl,
      "HEAD",
      options
    );

    // Fall back to GET with Range if HEAD is rejected/unsupported/errors
    if (
      response.status === 405 ||
      response.status === 501 ||
      response.status === 400 ||
      response.status === 403
    ) {
      try {
        const getResult = await followRedirectsWithSsrf(rawUrl, "GET", options);
        response = getResult.response;
        finalUrl = getResult.finalUrl;
      } catch {
        // Keep HEAD result if GET fallback throws
      }
    }

    let bodySnippet = "";
    if (response.status >= 200 && response.status < 300) {
      // If HEAD succeeded with 2xx, also peek with GET Range when checking expiry text is needed,
      // or read body if this was already a GET.
      if (response.body) {
        try {
          const text = await response.text();
          bodySnippet = text.slice(0, 16384);
        } catch {
          // Ignore body read error
        }
      }
    }

    const classified = classifyHttpResult({
      httpStatus: response.status,
      initialUrl: rawUrl,
      finalUrl,
      bodySnippet,
    });

    return {
      outcome: classified.status,
      httpStatus: response.status,
      finalUrl,
      isTransientFailure: classified.isTransientFailure,
      isNetworkError: false,
      reason: classified.reason,
    };
  } catch (err) {
    // HEAD might fail at socket/method level on some servers — retry once with GET Range
    try {
      const getResult = await followRedirectsWithSsrf(rawUrl, "GET", options);
      let bodySnippet = "";
      try {
        bodySnippet = (await getResult.response.text()).slice(0, 16384);
      } catch {
        // Ignore
      }
      const classified = classifyHttpResult({
        httpStatus: getResult.response.status,
        initialUrl: rawUrl,
        finalUrl: getResult.finalUrl,
        bodySnippet,
      });
      return {
        outcome: classified.status,
        httpStatus: getResult.response.status,
        finalUrl: getResult.finalUrl,
        isTransientFailure: classified.isTransientFailure,
        isNetworkError: false,
        reason: classified.reason,
      };
    } catch (fallbackErr) {
      const message =
        fallbackErr instanceof Error
          ? fallbackErr.message
          : err instanceof Error
            ? err.message
            : "Network error";
      return {
        outcome: "network_error",
        httpStatus: null,
        finalUrl: rawUrl,
        isTransientFailure: true,
        isNetworkError: true,
        reason: message,
      };
    }
  }
}

/**
 * Pure state-transition helper so repeated confirmed failures never mark a job broken/expired
 * after a single failure, and network/timeout errors count only across distinct days.
 */
export function computeNextJobLinkState(params: {
  currentStatus: LinkStatus;
  currentFailures: number;
  lastFailureDate: string | null;
  probe: SingleLinkProbeResult;
  now?: Date;
}): {
  linkStatus: LinkStatus;
  checkFailures: number;
  lastFailureDate: string | null;
  lastCheckedAt: Date;
  finalUrl: string | null;
  httpStatus: number | null;
} {
  const now = params.now ?? new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const { probe } = params;

  if (
    probe.outcome === "ok" ||
    probe.outcome === "redirected" ||
    probe.outcome === "blocked"
  ) {
    return {
      linkStatus: probe.outcome,
      checkFailures: 0,
      lastFailureDate: null,
      lastCheckedAt: now,
      finalUrl: probe.finalUrl,
      httpStatus: probe.httpStatus,
    };
  }

  if (probe.isNetworkError || probe.isTransientFailure) {
    const isNewDay = params.lastFailureDate !== todayIso;
    const nextFailures = isNewDay ? params.currentFailures + 1 : Math.max(1, params.currentFailures);
    const nextStatus: LinkStatus =
      nextFailures >= NETWORK_FAILURE_DAYS_THRESHOLD
        ? "broken"
        : params.currentStatus === "broken" || params.currentStatus === "expired"
          ? params.currentStatus
          : "unchecked";

    return {
      linkStatus: nextStatus,
      checkFailures: nextFailures,
      lastFailureDate: todayIso,
      lastCheckedAt: now,
      finalUrl: probe.finalUrl,
      httpStatus: probe.httpStatus,
    };
  }

  // Confirmed 404/410 ("broken") or confirmed expired page/redirect ("expired")
  const nextFailures = params.currentFailures + 1;
  const targetTerminal: LinkStatus =
    probe.outcome === "expired" ? "expired" : "broken";

  const nextStatus: LinkStatus =
    nextFailures >= BROKEN_CONFIRM_THRESHOLD
      ? targetTerminal
      : params.currentStatus === "broken" || params.currentStatus === "expired"
        ? params.currentStatus
        : "unchecked";

  return {
    linkStatus: nextStatus,
    checkFailures: nextFailures,
    lastFailureDate: todayIso,
    lastCheckedAt: now,
    finalUrl: probe.finalUrl,
    httpStatus: probe.httpStatus,
  };
}

export interface LinkCheckBatchSummary {
  checked: number;
  ok: number;
  blocked: number;
  broken: number;
  expired: number;
  redirected: number;
  unchecked: number;
  dryRun: boolean;
}

export async function runLinkCheckerBatch(options?: {
  jobIds?: string[];
  limit?: number;
  onlyStale?: boolean;
  dryRun?: boolean;
  probeOptions?: ProbeOptions;
}): Promise<LinkCheckBatchSummary> {
  const limit = Math.max(1, options?.limit ?? env.LINK_CHECK_DAILY_LIMIT);
  const dryRun = Boolean(options?.dryRun);
  const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);

  let query: Record<string, unknown>;
  if (options?.jobIds && options.jobIds.length > 0) {
    query = { _id: { $in: options.jobIds } };
  } else if (options?.onlyStale) {
    query = {
      isActive: true,
      $or: [
        { linkStatus: "unchecked" },
        { lastCheckedAt: null },
        { lastCheckedAt: { $lte: threeDaysAgo } },
      ],
    };
  } else {
    query = { isActive: true };
  }

  const jobs = await Job.find(query)
    .sort({ lastCheckedAt: 1, postedDate: -1 })
    .limit(limit)
    .select("_id applyUrl originalUrl linkStatus checkFailures lastFailureDate lastCheckedAt")
    .lean<
      Array<
        Pick<
          IJob,
          | "_id"
          | "applyUrl"
          | "originalUrl"
          | "linkStatus"
          | "checkFailures"
          | "lastFailureDate"
          | "lastCheckedAt"
        >
      >
    >();

  const summary: LinkCheckBatchSummary = {
    checked: 0,
    ok: 0,
    blocked: 0,
    broken: 0,
    expired: 0,
    redirected: 0,
    unchecked: 0,
    dryRun,
  };

  if (jobs.length === 0) {
    return summary;
  }

  const domainLastHit = new Map<string, number>();

  async function processOne(job: (typeof jobs)[number]) {
    const targetUrl = job.applyUrl || job.originalUrl;
    let domain = "unknown";
    try {
      domain = new URL(targetUrl).hostname.toLowerCase();
    } catch {
      // Ignore
    }

    const lastHit = domainLastHit.get(domain) ?? 0;
    const waitMs = lastHit + PER_DOMAIN_DELAY_MS - Date.now();
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    domainLastHit.set(domain, Date.now());

    const probe = await probeJobUrl(targetUrl, options?.probeOptions);
    const nextState = computeNextJobLinkState({
      currentStatus: job.linkStatus,
      currentFailures: job.checkFailures ?? 0,
      lastFailureDate: job.lastFailureDate ?? null,
      probe,
    });

    summary.checked += 1;
    summary[nextState.linkStatus] += 1;

    if (!dryRun) {
      await Job.updateOne(
        { _id: job._id },
        {
          $set: {
            linkStatus: nextState.linkStatus,
            checkFailures: nextState.checkFailures,
            lastFailureDate: nextState.lastFailureDate,
            lastCheckedAt: nextState.lastCheckedAt,
            finalUrl: nextState.finalUrl,
            httpStatus: nextState.httpStatus,
          },
        }
      );
    }
  }

  for (let i = 0; i < jobs.length; i += CONCURRENCY) {
    const chunk = jobs.slice(i, i + CONCURRENCY);
    await Promise.all(chunk.map((job) => processOne(job)));
  }

  console.info(
    `[link-checker] Checked ${summary.checked} links (dryRun=${dryRun}): ok=${summary.ok}, redirected=${summary.redirected}, blocked=${summary.blocked}, broken=${summary.broken}, expired=${summary.expired}, unchecked=${summary.unchecked}`
  );

  return summary;
}
