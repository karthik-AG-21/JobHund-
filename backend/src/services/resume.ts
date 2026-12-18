import { fork } from "node:child_process";
import { AppError } from "../utils/AppError.js";

export const maxBytes = 5 * 1024 * 1024;
export const damaged = "This file looks empty or damaged";
export const wrongType = "Only PDF, DOC and DOCX files are allowed";
export const tooLarge = "File is larger than 5 MB";
export const mime = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
const signatures = {
  pdf: Buffer.from("%PDF-"),
  doc: Buffer.from("d0cf11e0a1b11ae1", "hex"),
  docx: Buffer.from("504b0304", "hex"),
};
let running = 0;
export async function parseResume(buffer: Buffer, filename: string) {
  if (buffer.length > maxBytes) throw new AppError(tooLarge, 413);
  if (!buffer.length) throw new AppError(damaged, 400);
  const name =
    filename
      .split(/[\\/]/)
      .pop()
      ?.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069:]/g, "")
      .trim() ?? "";
  const ext = name.split(".").pop()?.toLowerCase();
  if (
    !/^[^.].*\.(pdf|docx?)$/i.test(name) ||
    name.length > 200 ||
    /\.(pdf|docx?|exe|cmd|bat|js|zip|rtf|txt|html?|png|jpe?g)\./i.test(name) ||
    (ext !== "pdf" && ext !== "doc" && ext !== "docx")
  )
    throw new AppError(wrongType, 400);
  const sig = signatures[ext];
  if (!buffer.subarray(0, sig.length).equals(sig)) {
    if (
      ext === "docx" &&
      buffer.subarray(0, 8).equals(signatures.doc) &&
      buffer.includes(Buffer.from("EncryptedPackage", "utf16le"))
    )
      throw new AppError(
        "Remove the password before uploading this document.",
        400,
      );
    throw new AppError(wrongType, 400);
  }
  if (running >= 3)
    throw new AppError("Resume processing is busy. Please retry shortly.", 429);
  running++;
  try {
    // Separate process so even synchronous or malformed documents can be stopped.
    const text = await new Promise<string>((resolve, reject) => {
      const source = import.meta.url.endsWith(".ts");
      const child = fork(
        new URL(
          source ? "./resumeParser.ts" : "./resumeParser.js",
          import.meta.url,
        ),
        [],
        {
          serialization: "advanced",
          execArgv: [
            "--max-old-space-size=192",
            ...(source && !process.features.typescript ? ["--import=tsx"] : []),
          ],
          env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH },
          stdio: ["ignore", "ignore", "ignore", "ipc"],
        },
      );
      const timeout = setTimeout(() => {
        reject(
          new AppError(
            "Reading this file took too long. Try a simpler document.",
            400,
          ),
        );
        child.kill();
      }, 12000);
      child.once("message", (result: { text?: string; error?: string }) => {
        clearTimeout(timeout);
        if (result.text) resolve(result.text);
        else reject(new AppError(result.error || damaged, 400));
        child.kill();
      });
      function failed() {
        clearTimeout(timeout);
        reject(new AppError(damaged, 400));
      }
      child.once("error", failed);
      child.once("exit", failed);
      child.send({ buffer, ext });
    });
    return { name, ext, text, type: mime[ext] };
  } finally {
    running--;
  }
}
