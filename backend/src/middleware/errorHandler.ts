import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import { ZodError } from "zod";

import { AppError } from "../utils/AppError.js";
import { safeErrorName } from "../utils/safeErrorName.js";

export function notFoundHandler(
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  next(
    new AppError("Route not found", 404, {
      code: "NOT_FOUND",
    }),
  );
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if(err instanceof Error && "type" in err && (err.type==="entity.too.large"||err.type==="entity.parse.failed")){
    const large=err.type==="entity.too.large"
    res.status(large?413:400).json({success:false,message:large?"Request too large. Shorten the supplied text.":"Invalid JSON request."})
    return
  }
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      code: err.code ?? "ERROR",
      message: err.message,
      ...(err.details ? { errors: err.details } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    const details: Record<string, string[]> = {};
    for (const issue of err.issues) {
      const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
      if (!details[key]) details[key] = [];
      details[key].push(issue.message);
    }
    res.status(400).json({
      success: false,
      code: "VALIDATION_ERROR",
      message: err.issues[0]?.message ?? "Invalid input",
      errors: details,
    });
    return;
  }

  if (err instanceof mongoose.Error.ValidationError) {
    res.status(400).json({
      success: false,
      code: "VALIDATION_ERROR",
      message: "Invalid data provided",
    });
    return;
  }

  if (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: number }).code === 11000
  ) {
    const keyPattern = (err as { keyPattern?: Record<string, unknown> })
      .keyPattern;
    const isEmailDup = Boolean(keyPattern && "email" in keyPattern);
    res.status(409).json({
      success: false,
      code: isEmailDup ? "DUPLICATE_EMAIL" : "DUPLICATE_RESOURCE",
      message: isEmailDup
        ? "An account with this email already exists"
        : keyPattern && "endpoint" in keyPattern
          ? "This browser subscription belongs to another account. Disable it there first."
          : "This record already exists. Refresh to see its current state.",
    });
    return;
  }

  console.error("Unhandled request error:", safeErrorName(err));

  res.status(500).json({
    success: false,
    code: "INTERNAL_ERROR",
    message:
      "The server could not confirm this request. Refresh to check the saved data before retrying.",
  });
}
