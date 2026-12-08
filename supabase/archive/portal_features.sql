-- ============================================================
-- Portal features, December 2026.
--
--   medic accounts           a fifth kind of login, for fitness records
--   announcements            the federation speaking to clubs and players
--   club_news                stories a club submits for rlghana.com
--   training_sessions /
--   training_attendance      who came to training
--   player_fitness           injuries and fitness, logged by medics or clubs
--   transfer interest        a player's say on an enquiry, before the clubs
--                            have agreed anything
--
-- Every table is read and written through the server with the service key,
-- so row level security is on with no public policies. Safe to re-run.
-- ============================================================

-- ── Medics ──────────────────────────────────────────────────
-- A medic with a team_id looks after that club; without one, they are the
-- federation's medical officer and see every club.
alter table app_users drop constraint if exists app_users_role_check;
alter table app_users add constraint app_users_role_check
  check (role in ('federation', 'club', 'recorder', 'player', 'medic'));

-- ── Announcements ───────────────────────────────────────────
create table if not exists announcements (
  announcement_id uuid primary key default gen_random_uuid(),
  title        text not null,
  body         text not null,
  -- who sees it: every club portal, every player portal, or both
  audience     text not null default 'all' check (audience in ('clubs', 'players', 'all')),
  -- one club only (its portal, and its players' portals); null for everyone
  team_id      uuid references teams(team_id) on delete cascade,
  pinned       boolean not null default false,
  published_at timestamptz not null default now(),
  expires_on   date,
  created_by   uuid,
  created_at   timestamptz not null default now()
);
create index if not exists announcements_published_idx on announcements (published_at desc);

-- ── Club news submissions ───────────────────────────────────
-- A club writes it; the federation approves it, which publishes it as an
-- article on rlghana.com.
create table if not exists club_news (
  news_id      uuid primary key default gen_random_uuid(),
  team_id      uuid not null references teams(team_id) on delete cascade,
  title        text not null,
  body         text not null,
  image_url    text,
  status       text not null default 'pending' check (status in ('pending', 'published', 'declined')),
  review_note  text,
  article_id   uuid references articles(article_id) on delete set null,
  submitted_by uuid,
  submitted_at timestamptz not null default now(),
  reviewed_by  uuid,
  reviewed_at  timestamptz
);
create index if not exists club_news_status_idx on club_news (status, submitted_at desc);

-- ── Training ────────────────────────────────────────────────
create table if not exists training_sessions (
  session_id  uuid primary key default gen_random_uuid(),
  team_id     uuid not null references teams(team_id) on delete cascade,
  held_on     date not null,
  -- senior_men, senior_women, youth_boys, youth_girls, or null for everyone
  grade       text,
  notes       text,
  created_by  uuid,
  created_at  timestamptz not null default now()
);
create index if not exists training_sessions_team_idx on training_sessions (team_id, held_on desc);

create table if not exists training_attendance (
  session_id uuid not null references training_sessions(session_id) on delete cascade,
  player_id  uuid not null references players(player_id) on delete cascade,
  status     text not null check (status in ('present', 'absent', 'excused')),
  primary key (session_id, player_id)
);

-- ── Fitness ─────────────────────────────────────────────────
-- One row per injury or fitness concern. Open until cleared; a player's
-- fitness is their open rows. Medics log them; a club without a medic can
-- too. Who logged it, and as what, stays on the row.
create table if not exists player_fitness (
  fitness_id      uuid primary key default gen_random_uuid(),
  player_id       uuid not null references players(player_id) on delete cascade,
  team_id         uuid references teams(team_id) on delete set null,
  -- doubtful: may play, check on the day. out: cannot be named.
  status          text not null check (status in ('doubtful', 'out')),
  injury_type     text not null,
  body_part       text,
  severity        text check (severity in ('minor', 'moderate', 'severe')),
  occurred_on     date,
  expected_return date,
  notes           text,
  logged_by       uuid,
  logged_role     text,
  logged_at       timestamptz not null default now(),
  cleared_at      timestamptz,
  cleared_by      uuid,
  cleared_note    text
);
create index if not exists player_fitness_open_idx on player_fitness (player_id) where cleared_at is null;
create index if not exists player_fitness_team_idx on player_fitness (team_id, logged_at desc);

-- ── Transfer interest ───────────────────────────────────────
alter table transfer_requests add column if not exists player_interest text
  check (player_interest in ('interested', 'not_interested'));
alter table transfer_requests add column if not exists player_interest_at timestamptz;

-- ── Access ──────────────────────────────────────────────────
alter table announcements enable row level security;
alter table club_news enable row level security;
alter table training_sessions enable row level security;
alter table training_attendance enable row level security;
alter table player_fitness enable row level security;

grant select, insert, update, delete on
  announcements, club_news, training_sessions, training_attendance, player_fitness
to service_role;
