-- ============================================================
-- Schools affiliated to a club.
--
-- Some clubs run youth rugby through schools. Each school is listed on the
-- club's page on the website with its name and crest. Entered by the
-- federation in the admin, on the club's edit page.
--
-- Safe to re-run.
-- ============================================================

create table if not exists club_schools (
  school_id   uuid primary key default gen_random_uuid(),
  team_id     uuid not null references teams(team_id) on delete cascade,
  name        text not null,
  location    text,
  logo_url    text,
  created_at  timestamptz not null default now()
);

create index if not exists club_schools_team_idx on club_schools(team_id);

alter table club_schools enable row level security;
drop policy if exists "club schools are public" on club_schools;
create policy "club schools are public" on club_schools for select using (true);

grant select on club_schools to anon, authenticated;
grant select, insert, update, delete on club_schools to service_role;
