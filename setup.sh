#!/usr/bin/env bash
# DAMEO → VPS, 2-qadam: 9 ta edge function + secret'lar + storage (avatarlar) + tekshiruv.
# VPS'da root sifatida:   bash dameo_vps_step2.sh
# Qayta ishga tushirsa bo'ladi (idempotent) — oxirgi ko'chirish kuni ham shu skript ishlatiladi.
set -euo pipefail

CLOUD_URL="https://reymdxmzfgctdhowndye.supabase.co"
PUBLIC_URL_DEFAULT="https://api.dameo.uz"
MAIN_BOT="Dameo_game"
ADMIN_CHAT_DEFAULT="7550418397"
FUNCS="main telegram-auth telegram-bot match-action payments gifts missions broadcast broadcast-pump daily-winner"
AVATARS="0d177aff-2159-47e8-aad4-878e48e87ad2/avatar.jpg
21e956b9-8c60-4da7-b9bb-285dfac1a86f/avatar.webp
2575233c-2574-48ec-b253-639931b530cb/avatar.webp
2f980b62-a522-4b00-b2eb-facfe6777138/avatar.webp
315b5952-fdcf-4688-857e-170767f5b201/avatar.webp
4dc41811-1e82-4bdb-89c3-d48d2f7ab2fe/avatar.webp
77d64618-bf02-46c1-a5a2-c2b8b60a3069/avatar.webp
7d43ba05-4c43-4945-9da1-b213bba6043c/avatar.webp
8d6cca35-dff3-4618-b71b-9bffe9831870/avatar.webp
950b600f-bb4c-42e2-91e4-544bf10febc1/avatar.webp
97631e53-8865-4e22-ae9b-c31e491bf9ce/avatar.webp
a253e11c-3c17-403e-ac6c-0dca7ff85719/avatar.jpg
a3b298ce-9404-4aa0-8878-695d519b1407/avatar.webp
bb82eaaa-ffee-412a-99d2-6348e8159f88/avatar.jpg
c41d8f66-9b28-4cee-8a26-4188c9a02517/avatar.webp
dc7815fa-1215-4110-90d2-184c9a8f1c6b/avatar.webp
eb8e6625-14d6-40d6-97e5-0f963e4230cb/avatar.webp
f11e506f-031b-48e7-82bf-11ec8b0ca859/avatar.webp
f8484548-5c0f-4a78-83a5-e95caa91fb02/avatar.webp
f98e3c0e-f35e-44b6-9c89-93aa4cfa5f1f/avatar.jpg
fde6a0af-087f-4c19-8e55-ff56ba0d6072/avatar.webp"

say()  { printf '\n\033[1;35m== %s\033[0m\n' "$*"; }
ok()   { printf '  \033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m⚠ %s\033[0m\n' "$*"; WARNS=$((WARNS+1)); }
die()  { printf '\n  \033[31m✘ %s\033[0m\n\n' "$*"; exit 1; }
WARNS=0
SELF="$(readlink -f "$0")"
[ "$(id -u)" = 0 ] || die "root sifatida ishga tushiring (sudo bash $0)"
for c in docker curl base64 tar; do command -v $c >/dev/null || die "$c o'rnatilmagan"; done

# ---------------------------------------------------------------- 0. Supabase papkasi
for d in "${SUPA_DIR:-}" /opt/dameo /opt/dameo/docker /opt/dameo/supabase/docker; do
  if [ -n "$d" ] && [ -f "$d/docker-compose.yml" ] && [ -f "$d/.env" ]; then SUPA_DIR="$d"; break; fi
