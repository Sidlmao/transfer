# Step 4: College Scorecard join and filters

## Data source
US Department of Education College Scorecard, institution-level file "Most Recent Cohorts":
https://ed-public-download.scorecard.network/downloads/Most-Recent-Cohorts-Institution.zip (23 MB zip, 221 MB CSV,
6,681 rows, 2,989 columns). No API key needed. The scraper caches it in `scraper/.cache/` for 30 days.

Columns used: `UNITID`, `OPEID6`, `INSTNM`, `CITY`, `STABBR`, `CONTROL` (1 public, 2 private nonprofit, 3 private
for-profit), `ICLEVEL` (1 four-year, 2 two-year, 3 less than two-year), `MAIN`, `CURROPER`, `TUITIONFEE_IN`,
`TUITIONFEE_OUT`. Tuition is published annual tuition and fees, not a per-course price.

## The join key problem
Northeastern's dropdown values are **FICE** codes. Scorecard carries **OPE IDs**. The two systems agree for most
schools (Bunker Hill CC is `011210` in both) but not all: County College of Morris is FICE `007106` and OPEID
`007729`. A naive code join therefore matched 92% of schools but a few to the *wrong* school (FICE `001544` Berry
College landed on OPEID `001544` Albany State University).

`scraper/neu_scraper/scorecard.py` does this instead:
1. Match on the 6-digit code. Accept the match only if the two names share at least one meaningful word after
   normalization (generic words like "college", "university", "state" do not count; "UMASS" expands to
   "Massachusetts", "St" to "Saint", etc.). Two renamed schools whose names share nothing are whitelisted after
   manual verification (MCPHS, LIM College).
2. For schools left over, match on exact normalized name, but only if that name belongs to a single OPEID in Scorecard
   (so the two "Bethel University" entries stay unmatched).
3. When several Scorecard rows share an OPEID6 (branch campuses), prefer the main campus, then currently operating,
   then the row that has tuition data.
4. Foreign (`F…`), extension (`E…`), exam-credit (`9xxxxx`) and other non-federal codes are skipped.

The Scorecard columns are cleared for US-coded schools that stop matching, so a stale match never survives a refresh.

## Match rate (2026-12-20)
| | Count | Share |
|---|---|---|
| Institutions in Northeastern's list | 2,786 | |
| With a 6-digit US federal code | 1,922 | 69.0% of all |
| Matched by code (name sanity check passed) | 1,759 | |
| Matched by exact name (code did not match or pointed at the wrong school) | 45 | |
| **Matched total** | **1,804** | **93.9% of US-coded, 64.8% of all** |
| Matched and tuition published | 1,784 | 92.8% of US-coded |
| Unmatched US-coded | 118 | 6.1% of US-coded |
| Matched, 4-year / 2-year | 1,272 / 532 | |

The 118 unmatched are mostly closed or merged schools no longer in Scorecard (Mount Ida, Wheelock, Dowling, College of
New Rochelle, Kendall College), district offices, and a few whose Northeastern name is too different for an exact match.
They stay in the database with blank Scorecard fields and sort last in Mode A. `python -m neu_scraper.main scorecard
--report out.json` writes the full matched/unmatched lists for review.

## Commands
    python -m neu_scraper.main scorecard                   # download (cached 30 days), join, print the summary above
    python -m neu_scraper.main scorecard --refresh         # force a new download
    python -m neu_scraper.main scorecard --file path.zip   # offline
    python -m neu_scraper.main scorecard --report r.json   # also write matched + unmatched lists

The join reads a committed extract, `scraper/data/scorecard-institution.csv` (the 11 columns above, 6,681 rows,
about 500 KB; provenance in `scorecard-source.json` beside it). The official download host refused every request
from GitHub's runners, and the data is annual, so the weekly job never downloads anything. To update, run
`python -m neu_scraper.main scorecard --refresh` locally (downloads the 23 MB zip with retries, rewrites the extract,
runs the join) and commit the two files in `scraper/data/`.

Exit code 2 if the file is missing an expected column or has fewer than 5,000 rows (layout change). Exit 1 if a
`--refresh` download fails after four attempts (10 s, 30 s, 90 s between tries); the previous values stay in the
database. The Actions job fails on exit 2 and only warns on exit 1.

## Schema additions (`db/schema.sql`, applied with `alter table ... add column if not exists`)
`institutions.city`, `control`, `scorecard_name`, `scorecard_match` ('opeid' | 'name'), `scorecard_updated_at`, plus the
pre-existing `scorecard_unitid`, `state`, `sector` ('4-year' | '2-year' | 'less than 2-year'), `tuition_in_state`,
`tuition_out_state`. Indexes on `state` and `sector`.

## Web (`web/`)
- Mode A (`/neu/CODE`) now sorts by lowest published in-state tuition, schools without Scorecard data last. Filter bar:
  state, type (2-year / 4-year), control (public / private), sort (tuition / name). Every change rewrites the URL, so
  `/neu/MATH1341?state=MA&sector=2-year` is shareable. Facet counts (distinct schools) come from the unfiltered set, so
  no option disappears while filtering. The table gained an "In-state tuition" column (hover for out-of-state) and a
  "City, ST · 2-year · public" line under each school.
- Mode B (`/school/FICE`) shows city, state, type, control, in/out-of-state tuition, and says plainly when no Scorecard
  record matched or the school is outside the US.
- School typeahead shows state and type.
- `/api/neu/CODE?state=&sector=&control=&sort=` returns `filters`, `total`, `facets` and the filtered `rules`.
- Filtering, sorting and faceting are pure functions in `web/lib/filters.ts` (tests in `filters.test.ts`); the SQL
  returns all rules for the course once and the server narrows in memory, so a filter change costs no extra query.

## Verified live (2026-12-20, production build, 28 schools scraped so far)
`/neu/MATH1341`: 9 rules at 7 schools, Alamance CC ($2,492) first, then Bunker Hill ($5,160), County College of Morris
($5,400), then the private 4-year schools, then Advanced Placement (no Scorecard data) last. `?state=MA` leaves Bunker
Hill only; `?sector=2-year&control=public` leaves the three community colleges; `?sector=4-year&state=MA` shows the
"none match these filters" empty state with a clear link. Warm page times 70 to 160 ms; cold first render after a
deploy ~300 to 400 ms.

## Bug found and fixed on the way
`write_scorecard` (and `write_school`) used `with conn.transaction()` after a plain SELECT. In psycopg 3 a SELECT opens
an implicit transaction, so the block became a savepoint and the connection close rolled everything back: the join
reported 1,804 matches and wrote zero rows. Both functions now `conn.commit()` before and after the block. The scrape
had only worked because its call order happened to commit first.

## Scrape note
The first full-scrape attempt stopped after 9 schools: the "Advanced Placement" pseudo-school has rows with an empty
outside-course cell and `NO AP CREDIT` on the Northeastern side. The parser now skips rows with no outside course
(still failing loudly on structural changes) and treats any `NO …` code as a no-transfer rule. Fixtures
`ap_dept_AAA/AP/CALC.html` cover it. The full scrape was restarted in resume mode.
