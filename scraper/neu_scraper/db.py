"""Postgres persistence. Works through Supabase's pooler (no server-side prepared statements)."""
from __future__ import annotations

import logging
import os
import time
from datetime import datetime, timezone
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

from .normalize import is_elective, normalize_code, split_code
from .parser import Equivalency, Institution, SchoolPage, inventory_hash_for

SCHEMA_PATH = Path(__file__).resolve().parents[2] / "db" / "schema.sql"
log = logging.getLogger(__name__)


class DatabaseUnavailable(Exception):
    """The database connection dropped and could not be re-established."""


class Store:
    """A connection that reconnects. Pass db functions through .call(); each is a self-contained transaction, so a retry
    after a dropped connection (laptop sleep, pooler idle timeout) is safe."""

    def __init__(self, url: str, max_attempts: int = 4):
        self.url = url
        self.max_attempts = max_attempts
        self.conn = connect(url)

    def _reconnect(self) -> None:
        try:
            self.conn.close()
        except Exception:  # noqa: BLE001 - already broken
            pass
        self.conn = connect(self.url)

    def call(self, fn, *args, **kwargs):
        last: Exception | None = None
        for attempt in range(1, self.max_attempts + 1):
            try:
                return fn(self.conn, *args, **kwargs)
            except psycopg.OperationalError as exc:
                last = exc
                wait = min(5 * 2 ** (attempt - 1), 60)
                log.warning("database connection lost (%s); reconnecting in %ds (attempt %d/%d)",
                            str(exc).splitlines()[0], wait, attempt, self.max_attempts)
                time.sleep(wait)
                try:
                    self._reconnect()
                except psycopg.OperationalError as exc2:
                    last = exc2
        raise DatabaseUnavailable(f"gave up after {self.max_attempts} attempts: {last}")

    def close(self) -> None:
        try:
            self.conn.close()
        except Exception:  # noqa: BLE001
            pass


def load_dotenv(path: Path) -> None:
    """Tiny .env loader (KEY=VALUE, # comments) so we don't need another dependency."""
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def connect(url: str) -> psycopg.Connection:
    # prepare_threshold=None: Supabase's transaction-mode pooler (port 6543) rejects prepared statements.
    return psycopg.connect(url, prepare_threshold=None, row_factory=dict_row, connect_timeout=20)


def apply_schema(conn: psycopg.Connection) -> None:
    with conn.cursor() as cur:
        cur.execute(SCHEMA_PATH.read_text())
    conn.commit()


def upsert_institutions(conn: psycopg.Connection, insts: list[Institution]) -> int:
    with conn.cursor() as cur:
        cur.executemany(
            """
            insert into institutions (fice, fice_raw, name, is_us_code)
            values (%s, %s, %s, %s)
            on conflict (fice) do update set fice_raw = excluded.fice_raw, name = excluded.name
            """,
            [(i.fice, i.raw_value, i.name, i.is_us_code) for i in insts],
        )
    conn.commit()
    return len(insts)


def institutions_to_scrape(conn: psycopg.Connection, mode: str, older_than_days: int | None) -> list[dict]:
    where = "true"
    params: list = []
    if mode == "resume":
        where = "scraped_at is null"
        if older_than_days is not None:
            where += " or scraped_at < now() - make_interval(days => %s)"
            params.append(older_than_days)
    with conn.cursor() as cur:
        cur.execute(f"select fice, fice_raw, name, inventory_hash, scraped_at from institutions where {where} order by name", params)
        return cur.fetchall()


def rehash_institutions(conn: psycopg.Connection) -> int:
    """Recompute every scraped school's inventory_hash from its stored course list (no requests).

    Run once after the hash function changes, so the next incremental run compares like with like instead of
    re-scraping every school."""
    conn.commit()
    with conn.cursor() as cur:
        cur.execute("select fice, code, title from transfer_courses order by fice")
        by_fice: dict[str, list[tuple[str, str]]] = {}
        for r in cur.fetchall():
            by_fice.setdefault(r["fice"], []).append((r["code"], r["title"]))
        cur.execute("select fice from institutions where scraped_at is not null")
        scraped = [r["fice"] for r in cur.fetchall()]
        cur.executemany(
            "update institutions set inventory_hash = %s where fice = %s",
            [(inventory_hash_for(by_fice.get(f, [])), f) for f in scraped],
        )
    conn.commit()
    return len(scraped)


def start_run(conn: psycopg.Connection, mode: str) -> int:
    with conn.cursor() as cur:
        cur.execute("insert into scrape_runs (mode) values (%s) returning id", (mode,))
        run_id = cur.fetchone()["id"]
    conn.commit()
    return run_id


def refresh_summary(conn: psycopg.Connection) -> None:
    """Rebuild the NEU-course summary the web app searches against."""
    with conn.cursor() as cur:
        cur.execute("refresh materialized view neu_course_summary")
    conn.commit()


def update_run(conn: psycopg.Connection, run_id: int, **fields) -> None:
    sets = ", ".join(f"{k} = %s" for k in fields)
    with conn.cursor() as cur:
        cur.execute(f"update scrape_runs set {sets} where id = %s", [*fields.values(), run_id])
    conn.commit()
    refresh_summary(conn)


def finish_run(conn: psycopg.Connection, run_id: int, status: str, note: str | None = None, **fields) -> None:
    update_run(conn, run_id, status=status, note=note, finished_at=datetime.now(timezone.utc), **fields)


