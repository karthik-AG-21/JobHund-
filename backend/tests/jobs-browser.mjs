// Run node tests/jobs-listing.mjs --browser after building both projects.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

export async function checkJobs(app, client, token) {
  const origin = "http://127.0.0.1:3198";
  const backend = "http://localhost:5000";
  const routes = JSON.parse(
    readFileSync("../frontend/.next/routes-manifest.json", "utf8"),
  );
  assert.equal(
    routes.rewrites.afterFiles.find((r) => r.source === "/api/:path*")
      ?.destination,
    backend + "/api/:path*",
  );
  const listeners = [],
    times = [],
    errors = [];
  let child, browser;
  let commands = [];
  function count(e) {
    commands.push(e.commandName);
  }
  client.on("commandStarted", count);
  try {
    for (const host of ["127.0.0.1", "::1"]) {
      const server = app.listen(5000, host);
      await once(server, "listening");
      listeners.push(server);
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
      {
        cwd: "../frontend",
        env: { ...process.env, NODE_ENV: "production", BACKEND_URL: backend },
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    await new Promise((resolve, reject) => {
      child.once("exit", () => reject(Error("Next startup failed")));
      child.stdout.on("data", (d) => {
        if (d.toString().includes("Ready")) resolve();
      });
      setTimeout(() => reject(Error("Next startup timeout")), 15000).unref();
    });
    browser = await chromium.launch({
      channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
    });
    async function open(user) {
      const page = await browser.newPage({ serviceWorkers: "block" });
      page.setDefaultTimeout(10000);
      await page.context().addCookies([
        {
          url: origin,
          name: "jobhund_token",
          value: token(user),
          httpOnly: true,
        },
      ]);
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("response", (r) => {
        if (r.status() >= 400)
          errors.push([new URL(r.url()).pathname, r.status()]);
      });
      return page;
    }
    const save = "Save Frontend Developer 2",
      unsave = "Unsave Frontend Developer 2";
    const button = (page, name) =>
      page.getByRole("button", { name, exact: true });
    const ready = (p) => button(p, unsave).waitFor();
    const page = await open(101);
    let paths = [],
      http = 0;
    page.on("request", (r) => {
      http++;
      const path = new URL(r.url()).pathname;
      if (path.startsWith("/api/")) paths.push(path);
    });
    for (let i = -1; i < 5; i++) {
      paths = [];
      commands = [];
      http = 0;
      const start = performance.now();
      const listing = page.waitForResponse(
        (r) => new URL(r.url()).pathname === "/api/jobs",
      );
      await page.goto(origin + "/jobs", { waitUntil: "commit" });
      await ready(page);
      const ms = performance.now() - start;
      await page.waitForLoadState("networkidle");
      const bytes = (await (await listing).body()).length;
      console.log({ i, ms, http, paths, commands: commands.length, bytes });
      assert.equal(paths.filter((path) => path === "/api/jobs").length, 1);
      assert.ok(!paths.includes("/api/applications/status"));
      if (i >= 0) times.push(ms);
      assert.equal(
        await button(page, "Mark Frontend Developer 2 as not applied").count(),
        1,
      );
      assert.equal(
        await button(page, "Unsave Frontend Developer 0").count(),
        1,
      );
    }
    console.log(
      "Median navigation to saved badge (ms)",
      times.sort((a, b) => a - b)[2],
    );
    await page
      .getByLabel("Filter by application status")
      .selectOption("applied");
    await button(page, "Unsave Frontend Developer 0").waitFor({
      state: "detached",
    });
    await ready(page);
    await page.waitForLoadState("networkidle");
    assert.ok(!paths.includes("/api/applications/status"));
    await page.goto(origin + "/jobs");
    await ready(page);
    const other = await open(102);
    await other.goto(origin + "/jobs");
    await button(other, save).waitFor();
    assert.equal(
      await button(other, "Mark Frontend Developer 2 as not applied").count(),
      0,
    );
    await button(other, save).click();
    await ready(other);
    await other.reload();
    await ready(other);
    await button(other, unsave).click();
    await button(other, save).waitFor();
    await other.reload();
    await button(other, save).waitFor();
    await page.reload();
    await ready(page);
    await button(page, "Mark Frontend Developer 2 as not applied").click();
    await button(page, "Mark Frontend Developer 2 as not applied").waitFor({
      state: "hidden",
    });
    await page.reload();
    await ready(page);
    assert.equal(
      await button(page, "Mark Frontend Developer 2 as not applied").count(),
      0,
    );
    assert.deepEqual(errors, []);
  } finally {
    client.off("commandStarted", count);
    await browser?.close();
    child?.kill();
    for (const server of listeners) server.close();
  }
}
