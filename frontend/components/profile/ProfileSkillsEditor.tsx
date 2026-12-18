"use client";
import { Spinner, useUnsaved } from "@/components/app/SaveFeedback";
import {
  ResumeUpload,
  uploadResume,
  resumeUrl,
  sizeLabel,
} from "./ResumeUpload";
import { request } from "@/lib/api";
import { useRouter } from "next/navigation";
import React, { useState, useEffect } from "react";
import {
  User,
  Layers,
  Sparkles,
  FileText,
  Briefcase,
  Code,
  GraduationCap,
  Link,
  Bell,
  type LucideIcon,
} from "lucide-react";
import { authApi, notificationsApi, type AuthUser } from "@/lib/api";
import { NotificationControls } from "@/components/notifications/NotificationControls";
import { Matches, loadProfile, card, Chip, type Data } from "./Matches";
import { SkillsInput } from "./SkillsInput";

type Section = [string, string, LucideIcon, string, string[]];
export const sections: Section[] = [
  [
    "basic",
    "Basic info",
    User,
    "Introduce yourself to employers.",
    ["fullName", "headline"],
  ],
  [
    "stack",
    "Primary role",
    Layers,
    "Choose one main role and optionally add related roles.",
    ["primaryStack", "secondaryStacks", "targetRole", "experienceLevel"],
  ],
  [
    "skills",
    "Skills",
    Sparkles,
    "Add at least 3 skills to apply. You can add up to 50.",
    ["skills"],
  ],
  ["resume", "Resume", FileText, "PDF, DOC or DOCX, up to 5 MB", ["resume"]],
  [
    "experience",
    "Experience and internships",
    Briefcase,
    "Include your role, dates and impact.",
    ["experience"],
  ],
  [
    "projects",
    "Projects",
    Code,
    "Describe what you built and the tools you used.",
    ["projects"],
  ],
  [
    "education",
    "Education",
    GraduationCap,
    "Include your course, institution and graduation year.",
    ["education"],
  ],
  [
    "links",
    "Links",
    Link,
    "Separate HTTPS portfolio and social links with spaces.",
    ["links"],
  ],
  [
    "alerts",
    "Alert settings",
    Bell,
    "Choose how often to receive job alerts.",
    ["frequency"],
  ],
];
const label = (k: string) =>
  ({
    primaryStack: "Primary role",
    secondaryStacks: "Additional roles",
  })[k] ??
  k
    .replace(/[A-Z]/g, (c) => " " + c.toLowerCase())
    .replace(/^./, (c) => c.toUpperCase());
const input =
  "block mt-2 w-full rounded-xl border border-slate-400/40 bg-white p-3 text-sm font-normal dark:bg-slate-800";
