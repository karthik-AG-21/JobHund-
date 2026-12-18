"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

export function Spinner() {
  return <Loader2 aria-label="Saving" className="inline size-4 animate-spin" />;
}
export function useWrite() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  async function run(task: () => Promise<void>, success = "Saved") {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await task();
      setMessage(success);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed. Please retry.");
      return false;
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return {
    busy,
    error,
    run,
    feedback: (
      <span className="text-xs" role={error ? "alert" : "status"}>
        {busy ? <Spinner /> : error || message}
      </span>
    ),
  };
}

export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    function unload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    function click(e: MouseEvent) {
      const a = e.target instanceof Element && e.target.closest("a");
      if (
        a &&
        a.pathname !== location.pathname &&
        !confirm("Discard unsaved changes?")
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", click, true);
    };
  }, [dirty]);
}
