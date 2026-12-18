import { z } from "zod";
import { JOB_SOURCES, WORK_MODES } from "../models/Job.js";
import { IT_CATEGORIES } from "../services/itJobClassifier.js";

export const listJobsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  search: z.string().trim().max(120).optional().default(""),
  source: z.enum(["all", ...JOB_SOURCES]).optional().default("all"),
  mode: z.enum(["all", ...WORK_MODES]).optional().default("all"),
  category: z.enum(["all", ...IT_CATEGORIES]).optional().default("all"),
  location: z.string().trim().max(240).optional().default("all"),
  employmentType: z.string().trim().max(120).optional().default("all"),
  experience: z.string().trim().max(80).optional().default("all"),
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
});
