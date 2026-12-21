import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RulesForSchool } from "@/components/RulesTable";
import SchoolCourseFilter from "@/components/SchoolCourseFilter";
import { formatTuition } from "@/lib/filters";
import { normalizeCode } from "@/lib/normalize";
import { getInstitution, rulesForSchool, type Institution } from "@/lib/queries";

export const revalidate = 3600;

type Props = { params: Promise<{ fice: string }>; searchParams: Promise<{ course?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const inst = await getInstitution((await params).fice);
  return { title: inst ? `${inst.name} transfer equivalencies` : "School not found" };
}

function ScorecardLine({ inst }: { inst: Institution }) {
  if (!inst.state && !inst.sector) {
    return (
      <p className="summary">
        {inst.is_us_code
          ? "No College Scorecard record matched this school, so state, type and tuition are unknown."
          : "Outside the US, or an exam/credit program, so no College Scorecard data applies."}
        {inst.course_count != null ? ` ${inst.course_count} evaluated courses.` : ""}
      </p>
    );
  }
  const place = [inst.city, inst.state].filter(Boolean).join(", ");
  const bits = [place, inst.sector, inst.control, inst.course_count != null ? `${inst.course_count} evaluated courses` : null].filter(Boolean);
  return (
    <p className="summary">
      {bits.join(" · ")}
      {inst.tuition_in_state != null && (
        <>
          <br />
          Published tuition and fees: {formatTuition(inst.tuition_in_state)} in-state
          {inst.tuition_out_state != null && inst.tuition_out_state !== inst.tuition_in_state ? `, ${formatTuition(inst.tuition_out_state)} out-of-state` : ""} per year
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

  return (
    <>
      <p><Link href="/?mode=school">← Search another school</Link></p>
      <h1>{inst.name}</h1>
      <ScorecardLine inst={inst} />
      <SchoolCourseFilter fice={fice} initial={course} />
      {inst.scraped_at == null ? (
        <div className="empty">This school is in the official list but has not been scraped yet. Check back after the next weekly update.</div>
      ) : rules.length === 0 ? (
        <div className="empty">
          {norm
            ? <>No evaluated course at {inst.name} starts with <strong>{course}</strong>. <Link href={`/school/${fice}`}>Show all {inst.rule_count ?? ""} rules</Link>.</>
            : <>Northeastern has no evaluated courses on file for this school.</>}
        </div>
      ) : (
        <>
          <p className="summary">
            {rules.length} rule{rules.length === 1 ? "" : "s"}{norm ? ` for courses starting with ${course}` : ""}. Click a Northeastern course to see every other school approved for it.
          </p>
          <RulesForSchool rules={rules} />
        </>
      )}
    </>
  );
}
