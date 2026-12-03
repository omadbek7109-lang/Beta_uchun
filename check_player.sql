-- DAMEO: is a player boosting their rating? Read-only report.
-- usage: ... psql -v u=398785 -f check_player.sql   (u = part of the username or the Telegram id)
\pset pager off
\pset border 1
\echo '===== 1. Player'
create temp table _p as
  select id, username, tg_id, rating, rated_games, wins, losses, draws, created_at, banned_until
  from public.profiles
  where username ilike '%' || :'u' || '%' or tg_id::text = :'u'
  limit 3;
select username, tg_id, rating, rated_games, wins, losses, draws, to_char(created_at + interval '5 hours', 'DD.MM HH24:MI') as joined, banned_until from _p;

\echo '===== 2. Rated games, last 7 days, by opponent (human players only)'
select coalesce(o.username, '?') as opponent, o.tg_id as opp_tg,
       to_char(o.created_at + interval '5 hours', 'DD.MM HH24:MI') as opp_joined, o.rated_games as opp_games,
       count(*) as games,
       count(*) filter (where (m.result = 'white' and m.white_id = p.id) or (m.result = 'black' and m.black_id = p.id)) as won,
       sum(case when m.white_id = p.id then m.white_delta else m.black_delta end) as rating_gained,
       round(avg(m.move_count)) as avg_moves,
       count(*) filter (where m.move_count < 16) as short_games,
       string_agg(distinct m.result_reason, ',') as how_ended
from _p p
join public.matches m on (m.white_id = p.id or m.black_id = p.id)
left join public.profiles o on o.id = case when m.white_id = p.id then m.black_id else m.white_id end
where m.virtual_id is null and not coalesce(m.vs_bot, false) and m.rating_applied and m.ended_at > now() - interval '7 days'
group by o.username, o.tg_id, o.created_at, o.rated_games
order by games desc
limit 25;

\echo '===== 3. Rating gained per day (Tashkent), all rated games'
select to_char(m.ended_at + interval '5 hours', 'DD.MM') as day,
       count(*) as games,
       count(*) filter (where m.virtual_id is not null) as vs_virtual,
       sum(case when m.white_id = p.id then m.white_delta else m.black_delta end) as gained,
       count(*) filter (where m.move_count < 16) as short_games
from _p p join public.matches m on (m.white_id = p.id or m.black_id = p.id)
where m.rating_applied and m.ended_at > now() - interval '14 days'
group by 1 order by min(m.ended_at);

\echo '===== 4. Last 30 rated games'
select to_char(m.ended_at + interval '5 hours', 'DD.MM HH24:MI') as at,
       case when m.virtual_id is not null then 'virtual' else coalesce(o.username, '?') end as opponent,
       case when (m.result = 'white' and m.white_id = p.id) or (m.result = 'black' and m.black_id = p.id) then 'WIN' when m.result = 'draw' then 'draw' else 'loss' end as res,
       m.result_reason as how, m.move_count as moves,
       case when m.white_id = p.id then m.white_delta else m.black_delta end as delta,
       m.time_control as tc, m.rating_note as note
from _p p join public.matches m on (m.white_id = p.id or m.black_id = p.id)
left join public.profiles o on o.id = case when m.white_id = p.id then m.black_id else m.white_id end
where m.rating_applied
order by m.ended_at desc limit 30;

\echo '===== 5. Opponents who lost to this player and joined in the last 7 days (possible second accounts)'
select o.username, o.tg_id, to_char(o.created_at + interval '5 hours', 'DD.MM HH24:MI') as joined, o.rated_games, o.rating,
       count(*) as lost_to_him
from _p p join public.matches m on (m.white_id = p.id or m.black_id = p.id)
join public.profiles o on o.id = case when m.white_id = p.id then m.black_id else m.white_id end
where m.rating_applied and m.virtual_id is null
  and ((m.result = 'white' and m.white_id = p.id) or (m.result = 'black' and m.black_id = p.id))
  and o.created_at > now() - interval '7 days'
group by o.username, o.tg_id, o.created_at, o.rated_games, o.rating
order by lost_to_him desc limit 15;
