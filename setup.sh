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
envget() { local v; v=$(grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2-) || true; v=${v%\"}; v=${v#\"}; printf '%s' "$v"; }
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
  read -rsp "  Bot tokeni (Enter = .env dagisini qoldirish): " TOKEN; echo
  TOKEN=${TOKEN:-$CUR_TOKEN}
else
  read -rsp "  BETA bot tokeni (BotFather'dan; ekranda ko'rinmaydi): " TOKEN; echo
fi
[[ "$TOKEN" =~ ^[0-9]{6,12}:[A-Za-z0-9_-]{30,}$ ]] || die "token formati noto'g'ri"
BOT=$(curl -s --max-time 15 "https://api.telegram.org/bot$TOKEN/getMe" | grep -o '"username":"[^"]*"' | cut -d'"' -f4 || true)
[ -n "$BOT" ] || die "Telegram tokenni qabul qilmadi (getMe xato)"
ok "token ishlaydi: @$BOT"
if [ "$BOT" = "$MAIN_BOT" ] && [ "${ALLOW_MAIN_BOT:-}" != "1" ]; then
  die "Bu ASOSIY bot (@$MAIN_BOT)! Sinov uchun beta bot tokenini bering. (Oxirgi ko'chirish kuni: ALLOW_MAIN_BOT=1 bash $0)"
fi
CUR_WEB=$(envget DAMEO_WEBAPP_URL)
read -rp "  Mini App manzili (bot tugmasi ochadigan sayt)${CUR_WEB:+ [$CUR_WEB]}: " WEB; WEB=${WEB:-$CUR_WEB}
[[ "$WEB" =~ ^https://[^[:space:]]+$ ]] || die "Mini App manzili https:// bilan boshlanishi kerak"
CUR_PUB=$(envget DAMEO_PUBLIC_URL); CUR_PUB=${CUR_PUB:-$PUBLIC_URL_DEFAULT}
read -rp "  API ochiq manzili [$CUR_PUB]: " PUB; PUB=${PUB:-$CUR_PUB}; PUB=${PUB%/}
CUR_ADM=$(envget DAMEO_ADMIN_CHAT); CUR_ADM=${CUR_ADM:-$ADMIN_CHAT_DEFAULT}
read -rp "  Super admin Telegram ID [$CUR_ADM]: " ADM; ADM=${ADM:-$CUR_ADM}
[[ "$ADM" =~ ^[0-9]{5,15}$ ]] || die "admin ID faqat raqam bo'lishi kerak"
cp -a .env "/opt/dameo-backups/env-$STAMP"; chmod 600 "/opt/dameo-backups/env-$STAMP"
envset TELEGRAM_BOT_TOKEN "$TOKEN"; envset DAMEO_WEBAPP_URL "$WEB"; envset DAMEO_PUBLIC_URL "$PUB"; envset DAMEO_ADMIN_CHAT "$ADM"
chmod 600 .env
ok ".env yangilandi (zaxira: /opt/dameo-backups/env-$STAMP)"

# secret'lar fayli: main router uni o'qiydi (compose sozlamasiga bog'liq emas)
SECRETS="$FN_DIR/.dameo-secrets.env"
( umask 077; printf 'TELEGRAM_BOT_TOKEN=%s\nDAMEO_WEBAPP_URL=%s\nDAMEO_PUBLIC_URL=%s\nDAMEO_ADMIN_CHAT=%s\n' "$TOKEN" "$WEB" "$PUB" "$ADM" > "$SECRETS" )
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
cat <<EOF

  Keyingi qadam (hali qilinmadi): @$BOT webhook'ini shu serverga ulash —
    curl -s "$PUB/functions/v1/telegram-bot?setup=1"
  Agar "bot-has-other-webhook" desa, bot hozir boshqa backend'ga ulangan; ataylab ko'chirish uchun oxiriga &force=1.
EOF
exit 0
__PAYLOAD_BELOW__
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
GFLDALgBAA==
