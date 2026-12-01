#!/usr/bin/env bash
# DAMEO texnik ishlar rejimi (VPS):   bash dameo_maint.sh on | off | status
#   on     — faqat admin(lar) kira oladi; boshqalarga bot va ilova "Texnik ishlar" deydi
#   off    — hamma uchun ochiq
#   status — hozirgi holat
# Adminlar: DAMEO_ADMIN_CHAT (7550418397). Qo'shimcha: ALLOW="id1,id2" bash dameo_maint.sh on
set -euo pipefail
ok()  { printf '  \033[32m✔\033[0m %s\n' "$*"; }
die() { printf '\n  \033[31m✘ %s\033[0m\n\n' "$*"; exit 1; }
[ "$(id -u)" = 0 ] || die "root sifatida ishga tushiring"
for d in "${SUPA_DIR:-}" /opt/dameo /opt/dameo/docker; do
  if [ -n "$d" ] && [ -f "$d/docker-compose.yml" ]; then SUPA_DIR="$d"; break; fi
done
[ -n "${SUPA_DIR:-}" ] || die "Supabase papkasi topilmadi"
cd "$SUPA_DIR"
SECRETS="$SUPA_DIR/volumes/functions/.dameo-secrets.env"
[ -f "$SECRETS" ] || die "$SECRETS yo'q — avval 2-qadam skripti"
KPORT=$(grep -E '^KONG_HTTP_PORT=' .env | tail -1 | cut -d= -f2 || true); KONG="http://127.0.0.1:${KPORT:-8000}"
ADM=$(grep -E '^DAMEO_ADMIN_CHAT=' "$SECRETS" | tail -1 | cut -d= -f2 || true)

setkey() { local tmp; tmp=$(mktemp); grep -vE "^$1=" "$SECRETS" > "$tmp" || true; [ -n "$2" ] && printf '%s=%s\n' "$1" "$2" >> "$tmp"; cat "$tmp" > "$SECRETS"; rm -f "$tmp"; chmod 600 "$SECRETS"; }
restart() {
  docker compose restart functions >/dev/null 2>&1 || die "functions qayta ishga tushmadi"
  for i in $(seq 1 30); do
    [ "$(curl -s -o /dev/null -w '%{http_code}' "$KONG/functions/v1/telegram-bot?me=1" || true)" = 200 ] && return 0; sleep 2
  done
  die "functions javob bermadi: docker compose logs --tail 30 functions"
}
state() { grep -qE '^DAMEO_MAINTENANCE=1$' "$SECRETS" && echo on || echo off; }

case "${1:-status}" in
  on)
    setkey DAMEO_MAINTENANCE 1
    [ -n "${ALLOW:-}" ] && setkey DAMEO_MAINTENANCE_ALLOW "$ADM,${ALLOW}"
    restart
    ok "TEXNIK ISHLAR YOQILDI — faqat admin kira oladi (${ALLOW:+$ADM,}${ALLOW:-$ADM})" ;;
  off)
    setkey DAMEO_MAINTENANCE ""; setkey DAMEO_MAINTENANCE_ALLOW ""
    restart
    ok "TEXNIK ISHLAR O'CHIRILDI — DAMEO hamma uchun ochiq" ;;
  status)
    echo "  texnik ishlar: $(state)" ;;
  *) die "foydalanish: bash $0 on | off | status" ;;
esac
