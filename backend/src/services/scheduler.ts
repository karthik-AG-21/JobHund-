import cron, { type ScheduledTask } from "node-cron";
import { env } from "../config/env.js";
import { safeErrorName } from "../utils/safeErrorName.js";
import { runJobSync } from "./jobSyncService.js";
import { runLinkCheckerBatch } from "./linkCheckerService.js";
import {
  generateApplicationReminders,
  sendScheduledDigests,
} from "./userNotificationService.js";

const scheduledTasks: ScheduledTask[] = [];

export function startDailySyncScheduler(): void {
  const enabled = env.ENABLE_IN_PROCESS_CRON || env.ENABLE_SCHEDULED_JOBS;
  if (!enabled) {
    return;
  }
  if (scheduledTasks.length > 0) {
    return;
  }

  // 1. Daily job aggregation at 6:00 AM IST (00:30 UTC)
  scheduledTasks.push(
    cron.schedule(
      "30 0 * * *",
      async () => {
        try {
          await runJobSync({ trigger: "scheduler" });
        } catch (err) {
          console.error("[scheduler] Daily job sync failed:", safeErrorName(err));
        }
      },
      { timezone: "UTC" }
    )
  );

  // 2. Daily email digests & application reminders at 7:30 AM IST (02:00 UTC)
  scheduledTasks.push(
    cron.schedule(
      "0 2 * * *",
      async () => {
        try {
          const digest = await sendScheduledDigests("daily");
          const reminders = await generateApplicationReminders();
          console.info(
            `[scheduler] Daily digests (sent=${digest.emailsSent}, failed=${digest.emailsFailed}) & reminders (click=${reminders.applyClickedReminders}, followup=${reminders.followUpReminders}) complete.`
          );
        } catch (err) {
          console.error(
            "[scheduler] Daily digest/reminder job failed:",
            safeErrorName(err),
          );
        }
      },
      { timezone: "UTC" }
    )
  );

  // 3. Weekly email digests on Mondays at 7:30 AM IST (02:00 UTC)
  scheduledTasks.push(
    cron.schedule(
      "0 2 * * 1",
      async () => {
        try {
          const digest = await sendScheduledDigests("weekly");
          console.info(
            `[scheduler] Weekly digests complete (sent=${digest.emailsSent}, failed=${digest.emailsFailed}).`
          );
        } catch (err) {
          console.error("[scheduler] Weekly digest job failed:", safeErrorName(err));
        }
      },
      { timezone: "UTC" }
    )
  );

  // 4. Active job link validation every 3 days at 8:30 AM IST (03:00 UTC)
  scheduledTasks.push(
    cron.schedule(
      "0 3 */3 * *",
      async () => {
        try {
          await runLinkCheckerBatch({
            onlyStale: true,
            limit: env.LINK_CHECK_DAILY_LIMIT,
          });
        } catch (err) {
          console.error(
            "[scheduler] Scheduled link checker failed:",
            safeErrorName(err),
          );
        }
      },
      { timezone: "UTC" }
    )
  );

  console.info(
    "[scheduler] Started node-cron tasks (6:00 AM IST sync, daily/weekly digests, reminders, 3-day link checker)."
  );
}

export function stopDailySyncScheduler(): void {
  while (scheduledTasks.length > 0) {
    const task = scheduledTasks.pop();
    task?.stop();
  }
}
