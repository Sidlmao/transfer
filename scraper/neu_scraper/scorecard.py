"""Join institutions to the US College Scorecard (state, 2-year/4-year, control, tuition).

Northeastern's dropdown uses FICE codes; Scorecard uses OPE IDs. The two numbering systems coincide for most
schools (Bunker Hill CC is 011210 in both) but not all (County College of Morris is FICE 007106, OPEID 007729).
So: match on the 6-digit code, but reject the match when the two names share no meaningful word; then try an exact
normalized-name match for whatever is left. Foreign ('F...') and exam-credit codes are skipped.
"""
from __future__ import annotations

import csv
import io
import json
import logging
import re
import time
import zipfile
from collections import defaultdict
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

import requests

from .client import USER_AGENT

log = logging.getLogger(__name__)

SCORECARD_URL = "https://ed-public-download.scorecard.network/downloads/Most-Recent-Cohorts-Institution.zip"
CACHE_PATH = Path(__file__).resolve().parents[1] / ".cache" / "scorecard-institution.zip"
# Committed copy of just the columns below (~6,700 rows, ~400 KB): the download host refuses GitHub's runners, and the
# data is annual, so the weekly job reads this file. Refresh it with `scorecard --refresh` and commit the result.
TRIMMED_PATH = Path(__file__).resolve().parents[1] / "data" / "scorecard-institution.csv"
SOURCE_PATH = TRIMMED_PATH.with_name("scorecard-source.json")
MAX_CACHE_AGE_DAYS = 30
REQUIRED_COLUMNS = ["UNITID", "OPEID6", "INSTNM", "CITY", "STABBR", "CONTROL", "ICLEVEL", "MAIN", "CURROPER",
                    "TUITIONFEE_IN", "TUITIONFEE_OUT"]
MIN_ROWS = 5000  # the file had 6,681 rows in late 2026

# Renamed schools whose Northeastern name shares no word with the Scorecard name, verified by hand.
CONFIRMED_CODE_MATCHES = {
    "002165",  # Mass College of Pharmacy & Allied Health Sciences -> MCPHS University
    "007466",  # Laboratory Institute of Merchandising -> LIM College
}

SECTOR = {1: "4-year", 2: "2-year", 3: "less than 2-year"}
CONTROL = {1: "public", 2: "private nonprofit", 3: "private for-profit"}

# Words too generic to prove two names refer to the same school.
_STOP = {"the", "of", "and", "at", "in", "a", "an", "for", "college", "university", "community", "state", "institute",
         "school", "campus", "technical", "tech", "system", "district", "all", "campuses", "main", "co", "cm", "dist"}
_ALIASES = {"univ": "university", "cc": "community college", "ccc": "county community college", "st": "saint",
            "umass": "massachusetts", "suny": "state university new york", "cuny": "city university new york"}


class ScorecardLayoutError(Exception):
    """The downloaded file no longer has the columns this module depends on."""


class ScorecardDownloadError(Exception):
    """The Scorecard host would not serve the file, even after retries. Exit 1, not a layout change."""


@dataclass(frozen=True)
class ScorecardRow:
    unitid: int
    opeid6: str
    name: str
    city: str
    state: str
    control: int | None
    iclevel: int | None
    main: bool
    operating: bool
    tuition_in: int | None
    tuition_out: int | None


def tokens(name: str) -> list[str]:
    s = name.lower().replace("&", " and ").replace("-", " ")
    s = re.sub(r"[^a-z0-9 ]", " ", s)
    out: list[str] = []
    for w in s.split():
        out.extend(_ALIASES.get(w, w).split())
    return [w for w in out if w not in _STOP]


def name_key(name: str) -> str:
    return " ".join(tokens(name))


def _int(v: str) -> int | None:
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return None


def download(path: Path = CACHE_PATH, max_age_days: int = MAX_CACHE_AGE_DAYS, force: bool = False,
             attempts: int = 4) -> Path:
    if not force and path.exists() and time.time() - path.stat().st_mtime < max_age_days * 86400:
        log.info("using cached Scorecard file %s", path)
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".part")
    last: Exception | None = None
    for attempt in range(1, attempts + 1):
        log.info("downloading %s (attempt %d/%d)", SCORECARD_URL, attempt, attempts)
        try:
            with requests.get(SCORECARD_URL, headers={"User-Agent": USER_AGENT}, timeout=300, stream=True) as resp:
                resp.raise_for_status()
                with open(tmp, "wb") as fh:
                    for chunk in resp.iter_content(1 << 20):
                        fh.write(chunk)
            tmp.replace(path)
            log.info("saved %s (%.1f MB)", path, path.stat().st_size / 1e6)
            return path
        except requests.RequestException as exc:  # refused, reset, 403/429/5xx, timeout: the host is flaky from CI
            last = exc
            if attempt < attempts:
                wait = 10 * 3 ** (attempt - 1)  # 10 s, 30 s, 90 s
                log.warning("Scorecard download failed (%s), retrying in %ds", exc, wait)
                time.sleep(wait)
    raise ScorecardDownloadError(f"could not download the College Scorecard file after {attempts} attempts: {last}")


@contextmanager
def _open_csv(path: Path):
    """Yield a csv.DictReader over the Scorecard CSV, whether `path` is the official zip or a plain .csv."""
    if path.suffix.lower() == ".zip":
        with zipfile.ZipFile(path) as zf:
            names = [n for n in zf.namelist() if n.lower().endswith(".csv")]
            if len(names) != 1:
                raise ScorecardLayoutError(f"expected one CSV in the zip, found {names}")
            with zf.open(names[0]) as raw:
                yield csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline=""))
    else:
        with open(path, encoding="utf-8-sig", newline="") as fh:
            yield csv.DictReader(fh)


