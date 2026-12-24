"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { looksLikeCode, normalizeCode, prettyCode } from "@/lib/normalize";

type Mode = "neu" | "school";
type Suggestion = { key: string; label: string; detail?: string; href: string };

export default function SearchBox({ initialMode = "neu", initialQuery = "" }: { initialMode?: Mode; initialQuery?: string }) {
  const router = useRouter();
  const listId = useId();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [q, setQ] = useState(initialQuery);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) { setItems([]); return; }
    const ctrl = new AbortController();
    abortRef.current?.abort();
    abortRef.current = ctrl;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?mode=${mode}&q=${encodeURIComponent(text)}`, { signal: ctrl.signal });
        if (!res.ok) return;
        const data = await res.json();
        const list: Suggestion[] = mode === "neu"
          ? data.results.map((r: { code_norm: string; code: string; title: string; school_count: number }) => ({
              key: r.code_norm, label: prettyCode(r.code_norm),
              detail: `${r.title || ""}${r.title ? " · " : ""}${r.school_count} school${r.school_count === 1 ? "" : "s"}`,
              href: `/neu/${r.code_norm}`,
            }))
          : data.results.map((r: { fice: string; name: string; state: string | null; sector: string | null; rule_count: number | null }) => ({
              key: r.fice, label: r.name,
              detail: [r.state, r.sector, r.rule_count != null ? `${r.rule_count} evaluations` : null].filter(Boolean).join(" · "),
              href: `/school/${r.fice}`,
            }));
        setItems(list); setActive(-1); setOpen(true);
      } catch { /* aborted */ }
    }, 150);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, mode]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = q.trim();
    if (!text) return;
    if (active >= 0 && items[active]) { router.push(items[active].href); return; }
    if (mode === "neu" && looksLikeCode(text)) { router.push(`/neu/${normalizeCode(text)}`); return; }
    if (items.length === 1) { router.push(items[0].href); return; }
    // Free text with zero or several candidates: the home page lists them (or explains that nothing matched).
    router.push(`/?mode=${mode}&q=${encodeURIComponent(text)}`);
  }

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || !items.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, -1)); }
    else if (e.key === "Escape") { setOpen(false); }
  }

  return (
    <form className="search" onSubmit={submit} role="search" action="/" method="get">
      <div className="modes" role="radiogroup" aria-label="Search mode">
        <label className={mode === "neu" ? "on" : ""}>
          <input type="radio" name="mode" value="neu" checked={mode === "neu"} onChange={() => { setMode("neu"); setItems([]); }} />
          By Northeastern course
        </label>
        <label className={mode === "school" ? "on" : ""}>
          <input type="radio" name="mode" value="school" checked={mode === "school"} onChange={() => { setMode("school"); setItems([]); }} />
          By outside school
        </label>
      </div>
      <div className="box">
        <input
          type="search"
          name="q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKey}
          onFocus={() => items.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          placeholder={mode === "neu" ? "Northeastern course, e.g. MATH 1341 or “calculus”" : "School name, e.g. Bunker Hill Community College"}
          aria-label={mode === "neu" ? "Northeastern course" : "Outside school"}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded={open && items.length > 0}
          autoComplete="off"
          autoFocus
        />
        <button type="submit">Search</button>
        {open && items.length > 0 && (
          <ul className="suggest" id={listId} role="listbox">
            {items.map((it, i) => (
              <li key={it.key} role="option" aria-selected={i === active} className={i === active ? "active" : ""}
                  onMouseDown={() => router.push(it.href)}>
                <span className="label">{it.label}</span>
                {it.detail && <span className="detail">{it.detail}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="hint">
        {mode === "neu"
          ? <>Press Enter or pick a suggestion. A prefix like “CS 32” lists every CS 32xx course at once. Press <kbd>/</kbd> anywhere to search.</>
          : "Pick a school to see everything Northeastern has evaluated there, then look up one of its courses."}
      </p>
    </form>
  );
}
