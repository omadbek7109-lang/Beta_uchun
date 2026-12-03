#!/usr/bin/env bash
# DAMEO web app (dameo.uz): build the newest code from GitHub on this server, try it first, then give it to players.
#
#   bash deploy-web.sh            -> build into /var/www/dameo.uz/next  (only the "🧪 Test versiya" button opens it)
#   bash deploy-web.sh promote    -> the tested version becomes the live one (the old live one is kept)
#   bash deploy-web.sh rollback   -> the previous live version comes back
#   bash deploy-web.sh status     -> what is live, what is waiting in /next
#
# Players are never touched by a build: only "promote" changes what they get.
set -euo pipefail
say()  { printf '\n\033[1;36m== %s\033[0m\n' "$*"; }
ok()   { printf '  \033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
die()  { printf '\n\033[1;31m✘ %s\033[0m\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "root sifatida ishga tushiring"

DOMAIN=${DOMAIN:-dameo.uz}
WEBROOT=${WEBROOT:-/var/www/$DOMAIN}
NEXT="$WEBROOT/next"
RELEASES=${RELEASES:-/var/www/dameo-releases}
SRC=${SRC:-/opt/dameo-src}
REPO=${REPO:-https://github.com/omadbek7109-lang/Dameo.git}
BRANCH=${BRANCH:-main}
STAMP=$(date +%Y%m%d-%H%M%S)
CMD=${1:-build}

# Supabase .env (API address and the public anon key go into the app)
FOUND=""
for d in "${SUPA_DIR:-}" /opt/dameo /opt/dameo/docker; do
  if [ -n "$d" ] && [ -f "$d/docker-compose.yml" ] && [ -f "$d/.env" ]; then FOUND="$d"; break; fi
done
SUPA_DIR=$FOUND
envget() { local v; v=$(grep -E "^$1=" "$SUPA_DIR/.env" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '\r') || true; v=${v%\"}; v=${v#\"}; printf '%s' "$v"; }

# Copies a built site over a folder. index.html goes last, so nobody loads a page whose app.js isn't there yet.
put_site() { # $1 = from, $2 = to
  local from=$1 to=$2
  mkdir -p "$to"
  ( cd "$from" && find . -mindepth 1 -maxdepth 1 ! -name index.html ! -name next -exec cp -a {} "$to"/ \; )
  [ -f "$from/VERSION" ] || rm -f "$to/VERSION"
  cp -a "$from/index.html" "$to/index.html.new" && mv -f "$to/index.html.new" "$to/index.html"
  chmod -R a+rX "$to"
}
# Saves what players get right now (everything in the web folder except /next).
snapshot_live() {
  [ -f "$WEBROOT/index.html" ] || return 0
  mkdir -p "$RELEASES"; chmod 755 "$RELEASES"
  local dst="$RELEASES/live-$STAMP"
  mkdir -p "$dst"
  ( cd "$WEBROOT" && find . -mindepth 1 -maxdepth 1 ! -name next -exec cp -a {} "$dst"/ \; )
  ok "eski versiya saqlandi: $dst"
  # keep the last 6
  { ls -1d "$RELEASES"/live-* 2>/dev/null || true; } | sort | head -n -6 | xargs -r rm -rf
}
ver() { [ -f "$1/VERSION" ] && head -1 "$1/VERSION" || echo "—"; }

# nginx: /next/ is never cached (each build must show up at once), and its own address fallback
nginx_next() {
  local conf; conf=$(grep -RlE "root[[:space:]]+$WEBROOT;" /etc/nginx/sites-enabled /etc/nginx/sites-available /etc/nginx/conf.d 2>/dev/null | head -1 || true)
  [ -n "$conf" ] || { warn "nginx konfiguratsiyasi topilmadi ($WEBROOT) — /next/ baribir ochiladi"; return 0; }
  conf=$(readlink -f "$conf")
  grep -q 'location \^~ /next/' "$conf" && return 0
  grep -q 'location = /index.html' "$conf" || { warn "nginx: kutilgan qator yo'q, /next/ uchun sozlama qo'shilmadi"; return 0; }
  cp -a "$conf" "/root/nginx-$(basename "$conf").bak-$STAMP"
  sed -i '0,/location = \/index.html/{/location = \/index.html/i\    location ^~ /next/ { add_header Cache-Control "no-cache"; try_files $uri $uri/ /next/index.html; }
}' "$conf"
  if nginx -t >/dev/null 2>&1; then systemctl reload nginx && ok "nginx: /next/ keshlanmaydi"
  else cp -a "/root/nginx-$(basename "$conf").bak-$STAMP" "$conf"; warn "nginx sozlamasi qaytarildi (nginx -t o'tmadi)"; fi
}

case "$CMD" in
# ------------------------------------------------------------------------------------------------ build
build)
  [ -n "${SUPA_DIR:-}" ] || die "Supabase papkasi topilmadi (/opt/dameo)"
  ANON=$(envget ANON_KEY)
  PUB=$(envget DAMEO_PUBLIC_URL | grep -oE 'https://[A-Za-z0-9.-]+' | head -1 || true); PUB=${PUB:-https://api.dameo.uz}
  [ -n "$ANON" ] || die ".env da ANON_KEY yo'q"

  say "1/4  Kerakli dasturlar"
  need=""; for p in git unzip curl; do command -v $p >/dev/null || need="$need $p"; done
  if [ -n "$need" ]; then apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq $need >/dev/null; fi
  BUN=$(command -v bun || true); [ -z "$BUN" ] && [ -x /usr/local/bin/bun ] && BUN=/usr/local/bin/bun
  if [ -z "$BUN" ]; then
    case "$(uname -m)" in x86_64) A=x64-baseline ;; aarch64|arm64) A=aarch64 ;; *) die "noma'lum protsessor: $(uname -m)" ;; esac
    T=$(mktemp -d)
    curl -fsSL --max-time 180 "https://github.com/oven-sh/bun/releases/latest/download/bun-linux-$A.zip" -o "$T/bun.zip" || die "bun yuklanmadi"
    unzip -q "$T/bun.zip" -d "$T" && install -m 755 "$T/bun-linux-$A/bun" /usr/local/bin/bun && rm -rf "$T"
    BUN=/usr/local/bin/bun
  fi
  ok "bun $("$BUN" --version)"

  say "2/4  Kod: GitHub ($BRANCH)"
  if [ -d "$SRC/.git" ]; then
    git -C "$SRC" fetch -q --depth 1 origin "$BRANCH" && git -C "$SRC" reset -q --hard FETCH_HEAD && git -C "$SRC" clean -qfdx -e node_modules
  else
    rm -rf "$SRC"; git clone -q --depth 1 -b "$BRANCH" "$REPO" "$SRC"
  fi
  SHA=$(git -C "$SRC" rev-parse --short HEAD); MSG=$(git -C "$SRC" log -1 --format=%s | head -c 90)
  ok "$SHA  $MSG"

  say "3/4  Yig'ish (build)"
  cd "$SRC"
  "$BUN" install --frozen-lockfile >/dev/null 2>&1 || "$BUN" install >/dev/null || die "bun install o'tmadi"
  DAMEO_SUPABASE_URL="$PUB" DAMEO_SUPABASE_ANON_KEY="$ANON" "$BUN" run build:pages > /tmp/dameo-build.log 2>&1 \
    || { tail -30 /tmp/dameo-build.log; die "build o'tmadi (to'liq: /tmp/dameo-build.log)"; }
  [ -f docs/app.js ] && [ -f docs/index.html ] || die "docs/app.js yaratilmadi"
  grep -q "$PUB" docs/app.js || die "app.js ichida $PUB yo'q"
  grep -q 'reymdxmzfgctdhowndye' docs/app.js && die "app.js eski bulut manziliga qarayapti"
  printf '%s  %s  (%s)\n' "$SHA" "$MSG" "$STAMP" > docs/VERSION
  ok "tayyor: $(du -sh docs | cut -f1)"

  say "4/4  Sinov manzili: https://$DOMAIN/next/"
  rm -rf "$NEXT.new"; cp -a docs "$NEXT.new"; rm -f "$NEXT.new/404.html"; chmod -R a+rX "$NEXT.new"
  rm -rf "$NEXT.old"; [ -d "$NEXT" ] && mv "$NEXT" "$NEXT.old"; mv "$NEXT.new" "$NEXT"; rm -rf "$NEXT.old"
  nginx_next
  ok "o'yinchilar hali eski versiyada; botda /start → \"🧪 Test versiya\""
  printf '\n\033[1;32m  TAYYOR — sinab ko'"'"'ring. Hammasi yaxshi bo'"'"'lsa:  bash deploy-web.sh promote\033[0m\n'
  ;;
# ------------------------------------------------------------------------------------------------ promote
promote)
  [ -f "$NEXT/index.html" ] && [ -f "$NEXT/app.js" ] || die "/next da versiya yo'q — avval: bash deploy-web.sh"
  [ "$(ver "$NEXT")" = "$(ver "$WEBROOT")" ] && die "bu versiya allaqachon o'yinchilarda: $(ver "$WEBROOT")"
  say "Yangi versiya → o'yinchilar"
  snapshot_live
  put_site "$NEXT" "$WEBROOT"
  ok "hozir o'yinchilarda: $(ver "$WEBROOT")"
  printf '\n\033[1;32m  TAYYOR. Muammo chiqsa:  bash deploy-web.sh rollback\033[0m\n'
  ;;
# ------------------------------------------------------------------------------------------------ rollback
rollback)
  LAST=$(ls -1d "$RELEASES"/live-* 2>/dev/null | sort | tail -1 || true)
  [ -n "$LAST" ] && [ -f "$LAST/index.html" ] || die "saqlangan eski versiya yo'q"
  say "Oldingi versiyaga qaytish: $(basename "$LAST")"
  put_site "$LAST" "$WEBROOT"
  mv "$LAST" "${LAST/live-/used-}"
  ok "hozir o'yinchilarda: $(ver "$WEBROOT")"
  ;;
# ------------------------------------------------------------------------------------------------ status
status)
  echo "  o'yinchilarda : $(ver "$WEBROOT")"
  echo "  /next (sinov) : $(ver "$NEXT")"
  echo "  saqlanganlar  :"; ls -1d "$RELEASES"/live-* 2>/dev/null | sed 's/^/    /' || echo "    —"
  ;;
*) die "buyruq: build | promote | rollback | status" ;;
esac
