-- ============================================================
-- A player whose contract has ended becomes a free agent.
--
-- Out of contract meant nothing in the data: the player kept their club, so
-- they stayed in the club's squad, counted towards its 30 per grade, and a
-- club wanting them still had to ask the old club and pay a fee. Now, once
-- the last contract a player held with their club has ended and there is no
-- later one (a renewal), the player is released: no club, so a free agent
-- that any club can sign.
--
-- Only players who have had a contract with their club are touched. Players
-- with no contract on record at all, and players on loan (whose contract is
-- with their parent club), are left where they are.
--
-- Offers stay open for 30 days from when they were made. An offer still open
-- when the player is released stays in their portal, and accepting it brings
-- them back to that club. After 30 days an unanswered offer lapses.
--
-- Runs every night at 00:05 UTC through pg_cron. Safe to re-run.
-- ============================================================

create or replace function release_expired_contracts()
returns integer language plpgsql security definer set search_path = public as $$
declare
  released integer;
begin
  -- Offers nobody answered in 30 days lapse.
  update contracts
     set status = 'withdrawn',
         answered_at = now(),
         decline_note = coalesce(decline_note, 'Lapsed: not answered within 30 days.')
   where status in ('offered', 'countered')
     and offered_at < now() - interval '30 days';

  with ended as (
    select p.player_id, p.team_id, max(c.ends_on) as last_end
    from players p
    join teams t on t.team_id = p.team_id and t.team_type = 'club'
    join contracts c on c.player_id = p.player_id and c.team_id = p.team_id and c.status = 'accepted'
    group by p.player_id, p.team_id
    having max(c.ends_on) < current_date
  ),
  closed as (
    update player_history h
       set left_date = e.last_end
      from ended e
     where h.player_id = e.player_id and h.team_id = e.team_id and h.left_date is null
    returning h.player_id
  ),
  moved as (
    update players p
       set team_id = null, is_captain = false
      from ended e
     where p.player_id = e.player_id and p.team_id = e.team_id
    returning p.player_id
  )
  select count(*) into released from moved;
  return released;
end
$$;

-- ── Accepting an offer ──────────────────────────────────────
-- An offer older than 30 days cannot be accepted, even before the nightly
-- run has marked it lapsed. A free agent accepting an offer rejoins that
-- club; a player who has since signed somewhere else cannot accept an old
-- club's offer. Joining still goes through the 30-per-grade cap on players.
create or replace function on_contract_accepted()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  current_team uuid;
  club_name text;
begin
  if new.status <> 'accepted' or old.status not in ('offered', 'countered') then
    return new;
  end if;

  if old.offered_at < now() - interval '30 days' then
    raise exception 'This offer has lapsed: offers are open for 30 days. Ask the club for a new one.'
      using errcode = 'check_violation';
  end if;

  select team_id into current_team from players where player_id = new.player_id;

  if current_team is null then
    update players set team_id = new.team_id where player_id = new.player_id;
    insert into player_history (player_id, team_id, season, role, joined_date, notes)
    values (new.player_id, new.team_id, extract(year from greatest(new.starts_on, current_date))::text,
            'signing', current_date, 'Re-signed as a free agent on the contract offered before their last one ended.');
  elsif current_team <> new.team_id then
    select name into club_name from teams where team_id = current_team;
    raise exception 'You are now with %, so this offer can no longer be accepted.', coalesce(club_name, 'another club')
      using errcode = 'check_violation';
  end if;

  return new;
end
$$;

drop trigger if exists contract_accepted on contracts;
create trigger contract_accepted
  before update of status on contracts
  for each row execute function on_contract_accepted();

create extension if not exists pg_cron;

select cron.unschedule(jobid) from cron.job where jobname = 'release-expired-contracts';
select cron.schedule('release-expired-contracts', '5 0 * * *', $$select release_expired_contracts()$$);
