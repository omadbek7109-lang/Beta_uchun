#!/usr/bin/env bash
# DAMEO: bulut → VPS ma'lumotlarini YANGIDAN ko'chirish (faqat ma'lumot).
# Jadval tuzilishi, SQL funksiyalar, realtime, cron VPS'da joyida qoladi; public jadvallar + auth.users/identities
# bulutdagi so'nggi holat bilan almashtiriladi. Hammasi BITTA tranzaksiyada: xato bo'lsa VPS bazasi o'zgarmaydi.
# Hamma tizimdan chiqadi (sessiyalar ko'chirilmaydi) — Telegram orqali avtomatik qayta kiradi.
# VPS'da root:   bash dameo_sync.sh
set -euo pipefail
PGIMG="postgres:17-alpine"
CLOUD_URL="https://reymdxmzfgctdhowndye.supabase.co"

say()  { printf '\n\033[1;35m== %s\033[0m\n' "$*"; }
ok()   { printf '  \033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m⚠ %s\033[0m\n' "$*"; WARNS=$((WARNS+1)); }
die()  { printf '\n  \033[31m✘ %s\033[0m\n\n' "$*"; exit 1; }
WARNS=0
[ "$(id -u)" = 0 ] || die "root sifatida ishga tushiring"
for c in docker curl python3; do command -v $c >/dev/null || die "$c o'rnatilmagan"; done
for d in "${SUPA_DIR:-}" /opt/dameo /opt/dameo/docker; do
  if [ -n "$d" ] && [ -f "$d/docker-compose.yml" ] && [ -f "$d/.env" ]; then SUPA_DIR="$d"; break; fi
