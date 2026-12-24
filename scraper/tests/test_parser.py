from pathlib import Path

import pytest

from neu_scraper.parser import (
    EXPECTED_HEADERS, Equivalency, LayoutChangedError, NeuCourse, dedupe,
    parse_institutions, parse_results, parse_school_page,
)

FIX = Path(__file__).parent / "fixtures"


def load(name: str) -> str:
    return (FIX / name).read_text(encoding="latin-1")


# ---- institutions ---------------------------------------------------------

def test_parse_institutions_from_school_page():
    insts = parse_institutions(load("ccm_school.html"))
    assert len(insts) == 2786
    ccm = next(i for i in insts if i.name == "County College of Morris")
    assert ccm.fice == "007106"
    assert ccm.raw_value == "007106  "
    assert ccm.is_us_code
    foreign = next(i for i in insts if i.fice.startswith("F"))
    assert not foreign.is_us_code
    ap = next(i for i in insts if i.name.startswith("Advanced Placement"))
    assert not ap.is_us_code


def test_parse_institutions_landing_page_is_layout_error():
    with pytest.raises(LayoutChangedError):
        parse_institutions(load("landing.html"))


# ---- school page ------------------------------------------------------------

def test_parse_school_page_ccm():
    page = parse_school_page(load("ccm_school.html"))
    assert len(page.departments) == 29
    assert page.departments[0] == "ACC       "  # raw padded value, posted back verbatim
    assert len(page.courses) == 85
    by_code = {c.code: c for c in page.courses}
    assert by_code["CMP233"].title == "Data Structures and Algorithm"
    assert by_code["CMP241"].title == ""  # 'CMP241 - ' on the site
    assert by_code["BUS233"].title == "Intro to International Busine"


def test_inventory_hash_is_stable_and_sensitive():
    a = parse_school_page(load("ccm_school.html"))
    b = parse_school_page(load("ccm_school.html"))
    assert a.inventory_hash == b.inventory_hash
    b.courses.append(type(b.courses[0])(code="ZZZ999", title="x"))
    assert a.inventory_hash != b.inventory_hash


def test_inventory_hash_ignores_case_spacing_order_and_departments():
    from neu_scraper.parser import inventory_hash_for

    a = parse_school_page(load("ccm_school.html"))
    b = parse_school_page(load("ccm_school.html"))
    b.courses.reverse()
    b.courses[0] = type(b.courses[0])(code=b.courses[0].code.lower(), title=b.courses[0].title.upper() + "  ")
    b.departments = []
    assert a.inventory_hash == b.inventory_hash
    # the same hash can be rebuilt from stored (code, title) pairs, which is what `rehash` does
    assert inventory_hash_for((c.code, c.title) for c in a.courses) == a.inventory_hash


def test_results_page_is_also_a_valid_school_page():
    page = parse_school_page(load("bhcc_dept_MAT.html"))
    assert len(page.departments) == 63
    assert len(page.courses) == 17  # after picking a department the site filters the course dropdown to it


# ---- results table ----------------------------------------------------------

def test_school_page_without_table_gives_no_rows():
    assert parse_results(load("ccm_school.html")) == []


def test_parse_results_ccm_cmp():
    rows = parse_results(load("ccm_dept_CMP.html"))
    assert len(rows) == 11
    by = {tuple(r.transfer_codes): r for r in rows}

    r = by[("CMP128",)]  # NEU code without popup link, elective, empty title
    assert r.neu_courses == [NeuCourse(code="CS 1990", title="")]
    assert r.effective_dates is None and r.nu_core is None and r.nupath is None
    assert not r.is_no_transfer

    r = by[("CMP120",)]
    assert r.neu_courses == [NeuCourse(code="NO TRANSFER", title="")]
    assert r.is_no_transfer

    r = by[("CMP233",)]  # one outside course -> two NEU courses
    assert [c.code for c in r.neu_courses] == ["CS 2700", "CS 2701"]
    assert r.connectors == ["and"]
    assert r.effective_dates == "Fall 2026 to the present"

    r = by[("CMP131",)]
    assert r.neu_courses == [NeuCourse(code="CS 2500", title="")]


