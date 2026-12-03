#!/usr/bin/env bash
# DAMEO → VPS, 2-qadam: 9 ta edge function + secret'lar + storage (avatarlar) + tekshiruv.
# VPS'da root sifatida:   bash dameo_vps_step2.sh
# Qayta ishga tushirsa bo'ladi (idempotent) — oxirgi ko'chirish kuni ham shu skript ishlatiladi.
set -euo pipefail

CLOUD_URL="https://reymdxmzfgctdhowndye.supabase.co"
PUBLIC_URL_DEFAULT="https://api.dameo.uz"
MAIN_BOT="Dameo_game"
ADMIN_CHAT_DEFAULT="7550418397"
FUNCS="main telegram-auth telegram-bot match-action payments gifts missions broadcast broadcast-pump daily-winner admin-mcp"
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
# admin-mcp kaliti (Claude ulanishi): bir marta yaratiladi, keyin saqlanadi
MCPKEY=$(grep -E '^DAMEO_MCP_KEY=' "$SECRETS" 2>/dev/null | tail -1 | cut -d= -f2- | tr -dc 'a-f0-9' || true)
MCPNEW=""; if [ ${#MCPKEY} -lt 32 ]; then MCPKEY=$(openssl rand -hex 24); MCPNEW=1; fi
KEEP=$(printf '%s\nDAMEO_MCP_KEY=%s' "$KEEP" "$MCPKEY" | sed '/^$/d')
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
chk "admin-mcp kalitsiz → 404"                404 ''              -X POST -H "$J" -d '{}' "$KONG/functions/v1/admin-mcp/wrong"
chk "admin-mcp (Claude ulanishi) ishlaydi"    200 'dameo-admin'   -X POST -H "$J" -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}' "$KONG/functions/v1/admin-mcp/$MCPKEY"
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
if [ -n "$MCPNEW" ] || [ "${SHOW_MCP:-}" = 1 ]; then
  printf '\n  Claude ulanishi (MAXFIY — hech kimga bermang, chatga yozmang):\n  %s/functions/v1/admin-mcp/%s\n' "$PUB" "$MCPKEY"
fi
exit 0
__PAYLOAD_BELOW__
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