done
[ -n "${SUPA_DIR:-}" ] || die "Supabase papkasi topilmadi"
cd "$SUPA_DIR"
envget() { local v; v=$(grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2-) || true; v=${v%\"}; v=${v#\"}; printf '%s' "$v"; }
SERVICE_KEY=$(envget SERVICE_ROLE_KEY); KPORT=$(envget KONG_HTTP_PORT); KONG="http://127.0.0.1:${KPORT:-8000}"
PUB=$(envget DAMEO_PUBLIC_URL | grep -oE 'https://[A-Za-z0-9.-]+' | head -1 || true); PUB=${PUB:-https://api.dameo.uz}
SECRETS="$SUPA_DIR/volumes/functions/.dameo-secrets.env"
TMP=$(mktemp -d); chmod 700 "$TMP"; trap 'rm -rf "$TMP"' EXIT
STAMP=$(date +%Y%m%d-%H%M%S)

# ---------------------------------------------------------------- 0. Ulanishlar
say "0/6  Ulanishlar"
echo "  Supabase → loyiha → Connect → \"Session pooler\" manzilini nusxalang, [YOUR-PASSWORD] o'rniga baza parolini yozing."
read -rsp "  Bulut bazasi manzili (ekranda ko'rinmaydi): " CLOUD_DB; echo
CLOUD_DB=$(printf '%s' "$CLOUD_DB" | grep -oE 'postgres(ql)?://[^[:space:][:cntrl:]]+' | head -1 || true)
[[ "$CLOUD_DB" =~ ^postgres(ql)?://.+@.+ ]] || die "manzil postgresql://... ko'rinishida bo'lishi kerak"
[[ "$CLOUD_DB" == *YOUR-PASSWORD* ]] && die "[YOUR-PASSWORD] o'rniga haqiqiy parolni yozing"
docker image inspect "$PGIMG" >/dev/null 2>&1 || { echo "  $PGIMG yuklanmoqda…"; docker pull -q "$PGIMG" >/dev/null || die "$PGIMG yuklanmadi"; }
cloud() { docker run --rm -i --network host -e PGCONNECT_TIMEOUT=20 "$PGIMG" psql "$CLOUD_DB" -v ON_ERROR_STOP=1 -qtAX "$@"; }
VPSU=supabase_admin
docker compose exec -T db psql -U "$VPSU" -d postgres -qtAXc 'select 1' >/dev/null 2>&1 || VPSU=postgres
vps() { docker compose exec -T db psql -U "$VPSU" -d postgres -v ON_ERROR_STOP=1 -qtAX "$@"; }
[ "$(cloud -c 'select 1' 2>&1)" = 1 ] || die "bulut bazasiga ulanib bo'lmadi: $(cloud -c 'select 1' 2>&1 | head -2)"
ok "bulut bazasiga ulandi"
[ "$(vps -c 'select rolsuper from pg_roles where rolname = current_user')" = t ] || die "VPS bazasida superuser kerak ($VPSU)"
ok "VPS bazasi ($VPSU)"
FROZEN=$(cloud -c "select not has_schema_privilege('authenticated','public','USAGE')")
if [ "$FROZEN" != t ]; then
  [ "${FORCE:-}" = 1 ] || die "Bulut hali MUZLATILMAGAN — o'yinchilar yozishda davom etyapti. Avval muzlating (yoki sinov uchun: FORCE=1 bash $0)."
  warn "bulut muzlatilmagan (FORCE=1) — sinov nusxasi"
else ok "bulut muzlatilgan — ma'lumot o'zgarmaydi"; fi
grep -qE '^DAMEO_MAINTENANCE=1$' "$SECRETS" 2>/dev/null && ok "VPS: texnik ishlar rejimi yoqilgan" || warn "VPS'da texnik ishlar rejimi o'chiq (bash dameo_maint.sh on)"

# ---------------------------------------------------------------- 1. Tuzilmani solishtirish
say "1/6  Jadvallarni solishtirish"
COLSQL="select quote_ident(n.nspname)||'.'||quote_ident(c.relname), string_agg(quote_ident(a.attname), ',' order by a.attnum)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
  where c.relkind in ('r','p') and not c.relispartition
    and (n.nspname = 'public' or (n.nspname = 'auth' and c.relname in ('users','identities')))
  group by 1 order by 1"
cloud -F $'\t' -c "$COLSQL" > "$TMP/cloud.cols"
vps   -F $'\t' -c "$COLSQL" > "$TMP/vps.cols"
python3 - "$TMP" <<'PY' || exit 1
import sys, pathlib
d = pathlib.Path(sys.argv[1])
def load(n): return {l.split('\t')[0]: l.split('\t')[1].split(',') for l in (d/n).read_text().splitlines() if '\t' in l}
c, v = load('cloud.cols'), load('vps.cols')
missing = sorted(set(c) - set(v))
if missing:
    print("  \033[31m✘ VPS'da yo'q jadvallar (bulutda yangi):", ', '.join(missing), "\033[0m"); sys.exit(1)
plan, notes = [], []
for t in sorted(c):
    cols = [x for x in c[t] if x in set(v[t])]
    lost = [x for x in c[t] if x not in set(v[t])]
    if lost: notes.append(f"{t}: VPS'da yo'q ustunlar {lost}")
    plan.append(f"{t}\t{','.join(cols)}")
(d/'plan').write_text('\n'.join(plan) + '\n')
for n in notes: print("  \033[33m⚠", n, "\033[0m")
extra = sorted(set(v) - set(c))
if extra: print("  ℹ faqat VPS'dagi jadvallar (tegilmaydi):", ', '.join(extra))
print(f"  \033[32m✔\033[0m {len(plan)} ta jadval ko'chiriladi")
PY

# ---------------------------------------------------------------- 2. Bulutdan olish
say "2/6  Bulutdan ma'lumot olish"
LOAD="$TMP/load.sql"
{
  echo "set session_replication_role = replica;"
  echo "set statement_timeout = 0;"
  echo "truncate table $(cut -f1 "$TMP/plan" | paste -sd, -) cascade;"
} > "$LOAD"
N=0
while IFS=$'\t' read -r t cols; do
  [ -n "$t" ] || continue
  printf 'copy %s (%s) from stdin;\n' "$t" "$cols" >> "$LOAD"
  cloud -c "copy (select $cols from $t) to stdout" >> "$LOAD" < /dev/null || die "$t olinmadi"
  printf '\\.\n' >> "$LOAD"
  N=$((N+1))
done < "$TMP/plan"
cloud -c "select format('select setval(%L, %s, %s);', quote_ident(schemaname)||'.'||quote_ident(sequencename), coalesce(last_value, 1), (last_value is not null)::text)
          from pg_sequences where schemaname = 'public'" > "$TMP/seq.sql" < /dev/null
VSEQ=$(vps -c "select string_agg(quote_ident(schemaname)||'.'||quote_ident(sequencename), ' ') from pg_sequences where schemaname='public'")
while IFS= read -r line; do
  s=$(printf '%s' "$line" | sed -E "s/^select setval\('([^']+)'.*/\1/")
  [[ " $VSEQ " == *" $s "* ]] && echo "$line" >> "$LOAD"
done < "$TMP/seq.sql"
PLANN=$(grep -c . "$TMP/plan")
[ "$N" = "$PLANN" ] || die "faqat $N / $PLANN jadval olindi — VPS'ga hech narsa yozilmadi"
ok "$N ta jadval olindi ($(du -h "$LOAD" | cut -f1))"
COUNTSQL="select 'profiles', count(*) from public.profiles union all select 'auth.users', count(*) from auth.users
  union all select 'matches', count(*) from public.matches union all select 'user_wallets', count(*) from public.user_wallets"
cloud -F $'\t' -c "$COUNTSQL" > "$TMP/cloud.count" < /dev/null
# himoya: yozilgandan keyin sonlar bulutdagidan farq qilsa — tranzaksiya bekor bo'ladi
while IFS=$'\t' read -r name cnt; do
  case "$name" in auth.users) tbl=auth.users;; *) tbl="public.$name";; esac
  printf "do \$\$ begin if (select count(*) from %s) <> %s then raise exception 'son mos emas: %s'; end if; end \$\$;\n" "$tbl" "$cnt" "$tbl" >> "$LOAD"
done < "$TMP/cloud.count"

# ---------------------------------------------------------------- 3. VPS'ga yozish
say "3/6  VPS bazasiga yozish (bitta tranzaksiya)"
mkdir -p /opt/dameo-backups; chmod 700 /opt/dameo-backups
docker compose exec -T db pg_dump -U "$VPSU" -d postgres --data-only -n public -n auth -Fc \
  > "/opt/dameo-backups/vps-data-before-sync-$STAMP.dump" 2>/dev/null && ok "eski VPS ma'lumoti zaxirasi: /opt/dameo-backups/vps-data-before-sync-$STAMP.dump" \
  || warn "VPS zaxirasi olinmadi (davom etamiz — tranzaksiya baribir himoya qiladi)"
vps -1 -f - < "$LOAD" > "$TMP/load.out" 2>&1 || { tail -5 "$TMP/load.out"; die "yozishda xato — VPS bazasi O'ZGARMADI"; }
ok "ma'lumotlar yozildi"
vps -F $'\t' -c "$COUNTSQL" > "$TMP/vps.count"
if diff -q "$TMP/cloud.count" "$TMP/vps.count" >/dev/null; then
  ok "sonlar mos: $(tr '\t\n' '= ' < "$TMP/vps.count")"
else warn "sonlar farq qiladi — bulut: $(tr '\t\n' '= ' < "$TMP/cloud.count") | VPS: $(tr '\t\n' '= ' < "$TMP/vps.count")"; fi

# ---------------------------------------------------------------- 4. Avatar manzillari
say "4/6  Avatar manzillari → $PUB"
PRE=$(printf '%s' "$PUB" | sed 's/[.]/\\./g')
read -r -d '' AVSQL <<'SQL' || true
begin;
alter table public.profiles drop constraint if exists avatar_format;
with u as (update public.profiles set avatar = replace(avatar, '__CLOUD__/storage/v1/', '__PUB__/storage/v1/')
           where avatar like '__CLOUD__/storage/v1/%' returning 1)
select count(*) from u;
alter table public.profiles add constraint avatar_format check (
     avatar ~ '^[0-9]{1,3}:[0-9]{1,10}$'
  or avatar ~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/avatars/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,64}(\?v=[0-9]{1,15})?$'
  or avatar ~ '^__PRE__/storage/v1/object/public/avatars/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,64}(\?v=[0-9]{1,15})?$'
  or avatar ~ '^https://t\.me/i/userpic/[0-9]{1,4}/[A-Za-z0-9_.=-]{1,200}$');
commit;
SQL
AVSQL=${AVSQL//__CLOUD__/"$CLOUD_URL"}; AVSQL=${AVSQL//__PUB__/"$PUB"}; AVSQL=${AVSQL//__PRE__/"$PRE"}
CNT=$(printf '%s\n' "$AVSQL" | vps | tr -dc 0-9) || die "avatar manzillarini yangilab bo'lmadi"
ok "$CNT ta profil avatari yangilandi"

# ---------------------------------------------------------------- 5. Avatar fayllari
say "5/6  Avatar fayllari"
cloud -c "select name from storage.objects where bucket_id = 'avatars'" < /dev/null | grep -E '^[0-9a-f-]{36}/[A-Za-z0-9._-]+$' > "$TMP/av.list" || true
TOTAL=$(grep -c . "$TMP/av.list" || true); HAVE=0; NEW=0; FAIL=0
while IFS= read -r name; do
  [ -n "$name" ] || continue
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$KONG/storage/v1/object/public/avatars/$name" || true)" = 200 ] && { HAVE=$((HAVE+1)); continue; }
  case "$name" in *.webp) mime=image/webp;; *.png) mime=image/png;; *) mime=image/jpeg;; esac
  code=$(curl -s -o "$TMP/f" -w '%{http_code}' --max-time 30 "$CLOUD_URL/storage/v1/object/public/avatars/$name" || true)
  [ "$code" = 200 ] || { warn "$name: bulutdan olinmadi ($code)"; FAIL=$((FAIL+1)); continue; }
  up=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$KONG/storage/v1/object/avatars/$name" -H "Authorization: Bearer $SERVICE_KEY" \
        -H "apikey: $SERVICE_KEY" -H "Content-Type: $mime" -H "x-upsert: true" --data-binary @"$TMP/f" || true)
  [ "$up" = 200 ] && NEW=$((NEW+1)) || { warn "$name: yuklanmadi ($up)"; FAIL=$((FAIL+1)); }
done < "$TMP/av.list"
[ "$FAIL" = 0 ] && ok "avatarlar: $TOTAL ta (oldin bor: $HAVE, yangi: $NEW)" || warn "avatarlar: $TOTAL ta, xato: $FAIL"

# ---------------------------------------------------------------- 6. Yakun
say "6/6  Yakun"
docker compose restart functions >/dev/null 2>&1 || warn "functions qayta ishga tushmadi"
ok "eski sessiyalar ko'chirilmadi — o'yinchilar Telegram orqali avtomatik qayta kiradi"
echo
if [ "$WARNS" = 0 ]; then printf '\033[1;32m  TAYYOR — ma'"'"'lumotlar ko'"'"'chdi.\033[0m\n'; else printf '\033[1;33m  TUGADI — %s ta ogohlantirish.\033[0m\n' "$WARNS"; fi
exit 0
