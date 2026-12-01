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
