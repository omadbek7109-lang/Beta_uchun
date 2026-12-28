import { useEffect, useState } from 'react';
import { LuCheck, LuChevronRight, LuClock, LuCrown, LuGift, LuX } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n, type TKey } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { canPlay, type TicketMode } from '../services/eventTickets.ts';
import { WEEK_PLAN, betaNextDay, betaRestart, betaTryTitle, titleTry, useWeek, useWeekTitle, weekGameUrl, weekNow, weekView } from '../services/eventWeek.ts';
import { Avatar } from './Avatar.tsx';
import { TicketIcon } from './EventTickets.tsx';
import { KingMark, WeekKing } from './WeekKing.tsx';

const TITLE: Record<TicketMode, TKey> = {
  seyf: 'sf.title', quiz: 'ev.quizTitle', kings: 'ev.kingsTitle', bomb: 'ev.bombTitle', reverse: 'ev.reverseTitle',
  fog: 'ev.fogTitle', wheel: 'wh.title', mine: 'mn.title', choice: 'ch.title', trivia: 'tv.title',
};

/** the weekly's next game; false → not enough tickets */
export function playWeek(): boolean {
  const v = weekView();
  if (v.cost && !canPlay(v.mode)) return false;
  navigate(weekGameUrl());
  return true;
}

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

/** main tab: the big card with the cup */
export function WeekBanner({ onOpen }: { onOpen: () => void }) {
  const { t } = useI18n();
  const w = useWeek();
  return (
    <section className="eh-box ew-banner" aria-label={t('ew.title')}>
      <img src="event/h/cups-three.webp" alt="" />
      <div>
        <span className="ew-live">{t('weekly.live')}</span>
        <h2 className="eh-gold">{t('ew.title')}</h2>
        <p>{w.days[w.day].won ? t('ew.todayDone', { n: w.done }) : t('ew.todayIs', { m: t(TITLE[w.mode]) })}</p>
        <WeekClock />
        <button type="button" className="ev-play eh-cta" onClick={onOpen}>
          {t('ew.see')} <LuChevronRight />
        </button>
      </div>
    </section>
  );
}

/** "Haftalik reyting" tab: seven days, today's game, my place */
export function WeekTab({ onOut }: { onOut: () => void }) {
  const { t } = useI18n();
  const { me } = useAuth();
  const w = useWeek();
  const today = w.days[w.day];
  const mins = Math.max(0, Math.floor((w.endsAt - weekNow()) / 60_000));
  const left = mins >= 60 ? t('ew.left', { h: Math.floor(mins / 60) }) : t('ew.leftM', { m: mins });
  const state = (i: number) => (w.days[i].won ? 'won' : i < w.day ? 'lost' : i === w.day ? 'today' : 'next');
  const dayName = (i: number) => t(`ew.d${i}` as TKey);

  return (
    <>
      <section className="eh-box ew-today">
        <div className="ew-top">
          <h2 className="eh-gold">{t('ew.days')}</h2>
          <WeekClock />
        </div>
        <ol className="ew-days">
          {WEEK_PLAN.map((m, i) => (
            <li key={m} className={`is-${state(i)}`} aria-label={`${dayName(i)}: ${t(TITLE[m])}, ${t(`ew.${state(i)}` as TKey)}`}>
              <span>
                <img src={`event/m-${m}.webp`} alt="" />
                {w.days[i].won ? <i><LuCheck /></i> : i < w.day ? <i><LuX /></i> : null}
              </span>
              <small>{dayName(i)}</small>
            </li>
          ))}
        </ol>
        {today.won ? (
          <p className="ew-done">
            <LuCheck /> {w.done === 7 ? t('ew.all', { n: w.tries }) : w.day < 6 ? t('ew.tomorrow', { m: t(TITLE[WEEK_PLAN[w.day + 1]]) }) : t('ew.weekEnd', { n: w.done })}
          </p>
        ) : (
          <button type="button" className="ev-play ew-play" onClick={() => !playWeek() && onOut()}>
            <span>
              <b>{t(TITLE[w.mode])}</b>
              <small>{today.tries ? t('ew.tries', { n: today.tries }) : t('ew.winOnce')} · {left}</small>
            </span>
            {w.cost ? <em><TicketIcon size={24} /> {w.cost}</em> : <em>{t('ew.free')}</em>}
            <LuChevronRight />
          </button>
        )}
      </section>

      <section className="eh-box ew-table">
        <h2 className="eh-gold">{t('ew.top')}</h2>
        <div className="ew-row ew-row-h"><span /><span>{t('ew.player')}</span><span>{t('ew.dayCol')}</span><span>{t('ew.tryCol')}</span></div>
        <div className="ew-row is-me">
          <Avatar name={me?.username ?? t('common.you')} seed={me?.avatar} size={34} userId={me?.id} />
          <span className="ew-who"><b>{me?.username ?? t('common.you')}</b><WeekKing userId={me?.id} /></span>
          <b>{w.done}/7</b>
          <b>{w.allTries}</b>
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
        <Avatar name={name} seed={me?.avatar} size={34} userId={me?.id} />
        <b>{name}</b>
        <KingMark />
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
        <ul>
          {([1, 2, 3, 4] as const).map((n) => (
            <li key={n}>{t(`ew.r${n}` as TKey)}</li>
          ))}
        </ul>
        <ul className="ew-list">
          {WEEK_PLAN.map((m, i) => (
            <li key={m}>
              <img src={`event/m-${m}.webp`} alt="" />
              <b>{t(`ew.d${i}` as TKey)}</b>
              <span>{t(TITLE[m])}</span>
            </li>
          ))}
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
