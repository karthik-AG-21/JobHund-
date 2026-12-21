import React from "react";

export function JobHundMark({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="5.5" r="2" fill="currentColor" />
      <circle cx="17.6" cy="8.75" r="2" fill="currentColor" />
      <circle cx="17.6" cy="15.25" r="2" fill="currentColor" />
      <circle cx="12" cy="18.5" r="2" fill="currentColor" />
      <circle cx="6.4" cy="15.25" r="2" fill="currentColor" />
      <circle cx="6.4" cy="8.75" r="2" fill="currentColor" />
      <path
        d="M12 7.5V16.5M8.1 9.75L15.9 14.25M15.9 9.75L8.1 14.25"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}
