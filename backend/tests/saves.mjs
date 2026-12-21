import assert from "node:assert/strict";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { delimiter, resolve } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import * as push from "web-push";
import { PDFDocument } from "pdf-lib";
import { chromium } from "playwright-core";

const rows = [];
async function check(name, test) {
  try {
    await test();
    rows.push({ name, status: "PASS" });
  } catch (e) {
    rows.push({ name, status: "FAIL" });
    console.error(name, e);
    process.exitCode = 1;
  }
}
const db = await MongoMemoryServer.create();
const origin = "http://127.0.0.1:3197";
const keys = push.generateVAPIDKeys();
Object.assign(process.env, {
  NODE_ENV: "test",
  MONGODB_URI: db.getUri("saves"),
  JWT_SECRET: randomUUID(),
  ADMIN_EMAILS: "",
  COOKIE_NAME: "jobhund_token",
  COOKIE_SAME_SITE: "lax",
  CRON_SECRET: randomUUID(),
  VAPID_PUBLIC_KEY: keys.publicKey,
  VAPID_PRIVATE_KEY: keys.privateKey,
  FRONTEND_URL: origin,
  BREVO_API_KEY: "test-brevo-key",
  BREVO_SENDER_EMAIL: "no-reply@example.com",
  BREVO_SENDER_NAME: "JobHund Test",
  SMTP_HOST: "test.invalid",
  SMTP_USER: "test",
  SMTP_PASS: "test",
  PUBLIC_APP_URL: origin,
});
const sent = [];
let mailFails = false;
let mailTimeout = false;
let lastMail;
let mailStatus = 201;
const fetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  if (url !== "https://api.brevo.com/v3/smtp/email") {
    return fetch(input, init);
  }
  if (mailTimeout) throw new DOMException("private token", "TimeoutError");
  if (mailFails) {
    throw new Error("smtp-password-must-not-be-exposed");
  }
  assert.equal(init.method, "POST");
  assert.equal(init.redirect, "error");
  assert.ok(init.signal instanceof AbortSignal);
  assert.equal(new Headers(init.headers).get("content-type"), "application/json");
  assert.equal(new Headers(init.headers).get("api-key"), process.env.BREVO_API_KEY);
  const payload = JSON.parse(init.body);
  assert.equal(payload.sender.email, process.env.BREVO_SENDER_EMAIL);
  assert.equal(payload.sender.name, process.env.BREVO_SENDER_NAME);
  assert.equal(typeof payload.htmlContent, "string");
  assert.equal(typeof payload.textContent, "string");
  lastMail = payload;
  sent.push(payload.textContent);
  return new Response(null, { status: mailStatus });
};
const { createApp } = await import("../dist/app.js");
const { hashToken, signAuthJwt } = await import("../dist/utils/tokens.js");
const { signUnsubscribeToken } =
  await import("../dist/services/userNotificationService.js");
const { getActiveProviders } =
  await import("../dist/services/providers/index.js");
for (const provider of getActiveProviders())
  provider.fetchJobs = async () => [];
