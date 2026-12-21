import { lastScrapedAt } from "@/lib/queries";

export const OFFICIAL_URL =
  "https://ugadmissions.northeastern.edu/transfercredit/TransferCreditEvaluatedStudent2.asp";

export default async function Disclaimer() {
  const at = await lastScrapedAt();
  const date = at ? at.toISOString().slice(0, 10) : "unknown";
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
