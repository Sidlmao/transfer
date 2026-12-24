import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RulesForSchool } from "@/components/RulesTable";
import SchoolCourseFilter from "@/components/SchoolCourseFilter";
import CopyLink from "@/components/CopyLink";
import { formatTuition } from "@/lib/filters";
import { normalizeCode } from "@/lib/normalize";
import { getInstitution, rulesForSchool, type Institution } from "@/lib/queries";

export const revalidate = 3600;

type Props = { params: Promise<{ fice: string }>; searchParams: Promise<{ course?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const inst = await getInstitution((await params).fice);
  if (!inst) return { title: "School not found" };
  const description = `What each course at ${inst.name} counts as at Northeastern University, from the official transfer credit evaluations. Unofficial.`;
  return { title: `${inst.name} transfer equivalencies`, description, openGraph: { title: `${inst.name}: Northeastern transfer equivalencies`, description } };
}

function ScorecardLine({ inst }: { inst: Institution }) {
  const courses = inst.course_count != null ? `${inst.course_count.toLocaleString("en-US")} evaluated courses` : null;
  if (!inst.state && !inst.sector) {
    return (
      <p className="summary">
        {inst.is_us_code
          ? "State, type and tuition are unknown for this school (no College Scorecard record matched)."
          : "Outside the US, or an exam or credit program, so no tuition data applies."}
        {courses ? ` ${courses}.` : ""}
      </p>
    );
  }
  const place = [inst.city, inst.state].filter(Boolean).join(", ");
  const bits = [place, inst.sector === "2-year" ? "2-year (community college)" : inst.sector, inst.control, courses].filter(Boolean);
  return (
    <p className="summary">
      {bits.join(" · ")}
      {inst.tuition_in_state != null && (
        <>
          <br />
          Published tuition and fees: <strong>{formatTuition(inst.tuition_in_state)}</strong> per year in-state
          {inst.tuition_out_state != null && inst.tuition_out_state !== inst.tuition_in_state ? `, ${formatTuition(inst.tuition_out_state)} out-of-state` : ""}
          {inst.scorecard_match === "name" ? " (matched to the Scorecard by name)" : ""}.
        </>
      )}
    </p>
  );
}

export default async function SchoolPage({ params, searchParams }: Props) {
  const { fice } = await params;
  const { course = "" } = await searchParams;
  const inst = await getInstitution(fice);
  if (!inst) notFound();
  const rules = await rulesForSchool(fice, course);
  const norm = normalizeCode(course);
  const transferable = rules.filter((r) => !r.is_no_transfer).length;

  return (
    <>
      <p className="back"><Link href="/?mode=school">← Search another school</Link></p>
      <h1>{inst.name}</h1>
      <ScorecardLine inst={inst} />
      <SchoolCourseFilter fice={fice} initial={course} />
      {inst.scraped_at == null ? (
        <div className="empty">This school is in the official list but has not been scraped yet. Check back after the next weekly update.</div>
      ) : rules.length === 0 ? (
        <div className="empty">
          {norm
            ? <>No evaluated course at {inst.name} starts with <strong>{course}</strong>. <Link href={`/school/${fice}`}>Show all {inst.rule_count ?? ""} evaluations</Link>.</>
            : <>Northeastern has no evaluated courses on file for this school.</>}
        </div>
      ) : (
        <>
          <div className="toolbar">
            <span className="count">
              {rules.length.toLocaleString("en-US")} evaluation{rules.length === 1 ? "" : "s"}{norm ? ` for courses starting with ${course}` : ""}
              {transferable < rules.length ? `, ${(rules.length - transferable).toLocaleString("en-US")} with no transfer credit` : ""}
            </span>
            <CopyLink />
          </div>
          <p className="summary">Click a Northeastern course to see every other school approved for it.</p>
          <RulesForSchool rules={rules} />
        </>
      )}
    </>
  );
}
