-- ============================================================
-- Only approved players are public.
--
-- A club's submission waiting on the federation, or one it declined (often
-- a duplicate of somebody already registered), was on the public site as a
-- second copy of the player. Run after attr_kicking.sql. Safe to re-run.
-- ============================================================
create or replace view public.public_players with (security_invoker = true) as
SELECT player_id,
    team_id,
    first_name,
    last_name,
    height_cm,
    weight_kg,
    nationality,
    jersey_number,
    "position",
    secondary_positions,
    category,
    gender,
    is_captain,
    playing_status,
    photo_url,
    COALESCE(rating, 6.0) AS rating,
    attr_strength,
    attr_speed,
    attr_iq,
    attr_defense,
    attr_ability,
    attr_kicking,
    created_at
   FROM players
  WHERE COALESCE(approval_status, 'approved') = 'approved';

-- A declined player is kept, but off the club that submitted them.
update players set team_id = null, is_captain = false
 where approval_status = 'declined' and team_id is not null;
