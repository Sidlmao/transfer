"""CLI entry point.

  python -m neu_scraper.main init-db
  python -m neu_scraper.main scrape                 # resume: schools never scraped
  python -m neu_scraper.main scrape --full          # every school, department level
  python -m neu_scraper.main scrape --incremental   # weekly: refetch school pages, re-scrape only changed ones
  python -m neu_scraper.main scrape --dry-run out.jsonl --limit 3   # no database, write JSON lines
  python -m neu_scraper.main scorecard             # fill state/sector/tuition from the committed Scorecard extract
  python -m neu_scraper.main scorecard --refresh   # yearly: download the official file, rewrite scraper/data/, commit
  python -m neu_scraper.main stats
  python -m neu_scraper.main rehash                 # after changing inventory_hash: recompute it offline for every school

Exit codes: 0 ok (a few unreachable schools are tolerated and retried next run), 1 too many schools failed, the run
was interrupted or the database went away, 2 page layout changed (parser could not understand the site).
"""
from __future__ import annotations

import argparse
import math
import json
import logging
import os
import sys
import time
from dataclasses import asdict
from pathlib import Path

from . import db
from .client import Client, FetchError
from .parser import Equivalency, LayoutChangedError, SchoolPage, dedupe, parse_institutions, parse_results, parse_school_page

log = logging.getLogger("neu_scraper")
ROOT = Path(__file__).resolve().parents[2]
MAX_COURSE_FALLBACKS = 40  # per school: codes in the dropdown that no department query returned


def scrape_school(client: Client, fice_raw: str) -> tuple[SchoolPage, list[Equivalency], dict]:
    page = parse_school_page(client.school_page(fice_raw))
    rows: list[Equivalency] = []
    failed_depts: list[str] = []
    for dept in page.departments:
        try:
            rows.extend(parse_results(client.department_page(fice_raw, dept)))
        except FetchError as exc:
            # Schools with hundreds of courses in one department: the server cannot build that page before its
            # firewall cuts it off. Every course is still answerable one at a time, so fall back to that below.
            failed_depts.append(dept.strip())
            log.warning("%s department %r unavailable (%s); fetching its courses one by one", fice_raw.strip(), dept.strip(), exc)
    raw_count = len(rows)
    # Courses listed in the dropdown but absent from every department result: ask for them one by one.
    seen = {c for r in rows for c in r.transfer_codes}
    missing = [c.code for c in page.courses if c.code not in seen]
    cap = len(missing) if failed_depts else MAX_COURSE_FALLBACKS  # a failed department means every course is missing
    fallbacks = 0
    for code in missing[:cap]:
        rows.extend(parse_results(client.course_page(fice_raw, code)))
        fallbacks += 1
    rules = dedupe(rows)
    stats = {"departments": len(page.departments), "failed_departments": len(failed_depts), "courses": len(page.courses),
             "raw_rows": raw_count, "fallback_requests": fallbacks, "still_missing": max(0, len(missing) - fallbacks),
             "rules": len(rules)}
    return page, rules, stats


def failures_tolerated(attempted: int) -> int:
    """How many unreachable schools a run may have and still exit 0: 3, or 2% of the schools attempted if more.

    Northeastern's server drops the odd request even after six retries; a school that fails keeps no scrape date, so the
    next run picks it up again. Anything beyond this is a real outage and should turn the Actions job red."""
    return max(3, math.ceil(attempted * 0.02))


def exit_code(status: str, failed: int = 0, attempted: int = 0) -> int:
    if status == "layout_changed":
        return 2
    if status == "ok":
        return 0
    if status == "partial" and failed and failed <= failures_tolerated(attempted):
        return 0
    return 1


