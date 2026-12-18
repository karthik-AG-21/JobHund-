import { z } from "zod";
import { JOB_SOURCES, WORK_MODES } from "../models/Job.js";
import { EXPERIENCE_TIERS } from "../services/fresherFilter.js";
import { IT_CATEGORIES } from "../services/itJobClassifier.js";
import { DIGEST_FREQUENCIES } from "../models/Notification.js";

export const EXPERIENCE_FILTER_OPTIONS = ["all", ...EXPERIENCE_TIERS] as const;
export const POSTED_FILTER_OPTIONS = ["any", "24h", "3d", "7d", "30d"] as const;
export const JOB_SORT_OPTIONS = ["newest", "oldest"] as const;
export const JOB_APPLICATION_FILTER_OPTIONS = [
  "all",
  "not_applied",
  "applied",
] as const;

const booleanQueryParam = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .optional()
  .transform((v) => v === true || v === "true" || v === "1");

export const listJobsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  search: z.string().trim().max(120).optional().default(""),
  source: z.enum(["all", ...JOB_SOURCES]).optional().default("all"),
  mode: z.enum(["all", ...WORK_MODES]).optional().default("all"),
  category: z.enum(["all", ...IT_CATEGORIES]).optional().default("all"),
  location: z.string().trim().max(240).optional().default("all"),
  employmentType: z.string().trim().max(120).optional().default("all"),
  experience: z.enum(EXPERIENCE_FILTER_OPTIONS).optional().default("all"),
  hideMinimalWithoutLink: booleanQueryParam.default(false),
  showBrokenLinks: booleanQueryParam.default(false),
  posted: z.enum(POSTED_FILTER_OPTIONS).optional().default("any"),
  sort: z.enum(JOB_SORT_OPTIONS).optional().default("newest"),
  appStatus: z.enum(JOB_APPLICATION_FILTER_OPTIONS).optional().default("all"),
  jobIds: z.string().trim().max(2000).optional().default(""),
});

export const reportBrokenLinkSchema = z.object({
  reason: z.string().trim().max(300).optional().default("Link did not open or job is gone"),
});

export const notificationPreferencesSchema = z.object({
  inApp: z.boolean(),
  email: z.boolean(),
  frequency: z.enum(DIGEST_FREQUENCIES),
  categories: z.array(z.enum(IT_CATEGORIES)).max(9),
  locations: z.array(z.string().trim().min(1).max(120)).max(20),
  workModes: z.array(z.enum(["remote", "hybrid", "onsite"])).max(3),
  keywords: z.array(z.string().trim().min(1).max(60)).max(25),
  experienceTiers: z.array(z.enum(EXPERIENCE_TIERS)).min(1).max(3),
}).strict().partial().refine(p=>Object.keys(p).length>0,"Provide at least one preference");

export const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(15),
});

export const pushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .url("Invalid push subscription endpoint")
    .max(2048)
    .refine(
      (val) => val.startsWith("https://"),
      "Push subscription endpoint must use HTTPS"
    ),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().trim().min(16, "Missing p256dh key").max(512),
    auth: z.string().trim().min(8, "Missing auth key").max(512),
  }),
});

export const removePushSubscriptionSchema = z.object({
  endpoint: z.string().trim().url().max(2048).optional(),
}).strict();
