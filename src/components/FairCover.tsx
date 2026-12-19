import { useEffect, useState } from 'react';
import { LuArrowRight, LuClock, LuX } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { backendConfigured } from '../services/config.ts';
import { countdown, FAIR, fairEndsAt, fairState } from '../services/fair.ts';
import { readJSON, writeJSON } from '../services/localStore.ts';
import { myOpenGame } from '../services/online.ts';

const COVER_ART = 'promo/fair-cover.webp';
const SEEN_KEY = 'dameo.fair.cover';
const AGAIN_MS = 3 * 3600_000; // coming back to the app within 3 hours does not show it again
const BEFORE_MS = 2 * 86400_000; // it also announces the fair during the last 2 days before it opens
export const FAIR_COVER_EVENT = 'dameo:fair-cover';

/** one check per app start: returning to the Arena from another page never brings the cover back */
let checked = false;

function due(now: number): boolean {
  const state = fairState(now);
  if (state === 'closed') return false;
  if (!backendConfigured) return true; // beta: at every start, to look at it
  if (state === 'soon' && FAIR.start - now > BEFORE_MS) return false;
  return now - readJSON<number>(SEEN_KEY, 0) > AGAIN_MS;
}

/** ❄️ Full-screen cover of the Winter Fair at the app start: a tap opens the fair, X closes it. */
export function FairCover({ home }: { home: boolean }) {
  const { t } = useI18n();
  const { me, mode, signedIn } = useAuth();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let alive = true;
    // shown only when its picture is ready, so nobody looks at an empty page
    const show = () => {
      const im = new Image();
      im.onload = () => {
        if (!alive) return;
        writeJSON(SEEN_KEY, Date.now());
        setNow(Date.now());
        setOpen(true);
      };
      im.src = COVER_ART;
    };
    window.addEventListener(FAIR_COVER_EVENT, show);
    if (!checked) {
      checked = true;
      // opened by a room / friend link, or with a game waiting: the cover must not stand in the way
      if (home && due(Date.now())) {
        if (mode === 'live' && signedIn && me) void myOpenGame().then((g) => !g && alive && show(), () => undefined);
        else show();
      }
    }
    return () => {
      alive = false;
      window.removeEventListener(FAIR_COVER_EVENT, show);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      clearInterval(id);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = before;
    };
  }, [open]);
  useEffect(() => {
    if (!home && open && !window.location.hash.startsWith('#/shop')) setOpen(false); // the app moved on (a friend joined the room)
  }, [home]);

  if (!open) return null;
  const on = fairState(now) === 'open';
  const go = () => {
    setOpen(false);
    navigate('/shop?cat=fair');
  };
  return (
    <div className="fcv" role="dialog" aria-modal="true" aria-label={t('fair.title')}>
      <img className="fcv-art" src={COVER_ART} alt="" />
      <span className="fcv-snow" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <i key={i} style={{ left: `${(i * 37 + 6) % 100}%`, animationDuration: `${9 + (i % 5) * 2}s`, animationDelay: `${-i * 1.7}s`, width: 3 + (i % 3) * 2, height: 3 + (i % 3) * 2 }} />
        ))}
      </span>
      <button className="fcv-tap" onClick={go}>
        <span className="fcv-head">
          <span className="fcv-brand">DAMEO</span>
          <span className="fcv-title">{t('fair.title')}</span>
          <span className="fcv-date">{t('fair.dates')}</span>
        </span>
        <span className="fcv-foot">
          <span className="fcv-text">{t('fair.coverText')}</span>
          <span className="fcv-timer">
            <LuClock aria-hidden="true" /> {on ? t('fair.endsIn') : t('fair.startsIn')} <b>{countdown((on ? fairEndsAt(now) : FAIR.start) - now, t('fair.day'))}</b>
          </span>
          <span className="btn btn-primary btn-block fcv-go">
            {on ? t('fair.enter') : t('fair.look')} <LuArrowRight />
          </span>
        </span>
      </button>
      <button className="fcv-x" onClick={() => setOpen(false)} aria-label={t('common.close')}>
        <LuX />
      </button>
    </div>
  );
}
