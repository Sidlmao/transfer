# Reverse Transfer Credit Search (unofficial)

Live at **https://transfer-kohl-pi.vercel.app**. Health check: `/api/health`.

Students type a Northeastern course (for example `CS 3200`) and see every outside course Northeastern has already
approved as equivalent, with the cheapest schools first. Or they start from a school they can attend and see what
each of its courses counts as.

**Unofficial.** Evaluations are a guide and can change. Get advisor approval before taking a course elsewhere. The
authority is Northeastern's
[official transfer credit database](https://ugadmissions.northeastern.edu/transfercredit/TransferCreditEvaluatedStudent2.asp).
This project is not affiliated with Northeastern University and uses no Northeastern branding.

## Data as of December 24, 2026

| | |
|---|---|
| Institutions in Northeastern's dropdown | 2,786 (1,922 with US FICE codes) |
| Institutions with at least one evaluation | 1,664 |
| Outside courses listed | 83,018 |
| Equivalency rules | 82,788, of which 75,489 transfer (7,299 are "no transfer"; 30,675 count as electives) |
| Northeastern courses you can search | 3,457 |
| Schools with state / sector / tuition from Scorecard | 1,804 of 1,922 US-coded (1,784 with a published tuition) |
| First full scrape | 2,786 schools, 41,284 requests, about 26 hours at 1.5 s per request |
| Weekly incremental run | one request per school plus re-scrapes of changed schools; first run 4 h 19 min, expected ~1.5 h now |
| Tests | 63 Python (parser, normalizer, Scorecard, store, exit policy, fallback) + 9 TypeScript (normalizer, filters) |

Seven study-abroad partners list 300 to 800 courses in one department and the source site cannot build those pages;
they are scraped one course at a time instead (see the scraper notes below).

## Architecture

```
 Northeastern transfer DB (classic ASP form)      US College Scorecard (11-column extract, committed)
            │  1 POST per school + 1 per department          │  scraper/data/, refreshed yearly with --refresh
            ▼                                                ▼
   scraper/neu_scraper  (Python 3.11, requests + BeautifulSoup, psycopg 3)
            │  parse → normalize codes → dedupe → one transaction per school
            ▼
   Postgres (Supabase)  db/schema.sql
     institutions ── transfer_courses
          └── equivalencies ── equivalency_courses (exploded, indexed both directions)
     neu_course_summary (materialized view for typeahead)   scrape_runs (audit)
            ▲
            │  pg, read-only queries, ~50-150 ms
   web/  (Next.js App Router, TypeScript, plain CSS)  →  Vercel
     /neu/CS3200   Mode A: NEU course → outside courses, filters, cheapest first
     /school/FICE  Mode B: school → what its courses count as
     /api/...      JSON for typeahead and both result pages

   .github/workflows/scrape.yml  weekly: tests → incremental scrape → Scorecard join → counts
```

### Scraper (`scraper/`)
- The ASP form takes three POSTs: institution list (`SiteEntered=True`), one school (`SiteEntered=FICE`, returns the
  department and course dropdowns), one department (`SiteEntered=TSeg`, returns the results table). Everything is
  documented in [docs/01-investigation.md](docs/01-investigation.md).
- Polite by design: one request at a time, 1.5 s delay plus jitter, descriptive User-Agent, retries with exponential
  backoff on connection errors, 429 and 5xx.
- Big schools: a department page the server cannot build in two attempts (its firewall answers "Request Rejected" after
  ~105 s for departments with hundreds of courses) is replaced by one request per course, which the server answers in
  about 1.5 s. All 2,786 schools scrape this way with zero failures.
- Resumable: each school is written in one transaction and stamped `scraped_at`; a rerun skips finished schools. The
  database connection reconnects if it drops (laptop sleep, pooler idle timeout). A school the server still will not
  serve is logged by name in `scrape_runs.note` and retried next run; up to 3 such schools (2% on large runs) exit 0,
  more than that exits 1.
- Loud on change: missing dropdowns, changed table headers, or malformed rows raise `LayoutChangedError`, the run stops
  with exit code 2, and the Actions job fails. Rows the site itself leaves incomplete (empty outside-course cell on the
  Advanced Placement pseudo-school) are skipped, not fatal.
- Course codes are normalized (`CS 3200`, `CS3200`, `cs-3200` → `CS3200`) in Python and identically in TypeScript, and
  the dedupe key is the normalized code sets on both sides, because one department query can return a neighbouring
  department's rows.
- Weekly mode (`--incremental`) refetches only each school's page (one request), and re-scrapes departments only when
  the course list changed (`inventory_hash`, with case and spacing folded because the source site's dropdown flips
  capitalisation between fetches). `rehash` recomputes the stored hashes offline if the hash function changes.

### Scorecard join
Northeastern's codes are FICE codes; Scorecard uses OPE IDs. They usually coincide but not always, so the join accepts
a code match only when the two names share a meaningful word, then falls back to a unique exact-name match. 93.9% of
US-coded schools match (1,804 of 1,922); the rest keep blank fields and sort last. The join reads a committed
11-column extract in `scraper/data/` because the Scorecard download host refuses GitHub's runners; refresh it yearly
with `scorecard --refresh`. Details and the match-rate table are in [docs/04-filters.md](docs/04-filters.md).

### Web (`web/`)
- Mode A sorts by lowest published in-state tuition, with filters for state, 2-year/4-year, public/private and sort.
  Filters live in the URL, so every view is shareable. Facets are computed from the unfiltered result set.
- Free-text searches ("calculus", "bunker") use `pg_trgm` similarity on titles and school names.
- Result pages revalidate hourly; uncached queries hit indexes only and return in well under 200 ms.
- Every page shows the disclaimer, a link to the official database and the date of the last scrape.
- Vercel Analytics records anonymous page views. No accounts, no cookies.

## Setup

### 1. Database
Create a free Supabase (or Neon) project. Copy the **Session pooler** connection string (host
`aws-0-<region>.pooler.supabase.com`, port 5432). Put it in `.env` at the repo root:

    cp .env.example .env     # then edit DATABASE_URL

Why the session pooler: Supabase's direct host is IPv6-only on most plans and GitHub Actions runners have no IPv6.

### 2. Scraper

    cd scraper
    python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
    .venv/bin/pytest -q                                     # 63 tests against saved HTML fixtures
    .venv/bin/python -m neu_scraper.main init-db            # applies db/schema.sql (idempotent)
    .venv/bin/python -m neu_scraper.main scrape --limit 5   # smoke test
    .venv/bin/python -m neu_scraper.main scrape             # full first pass: ~41k requests, ~26 h, resumable
    .venv/bin/python -m neu_scraper.main scorecard          # state / sector / tuition join from scraper/data/ (committed extract)
    .venv/bin/python -m neu_scraper.main scorecard --refresh  # yearly: download the official Scorecard file, rewrite the extract, commit it
    .venv/bin/python -m neu_scraper.main stats

On a Mac run the long scrape as `caffeinate -i .venv/bin/python -m neu_scraper.main scrape` so idle sleep does not
pause it. Other flags: `--incremental`, `--full`, `--fice 011210`, `--delay 1.5`, `--dry-run out.jsonl`.

### 3. Web app

    cd web
    npm install
    npm test                 # normalizer + filter tests (node:test)
    npm run typecheck && npm run build
    npm run dev              # reads DATABASE_URL from ../.env

### 4. Deploy on Vercel
Import the GitHub repo, set **Root Directory** to `web`, and add the environment variable `DATABASE_URL`. For Vercel use
Supabase's **Transaction pooler** string (port 6543): serverless functions open many short connections. After the first
deploy, open the project's Analytics tab and click Enable.

### 5. Weekly scrape on GitHub Actions
Add a repository secret named `DATABASE_URL` (Settings → Secrets and variables → Actions) with the session-pooler
string. The workflow runs Mondays 06:17 UTC: parser tests, incremental scrape, Scorecard join, row counts. It fails
loudly if the page layout or the Scorecard columns change. Manual runs accept a mode: `incremental`, `resume`, `full`.

## Repository layout

    db/schema.sql                 Postgres schema, idempotent
    scraper/neu_scraper/          client.py (HTTP), parser.py (HTML), normalize.py, db.py, scorecard.py, main.py (CLI)
    scraper/tests/                pytest; fixtures/ holds saved HTML from the official site
    scraper/data/                 College Scorecard extract (11 columns) the tuition/state join reads; refresh yearly
    web/app/                      Next.js routes: /, /neu/[code], /school/[fice], /about, /api/*
    web/components/               SearchBox, Filters, RulesTable, Disclaimer, SchoolCourseFilter
    web/lib/                      db.ts (pg pool), queries.ts (SQL), normalize.ts, filters.ts (+ tests)
    docs/                         step-by-step build notes with measurements (01 investigation … 06 finishing touches)
    .github/workflows/scrape.yml  weekly job

## Data notes and limitations
- Only schools Northeastern has evaluated appear. A course that is not listed has simply never been evaluated.
- Outside course titles are truncated to about 30 characters by the source site.
- "Effective Dates" is free text from the source; a literal `.` there is stored as null.
- Tuition is annual published tuition and fees for a full-time student, not a per-course price.
- Foreign institutions, extension schools and exam-credit programs (AP, IB, CLEP) never match Scorecard.

## License and attribution
The code in this repository is released under the [MIT License](LICENSE). The data is not: equivalencies belong to
Northeastern University and the College Scorecard extract in `scraper/data/` is US Department of Education public
data. See the About page on the site.
