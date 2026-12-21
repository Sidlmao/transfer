import type { Metadata } from "next";
import Link from "next/link";
import SearchBox from "@/components/SearchBox";
import Filters from "@/components/Filters";
import { RulesBySchool } from "@/components/RulesTable";
import { formatTuition, parseFilters } from "@/lib/filters";
import { normalizeCode, prettyCode } from "@/lib/normalize";
import { rulesForNeuCode } from "@/lib/queries";

export const revalidate = 3600;

type Props = { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  return { title: `${prettyCode(normalizeCode(code))} equivalents` };
}

export default async function NeuCoursePage({ params, searchParams }: Props) {
  const { code } = await params;
  const norm = normalizeCode(code);
  const filters = parseFilters(await searchParams);
  const { matched, rules, facets, total } = await rulesForNeuCode(norm, filters);
  const schools = new Set(rules.map((r) => r.fice)).size;
  const filtered = filters.state || filters.sector || filters.control;
  const cheapest = rules.find((r) => r.tuition_in_state != null);
  const title = matched.length === 1
    ? `${matched[0].code}${matched[0].title ? ` · ${matched[0].title}` : ""}`
    : `Courses starting with ${prettyCode(norm)}`;

  return (
    <>
      <SearchBox initialMode="neu" initialQuery={prettyCode(norm)} />
      <h1>{title}</h1>
      {matched.length === 0 ? (
        <div className="empty">
          <p>No approved equivalencies found for <strong>{prettyCode(norm)}</strong>.</p>
          <p>
            Try a shorter prefix (for example <Link href={`/neu/${norm.replace(/\d+$/, "")}`}>{norm.replace(/\d+$/, "")}</Link>),
            or check the spelling of the subject code. Courses missing here have simply not been evaluated yet; your advisor can
            request an evaluation.
          </p>
        </div>
      ) : (
        <>
          {matched.length > 1 && (
            <p className="summary">
              Matching Northeastern courses:{" "}
              {matched.map((m, i) => (
                <span key={m.code_norm}>
                  {i > 0 && ", "}
                  <Link href={`/neu/${m.code_norm}`}>{m.code}</Link>{m.title ? ` (${m.title})` : ""}
                </span>
              ))}
            </p>
          )}
          <Filters facets={facets} selected={filters} />
          {rules.length === 0 ? (
            <div className="empty">
              <p>None of the {total} approved outside courses match these filters.</p>
              <p><Link href={`/neu/${norm}`}>Clear filters</Link> to see all {facets.total} schools.</p>
            </div>
          ) : (
            <>
              <p className="summary">
                {filtered ? `${rules.length} of ${total}` : rules.length} approved outside course{rules.length === 1 ? "" : "s"} at {schools} school{schools === 1 ? "" : "s"}
                {filters.sort === "tuition" && cheapest ? `, from ${formatTuition(cheapest.tuition_in_state)} per year in-state at ${cheapest.school_name}` : ""}.
                {" "}Rows with “and” mean both outside courses are required.
                {facets.unmatched > 0 && !filtered ? ` ${facets.unmatched} school${facets.unmatched === 1 ? " has" : "s have"} no College Scorecard record and sort last.` : ""}
              </p>
              <RulesBySchool rules={rules} />
              <p className="muted small">
                Tuition is the published annual in-state tuition and fees from the US Department of Education College Scorecard, not
                a per-course price. Hover a value for the out-of-state figure.
              </p>
            </>
          )}
        </>
      )}
    </>
  );
}