const {
  User,
  Job,
  Application,
  AuthToken,
  Notification,
  NotificationPreference,
  PushSubscription,
  LinkReport,
  SyncLog,
  SyncLock,
} = mongoose.models;
let server, dev, browser;
try {
  await mongoose.connect(process.env.MONGODB_URI);
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const backend = "http://127.0.0.1:" + server.address().port;
  async function subtest(label, args, cwd = ".") {
    await check(label, async () => {
      const env = {
        ...process.env,
        NODE_PATH: [
          resolve(process.cwd(), cwd, "node_modules"),
          resolve(process.cwd(), "node_modules"),
          process.env.NODE_PATH,
        ]
          .filter(Boolean)
          .join(delimiter),
        MONGODB_URI: db.getUri("fixtures" + rows.length),
        VAPID_PUBLIC_KEY: "",
        VAPID_PRIVATE_KEY: "",
      };
      if (cwd !== ".") env.NODE_ENV = "development";
      const proc = spawn(process.execPath, args, {
        cwd,
        env,
        stdio: "inherit",
      });
      const [code] = await once(proc, "exit");
      assert.equal(code, 0);
    });
  }
  if (!process.argv.includes("--live-only")) {
    await subtest("unit tests", [
      "--test",
      "dist/scripts/profile.test.js",
      "dist/scripts/resume.test.js",
      "dist/scripts/testItFilterAndDedupe.js",
    ]);
    await subtest("application and resume isolation", [
      "dist/scripts/testFresherAndApplications.js",
    ]);
    await subtest("notifications and link integration", [
      "--import",
      "./tests/local-mail.mjs",
      "dist/scripts/testNotificationsAndLinks.js",
    ]);
    await subtest(
      "Tracker rollback in Edge",
      ["tests/tracker.mjs"],
      "../frontend",
    );
    await subtest("Resume retry in Edge", ["tests/resume.mjs"], "../frontend");
  }

  await check("Brevo templates, links and sanitized errors", async () => {
    const mailer = await import("../dist/services/mailer.js");
    const recipient = { to: "recipient@example.com", fullName: "A & B" };
    const verifyUrl = origin + "/verify-email?token=test&email=recipient";
    const resetUrl = origin + "/reset-password?token=reset";
    await mailer.sendVerificationEmail({ ...recipient, verifyUrl });
    assert.deepEqual(lastMail.to, [{ email: recipient.to, name: recipient.fullName }]);
    assert.ok(lastMail.textContent.includes(verifyUrl));
    assert.ok(lastMail.htmlContent.includes(verifyUrl.replace("&", "&amp;")));
    await mailer.sendPasswordResetEmail({ ...recipient, resetUrl });
    assert.ok(lastMail.textContent.includes(resetUrl));
    assert.ok(lastMail.htmlContent.includes(resetUrl));
    const jobUrl = origin + "/jobs/example";
    const viewAllUrl = origin + "/jobs";
    const unsubscribeUrl = origin + "/unsubscribe?token=unsubscribe";
    await mailer.sendJobDigestEmail({
      ...recipient, frequencyLabel: "Daily", viewAllUrl, unsubscribeUrl,
      jobs: [{ id: "example", title: "Developer", jobUrl }],
    });
    for (const url of [jobUrl, viewAllUrl, unsubscribeUrl]) {
      assert.ok(lastMail.textContent.includes(url));
      assert.ok(lastMail.htmlContent.includes(url));
    }
    const send = () => mailer.sendPasswordResetEmail({ ...recipient, resetUrl });
    try {
      mailTimeout = true;
      await assert.rejects(send, { name: "BrevoTimeoutError", message: "Brevo email delivery failed: Timeout" });
      mailTimeout = false;
      mailFails = true;
      await assert.rejects(send, { name: "BrevoNetworkError", message: "Brevo email delivery failed: Network" });
      mailFails = false;
      mailStatus = 401;
      await assert.rejects(send, { name: "BrevoHTTP401Error", message: "Brevo email request failed with status 401" });
    } finally {
      mailTimeout = false;
      mailFails = false;
      mailStatus = 201;
      sent.length = 0;
    }
  });

  const token = (u) =>
    "jobhund_token=" + signAuthJwt({ sub: u.id, tokenVersion: 0 });
  const student = (name, role = "user") =>
    User.create({
      fullName: name,
      email: name + "@example.com",
      passwordHash: "test",
      isVerified: true,
      role,
    });
  const a = await student("Alpha"),
    b = await student("Bravo"),
    admin = await student("Admin", "admin");
  const A = token(a),
    B = token(b),
    C = token(admin);
  async function api(method, path, body, cookie = A, expected = 200) {
    const multipart = body instanceof FormData;
    const res = await fetch(backend + "/api/" + path, {
      method,
      headers: {
        Accept: "application/json",
        ...(cookie ? { cookie } : {}),
        ...(cookie === "cron"
          ? { "x-cron-secret": process.env.CRON_SECRET }
          : {}),
        ...(!multipart ? { "Content-Type": "application/json" } : {}),
      },
      body: multipart ? body : JSON.stringify(body),
    });
    const text = await res.text();
    assert.ok(
      [expected].flat().includes(res.status),
      method +
        " " +
        path.split("?")[0] +
        " expected " +
        expected +
        " got " +
        res.status +
        " " +
        text.slice(0, 160),
    );
    const data = res.headers.get("content-type")?.includes("json")
      ? JSON.parse(text)
      : {};
    if (res.ok) assert.equal(data.success, true);
    return { ...data, cookie: res.headers.get("set-cookie") };
  }
  // Throw at the Mongo collection boundary after authentication and validation.
  async function failure(model, method, fn) {
    const collection = model.collection;
    const real = collection[method];
    assert.equal(typeof real, "function");
    let hit = false;
    collection[method] = async () => {
      hit = true;
      throw new Error(
        "Injected database failure: " + model.modelName + "." + method,
      );
    };
    try {
      await fn();
      assert.ok(hit);
    } finally {
      collection[method] = real;
    }
  }
  const password = "Example!Pass441";
  const credentials = { email: "new@example.com", password };
  const signup = {
    ...credentials,
    fullName: "New Student",
    confirmPassword: password,
  };
  const lastToken = () =>
    new URL(sent.at(-1).match(/https?:\/\/\S+/)[0]).searchParams.get("token");
  await check("signup / verification / resend / sessions / reset", async () => {
    const auth = (name, data, status = 200) =>
      api("POST", "auth/" + name, data, "", status);
    for (const name of [
      "register",
      "login",
      "verify-email",
      "resend-verification",
      "forgot-password",
      "reset-password",
    ])
      await auth(name, {}, 400);
    mailFails = true;
    const failedRegistration = await auth(
      "register",
      { ...signup, email: "mail-failure@example.com" },
      500,
    );
    assert.equal(
      failedRegistration.message,
      "Unable to send the verification email. Please try again later.",
    );
    assert.equal(
      await User.exists({ email: "mail-failure@example.com" }),
      null,
    );
    mailFails = false;
    mailStatus = 503;
    const failedResponse = await auth(
      "register",
      { ...signup, email: "mail-status-failure@example.com" },
      500,
    );
    assert.equal(
      failedResponse.message,
      "Unable to send the verification email. Please try again later.",
    );
    assert.equal(
      await User.exists({ email: "mail-status-failure@example.com" }),
      null,
    );
    mailStatus = 201;
    await failure(User, "insertOne", () => auth("register", signup, 500));
    await auth("register", signup, 201);
    const u = await User.findOne({ email: signup.email });
    assert.equal(u.isVerified, false);
    await auth("register", signup, 409);
    mailFails = true;
    const knownResend = await auth("resend-verification", { email: u.email });
    const unknownResend = await auth("resend-verification", {
      email: "missing@example.com",
    });
    assert.equal(knownResend.message, unknownResend.message);
    const knownReset = await auth("forgot-password", { email: u.email });
    const unknownReset = await auth("forgot-password", {
      email: "missing@example.com",
    });
    assert.equal(knownReset.message, unknownReset.message);
    mailFails = false;
    await failure(AuthToken, "updateMany", () =>
      auth("resend-verification", { email: u.email }, 200),
    );
    await auth("resend-verification", { email: u.email });
    const verify = { token: lastToken() };
    await failure(AuthToken, "findOneAndUpdate", () =>
      auth("verify-email", verify, 500),
    );
    await auth("verify-email", verify);
    assert.equal((await User.findById(u.id)).isVerified, true);
    await auth("verify-email", verify, 400);
    const expiredToken = randomUUID();
    await AuthToken.create({
      userId: u._id,
      type: "email_verification",
      tokenHash: hashToken(expiredToken),
      expiresAt: new Date(Date.now() - 60_000),
    });
    const expiredResponse = await auth(
      "verify-email",
      { token: expiredToken },
      400,
    );
    assert.equal(expiredResponse.code, "TOKEN_EXPIRED");
    await failure(User, "findOne", () => auth("login", credentials, 500));
    const session = (await auth("login", credentials)).cookie.split(";")[0];
    assert.equal(
      (await api("GET", "auth/me", undefined, session)).user.id,
      u.id,
    );
    let loginBlocked = false;
    for (let attempt = 0; attempt < 110 && !loginBlocked; attempt++) {
      const response = await fetch(backend + "/api/auth/login", {
        method: "POST",
        // Isolate the deliberate lockout from subsequent browser login checks.
        headers: { "Content-Type": "application/json", "X-Forwarded-For": "192.0.2.42" },
        body: JSON.stringify({
          email: "missing@example.com",
          password: "incorrect",
        }),
      });
      if (response.status === 429) {
        loginBlocked = true;
      } else {
        assert.equal(response.status, 401);
      }
    }
    assert.equal(loginBlocked, true);
    assert.equal((await api("GET", "auth/me", undefined, session)).user.id, u.id);
    assert.match(
      (await api("POST", "auth/logout", {}, session)).cookie,
      /jobhund_token=;/,
    );
    await failure(AuthToken, "updateMany", () =>
      auth("forgot-password", { email: u.email }, 200),
    );
    await auth("forgot-password", { email: u.email });
    const reset = {
      password: password + "2",
      confirmPassword: password + "2",
      token: lastToken(),
    };
    await failure(AuthToken, "findOneAndUpdate", () =>
      auth("reset-password", reset, 500),
    );
    await auth("reset-password", reset);
    assert.equal((await User.findById(u.id)).tokenVersion, 1);
    await api("GET", "auth/me", undefined, session, 401);
    const { default: bcrypt } = await import("bcryptjs");
    assert.ok(
      await bcrypt.compare(
        reset.password,
        (await User.findById(u.id).select("+passwordHash")).passwordHash,
      ),
    );
    assert.equal((await User.findById(b.id)).tokenVersion, 0);
  });
  const url = "https://example.invalid/junior-123";
  const job = await Job.create({
    title: "Junior React Developer",
    company: "TestCo",
    description: "React development",
    location: "Remote",
    workMode: "remote",
    minExperience: 0,
    maxExperience: 1,
    experienceTier: "fresher",
    fresherFriendly: true,
    category: "Software Development",
    skills: ["React"],
    source: "lever",
    externalId: "browser-check",
    applyUrl: url,
    originalUrl: url,
    dedupeKey: "browser-check",
    normalizedApplyUrl: url,
    postedDate: new Date(),
    fetchedAt: new Date(),
    isActive: true,
    linkStatus: "ok",
  });
  const jobId = job.id,
    application = () => Application.findOne({ userId: a.id, jobId });
  const profile = {
    fullName: "Alpha Student",
    headline: "Developer",
    skills: ["React", "CSS", "HTML"],
    experience: "Intern",
    projects: "App",
    education: "BSc",
    links: "https://example.com",
    primaryStack: "Frontend",
    secondaryStacks: ["Mobile"],
    targetRole: "Engineer",
    experienceLevel: "Fresher",
  };
  const doc = await PDFDocument.create();
  doc.addPage().drawText("Frontend developer with React and CSS");
  const bytes = await doc.save();
  const form = new FormData();
  form.append(
    "resume",
    new Blob([bytes], { type: "application/pdf" }),
    "cv.pdf",
  );
  const prefs = {
    email: false,
    inApp: true,
    frequency: "daily",
    locations: ["Delhi"],
    workModes: ["remote"],
    experienceTiers: ["entry"],
    categories: [],
    keywords: ["React"],
  };
  const endpoint = "https://example.invalid/push";
  const subscription = {
    endpoint,
    keys: { auth: "abcdefghijk", p256dh: "abcdefghijklmnopqrstuv" },
  };
  const notification = await Notification.create({
    userId: a.id,
    type: "system",
    title: "Hello",
    message: "Hello",
    link: "/jobs",
  });
  const other = await Notification.create({
    userId: b.id,
    type: "system",
    title: "Hello",
    message: "Hello",
    link: "/jobs",
  });
  const resume = "auth/profile/resume",
    appPath = "applications/" + jobId;
  async function route(method, path, body, bad, model, op, verify, cookie = A) {
    await check(method + " " + path.split("?")[0], async () => {
      const call = (who, status, data = body, target = path) =>
        api(method, target, data, who, status);
      await call("", 401);
      if (cookie !== A) await call(B, cookie === "cron" ? 401 : 403);
      if (typeof bad === "string") await call(cookie, 400, body, bad);
      else await call(cookie, 400, bad ?? { unexpected: true });
      const snapshot = () =>
        model.collection.find({}).sort({ _id: 1 }).toArray();
      const before = await snapshot();
      await failure(model, op, () => call(cookie, 500));
      assert.deepEqual(
        await snapshot(),
        before,
        "failed write modified collection",
      );

      const otherStudent = () =>
        model.collection
          .find(model === User ? { _id: b._id } : { userId: b._id })
          .sort({ _id: 1 })
          .toArray();
      const untouched = await otherStudent();
      const result = await call(cookie, [200, 201]);
      if (cookie === A)
        assert.deepEqual(
          await otherStudent(),
          untouched,
          "write affected another student",
        );
      await verify(result);
    });
  }
  await check("expired session vs database failure", async () => {
    await api("PATCH", "auth/profile", profile, "jobhund_token=expired", 401);
    await failure(User, "findOne", async () => {
      assert.equal(
        (await api("PATCH", "auth/profile", profile, A, 500)).cookie,
        null,
      );
    });
  });
  await route(
    "PATCH",
    "auth/profile",
    profile,
    { links: "javascript:x" },
    User,
    "findOneAndUpdate",
    async () => {
      const user = await User.findById(a.id).lean();
      for (const [k, v] of Object.entries(profile))
        assert.deepEqual(user[k], v);
      assert.equal((await User.findById(b.id)).headline, undefined);
      await api(
        "PATCH",
        "auth/profile",
        { userId: b.id, headline: "wrong" },
        A,
        400,
      );
    },
  );
  await route("POST", resume, form, {}, User, "updateOne", async () => {
    assert.equal((await User.findById(a.id)).resumeFile.name, "cv.pdf");
    await api("GET", resume, undefined, B, 404);
  });
  await route("POST", "jobs/visited", {}, null, User, "updateOne", async () =>
    assert.ok((await User.findById(a.id)).lastJobsVisitAt),
  );
  await route(
    "POST",
    "applications/view",
    { jobId },
    {},
    Application,
    "insertOne",
    async () => assert.ok((await application()).viewedAt),
  );
  await route(
    "POST",
    "applications/save",
    { jobId },
    {},
    Application,
    "updateOne",
    async () => {
      await Promise.all(
        [1, 2].map(() => api("POST", "applications/save", { jobId })),
      );
      assert.ok((await application()).savedAt);
      assert.equal(
        (await application()).statusHistory.filter((h) => h.status === "saved")
          .length,
        1,
      );
    },
  );
  await route(
    "POST",
    "applications/apply-click",
    { jobId },
    {},
    Application,
    "updateOne",
    async () => assert.equal((await application()).status, "apply_clicked"),
  );
  await route(
    "PATCH",
    appPath,
    { status: "applied", notes: "  Call back " },
    { notes: "x".repeat(4001) },
    Application,
    "updateOne",
    async () => {
      await api("PATCH", appPath, { status: "interview" });
      assert.equal((await application()).notes, "Call back");
      assert.equal((await application()).status, "interview");
      await api("PATCH", appPath, { notes: "Other" }, B, 201);
      assert.equal((await application()).notes, "Call back");
    },
  );
  await route(
    "DELETE",
    "applications/save",
    { jobId },
    {},
    Application,
    "updateOne",
    async () => {
      assert.equal((await application()).savedAt, null);
      assert.equal((await application()).status, "interview");
    },
  );
  await route(
    "DELETE",
    appPath,
    undefined,
    "applications/bad",
    Application,
    "findOneAndDelete",
    async () => {
      assert.equal(await application(), null);
      assert.ok(await Application.exists({ userId: b.id, jobId }));
    },
  );
  await route("DELETE", resume, undefined, null, User, "updateOne", async () =>
    assert.equal((await User.findById(a.id)).resumeFile, undefined),
  );
  await route(
    "PUT",
    "notifications/preferences",
    prefs,
    { frequency: "never" },
    NotificationPreference,
    "findOneAndUpdate",
    async () =>
      assert.equal(
        (await NotificationPreference.findOne({ userId: a.id })).frequency,
        "daily",
      ),
  );
  await check("frequency only preserves other preference fields", async () => {
    await api("PUT", "notifications/preferences", { frequency: "weekly" });
    const saved = await NotificationPreference.findOne({ userId: a.id });
    assert.deepEqual([...saved.keywords], ["React"]);
    assert.equal(saved.frequency, "weekly");
    assert.equal(saved.email, false);
  });
  await route(
    "PATCH",
    "notifications/" + notification.id + "/read",
    undefined,
    "notifications/bad/read",
    Notification,
    "findOneAndUpdate",
    async () => {
      assert.ok((await Notification.findById(notification.id)).readAt);
      await api(
        "PATCH",
        "notifications/" + other.id + "/read",
        undefined,
        A,
        404,
      );
      await Notification.updateOne({ _id: notification.id }, { readAt: null });
    },
  );
  await route(
    "PATCH",
    "notifications/read-all",
    undefined,
    null,
    Notification,
    "updateMany",
    async () => {
      assert.ok((await Notification.findById(notification.id)).readAt);
      assert.equal((await Notification.findById(other.id)).readAt, null);
    },
  );
  await route(
    "POST",
    "notifications/subscribe",
    subscription,
    {},
    PushSubscription,
    "findOneAndUpdate",
    async () => {
      await api("POST", "notifications/subscribe", subscription, B, 409);
      await api("DELETE", "notifications/subscribe", { endpoint }, B);
      assert.ok(await PushSubscription.exists({ userId: a.id, endpoint }));
    },
  );
  await route(
    "DELETE",
    "notifications/subscribe",
    { endpoint },
    { endpoint: "bad" },
    PushSubscription,
    "deleteMany",
    async () => assert.equal(await PushSubscription.exists({ endpoint }), null),
  );
  await check("signed email unsubscribe", async () => {
    const path =
      "notifications/unsubscribe?token=" + signUnsubscribeToken(a.id);
    await api("GET", path + "invalid", undefined, "", 400);
    await NotificationPreference.updateOne({ userId: a.id }, { email: true });
    await failure(NotificationPreference, "findOneAndUpdate", () =>
      api("GET", path, undefined, "", 500),
    );
    await api("GET", path, undefined, "");
    assert.equal(
      (await NotificationPreference.findOne({ userId: a.id })).email,
      false,
    );
  });
  await route(
    "POST",
    "jobs/" + jobId + "/report-broken",
    { reason: "Missing" },
    { reason: 123 },
    LinkReport,
    "findOneAndUpdate",
    async () =>
      assert.equal(await LinkReport.countDocuments({ userId: a.id, jobId }), 1),
  );
  await check("double submit of new bookmarks", async () => {
    await Promise.all(
      [1, 2, 3].map(() =>
        api("POST", "applications/save", { jobId }, A, [200, 201]),
      ),
    );
    assert.equal(await Application.countDocuments({ userId: a.id, jobId }), 1);
    await api("DELETE", "applications/save", { jobId });
    await api("DELETE", "applications/save", { jobId });
    assert.equal((await application()).status, "viewed");
  });
  await route(
    "POST",
    "jobs/admin/links/" + jobId + "/recheck",
    {},
    "jobs/admin/links/bad/recheck",
    Job,
    "updateOne",
    async () => assert.ok((await Job.findById(jobId)).lastCheckedAt),
    C,
  );
  for (const [name, who] of [
    ["sync", C],
    ["sync/cron", "cron"],
    ["simulate-import", C],
  ]) {
    await route(
      "POST",
      "jobs/" + name,
      {},
      null,
      SyncLock,
      "findOneAndUpdate",
      async (r) =>
        assert.ok(
          await SyncLog.exists({ _id: r.syncRun?._id ?? r.summary.runId }),
        ),
      who,
    );
  }
  // B is reserved for browser flows. Remove only our synthetic fixture.
  await Application.deleteOne({ userId: b.id, jobId });
  await Job.updateOne({ _id: jobId }, { linkStatus: "ok", checkFailures: 0 });
  await check("Playwright with live Express and MongoDB", async () => {
    const env = {
      ...process.env,
      NODE_ENV: "development",
      TRACKER_BROWSER_TEST: "1",
      BACKEND_URL: backend,
    };
    dev = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        "dev",
        "-H",
        "127.0.0.1",
        "-p",
        "3197",
      ],
      { cwd: "../frontend", env, stdio: "inherit" },
    );
    for (let i = 0; i < 100; i++) {
      if (dev.exitCode !== null) throw Error("Next dev exited");
      if (await fetch(origin + "/login").catch(() => null)) break;
      await pause(200);
    }
    browser = await chromium.launch({
      channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
      headless: true,
    });
    const context = await browser.newContext({
      viewport: { width: 1480, height: 1050 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") {
        errors.push(m.text());
        console.error(m.text());
      }
    });
    page.on("response", (r) => {
      if (r.status() >= 400)
        console.log("Response", r.status(), new URL(r.url()).pathname);
    });
    const { default: bcrypt } = await import("bcryptjs");
    await User.updateOne({ _id: b.id }, { passwordHash: await bcrypt.hash(password, 4) });
    await page.goto(origin + "/jobs");
    await page.waitForURL(origin + "/login?next=**");
    await page.locator("#login-email").fill(b.email);
    await page.locator("#login-password").fill(password);
    const loginResponse = page.waitForResponse(origin + "/api/auth/login");
    await page.locator('form button[type="submit"]').click();
    assert.equal((await loginResponse).status(), 200);
    await page.waitForURL(origin + "/jobs");
    const session = (await context.cookies(origin)).find(c => c.name === "jobhund_token");
    assert.ok(session?.httpOnly);
    assert.equal(session.path, "/");
    assert.equal((await page.reload()).status(), 200);
    assert.equal(page.url(), origin + "/jobs");
    const blocked = await context.request.post(origin + "/api/auth/logout", {
      headers: { Origin: "https://untrusted.invalid" },
    });
    assert.equal(blocked.status(), 403);
    assert.equal((await context.request.get(origin + "/api/auth/me")).status(), 200);
    const go = (path) => page.goto(origin + path);
    const click = (area, name) =>
      area.getByRole("button", { name, exact: true }).click();
    await go("/profile");
    const basic = page.locator("#basic");
    await click(basic, "Edit");
    await basic.locator("input").last().fill("Browser headline");
    await click(basic, "Save");
    await basic.getByText("Saved", { exact: true }).waitFor();
    await page.reload();
    await basic.getByText("Browser headline").waitFor();
    const section = page.locator("#resume");
    await click(section, "Upload");
    await section.locator('input[type="file"]').setInputFiles({
      name: "browser.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(bytes),
    });
    await click(section, "Save");
    await section.getByText("Resume uploaded").waitFor();
    await page.reload();
    await section.getByText("browser.pdf").waitFor();
    const cards = await page.context().newPage();
    cards.setDefaultTimeout(15000);
    cards.on("pageerror", (e) => errors.push(e.message));
    const list = origin + "/jobs?jobIds=" + jobId + "&mode=remote&from=alert";
    const detail = origin + "/jobs/" + jobId;
    const link = cards.getByRole("link", {
      name: "View " + job.title + " at " + job.company,
      exact: true,
    });
    const card = cards.locator("article").filter({ has: link });
    const position = { x: 10, y: 10 };
    let views = 0;
    cards.on("request", (r) => {
      if (
        r.method() === "POST" &&
        new URL(r.url()).pathname === "/api/applications/view"
      )
        views++;
    });
    await cards.setViewportSize({ width: 1280, height: 480 });
    await cards.goto(list);
    await link.waitFor();
    await link.scrollIntoViewIfNeeded();
    const title = await card.getByText(job.title, { exact: true }).boundingBox();
    assert.ok(title);
    const y = title.y + title.height / 2;
    await cards.mouse.move(title.x + 2, y);
    await cards.mouse.down();
    await cards.mouse.move(title.x + 80, y, { steps: 10 });
    await cards.mouse.up();
    assert.ok(await cards.evaluate(() => window.getSelection().toString().length));
    assert.equal(cards.url(), list);
    await cards.evaluate(() => window.getSelection().removeAllRanges());
    const popup = context.waitForEvent("page");
    await card.click({ position, modifiers: ["ControlOrMeta"] });
    const tab = await popup;
    await tab.waitForURL(detail);
    await tab.getByRole("button", { name: "Save", exact: true }).waitFor();
    await tab.close();
    assert.equal(cards.url(), list);
    assert.equal(views, 0);
    let expected = 0;
    for (const open of [
      () => card.click({ position }),
      () => card.getByText(job.title, { exact: true }).click(),
      () => card.getByRole("link", { name: "View", exact: true }).click(),
      () => link.press("Enter"),
    ]) {
      await card.evaluate((el) =>
        el.scrollIntoView({ block: "center", behavior: "instant" }),
      );
      const top = await cards.evaluate(() => window.scrollY);
      assert.ok(top > 0);
      const recorded = cards.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === "/api/applications/view" &&
          r.request().method() === "POST",
      );
      await open();
      await cards.waitForURL(detail);
      assert.ok((await recorded).ok());
      await cards.getByRole("button", { name: "Save", exact: true }).waitFor();
      assert.equal(views, ++expected);
      await cards.goBack();
      await link.waitFor();
      assert.equal(cards.url(), list);
      await cards.waitForFunction((y) => Math.abs(window.scrollY - y) < 2, top);
    }
    await click(card, "Save " + job.title);
    await click(card, "Unsave " + job.title);
    await card
      .getByRole("button", { name: "Save " + job.title, exact: true })
      .waitFor();
    await context.route("https://example.invalid/**", (route) =>
      route.fulfill({ status: 200, body: "Test employer application" }),
    );
    await card
      .getByRole("button", { name: /Apply|Visit careers page/ })
      .click();
    const gate = cards.getByRole("dialog");
    await gate.getByText("Complete 3 quick steps to apply").waitFor();
    await gate.getByLabel("Primary role").selectOption("Frontend");
    await gate.getByLabel("Primary role").waitFor({ state: "detached" });
    const skillInput = gate.getByRole("combobox", { name: "Add a skill" });
    await skillInput.fill("React");
    await gate.getByRole("option", { name: "React", exact: true }).click();
    await gate.getByRole("button", { name: "Remove React" }).waitFor();
    await gate.getByRole("status").getByText("Saved", { exact: true }).waitFor();
    await skillInput.fill("TypeScript");
    await skillInput.press("Enter");
    await gate.getByRole("button", { name: "Remove TypeScript" }).waitFor();
    await gate.getByRole("status").getByText("Saved", { exact: true }).waitFor();
    await skillInput.fill("CSS");
    await skillInput.press("Enter");
    await gate.getByRole("button", { name: "Remove CSS" }).waitFor();
    await gate.getByRole("status").getByText("Saved", { exact: true }).waitFor();
    await gate.getByText("3 of 3 complete").waitFor();
    const employerPage = cards.waitForEvent("popup");
    await gate.getByRole("button", { name: "Continue to apply" }).click();
    const employer = await employerPage;
    await employer.waitForURL(url);
    await employer.close();
    await gate.waitFor({ state: "hidden" });
    assert.equal(cards.url(), list);
    assert.equal(views, expected);
    await cards.close();
    await go("/jobs/" + jobId);
    await click(page, "Save");
    await page.getByText("Saved to Application Tracker").waitFor();
    await go("/tracker");
    await click(page, "Actions for " + job.title);
    await page.getByRole("menu").waitFor();
    assert.equal(page.url(), origin + "/tracker");
    assert.equal(await page.getByRole("dialog").count(), 0);
    await page.mouse.click(2, 2);
    const applied = page.locator('[aria-label="Applied column"]');
    await page
      .getByTitle("Drag to move")
      .first()
      .dragTo(applied, { steps: 12 });
    await page.getByText("Moved to Applied").waitFor();
    await page.reload();
    await applied.getByText(job.title).waitFor();
    await applied.getByText(job.title).click();
    await page.locator("textarea").fill("Follow up tomorrow");
    await click(page, "Save Notes");
    await page
      .getByRole("button", { name: "Notes saved", exact: true })
      .waitFor();
    await page.reload();
    await applied.getByText(job.title).click();
    assert.equal(
      await page.locator("textarea").inputValue(),
      "Follow up tomorrow",
    );
    await click(page, "Close details panel");
    await go("/notifications/settings");
    await page.locator("select").first().selectOption("weekly");
    await click(page, "Save Preferences");
    await page.getByText("Notification preferences saved.").waitFor();
    await page.reload();
    await page.locator("select").first().waitFor();
    assert.equal(await page.locator("select").first().inputValue(), "weekly");
    const logout = await context.request.post(origin + "/api/auth/logout", {
      headers: { Origin: origin },
    });
    assert.equal(logout.status(), 200);
    assert.ok(!(await context.cookies(origin)).some(c => c.name === "jobhund_token"));
    await page.goto(origin + "/jobs");
    await page.waitForURL(origin + "/login?next=**");
    assert.deepEqual(errors, []);
  });
} finally {
  await browser?.close();
  dev?.kill();
  server?.close();
  await mongoose.disconnect();
  await db.stop();
  console.table(rows);
}
