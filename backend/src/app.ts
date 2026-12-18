import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { applicationRouter } from "./routes/applicationRoutes.js";
import { authRouter } from "./routes/authRoutes.js";
import { jobRouter } from "./routes/jobRoutes.js";
import { notificationRouter } from "./routes/notificationRoutes.js";
import { skillsRouter } from "./routes/skillsRoutes.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(helmet());
  // CORS alone does not prevent cross-origin form submissions, including uploads.
  const frontendOrigin = new URL(env.FRONTEND_URL).origin;
  app.use("/api", (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.get("Origin");
    const site = req.get("Sec-Fetch-Site");
    // Non-browser clients (including scheduled jobs) may omit both headers.
    if (origin !== undefined ? origin !== frontendOrigin : site && site !== "same-origin") {
      res.status(403).json({ success: false, code: "INVALID_ORIGIN", message: "Request origin is not allowed." });
      return;
    }
    next();
  });
  app.use(
    cors({
      origin: frontendOrigin,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    })
  );
  app.use(["/api/auth/profile","/api/applications"],express.json({limit:"200kb"}));
  app.use(express.json({ limit: "16kb" }));
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ success: true, status: "ok", app: env.APP_NAME });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/jobs", jobRouter);
  app.use("/api/applications", applicationRouter);
  app.use("/api/notifications", notificationRouter);
  app.use("/api/skills", skillsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
