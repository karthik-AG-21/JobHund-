import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { connectDatabase } from "../config/db.js";
import { env } from "../config/env.js";
import { Job } from "../models/Job.js";
import {
  Notification,
  NotificationPreference,
  NotifiedJob,
} from "../models/Notification.js";
import { User } from "../models/User.js";
import type { DigestEmailJobItem } from "../services/mailer.js";
import {
  computeNextJobLinkState,
  probeJobUrl,
} from "../services/linkCheckerService.js";
import { notifyUsersForNewJobs } from "../services/userNotificationService.js";
import { safeErrorName } from "../utils/safeErrorName.js";
import { signAuthJwt } from "../utils/tokens.js";

async function runTests() {
  await connectDatabase();
  await Promise.all([
    Job.syncIndexes(),
    Notification.syncIndexes(),
    NotificationPreference.syncIndexes(),
    NotifiedJob.syncIndexes(),
  ]);

  const suffix = Date.now();
  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  // 1. Mock HTTP server for link validation integration test (200, 404, 410, 403, redirect, timeout)
  const mockServer = http.createServer((req, res) => {
    if (req.url === "/ok") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<html><body><h1>Software Developer</h1><p>Apply now</p></body></html>");
    } else if (req.url === "/not-found") {
      res.writeHead(404);
      res.end("Not Found");
    } else if (req.url === "/gone") {
      res.writeHead(410);
      res.end("Gone");
    } else if (req.url === "/forbidden") {
      res.writeHead(403);
      res.end("Forbidden");
    } else if (req.url === "/redirect") {
      res.writeHead(302, { Location: "/jobs/target-posting" });
      res.end();
    } else if (req.url === "/jobs/target-posting") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<html><body>Target job posting details</body></html>");
    } else if (req.url === "/slow") {
      // Never respond within 600ms test timeout
      setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200);
          res.end("Too late");
        }
      }, 2000);
    } else {
      res.writeHead(404);
      res.end();
    }
  });

  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", resolve));
  const mockPort = (mockServer.address() as { port: number }).port;
  const mockOrigin = `http://127.0.0.1:${mockPort}`;

  const matchingUser = await User.create({
    fullName: "Matching Student",
    email: `match-${suffix}@example.com`,
    passwordHash: "hash",
    role: "user",
    skills: ["React", "TypeScript"],
    isVerified: true,
    verifiedAt: new Date(),
  });

  const nonMatchingUser = await User.create({
    fullName: "NonMatching Student",
    email: `nomatch-${suffix}@example.com`,
    passwordHash: "hash",
    role: "user",
    skills: ["Java"],
    isVerified: true,
    verifiedAt: new Date(),
  });

  const adminUser = await User.create({
    fullName: "Admin Tester",
    email: `admin-notif-${suffix}@example.com`,
    passwordHash: "hash",
    role: "admin",
    skills: ["React"],
    isVerified: true,
    verifiedAt: new Date(),
  });

  await NotificationPreference.create([
    {
      userId: matchingUser._id,
      inApp: true,
      email: true,
      frequency: "instant",
      categories: ["Web Development"],
      locations: [],
      workModes: ["remote"],
      keywords: ["React"],
      experienceTiers: ["fresher"],
    },
    {
      userId: nonMatchingUser._id,
      inApp: true,
      email: true,
      frequency: "instant",
      categories: ["Cybersecurity"],
      locations: ["Antarctica"],
      workModes: ["onsite"],
      keywords: ["Rust"],
      experienceTiers: ["fresher"],
    },
  ]);

  const newJob = await Job.create({
    title: "Junior React Developer (0-1 Yrs)",
    company: "TestCorp",
    description: "Build React apps with TypeScript and Next.js for fresher engineers. ".repeat(6),
    rawDescription: "Build React apps with TypeScript and Next.js for fresher engineers. ".repeat(6),
    descriptionQuality: "full",
    hasRealDescription: true,
    location: "Remote",
    workMode: "remote",
    experienceTier: "fresher",
    minExperience: 0,
    maxExperience: 1,
    fresherFriendly: true,
    category: "Web Development",
    skills: ["React", "TypeScript"],
    source: "lever",
    externalId: `notif-new-${suffix}`,
    applyUrl: `${mockOrigin}/ok`,
    originalUrl: `${mockOrigin}/ok`,
    applyLinkSpecific: true,
    dedupeKey: `junior react developer 0 1 yrs|testcorp|remote-${suffix}`,
    normalizedApplyUrl: `${mockOrigin}/ok?s=${suffix}`,
    postedDate: new Date(),
    fetchedAt: new Date(),
    isActive: true,
  });

  const oldJob = await Job.create({
    title: "Junior React Old Job",
    company: "OldCorp",
    description: "Old React job posted weeks ago that was not newly inserted.",
    rawDescription: null,
    descriptionQuality: "minimal",
    hasRealDescription: false,
    location: "Remote",
    workMode: "remote",
    experienceTier: "fresher",
    minExperience: 0,
    maxExperience: 1,
    fresherFriendly: true,
    category: "Web Development",
    skills: ["React"],
    source: "lever",
    externalId: `notif-old-${suffix}`,
    applyUrl: `${mockOrigin}/ok?old=${suffix}`,
    originalUrl: `${mockOrigin}/ok?old=${suffix}`,
    applyLinkSpecific: true,
    dedupeKey: `junior react old job|oldcorp|remote-${suffix}`,
    normalizedApplyUrl: `${mockOrigin}/ok?old=${suffix}`,
    postedDate: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
    fetchedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
    isActive: true,
  });

  const matchCookie = `${env.COOKIE_NAME}=${signAuthJwt({ sub: matchingUser._id.toString(), tokenVersion: 0 })}`;
  const nonMatchCookie = `${env.COOKIE_NAME}=${signAuthJwt({ sub: nonMatchingUser._id.toString(), tokenVersion: 0 })}`;
  const adminCookie = `${env.COOKIE_NAME}=${signAuthJwt({ sub: adminUser._id.toString(), tokenVersion: 0 })}`;

  try {
    console.log("1. Testing mock HTTP server link probes...");
    const probeOpts = { allowLocalhostForTest: true, timeoutMs: 600 };

    const pOk = await probeJobUrl(`${mockOrigin}/ok`, probeOpts);
    assert.equal(pOk.outcome, "ok");

    const p403 = await probeJobUrl(`${mockOrigin}/forbidden`, probeOpts);
    assert.equal(p403.outcome, "blocked");

    const p404 = await probeJobUrl(`${mockOrigin}/not-found`, probeOpts);
    assert.equal(p404.outcome, "broken");

    const p410 = await probeJobUrl(`${mockOrigin}/gone`, probeOpts);
    assert.equal(p410.outcome, "broken");

    const pRedir = await probeJobUrl(`${mockOrigin}/redirect`, probeOpts);
    assert.equal(pRedir.outcome, "redirected");
    assert.ok(pRedir.finalUrl.endsWith("/jobs/target-posting"));

    const pSlow = await probeJobUrl(`${mockOrigin}/slow`, probeOpts);
    assert.equal(pSlow.outcome, "network_error");
    assert.equal(pSlow.isNetworkError, true);

    // Timeout failure counts across 3 distinct days before marking broken
    const d1 = computeNextJobLinkState({
      currentStatus: "unchecked",
      currentFailures: 0,
      lastFailureDate: null,
      probe: pSlow,
      now: new Date("2026-12-18T10:00:00Z"),
    });
    const sameDay = computeNextJobLinkState({
      currentStatus: d1.linkStatus,
      currentFailures: d1.checkFailures,
      lastFailureDate: d1.lastFailureDate,
      probe: pSlow,
      now: new Date("2026-12-18T14:00:00Z"),
    });
    assert.equal(sameDay.checkFailures, 1);
    const d2 = computeNextJobLinkState({
      currentStatus: sameDay.linkStatus,
      currentFailures: sameDay.checkFailures,
      lastFailureDate: sameDay.lastFailureDate,
      probe: pSlow,
      now: new Date("2026-12-19T10:00:00Z"),
    });
    assert.equal(d2.checkFailures, 2);
    assert.equal(d2.linkStatus, "unchecked");
    const d3 = computeNextJobLinkState({
      currentStatus: d2.linkStatus,
      currentFailures: d2.checkFailures,
      lastFailureDate: d2.lastFailureDate,
      probe: pSlow,
      now: new Date("2026-12-20T10:00:00Z"),
    });
    assert.equal(d3.checkFailures, 3);
    assert.equal(d3.linkStatus, "broken");
    console.log("   PASS: Mock server probes & multi-day timeout confirmation verified.");

    console.log("2. Testing new-job notification matching, dedupe, and unread counts...");
    let sentEmails = 0;
    let lastUnsubUrl = "";
    const mockMailer = async (params: {
      to: string;
      fullName: string;
      frequencyLabel: string;
      jobs: DigestEmailJobItem[];
      viewAllUrl: string;
      unsubscribeUrl: string;
    }) => {
      sentEmails += 1;
      if (params.to === matchingUser.email) lastUnsubUrl = params.unsubscribeUrl;
    };

    // Pass ONLY newly inserted job ID (oldJob is NOT in insertedIds)
    const dispatch1 = await notifyUsersForNewJobs([newJob._id], null, {
      sendEmailFn: mockMailer,
    });
    assert.ok(dispatch1.notificationsCreated >= 1);
    assert.ok(sentEmails >= 1);

    // Matching user got 1 grouped notification; non-matching got 0; oldJob was never notified
    const matchNotifs = await Notification.find({ userId: matchingUser._id }).lean();
    assert.equal(matchNotifs.length, 1);
    assert.equal(matchNotifs[0].jobIds.length, 1);
    assert.equal(matchNotifs[0].jobIds[0].toString(), newJob._id.toString());

    const nonMatchNotifs = await Notification.find({ userId: nonMatchingUser._id }).lean();
    assert.equal(nonMatchNotifs.length, 0);

    // Repeat notification run with same job -> 0 created, duplicate skipped
    const dispatch2 = await notifyUsersForNewJobs([newJob._id], null, {
      sendEmailFn: mockMailer,
    });
    assert.equal(dispatch2.notificationsCreated, 0);
    assert.ok(dispatch2.duplicatesSkipped >= 1);

    // Unread count API -> 1, then mark read -> 0
    const unread1 = await fetch(`${baseUrl}/api/notifications/unread-count`, {
      headers: { cookie: matchCookie },
    });
    assert.equal(((await unread1.json()) as { unreadCount: number }).unreadCount, 1);

    const markRes = await fetch(
      `${baseUrl}/api/notifications/${matchNotifs[0]._id.toString()}/read`,
      { method: "PATCH", headers: { cookie: matchCookie } }
    );
    assert.equal(markRes.status, 200);
    assert.equal(((await markRes.json()) as { unreadCount: number }).unreadCount, 0);

    // Unsubscribe link disables email preference publicly
    const unsubPath = new URL(lastUnsubUrl);
    const unsubRes = await fetch(`${baseUrl}${unsubPath.pathname}${unsubPath.search}`, {
      headers: { Accept: "application/json" },
    });
    assert.equal(unsubRes.status, 200);
    const updatedPref = await NotificationPreference.findOne({
      userId: matchingUser._id,
    }).lean();
    assert.equal(updatedPref?.email, false);

    // Simulate import route: non-admin rejected (403), admin succeeds with 3 fake jobs
    const nonAdminSim = await fetch(`${baseUrl}/api/jobs/simulate-import`, {
      method: "POST",
      headers: { cookie: nonMatchCookie },
    });
    assert.equal(nonAdminSim.status, 403);

    const adminSim = await fetch(`${baseUrl}/api/jobs/simulate-import`, {
      method: "POST",
      headers: { cookie: adminCookie },
    });
    assert.equal(adminSim.status, 200);
    const simJson = (await adminSim.json()) as {
      summary: { inserted: number; notificationsCreated: number };
    };
    assert.equal(simJson.summary.inserted, 3);
    assert.ok(simJson.summary.notificationsCreated >= 1);

    // Clean up simulated jobs created by adminSim
    await Job.deleteMany({
      externalId: { $regex: /^sim-(?:react|node|qa)-/ },
    });

    console.log("   PASS: Notification matching, duplicate skip, unread count, unsubscribe, and simulate-import verified.");
  } finally {
    server.close();
    mockServer.close();
    await Promise.all([
      Notification.deleteMany({
        userId: { $in: [matchingUser._id, nonMatchingUser._id, adminUser._id] },
      }),
      NotificationPreference.deleteMany({
        userId: { $in: [matchingUser._id, nonMatchingUser._id, adminUser._id] },
      }),
      NotifiedJob.deleteMany({
        userId: { $in: [matchingUser._id, nonMatchingUser._id, adminUser._id] },
      }),
      Job.deleteMany({ _id: { $in: [newJob._id, oldJob._id] } }),
      User.deleteMany({
        _id: { $in: [matchingUser._id, nonMatchingUser._id, adminUser._id] },
      }),
    ]);
  }

  console.log("ALL NOTIFICATION & LINK CHECKER INTEGRATION TESTS PASSED.");
}

runTests()
  .catch((err) => {
    console.error("INTEGRATION TESTS FAILED:", safeErrorName(err));
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await mongoose.disconnect();
    } catch (err) {
      console.error("Failed to disconnect after notification tests:", safeErrorName(err));
      process.exitCode = 1;
    }
  });
