#!/usr/bin/env bash
# DAMEO → VPS, 3-qadam: yangi SINOV boti + test.dameo.uz (asosiy DAMEO frontendi, api.dameo.uz ga ulangan).
# VPS'da root sifatida:   bash dameo_step3.sh        (qayta ishga tushirsa bo'ladi)
set -euo pipefail

CLOUD_URL="https://reymdxmzfgctdhowndye.supabase.co"
OLD_ANON="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJleW1keG16ZmdjdGRob3duZHllIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM0NTk2MTUsImV4cCI6MjEwOTAzNTYxNX0.KRhGjU5YWdY9K0_DKg1X_VYMolVqRUsbyGMzOyqCvOE"
REPO_TGZ="https://codeload.github.com/omadbek7109-lang/Dameo/tar.gz/refs/heads/main"
DOMAIN="${DOMAIN:-test.dameo.uz}"   # asosiy ko'chirishda: DOMAIN=dameo.uz ALLOW_BOT=Dameo_game bash ...
WEBROOT="/var/www/$DOMAIN"
PROTECTED_BOTS="Dameo_game Betauchunbot"

say()  { printf '\n\033[1;35m== %s\033[0m\n' "$*"; }
ok()   { printf '  \033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m⚠ %s\033[0m\n' "$*"; WARNS=$((WARNS+1)); }
die()  { printf '\n  \033[31m✘ %s\033[0m\n\n' "$*"; exit 1; }
WARNS=0
[ "$(id -u)" = 0 ] || die "root sifatida ishga tushiring"
for c in docker curl tar python3 nginx openssl; do command -v $c >/dev/null || die "$c o'rnatilmagan"; done

for d in "${SUPA_DIR:-}" /opt/dameo /opt/dameo/docker; do
  if [ -n "$d" ] && [ -f "$d/docker-compose.yml" ] && [ -f "$d/.env" ]; then SUPA_DIR="$d"; break; fi
