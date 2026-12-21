import pytest

from neu_scraper.normalize import display_code, is_elective, normalize_code, split_code


@pytest.mark.parametrize("raw", ["CS3200", "CS 3200", "cs-3200", "cs_3200", "CS  3200", " Cs 3200 ", "cs.3200", "CS 3200"])
def test_variants_collapse(raw):
    assert normalize_code(raw) == "CS3200"


def test_padded_source_format():
    assert normalize_code("CS  2500") == "CS2500"
    assert normalize_code("MATH2280") == "MATH2280"


def test_keeps_suffix_letters_and_leading_zeros():
    assert normalize_code("ENGW 1111H") == "ENGW1111H"
    assert normalize_code("MAT-097") == "MAT097"


def test_strips_bom_and_zero_width():
    assert normalize_code("MAT100﻿") == "MAT100"
    assert display_code("Topics in Career Mathematics﻿") == "Topics in Career Mathematics"


def test_empty_and_none():
    assert normalize_code("") == ""
    assert normalize_code(None) == ""


def test_display_code_collapses_whitespace():
    assert display_code("CS  2500 ") == "CS 2500"
    assert display_code("NO TRANSFER") == "NO TRANSFER"


@pytest.mark.parametrize("norm,expected", [
    ("CS3200", ("CS", "3200")),
    ("MAT097", ("MAT", "097")),
    ("ENGW1111H", ("ENGW", "1111H")),
    ("NOTRANSFER", ("NOTRANSFER", "")),
    ("3200", ("", "3200")),
])
def test_split_code(norm, expected):
    assert split_code(norm) == expected


def test_is_elective():
    assert is_elective("CS1990")
    assert is_elective("MATH2990")
    assert is_elective("ENGW1990")
    assert not is_elective("CS2500")
    assert not is_elective("MATH1990X")
    assert not is_elective("NOTRANSFER")
