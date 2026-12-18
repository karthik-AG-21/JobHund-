// From frontend, run node tests/phase1a.mjs after a localhost production build.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { parseEnv } from "node:util";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { setTimeout as pause } from "node:timers/promises";
const { chromium } = createRequire(
  new URL("../../backend/package.json", import.meta.url),
)("playwright-core");
const baseline = process.argv.includes("--baseline");
const site = "http://127.0.0.1:3198";
const manifest = JSON.parse(readFileSync(".next/routes-manifest.json", "utf8"));
assert.equal(
  manifest.rewrites.afterFiles.find((r) => r.source === "/api/:path*")
    ?.destination,
  "http://localhost:5000/api/:path*",
);

for (const file of [
  ".env.production.local",
  ".env.local",
  ".env.production",
  ".env",
]) {
  if (existsSync(file))
    assertLocal(parseEnv(readFileSync(file, "utf8")).BACKEND_URL);
}
assertLocal(process.env.BACKEND_URL);
function assertLocal(backend) {
  assert.ok(
    !backend || backend === "http://localhost:5000",
    "Requires a loopback-only BACKEND_URL",
  );
}
const user = {
  id: "fixture",
  createdAt: "2026-01-01T00:00:00Z",
  fullName: "Demo Student",
  role: "user",
  email: "test@example.invalid",
  skills: ["React"],
  isVerified: true,
};
const jobs = Array.from({ length: 12 }, (_, i) => ({
  id: String(i + 1).padStart(24, "0"),
  title: "Developer " + (i + 1),
  company: "Demo",
  location: "Remote",
  skills: ["React"],
  source: "lever",
  workMode: "remote",
  experienceTier: "fresher",
  hasRealDescription: true,
  rawDescription: "React developer",
  postedDate: new Date().toISOString(),
  linkStatus: "ok",
  applyLinkSpecific: true,
}));
const profile = {
  profile: { ...user, primaryStack: "Frontend" },
  score: 80,
  required: [{ id: "resume", label: "Resume", complete: false }],
  completedRequired: 2,
  canApply: false,
  missing: [{ id: "resume", label: "Resume", required: true }],
  resumeSize: 0,
  levels: [],
  stacks: ["Frontend"],
  learn: [],
  recommendations: jobs
    .slice(0, 6)
    .map((j, i) => ({
      ...j,
      title: "Suggested " + i,
      exact: i < 3,
      missing: 0,
      reason: "Matches React",
    })),
};
const replies = {
  "/api/auth/profile": profile,
  "/api/jobs": {
    jobs,
    pagination: { page: 1, total: 12, limit: 12, totalPages: 1 },
    meta: {},
    facets: {
      sources: [],
      modes: [],
      locations: [],
      employmentTypes: [],
      categories: [],
      experienceOptions: [],
    },
  },
  "/api/applications/status": { statuses: {} },
  "/api/jobs/visited": {},
  "/api/notifications/preferences": { preferences: { frequency: "weekly" } },
  "/api/notifications/status": {
    pushAvailable: false,
    subscribed: false,
    subscriptionCount: 0,
  },
  "/api/notifications/unread-count": { unreadCount: 0 },
};
const reliability = process.argv.includes("--reliability");
const session = { status: 200 };
let auth = 0,
  revoked = false,
  child,
  browser;
const listeners = [],
  errors = [];
