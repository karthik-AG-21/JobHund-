import { connectDatabase } from "./config/db.js";
import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { startDailySyncScheduler } from "./services/scheduler.js";
import { safeErrorName } from "./utils/safeErrorName.js";

async function start(): Promise<void> {
  await connectDatabase();
  const app = createApp();

  app.listen(env.PORT, () => {
    console.log(`${env.APP_NAME} backend running on http://localhost:${env.PORT}`);
    startDailySyncScheduler();
  });
}

start().catch((err) => {
  console.error("Failed to start backend server:", safeErrorName(err));
  process.exit(1);
});