def trim(src: Path, out: Path = TRIMMED_PATH, source_note: Path = SOURCE_PATH) -> int:
    """Write only REQUIRED_COLUMNS of the Scorecard file to `out`, plus a small provenance file. Returns rows written."""
    out.parent.mkdir(parents=True, exist_ok=True)
    with _open_csv(src) as reader:
        missing = [c for c in REQUIRED_COLUMNS if c not in (reader.fieldnames or [])]
        if missing:
            raise ScorecardLayoutError(f"Scorecard CSV is missing columns {missing}")
        tmp = out.with_suffix(".part")
        n = 0
        with open(tmp, "w", encoding="utf-8", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=REQUIRED_COLUMNS, lineterminator="\n")
            w.writeheader()
            for r in reader:
                w.writerow({c: r[c] for c in REQUIRED_COLUMNS})
                n += 1
        tmp.replace(out)
    source_note.write_text(json.dumps({
        "source": SCORECARD_URL,
        "downloaded": time.strftime("%Y-%m-%d", time.gmtime(src.stat().st_mtime)),
        "columns": REQUIRED_COLUMNS,
        "rows": n,
        "note": "College Scorecard, Most Recent Institution-Level Data (U.S. Department of Education, public domain). "
                "Regenerate with: python -m neu_scraper.main scorecard --refresh",
    }, indent=1) + "\n")
    return n


def load_rows(path: Path) -> list[ScorecardRow]:
    with _open_csv(path) as reader:
        missing = [c for c in REQUIRED_COLUMNS if c not in (reader.fieldnames or [])]
        if missing:
            raise ScorecardLayoutError(f"Scorecard CSV is missing columns {missing}")
        rows = []
        for r in reader:
            opeid6 = (r["OPEID6"] or "").strip()
            if len(opeid6) != 6:
                continue
            rows.append(ScorecardRow(
                unitid=_int(r["UNITID"]) or 0, opeid6=opeid6, name=r["INSTNM"].strip(), city=r["CITY"].strip(),
                state=r["STABBR"].strip(), control=_int(r["CONTROL"]), iclevel=_int(r["ICLEVEL"]),
                main=r["MAIN"] == "1", operating=r["CURROPER"] == "1",
                tuition_in=_int(r["TUITIONFEE_IN"]), tuition_out=_int(r["TUITIONFEE_OUT"]),
            ))
    if len(rows) < MIN_ROWS:
        raise ScorecardLayoutError(f"only {len(rows)} usable rows in Scorecard file (expected >= {MIN_ROWS})")
    return rows


def pick(rows: list[ScorecardRow]) -> ScorecardRow:
    """Several Scorecard rows can share an OPEID6 (branch campuses): prefer main, operating, with tuition data."""
    return sorted(rows, key=lambda r: (not r.main, not r.operating, r.tuition_in is None, r.unitid))[0]


@dataclass(frozen=True)
class Match:
    fice: str
    row: ScorecardRow
    method: str  # 'opeid' | 'name'


def match(institutions: list[tuple[str, str]], rows: list[ScorecardRow]) -> dict[str, Match]:
    """institutions: (fice, name) for US-coded schools. Returns matches keyed by fice."""
    by_code: dict[str, list[ScorecardRow]] = defaultdict(list)
    by_name: dict[str, list[ScorecardRow]] = defaultdict(list)
    for r in rows:
        by_code[r.opeid6].append(r)
        by_name[name_key(r.name)].append(r)

    def by_exact_name(name: str) -> ScorecardRow | None:
        cands = by_name.get(name_key(name))
        if cands and len({c.opeid6 for c in cands}) == 1:
            return pick(cands)
        return None

    out: dict[str, Match] = {}
    for fice, name in institutions:
        cands = by_code.get(fice)
        if cands:
            r = pick(cands)
            if fice in CONFIRMED_CODE_MATCHES or set(tokens(name)) & set(tokens(r.name)):
                out[fice] = Match(fice, r, "opeid")
                continue
            log.info("code %s: %r vs Scorecard %r share no words; not trusting the code", fice, name, r.name)
        r = by_exact_name(name)
        if r is not None:
            out[fice] = Match(fice, r, "name")
    return out


def summarize(institutions: list[tuple[str, str]], matches: dict[str, Match], total_institutions: int) -> dict:
    n = len(institutions)
    by_method = {"opeid": 0, "name": 0}
    sectors: dict[str, int] = defaultdict(int)
    with_tuition = 0
    for m in matches.values():
        by_method[m.method] += 1
        sectors[SECTOR.get(m.row.iclevel or 0, "unknown")] += 1
        with_tuition += m.row.tuition_in is not None
    return {
        "institutions_total": total_institutions,
        "institutions_us_coded": n,
        "matched": len(matches),
        "matched_by_code": by_method["opeid"],
        "matched_by_name": by_method["name"],
        "unmatched_us_coded": n - len(matches),
        "match_rate_us_coded": round(len(matches) / n, 4) if n else None,
        "match_rate_all": round(len(matches) / total_institutions, 4) if total_institutions else None,
        "matched_with_tuition": with_tuition,
        "matched_by_sector": dict(sectors),
    }
