# Step 2: Scraper

Package: `scraper/neu_scraper/`. Python 3.11, requests + BeautifulSoup, psycopg 3 for Postgres, pytest for tests.

## Setup
    cd scraper
    python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
    cp ../.env.example ../.env     # then paste your Supabase connection string
    .venv/bin/pytest -q            # 32 tests against the saved HTML fixtures

Use Supabase's **Session pooler** string (port 5432 on `*.pooler.supabase.com`). The direct host is IPv6-only and
GitHub Actions runners have no IPv6. The transaction pooler (port 6543) also works; the client disables prepared
statements so pgbouncer accepts it.

## Commands
    python -m neu_scraper.main init-db                 # apply db/schema.sql (idempotent; scrape does this too)
    python -m neu_scraper.main scrape --limit 5        # smoke test: 5 never-scraped schools
    python -m neu_scraper.main scrape                  # resume: only schools with scraped_at IS NULL
    python -m neu_scraper.main scrape --full           # redo every school at department level
    python -m neu_scraper.main scrape --incremental    # weekly: refetch each school page (1 request), re-scrape only if its
                                                       # department/course dropdowns changed (inventory_hash)
    python -m neu_scraper.main scrape --fice 007106    # one school
    python -m neu_scraper.main scrape --dry-run out.jsonl --limit 3   # no database
    python -m neu_scraper.main stats                   # row counts

Flags: `--delay 1.5` (seconds between requests, plus 0 to 0.5 s jitter), `--rescrape-older-than DAYS`.

## Behaviour
- One request at a time. Descriptive User-Agent. Retries on connection errors, timeouts, 429 and 5xx with exponential
  backoff (2, 4, 8 ... 60 s, six attempts); then the school is logged as failed and the run continues. The run row's
  `note` names the failed schools. Up to 3 unreachable schools (2% on big runs) still exit 0, since they keep no
  scrape date and the next run retries them; more than that exits 1 and turns the Actions job red.
- Per school: 1 request for the school page, 1 per department, plus up to 40 single-course requests for courses that
  appear in the dropdown but in no department result.
- Change detection hashes the course list with case and spacing folded and departments left out. The site builds its
  dropdown from a case-insensitive query, so a school can come back as "Concurrent and Parallel Progr" on one fetch
  and "Concurrent and parallel progr" on the next; the first weekly run re-scraped 84 schools for that reason. If the
  hash function ever changes again, run `python -m neu_scraper.main rehash` once (offline, from the stored course
  lists) so the next incremental run does not re-scrape everything.
- Department pages get two attempts, not six. Seven study-abroad partners (IE University, Lund, Singapore Management,
  Technical University of Denmark, Carlos III, University of Amsterdam, Vrije Universiteit) list 300 to 600 courses in
  one department; Northeastern's server cannot build that page before its firewall answers "Request Rejected" (~105 s).
  When a department cannot be fetched the scraper asks for every course of that school one at a time instead (about
  1.5 s each), with no cap, and logs `depts=1 (1 unavailable)`. A "Request Rejected" body is treated as a fetch
  failure, never as a layout change.
- Each school is written in one transaction (delete old rows, insert new, set `scraped_at`), so an interrupted run
  resumes cleanly. Progress rows are kept in `scrape_runs`.
- Rows are de-duplicated by `rule_hash` (normalized transfer codes + normalized NEU codes), because a department query
  can return a neighbouring department's rows.
- **Layout change = loud failure.** Any missing `<select>`, changed table headers, or a row without 5 cells raises
  `LayoutChangedError`; the run stops, `scrape_runs.status = 'layout_changed'`, exit code 2, and the Actions job fails.
  A FICE list shorter than 2,000 entries is also treated as a layout change.
- Logged per school: departments, courses, raw rows, rules written, fallback requests, running request total.
  At the end: database totals.

## Live dry run (2026-12-20, County College of Morris)
31 requests, 62 s. 29 departments, 85 courses, 89 rules (14 NO TRANSFER, 4 two-outside-courses rules such as
ENG111 + ENG112, 4 one-outside-course-to-two-NEU-courses rules such as CMP233 -> CS 2700 + CS 2701).

## GitHub Actions (`.github/workflows/scrape.yml`)
Mondays 06:17 UTC, `--incremental`. Runs the parser tests first, then the scrape, then prints counts.
Needs repository secret `DATABASE_URL`. Manual trigger accepts mode `incremental | resume | full`.
A 6 h job cap applies; since progress is saved per school, a timed-out run is simply resumed by the next one.

## Plan for the first full scrape
Run `scrape` locally (resume mode). Expect roughly 50k requests, about 20 hours at the default delay. It is safe to
stop and restart at any point. After that, the weekly job only needs ~2,800 requests (about 1.2 h) plus
department scrapes for schools whose inventory changed.
