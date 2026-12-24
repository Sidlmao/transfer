import { query } from "./db";
import { escapeLike, normalizeCode, prettyCode } from "./normalize";
import { applyFilters, facetsFor, sortRules, type Facets, type RuleFilters } from "./filters";

export type Rule = {
  id: number;
  fice: string;
  school_name: string;
  is_us_code: boolean;
  city: string | null;
  state: string | null;
  sector: string | null;
  control: string | null;
  tuition_in_state: number | null;
  tuition_out_state: number | null;
  transfer_codes: string[];
  transfer_titles: (string | null)[];
  neu_codes: string[];
  neu_titles: string[];
  connectors: string[];
  effective_dates: string | null;
  nu_core: string | null;
  nupath: string | null;
  is_no_transfer: boolean;
  is_elective: boolean;
};

export type NeuCourseSummary = {
  code_norm: string;
  code: string;
  title: string;
  rule_count: number;
  school_count: number;
};

export type Institution = {
  fice: string;
  name: string;
  is_us_code: boolean;
  city: string | null;
  state: string | null;
  sector: string | null;
  control: string | null;
  tuition_in_state: number | null;
  tuition_out_state: number | null;
  scorecard_name: string | null;
  scorecard_match: string | null;
  course_count: number | null;
  rule_count: number | null;
  scraped_at: string | null;
};

const INSTITUTION_COLS = `fice, name, is_us_code, city, state, sector, control, tuition_in_state, tuition_out_state,
         scorecard_name, scorecard_match, course_count, rule_count, scraped_at`;

const RULE_SELECT = `
  select e.id, e.fice, i.name as school_name, i.is_us_code, i.city, i.state, i.sector, i.control,
         i.tuition_in_state, i.tuition_out_state,
         e.transfer_codes, e.neu_codes, e.neu_titles, e.connectors, e.effective_dates, e.nu_core, e.nupath,
         e.is_no_transfer, e.is_elective,
         (select array_agg(tc.title order by o.i)
            from unnest(e.transfer_codes) with ordinality as o(code, i)
            left join transfer_courses tc on tc.fice = e.fice and tc.code = o.code) as transfer_titles
  from equivalencies e
  join institutions i on i.fice = e.fice
`;

// Cheapest published in-state tuition first; schools the Scorecard join could not match sort last.
const RULE_ORDER = `order by i.tuition_in_state asc nulls last, i.is_us_code desc, i.name, e.transfer_codes`;

/** Mode A: which NEU courses match the query (exact code, code prefix, or fuzzy title). */
export async function findNeuCourses(q: string, limit = 10): Promise<NeuCourseSummary[]> {
  const norm = normalizeCode(q);
  const text = q.trim();
  if (!norm && !text) return [];
  return query<NeuCourseSummary>(
    `select code_norm, code, title, rule_count::int, school_count::int
       from neu_course_summary
      where ($1 <> '' and code_norm like $1 || '%')
         or ($2 <> '' and (title ilike '%' || $3 || '%' or title % $2))
      order by (code_norm = $1) desc, (code_norm like $1 || '%') desc,
               similarity(title, $2) desc, rule_count desc
      limit $4`,
    [norm, text, escapeLike(text), limit],
  );
}

export type NeuResult = {
  matched: NeuCourseSummary[];
  /** Rules after filters and sort. */
  rules: Rule[];
  /** Facets over all transferable rules for the matched courses, before filters. */
  facets: Facets;
  /** Transferable rules before filters (for "N of M" messaging). */
  total: number;
};

const EMPTY_FACETS: Facets = { states: [], sectors: [], controls: [], unmatched: 0, total: 0 };

