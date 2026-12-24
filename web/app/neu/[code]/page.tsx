import type { Metadata } from "next";
import Link from "next/link";
import SearchBox from "@/components/SearchBox";
import Filters from "@/components/Filters";
import CopyLink from "@/components/CopyLink";
import { RulesBySchool } from "@/components/RulesTable";
import { formatTuition, parseFilters } from "@/lib/filters";
import { normalizeCode, prettyCode } from "@/lib/normalize";
import { rulesForNeuCode } from "@/lib/queries";

export const revalidate = 3600;

type Props = { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const pretty = prettyCode(normalizeCode(code));
  const description = `Every outside course Northeastern has already approved as equivalent to ${pretty}, cheapest school first. Unofficial.`;
  return { title: `${pretty} equivalents`, description, openGraph: { title: `${pretty} transfer equivalents`, description } };
}

const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

export default async function NeuCoursePage({ params, searchParams }: Props) {
  const { code } = await params;
  const norm = normalizeCode(code);
  const filters = parseFilters(await searchParams);
  const { matched, rules, facets, total } = await rulesForNeuCode(norm, filters);
  const schools = new Set(rules.map((r) => r.fice)).size;
  const filtered = Boolean(filters.state || filters.sector || filters.control);
  const cheapest = rules.find((r) => r.tuition_in_state != null);
  const pretty = prettyCode(norm);
  const single = matched.length === 1 ? matched[0] : null;
  const title = single ? `${prettyCode(single.code_norm)}${single.title ? ` · ${single.title}` : ""}` : `Courses starting with ${pretty}`;
  const prefix = norm.replace(/\d+$/, "");

  return (
    <>
      <SearchBox initialMode="neu" initialQuery={pretty} />
      <p className="back"><Link href="/">← New search</Link></p>
      <h1>{title}</h1>

      {matched.length === 0 ? (
        <div className="empty">
          <p>Nothing has been approved as equivalent to <strong>{pretty}</strong> yet.</p>
          <p>
            That usually means no one has asked Northeastern to evaluate a course for it, not that transfer is impossible.
            Your advisor can request an evaluation for a specific outside course.
          </p>
          <p>
            {prefix && prefix !== norm ? <>Try all <Link href={`/neu/${prefix}`}>{prefix} courses</Link>, or </> : "Or "}
            check the subject code spelling, for example CS, MATH, BIOL, ENGW.
          </p>
        </div>
      ) : (
        <>
          {matched.length > 1 && (
            <p className="summary">
              This covers {plural(matched.length, "Northeastern course")}. Pick one to narrow down:{" "}
              {matched.map((m, i) => (
                <span key={m.code_norm}>
                  {i > 0 && ", "}
                  <Link href={`/neu/${m.code_norm}`}>{prettyCode(m.code_norm)}</Link>{m.title ? ` (${m.title})` : ""}
                </span>
              ))}
            </p>
          )}

          <Filters facets={facets} selected={filters} />

          {rules.length === 0 ? (
            <div className="empty">
              <p>None of the {plural(total, "approved outside course")} match these filters.</p>
              <p><Link href={`/neu/${norm}`}>Clear the filters</Link> to see all {facets.total} schools.</p>
            </div>
          ) : (
            <>
              <div className="toolbar">
                <span className="count" role="status">
                  {filtered ? `${rules.length.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}` : rules.length.toLocaleString("en-US")} approved outside course{rules.length === 1 ? "" : "s"} at {plural(schools, "school")}
                </span>
                <CopyLink />
              </div>
              <p className="summary">
                {filters.sort === "tuition" && cheapest
                  ? <>Cheapest option: <strong>{cheapest.school_name}</strong> at {formatTuition(cheapest.tuition_in_state)} per year in-state. </>
                  : null}
                Where a row says <em>and</em>, both outside courses are needed for the credit.
                {facets.unmatched > 0 && !filtered
                  ? ` ${facets.unmatched} school${facets.unmatched === 1 ? " has" : "s have"} no tuition data (outside the US, exam credit, or no Scorecard record) and appear at the end.`
                  : ""}
              </p>
              <RulesBySchool rules={rules} markCheapest={filters.sort === "tuition"} />
              <div className="tip">
                <b>Before you enroll elsewhere</b>
                Tuition shown is the school's published annual full-time rate from the US Department of Education, not what one course costs;
                community colleges usually charge per credit. Confirm the course is offered the term you need, then get your advisor's
                approval in writing, since evaluations can change.
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
