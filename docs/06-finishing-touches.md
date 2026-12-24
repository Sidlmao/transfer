# Step 6: Finishing touches

Added after the five planned steps, once the full dataset was live and the weekly job had run green.

## User-friendliness pass (commit eb14123)
- Home: plain-language headline, clickable popular searches (verified to have results), three-step "how it works",
  live coverage counts from `siteStats()` (cached one hour).
- Results: rows grouped by school (school and tuition cells render once per group on desktop, on every card on
  mobile), a "lowest tuition" marker, out-of-state tuition inline instead of on hover, result count, copy-link button,
  a "before you enroll" tip, friendlier filter labels and empty states.
- Site-wide: loading placeholders, dark mode via `prefers-color-scheme`, visible focus rings, skip link, footer links.

## This step
- **Sharing and search engines**: `metadataBase`, Open Graph and Twitter card text, per-page descriptions for course
  and school pages, `robots.txt` (allows everything but `/api/`), and a daily-rebuilt `sitemap.xml` with one URL per
  searchable Northeastern course. A generic arrows icon (`app/icon.svg`); no Northeastern marks.
- **Security headers** in `next.config.ts`: `X-Content-Type-Options: nosniff`, `Referrer-Policy:
  strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy` denying camera, microphone and
  geolocation.
- **Stale-data warning**: the footer disclaimer says so when the last scrape is more than 10 days old, which can only
  mean the weekly job has been failing. `/api/health` reports the same (`stale: true`), plus the last scrape time and
  headline counts, and returns 503 when the database is unreachable. Point an uptime monitor at it.
- **Print stylesheet**: printing a results page drops the search box, filters and buttons and keeps the table and the
  disclaimer, so a student can hand the list to an advisor.
- **Keyboard**: pressing `/` anywhere focuses the search box, as on GitHub.
- **Accessibility**: tables carry a visually hidden caption; the result count is announced as a live region.

## Verified
- `npm run typecheck`, `npm test`, `npm run build` clean; every page type 200 locally and live.
- `/robots.txt`, `/sitemap.xml` (3,459 URLs), `/api/health` (`ok: true, stale: false`) served live.
- Security headers present on the live response.