try {
  for (const host of ["127.0.0.1", "::1"]) {
    const mock = createServer(async (q, r) => {
      if (q.url !== "/api/auth/me" || q.method !== "GET") {
        errors.push("unexpected server route");
        r.writeHead(404);
        r.end();
        return;
      }
      auth++;
      await pause(100);
      r.setHeader("content-type", "application/json");
      r.statusCode = session.status;
      if (revoked || q.headers.cookie !== "jobhund_token=fixture")
        r.statusCode = 401;
      r.end(JSON.stringify({ success: r.statusCode === 200, user }));
    });
    mock.listen(5000, host);
    await once(mock, "listening");
    listeners.push(mock);
  }
  child = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      "3198",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  child.stderr.on("data", () => errors.push("Next stderr"));
  await new Promise((resolve, reject) => {
    child.once("exit", () => reject(Error("Next startup failed")));
    child.stdout.on("data", (d) => {
      if (d.toString().includes("Ready")) resolve();
    });
    setTimeout(() => reject(Error("Startup timeout")), 15000).unref();
  });
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const c = await browser.newContext({
    serviceWorkers: "block",
    viewport: { width: 1280, height: 720 },
  });
  const p = await c.newPage();
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => errors.push(e.name));
  let hits = [],
    failure = "";
  await c.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== site) return route.abort();
    if (!u.pathname.startsWith("/api/")) return route.continue();
    hits.push([u.pathname, Date.now()]);
    if (
      u.pathname === "/api/auth/profile" &&
      route.request().method() === "PATCH"
    ) {
      // Only mutate this synthetic in-memory fixture.
      profile.profile.headline = route.request().postDataJSON().headline;
      profile.recommendations = [];
      return route.fulfill({ json: { success: true, user } });
    }
    const data = replies[u.pathname];
    if (!data) {
      errors.push("unexpected client route " + u.pathname);
      return route.abort();
    }
    const fail = failure === u.pathname;
    await pause(100);
    return route.fulfill({
      status: fail ? 503 : 200,
      json: fail
        ? { success: false, message: "Fixture unavailable" }
        : { success: true, ...data },
    });
  });
  const gate = async () => {
    const res = await fetch(site + "/jobs", {
      redirect: "manual",
      headers: { cookie: "jobhund_token=fixture" },
    });
    await res.arrayBuffer();
    return res.status;
  };
  assert.equal(
    (await fetch(site + "/jobs", { redirect: "manual" })).status,
    307,
  );
  await c.addCookies([
    { url: site, name: "jobhund_token", value: "fixture", httpOnly: true },
  ]);
  const polling = process.argv.includes("--poll");
  if (reliability) {
    const { checkFlows } = await import("./phase1b.mjs");
    await checkFlows(p, site, session, user, replies);
    assert.deepEqual(errors, []);
  } else if (polling) {
    const { checkPolling } = await import("./phase1b.mjs");
    await checkPolling(p, site, hits, baseline);
    assert.deepEqual(errors, []);
  } else for (let i = 0; i < 4; i++)
    for (const path of ["/jobs", "/profile"]) {
      hits = [];
      auth = 0;
      const start = performance.now();
      await p.goto(site + path, { waitUntil: "domcontentloaded" });
      await p.waitForFunction(
        (j) =>
          document.querySelector(
            j ? "article a[aria-label^='View Developer']" : "#basic",
          ) && document.body.innerText.includes("Recommended for you"),
        path === "/jobs",
      );
      const ms = Math.round(performance.now() - start);
      await pause(2400);
      const profiles = hits.filter(([x]) => x === "/api/auth/profile");
      const preferences = hits.find(
        ([x]) => x === "/api/notifications/preferences",
      );
      console.log(
        i,
        path,
        ms,
        "ms",
        auth,
        "auth",
        profiles.length,
        "profile",
        hits.length,
        "client",
        hits.length + auth,
        "total",
        "prefs start gap",
        preferences ? preferences[1] - profiles[0][1] : "-",
      );
      if (i === 0) console.log(hits.map(([x]) => x).join(","));
      if (!baseline) {
        assert.equal(profiles.length, 1);
        assert.equal(auth, 2);
        if (preferences)
          assert.ok(Math.abs(preferences[1] - profiles[0][1]) < 90);
      }
    }
  if (!baseline && !polling && !reliability) {
    failure = "/api/auth/profile";
    await p.goto(site + "/jobs");
    await p.getByText("Fixture unavailable").waitFor();
    failure = "";
    await p.getByRole("button", { name: "Retry", exact: true }).click();
    await p.getByText("Profile 80% complete", { exact: false }).waitFor();
    await p.getByText("Similar roles", { exact: true }).waitFor();
    await p.getByLabel("Required to apply", { exact: true }).waitFor();
    failure = "/api/notifications/preferences";
    await p.goto(site + "/profile");
    await p.getByText("Fixture unavailable").waitFor();
    await p.locator("#basic").waitFor();
    failure = "";
    await p.reload();
    const basic = p.locator("#basic");
    await basic.getByRole("button", { name: "Edit", exact: true }).click();
    await basic.locator("input").last().fill("Updated headline");
    await basic.getByRole("button", { name: "Save", exact: true }).click();
    await basic.getByText("Updated headline").waitFor();
    await p.getByText("No verified matches yet.").waitFor();
    await p.goto(site + "/jobs");
    await p.getByText("No verified matches yet.").waitFor();
    revoked = true;
    assert.equal(await gate(), 307);
    revoked = false;
    assert.equal(await gate(), 200);
    assert.deepEqual(errors, []);
    console.log("regressions passed");
  }
} finally {
  await browser?.close();
  child?.kill();
  for (const mock of listeners) mock.close();
}
