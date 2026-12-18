import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { setTimeout as pause } from "node:timers/promises";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const user = {
  id: "test",
  fullName: "Test Student",
  email: "test@example.com",
  role: "user",
  skills: [],
  isVerified: true,
};
const applications = ["React Engineer", "Designer"].map((title, i) => ({
  jobId: String(i),
  status: "saved",
  statusHistory: [],
  updatedAt: new Date().toISOString(),
  notes: i ? "" : "Call   tomorrow",
  job: {
    title,
    company: i ? "Studio" : "Acme",
    location: i ? "Delhi" : "New York",
    workMode: "remote",
  },
}));
let fail = false,
  moves = 0;
const api = createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  res.setHeader("Access-Control-Allow-Methods", "GET,PATCH,OPTIONS");
  res.setHeader("Content-Type", "application/json");
  if (req.method === "OPTIONS") {
    res.end();
    return;
  }
  if (!req.headers.cookie?.includes("jobhund_token=tracker-test")) {
    res.writeHead(401);
    res.end();
    return;
  }
  const reply = () =>
    res.end(
      JSON.stringify({
        success: true,
        user,
        applications,
        application: applications[0],
        stats: {
          totalTracked: 2,
          interviews: 0,
          offers: 0,
          appliedThisWeek: 0,
        },
        unreadCount: 0,
        notifications: [],
      }),
    );
  if (req.method === "PATCH") {
    moves++;
    if (fail) {
      res.statusCode = 409;
      res.end(JSON.stringify({ message: "Forced rollback" }));
      return;
    }
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      applications[0].status = JSON.parse(body).status;
      reply();
    });
  } else reply();
});
await new Promise((resolve) => api.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:3196";
const backend = "http://127.0.0.1:" + api.address().port;
const dev = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "dev", "-H", "127.0.0.1", "-p", "3196"],
  {
    env: {
      ...process.env,
      TRACKER_BROWSER_TEST: "1",
      BACKEND_URL: backend,
      NEXT_PUBLIC_API_URL: backend,
    },
    stdio: "inherit",
  },
);
let browser;
try {
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1500, height: 1050 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (["error", "warning"].includes(m.type())) {
      console.log(m.text());
      errors.push(m.text());
    }
  });
  await page
    .context()
    .addCookies([
      { url: origin, name: "jobhund_token", value: "tracker-test" },
    ]);
  for (let i = 0; i < 100; i++) {
    if (dev.exitCode !== null) throw Error("Next.js dev server exited");
    if (await fetch(origin + "/login").catch(() => null)) break;
    await pause(200);
  }
  await page.goto(origin + "/tracker");
  const input = page.getByPlaceholder(
    "Search saved jobs by title, company or location",
  );
  const saved = page.locator('[aria-label="Saved column"]');
  const applied = page.locator('[aria-label="Applied column"]');
  const grip = page.getByTitle("Drag to move").first();
  await grip.waitFor();
  for (const q of ["react", "ACME", " new   YORK ", "call tomorrow"]) {
    await input.fill(q);
    await saved
      .locator("mark")
      .filter({ hasText: q.trim().replace(/\s+/g, " ") })
      .first()
      .waitFor({ timeout: 4000 });
    assert.match(await saved.innerText(), /1 of 2/);
    assert.equal(
      (await saved.locator("mark").first().innerText()).toLowerCase(),
      q.trim().replace(/\s+/g, " ").toLowerCase(),
    );
  }
  await page.goto(page.url());
  await grip.waitFor();
  assert.equal(await input.inputValue(), "call tomorrow");
  await saved.getByText("React Engineer").click();
  await page.getByLabel("Close details panel").click();
  await grip.dragTo(input, { steps: 12 });
  assert.equal(moves, 0);
  await saved.getByText("React Engineer").dragTo(applied);
  assert.equal(moves, 0);
  await grip.focus();
  for (const key of ["Space", "ArrowRight", "Space"]) {
    await page.keyboard.press(key);
    await pause(300);
  }
  assert.equal(moves, 1);
  assert.match(await applied.innerText(), /1 of 1/);
  await page.getByText("Undo", { exact: true }).click();
  await saved.getByText("React Engineer").waitFor();
  assert.equal(moves, 2);
  await input.fill("nothing should match");
  await page.getByText("Clear search", { exact: true }).click();
  await saved.getByText("Designer").waitFor();
  await input.fill("Acme");
  await saved.locator("mark").waitFor();
  assert.deepEqual(errors, []);
  fail = true;
  await grip.dragTo(applied, { steps: 12 });
  await page.getByText("Forced rollback").waitFor({ timeout: 5000 });
  assert.match(await saved.innerText(), /1 of 2/);
  assert.equal(moves, 3);
  assert.deepEqual(
    errors.filter((e) => !e.includes("409")),
    [],
  );
  console.log("Tracker passed including intentional HTTP 409 rollback");
} finally {
  await browser?.close();
  dev.kill();
  api.close();
}
