import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_NAME: z.string().trim().min(1).default("JobHund"),
  MONGODB_URI: z.string().trim().min(1, "MONGODB_URI is required"),
  JWT_SECRET: z
    .string()
    .min(16, "JWT_SECRET must be at least 16 characters long"),
  JWT_EXPIRES_IN: z.string().trim().min(1).default("7d"),
  COOKIE_NAME: z.string().trim().min(1).default("jobhund_token"),
  COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  FRONTEND_URL: z.url("FRONTEND_URL must be a valid URL").default("http://localhost:3000"),
  PUBLIC_APP_URL: z.string().trim().optional().default(""),
  SMTP_HOST: z.string().trim().optional().default(""),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .string()
    .optional()
    .default("false")
    .transform((v) => v.toLowerCase() === "true"),
  SMTP_USER: z.string().trim().optional().default(""),
  SMTP_PASS: z.string().optional().default(""),
  SMTP_FROM: z.string().trim().min(1).default("JobHund <no-reply@jobhund.app>"),
  BREVO_API_KEY: z.string().trim().optional().default(""),
  BREVO_SENDER_EMAIL: z
    .string()
    .trim()
    .optional()
    .default("")
    .refine(
      (email) => email.length === 0 || z.email().safeParse(email).success,
      "BREVO_SENDER_EMAIL must be a valid email address",
    ),
  BREVO_SENDER_NAME: z.string().trim().default("").transform((name) => name || "JobHund"),
  EMAIL_VERIFICATION_TTL_MINUTES: z.coerce.number().int().positive().default(1440),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).optional(),
  AUTH_GENERAL_RATE_LIMIT_MAX: z.coerce.number().int().positive().optional(),
  AUTH_STRICT_RATE_LIMIT_MAX: z.coerce.number().int().positive().optional(),
  AUTH_LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().optional(),
  OPENAI_API_KEY: z.string().trim().optional().default(""),
  JOB_SKILL_LLM_MODEL: z.string().trim().min(1).default("gpt-4o-mini"),
  JOB_SKILL_LLM_DAILY_LIMIT: z.coerce.number().int().min(0).max(1000).default(100),
  JOB_SKILL_LLM_MAX_DESCRIPTION_CHARS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(12000)
    .default(8000),
  VAPID_PUBLIC_KEY: z.string().trim().optional().default(""),
  VAPID_PRIVATE_KEY: z.string().trim().optional().default(""),
  VAPID_SUBJECT: z.string().trim().min(1).default("mailto:admin@jobhund.app"),
  ADMIN_EMAILS: z
    .string()
    .optional()
    .default("")
    .transform((v) =>
      v
        .split(",")
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean)
    ),
  CRON_SECRET: z.string().trim().optional().default(""),
  ENABLE_IN_PROCESS_CRON: z
    .string()
    .optional()
    .default("false")
    .transform((v) => v.toLowerCase() === "true"),
  REMOTIVE_ENABLED: z
    .string()
    .optional()
    .default("true")
    .transform((v) => v.toLowerCase() === "true"),
  LINK_CHECK_DAILY_LIMIT: z.coerce.number().int().min(1).max(2000).default(150),
  ENABLE_SCHEDULED_JOBS: z
    .string()
    .optional()
    .default("false")
    .transform((v) => v.toLowerCase() === "true"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid backend environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === "production";
export const publicAppUrl = (env.PUBLIC_APP_URL || env.FRONTEND_URL).replace(/\/+$/, "");
export const isWebPushConfigured = Boolean(
  env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT
);