done
[ -n "${SUPA_DIR:-}" ] && [ -f "$SUPA_DIR/docker-compose.yml" ] || die "docker-compose.yml topilmadi. Yo'lni bering: SUPA_DIR=/opt/... bash $0"
cd "$SUPA_DIR"
envget() { local v; v=$(grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '\r') || true; v=$(printf '%s' "$v" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//'); v=${v%\"}; v=${v#\"}; v=${v%\'}; v=${v#\'}; printf '%s' "$v"; }
envset() { # kalitni .env ichida almashtiradi yoki qo'shadi (fayl huquqlari saqlanadi)
  local tmp; tmp=$(mktemp); grep -vE "^$1=" .env > "$tmp" || true; printf '%s=%s\n' "$1" "$2" >> "$tmp"; cat "$tmp" > .env; rm -f "$tmp"; }
SERVICE_KEY=$(envget SERVICE_ROLE_KEY); ANON_KEY=$(envget ANON_KEY)
KPORT=$(envget KONG_HTTP_PORT); KPORT=${KPORT:-8000}
KONG="http://127.0.0.1:$KPORT"
FN_DIR="$SUPA_DIR/volumes/functions"
[ -n "$SERVICE_KEY" ] && [ -n "$ANON_KEY" ] || die ".env da SERVICE_ROLE_KEY / ANON_KEY topilmadi"
[ -d "$FN_DIR" ] || die "$FN_DIR yo'q"
docker compose config --services 2>/dev/null | grep -qx functions || die "docker compose'da 'functions' servisi topilmadi"
STAMP=$(date +%Y%m%d-%H%M%S)
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
ok "Supabase: $SUPA_DIR  (Kong: $KONG)"
[ "$(envget ENABLE_EMAIL_SIGNUP)" = "true" ] || warn "ENABLE_EMAIL_SIGNUP=true emas — telegram-auth parol bilan kirishi ishlamaydi (.env da true qiling, keyin: docker compose up -d auth)"
[ -n "$(envget JWT_SECRET)" ] || die ".env da JWT_SECRET yo'q"

# ---------------------------------------------------------------- 1. Edge function'lar
say "1/5  Edge function'lar (9 ta + main router)"
mkdir -p /opt/dameo-backups; chmod 700 /opt/dameo-backups
tar -czf "/opt/dameo-backups/functions-$STAMP.tgz" -C "$SUPA_DIR/volumes" functions
ok "eski holat zaxirasi: /opt/dameo-backups/functions-$STAMP.tgz"
sed -n '/^__PAYLOAD_BELOW__$/,$p' "$SELF" | tail -n +2 | base64 -d | tar -xz -C "$TMP" || die "ichki arxiv buzilgan (fayl to'liq ko'chmagan bo'lishi mumkin)"
for f in $FUNCS; do
  [ -f "$TMP/functions/$f/index.ts" ] || die "arxivda $f yo'q"
  [ "$f" = main ] && continue
  rm -rf "${FN_DIR:?}/$f"; cp -a "$TMP/functions/$f" "$FN_DIR/$f"
done
# main: faqat index.ts almashtiriladi; Supabase'ning o'z fayllari (events/, logging.ts, ...) joyida qoladi.
# Avvalgi versiya ularni o'chirib yuborgan bo'lsa — eng birinchi zaxiradan qaytariladi.
mkdir -p "$FN_DIR/main"
FIRST_BAK=$(ls /opt/dameo-backups/functions-*.tgz 2>/dev/null | sort | head -1)
if [ -n "$FIRST_BAK" ]; then
  mkdir -p "$TMP/orig" && tar -xzf "$FIRST_BAK" -C "$TMP/orig" functions/main 2>/dev/null || true
  [ -d "$TMP/orig/functions/main" ] && cp -an "$TMP/orig/functions/main/." "$FN_DIR/main/" 2>/dev/null || true
fi
cp -f "$TMP/functions/main/index.ts" "$FN_DIR/main/index.ts"
[ -d "$FN_DIR/main/events" ] && ok "main/events joyida" || warn "main/events topilmadi (eski Supabase versiyasi bo'lsa normal)"
chmod -R a+rX "$FN_DIR"
ok "funksiyalar joylandi: $(echo $FUNCS | wc -w) papka"

# ---------------------------------------------------------------- 2. Secret'lar
say "2/5  Secret'lar"
CUR_TOKEN=$(envget TELEGRAM_BOT_TOKEN)
if [ -n "$CUR_TOKEN" ]; then
  { [ "${AUTO:-}" = 1 ] && TOKEN="" || read -rsp "  Bot tokeni (Enter = .env dagisini qoldirish): " TOKEN; }; echo
  TOKEN=${TOKEN:-$CUR_TOKEN}
else
  { [ "${AUTO:-}" = 1 ] && TOKEN="" || read -rsp "  BETA bot tokeni (BotFather'dan; ekranda ko'rinmaydi): " TOKEN; }; echo
fi
TOKEN=$(printf '%s' "$TOKEN" | grep -oE '[0-9]{6,12}:[A-Za-z0-9_-]{30,}' | head -1 || true)
[[ "$TOKEN" =~ ^[0-9]{6,12}:[A-Za-z0-9_-]{30,}$ ]] || die "token formati noto'g'ri (uzunligi ${#TOKEN}; BotFather'dan qayta nusxalab joylashtiring)"
BOT=$(curl -s --max-time 15 "https://api.telegram.org/bot$TOKEN/getMe" | grep -o '"username":"[^"]*"' | cut -d'"' -f4 || true)
[ -n "$BOT" ] || die "Telegram tokenni qabul qilmadi (getMe xato)"
ok "token ishlaydi: @$BOT"
if [ "$BOT" = "$MAIN_BOT" ] && [ "${ALLOW_MAIN_BOT:-}" != "1" ]; then
  die "Bu ASOSIY bot (@$MAIN_BOT)! Sinov uchun beta bot tokenini bering. (Oxirgi ko'chirish kuni: ALLOW_MAIN_BOT=1 bash $0)"
fi
CUR_WEB=$(envget DAMEO_WEBAPP_URL | grep -oE 'https://[^[:space:][:cntrl:]]+' | head -1 || true)
{ [ "${AUTO:-}" = 1 ] && WEB="" || read -rp "  Mini App manzili (bot tugmasi ochadigan sayt)${CUR_WEB:+ [$CUR_WEB]}: " WEB; }; WEB=${WEB:-$CUR_WEB}
WEB=$(printf '%s' "$WEB" | grep -oE 'https://[^[:space:][:cntrl:]]+' | head -1 || true)
[[ "$WEB" =~ ^https://[^[:space:]]+$ ]] || die "Mini App manzili https:// bilan boshlanishi kerak"
CUR_PUB=$(envget DAMEO_PUBLIC_URL); CUR_PUB=${CUR_PUB:-$PUBLIC_URL_DEFAULT}
CUR_PUB=$(printf '%s' "$CUR_PUB" | grep -oE 'https://[A-Za-z0-9.-]+' | head -1 || true); CUR_PUB=${CUR_PUB:-$PUBLIC_URL_DEFAULT}
{ [ "${AUTO:-}" = 1 ] && PUB="" || read -rp "  API ochiq manzili [$CUR_PUB]: " PUB; }
PUB=$(printf '%s' "$PUB" | grep -oE 'https://[A-Za-z0-9.-]+' | head -1 || true); PUB=${PUB:-$CUR_PUB}
CUR_ADM=$(envget DAMEO_ADMIN_CHAT); CUR_ADM=${CUR_ADM:-$ADMIN_CHAT_DEFAULT}
CUR_ADM=$(printf '%s' "$CUR_ADM" | grep -oE '[0-9]{5,15}' | head -1 || true); CUR_ADM=${CUR_ADM:-$ADMIN_CHAT_DEFAULT}
{ [ "${AUTO:-}" = 1 ] && ADM="" || read -rp "  Super admin Telegram ID [$CUR_ADM]: " ADM; }
ADM=$(printf '%s' "$ADM" | grep -oE '[0-9]{5,15}' | head -1 || true); ADM=${ADM:-$CUR_ADM}
[[ "$ADM" =~ ^[0-9]{5,15}$ ]] || die "admin ID faqat raqam bo'lishi kerak"
cp -a .env "/opt/dameo-backups/env-$STAMP"; chmod 600 "/opt/dameo-backups/env-$STAMP"
envset TELEGRAM_BOT_TOKEN "$TOKEN"; envset DAMEO_WEBAPP_URL "$WEB"; envset DAMEO_PUBLIC_URL "$PUB"; envset DAMEO_ADMIN_CHAT "$ADM"
chmod 600 .env
ok ".env yangilandi (zaxira: /opt/dameo-backups/env-$STAMP)"

# secret'lar fayli: main router uni o'qiydi (compose sozlamasiga bog'liq emas)
SECRETS="$FN_DIR/.dameo-secrets.env"
KEEP=$(grep -E '^DAMEO_MAINTENANCE(_ALLOW)?=' "$SECRETS" 2>/dev/null || true)   # texnik ishlar holati saqlanadi
( umask 077; printf 'TELEGRAM_BOT_TOKEN=%s\nDAMEO_WEBAPP_URL=%s\nDAMEO_PUBLIC_URL=%s\nDAMEO_ADMIN_CHAT=%s\n' "$TOKEN" "$WEB" "$PUB" "$ADM" > "$SECRETS"; [ -n "$KEEP" ] && printf '%s\n' "$KEEP" >> "$SECRETS" || true )
chown root:root "$SECRETS"; chmod 600 "$SECRETS"
ok "secret'lar fayli: $SECRETS (faqat root o'qiydi)"
# compose override (ishlatilsa — qo'shimcha; ishlatilmasa — zarari yo'q)
OVR="$SUPA_DIR/docker-compose.override.yml"
if [ ! -f "$OVR" ] || grep -q 'DAMEO_PUBLIC_URL' "$OVR"; then
cat > "$OVR" <<'YML'
# DAMEO: edge function secret'lari (.env dan olinadi)
services:
  functions:
    environment:
      TELEGRAM_BOT_TOKEN: ${TELEGRAM_BOT_TOKEN}
      DAMEO_WEBAPP_URL: ${DAMEO_WEBAPP_URL}
      DAMEO_PUBLIC_URL: ${DAMEO_PUBLIC_URL}
      DAMEO_ADMIN_CHAT: ${DAMEO_ADMIN_CHAT}
YML
fi
docker compose up -d --force-recreate functions >/dev/null 2>&1 || die "functions konteyneri ishga tushmadi: docker compose logs functions"
sleep 3
CUID=$(docker compose exec -T functions id -u 2>/dev/null | tr -dc 0-9 || true)
if [ -n "$CUID" ] && [ "$CUID" != 0 ]; then
  chown "$CUID" "$SECRETS"; docker compose restart functions >/dev/null 2>&1 || true
  ok "konteyner foydalanuvchisi uid=$CUID — fayl unga berildi"
fi
code=000; body=""
for i in $(seq 1 30); do
  code=$(curl -s -o "$TMP/me" -w '%{http_code}' "$KONG/functions/v1/telegram-bot?me=1" || true)
  [ "$code" = 200 ] && break; sleep 2
done
if [ "$code" != 200 ]; then
  echo "  javob: $(head -c 200 "$TMP/me" 2>/dev/null)"
  docker compose ps -a functions || true
  docker compose logs --tail 20 functions 2>&1 | grep -viE 'token|key|secret' || true
  die "functions javob bermadi (oxirgi kod: $code) — yuqoridagini skrinshot qiling"
fi
grep -q "\"$BOT\"" "$TMP/me" && ok "functions ishlayapti, token konteynerga yetdi (@$BOT)" || warn "functions javobi kutilmagan: $(head -c 200 "$TMP/me")"

# ---------------------------------------------------------------- 3. Storage
say "3/5  Storage: bucket'lar + avatarlar"
psqlq() { docker compose exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA "$@"; }
psqlq <<'SQL' >/dev/null
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 512000,  array['image/webp','image/jpeg','image/png']),
  ('shop',    'shop',    true, 1048576, array['image/webp','image/png','image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
SQL
ok "bucket'lar: avatars, shop (public)"
DBLIST=$(psqlq -c "select name from storage.objects where bucket_id='avatars'" 2>/dev/null || true)
LIST=$(printf '%s\n%s\n' "$AVATARS" "$DBLIST" | grep -E '^[0-9a-f-]{36}/[A-Za-z0-9._-]+$' | sort -u)
TOTAL=$(printf '%s\n' "$LIST" | grep -c . || true); DONE=0; FAIL=0
while IFS= read -r name; do
  [ -n "$name" ] || continue
  case "$name" in *.webp) mime=image/webp;; *.png) mime=image/png;; *) mime=image/jpeg;; esac
  # VPS'da allaqachon bor bo'lsa — tegilmaydi (o'yinchi ko'chishdan keyin almashtirgan bo'lishi mumkin)
  if [ "$(curl -s -o /dev/null -w '%{http_code}' "$KONG/storage/v1/object/public/avatars/$name" || true)" = 200 ]; then DONE=$((DONE+1)); continue; fi
  code=$(curl -s -o "$TMP/f" -w '%{http_code}' --max-time 30 "$CLOUD_URL/storage/v1/object/public/avatars/$name" || true)
  if [ "$code" != 200 ]; then
    # bulutda yo'q, lekin VPS'da allaqachon bor bo'lsa — joyida qoldiramiz
    have=$(curl -s -o /dev/null -w '%{http_code}' "$KONG/storage/v1/object/public/avatars/$name" || true)
    if [ "$have" = 200 ]; then DONE=$((DONE+1)); else warn "$name: bulutdan olinmadi ($code)"; FAIL=$((FAIL+1)); fi
    continue
  fi
  up=$(curl -s -o "$TMP/r" -w '%{http_code}' -X POST "$KONG/storage/v1/object/avatars/$name" \
        -H "Authorization: Bearer $SERVICE_KEY" -H "apikey: $SERVICE_KEY" \
        -H "Content-Type: $mime" -H "x-upsert: true" -H "cache-control: max-age=3600" --data-binary @"$TMP/f" || true)
  size=$(stat -c%s "$TMP/f")
  got=$(curl -s -o "$TMP/g" -w '%{http_code}' "$KONG/storage/v1/object/public/avatars/$name" || true)
  if [ "$up" = 200 ] && [ "$got" = 200 ] && [ "$(stat -c%s "$TMP/g")" = "$size" ]; then DONE=$((DONE+1))
  else warn "$name: yuklanmadi (upload $up, tekshiruv $got) $(head -c 160 "$TMP/r")"; FAIL=$((FAIL+1)); fi
done <<< "$LIST"
if [ "$FAIL" = 0 ]; then ok "avatarlar: $DONE / $TOTAL ko'chdi"; else warn "avatarlar: $DONE / $TOTAL ko'chdi, $FAIL tasi xato"; fi
[[ "$PUB" =~ ^https://[a-z0-9.-]+$ ]] || die "API manzili noto'g'ri: $PUB"
PRE=$(printf '%s' "$PUB" | sed 's/[.]/\\./g')   # https://api\.dameo\.uz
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
CNT=$(printf '%s\n' "$AVSQL" | psqlq | tr -dc 0-9) || die "avatar manzillarini yangilab bo'lmadi (yuqoridagi xato)"
ok "avatar_format cheklovi $PUB manzilini ham qabul qiladi"
ok "profiles.avatar manzillari $PUB ga o'zgartirildi: $CNT ta"
LEFT=$(psqlq -c "select count(*) from public.profiles where avatar like '%supabase.co%'")
[ "$LEFT" = 0 ] || warn "hali ham supabase.co ga ishora qiluvchi avatarlar: $LEFT"

# ---------------------------------------------------------------- 4. Tekshiruv
say "4/5  Tekshiruv"
chk() { # nom, kutilgan kod, kutilgan matn (bo'sh bo'lishi mumkin), curl argumentlari...
  local name=$1 want=$2 needle=$3; shift 3
  local code body; code=$(curl -s -o "$TMP/t" -w '%{http_code}' --max-time 30 "$@" || true); body=$(head -c 300 "$TMP/t")
  if [ "$code" = "$want" ] && { [ -z "$needle" ] || grep -q -- "$needle" "$TMP/t"; }; then ok "$name → $code"
  else warn "$name → $code (kutilgan $want${needle:+, \"$needle\"}): $body"; fi
}
J='Content-Type: application/json'
chk "telegram-bot ?me=1 (JWT'siz, token)"     200 "\"$BOT\""      "$KONG/functions/v1/telegram-bot?me=1"
chk "telegram-auth info (anon kalit)"         200 '"ok":true'     -X POST -H "$J" -H "Authorization: Bearer $ANON_KEY" -d '{"info":true}' "$KONG/functions/v1/telegram-auth"
chk "telegram-auth JWT'siz → rad"             401 'Invalid JWT'   -X POST -H "$J" -d '{"info":true}' "$KONG/functions/v1/telegram-auth"
chk "telegram-auth soxta initData → rad"      401 'bad-signature' -X POST -H "$J" -H "Authorization: Bearer $ANON_KEY" -d '{"initData":"user=%7B%22id%22%3A1%7D&hash=00"}' "$KONG/functions/v1/telegram-auth"
for f in match-action payments gifts missions broadcast; do
  chk "$f (anon) → funksiya ishlaydi, user yo'q" 401 'unauthorized' -X POST -H "$J" -H "Authorization: Bearer $ANON_KEY" -d '{}' "$KONG/functions/v1/$f"
done
chk "broadcast-pump (yon ta'sirsiz)"          405 'method'        -X PUT "$KONG/functions/v1/broadcast-pump"
chk "daily-winner (yon ta'sirsiz)"            405 ''              -X PUT "$KONG/functions/v1/daily-winner"
chk "noma'lum funksiya → 404"                 404 ''              "$KONG/functions/v1/hello"
say "     Cloudflare orqali (tashqi zanjir)"
chk "$PUB telegram-bot ?me=1"                 200 "\"$BOT\""      "$PUB/functions/v1/telegram-bot?me=1"
FIRST=$(printf '%s\n' "$LIST" | head -1)
if [ -n "$FIRST" ]; then chk "$PUB avatar" 200 '' "$PUB/storage/v1/object/public/avatars/$FIRST"; fi

# ---------------------------------------------------------------- 5. Xavfsizlik: ochiq portlar
say "5/5  Ochiq portlar (Docker ufw'ni chetlab o'tadi!)"
PUBPORTS=$(docker ps --format '{{.Names}} {{.Ports}}' | tr ',' '\n' | grep -E '0\.0\.0\.0:|:::' | grep -oE '(0\.0\.0\.0|::):[0-9]+' | sort -u | tr '\n' ' ' || true)
if [ -n "$PUBPORTS" ]; then
  warn "Internetga ochiq Docker portlari: $PUBPORTS"
  echo "     (Kong 8000/8443, Postgres 5432/6543 tashqaridan ochiq bo'lmasligi kerak — keyingi qadamda yopamiz)"
else ok "Docker portlari faqat 127.0.0.1 da"; fi

echo
if [ "$WARNS" = 0 ]; then printf '\033[1;32m  TAYYOR — hammasi o'"'"'tdi.\033[0m\n'; else printf '\033[1;33m  TUGADI — %s ta ogohlantirish bor (yuqoriga qarang).\033[0m\n' "$WARNS"; fi
exit 0
__PAYLOAD_BELOW__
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