def test_parse_results_bhcc_mat_populated_columns():
    rows = parse_results(load("bhcc_dept_MAT.html"))
    assert len(rows) == 18
    by = {tuple(r.transfer_codes): r for r in rows}

    r = by[("MAT281",)]
    assert r.neu_courses == [NeuCourse(code="MATH1341", title="Calculus 1 for Sci/Engr")]
    assert r.effective_dates == "Full Summer 2015 to the present"
    assert r.nu_core == "Math 1"
    assert r.nupath == "NUpath Formal/Quant Reasoning"

    r = by[("MAT172",)]
    assert r.nupath == "NUpath Analyzing/Using Data and NUpath Formal/Quant Reasoning"

    r = by[("MAT285", "MAT291")]  # two outside courses together -> one NEU course
    assert r.neu_courses == [NeuCourse(code="MATH2341", title="Diff Eq and Lin Alg for Engr")]
    assert r.connectors == ["and"]
    assert r.effective_dates is None  # '.' on the site

    # MAT285 alone is a separate rule from MAT285+MAT291
    assert by[("MAT285",)].neu_courses[0].code == "MATH2990"


def test_parse_results_bhcc_eng_leaks_neighbouring_department():
    rows = parse_results(load("bhcc_dept_ENG.html"))
    codes = {c for r in rows for c in r.transfer_codes}
    assert "ENR271" in codes  # the site returns this under 'ENG'; dedupe handles the overlap
    by = {tuple(r.transfer_codes): r for r in rows}
    r = by[("ENG111", "ENG112")]
    assert r.neu_courses[0].code == "ENGW1111"
    assert r.nu_core == "First year writing"
    assert r.nupath == "NUpath 1st Yr Writing"  # leading space stripped


def test_dedupe_by_rule_hash():
    rows = parse_results(load("bhcc_dept_ENG.html")) + parse_results(load("bhcc_dept_ENG.html"))
    assert len(dedupe(rows)) == 13
    mat = parse_results(load("bhcc_dept_MAT.html"))
    assert len(dedupe(mat + rows)) == 13 + 18


def test_changed_headers_raise():
    html = load("ccm_dept_CMP.html").replace("<TD>NUPath</TD>", "<TD>NU Path Attributes</TD>")
    with pytest.raises(LayoutChangedError):
        parse_results(html)


def test_missing_fice_select_raises():
    with pytest.raises(LayoutChangedError):
        parse_results("<html><body><table><tr><td>x</td></tr></table></body></html>")


def test_expected_headers_constant_matches_fixture():
    html = load("ccm_dept_CMP.html")
    for h in EXPECTED_HEADERS:
        assert f"<TD>{h}</TD>" in html


def test_ap_rows_without_outside_course_are_skipped_not_fatal():
    # Advanced Placement pseudo-school, department AAA: every row is 'NO AP CREDIT' with an empty outside-course cell.
    assert parse_results(load("ap_dept_AAA.html")) == []


def test_ap_department_with_exam_names_as_codes():
    rows = parse_results(load("ap_dept_AP.html"))
    assert len(rows) == 42
    assert all(r.transfer_codes for r in rows)
    assert sum(r.is_no_transfer for r in rows) == 4
    by = {tuple(r.transfer_codes): r for r in rows}
    r = by[("ART 2D DESIGN",)]
    assert [c.code for c in r.neu_courses] == ["ARTF1220", "ARTF1990"]


def test_ap_calc_rules_with_same_course_set_in_different_order_dedupe():
    rows = parse_results(load("ap_dept_CALC.html"))
    assert len(rows) == 5
    assert len(dedupe(rows)) == 3  # {AB, SUBGRADE, SUBSCORE} and {AB, BC, SUBGRADE, SUBSCORE} each appear twice


def test_no_ap_credit_counts_as_no_transfer():
    e = Equivalency(transfer_codes=["X"], neu_courses=[NeuCourse(code="NO AP CREDIT", title="")],
                    effective_dates=None, nu_core=None, nupath=None)
    assert e.is_no_transfer


def test_row_without_neu_course_is_still_a_layout_error():
    import re
    html = load("ccm_dept_CMP.html")
    mutated = re.sub(r"(<B>CMP131</B></A></TD>\s*<TD>).*?(</TD>)", r"\1\2", html, count=1, flags=re.S | re.I)
    assert mutated != html
    with pytest.raises(LayoutChangedError):
        parse_results(mutated)
