-- DAMEO BETA — "Yangi yil qutisi" (New Year box). Project: dameo-beta ONLY, never the main DAMEO database.
-- The beta has no accounts: a player is a random secret kept on the phone (p_key); the id is its hash.
-- ---------- umumiy qism (beta va asosiy DAMEO uchun bir xil) ----------
-- ny_boxes: one box per player; ny_letters: sealed letters. No client can read the tables: everything goes through
-- the functions below, and the letter TEXT leaves the server only after ny_opens_at().
create table if not exists public.ny_boxes (
  owner      uuid primary key,
  name       text not null check (length(name) between 1 and 40),
  code       text not null unique,
  created_at timestamptz not null default now(),
  opened_at  timestamptz
);
create table if not exists public.ny_letters (
  id          bigint generated always as identity primary key,
  owner       uuid not null references public.ny_boxes(owner) on delete cascade,
  author      uuid not null,
  author_name text not null,
  anon        boolean not null default false,
  body        text not null check (length(body) between 2 and 500),
  style       smallint not null default 0 check (style between 0 and 3), -- the handwriting the author picked
  created_at  timestamptz not null default now(),
  reported_at timestamptz
);
alter table public.ny_letters drop constraint if exists ny_letters_body_check;
alter table public.ny_letters add constraint ny_letters_body_check check (length(body) between 2 and 500);
alter table public.ny_letters add column if not exists style smallint not null default 0 check (style between 0 and 3);
create index if not exists ny_letters_owner_idx on public.ny_letters (owner, id);
create index if not exists ny_letters_author_idx on public.ny_letters (author, created_at);
alter table public.ny_boxes enable row level security;
alter table public.ny_letters enable row level security;
revoke all on public.ny_boxes, public.ny_letters from anon, authenticated;

/* the one moment everything depends on: 31 December 2026, 23:59 Tashkent */
create or replace function public.ny_opens_at() returns timestamptz language sql immutable as $$ select timestamptz '2026-12-31 23:59:00+05' $$;

create or replace function public._ny_box(p_uid uuid, p_force boolean default false) returns json
language plpgsql stable security definer set search_path = public as $$
declare b public.ny_boxes; is_open boolean := p_force or now() >= public.ny_opens_at();
begin
  select * into b from public.ny_boxes where owner = p_uid;
  return json_build_object(
    'now', now(), 'opens_at', public.ny_opens_at(), 'open', is_open,
    'code', b.code, 'name', b.name,
    'count', (select count(*) from public.ny_letters where owner = p_uid and reported_at is null),
    'letters', case when is_open and b.owner is not null then
      coalesce((select json_agg(json_build_object('id', l.id, 'body', l.body, 'style', l.style, 'from', case when l.anon then null else l.author_name end) order by l.id)
                from public.ny_letters l where l.owner = p_uid and l.reported_at is null), '[]'::json) end);
end $$;

create or replace function public._ny_create(p_uid uuid, p_name text) returns json
language plpgsql security definer set search_path = public as $$
declare a constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text; nm text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40);
begin
  if p_uid is null then raise exception 'ny:auth'; end if;
  if now() >= public.ny_opens_at() then raise exception 'ny:closed'; end if;
  if nm = '' then nm := 'DAMEO'; end if;
  for i in 1..8 loop
    select string_agg(substr(a, 1 + floor(random() * length(a))::int, 1), '') into c from generate_series(1, 8);
    begin
      insert into public.ny_boxes (owner, name, code) values (p_uid, nm, c)
      on conflict (owner) do update set name = excluded.name;
      exit;
    exception when unique_violation then null; -- the code is taken: try another one
    end;
  end loop;
  return public._ny_box(p_uid);
end $$;

create or replace function public._ny_info(p_uid uuid, p_code text) returns json
language plpgsql stable security definer set search_path = public as $$
declare b public.ny_boxes;
begin
  select * into b from public.ny_boxes where code = upper(btrim(p_code));
  if not found then raise exception 'ny:notfound'; end if;
  return json_build_object('name', b.name, 'mine', b.owner is not distinct from p_uid, 'now', now(), 'opens_at', public.ny_opens_at(),
    'wrote', exists (select 1 from public.ny_letters where owner = b.owner and author = p_uid),
    'open', now() >= public.ny_opens_at(), 'count', (select count(*) from public.ny_letters where owner = b.owner and reported_at is null));
end $$;

