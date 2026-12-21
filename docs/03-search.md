# Step 3: Search app (`web/`)

Next.js 16 (App Router, TypeScript), `pg` for Postgres, no UI libraries. Plain CSS in `app/globals.css`.

## Run locally
    cd web && npm install
    npm run dev          # reads DATABASE_URL from ../.env (see next.config.ts) or the environment
    npm test             # normalizer tests (node:test, no extra deps)
    npm run typecheck && npm run build

## URLs (all shareable)
| URL | What |
|---|---|
| `/` , `/?mode=school` | Home: one search box with two modes |
| `/neu/CS3200` | Mode A: every outside course approved for CS 3200. Prefix works: `/neu/CS32` lists all CS 32xx |
| `/school/011210` | Mode B: every rule for Bunker Hill CC |
| `/school/011210?course=MAT281` | Mode B filtered to courses starting with MAT281 |
| `/api/search?mode=neu&q=cs 32` | Typeahead: NEU courses by code prefix or fuzzy title (pg_trgm) |
| `/api/search?mode=school&q=bunker` | Typeahead: schools by substring or trigram similarity |
| `/api/search?mode=course&fice=011210&q=mat` | Typeahead: courses at one school |
| `/api/neu/CS3200`, `/api/school/011210?course=MAT281` | JSON versions of the result pages; include `took_ms` |

## Matching
- Course codes go through `lib/normalize.ts` (same rules as the Python normalizer): `cs-3200`, `CS 3200`, `CS3200` all
  become `CS3200`, then match `equivalency_courses.code_norm` exactly or by prefix (indexed with `text_pattern_ops`).
- An exact code match wins; otherwise all codes with that prefix are shown, grouped under one page.
- Free text ("linear algebra", "bunker hill") uses `pg_trgm` similarity and ILIKE on titles / school names.
- `neu_course_summary` is a materialized view (one row per NEU course with title and counts) that powers the
  typeahead; the scraper refreshes it every 10 schools and at the end of each run.

## Performance
Result pages and JSON routes are rendered on demand and cached for an hour at the edge (`revalidate = 3600`,
`s-maxage=3600`). Uncached queries hit indexes only. For Vercel, use Supabase's transaction pooler string (port 6543);
the pool is capped at 4 connections per instance.

Measured 2026-12-20 against Supabase (us-east-1) from a laptop, `next start` production build, cache cold, two schools
scraped (408 rules). Wall-clock including HTTP, median of warm requests:

| Route | ms |
|---|---|
| `/` | 37 |
| `/neu/CS2500`, `/neu/MATH1341` | 59, 65 |
| `/school/007106` (89 rules) | 74 |
| `/school/011210` (319 rules, largest page so far) | 108-137 |
| `/api/search?mode=neu&q=calculus` (trigram title match) | 47 |
| `/api/neu/CS2500` | 73 (db 52) |
| `/api/school/011210` | 106 (db 107 inside handler) |

Under `next dev` the 319-row page takes ~780 ms because of unoptimized server rendering; that is dev-only.

## Rules compliance
Every page renders the footer disclaimer: the required sentence, a link to the official database, and the date of the
most recent scrape (`max(institutions.scraped_at)`). No logos, no accounts, no cookies.

## Verified live (2026-12-20)
`init-db` created the schema on Supabase; `scrape --fice 007106 --fice 011210` wrote County College of Morris (89 rules)
and Bunker Hill CC (319 rules). Checked by hand: `cs-2500`, `CS 2500` and `CS2500` all resolve to the same page;
fuzzy title search ("calculus", "linear algebra") returns the right NEU courses; two-course rules (MAT285 + MAT291 ->
MATH2341) and one-to-two rules (CMP233 -> CS 2700 and CS 2701) render correctly in both modes; the empty state for an
unknown NEU code, the "not scraped yet" state for a listed-but-unscraped school, and the 404 for an unknown FICE all
work; every page carries the disclaimer, the official link and the last-scraped date.
