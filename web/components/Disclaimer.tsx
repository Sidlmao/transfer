import { lastScrapedAt } from "@/lib/queries";

export const OFFICIAL_URL =
  "https://ugadmissions.northeastern.edu/transfercredit/TransferCreditEvaluatedStudent2.asp";

export default async function Disclaimer() {
  const at = await lastScrapedAt();
  // Show the date in Boston's time zone, not UTC, so an evening scrape does not read as "tomorrow".
  const date = at ? at.toLocaleDateString("en-CA", { timeZone: "America/New_York" }) : "unknown";
  return (
    <aside className="disclaimer" role="note">
      <strong>Unofficial.</strong> Evaluations are a guide and can change. Get advisor approval before taking a
      course elsewhere. Source: the{" "}
      <a href={OFFICIAL_URL} target="_blank" rel="noopener noreferrer">
        official Northeastern transfer credit database
      </a>
      . Data last scraped: <time dateTime={date}>{date}</time>.
    </aside>
  );
}
