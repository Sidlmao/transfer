"use client";

import { usePathname, useRouter } from "next/navigation";
import { CONTROLS, SECTORS, type Facets, type RuleFilters } from "@/lib/filters";

/** Mode A filter bar. Every change rewrites the URL, so filtered views are shareable; without JS the Apply button submits the same GET form. */
export default function Filters({ facets, selected }: { facets: Facets; selected: RuleFilters }) {
  const router = useRouter();
  const pathname = usePathname();

  function update(name: string, value: string) {
    const sp = new URLSearchParams(window.location.search);
    if (value && !(name === "sort" && value === "tuition")) sp.set(name, value);
    else sp.delete(name);
    const qs = sp.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  const has = (list: readonly string[], v?: string) => !v || list.includes(v);

  return (
    <form className="filters" method="get" action={pathname} aria-label="Filter results">
      <label>
        State
        <select name="state" value={selected.state ?? ""} onChange={(e) => update("state", e.target.value)}>
          <option value="">All states ({facets.total})</option>
          {facets.states.map((s) => (
            <option key={s.value} value={s.value}>{s.value} ({s.count})</option>
          ))}
        </select>
      </label>
      <label>
        School type
        <select name="sector" value={has(SECTORS, selected.sector) ? selected.sector ?? "" : ""} onChange={(e) => update("sector", e.target.value)}>
          <option value="">Any type</option>
          {facets.sectors.map((s) => (
            <option key={s.value} value={s.value}>{s.value === "2-year" ? "2-year (community college)" : s.value} ({s.count})</option>
          ))}
        </select>
      </label>
      <label>
        Public or private
        <select name="control" value={has(CONTROLS, selected.control) ? selected.control ?? "" : ""} onChange={(e) => update("control", e.target.value)}>
          <option value="">Either</option>
          {facets.controls.map((s) => (
            <option key={s.value} value={s.value}>{s.value} ({s.count})</option>
          ))}
        </select>
      </label>
      <label>
        Sort by
        <select name="sort" value={selected.sort} onChange={(e) => update("sort", e.target.value)}>
          <option value="tuition">Lowest tuition first</option>
          <option value="name">School name A to Z</option>
        </select>
      </label>
      <noscript><button type="submit">Apply</button></noscript>
      {(selected.state || selected.sector || selected.control) && (
        <a href={pathname} className="clear">Clear filters</a>
      )}
    </form>
  );
}
