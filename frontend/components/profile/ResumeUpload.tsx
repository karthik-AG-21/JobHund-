"use client";
import { useState } from "react";
import { UploadCloud } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";
export const resumeUrl = API_BASE_URL + "/api/auth/profile/resume";
const invalid = "Only PDF, DOC and DOCX files are allowed";
const damaged = "This file looks empty or damaged";
export function sizeLabel(bytes: number) {
  return bytes < 1024
    ? bytes + " B"
    : bytes < 1048576
      ? Math.ceil(bytes / 1024) + " KB"
      : (bytes / 1048576).toFixed(2) + " MB";
}
async function validate(file: File) {
  if (file.size > 5 * 1024 * 1024) return "File is larger than 5 MB";
  if (!file.size) return damaged;
  const ext = file.name.split(".").pop()?.toLowerCase();
  const types = {
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  };
  if (
    !/^[^.].*\.(pdf|docx?)$/i.test(file.name) ||
    /\.(pdf|docx?|exe|cmd|bat|js|zip|rtf|txt|html?|png|jpe?g)\./i.test(
      file.name,
    ) ||
    (ext !== "pdf" && ext !== "doc" && ext !== "docx")
  )
    return invalid;
  if (
    file.type &&
    file.type !== "application/octet-stream" &&
    file.type !== types[ext]
  )
    return invalid;
  const header = Array.from(
    new Uint8Array(await file.slice(0, 8).arrayBuffer()),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  if (ext === "docx" && header === "d0cf11e0a1b11ae1")
    return "This Word document may be password-protected. Save an unlocked DOCX and try again.";
  if (
    !header.startsWith(
      { pdf: "255044462d", doc: "d0cf11e0a1b11ae1", docx: "504b0304" }[ext],
    )
  )
    return damaged;
}
export function uploadResume(
  file: File,
  onProgress: (percent: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const form = new FormData();
    form.append("resume", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", resumeUrl);
    xhr.withCredentials = true;
    xhr.timeout = 60000;
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable)
        onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () =>
      xhr.status === 200 && xhr.response?.success
        ? resolve()
        : reject(
            new Error(xhr.response?.message || "Upload failed. Please retry."),
          );
    xhr.onerror =
      xhr.ontimeout =
      xhr.onabort =
        () => reject(new Error("Upload interrupted. Please retry."));
    xhr.send(form);
  });
}
export function ResumeUpload({
  file,
  choose,
  busy,
  progress,
}: {
  file: File | null;
  choose: (file: File | null, error: string) => void;
  busy: boolean;
  progress: number;
}) {
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState(false);
  async function select(files: FileList) {
    if (busy || reading || !files.length) return;
    const file = files[0];
    choose(null, "");
    setReading(true);
    try {
      const error =
        files.length !== 1
          ? "Choose one resume at a time."
          : await validate(file);
      choose(error ? null : file, error ?? "");
    } catch {
      choose(null, damaged);
    } finally {
      setReading(false);
    }
  }
  return (
    <div className="space-y-3">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void select(e.dataTransfer.files);
        }}
        className={
          "block cursor-pointer rounded-xl border-2 border-dashed p-5 text-center focus-within:ring-2 " +
          (over ? "border-indigo-500 bg-indigo-500/10" : "border-slate-400/50")
        }
      >
        <UploadCloud className="mx-auto mb-2 text-indigo-500" />
        <span className="font-semibold">
          {reading ? "Checking file..." : "Choose a file or drop it here"}
        </span>
        <input
          className="sr-only"
          type="file"
          accept=".pdf,.doc,.docx"
          disabled={busy || reading}
          onChange={(e) => {
            if (e.target.files) void select(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {file && (
        <p>
          {file.name} &middot; {sizeLabel(file.size)}
        </p>
      )}
      {busy && (
        <div role="status">
          <progress
            className="w-full accent-indigo-600"
            max={100}
            value={progress}
          />
          {progress === 100
            ? "Reading document..."
            : "Uploading " + progress + "%"}
        </div>
      )}
    </div>
  );
}
