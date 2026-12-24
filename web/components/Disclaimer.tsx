import { lastScrapedAt } from "@/lib/queries";
import { STALE_AFTER_DAYS } from "@/lib/site";

export const OFFICIAL_URL =
  "https://ugadmissions.northeastern.edu/transfercredit/TransferCreditEvaluatedStudent2.asp";

export default async function Disclaimer() {
  const at = await lastScrapedAt();
  // Show the date in Boston's time zone, not UTC, so an evening scrape does not read as "tomorrow".
  const date = at ? at.toLocaleDateString("en-CA", { timeZone: "America/New_York" }) : "unknown";
  const days = at ? Math.floor((Date.now() - at.getTime()) / 86_400_000) : null;
  const stale = days != null && days > STALE_AFTER_DAYS;
  return (
    <aside className="disclaimer" role="note">
      <strong>Unofficial.</strong> Evaluations are a guide and can change. Get advisor approval before taking a
      course elsewhere. Source: the{" "}
      <a href={OFFICIAL_URL} target="_blank" rel="noopener noreferrer">
        official Northeastern transfer credit database
      </a>
      . Data last scraped: <time dateTime={date}>{date}</time>.
      {stale ? <strong> This data is {days} days old; the weekly update has not run, so check the official database.</strong> : null}
    </aside>
  );
}