done
[ -n "${SUPA_DIR:-}" ] || die "Supabase papkasi topilmadi"
cd "$SUPA_DIR"
envget() { local v; v=$(grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '\r') || true; v=${v%\"}; v=${v#\"}; printf '%s' "$v"; }
envset() { local tmp; tmp=$(mktemp); grep -vE "^$1=" .env > "$tmp" || true; printf '%s=%s\n' "$1" "$2" >> "$tmp"; cat "$tmp" > .env; rm -f "$tmp"; }
ANON_KEY=$(envget ANON_KEY); PUB=$(envget DAMEO_PUBLIC_URL | grep -oE 'https://[A-Za-z0-9.-]+' | head -1 || true); PUB=${PUB:-https://api.dameo.uz}; ADM=$(envget DAMEO_ADMIN_CHAT); ADM=${ADM:-7550418397}
KPORT=$(envget KONG_HTTP_PORT); KONG="http://127.0.0.1:${KPORT:-8000}"
SECRETS="$SUPA_DIR/volumes/functions/.dameo-secrets.env"
[ -f "$SECRETS" ] || die "Avval 2-qadam skriptini ishga tushiring ($SECRETS yo'q)"
[ -n "$ANON_KEY" ] || die ".env da ANON_KEY yo'q"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
STAMP=$(date +%Y%m%d%H%M%S)

# ---------------------------------------------------------------- 1. Sinov boti
say "1/5  Bot"
CUR=$(envget TELEGRAM_BOT_TOKEN)
if [ -n "${TOKEN:-}" ]; then echo "  token buyruq ichidan olindi"
else read -rsp "  Bot tokeni (Enter = hozirgisi): " TOKEN; echo; fi
TOKEN=${TOKEN:-$CUR}; TOKEN=$(printf '%s' "$TOKEN" | grep -oE '[0-9]{6,12}:[A-Za-z0-9_-]{30,}' | head -1 || true)
[[ "$TOKEN" =~ ^[0-9]{6,12}:[A-Za-z0-9_-]{30,}$ ]] || die "token formati noto'g'ri"
BOT=""; ME=""
for i in 1 2 3; do
  ME=$(curl -s --max-time 15 "https://api.telegram.org/bot$TOKEN/getMe" || true)
  BOT=$(printf '%s' "$ME" | grep -o '"username":"[^"]*"' | cut -d'"' -f4 || true)
  [ -n "$BOT" ] && break; sleep 2
done
[ -n "$BOT" ] || die "Telegram tokenni qabul qilmadi (javob: $(printf '%s' "$ME" | head -c 120); token uzunligi ${#TOKEN})"
for p in $PROTECTED_BOTS; do
  [ "$BOT" = "$p" ] && [ "${ALLOW_BOT:-}" != "$p" ] && die "@$BOT — bu sinov boti emas (asosiy yoki beta). BotFather'da /newbot bilan yangi bot oching."
done
HOOK=$(curl -s --max-time 15 "https://api.telegram.org/bot$TOKEN/getWebhookInfo" | grep -o '"url":"[^"]*"' | cut -d'"' -f4 || true)
FORCE=""
case "$HOOK" in
  ""|"$PUB/functions/v1/telegram-bot") ;;
  *) [ "${ALLOW_BOT:-}" = "$BOT" ] && FORCE="&force=1" || die "@$BOT boshqa serverga ulangan ($HOOK). Sinov uchun yangi bot oching." ;;
esac
ok "@$BOT"

# ---------------------------------------------------------------- 2. Frontend
say "2/5  Frontend: asosiy DAMEO → $DOMAIN"
curl -fsSL --max-time 120 "$REPO_TGZ" -o "$TMP/src.tgz" || die "GitHub'dan DAMEO kodi yuklanmadi"
mkdir -p "$TMP/src" && tar -xzf "$TMP/src.tgz" -C "$TMP/src"
DOCS=$(find "$TMP/src" -maxdepth 2 -type d -name docs | head -1)
[ -n "$DOCS" ] && [ -f "$DOCS/app.js" ] && [ -f "$DOCS/index.html" ] || die "docs/app.js topilmadi"
python3 - "$DOCS" "$CLOUD_URL" "$PUB" "$OLD_ANON" "$ANON_KEY" "$BOT" "$STAMP" <<'PY'
import sys, re, pathlib
docs, cloud, pub, old_anon, anon, bot, stamp = sys.argv[1:]
app = pathlib.Path(docs, 'app.js'); s = app.read_text(encoding='utf-8')
n_url, n_key = s.count(cloud), s.count(old_anon)
if n_url < 1 or n_key < 1: sys.exit(f"kutilgan qiymatlar topilmadi (url={n_url}, key={n_key})")
s = s.replace(cloud, pub).replace(old_anon, anon)
n_bot = s.count('Dameo_game'); s = s.replace('Dameo_game', bot)
if 'reymdxmzfgctdhowndye' in s: sys.exit("app.js da eski loyiha manzili qoldi")
app.write_text(s, encoding='utf-8')
idx = pathlib.Path(docs, 'index.html'); h = idx.read_text(encoding='utf-8')
h = re.sub(r'(app\.js\?v=[0-9a-f]+)', r'\1-' + stamp, h)
idx.write_text(h, encoding='utf-8')
print(f"  ✔ app.js: API manzili {n_url} joyda, kalit {n_key} joyda, bot nomi {n_bot} joyda almashtirildi")
PY
rm -rf "$WEBROOT.new"; mkdir -p "$(dirname "$WEBROOT")"; cp -a "$DOCS" "$WEBROOT.new"
chmod -R a+rX "$WEBROOT.new"
[ -d "$WEBROOT" ] && mv "$WEBROOT" "$WEBROOT.old-$STAMP"
mv "$WEBROOT.new" "$WEBROOT"
ok "fayllar: $WEBROOT"

# ---------------------------------------------------------------- 3. nginx
say "3/5  nginx: $DOMAIN"
API_HOST=${PUB#https://}
API_CONF=$(grep -RlE "server_name[^;]*[[:space:]]${API_HOST//./\\.}([[:space:];]|$)" /etc/nginx 2>/dev/null | grep -v "dameo-web-" | head -1 || true)
if [ -z "$API_CONF" ]; then   # oxirgi chora: istalgan Cloudflare Origin sertifikati
  API_CONF=$(grep -RlE '^[[:space:]]*ssl_certificate[[:space:]]' /etc/nginx 2>/dev/null | grep -v "dameo-web-" | head -1 || true)
fi
[ -n "$API_CONF" ] || die "$API_HOST uchun nginx konfiguratsiyasi topilmadi"
CERT=$(grep -E '^\s*ssl_certificate\s' "$API_CONF" | head -1 | awk '{print $2}' | tr -d ';')
KEY=$(grep -E '^\s*ssl_certificate_key\s' "$API_CONF" | head -1 | awk '{print $2}' | tr -d ';')
[ -f "$CERT" ] && [ -f "$KEY" ] || die "sertifikat topilmadi ($API_CONF)"
if openssl x509 -in "$CERT" -noout -text 2>/dev/null | grep -qE "DNS:\*\.dameo\.uz|DNS:$DOMAIN"; then ok "sertifikat $DOMAIN ni qamraydi"
else warn "sertifikat *.dameo.uz ni qamramaydi — Cloudflare SSL 'Full (strict)' bo'lsa $DOMAIN ochilmaydi"; fi
SITE=/etc/nginx/sites-available/dameo-web-$DOMAIN
[ -d /etc/nginx/sites-available ] || SITE=/etc/nginx/conf.d/dameo-web-$DOMAIN.conf
cat > "$SITE" <<NGX
# DAMEO sinov frontendi (asosiy DAMEO build'i, $PUB ga ulangan)
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name $DOMAIN;
    ssl_certificate     $CERT;
    ssl_certificate_key $KEY;
    root $WEBROOT;
    index index.html;
    location = /index.html { add_header Cache-Control "no-cache"; }
    location / { try_files \$uri \$uri/ /index.html; }
}
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    return 301 https://\$host\$request_uri;
}
NGX
[ -d /etc/nginx/sites-enabled ] && ln -sf "$SITE" /etc/nginx/sites-enabled/dameo-web-$DOMAIN
OTHER=$(grep -RlE "server_name[^;]*[[:space:]]${DOMAIN//./\\.}([[:space:];]|$)" /etc/nginx 2>/dev/null | grep -v "dameo-web-" | head -1 || true)
[ -n "$OTHER" ] && warn "$DOMAIN boshqa faylda ham bor: $OTHER (u ustunlik qilishi mumkin)"
nginx -t >/dev/null 2>&1 || { nginx -t; die "nginx konfiguratsiyasida xato"; }
systemctl reload nginx
code=$(curl -sk -o "$TMP/i" -w '%{http_code}' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/" || true)
[ "$code" = 200 ] && grep -q 'app.js' "$TMP/i" && ok "nginx $DOMAIN ni beryapti" || die "nginx $DOMAIN ni bermayapti (kod $code)"

# ---------------------------------------------------------------- 4. Funksiyalar → sinov boti
say "4/5  Funksiyalar sinov botiga ulanadi"
cp -a .env "/opt/dameo-backups/env-$STAMP"; chmod 600 "/opt/dameo-backups/env-$STAMP"
envset TELEGRAM_BOT_TOKEN "$TOKEN"; envset DAMEO_WEBAPP_URL "https://$DOMAIN/"; chmod 600 .env
KEEP=$(grep -E '^DAMEO_MAINTENANCE(_ALLOW)?=' "$SECRETS" 2>/dev/null || true)   # texnik ishlar holati saqlanadi
( umask 077; printf 'TELEGRAM_BOT_TOKEN=%s\nDAMEO_WEBAPP_URL=%s\nDAMEO_PUBLIC_URL=%s\nDAMEO_ADMIN_CHAT=%s\n' "$TOKEN" "https://$DOMAIN/" "$PUB" "$ADM" > "$SECRETS"; [ -n "$KEEP" ] && printf '%s\n' "$KEEP" >> "$SECRETS" || true )
docker compose restart functions >/dev/null 2>&1 || die "functions qayta ishga tushmadi"
code=000
for i in $(seq 1 30); do
  code=$(curl -s -o "$TMP/me" -w '%{http_code}' "$KONG/functions/v1/telegram-bot?me=1" || true)
  [ "$code" = 200 ] && grep -q "\"$BOT\"" "$TMP/me" && break; sleep 2
done
grep -q "\"$BOT\"" "$TMP/me" 2>/dev/null && ok "functions @$BOT tokeni bilan ishlayapti" || die "functions yangi token bilan javob bermadi: $(head -c 200 "$TMP/me")"
curl -s --max-time 30 "$PUB/functions/v1/telegram-bot?setup=1$FORCE" -o "$TMP/setup" || true
if grep -q '"webhook":{"ok":true' "$TMP/setup"; then ok "webhook: @$BOT → $PUB/functions/v1/telegram-bot, menyu tugmasi → https://$DOMAIN/"
else warn "webhook o'rnatilmadi: $(head -c 300 "$TMP/setup")"; fi

# ---------------------------------------------------------------- 5. Tekshiruv
say "5/5  Tekshiruv"
DNS=$(curl -s --max-time 10 -H 'accept: application/dns-json' "https://cloudflare-dns.com/dns-query?name=$DOMAIN&type=A" | grep -c '"Answer"' || true)
if [ "$DNS" != 0 ]; then
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "https://$DOMAIN/" || true)
  [ "$code" = 200 ] && ok "https://$DOMAIN → 200 (Cloudflare orqali)" || warn "https://$DOMAIN → $code"
