import mongoose from "mongoose";
import { connectDatabase } from "../config/db.js";
import { runJobSync } from "../services/jobSyncService.js";
import { safeErrorName } from "../utils/safeErrorName.js";

async function main(): Promise<void> {
  await connectDatabase();
  const log = await runJobSync({ trigger: "cli" });
  console.info(
    JSON.stringify(
      {
        runId: log._id,
        status: log.status,
        totals: log.totals,
        notificationSent: log.notificationSent,
        notificationResult: log.notificationResult,
      },
      null,
      2
    )
  );
}

main()
  .catch((err) => {
    console.error("[sync:jobs] Failed:", safeErrorName(err));
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
  });
