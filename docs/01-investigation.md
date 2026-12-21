# Step 1: Investigation of the Northeastern transfer-credit database

Fetched 2026-12-20. Source: https://ugadmissions.northeastern.edu/transfercredit/TransferCreditEvaluatedStudent2.asp

## Access
- Plain `curl` / `requests` works. HTTP 200 on every request, no CAPTCHA, no JS challenge.
- Cookies (ASPSESSIONID, TS01646e41) are set but NOT required: identical results with no cookie jar.
- The hidden field `SiteEntered` is not a token; it just tells the ASP page which dropdown fired.
- FICE values carry two trailing spaces (`"007106  "`); the server accepts the trimmed value too.
- Pages are ASCII/latin-1 with no charset declaration; a few course titles contain a stray U+FEFF.

## Request flow (all POST to the same URL, form-encoded)
| Step | Fields | Returns |
|---|---|---|
| Landing | (GET) | Policies + hidden `SiteEntered=''` |
| Proceed | `SiteEntered=True` | `<select name=FICE>` with 2,786 institutions |
| Pick school | `SiteEntered=FICE`, `FICE=<code>` | Same page + `<select name=tseg>` (departments) + `<select name=TransferCourse>` (ALL courses at that school, `CODE - Title`, title truncated to ~30 chars). No results table yet. |
| Pick department | `SiteEntered=TSeg`, `FICE`, `tseg=<DEPT>` | Results table for every course in that department |
| Pick course | `SiteEntered=undefined`, `FICE`, `TransferCourse=<CODE>` | Results table for that one course |

Empty `tseg` returns nothing, so the cheapest full scrape is: 1 request per school (course inventory + department list) + 1 request per department.
Observed: County College of Morris = 29 departments / 86 courses; Bunker Hill CC = 63 departments / 317 courses.
Estimate: ~2,786 + ~50k department requests. At 1.5 s each that is roughly 20+ hours for a full pass. See "Open question" below.

## Institution codes
2,786 real options (plus one blank). 1,917 are 6-digit federal (FICE/OPE) codes like `011210`, usable for the College Scorecard join.
832 begin with `F` (foreign institutions), plus a handful of `E`, `G`, `T`, `X`, `9xxxxx` (AP/IB/CLEP-style exam credit). Those will never match Scorecard.

## Results table columns (exact header text)
`Transfer Course(s)` | `NEU Course(s)` | `Effective Dates` | `NU Core` | `NUPath`

Per row, as seen in the saved HTML:
1. **Transfer Course(s)**: one or more `<A><B>CODE</B></A>` links, joined by `<I> and </I>` when two outside courses together satisfy one NEU course (e.g. `ENG111 and ENG112 -> ENGW1111`). The link href carries `FICE` and `TRCourse`.
2. **NEU Course(s)**: one or more `<B>SUBJ NNNN - Title</B>`, joined by `<I> and </I>` when one outside course yields two NEU courses (e.g. `CMP233 -> CS 2700 and CS 2701`). Subject padded with spaces (`CS  2500`) or not (`MATH2280`). Title is often empty. Special values: `NO TRANSFER - ` and electives like `CS  1990 - `, `MATH2990 - Elective`.
3. **Effective Dates**: free text, e.g. `Fall 2021 to the present`, `Full Summer 2015 to the present`, or a literal `.` meaning no date recorded.
4. **NU Core**: legacy core designation, e.g. `Math 1`, `First year writing`; usually empty.
5. **NUPath**: e.g. `NUpath Formal/Quant Reasoning`, multiple joined with ` and `; usually empty.

Quirk: a department query can return rows from a neighbouring department (BHCC `ENG` returned `ENR271`). The scraper must de-duplicate rows across department requests by (school, transfer course set, NEU course set).

## Popups (not worth scraping)
- `NUCourseTransferDescPopUp.ASP?FICE=..&TRCourse=..` gives the full outside course title and "No description available".
- `NUCourseDescPopUp.ASP?NUCourse=..` gave "No description available" and "Core Requirement: No". Skip; the NEU title already appears in the table where it exists.

## Saved fixtures (scraper/tests/fixtures/)
- `landing.html`, `ccm_school.html` (County College of Morris, school-level), `ccm_dept_CMP.html`
- `bhcc_dept_MAT.html`, `bhcc_dept_ENG.html` (rows with populated dates, NU Core, NUPath, and `and` combinations)
- `popup_transfer.html`, `popup_nu.html`

## Open question for you
A full pass is ~50k requests. Options: (a) run the first full scrape locally and let the weekly GitHub Actions job rescan in shards (Actions jobs cap at 6 h); (b) accept a 1 s delay (still ~14 h); (c) scrape the school-level page weekly (2,786 requests, ~1.2 h) and only re-scrape departments for schools whose course inventory changed. I recommend (a)+(c).
