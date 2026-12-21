-- Northeastern reverse transfer-credit search. Postgres (Supabase).
-- Idempotent: safe to run on every scraper start.

create table if not exists institutions (
  fice              text primary key,          -- trimmed option value, e.g. '007106' or 'F00380'
  fice_raw          text not null,             -- exact value the form expects, e.g. '007106  '
  name              text not null,
  is_us_code        boolean not null,          -- 6-digit federal code, eligible for Scorecard join
  inventory_hash    text,                      -- sha1 of department + course dropdowns
  scraped_at        timestamptz,               -- last full (department-level) scrape; null = never
  checked_at        timestamptz,               -- last time the school page was fetched
  course_count      integer,
  rule_count        integer,
  -- step 4, filled from College Scorecard; null when unmatched
  scorecard_unitid  integer,
  state             text,
  sector            text,                      -- '4-year' | '2-year' | 'less than 2-year'
  tuition_in_state  integer,
  tuition_out_state integer
);
-- step 4 additions (alter so existing databases pick them up)
alter table institutions add column if not exists city                 text;
alter table institutions add column if not exists control              text;        -- 'public' | 'private nonprofit' | 'private for-profit'
alter table institutions add column if not exists scorecard_name       text;        -- INSTNM as Scorecard spells it
alter table institutions add column if not exists scorecard_match      text;        -- 'opeid' (code) | 'name' (exact-name fallback)
alter table institutions add column if not exists scorecard_updated_at timestamptz;
create index if not exists institutions_state_idx  on institutions (state);
create index if not exists institutions_sector_idx on institutions (sector);

create table if not exists transfer_courses (
  fice       text not null references institutions(fice) on delete cascade,
  code       text not null,                    -- as shown, e.g. 'CMP233'
  code_norm  text not null,                    -- 'CMP233'
  subject    text not null,                    -- 'CMP'
  title      text not null default '',         -- truncated ~30 chars on the source site
  primary key (fice, code)
);
create index if not exists transfer_courses_norm_idx on transfer_courses (code_norm);

create table if not exists equivalencies (
  id              bigserial primary key,
  fice            text not null references institutions(fice) on delete cascade,
  rule_hash       text not null,               -- dedupes identical rows returned by several department queries
  transfer_codes  text[] not null,             -- ['ENG111','ENG112'] when joined by 'and'
  neu_codes       text[] not null,             -- ['CS 2700','CS 2701']; ['NO TRANSFER'] kept for mode B
  neu_titles      text[] not null,             -- parallel to neu_codes, '' when absent
  connectors      text[] not null default '{}',-- usually {} or {'and'}
  effective_dates text,                        -- null when the site shows '.'
  nu_core         text,
  nupath          text,
  is_no_transfer  boolean not null,
  is_elective     boolean not null,            -- every NEU course is a x990 placeholder elective
  scraped_at      timestamptz not null default now(),
  unique (fice, rule_hash)
);

-- exploded for fast lookups in both directions
create table if not exists equivalency_courses (
  equivalency_id bigint not null references equivalencies(id) on delete cascade,
  side           text not null check (side in ('transfer', 'neu')),
  code_norm      text not null,                -- 'CS3200'
  subject        text not null,                -- 'CS'
  number         text not null,                -- '3200'
  primary key (equivalency_id, side, code_norm)
);
create index if not exists eqc_side_code_idx on equivalency_courses (side, code_norm text_pattern_ops);
create index if not exists eqc_side_subject_idx on equivalency_courses (side, subject, number);

create table if not exists scrape_runs (
  id              bigserial primary key,
  mode            text not null,               -- 'resume' | 'full' | 'incremental'
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  status          text not null default 'running', -- running | ok | partial | layout_changed | failed
  schools_scraped integer not null default 0,
  schools_skipped integer not null default 0,
  schools_failed  integer not null default 0,
  rules_written   integer not null default 0,
  requests_made   integer not null default 0,
  note            text
);

-- ---------------------------------------------------------------------------
-- Search support (step 3)
create extension if not exists pg_trgm;
create index if not exists institutions_name_trgm_idx on institutions using gin (name gin_trgm_ops);

-- One row per Northeastern course that appears on the right-hand side of a rule.
-- Refreshed by the scraper (every 10 schools and at the end of a run).
create materialized view if not exists neu_course_summary as
  with x as (
    select e.fice, u.code, u.title
      from equivalencies e,
           unnest(e.neu_codes, e.neu_titles) with ordinality as u(code, title, i)
     where not e.is_no_transfer
  )
  select regexp_replace(upper(code), '[^A-Z0-9]', '', 'g') as code_norm,
         min(code)                                          as code,
         coalesce(max(nullif(title, '')), '')               as title,
         count(*)                                           as rule_count,
         count(distinct fice)                               as school_count
    from x
   group by 1;
create unique index if not exists ncs_code_norm_uidx on neu_course_summary (code_norm);
create index if not exists ncs_code_prefix_idx on neu_course_summary (code_norm text_pattern_ops);
create index if not exists ncs_title_trgm_idx on neu_course_summary using gin (title gin_trgm_ops);
