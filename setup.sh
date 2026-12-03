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
