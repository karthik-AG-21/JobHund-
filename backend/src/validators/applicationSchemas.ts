import { z } from "zod";
import { APPLICATION_STATUSES } from "../models/Application.js";

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, "Invalid job ID");

export const jobIdBodySchema = z.object({
  jobId: objectIdSchema,
});

export const updateApplicationSchema = z
  .object({
    status: z.enum(APPLICATION_STATUSES).optional(),
    notes: z.string().trim().max(4000, "Notes must be 4000 characters or less").optional(),
  })
  .refine(
    (data) => data.status !== undefined || data.notes !== undefined,
    "Provide at least status or notes to update"
  );

export const listApplicationsQuerySchema = z.object({
  status: z.enum(["all", ...APPLICATION_STATUSES]).optional().default("all"),
  search: z.string().trim().max(120).optional().default(""),
  workMode: z.enum(["all", "remote", "hybrid", "onsite"]).optional().default("all"),
  sort: z.enum(["newest", "oldest", "company_asc"]).optional().default("newest"),
});
