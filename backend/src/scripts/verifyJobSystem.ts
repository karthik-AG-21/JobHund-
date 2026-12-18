import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectDatabase } from "../config/db.js";
import { Job } from "../models/Job.js";
import { PushSubscription } from "../models/PushSubscription.js";
import { SyncLog, ProviderState } from "../models/SyncLog.js";
import { User } from "../models/User.js";
import { runJobSync } from "../services/jobSyncService.js";
import { sendNewJobsPushNotification, type PushSendFn } from "../services/pushService.js";
import {
  arbeitnowProvider,
  greenhouseProvider,
  infoparkProvider,
  leverProvider,
  remotiveProvider,
} from "../services/providers/index.js";
import type { JobProvider } from "../services/providers/types.js";
import { createApp } from "../app.js";
import { signAuthJwt } from "../utils/tokens.js";
import { env } from "../config/env.js";
import { safeErrorName } from "../utils/safeErrorName.js";

async function runTests() {
  console.log("1. Connecting to MongoDB...");
  await connectDatabase();

  // Ensure indexes are built (including compound unique index { source: 1, externalId: 1 })
  await Job.syncIndexes();
  const indexes = await Job.collection.indexes();
  const hasCompoundUnique = indexes.some(
    (idx) => idx.unique === true && idx.key?.source === 1 && idx.key?.externalId === 1
  );
  const hasDedupeKeyUnique = indexes.some(
    (idx) => idx.unique === true && idx.key?.dedupeKey === 1
  );
  const hasApplyUrlUnique = indexes.some(
    (idx) => idx.unique === true && idx.key?.normalizedApplyUrl === 1
  );
  assert.equal(hasCompoundUnique, true, "Missing unique compound index { source: 1, externalId: 1 }");
  assert.equal(hasDedupeKeyUnique, true, "Missing unique index { dedupeKey: 1 }");
  assert.equal(hasApplyUrlUnique, true, "Missing unique index { normalizedApplyUrl: 1 }");
  console.log("   PASS: Unique indexes verified.");

  // 2. Test live fetch & normalization of all 5 providers
  console.log("2. Testing all 5 live providers...");
  const liveProviders: JobProvider[] = [
    infoparkProvider,
    arbeitnowProvider,
    greenhouseProvider,
    remotiveProvider,
    leverProvider,
  ];
  for (const provider of liveProviders) {
    const items = await provider.fetchJobs();
    assert.ok(items.length > 0, `${provider.source} returned 0 normalized jobs`);
    const sample = items[0];
    assert.ok(sample.title && sample.externalId && sample.applyUrl, `${provider.source} missing required fields`);
    console.log(`   PASS: ${provider.source} -> ${items.length} jobs (sample: "${sample.title.slice(0, 50)}")`);
  }

  // 3. Run real sync (Run 1) and verify duplicate prevention (Run 2)
  console.log("3. Testing full sync + duplicate prevention on second run...");
  const run1 = await runJobSync({ trigger: "cli", skipPush: true });
  assert.equal(run1.status, "success", `Expected run1 success, got ${run1.status}`);
  assert.ok(run1.totals.fetched > 0, "Expected fetched > 0");
  console.log(
    `   Run 1: fetched=${run1.totals.fetched}, inserted=${run1.totals.inserted}, updated=${run1.totals.updated}, failed=${run1.totals.failed}`
  );

  const countAfterRun1 = await Job.countDocuments();
  const run2 = await runJobSync({ trigger: "cli", skipPush: true });
  assert.equal(run2.status, "success", `Expected run2 success, got ${run2.status}`);
  assert.equal(run2.totals.inserted, 0, `Expected 0 new inserts on immediate re-sync, got ${run2.totals.inserted}`);
  const countAfterRun2 = await Job.countDocuments();
  assert.equal(countAfterRun2, countAfterRun1, "Job count changed after duplicate sync run");
  console.log("   PASS: Zero duplicate jobs inserted on second sync run.");

  // 4. Test partial API failure isolation + new-job detection + push notification & 410 cleanup
  console.log("4. Testing partial provider failure, new-job detection, and Web Push 410 cleanup...");
  const uniqueTestId = `test-job-${Date.now()}`;
  const failingProvider: JobProvider = {
    source: "infopark",
    async fetchJobs() {
      throw new Error("Simulated network timeout");
    },
  };
  const newJobProvider: JobProvider = {
    source: "lever",
    async fetchJobs() {
      return [
        {
          title: "Junior QA Automation Engineer (0-2 Yrs)",
          company: "JobHund QA",
          description: "Temporary verification job for freshers",
          location: "Remote",
          workMode: "remote",
          employmentType: "Full-time",
          category: "Engineering",
          skills: ["TypeScript"],
          source: "lever",
          externalId: uniqueTestId,
          applyUrl: `https://example.com/jobs/test-${uniqueTestId}`,
          publishedAt: new Date(),
          isActive: true,
        },
      ];
    },
  };

  // Spy on push delivery without modifying production broadcast logic
  const sentPayloads: Array<{ endpoint: string; payload: string }> = [];
  const mockSendNotification = (async (sub, payload) => {
    sentPayloads.push({ endpoint: sub.endpoint, payload: String(payload) });
    if (sub.endpoint.includes("expired-endpoint")) {
      const err = new Error("Gone") as Error & { statusCode: number };
      err.statusCode = 410;
      throw err;
    }
    return { statusCode: 201, body: "", headers: {} };
  }) as PushSendFn;

  // Clean any leftover dummy test subscriptions from aborted previous runs
  await PushSubscription.deleteMany({ endpoint: { $regex: /^https:\/\/push\.example\.test\// } });
  const existingActiveSubs = await PushSubscription.countDocuments({ isActive: true });

  const dummyUserId = new mongoose.Types.ObjectId();
  await PushSubscription.create([
    {
      userId: dummyUserId,
      endpoint: `https://push.example.test/valid-${Date.now()}`,
      keys: { p256dh: "B".repeat(32), auth: "A".repeat(16) },
      isActive: true,
    },
    {
      userId: dummyUserId,
      endpoint: `https://push.example.test/expired-endpoint-${Date.now()}`,
      keys: { p256dh: "C".repeat(32), auth: "D".repeat(16) },
      isActive: true,
    },
  ]);

  try {
    const partialRun = await runJobSync({
      trigger: "manual",
      providers: [failingProvider, newJobProvider],
      sendNotificationFn: mockSendNotification,
    });
    assert.equal(partialRun.status, "partial", `Expected partial status, got ${partialRun.status}`);
    assert.equal(partialRun.totals.inserted, 1, "Expected 1 new job inserted");
    assert.equal(partialRun.notificationSent, true, "Expected push notification to be sent");
    assert.equal(
      sentPayloads.length,
      existingActiveSubs + 2,
      `Expected ${existingActiveSubs + 2} push attempts (existing ${existingActiveSubs} + 2 test)`
    );
    const dummyPayloads = sentPayloads.filter((p) =>
      p.endpoint.startsWith("https://push.example.test/")
    );
    assert.equal(dummyPayloads.length, 2, "Expected 2 dummy test push attempts");
    const parsedPush = JSON.parse(dummyPayloads[0].payload);
    assert.ok(parsedPush.title.includes("New Jobs Available"), "Unexpected push title");
    assert.ok(parsedPush.body.includes("1 new job"), "Unexpected push body");

    const remainingSubs = await PushSubscription.countDocuments({ userId: dummyUserId });
    assert.equal(remainingSubs, 1, "Expired 410 subscription should have been deleted");

    // Verify no push sent when 0 new jobs are added
    const noNewPush = await sendNewJobsPushNotification(0, {
      sendNotificationFn: mockSendNotification,
    });
    assert.equal(noNewPush.attempted, 0, "Should not send push when 0 new jobs");
    console.log("   PASS: Partial failure isolated, 1 summarized push sent, 410 subscription removed.");
  } finally {
    await Job.deleteOne({ source: "lever", externalId: uniqueTestId });
    await PushSubscription.deleteMany({ userId: dummyUserId });
  }

  // 5. Test HTTP API endpoints (Auth, Admin guard, Jobs pagination)
  console.log("5. Testing Express API routes (auth, admin guard, pagination)...");
  const app = createApp();
  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const normalUser = await User.create({
    fullName: "Test Normal User",
    email: `test-user-${Date.now()}@example.com`,
    passwordHash: "hash_not_used",
    role: "user",
    isVerified: true,
    verifiedAt: new Date(),
  });
  const adminUser = await User.create({
    fullName: "Test Admin User",
    email: `test-admin-${Date.now()}@example.com`,
    passwordHash: "hash_not_used",
    role: "admin",
    isVerified: true,
    verifiedAt: new Date(),
  });

  const userCookie = `${env.COOKIE_NAME}=${signAuthJwt({ sub: normalUser._id.toString(), tokenVersion: 0 })}`;
  const adminCookie = `${env.COOKIE_NAME}=${signAuthJwt({ sub: adminUser._id.toString(), tokenVersion: 0 })}`;

  try {
    const unauthJobs = await fetch(`${baseUrl}/api/jobs`);
    assert.equal(unauthJobs.status, 401, "Unauthenticated /api/jobs must return 401");

    const authJobs = await fetch(`${baseUrl}/api/jobs?page=1&limit=5`, {
      headers: { cookie: userCookie },
    });
    assert.equal(authJobs.status, 200, "Authenticated /api/jobs should return 200");
    const authJobsJson = (await authJobs.json()) as {
      jobs: Array<{ id: string; category: string; fresherFriendly: boolean }>;
      pagination: { limit: number; total: number };
      facets: {
        categories: Array<{ name: string; count: number }>;
        locations: string[];
        employmentTypes: string[];
        experienceOptions: Array<{ value: string; label: string; count: number }>;
      };
    };
    assert.equal(authJobsJson.jobs.length, 5, "Expected 5 jobs on page 1");
    assert.ok(authJobsJson.pagination.total > 20, "Expected centralized fresher IT jobs in DB");
    assert.ok(authJobsJson.jobs.every((j) => j.fresherFriendly === true), "All returned jobs must be fresherFriendly");
    assert.ok(authJobsJson.facets.categories.length > 0, "Expected IT category facets with counts");
    assert.ok(
      authJobsJson.facets.categories.every((c) => c.count > 0),
      "All returned category facets must have count > 0"
    );
    assert.ok(authJobsJson.facets.locations.length > 0, "Expected location facets from IT jobs");
    assert.ok(authJobsJson.facets.employmentTypes.length > 0, "Expected employmentType facets from IT jobs");
    assert.ok(authJobsJson.facets.experienceOptions.length > 0, "Expected experience options from IT jobs");

    const jobDetailRes = await fetch(`${baseUrl}/api/jobs/${authJobsJson.jobs[0].id}`, {
      headers: { cookie: userCookie },
    });
    assert.equal(jobDetailRes.status, 200, "Job detail should return 200");

    const userSyncStatus = await fetch(`${baseUrl}/api/jobs/sync/status`, {
      headers: { cookie: userCookie },
    });
    assert.equal(userSyncStatus.status, 403, "Non-admin /api/jobs/sync/status must return 403");

    const userManualSync = await fetch(`${baseUrl}/api/jobs/sync`, {
      method: "POST",
      headers: { cookie: userCookie },
    });
    assert.equal(userManualSync.status, 403, "Non-admin POST /api/jobs/sync must return 403");

    const adminSyncStatus = await fetch(`${baseUrl}/api/jobs/sync/status`, {
      headers: { cookie: adminCookie },
    });
    assert.equal(adminSyncStatus.status, 200, "Admin /api/jobs/sync/status should return 200");

    const notifStatus = await fetch(`${baseUrl}/api/notifications/status`, {
      headers: { cookie: userCookie },
    });
    assert.equal(notifStatus.status, 200, "Notification status should return 200");
    const notifJson = (await notifStatus.json()) as { pushAvailable: boolean; vapidPublicKey: string };
    assert.equal(notifJson.pushAvailable, true, "Expected VAPID pushAvailable=true");
    assert.ok(notifJson.vapidPublicKey.length > 20, "Expected VAPID public key");

    const badSub = await fetch(`${baseUrl}/api/notifications/subscribe`, {
      method: "POST",
      headers: { cookie: userCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: "http://insecure.example/sub", keys: {} }),
    });
    assert.equal(badSub.status, 400, "Invalid subscription should return 400");

    console.log("   PASS: All API authorization, pagination, validation, and admin checks passed.");
  } finally {
    server.close();
    await User.deleteMany({ _id: { $in: [normalUser._id, adminUser._id] } });
    // Restore clean ProviderState from latest real run if needed
    await SyncLog.deleteMany({ trigger: "manual", "totals.fetched": { $lte: 1 } });
    await ProviderState.findOneAndUpdate(
      { source: "infopark" },
      { $set: { lastStatus: "success", lastError: null } }
    );
  }

  console.log("\nALL VERIFICATION TESTS PASSED.");
}

runTests()
  .catch((err) => {
    console.error("VERIFICATION FAILED:", safeErrorName(err));
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
  });
