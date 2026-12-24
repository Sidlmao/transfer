import Link from "next/link";
import { redirect } from "next/navigation";
import SearchBox from "@/components/SearchBox";
import { formatTuition } from "@/lib/filters";
import { looksLikeCode, normalizeCode, prettyCode } from "@/lib/normalize";
import { findInstitutions, findNeuCourses, siteStats } from "@/lib/queries";

export const revalidate = 3600;

type SP = { mode?: string; q?: string };

// Popular first-year and core courses, so a new visitor can click instead of guessing a code.
const EXAMPLES = ["ENGW1111", "MATH1341", "PSYC1101", "ECON1115", "BIOL1111", "CHEM1211", "PHYS1151", "CS3200"];

const n = (x: number) => x.toLocaleString("en-US");

/** Home. With ?q= it doubles as a shareable results list for free-text searches that did not resolve to one page. */
export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const mode = sp.mode === "school" ? "school" : "neu";
  const q = (sp.q ?? "").trim().slice(0, 80);

  if (mode === "neu" && q && looksLikeCode(q)) redirect(`/neu/${normalizeCode(q)}`);

  const searching = q.length >= 2;
  const [courses, schools, stats] = await Promise.all([
    mode === "neu" && searching ? findNeuCourses(q, 25) : Promise.resolve([]),
    mode === "school" && searching ? findInstitutions(q, 25) : Promise.resolve([]),
    searching ? Promise.resolve(null) : siteStats(),
  ]);

  return (
    <>
      <section className="hero">
        <h1>Take a course somewhere cheaper. Make sure it counts.</h1>
        <p className="lede">
          Northeastern keeps a list of outside courses it has already approved for transfer credit. Search it backwards:
          type the Northeastern course you need and see every school whose course already counts, cheapest first.
        </p>
        <SearchBox initialMode={mode} initialQuery={q} />
        {!searching && (
          <div className="chips" aria-label="Popular searches">
            <span className="lbl">Try:</span>
            {EXAMPLES.map((c) => (
              <Link key={c} href={`/neu/${c}`}>{prettyCode(c)}</Link>
            ))}
          </div>
        )}
      </section>

      {searching && mode === "neu" && (
        courses.length === 0 ? (
          <div className="empty">
            <p>No Northeastern course matches <strong>{q}</strong>.</p>
            <p>Try the course code (for example <Link href="/neu/MATH1341">MATH 1341</Link>) or a word from its title such as “calculus” or “writing”.</p>
          </div>
        ) : (
          <>
            <h2>Northeastern courses matching “{q}”</h2>
            <ul className="results-list">
              {courses.map((c) => (
                <li key={c.code_norm}>
                  <span><Link href={`/neu/${c.code_norm}`}>{prettyCode(c.code_norm)}</Link>{c.title ? <span className="title"> {c.title}</span> : null}</span>
                  <span className="detail">{n(c.school_count)} school{c.school_count === 1 ? "" : "s"}</span>
                </li>
              ))}
            </ul>
          </>
        )
      )}

      {searching && mode === "school" && (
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
                    {s.scraped_at == null ? "not scraped yet" : `${n(s.rule_count ?? 0)} evaluation${s.rule_count === 1 ? "" : "s"}`}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )
      )}

      {!searching && (
        <>
          <section className="steps" aria-label="How it works">
            <div>
              <b><span className="n">1</span>Search</b>
              Enter the Northeastern course you need, like MATH 1341, or the name of a school near you.
            </div>
            <div>
              <b><span className="n">2</span>Compare</b>
              See every outside course already approved as equivalent, with each school's state, type and annual tuition.
            </div>
            <div>
              <b><span className="n">3</span>Confirm</b>
              Check the course is offered when you need it, then get your advisor's approval before enrolling.
            </div>
          </section>
          {stats && (
            <section className="stats" aria-label="What is covered">
              <div><strong>{n(stats.rules)}</strong>approved equivalencies</div>
              <div><strong>{n(stats.schools)}</strong>schools</div>
              <div><strong>{n(stats.courses)}</strong>Northeastern courses</div>
              <div><strong>Weekly</strong>updates from the official database</div>
            </section>
          )}
        </>
      )}
    </>
  );
}
