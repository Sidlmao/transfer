import Link from "next/link";
import { redirect } from "next/navigation";
import SearchBox from "@/components/SearchBox";
import { formatTuition } from "@/lib/filters";
import { looksLikeCode, normalizeCode } from "@/lib/normalize";
import { findInstitutions, findNeuCourses } from "@/lib/queries";

export const revalidate = 3600;

type SP = { mode?: string; q?: string };

/** Home. With ?q= it doubles as a shareable results list for free-text searches that did not resolve to one page. */
export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const mode = sp.mode === "school" ? "school" : "neu";
  const q = (sp.q ?? "").trim().slice(0, 80);

  if (mode === "neu" && q && looksLikeCode(q)) redirect(`/neu/${normalizeCode(q)}`);

  const courses = mode === "neu" && q.length >= 2 ? await findNeuCourses(q, 25) : [];
  const schools = mode === "school" && q.length >= 2 ? await findInstitutions(q, 25) : [];

  return (
    <>
      <h1>Which outside courses already count toward a Northeastern course?</h1>
      <p className="muted">
        Type a Northeastern course and see every course at another school that Northeastern has already approved as
        equivalent, cheapest school first. Or start from a school you can attend and see what its courses count as.
      </p>
      <SearchBox initialMode={mode} initialQuery={q} />

      {q.length >= 2 && mode === "neu" && (
        courses.length === 0 ? (
          <div className="empty">
            <p>No Northeastern course matches <strong>{q}</strong>.</p>
            <p>Try the course code (for example <Link href="/neu/CS2500">CS 2500</Link>) or a word from its title such as “calculus” or “writing”.</p>
          </div>
        ) : (
          <>
            <h2>Northeastern courses matching “{q}”</h2>
            <ul className="results-list">
              {courses.map((c) => (
                <li key={c.code_norm}>
                  <span><Link href={`/neu/${c.code_norm}`}>{c.code}</Link>{c.title ? <span className="title"> {c.title}</span> : null}</span>
                  <span className="detail">{c.school_count} school{c.school_count === 1 ? "" : "s"}</span>
                </li>
              ))}
            </ul>
          </>
        )
      )}

      {q.length >= 2 && mode === "school" && (
        schools.length === 0 ? (
          <div className="empty">
            <p>No school in Northeastern's list matches <strong>{q}</strong>.</p>
            <p>Try a shorter or different part of the name (“bunker” rather than “BHCC”). Only schools Northeastern has evaluated at least once are listed.</p>
          </div>
        ) : (
          <>
            <h2>Schools matching “{q}”</h2>
            <ul className="results-list">
              {schools.map((s) => (
                <li key={s.fice}>
                  <span>
                    <Link href={`/school/${s.fice}`}>{s.name}</Link>
                    <span className="meta muted"> {[s.state, s.sector].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="detail">
                    {s.tuition_in_state != null ? `${formatTuition(s.tuition_in_state)} in-state · ` : ""}
                    {s.scraped_at == null ? "not scraped yet" : `${s.rule_count ?? 0} rule${s.rule_count === 1 ? "" : "s"}`}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )
      )}
    </>
  );
}