def cmd_scrape(args: argparse.Namespace) -> int:
    client = Client(delay=args.delay)
    mode = "full" if args.full else "incremental" if args.incremental else "resume"

    log.info("fetching institution list")
    institutions = parse_institutions(client.institutions_page())
    log.info("%d institutions in the FICE dropdown", len(institutions))

    conn = None
    run_id = None
    dry_out = None
    if args.dry_run:
        dry_out = open(args.dry_run, "w")
        targets = [{"fice": i.fice, "fice_raw": i.raw_value, "name": i.name, "inventory_hash": None, "scraped_at": None} for i in institutions]
    else:
        conn = db.Store(os.environ["DATABASE_URL"])  # reconnects if the connection drops mid-run
        conn.call(db.apply_schema)
        conn.call(db.upsert_institutions, institutions)
        run_id = conn.call(db.start_run, mode)
        targets = conn.call(db.institutions_to_scrape, mode, args.rescrape_older_than)

    if args.fice:
        wanted = {f.strip() for f in args.fice}
        targets = [t for t in targets if t["fice"] in wanted]
    if args.limit:
        targets = targets[: args.limit]
    log.info("mode=%s, %d schools to process", mode, len(targets))

    scraped = skipped = failed = rules_total = 0
    failed_schools: list[str] = []
    status = "ok"
    note = None
    t0 = time.monotonic()
    try:
        for n, t in enumerate(targets, 1):
            label = f"[{n}/{len(targets)}] {t['fice']} {t['name']}"
            try:
                if mode == "incremental" and conn is not None and t["scraped_at"] is not None:
                    page = parse_school_page(client.school_page(t["fice_raw"]))
                    if page.inventory_hash == t["inventory_hash"]:
                        conn.call(db.mark_checked, t["fice"])
                        skipped += 1
                        log.info("%s: unchanged (%d courses), skipped", label, len(page.courses))
                        continue
                    log.info("%s: inventory changed, re-scraping", label)
                page, rules, stats = scrape_school(client, t["fice_raw"])
                if dry_out is not None:
                    dry_out.write(json.dumps({"fice": t["fice"], "name": t["name"], "inventory_hash": page.inventory_hash,
                                              "courses": [asdict(c) for c in page.courses],
                                              "rules": [asdict(r) for r in rules], "stats": stats}) + "\n")
                    dry_out.flush()
                else:
                    conn.call(db.write_school, t["fice"], page, rules)
                scraped += 1
                rules_total += len(rules)
                log.info("%s: depts=%d%s courses=%d rows=%d -> rules=%d fallbacks=%d missing=%d (%d req total)",
                         label, stats["departments"],
                         f" ({stats['failed_departments']} unavailable)" if stats["failed_departments"] else "",
                         stats["courses"], stats["raw_rows"], stats["rules"],
                         stats["fallback_requests"], stats["still_missing"], client.requests_made)
            except FetchError as exc:
                failed += 1
                failed_schools.append(f"{t['fice']} {t['name']}")
                log.error("%s: giving up on this school: %s", label, exc)
            if conn is not None and n % 10 == 0:
                conn.call(db.update_run, run_id, schools_scraped=scraped, schools_skipped=skipped, schools_failed=failed,
                          rules_written=rules_total, requests_made=client.requests_made)
    except LayoutChangedError as exc:
        status, note = "layout_changed", str(exc)
        log.critical("PAGE LAYOUT CHANGED, stopping: %s", exc)
    except db.DatabaseUnavailable as exc:
        status, note = "failed", str(exc)
        log.critical("DATABASE UNAVAILABLE, stopping: %s (progress is saved per school; rerun to resume)", exc)
    except KeyboardInterrupt:
        status, note = "partial", "interrupted"
        log.warning("interrupted; progress is saved per school, rerun to resume")
    finally:
        interrupted = note == "interrupted"
        if failed and status == "ok":
            status = "partial"
        if failed_schools and not note:
            note = f"{failed} unreachable, retried next run: " + "; ".join(failed_schools)
        code = 1 if interrupted else exit_code(status, failed, len(targets))
        elapsed = time.monotonic() - t0
        log.info("done in %.0fs: scraped=%d skipped=%d failed=%d rules=%d requests=%d status=%s exit=%d",
                 elapsed, scraped, skipped, failed, rules_total, client.requests_made, status, code)
        if failed_schools:
            level = log.warning if code == 0 else log.error
            level("%d of %d schools unreachable after retries (tolerated: %d): %s", failed, len(targets),
                  failures_tolerated(len(targets)), "; ".join(failed_schools))
        if conn is not None:
            try:
                conn.call(db.finish_run, run_id, status, note, schools_scraped=scraped, schools_skipped=skipped,
                          schools_failed=failed, rules_written=rules_total, requests_made=client.requests_made)
                log.info("database totals: %s", json.dumps(conn.call(db.counts), default=str))
            except db.DatabaseUnavailable as exc:
                log.error("could not record run status: %s", exc)
            conn.close()
        if dry_out is not None:
            dry_out.close()
    return code


def cmd_init_db(args: argparse.Namespace) -> int:
    conn = db.connect(os.environ["DATABASE_URL"])
    db.apply_schema(conn)
    log.info("schema applied")
    conn.close()
    return 0


