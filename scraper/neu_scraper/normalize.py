"""Course-code normalization shared by the scraper and (via SQL) the search API.

"CS 3200", "CS3200", "cs-3200", "CS  3200", "cs_3200" all normalize to "CS3200".
"""
from __future__ import annotations

import re

_NON_ALNUM = re.compile(r"[^A-Z0-9]+")
_SPLIT = re.compile(r"^([A-Z]+)([0-9].*)?$")
_ZERO_WIDTH = str.maketrans("", "", "﻿​ ")


def normalize_code(raw: str) -> str:
    """Uppercase and strip every non-alphanumeric character."""
    if raw is None:
        return ""
    return _NON_ALNUM.sub("", raw.translate(_ZERO_WIDTH).upper())


def display_code(raw: str) -> str:
    """Collapse internal whitespace: 'CS  2500 ' -> 'CS 2500'."""
    return " ".join(raw.translate(_ZERO_WIDTH).split())


def split_code(norm: str) -> tuple[str, str]:
    """Split a normalized code into (subject, number).

    'CS3200' -> ('CS', '3200'); 'MAT097' -> ('MAT', '097'); 'ENGW1111H' -> ('ENGW', '1111H').
    Codes with no leading letters or no number return what they have.
    """
    m = _SPLIT.match(norm)
    if not m:
        return ("", norm)
    return (m.group(1), m.group(2) or "")


def is_elective(norm: str) -> bool:
    """NEU placeholder electives end in 990 (CS1990, MATH2990, ENGW1990...)."""
    _, number = split_code(norm)
    return number.endswith("990") and len(number) == 4
