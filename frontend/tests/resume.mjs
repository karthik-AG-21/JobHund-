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
  createdAt: "2026-01-01T00:00:00Z",
  skills: [],
  isVerified: true,
};
let uploaded = false,
  attempts = 0;
const api = createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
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
  if (req.method === "POST") {
    attempts++;
    req.resume();
    if (attempts === 1) {
      res.end(JSON.stringify({ success: false, message: "Please retry" }));
      return;
    }
    uploaded = true;
  }
  if (req.method === "DELETE") uploaded = false;
  res.end(
    JSON.stringify({
      success: true,
      user,
      preferences: { frequency: "daily" },
      profile: {
        fullName: user.fullName,
        skills: [],
        resume: uploaded ? "student.pdf" : "",
      },
      required: [
        { id: "resume", label: "Resume uploaded", complete: uploaded },
        { id: "stack", label: "Primary role selected", complete: false },
        { id: "skills", label: "At least 3 skills added", complete: false },
      ],
      completedRequired: uploaded ? 1 : 0,
      canApply: false,
      foundInResume: [],
      resumeSize: 12,
      missing: [
        ...(!uploaded
          ? [{ id: "resume", label: "Resume uploaded", required: true }]
          : []),
        { id: "stack", label: "Primary role selected", required: true },
        { id: "skills", label: "At least 3 skills added", required: true },
      ],
      score: (uploaded ? 20 : 0) + 5,
      recommendations: [],
      learn: [],
      stacks: [],
      levels: [],
      unreadCount: 0,
      notifications: [],
    }),
  );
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
  await page.goto(origin + "/profile");
  page.setDefaultTimeout(8000);
  const section = page.locator("#resume");
  const click = async (name) =>
    section.getByRole("button", { name, exact: true }).click();
  await click("Upload");
  const input = section.locator('input[type="file"]');
  assert.equal(await input.getAttribute("accept"), ".pdf,.doc,.docx");
  for (const [name, mimeType, buffer, message] of [
    [
      "a.txt",
      "text/plain",
      Buffer.from("text"),
      "Only PDF, DOC and DOCX files are allowed",
    ],
    [
      "a.pdf",
      "application/pdf",
      Buffer.alloc(0),
      "This file looks empty or damaged",
    ],
    [
      "a.pdf",
      "application/pdf",
      Buffer.alloc(5242881),
      "File is larger than 5 MB",
    ],
  ]) {
    await input.setInputFiles({ name, mimeType, buffer });
    await section.getByText(message).waitFor();
  }
  assert.equal(attempts, 0);
  await input.evaluate((element) => {
    const dt = new DataTransfer();
    dt.items.add(
      new File(["%PDF-1.7 mock"], "student.pdf", { type: "application/pdf" }),
    );
    element.dispatchEvent(
      new DragEvent("drop", { bubbles: true, dataTransfer: dt }),
    );
  });
  await click("Save");
  await click("Retry");
  await section.getByText("Resume uploaded").waitFor();
  assert.equal(attempts, 2);
  await click("Replace");
  await click("Cancel");
  page.once("dialog", (dialog) => dialog.dismiss());
  await click("Remove");
  assert.equal(uploaded, true);
  page.once("dialog", (dialog) => dialog.accept());
  await click("Remove");
  await section.getByText("Resume removed").waitFor();
  assert.equal(uploaded, false);
  assert.deepEqual(errors, []);
  console.log("Resume controls passed");
} finally {
  await browser?.close();
  dev.kill();
  api.close();
}
