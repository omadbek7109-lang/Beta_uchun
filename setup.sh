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
mkdir -p /opt/dameo-backups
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

OVR="$SUPA_DIR/docker-compose.override.yml"
if [ -f "$OVR" ] && ! grep -q 'DAMEO_PUBLIC_URL' "$OVR"; then
  die "$OVR allaqachon bor. Unga 'functions: environment:' ostiga TELEGRAM_BOT_TOKEN, DAMEO_WEBAPP_URL, DAMEO_PUBLIC_URL, DAMEO_ADMIN_CHAT ni \${...} ko'rinishida qo'shing va skriptni qayta ishga tushiring."
fi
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
docker compose config -q || die "docker compose config xato (override faylini tekshiring)"
docker compose up -d --force-recreate functions >/dev/null 2>&1 || die "functions konteyneri ishga tushmadi: docker compose logs functions"
code=000
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$KONG/functions/v1/telegram-bot?me=1" || true)
  [ "$code" = 200 ] && break; sleep 2
done
if [ "$code" != 200 ]; then
  docker compose ps -a functions || true
  docker compose logs --tail 30 functions 2>&1 | grep -vE 'TOKEN|KEY|SECRET' || true
  die "functions 60 soniyada javob bermadi (oxirgi kod: $code) — yuqoridagi logni skrinshot qiling"
fi
ok "functions konteyneri ishlayapti"
FENV=$(docker inspect "$(docker compose ps -aq functions | head -1)" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null || true)
if printf '%s\n' "$FENV" | grep -q '^TELEGRAM_BOT_TOKEN=.' && printf '%s\n' "$FENV" | grep -q '^DAMEO_PUBLIC_URL=.'; then ok "secret'lar konteynerda bor"
else die "secret'lar functions konteyneriga yetib bormadi (docker compose config | grep -A12 'functions:')"; fi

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
CNT=$(psqlq -c "with u as (update public.profiles set avatar = replace(avatar, '$CLOUD_URL/storage/v1/', '$PUB/storage/v1/') where avatar like '$CLOUD_URL/storage/v1/%' returning 1) select count(*) from u")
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