else
  REC=${DOMAIN%.dameo.uz}; [ "$REC" = "$DOMAIN" ] && REC="@"
  warn "$DOMAIN uchun DNS yozuvi yo'q — Cloudflare'da qo'shing: A  $REC  77.216.167.213  (Proxied, to'q sariq bulut)"
fi
code=$(curl -s -o /dev/null -w '%{http_code}' --http1.1 --max-time 6 -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
  "$PUB/realtime/v1/websocket?apikey=$ANON_KEY&vsn=1.0.0" || true)
[ "$code" = 101 ] && ok "realtime websocket → 101 (jonli o'yinlar ishlaydi)" || warn "realtime websocket → $code (101 kutilgan; nginx'da Upgrade sozlamasi kerak bo'lishi mumkin)"

echo
if [ "$WARNS" = 0 ]; then printf '\033[1;32m  TAYYOR.\033[0m\n'; else printf '\033[1;33m  TUGADI — %s ta ogohlantirish.\033[0m\n' "$WARNS"; fi
cat <<EOF

  Sinov: Telegram'da @$BOT ni oching → /start → "O'yinni boshlash".
EOF
[ "${ALLOW_BOT:-}" = "$BOT" ] && echo "  ESLATMA: BotFather → @$BOT → Bot Settings → Configure Mini App → URL: https://$DOMAIN/"
true
exit 0
