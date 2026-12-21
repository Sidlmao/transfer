// Filtering, faceting and sorting of rule rows by College Scorecard fields. Pure functions, tested in filters.test.ts.

export type FilterableRule = {
  fice: string;
  school_name: string;
  is_us_code: boolean;
  state: string | null;
  sector: string | null;
  control: string | null;
  tuition_in_state: number | null;
  is_no_transfer: boolean;
};

export type RuleFilters = { state?: string; sector?: string; control?: string; sort: "tuition" | "name" };
export type Facet = { value: string; count: number };
export type Facets = { states: Facet[]; sectors: Facet[]; controls: Facet[]; unmatched: number; total: number };

export const SECTORS = ["2-year", "4-year", "less than 2-year"] as const;
export const CONTROLS = ["public", "private nonprofit", "private for-profit"] as const;

/** Read filters from URL search params; unknown values are dropped so bad links degrade to "no filter". */
export function parseFilters(sp: Record<string, string | string[] | undefined>): RuleFilters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) ?? "";
  const state = one("state").toUpperCase();
  const sector = one("sector").toLowerCase();
  const control = one("control").toLowerCase();
  return {
    state: /^[A-Z]{2}$/.test(state) ? state : undefined,
    sector: (SECTORS as readonly string[]).includes(sector) ? sector : undefined,
    control: (CONTROLS as readonly string[]).includes(control) ? control : undefined,
    sort: one("sort") === "name" ? "name" : "tuition",
  };
}

/** Serialize filters back to a query string (without the leading "?"); empty when nothing is set. */
export function filtersToQuery(f: Partial<RuleFilters>): string {
  const sp = new URLSearchParams();
  if (f.state) sp.set("state", f.state);
  if (f.sector) sp.set("sector", f.sector);
  if (f.control) sp.set("control", f.control);
  if (f.sort === "name") sp.set("sort", "name");
  return sp.toString();
}

export function applyFilters<T extends FilterableRule>(rules: T[], f: RuleFilters): T[] {
  return rules.filter(
    (r) => (!f.state || r.state === f.state) && (!f.sector || r.sector === f.sector) && (!f.control || r.control === f.control),
  );
}

/** Lowest published in-state tuition first; schools with no Scorecard data last; ties by name. */
export function sortRules<T extends FilterableRule>(rules: T[], sort: RuleFilters["sort"]): T[] {
  const byName = (a: T, b: T) => a.school_name.localeCompare(b.school_name);
  if (sort === "name") return [...rules].sort(byName);
  return [...rules].sort((a, b) => {
    const ta = a.tuition_in_state, tb = b.tuition_in_state;
    if (ta != null && tb != null && ta !== tb) return ta - tb;
    if ((ta == null) !== (tb == null)) return ta == null ? 1 : -1;
    if (a.is_us_code !== b.is_us_code) return a.is_us_code ? -1 : 1;
    return byName(a, b);
  });
}

/** Facet counts over the *unfiltered* set (so every option stays visible), counting distinct schools. */
export function facetsFor(rules: FilterableRule[]): Facets {
  const seen = new Set<string>();
  const states = new Map<string, number>(), sectors = new Map<string, number>(), controls = new Map<string, number>();
  let unmatched = 0;
  for (const r of rules) {
    if (seen.has(r.fice)) continue;
    seen.add(r.fice);
    if (r.state) states.set(r.state, (states.get(r.state) ?? 0) + 1);
    if (r.sector) sectors.set(r.sector, (sectors.get(r.sector) ?? 0) + 1);
    if (r.control) controls.set(r.control, (controls.get(r.control) ?? 0) + 1);
    if (!r.state && !r.sector) unmatched++;
  }
  const toList = (m: Map<string, number>, order?: readonly string[]) =>
    [...m.entries()]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => (order ? order.indexOf(a.value) - order.indexOf(b.value) : b.count - a.count || a.value.localeCompare(b.value)));
  return { states: toList(states), sectors: toList(sectors, SECTORS), controls: toList(controls, CONTROLS), unmatched, total: seen.size };
}

export function formatTuition(n: number | null | undefined): string {
  return n == null ? "\u2014" : `$${n.toLocaleString("en-US")}`;
}