create or replace function public._ny_send(p_uid uuid, p_name text, p_code text, p_body text, p_anon boolean, p_style int) returns json
language plpgsql security definer set search_path = public as $$
declare b public.ny_boxes; t text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g')); nm text := left(btrim(coalesce(p_name, '')), 40);
begin
  if p_uid is null then raise exception 'ny:auth'; end if;
  if now() >= public.ny_opens_at() then raise exception 'ny:closed'; end if;
  select * into b from public.ny_boxes where code = upper(btrim(p_code)) for update; -- the lock also keeps the limits exact
  if not found then raise exception 'ny:notfound'; end if;
  if b.owner = p_uid then raise exception 'ny:self'; end if;
  if length(t) < 2 then raise exception 'ny:empty'; end if;
  if length(t) > 500 then raise exception 'ny:long'; end if;
  if t ~* '(https?://|www\.|t\.me/|@[a-z0-9_]{4,}|\m[a-z0-9-]+\.(uz|com|ru|net|org|me|io|app|xyz)\M)' or t ~ '(\d[\s.-]*){15}\d' then raise exception 'ny:blocked'; end if;
  -- one letter per person in one box (other people's boxes are free to write to)
  if exists (select 1 from public.ny_letters where owner = b.owner and author = p_uid) then raise exception 'ny:once'; end if;
  if (select count(*) from public.ny_letters where author = p_uid and created_at > now() - interval '1 day') >= 40 then raise exception 'ny:limit'; end if;
  if (select count(*) from public.ny_letters where owner = b.owner) >= 1000 then raise exception 'ny:full'; end if;
  insert into public.ny_letters (owner, author, author_name, anon, body, style)
  values (b.owner, p_uid, case when nm = '' then 'DAMEO' else nm end, coalesce(p_anon, false), t, case when p_style between 0 and 3 then p_style else 0 end);
  return json_build_object('ok', true, 'count', (select count(*) from public.ny_letters where owner = b.owner and reported_at is null));
end $$;

/* "Shikoyat": the owner hides a letter from the box; it stays in the table for the moderator */
create or replace function public._ny_report(p_uid uuid, p_id bigint) returns void
language sql security definer set search_path = public as $$
  update public.ny_letters set reported_at = now() where id = p_id and owner = p_uid and reported_at is null and p_uid is not null;
$$;
revoke all on function public._ny_box(uuid, boolean), public._ny_create(uuid, text), public._ny_info(uuid, text),
  public._ny_send(uuid, text, text, text, boolean, int), public._ny_report(uuid, bigint) from public, anon, authenticated;

-- ---------- beta: the player is known by the phone's secret key ----------
create or replace function public._ny_uid(p_key text) returns uuid language plpgsql immutable set search_path = public as $$
begin
  if p_key is null or length(p_key) < 24 or length(p_key) > 80 then raise exception 'ny:auth'; end if;
  return md5('dameo-ny:' || p_key)::uuid;
end $$;
revoke all on function public._ny_uid(text) from public, anon, authenticated;
create or replace function public.ny_box(p_key text) returns json language sql security definer set search_path = public as $$ select public._ny_box(public._ny_uid(p_key)) $$;
-- BETA TEST ONLY: look at the opening before the date (own box only). Must not exist in the main DAMEO.
create or replace function public.ny_box_preview(p_key text) returns json language sql security definer set search_path = public as $$ select public._ny_box(public._ny_uid(p_key), true) $$;
create or replace function public.ny_box_create(p_key text, p_name text) returns json language sql security definer set search_path = public as $$ select public._ny_create(public._ny_uid(p_key), p_name) $$;
create or replace function public.ny_box_info(p_key text, p_code text) returns json language sql security definer set search_path = public as $$ select public._ny_info(public._ny_uid(p_key), p_code) $$;
drop function if exists public.ny_letter_send(text, text, text, text, boolean);
drop function if exists public._ny_send(uuid, text, text, text, boolean);
create or replace function public.ny_letter_send(p_key text, p_name text, p_code text, p_body text, p_anon boolean, p_style int default 0) returns json language sql security definer set search_path = public as $$ select public._ny_send(public._ny_uid(p_key), p_name, p_code, p_body, p_anon, p_style) $$;
create or replace function public.ny_letter_report(p_key text, p_id bigint) returns void language sql security definer set search_path = public as $$ select public._ny_report(public._ny_uid(p_key), p_id) $$;
revoke all on function public.ny_box(text), public.ny_box_preview(text), public.ny_box_create(text, text), public.ny_box_info(text, text),
  public.ny_letter_send(text, text, text, text, boolean, int), public.ny_letter_report(text, bigint) from public;
grant execute on function public.ny_box(text), public.ny_box_preview(text), public.ny_box_create(text, text), public.ny_box_info(text, text),
  public.ny_letter_send(text, text, text, text, boolean, int), public.ny_letter_report(text, bigint) to anon, authenticated;
