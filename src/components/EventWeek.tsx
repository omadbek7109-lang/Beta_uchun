import { useEffect, useState } from 'react';
import { LuChevronRight, LuClock, LuCrown, LuGift } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { BOT_POINTS, FRIEND_GAMES, friendOver, DRAW_POINTS, FRIEND_POINTS, betaNextDay, betaRestart, betaTryTitle, titleTry, useWeek, useWeekTitle, weekNow } from '../services/eventWeek.ts';
import { Avatar } from './Avatar.tsx';
import { KingMark, WeekKing, useKing } from './WeekKing.tsx';

/** "5 kun 12:44:18" to the end of the week; its own component, so only this redraws every second */
function WeekClock() {
  const { t } = useI18n();
  const w = useWeek();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((x) => x + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  const s = Math.max(0, Math.floor((w.weekEndsAt - weekNow()) / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const hms = `${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
  return (
    <span className="ew-clock">
      <LuClock />
      <span>
        <b>{s >= 86_400 ? t('ew.clock', { d: Math.floor(s / 86_400), t: hms }) : hms}</b>
        <small>{t('ew.toEnd')}</small>
      </span>
    </span>
  );
}

/** "Haftalik reyting" tab: the card with the cups, then the table */
export function WeekTab({ onPlay }: { onPlay: () => void }) {
  const { t } = useI18n();
  const { me } = useAuth();
  const w = useWeek();
  const king = useKing(me?.id);
  const name = me?.username ?? t('common.you');
  return (
    <>
      <section className="eh-box ew-banner" aria-label={t('ew.title')}>
        <img src="event/h/cups-three.webp" alt="" />
        <div>
          <span className="ew-live">{t('weekly.live')}</span>
          <h2 className="eh-gold">{t('ew.title')}</h2>
          <p>{t('ew.todayPts', { n: w.today })}</p>
          <WeekClock />
          <button type="button" className="ev-play eh-cta" onClick={onPlay}>
            {t('ew.getPts')} <LuChevronRight />
          </button>
        </div>
      </section>

      <section className="eh-box ew-table">
        <h2 className="eh-gold">{t('ew.top')}</h2>
        <div className="ew-row ew-row-h"><span /><span>{t('ew.player')}</span><span>{t('ew.winCol')}</span><span>{t('ew.ptsCol')}</span></div>
        <div className={`ew-row is-me ${king ? 'wk-gold' : ''}`}>
          <Avatar name={name} seed={me?.avatar} size={34} userId={me?.id} />
          <span className="ew-who"><b>{name}</b><WeekKing userId={me?.id} /></span>
          <b>{w.wins}</b>
          <b>{w.points}</b>
        </div>
        <p>{t('ew.onlyMe')}</p>
      </section>

      <div className="ew-beta">
        <small>{t('ew.beta')}</small>
        <button type="button" onClick={betaNextDay}>{t('ew.betaNext')}</button>
        <button type="button" onClick={betaRestart}>{t('ew.betaReset')}</button>
      </div>
    </>
  );
}

/** after a game: the points it gave */
export function WeekGain({ points, foe }: { points: number | null; foe?: string }) {
  const { t } = useI18n();
  const w = useWeek();
  if (points === null) return null;
  return <span className="ew-over">{points ? t('ew.gain', { n: points, all: w.points }) : foe !== undefined && friendOver(foe) ? t('ew.full', { n: FRIEND_GAMES }) : t('ew.noGain', { all: w.points })}</span>;
}

export function PrizeTab() {
  const { t } = useI18n();
  const { me } = useAuth();
  const name = me?.username ?? t('common.you');
  useWeekTitle(); // redraws the button
  const on = titleTry();
  return (
    <section className="eh-box eh-text">
      <img src="event/h/cups-three.webp" alt="" />
      <h2 className="eh-gold">{t('ew.prizeH')}</h2>
      <p>{t('ew.prize1')}</p>
      <div className="ew-prize">
        <LuGift aria-hidden="true" />
        <span><b>{t('ew.gift')}</b><small>{t('ew.giftSub')}</small></span>
      </div>
      <div className="ew-prize">
        <LuCrown aria-hidden="true" />
        <span><b>{t('ew.kingPrize')}</b><small>{t('ew.kingSub')}</small></span>
      </div>
      <div className="ew-look" aria-label={t('ew.look')}>
        <small>{t('ew.look')}</small>
        <div className="ev-bar wk-gold">
          <Avatar name={name} seed={me?.avatar} size={34} userId={me?.id} />
          <span className="ev-bar-name">
            <b className="ev-bar-who"><span>{name}</span><KingMark /></b>
            <small>{t('ev.pieces', { n: 12 })}</small>
          </span>
        </div>
      </div>
      <button type="button" className={on ? 'ew-off' : 'ev-play ew-try'} onClick={() => betaTryTitle(!on)}>
        {!on && <LuCrown aria-hidden="true" />} {t(on ? 'ew.tryOff' : 'ew.tryOn')}
      </button>
      {on && <p role="status">{t('ew.tryWhere')}</p>}
      <p className="ew-fine">{t('ew.prize2')}</p>
    </section>
  );
}

export function RulesTab({ tickets }: { tickets: number }) {
  const { t } = useI18n();
  return (
    <>
      <section className="eh-box eh-text">
        <h2 className="eh-gold">{t('ew.title')}</h2>
        <p>{t('ew.intro')}</p>
        <dl className="ew-pts">
          <div><dt>{t('ew.pBot', { l: t('ev.lvlEasy') })}</dt><dd>+{BOT_POINTS.easy}</dd></div>
          <div><dt>{t('ew.pBot', { l: t('ev.lvlMed') })}</dt><dd>+{BOT_POINTS.medium}</dd></div>
          <div><dt>{t('ew.pBot', { l: t('ev.lvlHard') })}</dt><dd>+{BOT_POINTS.hard}</dd></div>
          <div><dt>{t('ew.pFriend')}</dt><dd>+{FRIEND_POINTS}</dd></div>
          <div><dt>{t('ew.pDraw')}</dt><dd>+{DRAW_POINTS}</dd></div>
        </dl>
        <ul>
          <li>{t('ew.r1')}</li>
          <li>{t('ew.r2', { n: FRIEND_GAMES })}</li>
          <li>{t('ew.r3')}</li>
        </ul>
      </section>
      <section className="eh-box eh-text">
        <h2 className="eh-gold">{t('ew.tkH')}</h2>
        <p>{t('tk.rules', { n: tickets })}</p>
        <p>{t('tk.info')}</p>
      </section>
    </>
  );
}
