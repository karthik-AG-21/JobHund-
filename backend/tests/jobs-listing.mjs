// Standalone integration test. Run after npm run build.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as pause } from "node:timers/promises";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import mongoose from "mongoose";

const db = await MongoMemoryServer.create({ instance: { ip: "127.0.0.1" } });
let server;
try {
  const uri = db.getUri("jobs_listing_test");
  assert.equal(
    uri,
    "mongodb://127.0.0.1:" + db.instanceInfo.port + "/jobs_listing_test",
  );
  Object.assign(process.env, {
    NODE_ENV: "test",
    DOTENV_CONFIG_PATH: "tests/.disabled-env",
    MONGODB_URI: uri,
    COOKIE_NAME: "jobhund_token",
    JWT_SECRET: randomUUID(),
    ENABLE_IN_PROCESS_CRON: "false",
    ENABLE_SCHEDULED_JOBS: "false",
    OPENAI_API_KEY: "",
    BREVO_API_KEY: "",
  });
  const request = globalThis.fetch;
  globalThis.fetch = () => {
    throw Error("External requests disabled");
  };
  mongoose.set("autoIndex", false);
  mongoose.set("autoCreate", false);
  const { createApp } = await import("../dist/app.js");
  const { signAuthJwt } = await import("../dist/utils/tokens.js");
  assert.equal(mongoose.connection.readyState, 0);
  await mongoose.connect(uri, { monitorCommands: true });
  assert.equal(mongoose.connection.host, "127.0.0.1");
  assert.equal(mongoose.connection.port, db.instanceInfo.port);
  assert.equal(mongoose.connection.name, "jobs_listing_test");
  const { User, Job, Application, SyncLog } = mongoose.models;
  const id = (i) =>
    new mongoose.Types.ObjectId(i.toString(16).padStart(24, "0"));
  const date = new Date("2026-01-01T00:00:00Z");
  await User.collection.insertMany(
    [101, 102].map((i) => ({
      _id: id(i),
      fullName: "Student",
      email: i + "@example.invalid",
      isVerified: true,
      createdAt: date,
      tokenVersion: 0,
      skills: ["React", "TypeScript", "Node.js"],
    })),
  );
  await Job.collection.insertMany(
    Array.from({ length: 32 }, (_, i) => ({
      _id: id(i + 1),
      isActive: i !== 30,
      category: "Software Development",
      fresherFriendly: true,
      title: (i === 31 ? "Senior " : "") + "Frontend Developer " + i,
      company: "Test",
      source: "lever",
      postedDate: new Date(+date - i * 86400000),
      workMode: i % 2 ? "remote" : "hybrid",
      experienceTier: "fresher",
      hasRealDescription: true,
      description: "Required: React, Node.js, Docker and TypeScript.",
      skills: ["React", "Node.js", "Docker", "TypeScript"],
      linkStatus: i === 0 ? "broken" : i === 1 ? "expired" : "ok",
    })),
  );
  await Application.collection.insertMany([
    { userId: id(101), jobId: id(1), status: "saved" },
    { userId: id(101), jobId: id(3), status: "applied" },
    { userId: id(102), jobId: id(2), status: "interview" },
  ]);
  await SyncLog.collection.insertOne({ status: "success", finishedAt: date });
  server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port + "/api/jobs?";
  let active = 0,
    peak = 0,
    commands = 0,
    groups = [],
    delay = 0,
    failure = "";
  mongoose.connection.getClient().on("commandStarted", (e) => {
    if (["find", "aggregate", "getMore"].includes(e.commandName)) commands++;
  });
  // Observe grouping at query execution, including time waiting for the database.
  for (const proto of [
    mongoose.Query.prototype,
    mongoose.Aggregate.prototype,
  ]) {
    const exec = proto.exec;
    proto.exec = async function (...args) {
      const op =
        (this.model?.modelName ?? this._model.modelName) +
        "." +
        (this.op ?? "aggregate");
      if (!active++) groups.push([]);
      groups.at(-1).push(op);
      peak = Math.max(peak, active);
      try {
        if (delay) await pause(delay);
        if (failure === op) throw Error("Injected read failure");
        return await exec.apply(this, args);
      } finally {
        active--;
      }
    };
  }
  async function get(query = "", user = 101, status = 200) {
    assert.equal(active, 0);
    groups = [];
    peak = commands = 0;
    const headers = user
      ? {
          cookie:
            "jobhund_token=" +
            signAuthJwt({ sub: String(id(user)), tokenVersion: 0 }),
        }
      : {};
    const response = await request(url + query, { headers });
    const data = await response.json();
    assert.equal(response.status, status, data.message);
    if (status === 200) {
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.equal(commands, 7);
      assert.equal(peak, 3);
      // MongoDB's unsorted mode buckets have no guaranteed order.
      data.facets.modes.sort();
    }
    return data;
  }
  await get("", 0, 401);
  assert.equal(commands, 0);
  await get("page=0", 101, 400);
  assert.equal(commands, 1);
  const first = await get("limit=10");
  console.log({ groups, commands, peak });
  assert.deepEqual(
    groups.map((group) => [...group].sort()),
    [
      ["User.findOne"],
      ["Application.find", "SyncLog.findOne", "User.findOne"],
      ["Job.aggregate", "Job.countDocuments", "Job.find"],
    ],
  );
  assert.equal(first.pagination.total, 29);
  assert.equal(first.pagination.totalPages, 3);
  assert.equal(first.jobs[0].id, String(id(1)));
  assert.equal(typeof first.jobs[0].matchScore, "number");
  assert.equal(first.meta.lastSyncedAt, date.toISOString());
  assert.deepEqual(first.facets.modes, ["hybrid", "remote"]);
  const second = await get("limit=10&page=2");
  assert.equal(second.jobs[0].id, String(id(12)));
  const remote = await get("search=React&mode=remote&sort=oldest");
  assert.equal(remote.pagination.total, 14);
  assert.equal(remote.jobs[0].id, String(id(30)));
  assert.deepEqual(remote.facets, first.facets);
  const applied = await get("appStatus=applied");
  assert.deepEqual(
    applied.jobs.map((j) => j.id),
    [String(id(3))],
  );
  const other = await get("", 102);
  assert.equal(other.jobs[0].id, String(id(2)));
  const empty = await get("search=absent");
  assert.equal(empty.pagination.total, 0);
  console.log(
    "Payload SHA256",
    createHash("sha256")
      .update(JSON.stringify([first, second, remote, applied, other, empty]))
      .digest("hex"),
  );
  for (delay of [0, 40]) {
    const times = [];
    for (let i = -2; i < 9; i++) {
      const start = performance.now();
      await get();
      if (i >= 0) times.push(performance.now() - start);
    }
    console.log({ delay, medianMs: times.sort((a, b) => a - b)[4] });
  }
  delay = 0;
  for (failure of ["Application.find", "Job.countDocuments"]) {
    const error = await get("", 101, 500);
    assert.equal(error.jobs, undefined);
    while (active) await pause(1);
  }
} finally {
  server?.close();
  await mongoose.disconnect();
  await db.stop();
}
