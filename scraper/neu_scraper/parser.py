"""HTML parsing for the three page shapes the ASP form returns.

Every parser raises LayoutChangedError when the structure it depends on is
missing, so a silent site redesign turns into a loud failure instead of an
empty database.
"""
from __future__ import annotations

import hashlib
from dataclasses import dataclass, field

from bs4 import BeautifulSoup, Tag

from .normalize import display_code, normalize_code

EXPECTED_HEADERS = ["Transfer Course(s)", "NEU Course(s)", "Effective Dates", "NU Core", "NUPath"]
MIN_INSTITUTIONS = 2000  # the list had 2,787 entries on 2026-12-20
NO_TRANSFER = "NO TRANSFER"  # also seen: "NO AP CREDIT" on the Advanced Placement pseudo-school


class LayoutChangedError(Exception):
    """The page no longer looks like the one this parser was written against."""


@dataclass(frozen=True)
class Institution:
    fice: str  # trimmed, e.g. '007106' or 'F00380'
    raw_value: str  # exact option value to POST back, e.g. '007106  '
    name: str

    @property
    def is_us_code(self) -> bool:
        return len(self.fice) == 6 and self.fice.isdigit() and not self.fice.startswith("9")


@dataclass(frozen=True)
class TransferCourse:
    code: str
    title: str


@dataclass(frozen=True)
class NeuCourse:
    code: str  # display form, e.g. 'CS 2500' or 'NO TRANSFER'
    title: str


def inventory_hash_for(pairs) -> str:
    """Fingerprint of a school's course list from (code, title) pairs; case and spacing are ignored.

    The site builds the dropdown from a case-insensitive query, so the same school can come back as
    'Concurrent and Parallel Progr' on one fetch and 'Concurrent and parallel progr' on the next. Folding case keeps
    those from counting as a change. Departments are left out: they are derived from the courses, and leaving them out
    lets the hash be recomputed from the stored course list without a request."""
    h = hashlib.sha1()
    for key in sorted({" ".join(f"{code}|{title}".casefold().split()) for code, title in pairs}):
        h.update(key.encode() + b"\n")
    return h.hexdigest()


@dataclass
class SchoolPage:
    departments: list[str]  # raw option values incl. padding, e.g. 'CMP       '
    courses: list[TransferCourse]

    @property
    def inventory_hash(self) -> str:
        return inventory_hash_for((c.code, c.title) for c in self.courses)


@dataclass
class Equivalency:
    transfer_codes: list[str]
    neu_courses: list[NeuCourse]
    effective_dates: str | None
    nu_core: str | None
    nupath: str | None
    connectors: list[str] = field(default_factory=list)  # usually ['and']

    @property
    def is_no_transfer(self) -> bool:
        return any(c.code.upper().startswith("NO ") for c in self.neu_courses)

    @property
    def rule_hash(self) -> str:
        key = "|".join(sorted(normalize_code(c) for c in self.transfer_codes))
        key += "=>" + "|".join(sorted(normalize_code(c.code) for c in self.neu_courses))
        return hashlib.sha1(key.encode()).hexdigest()


def _soup(html: str) -> BeautifulSoup:
    return BeautifulSoup(html, "html.parser")


def _select(soup: BeautifulSoup, name: str) -> Tag:
    sel = soup.find("select", attrs={"name": name})
    if sel is None:
        raise LayoutChangedError(f"<select name={name!r}> not found")
    return sel


def _options(sel: Tag) -> list[tuple[str, str]]:
    out = []
    for opt in sel.find_all("option"):
        value = opt.get("value", "")
        if value is None or not value.strip():
            continue
        out.append((value, opt.get_text().strip()))
    return out


