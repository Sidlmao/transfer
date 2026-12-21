// Mirror of scraper/neu_scraper/normalize.py. Keep the two in sync (both have tests).

const ZERO_WIDTH = /[﻿​ ]/g;

/** "CS 3200", "cs-3200", "CS  3200" -> "CS3200" */
export function normalizeCode(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.replace(ZERO_WIDTH, "").toUpperCase().replace(/[^A-Z0-9]+/g, "");
}

/** Collapse whitespace: "CS  2500 " -> "CS 2500" */
export function displayCode(raw: string): string {
  return raw.replace(ZERO_WIDTH, " ").split(/\s+/).filter(Boolean).join(" ");
}

/** "CS3200" -> ["CS", "3200"]; "NOTRANSFER" -> ["NOTRANSFER", ""]; "3200" -> ["", "3200"] */
export function splitCode(norm: string): [string, string] {
  const m = /^([A-Z]+)([0-9].*)?$/.exec(norm);
  if (!m) return ["", norm];
  return [m[1], m[2] ?? ""];
}

/** Pretty form for a normalized code: "CS3200" -> "CS 3200" */
export function prettyCode(norm: string): string {
  const [subject, number] = splitCode(norm);
  return subject && number ? `${subject} ${number}` : norm;
}

/** Does the query look like a course code (letters followed by at least one digit)? */
export function looksLikeCode(q: string): boolean {
  return /^[A-Za-z]{2,5}[\s\-_.]*\d/.test(q.trim());
}

/** Escape LIKE/ILIKE metacharacters in free text. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => "\\" + c);
}
