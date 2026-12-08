-- The federation's history, as sections on rlghana.com/history, edited in
-- the admin under Public site → History.
create table if not exists history_sections (
  section_id uuid primary key default gen_random_uuid(),
  period text not null,             -- "2012-2014", also the page anchor
  title text not null,
  body text not null default '',    -- paragraphs separated by a blank line
  image_urls text[] not null default '{}',
  sort_order int not null default 0,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table history_sections enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'history_sections' and policyname = 'public read published history') then
    create policy "public read published history" on history_sections for select using (published);
  end if;
end $$;
grant select on history_sections to anon, authenticated;
grant all on history_sections to service_role;
