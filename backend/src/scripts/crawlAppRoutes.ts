import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { connectDatabase } from "../config/db.js";
import { env } from "../config/env.js";
import { Job } from "../models/Job.js";
import { User } from "../models/User.js";
import { safeErrorName } from "../utils/safeErrorName.js";
import { signAuthJwt } from "../utils/tokens.js";

async function waitForServer(url: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function extractInternalLinks(html: string): string[] {
  const matches = new Set<string>();
  const hrefRegex = /href="(\/[^"#?]*)/g;
  let m: RegExpExecArray | null;
  while ((m = hrefRegex.exec(html)) !== null) {
    const p = m[1];
    if (
      !p.startsWith("/_next") &&
      !p.startsWith("/api") &&
      !p.endsWith(".ico") &&
      !p.endsWith(".css") &&
      !p.endsWith(".js")
    ) {
      matches.add(p);
    }
  }
  return Array.from(matches);
}

async function main() {
  await connectDatabase();
  const sampleJob = await Job.findOne({ isActive: true, fresherFriendly: true })
    .select("_id")
    .lean();
  const sampleAdmin = await User.findOne({ isVerified: true }).select("_id").lean();

  const backendApp = createApp();
  const backendServer = backendApp.listen(5000);

  const frontendDir = path.resolve(process.cwd(), "..", "frontend");
  const nextProc = spawn(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["next", "start", "-p", "3011"],
    {
      cwd: frontendDir,
      env: { ...process.env, BACKEND_URL: "http://127.0.0.1:5000" },
      stdio: "pipe",
      shell: process.platform === "win32",
    }
  );

  try {
    const baseFrontendUrl = "http://127.0.0.1:3011";
    await waitForServer(`${baseFrontendUrl}/login`, 30_000);

    const publicRoutes = [
      "/login",
      "/signup",
      "/forgot-password",
      "/reset-password",
      "/verify-email",
    ];

    const discoveredLinks = new Set<string>();
    for (const route of publicRoutes) {
      const res = await fetch(`${baseFrontendUrl}${route}`);
      assert.equal(res.status, 200, `Public route ${route} returned ${res.status}`);
      const html = await res.text();
      for (const link of extractInternalLinks(html)) {
        discoveredLinks.add(link);
      }
      console.log(`PASS: ${route} -> HTTP ${res.status}`);
    }

    // Verify 404 page renders cleanly
    const notFoundRes = await fetch(`${baseFrontendUrl}/this-route-does-not-exist-404`);
    assert.equal(notFoundRes.status, 404, "Missing route must return HTTP 404");
    const notFoundHtml = await notFoundRes.text();
    assert.ok(notFoundHtml.includes("404"), "Custom 404 page content missing");
    console.log("PASS: /this-route-does-not-exist-404 -> HTTP 404 (custom 404 page)");

    // Authenticated crawl
    let tempUserId: mongoose.Types.ObjectId | null = null;
    let userIdStr = sampleAdmin?._id?.toString();
    if (!userIdStr) {
      const tempUser = await User.create({
        fullName: "Crawler User",
        email: `crawler-${Date.now()}@example.com`,
        passwordHash: "hash",
        role: "admin",
        isVerified: true,
        verifiedAt: new Date(),
      });
      tempUserId = tempUser._id;
      userIdStr = tempUser._id.toString();
    }

    const cookie = `${env.COOKIE_NAME}=${signAuthJwt({ sub: userIdStr, tokenVersion: 0 })}`;
    const protectedRoutes = [
      "/jobs",
      "/tracker",
      "/profile",
      "/notifications",
      "/notifications/settings",
      "/admin/links",
      ...(sampleJob ? [`/jobs/${sampleJob._id.toString()}`] : []),
    ];

    try {
      for (const route of protectedRoutes) {
        const res = await fetch(`${baseFrontendUrl}${route}`, {
          headers: { cookie },
          redirect: "manual",
        });
        assert.equal(
          res.status,
          200,
          `Authenticated route ${route} returned ${res.status}`
        );
        const html = await res.text();
        for (const link of extractInternalLinks(html)) {
          discoveredLinks.add(link);
        }
        console.log(`PASS: ${route} -> HTTP ${res.status}`);
      }

      // Check every discovered internal link resolves without 404 or 500
      for (const link of discoveredLinks) {
        const res = await fetch(`${baseFrontendUrl}${link}`, {
          headers: { cookie },
        });
        assert.ok(
          res.status < 400,
          `Discovered internal link ${link} returned ${res.status}`
        );
      }
      console.log(`PASS: All ${discoveredLinks.size} discovered internal links resolved < 400.`);
    } finally {
      if (tempUserId) {
        await User.deleteOne({ _id: tempUserId });
      }
    }
  } finally {
    nextProc.kill();
    backendServer.close();
    await mongoose.disconnect().catch(() => {});
  }
}

main().catch((err) => {
  console.error("ROUTE CRAWLER FAILED:", safeErrorName(err));
  process.exitCode = 1;
});
