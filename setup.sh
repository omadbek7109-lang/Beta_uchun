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
