import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";

export async function checkPolling(page, site, hits, baseline) {
  const count = () =>
    hits.filter(([path]) => path === "/api/notifications/unread-count").length;
  await page.clock.install();
  await page.goto(site + "/jobs");
  await page.getByText("Recommended for you").waitFor();
  await pause(300);
  const visible = async (state) => {
    await page.evaluate((value) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
    await pause(250);
  };
  async function minute() {
    await page.clock.fastForward(61000);
    await pause(250);
  }
  const counts = [count()];
  await minute();
  await minute();
  counts.push(count());
  await visible("hidden");
  for (let i = 0; i < 5; i++) await minute();
  counts.push(count());
  await visible("visible");
  counts.push(count());
  await minute();
  counts.push(count());
  console.log(
    "Unread cumulative: initial, +2 visible, +5 hidden, resume, +1 visible",
    counts,
  );
  if (baseline) return;
  assert.deepEqual(counts, [1, 3, 3, 4, 5]);
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("jobhund-read", {detail: 2}));
  });
  await page.getByRole("button",{name:"Notifications (2 unread)"}).waitFor();
  assert.equal(count(),5);
  let lists=0;
  await page.route("**/api/notifications?*", route=>{
    lists++;
    return route.fulfill({json:{success:true,notifications:[],unreadCount:lists}});
  });
  await page.getByRole("button",{name:"Notifications (2 unread)"}).click();
  await page.getByText("No notifications yet").waitFor();
  await visible("hidden");
  await minute();
  await visible("visible");
  assert.equal(lists,2);
  assert.equal(count(),5);
  await minute();
  assert.equal(count(),6);
  console.log("Read count reuse, dropdown refresh and single timer passed");
}

export async function checkFlows(page, site, session, user, replies) {
  const context = page.context();
  const cookie = async () =>
    (await context.cookies(site)).find((c) => c.name === "jobhund_token");
  const go = (path) => page.goto(site + path);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const submit = () => page.locator("form button[type=submit]").click();
  const mockInbox = [];
  let verified = false;
  const prefs = {
    frequency: "daily",
    locations: [],
    categories: [],
    keywords: [],
    workModes: [],
    experienceTiers: [],
    email: false,
    inApp: true,
  };
  const job = replies["/api/jobs"].jobs[0];
  const app = {
    jobId: job.id,
    job,
    status: "saved",
    updatedAt: new Date().toISOString(),
    statusHistory: [],
  };
  await context.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== site) return route.abort();
    const method = route.request().method();
    const body = route.request().postDataJSON();
    const reply = (fields) =>
      route.fulfill({ json: { success: true, ...fields } });
    switch (url.pathname) {
      case "/api/auth/register":
        mockInbox.push({
          email: body.email,
          path: "/verify-email?token=fixture",
        });
        return reply({ email: body.email });
      case "/api/auth/me":
        if (!(await cookie()))
          return route.fulfill({ status: 401, json: { success: false } });
        return reply({ user });
      case "/api/auth/verify-email":
      case "/api/auth/login":
        if (body.token === "fixture") verified = true;
        if (!verified)
          return route.fulfill({ status: 403, json: { success: false } });
        return route.fulfill({
          headers: {
            "Set-Cookie":
              "jobhund_token=fixture; Path=/; HttpOnly; SameSite=Lax",
          },
          json: { success: true, user },
        });
      case "/api/auth/logout":
        return route.fulfill({
          headers: {
            "Set-Cookie": "jobhund_token=; Path=/; HttpOnly; Max-Age=0",
          },
          json: { success: true },
        });
      case "/api/jobs": {
        const data = replies["/api/jobs"];
        const term = url.searchParams.get("search") || "";
        return reply({
          ...data,
          jobs: data.jobs.filter((j) => j.title.includes(term)),
        });
      }
      case "/api/notifications/preferences":
        if (method === "PUT") Object.assign(prefs, body);
        return reply({ preferences: prefs });
      case "/api/applications":
        return reply({
          applications: [app],
          stats: {
            totalTracked: 1,
            appliedThisWeek: 0,
            interviews: 0,
            offers: 0,
          },
        });
      case "/api/applications/" + job.id:
        Object.assign(app, body);
        return reply({ application: app });
      default:
        return route.fallback();
    }
  });
  session.status = 503;
  const blocked = await go("/jobs?mode=remote");
  assert.equal(blocked.status(), 503);
  await page.getByText(/check your session/).waitFor();
  assert.equal(await page.locator("article").count(), 0);
  assert.ok((await cookie())?.httpOnly);
  session.status = 200;
  await page.getByRole("link", { name: "Try again" }).click();
  await page.waitForURL(site + "/jobs?mode=remote");
  await page.getByRole("searchbox", { name: "Search jobs" }).waitFor();
  session.status = 401;
  await go("/jobs");
  await page.waitForURL(site + "/login?next=**");
  assert.equal(await cookie(), undefined);
  session.status = 200;
  console.log("outage, cookie retention, recovery and expiry passed");
  await go("/signup");
  await page.locator("#signup-fullname").fill(user.fullName);
  await page.locator("#signup-email").fill("student@example.com");
  await page.locator("#signup-password").fill("DemoStudent!742");
  await page.locator("#signup-confirm-password").fill("DemoStudent!742");
  await submit();
  await page.getByText("Verify your email", { exact: true }).waitFor();
  assert.equal(mockInbox.length, 1);
  assert.equal(mockInbox[0].email, "student@example.com");
  await go(mockInbox[0].path);
  await page.waitForURL(site + "/jobs");
  assert.ok((await cookie())?.httpOnly);
  await button("Log out").click();
  await page.waitForURL(site + "/login");
  assert.equal(await cookie(), undefined);
  await page.locator("#login-email").fill("student@example.com");
  await page.locator("#login-password").fill("DemoStudent!742");
  await submit();
  await page.waitForURL(site + "/jobs");
  console.log("mock registration, verification, logout and login passed");
  const cards = page.locator("article a[aria-label^='View Developer']");
  await cards.nth(11).waitFor();
  await page
    .getByRole("searchbox", { name: "Search jobs" })
    .fill("Developer 12");
  await cards.nth(1).waitFor({ state: "detached" });
  await cards.first().waitFor();
  assert.match(await cards.first().innerText(), /Developer 12/);
  await go("/notifications/settings");
  const freq = page.locator("select").first();
  await freq.selectOption("weekly");
  await button("Save Preferences").click();
  await page.getByText("Notification preferences saved.").waitFor();
  await page.reload();
  await page.waitForFunction(
    () => document.querySelector("select")?.value === "weekly",
  );
  await go("/tracker");
  const applied = page.getByLabel("Applied column");
  await page.getByTitle("Drag to move").first().dragTo(applied, { steps: 12 });
  await page.getByText("Moved to Applied").waitFor();
  await page.reload();
  await applied.getByText(job.title).waitFor();
  console.log(
    "jobs filter, notification preferences, Tracker move and reload passed",
  );
}
