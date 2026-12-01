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
  read -rsp "  Bot tokeni (Enter = .env dagisini qoldirish): " TOKEN; echo
  TOKEN=${TOKEN:-$CUR_TOKEN}
else
  read -rsp "  BETA bot tokeni (BotFather'dan; ekranda ko'rinmaydi): " TOKEN; echo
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
read -rp "  Mini App manzili (bot tugmasi ochadigan sayt)${CUR_WEB:+ [$CUR_WEB]}: " WEB; WEB=${WEB:-$CUR_WEB}
WEB=$(printf '%s' "$WEB" | grep -oE 'https://[^[:space:][:cntrl:]]+' | head -1 || true)
[[ "$WEB" =~ ^https://[^[:space:]]+$ ]] || die "Mini App manzili https:// bilan boshlanishi kerak"
CUR_PUB=$(envget DAMEO_PUBLIC_URL); CUR_PUB=${CUR_PUB:-$PUBLIC_URL_DEFAULT}
CUR_PUB=$(printf '%s' "$CUR_PUB" | grep -oE 'https://[A-Za-z0-9.-]+' | head -1 || true); CUR_PUB=${CUR_PUB:-$PUBLIC_URL_DEFAULT}
read -rp "  API ochiq manzili [$CUR_PUB]: " PUB
PUB=$(printf '%s' "$PUB" | grep -oE 'https://[A-Za-z0-9.-]+' | head -1 || true); PUB=${PUB:-$CUR_PUB}
CUR_ADM=$(envget DAMEO_ADMIN_CHAT); CUR_ADM=${CUR_ADM:-$ADMIN_CHAT_DEFAULT}
CUR_ADM=$(printf '%s' "$CUR_ADM" | grep -oE '[0-9]{5,15}' | head -1 || true); CUR_ADM=${CUR_ADM:-$ADMIN_CHAT_DEFAULT}
read -rp "  Super admin Telegram ID [$CUR_ADM]: " ADM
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
