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
  rm -rf "${FN_DIR:?}/$f"; cp -a "$TMP/functions/$f" "$FN_DIR/$f"
done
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
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$KONG/functions/v1/telegram-bot?me=1" || true)
  [ "$code" = 200 ] && break; sleep 2
done
FENV=$(docker inspect "$(docker compose ps -q functions)" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null || true)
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
5nPzufncfG4+N5/3/vn/APkO3NEAuAEA
