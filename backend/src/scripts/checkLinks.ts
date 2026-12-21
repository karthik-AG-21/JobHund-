import mongoose from "mongoose";
import { connectDatabase } from "../config/db.js";
import { env } from "../config/env.js";
import { Job } from "../models/Job.js";
import { runLinkCheckerBatch } from "../services/linkCheckerService.js";
import { safeErrorName } from "../utils/safeErrorName.js";

async function printReport() {
  const [byStatus, brokenBySource, sampleFailures] = await Promise.all([
    Job.aggregate<{ _id: string; count: number }>([
      { $group: { _id: "$linkStatus", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Job.aggregate<{ _id: string; count: number }>([
      { $match: { linkStatus: { $in: ["broken", "expired"] } } },
      { $group: { _id: "$source", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Job.find({
      $or: [
        { linkStatus: { $in: ["broken", "expired", "blocked"] } },
        { checkFailures: { $gt: 0 } },
      ],
    })
      .sort({ lastCheckedAt: -1 })
      .limit(15)
      .select("title source linkStatus httpStatus checkFailures applyUrl finalUrl")
      .lean(),
  ]);

  console.log("\n=== JobHund Link Health Report ===");
  console.log("Counts by linkStatus:");
  for (const row of byStatus) {
    console.log(`  - ${row._id || "unchecked"}: ${row.count}`);
  }

  console.log("\nBroken / Expired by source:");
  if (brokenBySource.length === 0) {
    console.log("  (none)");
  } else {
    for (const row of brokenBySource) {
      console.log(`  - ${row._id}: ${row.count}`);
    }
  }

  console.log("\nSample failures / blocked links (up to 15):");
  if (sampleFailures.length === 0) {
    console.log("  (none)");
  } else {
    for (const j of sampleFailures) {
      console.log(
        `  [${j.source}] (${j.linkStatus}, http=${j.httpStatus ?? "—"}, failures=${j.checkFailures ?? 0}) ${j.title} -> ${j.applyUrl}`
      );
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const reportOnly = args.includes("--report");
  const onlyStale = !args.includes("--all");
  const limitArg = args.find((a) => a.startsWith("--limit="));
  const limit = limitArg
    ? Math.max(1, Number(limitArg.split("=")[1]) || env.LINK_CHECK_DAILY_LIMIT)
    : env.LINK_CHECK_DAILY_LIMIT;

  await connectDatabase();

  if (reportOnly) {
    await printReport();
    return;
  }

  const summary = await runLinkCheckerBatch({
    limit,
    onlyStale,
    dryRun,
  });
  console.log("\nLink check run summary:", JSON.stringify(summary, null, 2));
  await printReport();
}

main()
  .catch((err) => {
    console.error("[check-links] Failed:", safeErrorName(err));
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
  });