/** Mode A results: every outside course approved for NEU courses whose code starts with the query. */
export async function rulesForNeuCode(q: string, filters: RuleFilters = { sort: "tuition" }): Promise<NeuResult> {
  const norm = normalizeCode(q);
  if (!norm) return { matched: [], rules: [], facets: EMPTY_FACETS, total: 0 };
  let matched = await query<NeuCourseSummary>(
    `select code_norm, code, title, rule_count::int, school_count::int
       from neu_course_summary where code_norm like $1 || '%' order by code_norm limit 25`,
    [norm],
  );
  const exact = matched.filter((m) => m.code_norm === norm);
  if (exact.length) matched = exact;
  if (!matched.length) return { matched, rules: [], facets: EMPTY_FACETS, total: 0 };
  const all = await query<Rule>(
    `${RULE_SELECT}
      where not e.is_no_transfer
        and e.id in (select ec.equivalency_id from equivalency_courses ec
                      where ec.side = 'neu' and ec.code_norm = any($1::text[]))
      ${RULE_ORDER} limit 2000`,
    [matched.map((m) => m.code_norm)],
  );
  const rules = sortRules(applyFilters(all, filters), filters.sort);
  return { matched, rules, facets: facetsFor(all), total: all.length };
}

/** Mode B typeahead: schools by name (substring or trigram similarity). */
export async function findInstitutions(q: string, limit = 10): Promise<Institution[]> {
  const text = q.trim();
  if (text.length < 2) return [];
  return query<Institution>(
    `select ${INSTITUTION_COLS}
       from institutions
      where name ilike '%' || $2 || '%' or name % $1
      order by (name ilike $2 || '%') desc, similarity(name, $1) desc, name
      limit $3`,
    [text, escapeLike(text), limit],
  );
}

export async function getInstitution(fice: string): Promise<Institution | null> {
  const rows = await query<Institution>(`select ${INSTITUTION_COLS} from institutions where fice = $1`, [fice]);
  return rows[0] ?? null;
}

/** Mode B typeahead: courses at one school. */
export async function findTransferCourses(fice: string, q: string, limit = 10) {
  const norm = normalizeCode(q);
  const text = q.trim();
  return query<{ code: string; code_norm: string; title: string }>(
    `select code, code_norm, title from transfer_courses
      where fice = $1 and (($2 <> '' and code_norm like $2 || '%') or ($3 <> '' and title ilike '%' || $3 || '%'))
      order by (code_norm like $2 || '%') desc, code limit $4`,
    [fice, norm, escapeLike(text), limit],
  );
}

/** Mode B results: everything a school's course (or all its courses) counts as at NEU. */
export async function rulesForSchool(fice: string, course?: string): Promise<Rule[]> {
  const norm = normalizeCode(course ?? "");
  return query<Rule>(
    `${RULE_SELECT}
      where e.fice = $1
        and ($2 = '' or exists (select 1 from equivalency_courses ec
                                 where ec.equivalency_id = e.id and ec.side = 'transfer' and ec.code_norm like $2 || '%'))
      order by e.is_no_transfer, e.transfer_codes limit 3000`,
    [fice, norm],
  );
}

/** Every searchable Northeastern course code, for the sitemap. */
export async function allNeuCodes(): Promise<string[]> {
  try {
    const rows = await query<{ code_norm: string }>(`select code_norm from neu_course_summary order by code_norm`);
    return rows.map((r) => r.code_norm);
  } catch {
    return [];
  }
}

export type SiteStats = { rules: number; schools: number; courses: number };

/** Headline counts for the home page: transferable rules, schools with at least one, searchable NEU courses. */
export async function siteStats(): Promise<SiteStats | null> {
  try {
    const rows = await query<{ rules: string; schools: string; courses: string }>(`
      select (select count(*) from equivalencies where not is_no_transfer) as rules,
             (select count(distinct fice) from equivalencies where not is_no_transfer) as schools,
             (select count(*) from neu_course_summary) as courses`);
    const r = rows[0];
    return r ? { rules: Number(r.rules), schools: Number(r.schools), courses: Number(r.courses) } : null;
  } catch {
    return null;
  }
}

export async function lastScrapedAt(): Promise<Date | null> {
  try {
    const rows = await query<{ at: Date | null }>(`select max(scraped_at) as at from institutions`);
    return rows[0]?.at ?? null;
  } catch {
    return null;
  }
}

export { prettyCode };
