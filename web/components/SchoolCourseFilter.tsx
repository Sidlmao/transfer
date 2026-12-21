"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function SchoolCourseFilter({ fice, initial }: { fice: string; initial: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const [items, setItems] = useState<{ code: string; title: string }[]>([]);

  useEffect(() => {
    if (q.trim().length < 2) { setItems([]); return; }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      const res = await fetch(`/api/search?mode=course&fice=${fice}&q=${encodeURIComponent(q.trim())}`, { signal: ctrl.signal }).catch(() => null);
      if (res?.ok) setItems((await res.json()).results);
    }, 150);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, fice]);

  return (
    <form className="filter" onSubmit={(e) => { e.preventDefault(); router.push(`/school/${fice}${q.trim() ? `?course=${encodeURIComponent(q.trim())}` : ""}`); }}>
      <input list={`courses-${fice}`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Course at this school, e.g. MAT 281" aria-label="Course at this school" />
      <datalist id={`courses-${fice}`}>
        {items.map((it) => <option key={it.code} value={it.code}>{it.title}</option>)}
      </datalist>
      <button type="submit">Look up</button>
    </form>
  );
}
