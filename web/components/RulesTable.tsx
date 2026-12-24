import Link from "next/link";
import type { Rule } from "@/lib/queries";
import { formatTuition } from "@/lib/filters";

export function TransferCell({ r, link }: { r: Rule; link: boolean }) {
  return (
    <>
      {r.transfer_codes.map((code, i) => (
        <span key={code + i}>
          {i > 0 && <em> {r.connectors.find((c) => c !== "and") ?? "and"} </em>}
          {link ? <Link href={`/school/${r.fice}?course=${encodeURIComponent(code)}`}>{code}</Link> : <strong>{code}</strong>}
          {r.transfer_titles?.[i] ? <span className="title"> {r.transfer_titles[i]}</span> : null}
        </span>
      ))}
    </>
  );
}

export function NeuCell({ r, link }: { r: Rule; link: boolean }) {
  if (r.is_no_transfer) return <span className="muted">No transfer credit</span>;
  return (
    <>
      {r.neu_codes.map((code, i) => {
        const norm = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
        return (
          <span key={code + i}>
            {i > 0 && <em> and </em>}
            {link ? <Link href={`/neu/${norm}`}>{code}</Link> : <strong>{code}</strong>}
            {r.neu_titles[i] ? <span className="title"> {r.neu_titles[i]}</span> : null}
            {r.is_elective && r.neu_titles[i]?.toLowerCase() !== "elective" && <span className="tag">elective</span>}
          </span>
        );
      })}
    </>
  );
}

export function Extras({ r }: { r: Rule }) {
  const bits = [r.effective_dates, r.nupath, r.nu_core ? `NU Core: ${r.nu_core}` : null].filter(Boolean);
  return bits.length ? <span className="extras">{bits.join(" · ")}</span> : null;
}

/** "Boston, MA · 2-year · public", or a note when the Scorecard join found nothing. */
export function SchoolMeta({ r }: { r: Pick<Rule, "city" | "state" | "sector" | "control" | "is_us_code"> }) {
  if (!r.state && !r.sector) {
    return <span className="meta muted">{r.is_us_code ? "state and tuition unknown" : "outside the US, or exam credit"}</span>;
  }
  const place = [r.city, r.state].filter(Boolean).join(", ");
  return <span className="meta muted">{[place, r.sector, r.control].filter(Boolean).join(" · ")}</span>;
}

function Tuition({ r }: { r: Pick<Rule, "tuition_in_state" | "tuition_out_state"> }) {
  if (r.tuition_in_state == null) return <span className="muted">unknown</span>;
  const out = r.tuition_out_state != null && r.tuition_out_state !== r.tuition_in_state ? r.tuition_out_state : null;
  return (
    <>
      <span className="in">{formatTuition(r.tuition_in_state)}</span>
      {out != null ? <span className="sub">{formatTuition(out)} out-of-state</span> : null}
    </>
  );
}

/**
 * Mode A table: one row per rule, cheapest school first by default. Rows for the same school are grouped: the school
 * and tuition cells render once per group on desktop (hidden on continuation rows) and on every card on mobile.
 */
export function RulesBySchool({ rules, markCheapest = false }: { rules: Rule[]; markCheapest?: boolean }) {
  const known = rules.map((r) => r.tuition_in_state).filter((t): t is number => t != null);
  const cheapest = markCheapest && known.length ? Math.min(...known) : null;
  return (
    <table className="rules">
      <caption className="sr-only">Outside courses approved as equivalent, one row per approved course, grouped by school</caption>
      <thead>
        <tr>
          <th>School</th>
          <th className="money">Tuition per year</th>
          <th>Take this course there</th>
          <th>Counts as at Northeastern</th>
          <th>Notes</th>
        </tr>
      </thead>
      <tbody>
        {rules.map((r, i) => {
          const cont = i > 0 && rules[i - 1].fice === r.fice;
          return (
            <tr key={r.id} className={cont ? "cont" : undefined}>
              <td className="school" data-label="School">
                <div>
                  <Link href={`/school/${r.fice}`}>{r.school_name}</Link>
                  {cheapest != null && r.tuition_in_state === cheapest ? <span className="tag good">lowest tuition</span> : null}
                  <br />
                  <SchoolMeta r={r} />
                </div>
              </td>
              <td className="money num" data-label="Tuition per year">
                <div><Tuition r={r} /></div>
              </td>
              <td data-label="Take"><TransferCell r={r} link /></td>
              <td data-label="Counts as"><NeuCell r={r} link={false} /></td>
              <td data-label="Notes"><Extras r={r} /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Mode B table: rules at one school. */
export function RulesForSchool({ rules }: { rules: Rule[] }) {
  return (
    <table className="rules">
      <caption className="sr-only">Courses at this school and what each counts as at Northeastern</caption>
      <thead>
        <tr><th>Course at this school</th><th>Counts as at Northeastern</th><th>Notes</th></tr>
      </thead>
      <tbody>
        {rules.map((r) => (
          <tr key={r.id} className={r.is_no_transfer ? "no" : undefined}>
            <td data-label="Course here"><TransferCell r={r} link={false} /></td>
            <td data-label="Counts as"><NeuCell r={r} link /></td>
            <td data-label="Notes"><Extras r={r} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
