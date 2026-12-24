"use client";

import { useState } from "react";

/** Copies the current URL (filters included) so a student can send this exact view to an advisor or friend. */
export default function CopyLink() {
  const [state, setState] = useState<"idle" | "done" | "fail">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setState("done");
    } catch {
      setState("fail");
    }
    setTimeout(() => setState("idle"), 1800);
  }
  return (
    <button type="button" className="ghost" onClick={copy} aria-live="polite">
      {state === "done" ? "Link copied" : state === "fail" ? "Copy the address bar" : "Copy link to this view"}
    </button>
  );
}
