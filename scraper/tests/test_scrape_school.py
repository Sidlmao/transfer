"""Schools whose department page the server cannot build are scraped one course at a time."""
from pathlib import Path

import pytest

from neu_scraper import client as client_mod
from neu_scraper.client import Client, FetchError, RejectedError
from neu_scraper.main import MAX_COURSE_FALLBACKS, scrape_school

FIX = Path(__file__).parent / "fixtures"
SCHOOL = (FIX / "ccm_school.html").read_text()
DEPT = (FIX / "ccm_dept_CMP.html").read_text()


class FakeClient:
    def __init__(self, dept_fails: bool):
        self.dept_fails = dept_fails
        self.course_requests: list[str] = []
        self.requests_made = 0

    def school_page(self, fice_raw):
        return SCHOOL

    def department_page(self, fice_raw, dept):
        if self.dept_fails:
            raise FetchError("gave up after 2 attempts: timeout")
        return DEPT

    def course_page(self, fice_raw, code):
        self.course_requests.append(code)
        return DEPT  # any results page will do: the rows are deduped


def test_department_failure_falls_back_to_every_course():
    fake = FakeClient(dept_fails=True)
    page, rules, stats = scrape_school(fake, "007106  ")
    assert stats["failed_departments"] == len(page.departments)
    assert stats["raw_rows"] == 0
    # every course in the dropdown was asked for individually, with no cap
    assert len(fake.course_requests) == len(page.courses) > MAX_COURSE_FALLBACKS
    assert stats["still_missing"] == 0
    assert rules  # the per-course answers still produced rules


def test_department_success_keeps_the_fallback_cap():
    fake = FakeClient(dept_fails=False)
    page, rules, stats = scrape_school(fake, "007106  ")
    assert stats["failed_departments"] == 0
    assert len(fake.course_requests) <= MAX_COURSE_FALLBACKS


class _Resp:
    def __init__(self, text, status=200):
        self.text, self.status_code, self.encoding = text, status, "latin-1"

    def raise_for_status(self):
        pass


def test_request_rejected_page_is_a_fetch_error_without_retries(monkeypatch):
    c = Client(delay=0, jitter=0, max_attempts=6)
    calls = {"n": 0}

    def fake_post(url, data=None, timeout=None):
        calls["n"] += 1
        return _Resp("<html><head><title>Request Rejected</title></head><body>The requested URL was rejected.</body></html>")

    monkeypatch.setattr(c.session, "post", fake_post)
    monkeypatch.setattr(client_mod.time, "sleep", lambda s: None)
    with pytest.raises(RejectedError):
        c.department_page("F00861  ", "COURSES   ")
    assert calls["n"] == 1


def test_department_page_tries_at_most_twice(monkeypatch):
    import requests

    c = Client(delay=0, jitter=0, max_attempts=6)
    calls = {"n": 0}

    def fake_post(url, data=None, timeout=None):
        calls["n"] += 1
        raise requests.ReadTimeout("timed out")

    monkeypatch.setattr(c.session, "post", fake_post)
    monkeypatch.setattr(client_mod.time, "sleep", lambda s: None)
    with pytest.raises(FetchError):
        c.department_page("F00861  ", "COURSES   ")
    assert calls["n"] == 2
    calls["n"] = 0
    with pytest.raises(FetchError):
        c.course_page("F00861  ", "X")
    assert calls["n"] == 6
