#!/usr/bin/env bash
# DAMEO server security check — read-only, changes nothing. Prints OK / XAVF lines.
G='\033[32m✔\033[0m'; R='\033[31m✘ XAVF:\033[0m'; Y='\033[33m!\033[0m'
echo "== 1. Internetga ochiq portlar (0.0.0.0 / ::)"
ss -tlnH | awk '{print $4}' | grep -vE '^(127\.|\[::1\]|::1)' | sort -u | sed 's/^/   /'
echo "== 2. Docker portlari"
P=$(docker ps --format '{{.Names}} {{.Ports}}' | tr ',' '\n' | grep -E '0\.0\.0\.0:|:::' || true)
[ -z "$P" ] && echo -e "   $G hammasi faqat 127.0.0.1 da" || echo -e "   $R $P"
echo "== 3. Firewall (ufw)"
if command -v ufw >/dev/null; then ufw status | sed 's/^/   /'; else echo -e "   $Y ufw o'rnatilmagan"; fi
echo "== 4. SSH"
S=$(sshd -T 2>/dev/null)
echo "   port: $(echo "$S" | awk '/^port /{print $2}')"
echo "$S" | grep -q '^passwordauthentication yes' && echo -e "   $R parol bilan kirish YOQIQ (kalit bilan kirish xavfsizroq)" || echo -e "   $G parol bilan kirish o'chiq"
echo "   root kirishi: $(echo "$S" | awk '/^permitrootlogin /{print $2}')"
F=$(journalctl -u ssh -u sshd --since '24 hours ago' 2>/dev/null | grep -c 'Failed password' || true)
echo "   oxirgi 24 soatda noto'g'ri parol urinishlari: $F"
echo "   oxirgi muvaffaqiyatli kirishlar:"; last -n 5 -a 2>/dev/null | head -5 | sed 's/^/     /'
echo "== 5. fail2ban"
if systemctl is-active --quiet fail2ban; then echo -e "   $G ishlayapti"; else echo -e "   $Y yo'q yoki o'chiq (SSH'ga parol terib ko'rishlarni bloklamaydi)"; fi
echo "== 6. Supabase Studio (boshqaruv paneli) tashqaridan"
cd /opt/dameo 2>/dev/null || cd /opt/dameo/docker
C=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 https://api.dameo.uz/ || true)
echo "   https://api.dameo.uz/ → $C  (401 = parol so'raydi, 404 = yopiq)"
DU=$(grep -E '^DASHBOARD_USERNAME=' .env | cut -d= -f2-); DP=$(grep -E '^DASHBOARD_PASSWORD=' .env | cut -d= -f2-)
case "$DP" in *this_password_is_insecure*|"") echo -e "   $R Studio paroli STANDART (hamma biladi)!";; *) [ ${#DP} -lt 16 ] && echo -e "   $Y Studio paroli qisqa (${#DP} belgi)" || echo -e "   $G Studio paroli o'zgartirilgan (${#DP} belgi)";; esac
[ "$DU" = supabase ] && echo -e "   $Y Studio login standart: supabase"
grep -qE '^POSTGRES_PASSWORD=your-super-secret' .env && echo -e "   $R Postgres paroli standart!" || echo -e "   $G Postgres paroli o'zgartirilgan"
grep -qE '^JWT_SECRET=your-super-secret' .env && echo -e "   $R JWT_SECRET standart!" || echo -e "   $G JWT_SECRET o'zgartirilgan"
echo "== 7. nginx: 80/443 faqat Cloudflare'ga"
grep -RqsE 'allow 173\.245\.48\.0' /etc/nginx && echo -e "   $G Cloudflare IP ro'yxati bor" || echo -e "   $Y nginx'da Cloudflare cheklovi topilmadi (ufw'da bo'lishi mumkin)"
echo "== 8. Yangilanishlar"
apt list --upgradable 2>/dev/null | grep -c security | xargs -I{} echo "   xavfsizlik yangilanishlari kutilmoqda: {}"
echo "== TAYYOR"
