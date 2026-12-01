#!/usr/bin/env bash
# DAMEO'ni hamma uchun ochish (VPS):  bash dameo_open.sh
#  1) dameo.uz: "Texnik ishlar" sahifasi o'rniga haqiqiy o'yin sahifasi (eski sahifa index.maint.html bo'lib qoladi)
#  2) texnik ishlar rejimi o'chadi (bot va kirish hamma uchun)
#  3) cron'lar yoqiladi (kunlik reyting, o'yin soatlari), kechagi kun g'olibi hisoblanadi
set -uo pipefail
W=/var/www/dameo.uz
ok()   { printf '  \033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m⚠ %s\033[0m\n' "$*"; }

APP=$(ls "$W"/a-*.html 2>/dev/null | head -1)
if [ -n "$APP" ] && grep -q 'Texnik ishlar' "$W/index.html"; then
  cp "$W/index.html" "$W/index.maint.html" && cp "$APP" "$W/index.html" && ok "dameo.uz: haqiqiy o'yin sahifasi qo'yildi"
fi
grep -q 'app.js' "$W/index.html" && ok "index.html o'yinni yuklaydi" || warn "index.html da app.js yo'q — tekshirish kerak"

bash /root/dameo_maint.sh off || warn "texnik ishlar rejimini o'chirib bo'lmadi"

cd /opt/dameo || exit 1
U=supabase_admin; docker compose exec -T db psql -U $U -d postgres -qtAc 'select 1' >/dev/null 2>&1 || U=postgres
q() { docker compose exec -T db psql -U $U -d postgres -qtA -c "$1"; }
q "select cron.alter_job(jobid, active := true) from cron.job where jobname in ('dameo-daily-tick','dameo-clock-sweep','dameo-cron-log-cleanup')" >/dev/null \
  && ok "cron'lar yoqildi" || warn "cron'larni yoqib bo'lmadi"
echo "  cron holati:"; q "select '    '||jobname||' = '||active from cron.job order by jobname"
echo "  daily_tick (kechagi g'olib): $(q 'select public.daily_tick()::text' 2>&1 | head -c 200)"
echo "  daily_tick manzili: $(q "select substring(pg_get_functiondef('public.daily_tick'::regproc) from 'https?://[^'']+')")"
echo
printf '\033[1;32m  TAYYOR — DAMEO hamma uchun ochiq.\033[0m\n'