def mark_checked(conn: psycopg.Connection, fice: str) -> None:
    with conn.cursor() as cur:
        cur.execute("update institutions set checked_at = now() where fice = %s", (fice,))
    conn.commit()


def write_school(conn: psycopg.Connection, fice: str, page: SchoolPage, rules: list[Equivalency]) -> int:
    """Replace everything known about one school in a single transaction."""
    conn.commit()  # end any implicit transaction a prior SELECT opened, so the block below is a real transaction
    with conn.transaction():
        with conn.cursor() as cur:
            cur.execute("delete from equivalencies where fice = %s", (fice,))
            cur.execute("delete from transfer_courses where fice = %s", (fice,))
            cur.executemany(
                "insert into transfer_courses (fice, code, code_norm, subject, title) values (%s, %s, %s, %s, %s) on conflict do nothing",
                [(fice, c.code, normalize_code(c.code), split_code(normalize_code(c.code))[0], c.title) for c in page.courses],
            )
            for r in rules:
                neu_norms = [normalize_code(c.code) for c in r.neu_courses]
                cur.execute(
                    """
                    insert into equivalencies (fice, rule_hash, transfer_codes, neu_codes, neu_titles, connectors,
                                               effective_dates, nu_core, nupath, is_no_transfer, is_elective)
                    values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    on conflict (fice, rule_hash) do update set
                        transfer_codes = excluded.transfer_codes, neu_codes = excluded.neu_codes,
                        neu_titles = excluded.neu_titles, connectors = excluded.connectors,
                        effective_dates = excluded.effective_dates, nu_core = excluded.nu_core,
                        nupath = excluded.nupath, is_no_transfer = excluded.is_no_transfer,
                        is_elective = excluded.is_elective, scraped_at = now()
                    returning id
                    """,
                    (
                        fice, r.rule_hash, r.transfer_codes, [c.code for c in r.neu_courses],
                        [c.title for c in r.neu_courses], r.connectors, r.effective_dates, r.nu_core, r.nupath,
                        r.is_no_transfer, bool(neu_norms) and all(is_elective(n) for n in neu_norms),
                    ),
                )
                eq_id = cur.fetchone()["id"]
                links = set()
                for code in r.transfer_codes:
                    n = normalize_code(code)
                    links.add((eq_id, "transfer", n, *split_code(n)))
                for n in neu_norms:
                    if n and not r.is_no_transfer:
                        links.add((eq_id, "neu", n, *split_code(n)))
                cur.executemany(
                    "insert into equivalency_courses (equivalency_id, side, code_norm, subject, number) values (%s, %s, %s, %s, %s) on conflict do nothing",
                    sorted(links),
                )
            cur.execute(
                """
                update institutions set inventory_hash = %s, scraped_at = now(), checked_at = now(),
                       course_count = %s, rule_count = %s
                where fice = %s
                """,
                (page.inventory_hash, len(page.courses), len(rules), fice),
            )
    return len(rules)


def counts(conn: psycopg.Connection) -> dict:
    with conn.cursor() as cur:
        cur.execute(
            """
            select
              (select count(*) from institutions) as institutions,
              (select count(*) from institutions where scraped_at is not null) as institutions_scraped,
              (select count(*) from transfer_courses) as transfer_courses,
              (select count(*) from equivalencies) as equivalencies,
              (select count(*) from equivalencies where not is_no_transfer) as equivalencies_transferable,
              (select count(*) from equivalency_courses) as equivalency_courses,
              (select max(scraped_at) from equivalencies) as last_scraped_at
            """
        )
        return cur.fetchone()


# ---------------------------------------------------------------------------
# Step 4: College Scorecard join

def institutions_for_scorecard(conn: psycopg.Connection) -> list[tuple[str, str]]:
    with conn.cursor() as cur:
        cur.execute("select fice, name from institutions where is_us_code order by fice")
        return [(r["fice"], r["name"]) for r in cur.fetchall()]


def write_scorecard(conn: psycopg.Connection, matches: dict) -> None:
    """Set Scorecard columns for matched schools and clear them for US-coded schools that no longer match."""
    from .scorecard import CONTROL, SECTOR  # local import avoids a cycle
    conn.commit()  # a prior SELECT leaves an implicit transaction open; inside it conn.transaction() would only be a savepoint
    with conn.transaction():
        with conn.cursor() as cur:
            cur.execute(
                """update institutions set scorecard_unitid = null, scorecard_name = null, scorecard_match = null,
                          city = null, state = null, sector = null, control = null,
                          tuition_in_state = null, tuition_out_state = null, scorecard_updated_at = now()
                    where is_us_code and not (fice = any(%s))""",
                (list(matches.keys()),),
            )
            cur.executemany(
                """update institutions set scorecard_unitid = %s, scorecard_name = %s, scorecard_match = %s,
                          city = %s, state = %s, sector = %s, control = %s,
                          tuition_in_state = %s, tuition_out_state = %s, scorecard_updated_at = now()
                    where fice = %s""",
                [(m.row.unitid, m.row.name, m.method, m.row.city, m.row.state,
                  SECTOR.get(m.row.iclevel or 0), CONTROL.get(m.row.control or 0),
                  m.row.tuition_in, m.row.tuition_out, m.fice) for m in matches.values()],
            )
    conn.commit()
