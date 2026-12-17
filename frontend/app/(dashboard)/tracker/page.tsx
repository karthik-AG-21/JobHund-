import React from "react";
import { KanbanSquare } from "lucide-react";

const COLUMNS = [
  {
    name: "Saved",
    items: ["Platform UI Engineer — Cloudbridge"],
  },
  {
    name: "Applied",
    items: ["Senior Frontend Engineer — LinearFlow"],
  },
  {
    name: "Interviewing",
    items: ["Full-Stack Product Engineer — Northstar Labs"],
  },
];

export default function TrackerPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Application Tracker
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Keep every application stage organized in one place.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => (
          <section
            key={col.name}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <KanbanSquare className="h-4 w-4 text-[#4F46E5]" />
                <span>{col.name}</span>
              </h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                {col.items.length}
              </span>
            </div>

            <div className="mt-4 space-y-2.5">
              {col.items.map((item) => (
                <div
                  key={item}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-medium text-slate-700"
                >
                  {item}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
