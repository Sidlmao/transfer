"""Polite HTTP client: one request at a time, fixed delay, retries with backoff."""
from __future__ import annotations

import logging
import random
import time

import requests

log = logging.getLogger(__name__)

BASE_URL = "https://ugadmissions.northeastern.edu/transfercredit/TransferCreditEvaluatedStudent2.asp"
USER_AGENT = (
    "neu-transfer-search/0.1 (student project; unofficial reverse transfer-credit search; "
    "one request at a time with a delay; contact via the repository issue tracker)"
)
RETRY_STATUSES = {429, 500, 502, 503, 504}


class FetchError(Exception):
    pass


class Client:
    def __init__(self, delay: float = 1.5, jitter: float = 0.5, max_attempts: int = 6, timeout: float = 45.0):
        self.delay = delay
        self.jitter = jitter
        self.max_attempts = max_attempts
        self.timeout = timeout
        self.session = requests.Session()
        self.session.headers["User-Agent"] = USER_AGENT
        self.requests_made = 0
        self._last_request_at = 0.0

    def _pace(self) -> None:
        wait = self.delay + random.uniform(0, self.jitter) - (time.monotonic() - self._last_request_at)
        if wait > 0:
            time.sleep(wait)

    def _post(self, data: dict[str, str]) -> str:
        last_exc: Exception | None = None
        for attempt in range(1, self.max_attempts + 1):
            self._pace()
            self._last_request_at = time.monotonic()
            self.requests_made += 1
            try:
                resp = self.session.post(BASE_URL, data=data, timeout=self.timeout)
                if resp.status_code in RETRY_STATUSES:
                    raise FetchError(f"HTTP {resp.status_code}")
                resp.raise_for_status()
                # The server sends no charset; the content is ASCII/latin-1 in practice.
                resp.encoding = resp.encoding or "latin-1"
                return resp.text
            except (requests.RequestException, FetchError) as exc:
                last_exc = exc
                backoff = min(2**attempt, 60) + random.uniform(0, 1)
                log.warning("request failed (%s) attempt %d/%d, retrying in %.0fs", exc, attempt, self.max_attempts, backoff)
                time.sleep(backoff)
        raise FetchError(f"gave up after {self.max_attempts} attempts: {last_exc}")

    def institutions_page(self) -> str:
        return self._post({"SiteEntered": "True"})

    def school_page(self, fice_raw: str) -> str:
        return self._post({"SiteEntered": "FICE", "FICE": fice_raw})

    def department_page(self, fice_raw: str, dept_raw: str) -> str:
        return self._post({"SiteEntered": "TSeg", "FICE": fice_raw, "tseg": dept_raw, "TransferCourse": ""})

    def course_page(self, fice_raw: str, course_code: str) -> str:
        return self._post({"SiteEntered": "undefined", "FICE": fice_raw, "tseg": "", "TransferCourse": course_code})
