import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { AppError } from "../utils/AppError.js";

export function validateBody<T>(schema: ZodType<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details: Record<string, string[]> = {};
      for (const issue of result.error.issues) {
        const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
        if (!details[key]) {
          details[key] = [];
        }
        details[key].push(issue.message);
      }

      const firstMessage = result.error.issues[0]?.message ?? "Invalid input";
      return next(
        new AppError(firstMessage, 400, {
          code: "VALIDATION_ERROR",
          details,
        }),
      );
    }

    req.body = result.data;
    next();
  };
}

export function noPayload(req: Request, _res: Response, next: NextFunction) {
  if (
    req.body !== undefined &&
    (!req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body) ||
      Object.keys(req.body).length)
  ) {
    return next(
      new AppError("This action accepts no request fields.", 400, {
        code: "VALIDATION_ERROR",
      }),
    );
  }
  next();
}