def cmd_scorecard(args: argparse.Namespace) -> int:
    from . import scorecard as sc

    try:
        if args.file:
            path = Path(args.file)
        elif args.refresh or not sc.TRIMMED_PATH.exists():
            # Download the official zip and rewrite the committed trimmed copy (commit it afterwards).
            n = sc.trim(sc.download(force=args.refresh))
            log.info("wrote %d rows to %s; commit it so the weekly job uses the new data", n, sc.TRIMMED_PATH)
            path = sc.TRIMMED_PATH
        else:
            path = sc.TRIMMED_PATH
            log.info("using committed Scorecard extract %s (run with --refresh to download a new one)", path)
        rows = sc.load_rows(path)
    except sc.ScorecardLayoutError as exc:
        log.critical("SCORECARD FILE LAYOUT CHANGED: %s", exc)
        return 2
    except sc.ScorecardDownloadError as exc:
        log.critical("%s (existing state/sector/tuition values are kept; rerun later)", exc)
        return 1
    log.info("%d Scorecard rows with a 6-digit OPEID", len(rows))
    conn = db.connect(os.environ["DATABASE_URL"])
    db.apply_schema(conn)
    insts = db.institutions_for_scorecard(conn)
    with conn.cursor() as cur:
        cur.execute("select count(*) as n from institutions")
        total = cur.fetchone()["n"]
    matches = sc.match(insts, rows)
    db.write_scorecard(conn, matches)
    summary = sc.summarize(insts, matches, total)
    log.info("scorecard join: %s", json.dumps(summary))
    if args.report:
        unmatched = [{"fice": f, "name": n} for f, n in insts if f not in matches]
        Path(args.report).write_text(json.dumps({"summary": summary, "unmatched": unmatched,
                                                 "matched": [{"fice": m.fice, "neu_name": dict(insts)[m.fice], "scorecard_name": m.row.name,
                                                              "state": m.row.state, "method": m.method} for m in matches.values()]}, indent=1))
        log.info("wrote %s", args.report)
    conn.close()
    return 0


def cmd_rehash(args: argparse.Namespace) -> int:
    conn = db.connect(os.environ["DATABASE_URL"])
    n = db.rehash_institutions(conn)
    log.info("recomputed inventory_hash for %d scraped schools from their stored course lists", n)
    conn.close()
    return 0


def cmd_stats(args: argparse.Namespace) -> int:
    conn = db.connect(os.environ["DATABASE_URL"])
    print(json.dumps(db.counts(conn), indent=2, default=str))
    conn.close()
    return 0


def main(argv: list[str] | None = None) -> int:
    db.load_dotenv(ROOT / ".env")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", datefmt="%H:%M:%S")
    p = argparse.ArgumentParser(prog="neu_scraper", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("init-db").set_defaults(fn=cmd_init_db)
    sub.add_parser("stats").set_defaults(fn=cmd_stats)
    sub.add_parser("rehash", help="recompute change-detection hashes from stored data (after the hash function changes)").set_defaults(fn=cmd_rehash)
    sc = sub.add_parser("scorecard", help="join institutions to the College Scorecard (state, sector, tuition)")
    sc.add_argument("--file", help="use this Scorecard zip or csv instead of the committed extract")
    sc.add_argument("--refresh", action="store_true", help="download the official file again and rewrite the committed extract")
    sc.add_argument("--report", metavar="PATH.json", help="write matched/unmatched lists for review")
    sc.set_defaults(fn=cmd_scorecard)
    s = sub.add_parser("scrape")
    s.add_argument("--full", action="store_true", help="re-scrape every school at department level")
    s.add_argument("--incremental", action="store_true", help="refetch school pages; re-scrape only changed schools")
    s.add_argument("--rescrape-older-than", type=int, metavar="DAYS", help="in resume mode also redo schools scraped more than DAYS ago")
    s.add_argument("--fice", action="append", help="only this institution code (repeatable)")
    s.add_argument("--limit", type=int, help="stop after N schools")
    s.add_argument("--delay", type=float, default=1.5, help="seconds between requests (plus up to 0.5s jitter)")
    s.add_argument("--dry-run", metavar="PATH.jsonl", help="no database; write parsed results as JSON lines")
    s.set_defaults(fn=cmd_scrape)
    args = p.parse_args(argv)
    if args.cmd != "scrape" or not args.dry_run:
        if not os.environ.get("DATABASE_URL"):
            log.error("DATABASE_URL is not set (put it in %s)", ROOT / ".env")
            return 1
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
