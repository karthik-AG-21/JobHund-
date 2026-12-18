import { Router } from "express";
import { randomUUID } from "node:crypto";
import multer from "multer";
import { rateLimit } from "express-rate-limit";
import { User } from "../models/User.js";
import {noPayload} from "../middleware/validate.js";
import { requireAuth } from "../middleware/auth.js";
import { AppError } from "../utils/AppError.js";
import {
  maxBytes,
  parseResume,
  tooLarge,
  damaged,
} from "../services/resume.js";

const receive = multer({
  storage: multer.memoryStorage(),
  defParamCharset: "utf8",
  limits: { fileSize: maxBytes, files: 1, fields: 0, parts: 2 },
}).single("resume");
const uploads = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  keyGenerator: (req) => req.user!.id,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many uploads. Try again in 15 minutes.",
  },
});
export const resumeRouter = Router();
resumeRouter.use(requireAuth, (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
resumeRouter.post(
  "/",
  uploads,
  (req, res, next) => {
    receive(req, res, (error) => {
      if (!error) return next();
      const large =
        error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE";
      next(new AppError(large ? tooLarge : damaged, large ? 413 : 400));
    });
  },
  async (req, res) => {
    if (!req.file) throw new AppError(damaged, 400);
    const { buffer, originalname } = req.file;
    const { name, ext, type, text } = await parseResume(buffer, originalname);
    const file = {
      name,
      type,
      size: buffer.length,
      key: randomUUID() + "." + ext,
    };
    await User.updateOne(
      { _id: req.user!.id },
      { $set: { resume: text, resumeFile: file, resumeBytes: buffer } },
    );
    res.json({ success: true, name, size: file.size });
  },
);
resumeRouter.get("/", async (req, res) => {
  const student = await User.findById(req.user!.id).select(
    "resumeFile +resumeBytes",
  );
  if (!student?.resumeFile || !student.resumeBytes)
    throw new AppError("No resume uploaded.", 404);
  res
    .attachment(student.resumeFile.key)
    .type(student.resumeFile.type)
    .send(student.resumeBytes);
});
resumeRouter.delete("/", noPayload, async (req, res) => {
  await User.updateOne(
    { _id: req.user!.id },
    { $unset: { resume: 1, resumeFile: 1, resumeBytes: 1 } },
  );
  res.json({ success: true });
});
