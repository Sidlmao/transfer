# Step 5: Polish

## Added
- **Mobile layout** (`web/app/globals.css`, `@media (max-width: 700px)`): header stacks, search box and buttons go
  full-width, filter selects wrap two per row, and result tables turn into stacked cards. Each cell carries a
  `data-label` attribute that becomes a small caption on narrow screens; empty cells disappear.
- **About page** (`/about`): what the site is, that it is unofficial, where each data field comes from, how to read
  "and" rows and the elective tag, privacy, and a link to the repository.
- **Empty states**: free-text searches that do not resolve to a single page land on `/?mode=neu&q=…` or
  `/?mode=school&q=…`, which list the candidates or explain that nothing matched, with a hint. The URL is shareable.
  Existing empty states (unknown NEU code, school not scraped yet, no rules match the filters, unknown school) kept.
- **Error page** (`web/app/error.tsx`): when the database is unreachable the user sees "Search is temporarily
  unavailable" with a retry button instead of a stack trace.
- **Vercel Analytics**: `@vercel/analytics` (the one dependency added in this step, listed in the brief) rendered once in
  the root layout. Anonymous page views only; inert in local development.
- **Header nav** with an About link; `viewport` export for correct mobile scaling.
- **README** with architecture diagram, setup, deploy and Actions instructions.
- **Scraper resilience**: the overnight full scrape died with "server closed the connection unexpectedly" (laptop
  sleep or pooler idle timeout) after 35 schools. `db.Store` now wraps every database call, reconnecting with backoff
  up to four times; if the database stays away the run ends with status `failed`, exit code 1, and progress is kept.
  Two unit tests cover it. The scrape was restarted under `caffeinate -i`.

## Verified (2026-12-21, production build)
See the verification block in the final session notes: `/about` renders; `/?mode=school&q=morris` lists four schools
with state, type and tuition; `/?mode=school&q=zzzz` and `/?mode=neu&q=zzzz` show the empty states;
`/?mode=neu&q=cs2500` redirects to `/neu/CS2500`; the analytics script tag is present in the HTML; every row cell has
its `data-label`; the disclaimer is on every page including `/about`.