function Field({
  name,
  value,
  change,
  data,
}: {
  name: string;
  value: string;
  change: (s: string) => void;
  data: Data;
}) {
  const options: Record<string, string[]> = {
    primaryStack: data.stacks,
    secondaryStacks: data.stacks,
    experienceLevel: data.levels,
    frequency: ["instant", "daily", "weekly"],
  };
  const props = {
    className: input,
    value,
    onChange: (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) => change(e.target.value),
  };
  return (
    <label className="block text-xs font-semibold">
      {label(name)}
      {name === "secondaryStacks" ? (
        <select
          className={input}
          multiple
          value={value.split(", ")}
          onChange={(e) =>
            change(
              Array.from(e.target.selectedOptions, (o) => o.value).join(", "),
            )
          }
        >
          {data.stacks.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      ) : options[name] ? (
        <select {...props}>
          <option value="" disabled>
            Choose...
          </option>
          {options[name].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      ) : ["experience", "projects", "education", "links"].includes(name) ? (
        <textarea rows={4} {...props} />
      ) : (
        <input {...props} />
      )}
    </label>
  );
}
function Button({
  children,
  action,
  variant = "primary",
  disabled = false,
}: {
  children: React.ReactNode;
  action: () => void;
  variant?: "primary" | "secondary" | "ghost";
  disabled?: boolean;
}) {
  const styles = {
    primary: "bg-indigo-600 text-white",
    secondary: "border border-indigo-400",
    ghost: "underline",
  };
  return (
    <button
      disabled={disabled}
      onClick={action}
      className={
        "rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 " +
        styles[variant]
      }
    >
      {children}
    </button>
  );
}
function Empty() {
  return (
    <p className="text-slate-500 dark:text-slate-400">No details added yet.</p>
  );
}
function SectionCard({
  section,
  children,
  footer,
  state,
}: {
  section: Section;
  children: React.ReactNode;
  footer: React.ReactNode;
  state: string;
}) {
  const [id, title, Icon, description] = section;
  return (
    <section className={card + " scroll-mt-24"} id={id}>
      <header className="flex items-start gap-3">
        <Icon className="shrink-0 text-indigo-500" />
        <div>
          <h2 className="text-base font-bold">{title}</h2>
          <p className="text-slate-500 dark:text-slate-400">{description}</p>
          {["skills", "alerts"].includes(id) && (
            <a className="underline" href="/notifications/settings">
              Alert settings &rarr;
            </a>
          )}
        </div>
      </header>
      {children}
      <footer className="flex flex-wrap items-center justify-end gap-2">
        <span role="status">{state}</span>
        {footer}
      </footer>
    </section>
  );
}
const str = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v.join(", ") : (v ?? "");
const list = (v: string) =>
  v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
async function read() {
  const [d, alerts] = await Promise.all([
    loadProfile(),
    notificationsApi.getPreferences()
      .then(({ preferences }) => ({ frequency: preferences.frequency }))
      .catch((error: unknown) => ({
        error: error instanceof Error ? error.message : "Cannot load alert settings.",
      })),
  ]);
  if ("error" in alerts) d.alertError = alerts.error;
  else d.profile.frequency = alerts.frequency;
  return d;
}
export default function Profile({ user }: { user: AuthUser }) {
  const router = useRouter();
  const [data, set] = useState<Data>();
  const [edit, start] = useState("");
  const [draft, update] = useState<Record<string, string>>({});
  const [file, chooseFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [busy, saveBusy] = useState(false);
  const [error, fail] = useState("");
  const [saved, mark] = useState("");
  useEffect(() => {
    read()
      .then((d) => {
        set(d);
        requestAnimationFrame(() =>
          document.getElementById(location.hash.slice(1))?.scrollIntoView(),
        );
      })
      .catch((e) =>
        fail(e instanceof Error ? e.message : "Could not load your profile."),
      );
  }, []);
  const dirty =
    !!edit &&
    Object.keys(draft).some(
      (k) => draft[k] !== (k === "resume" ? "" : str(data?.profile[k])),
    );
  useUnsaved(dirty);
  if (!data)
    return (
      <p>
        {error || "Loading profile..."}{" "}
        {error && (
          <button onClick={() => window.location.reload()}>Retry</button>
        )}
      </p>
    );
  const { profile, score, missing, suggestion } = data;
  const optionalItems = [
    { id: "basic", field: "fullName", label: "Name" },
    { id: "basic", field: "headline", label: "Headline" },
    { id: "stack", field: "secondaryStacks", label: "Additional roles" },
    { id: "stack", field: "targetRole", label: "Target role" },
    { id: "stack", field: "experienceLevel", label: "Experience level" },
    { id: "experience", field: "experience", label: "Experience and internships" },
    { id: "projects", field: "projects", label: "Projects" },
    { id: "education", field: "education", label: "Education" },
    { id: "links", field: "links", label: "Links" },
  ];
  async function save(id: string, remove = false) {
    if (remove) {
      if (
        !confirm(
          "Delete your resume? You will need to upload another one before applying.",
        )
      )
        return;
      start("resume");
      update({ resume: "" });
      chooseFile(null);
    }
    fail("");
    saveBusy(true);
    try {
      if (id === "resume") {
        if (remove)
          await request("/api/auth/profile/resume", { method: "DELETE" });
        else if (file) {
          setProgress(0);
          await uploadResume(file, setProgress);
        } else return;
      } else if (id === "alerts") {
        await notificationsApi.updatePreferences({
          frequency: draft.frequency as "instant" | "daily" | "weekly",
        });
      } else {
        const body: Record<string, string | string[]> = { ...draft };
        if (id === "skills") body.skills = list(draft.skills);
        if (id === "stack") body.secondaryStacks = list(draft.secondaryStacks);
        await authApi.updateProfile(body);
      }
      const next = await read().catch(() => {
        throw new Error(
          "Saved, but the profile could not reload. Refresh to check the updated profile.",
        );
      });
      router.refresh();
      set(next);
      chooseFile(null);
      mark(id);
      start("");
      const job = new URLSearchParams(location.search).get("job");
      if (job && /^[a-f0-9]{24}$/i.test(job)) {
        if (next.canApply) router.push("/jobs/" + job);
        else document.getElementById(next.missing[0].id)?.scrollIntoView();
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : "Save failed");
    } finally {
      saveBusy(false);
    }
  }
  return (
    <main className="grid items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside
        className={
          card + " lg:sticky lg:top-20 lg:max-h-[85vh] lg:overflow-auto"
        }
      >
        <div className="flex items-center gap-3">
          <div
            style={{
              background: "conic-gradient(#6366f1 " + score + "%,#64748b44 0)",
            }}
            className="rounded-full p-1"
          >
            <strong className="grid size-14 place-items-center rounded-full bg-white dark:bg-slate-900">
              {score}%
            </strong>
          </div>
          Profile completion
        </div>
        <section aria-labelledby="required-to-apply">
          <div className="flex items-center justify-between gap-2">
            <h2 id="required-to-apply" className="font-semibold">
              Required to apply
            </h2>
            <span className="text-xs">
              {data.completedRequired} of 3 complete
            </span>
          </div>
          <progress
            aria-label="Required profile items complete"
            className="h-2 w-full accent-indigo-600"
            value={data.completedRequired}
            max={3}
          />
          <ul className="space-y-2">
            {data.required.map((item) => (
              <li key={item.id}>
                <a
                  className="flex justify-between gap-2 underline"
                  href={"#" + item.id}
                >
                  <span>{item.label}</span>
                  <span aria-label={item.complete ? "Complete" : "Required"}>
                    {item.complete ? "✓" : "Required"}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="optional-profile-fields">
          <h2 id="optional-profile-fields" className="font-semibold">
            Optional
          </h2>
          <ul className="space-y-1">
            {optionalItems.map((item) => (
              <li key={item.field}>
                <a className="underline" href={"#" + item.id}>
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            These details improve your profile completion score but never block
            applying.
          </p>
        </section>
        <nav className="hidden space-y-3 lg:block">
          {sections.map(([id, title, , , keys]) => {
            const done =
              keys.some((k) => str(profile[k])) &&
              !missing.some((m) => m.id === id && m.required);
            return (
              <a
                key={id}
                href={"#" + id}
                className="flex justify-between gap-2"
              >
                {title}
                <small>{done ? "Done" : "Incomplete"}</small>
              </a>
            );
          })}
        </nav>
      </aside>
      <div className="min-w-0 space-y-5 break-words">
        <header>
          <h1 className="text-2xl font-bold dark:text-white">
            {profile.fullName}{" "}
            {profile.primaryStack && <Chip>{profile.primaryStack}</Chip>}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {user.email} &middot;{" "}
            {user.isVerified ? "Email verified" : "Pending"} &middot; Member
            since {new Date(user.createdAt).toISOString().slice(0, 10)} &middot;
            ID {user.id}
          </p>
        </header>
        {sections.map((section) => {
          const [id, , , , keys] = section;
          const active = edit === id && id !== "skills";
          const filled = keys.filter((k) => str(profile[k]));
          return (
            <SectionCard
              key={id}
              section={section}
              state={
                id === "skills"
                  ? ""
                  : active
                  ? busy
                    ? "Saving..."
                    : error || "Editing"
                  : saved === id
                    ? id === "resume"
                      ? profile.resume
                        ? "Resume uploaded"
                        : "Resume removed"
                      : "Saved"
                    : ""
              }
              footer={
                id === "skills" ? null : active ? (
                  <>
                    <Button
                      disabled={busy}
                      variant="ghost"
                      action={() => {
                        start("");
                        chooseFile(null);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button disabled={busy || !dirty} action={() => save(id)}>
                      {busy ? <Spinner /> : error ? "Retry" : "Save"}
                    </Button>
                  </>
                ) : (
                  <Button
                    disabled={busy}
                    variant="secondary"
                    action={() => {
                      if (dirty && !confirm("Discard unsaved changes?")) return;
                      update(
                        Object.fromEntries(
                          keys.map((k) => [
                            k,
                            k === "resume"
                              ? ""
                              : str(profile[k]) ||
                                (k === "experienceLevel" ? "Fresher" : ""),
                          ]),
                        ),
                      );
                      chooseFile(null);
                      start(id);
                      mark("");
                      fail("");
                    }}
                  >
                    {id === "resume"
                      ? profile.resume
                        ? "Replace"
                        : "Upload"
                      : "Edit"}
                  </Button>
                )
              }
            >
              {id === "skills" ? (
                <SkillsInput
                  skills={Array.isArray(profile.skills) ? profile.skills : []}
                  primaryRole={String(profile.primaryStack ?? "")}
                  foundInResume={data.foundInResume ?? []}
                  onSave={async (skills) => {
                    const result = await authApi.updateProfile({ skills });
                    const next = await read();
                    set(next);
                    return result.user.skills;
                  }}
                />
              ) : null}
              {id === "resume" && data.hasLegacyResume && !active && (
                <div>
                  Your previous text resume no longer counts toward profile
                  completion. Upload a PDF or Word file to replace it.
                  <Button
                    variant="ghost"
                    disabled={busy || !!edit}
                    action={() => void save("resume", true)}
                  >
                    Remove previous text
                  </Button>
                </div>
              )}
              {id === "resume" && !!profile.resume && (
                <div className="flex flex-wrap items-center gap-3">
                  <a
                    className="font-semibold text-indigo-600 underline dark:text-indigo-300"
                    href={resumeUrl}
                    title="Download resume"
                  >
                    {profile.resume}
                  </a>
                  <span>{sizeLabel(data.resumeSize)}</span>
                  {!active && (
                    <Button
                      variant="ghost"
                      disabled={busy || !!edit}
                      action={() => void save("resume", true)}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              )}
              {id === "resume" && active ? (
                busy && !file ? (
                  <p>Removing resume...</p>
                ) : (
                  <ResumeUpload
                    file={file}
                    busy={busy}
                    progress={progress}
                    choose={(next, message) => {
                      chooseFile(next);
                      fail(message);
                      update({ resume: next?.name ?? "" });
                    }}
                  />
                )
              ) : active ? (
                <fieldset disabled={busy} className="space-y-4">
                  {keys.map((k) => (
                    <Field
                      key={k}
                      name={k}
                      value={draft[k]}
                      data={data}
                      change={(v) => update((prev) => ({ ...prev, [k]: v }))}
                    />
                  ))}
                </fieldset>
              ) : id === "resume" && profile.resume ? null : filled.length ? (
                filled.map((k) => (
                  <div key={k} className="whitespace-pre-wrap">
                    <p className="mb-1 text-xs font-semibold">{label(k)}</p>
                    {Array.isArray(profile[k])
                      ? profile[k].map((v) => <Chip key={v}>{v}</Chip>)
                      : profile[k]}
                  </div>
                ))
              ) : (
                <Empty />
              )}
              {id === "alerts" && data.alertError && (
                <p role="alert">{data.alertError}</p>
              )}
              {id === "stack" &&
                suggestion &&
                suggestion !== profile.primaryStack && (
                  <div>
                    Suggested from skills and resume &middot;{" "}
                    <Chip>{suggestion}</Chip>
                    {active && (
                      <Button
                        variant="ghost"
                        action={() =>
                          update({ ...draft, primaryStack: suggestion })
                        }
                      >
                        Use suggestion
                      </Button>
                    )}
                  </div>
                )}
              {id === "alerts" && <NotificationControls />}
            </SectionCard>
          );
        })}
        <Matches data={data} />
      </div>
    </main>
  );
}
