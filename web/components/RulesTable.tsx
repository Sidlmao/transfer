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
  if (r.is_no_transfer) return <span className="muted">No transfer</span>;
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
    return <span className="meta muted">{r.is_us_code ? "no Scorecard data" : "outside the US or exam credit"}</span>;
  }
  const place = [r.city, r.state].filter(Boolean).join(", ");
  return <span className="meta muted">{[place, r.sector, r.control].filter(Boolean).join(" · ")}</span>;
}

/** Mode A table: one row per rule, school first, cheapest first by default. data-label feeds the stacked mobile layout. */
export function RulesBySchool({ rules }: { rules: Rule[] }) {
  return (
    <table className="rules">
      <thead>
        <tr>
          <th>School</th>
          <th className="num">In-state tuition</th>
          <th>Outside course(s)</th>
          <th>Counts as</th>
          <th>Notes</th>
        </tr>
      </thead>
      <tbody>
        {rules.map((r) => (
          <tr key={r.id}>
            <td>
              <Link href={`/school/${r.fice}`}>{r.school_name}</Link>
              <br />
              <SchoolMeta r={r} />
            </td>
            <td className="num" data-label="In-state tuition" title={r.tuition_out_state != null ? `Out of state: ${formatTuition(r.tuition_out_state)}` : undefined}>
              {formatTuition(r.tuition_in_state)}
            </td>
            <td data-label="Take"><TransferCell r={r} link /></td>
            <td data-label="Counts as"><NeuCell r={r} link={false} /></td>
            <td data-label="Notes"><Extras r={r} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Mode B table: rules at one school. */
export function RulesForSchool({ rules }: { rules: Rule[] }) {
  return (
    <table className="rules">
      <thead>
        <tr><th>Course here</th><th>Counts as at Northeastern</th><th>Notes</th></tr>
      </thead>
      <tbody>
        {rules.map((r) => (
          <tr key={r.id} className={r.is_no_transfer ? "no" : ""}>
            <td data-label="Course here"><TransferCell r={r} link={false} /></td>
            <td data-label="Counts as"><NeuCell r={r} link /></td>
            <td data-label="Notes"><Extras r={r} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
