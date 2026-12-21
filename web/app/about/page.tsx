import type { Metadata } from "next";
import Link from "next/link";
import { OFFICIAL_URL } from "@/components/Disclaimer";

export const metadata: Metadata = { title: "About" };

const REPO_URL = "https://github.com/Sidlmao/transfer";
const SCORECARD_URL = "https://collegescorecard.ed.gov/data/";

export default function AboutPage() {
  return (
    <article className="prose">
      <h1>About this site</h1>
      <p>
        Northeastern publishes a database of outside courses it has already evaluated for transfer credit. That database is
        organized by school: you pick a school, then a department, and see what each course counts as. This site turns it
        around. Type a Northeastern course and see every outside course already approved as equivalent, cheapest school
        first, so you can plan a summer or winter course elsewhere.
      </p>

      <h2>This is unofficial</h2>
      <p>
        This site is a student project. It is not affiliated with, endorsed by, or maintained by Northeastern University.
        Every evaluation shown here is copied from the{" "}
        <a href={OFFICIAL_URL} target="_blank" rel="noopener noreferrer">official transfer credit database</a>, which is the
        authority. Evaluations are a guide and can change. Get advisor approval before taking a course elsewhere.
      </p>

      <h2>Where the data comes from</h2>
      <ul>
        <li>
          <strong>Equivalencies</strong>: scraped weekly from the official database, one request at a time with a delay. The
          date of the last scrape is in the footer of every page. Schools that have been evaluated but not yet scraped say so.
        </li>
        <li>
          <strong>State, type and tuition</strong>: the US Department of Education{" "}
          <a href={SCORECARD_URL} target="_blank" rel="noopener noreferrer">College Scorecard</a>. Tuition is the published
          annual in-state tuition and fees for a full-time student, not a per-course price; community colleges usually charge
          per credit, so check the school. About 94% of US schools in the list match a Scorecard record; the rest show no
          state or tuition and sort last.
        </li>
      </ul>

      <h2>How to read a result</h2>
      <ul>
        <li>“MAT285 <em>and</em> MAT291 → MATH 2341” means both outside courses are required for the one Northeastern course.</li>
        <li>“CMP233 → CS 2700 <em>and</em> CS 2701” means the one outside course yields both Northeastern courses.</li>
        <li>An <span className="tag">elective</span> tag means credit transfers as a departmental elective (a code ending in 990), not as a specific course.</li>
        <li>“No transfer” rows appear only on a school's page, so you can see what was evaluated and rejected.</li>
        <li>Course codes are matched loosely: CS 3200, CS3200 and cs-3200 all find the same course.</li>
      </ul>

      <h2>Privacy</h2>
      <p>
        No accounts, no cookies, no tracking of individuals. The site uses Vercel Analytics, which records anonymous page
        views and nothing about who you are.
      </p>

      <h2>Code</h2>
      <p>
        The scraper, database schema and this site are open source at{" "}
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer">github.com/Sidlmao/transfer</a>. Found a wrong row or a
        missing school? Open an issue there.
      </p>

      <p><Link href="/">← Back to search</Link></p>
    </article>
  );
}
