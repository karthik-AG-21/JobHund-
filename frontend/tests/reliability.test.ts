import test from "node:test";
import assert from "node:assert/strict";
import { checkSession } from "../lib/session";
import { request, notificationsApi } from "../lib/api";

test("one transient retry for a safe read, preserving one deadline", async (t) => {
  const signals: (AbortSignal | null | undefined)[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      signals.push(init.signal);
      if (signals.length === 1) return new Response(null, { status: 502 });
      return Response.json({ success: true });
    },
  );
  await request("/api/jobs?page=1");
  assert.equal(signals.length, 2);
  assert.ok(signals[0]);
  assert.equal(signals[0], signals[1]);
});

test("no retry for writes, side-effecting GETs, or explicit retry-after", async (t) => {
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 503 }),
  );
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    await assert.rejects(request("/api/auth/profile", { method }), {
      status: 503,
    });
  }
  await assert.rejects(request("/api/notifications/unsubscribe"), {
    status: 503,
  });
  await assert.rejects(request("/api/jobs/example/match"), { status: 503 });
  assert.equal(fetch.mock.callCount(), 6);
  fetch.mock.mockImplementation(
    async () =>
      new Response(null, { status: 503, headers: { "Retry-After": "60" } }),
  );
  await assert.rejects(request("/api/jobs"), {
    status: 503,
    retryAfterSeconds: 60,
  });
  assert.equal(fetch.mock.callCount(), 7);
});

test("invalid session, outage, malformed success and network loss remain distinct", async (t) => {
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 401 }),
  );
  assert.equal((await checkSession("fixture")).state, "invalid");
  assert.equal(fetch.mock.callCount(), 1);
  fetch.mock.mockImplementation(
    async () => new Response(null, { status: 403 }),
  );
  assert.equal((await checkSession("fixture")).state, "unavailable");
  fetch.mock.mockImplementation(async () => Response.json({ success: true }));
  assert.equal((await checkSession("fixture")).state, "unavailable");
  fetch.mock.mockImplementation(async () => {
    throw new TypeError("offline");
  });
  assert.equal((await checkSession("fixture")).state, "unavailable");
  assert.equal(fetch.mock.callCount(), 5);
});

test("deadline covers headers, body, session and polling without replaying a write", async (t) => {
  const deadlines: number[] = [];
  t.mock.method(AbortSignal, "timeout", (ms: number) => {
    deadlines.push(ms);
    const control = new AbortController();
    setTimeout(
      () => control.abort(new DOMException("Deadline", "TimeoutError")),
      10,
    );
    return control.signal;
  });
  let calls = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      calls++;
      const wait = () =>
        new Promise((_, reject) =>
          init.signal?.addEventListener(
            "abort",
            () => reject(init.signal?.reason),
            { once: true },
          ),
        );
      if (calls === 2) return { status: 200, json: wait };
      return wait();
    },
  );
  await assert.rejects(request("/api/auth/register", { method: "POST" }), {
    code: "REQUEST_TIMEOUT",
  });
  await assert.rejects(request("/api/auth/profile"), {
    code: "REQUEST_TIMEOUT",
  });
  assert.equal((await checkSession("fixture")).state, "unavailable");
  await assert.rejects(notificationsApi.unreadCount(), {
    code: "REQUEST_TIMEOUT",
  });
  await assert.rejects(request("/api/jobs/sync", { method: "POST" }), {
    code: "REQUEST_TIMEOUT",
  });
  assert.equal(calls, 5);
  assert.deepEqual(deadlines, [90000, 90000, 90000, 15000, 180000]);
});
