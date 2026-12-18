import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import {
  getRoleSuggestedSkills,
  suggestSkills,
} from "../services/skillsCatalog.js";
import { stacks } from "../services/profile.js";
import { AppError } from "../utils/AppError.js";

const querySchema = z.object({
  q: z.string().trim().max(40).optional().default(""),
  role: z.enum(stacks).optional(),
});

const limiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 90,
  standardHeaders: true,
  legacyHeaders: false,
});

const CACHE_MS = 5 * 60 * 1000;
const cache = new Map<
  string,
  { expiresAt: number; items: string[]; suggested: string[] }
>();

export const skillsRouter = Router();

skillsRouter.get("/suggest", limiter, (req, res) => {
  const parsed = querySchema.safeParse({
    q: typeof req.query.q === "string" ? req.query.q : "",
    role: typeof req.query.role === "string" ? req.query.role : undefined,
  });
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message ?? "Invalid query", 400, {
      code: "VALIDATION_ERROR",
    });
  }

  const { q, role } = parsed.data;
  const key = `${role ?? ""}\n${q.toLowerCase()}`;
  const now = Date.now();
  let result = cache.get(key);
  if (!result || result.expiresAt <= now) {
    result = {
      expiresAt: now + CACHE_MS,
      items: suggestSkills(q, role),
      suggested: getRoleSuggestedSkills(role),
    };
    if (cache.size >= 500) {
      for (const [entryKey, entry] of cache) {
        if (entry.expiresAt <= now) cache.delete(entryKey);
      }
      if (cache.size >= 500) cache.delete(cache.keys().next().value!);
    }
    cache.set(key, result);
  }

  res
    .set("Cache-Control", "public, max-age=300, stale-while-revalidate=600")
    .json({
      success: true,
      items: result.items,
      suggested: result.suggested,
    });
});
