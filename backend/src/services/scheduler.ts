import { env } from "../config/env.js";
import { runJobSync } from "./jobSyncService.js";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

let activeTimer: NodeJS.Timeout | null = null;

/**
 * Computes milliseconds until the next 06:00:00 IST (00:30:00 UTC).
 */
export function getMsUntilNextSixAmIst(now = new Date()): number {
  const istNowMs = now.getTime() + IST_OFFSET_MS;
  const istNow = new Date(istNowMs);

  const targetIstMs = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate(),
    6,
    0,
    0,
    0
  );

  let delay = targetIstMs - istNowMs;
  if (delay <= 0) {
    delay += DAY_MS;
  }
  return delay;
}

function scheduleNextRun(): void {
  const delayMs = getMsUntilNextSixAmIst();
  const nextRunIso = new Date(Date.now() + delayMs).toISOString();
  console.info(`[scheduler] Next in-process daily job sync scheduled for ${nextRunIso} (6:00 AM IST).`);

  activeTimer = setTimeout(async () => {
    try {
      await runJobSync({ trigger: "scheduler" });
    } catch (err) {
      console.error("[scheduler] Scheduled job sync failed:", err);
    } finally {
      scheduleNextRun();
    }
  }, delayMs);

  activeTimer.unref();
}

export function startDailySyncScheduler(): void {
  if (!env.ENABLE_IN_PROCESS_CRON) {
    return;
  }
  if (activeTimer) {
    return;
  }
  scheduleNextRun();
}

export function stopDailySyncScheduler(): void {
  if (activeTimer) {
    clearTimeout(activeTimer);
    activeTimer = null;
  }
}
