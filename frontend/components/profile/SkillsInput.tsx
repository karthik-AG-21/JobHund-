"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { skillsApi } from "@/lib/api";

type Props = {
  skills: string[];
  primaryRole?: string;
  foundInResume?: string[];
  onSave: (skills: string[]) => Promise<string[] | void>;
};

type CachedSuggestions = {
  until: number;
  items: string[];
  suggested: string[];
};

const suggestionCache = new Map<string, CachedSuggestions>();
const skillAliases: Record<string, string> = {
  reactjs: "React",
  node: "Node.js",
  nodejs: "Node.js",
  js: "JavaScript",
  typescript: "TypeScript",
  ts: "TypeScript",
  mongo: "MongoDB",
  powerbi: "Power BI",
  tailwind: "Tailwind CSS",
};

function cleanSkill(value: string): string {
  const clean = value.normalize("NFKC").trim().replace(/\s+/g, " ");
  const key = clean.toLowerCase().replace(/[\s._-]/g, "");
  const canonical = skillAliases[key] ?? clean;
  if (
    canonical.length < 1 ||
    canonical.length > 40 ||
    !/[\p{L}\p{N}]/u.test(canonical) ||
    !/^[\p{L}\p{N}+#./ -]+$/u.test(canonical)
  ) {
    throw new Error(
      "Use 1–40 characters: letters, numbers, spaces, +, #, ., -, or /.",
    );
  }
  return canonical;
}

function Highlight({ text, query }: { text: string; query: string }) {
  const normalized = query.trim();
  const index = text.toLowerCase().indexOf(normalized.toLowerCase());
  const matched = normalized;
  if (index < 0 || !matched) {
    return normalized ? (
      <mark className="rounded bg-indigo-100 font-semibold text-indigo-900 dark:bg-indigo-900 dark:text-indigo-100">
        {text}
      </mark>
    ) : (
      <>{text}</>
    );
  }
  return (
    <>
      {text.slice(0, index)}
      <mark className="rounded bg-indigo-100 font-semibold text-indigo-900 dark:bg-indigo-900 dark:text-indigo-100">
        {text.slice(index, index + matched.length)}
      </mark>
      {text.slice(index + matched.length)}
    </>
  );
}

export function SkillsInput({
  skills: initialSkills,
  primaryRole,
  foundInResume = [],
  onSave,
}: Props) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [skills, setSkills] = useState(initialSkills);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [items, setItems] = useState<string[]>([]);
  const [suggested, setSuggested] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [suggestionError, setSuggestionError] = useState("");
  const [message, setMessage] = useState("");
  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [retrySkills, setRetrySkills] = useState<string[] | null>(null);
  const busy = saveState === "saving";
  const showList = focused && !dismissed && query.trim().length > 0;

  useEffect(() => {
    if (!focused) return;
    const q = query.trim();
    const key = `${primaryRole ?? ""}\n${q.toLowerCase()}`;
    let cancelled = false;
    const cached = suggestionCache.get(key);
    const load = async () => {
      if (cached && cached.until > Date.now()) {
        setItems(cached.items);
        setSuggested(cached.suggested);
        setSuggestionError("");
        return;
      }
      try {
        const result = await skillsApi.suggest(q, primaryRole);
        if (cancelled) return;
        const value = {
          until: Date.now() + 5 * 60 * 1000,
          items: result.items,
          suggested: result.suggested,
        };
        suggestionCache.set(key, value);
        setItems(value.items);
        setSuggested(value.suggested);
        setSuggestionError("");
      } catch (error) {
        if (!cancelled) {
          setItems([]);
          setSuggestionError(
            error instanceof Error
              ? error.message
              : "Suggestions are temporarily unavailable.",
          );
        }
      }
    };
    if (q.length === 0) {
      void load();
    } else if (q.length >= 1) {
      const timer = window.setTimeout(() => void load(), 200);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }
    return () => {
      cancelled = true;
    };
  }, [focused, primaryRole, query]);

  async function save(next: string[]) {
    setSkills(next);
    setRetrySkills(next);
    setMessage("");
    setSaveState("saving");
    try {
      const saved = await onSave(next);
      if (Array.isArray(saved)) setSkills(saved);
      setRetrySkills(null);
      setSaveState("saved");
      window.setTimeout(() => {
        setSaveState((state) => (state === "saved" ? "idle" : state));
      }, 1600);
    } catch (error) {
      setSaveState("error");
      setMessage(
        error instanceof Error ? error.message : "Could not save your skills.",
      );
    }
  }

  function addSkill(raw: string) {
    if (busy) return;
    let skill: string;
    try {
      skill = cleanSkill(raw);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "This skill is not valid.",
      );
      return;
    }
    if (skills.some((item) => item.toLowerCase() === skill.toLowerCase())) {
      setMessage("Already added");
      setQuery("");
      setDismissed(false);
      return;
    }
    if (skills.length >= 50) {
      setMessage("You can add up to 50 skills.");
      return;
    }
    setQuery("");
    setDismissed(false);
    setMessage("");
    void save([...skills, skill]);
  }

  function addAllFound() {
    if (busy) return;
    const next = [...skills];
    for (const raw of foundInResume) {
      let skill: string;
      try {
        skill = cleanSkill(raw);
      } catch {
        continue;
      }
      if (
        next.length < 50 &&
        !next.some((item) => item.toLowerCase() === skill.toLowerCase())
      ) {
        next.push(skill);
      }
    }
    if (next.length === skills.length) {
      setMessage(
        skills.length >= 50
          ? "You can add up to 50 skills."
          : "Those skills are already added.",
      );
      return;
    }
    void save(next);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && items.length) {
      event.preventDefault();
      setDismissed(false);
      setActiveIndex((index) => (Math.min(index, items.length - 1) + 1) % items.length);
    } else if (event.key === "ArrowUp" && items.length) {
      event.preventDefault();
      setDismissed(false);
      setActiveIndex((index) => (index <= 0 ? items.length - 1 : index - 1));
    } else if (event.key === "Escape") {
      setDismissed(true);
    } else if (event.key === "Enter") {
      if (!query.trim()) return;
      event.preventDefault();
      addSkill(items[activeIndex] ?? items[0] ?? query);
    } else if ((event.key === "," || event.key === "Tab") && query.trim()) {
      event.preventDefault();
      addSkill(query);
    } else if (
      event.key === "Backspace" &&
      !query &&
      skills.length &&
      !busy
    ) {
      event.preventDefault();
      void save(skills.slice(0, -1));
    }
  }

  const notYetAdded = foundInResume.filter(
    (skill) =>
      !skills.some((item) => item.toLowerCase() === skill.toLowerCase()),
  );

  return (
    <div className="space-y-3">
      <div>
        <label
          htmlFor={`${listId}-input`}
          className="mb-1 block text-xs font-semibold"
        >
          Add skills
        </label>
        <div className="rounded-xl border border-slate-400/40 bg-white p-2 focus-within:ring-2 focus-within:ring-indigo-500 dark:bg-slate-800">
          <div className="flex flex-wrap gap-2">
            {skills.map((skill, index) => (
              <span
                key={`${skill.toLowerCase()}-${index}`}
                className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-900 dark:bg-indigo-950 dark:text-indigo-100"
              >
                {skill}
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Remove ${skill}`}
                  onClick={() => void save(skills.filter((_, i) => i !== index))}
                  className="rounded-full px-1 text-indigo-800 hover:bg-indigo-200 disabled:opacity-50 dark:text-indigo-200 dark:hover:bg-indigo-900"
                >
                  ×
                </button>
              </span>
            ))}
            <input
              ref={inputRef}
              id={`${listId}-input`}
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showList && items.length > 0}
              aria-controls={`${listId}-listbox`}
              aria-activedescendant={
                showList && activeIndex >= 0 && activeIndex < items.length
                  ? `${listId}-option-${activeIndex}`
                  : undefined
              }
              aria-label="Add a skill"
              placeholder="Type a skill, for example React"
              autoComplete="off"
              maxLength={40}
              disabled={busy}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setItems([]);
                setActiveIndex(0);
                setDismissed(false);
                setMessage("");
              }}
              onFocus={() => {
                setFocused(true);
                setDismissed(false);
              }}
              onBlur={() => {
                window.setTimeout(() => setFocused(false), 100);
              }}
              onKeyDown={handleKeyDown}
              className="min-w-[220px] flex-1 border-0 bg-transparent px-2 py-2 text-sm outline-none placeholder:text-slate-500"
            />
          </div>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {skills.length} of 3 minimum added
        </p>
        {showList && items.length > 0 && (
          <ul
            id={`${listId}-listbox`}
            role="listbox"
            aria-label="Skill suggestions"
            className="mt-1 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
          >
            {items.map((item, index) => (
              <li key={item} role="presentation">
                <button
                  id={`${listId}-option-${index}`}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => addSkill(item)}
                  className={`w-full rounded-lg px-3 py-2 text-left text-sm ${
                    index === activeIndex
                      ? "bg-indigo-50 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-100"
                      : "hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  <Highlight text={item} query={query} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {suggestionError && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {suggestionError}
        </p>
      )}

      {!!suggested.length && (
        <div>
          <p className="mb-2 text-xs font-semibold">
            {primaryRole ? `Suggested for ${primaryRole}` : "Suggested skills"}
          </p>
          <div className="flex flex-wrap gap-2">
            {suggested.map((skill) => (
              <button
                key={skill}
                type="button"
                disabled={busy}
                onClick={() => addSkill(skill)}
                className="rounded-full border border-slate-300 px-3 py-1 text-xs hover:border-indigo-500 hover:text-indigo-700 disabled:opacity-50 dark:border-slate-700 dark:hover:text-indigo-300"
              >
                + {skill}
              </button>
            ))}
          </div>
        </div>
      )}

      {!!notYetAdded.length && (
        <div>
          <p className="mb-2 text-xs font-semibold">Found in your resume</p>
          <div className="flex flex-wrap gap-2">
            {notYetAdded.map((skill) => (
              <button
                key={skill}
                type="button"
                disabled={busy}
                onClick={() => addSkill(skill)}
                className="rounded-full border border-emerald-300 px-3 py-1 text-xs hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-800 dark:hover:bg-emerald-950"
              >
                + {skill}
              </button>
            ))}
            <button
              type="button"
              disabled={busy}
              onClick={addAllFound}
              className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900 disabled:opacity-50 dark:bg-emerald-950 dark:text-emerald-100"
            >
              Add all
            </button>
          </div>
        </div>
      )}

      <div className="flex min-h-5 items-center gap-3 text-xs">
        <span aria-live="polite" role="status">
          {busy ? "Saving..." : saveState === "saved" ? "Saved" : message}
        </span>
        {saveState === "error" && retrySkills && (
          <button
            type="button"
            onClick={() => void save(retrySkills)}
            className="font-semibold text-indigo-600 underline dark:text-indigo-300"
          >
            Retry
          </button>
        )}
        {showList && !items.length && query.trim() && !suggestionError && (
          <span className="sr-only" aria-live="polite">
            No suggestions. Press Enter to add {query.trim()} as a custom skill.
          </span>
        )}
      </div>
    </div>
  );
}
