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
cat <<EOF

  Keyingi qadam (hali qilinmadi): @$BOT webhook'ini shu serverga ulash —
    curl -s "$PUB/functions/v1/telegram-bot?setup=1"
  Agar "bot-has-other-webhook" desa, bot hozir boshqa backend'ga ulangan; ataylab ko'chirish uchun oxiriga &force=1.
EOF
exit 0
__PAYLOAD_BELOW__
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
