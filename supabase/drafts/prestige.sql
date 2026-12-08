-- DRAFT — Afsona + Prestige for main DAMEO. NOT applied anywhere yet.
-- Mirrors src/services/prestige.ts (keep both in sync; the TS tests are the spec).
-- To wire it in main: call legend_check() after every rating change and prestige_apply_game() for both players
-- inside apply_match_result (service role), after the rating update, once per match.

create sequence if not exists legend_no_seq start 1;

create table if not exists prestige (
  user_id      uuid primary key references profiles(id) on delete cascade,
  legend_no    int  not null unique,
  legend_at    timestamptz not null default now(),
  level        smallint not null default 0 check (level between 0 and 6),
  points       int  not null default 0 check (points >= 0),
  cur_streak   int  not null default 0,
  best_streak  int  not null default 0,
  top10_beaten uuid[] not null default '{}',
  active_days  date[] not null default '{}',
  season_top3  boolean not null default false,
  updated_at   timestamptz not null default now()
);
alter table prestige enable row level security;
create policy prestige_read on prestige for select using (true);   -- public, like the leaderboard; no client writes

-- PO needed inside each level and its extra condition (level 1..6)
create or replace function prestige_need(p_level int) returns int language sql immutable as $$
  select (array[500, 1000, 2000, 3500, 5500, 8000])[p_level];
$$;

create or replace function prestige_gate_ok(s prestige, p_level int, p_now timestamptz) returns boolean language sql stable as $$
  select case p_level
    when 1 then true
    when 2 then s.best_streak >= 10
    when 3 then coalesce(array_length(s.top10_beaten, 1), 0) >= 3
    when 4 then (select count(distinct d) from unnest(s.active_days) d
                 where d >= ((p_now at time zone 'Asia/Tashkent')::date - 29)) >= 20
    when 5 then s.best_streak >= 20
    when 6 then s.season_top3
    else false end;
$$;

-- Becomes an Afsona the first time the rating reaches 11 100 (numbered in order). Idempotent.
create or replace function legend_check(p_user uuid, p_rating int) returns void language plpgsql security definer as $$
begin
  if p_rating >= 11100 then
    insert into prestige (user_id, legend_no) values (p_user, nextval('legend_no_seq'))
    on conflict (user_id) do nothing;
  end if;
end $$;

-- One finished game for one player. Uncounted games change nothing.
create or replace function prestige_apply_game(
  p_user uuid, p_result text, p_vs_human boolean, p_moves int,
  p_opponent uuid, p_opponent_rank int, p_pair_games_today int, p_at timestamptz default now()
) returns int language plpgsql security definer as $$
declare
  s prestige;
  delta int := 0;
  day date := (p_at at time zone 'Asia/Tashkent')::date;
begin
  select * into s from prestige where user_id = p_user for update;
  if not found then return 0; end if;                                   -- not an Afsona
  if not p_vs_human or p_moves < 12 or p_pair_games_today > 5 then return 0; end if;

  if s.level < 6 then
    delta := case p_result
      when 'win'  then case when p_opponent_rank is not null and p_opponent_rank <= 30 then 4 else 2 end
      when 'loss' then case when s.level >= 4 then -2 else -1 end
      else 0 end;
  end if;

  s.points := greatest(0, s.points + delta);
  s.cur_streak := case when p_result = 'win' then s.cur_streak + 1 else 0 end;
  s.best_streak := greatest(s.best_streak, s.cur_streak);
  if not (day = any(s.active_days)) then
    s.active_days := (array_append(s.active_days, day))[greatest(1, array_length(s.active_days, 1) - 58):];
  end if;
  if p_result = 'win' and p_opponent_rank is not null and p_opponent_rank <= 10 and not (p_opponent = any(s.top10_beaten)) then
    s.top10_beaten := array_append(s.top10_beaten, p_opponent);
  end if;

  -- promote while both the PO and the condition of the next level are met; a level is never taken away
  while s.level < 6 and s.points >= prestige_need(s.level + 1) and prestige_gate_ok(s, s.level + 1, p_at) loop
    s.points := s.points - prestige_need(s.level + 1);
    s.level := s.level + 1;
  end loop;
  if s.level = 6 then s.points := 0; end if;

  update prestige set level = s.level, points = s.points, cur_streak = s.cur_streak, best_streak = s.best_streak,
    active_days = s.active_days, top10_beaten = s.top10_beaten, updated_at = now()
  where user_id = p_user;
  return delta;
end $$;

-- Season end job: mark the season's Top 3 (only matters for the last step, Mutlaq), then re-check promotions.
create or replace function prestige_season_top3(p_users uuid[]) returns void language plpgsql security definer as $$
begin
  update prestige set season_top3 = true where user_id = any(p_users);
  -- promotion happens on the player's next counted game (prestige_apply_game re-checks every level)
end $$;

revoke all on function legend_check(uuid, int), prestige_apply_game(uuid, text, boolean, int, uuid, int, int, timestamptz),
  prestige_season_top3(uuid[]) from public, anon, authenticated;

-- Profile level in main: level = 100 when a prestige row exists, otherwise the usual rating formula.