def parse_institutions(html: str) -> list[Institution]:
    """The page returned by SiteEntered=True."""
    soup = _soup(html)
    opts = _options(_select(soup, "FICE"))
    if len(opts) < MIN_INSTITUTIONS:
        raise LayoutChangedError(f"only {len(opts)} institutions in FICE list (expected >= {MIN_INSTITUTIONS})")
    return [Institution(fice=v.strip(), raw_value=v, name=n) for v, n in opts]


def parse_school_page(html: str) -> SchoolPage:
    """The page returned by SiteEntered=FICE (department + course dropdowns)."""
    soup = _soup(html)
    _select(soup, "FICE")  # still on the right page
    depts = [v for v, _ in _options(_select(soup, "tseg"))]
    courses = []
    for value, text in _options(_select(soup, "TransferCourse")):
        code = value.strip()
        title = ""
        if " - " in text:
            _, title = text.split(" - ", 1)
        courses.append(TransferCourse(code=code, title=display_code(title)))
    return SchoolPage(departments=depts, courses=courses)


def _find_results_table(soup: BeautifulSoup) -> Tag | None:
    for table in soup.find_all("table"):
        first = table.find("tr")
        if first is None:
            continue
        headers = [td.get_text(strip=True) for td in first.find_all("td", recursive=False)]
        if headers == EXPECTED_HEADERS:
            return table
        if "Transfer Course(s)" in headers or "NEU Course(s)" in headers:
            raise LayoutChangedError(f"results table headers changed: {headers!r}")
    return None


def _parse_neu_cell(td: Tag) -> list[NeuCourse]:
    courses = []
    for b in td.find_all("b"):
        text = b.get_text(" ", strip=True)
        if not text:
            continue
        if " - " in text:
            code, title = text.split(" - ", 1)
        elif text.endswith(" -") or text.endswith("-"):
            code, title = text.rstrip(" -"), ""
        else:
            code, title = text, ""
        courses.append(NeuCourse(code=display_code(code), title=display_code(title)))
    return courses


def parse_results(html: str) -> list[Equivalency]:
    """The page returned after selecting a department (or a single course).

    Returns [] when the page is valid but carries no results table.
    """
    soup = _soup(html)
    _select(soup, "FICE")
    table = _find_results_table(soup)
    if table is None:
        return []
    rows: list[Equivalency] = []
    for tr in table.find_all("tr")[1:]:
        tds = tr.find_all("td", recursive=False)
        if len(tds) != 5:
            raise LayoutChangedError(f"results row has {len(tds)} cells, expected 5")
        transfer_codes = [display_code(b.get_text()) for b in tds[0].find_all("b")]
        transfer_codes = [c for c in transfer_codes if c]
        connectors = [i.get_text(strip=True).lower() for i in tds[0].find_all("i")]
        connectors += [i.get_text(strip=True).lower() for i in tds[1].find_all("i")]
        neu = _parse_neu_cell(tds[1])
        if not neu:
            raise LayoutChangedError(f"results row missing NEU course: {tr.get_text(' ', strip=True)[:120]!r}")
        if not transfer_codes:
            # Data quirk, not a layout change: the Advanced Placement pseudo-school lists "NO AP CREDIT" rows with an
            # empty outside-course cell. Nothing to key the rule on, so skip the row.
            if tds[0].find("b") is None:
                raise LayoutChangedError(f"results row has no <b> in the transfer cell: {tr.get_text(' ', strip=True)[:120]!r}")
            continue
        eff = tds[2].get_text(" ", strip=True)
        rows.append(
            Equivalency(
                transfer_codes=transfer_codes,
                neu_courses=neu,
                effective_dates=None if eff in ("", ".") else eff,
                nu_core=tds[3].get_text(" ", strip=True) or None,
                nupath=tds[4].get_text(" ", strip=True) or None,
                connectors=sorted(set(connectors)),
            )
        )
    return rows


def dedupe(rows: list[Equivalency]) -> list[Equivalency]:
    seen: dict[str, Equivalency] = {}
    for r in rows:
        seen.setdefault(r.rule_hash, r)
    return list(seen.values())
