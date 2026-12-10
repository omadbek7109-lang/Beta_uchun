import { useState } from 'react';
import { LuCrown, LuLock, LuPuzzle, LuZap } from 'react-icons/lu';
import type { Difficulty } from '../bot/ai.ts';
import { useI18n, type TKey } from '../i18n/index.tsx';
import { navigate, useRoute } from '../router.tsx';
import { EventGame } from './EventGame.tsx';
import { TriviaGame } from './TriviaGame.tsx';

const LEVELS: Array<{ id: Difficulty; key: TKey }> = [
  { id: 'easy', key: 'ev.lvlEasy' },
  { id: 'medium', key: 'ev.lvlMed' },
  { id: 'hard', key: 'ev.lvlHard' },
];

/** /event — the Event hub; /event/quiz and /event/kings — the games */
export function Events() {
  const route = useRoute();
  const sub = route.segments[1];
  if (sub === 'quiz') return <EventGame mode="quiz" />;
  if (sub === 'trivia') return <TriviaGame />;
  if (sub === 'kings' || sub === 'bomb' || sub === 'fog' || sub === 'reverse') return <EventGame mode={sub} />;
  return <EventHub />;
}

function EventHub() {
  const { t } = useI18n();
  const [lvl, setLvl] = useState<Difficulty>('medium');
  const soon: Array<{ ico: JSX.Element; title: TKey; desc: TKey }> = [
    { ico: <LuZap />, title: 'ev.blitzTitle', desc: 'ev.blitzDesc' },
    { ico: <LuPuzzle />, title: 'ev.puzzleTitle', desc: 'ev.puzzleDesc' },
  ];

  return (
    <div className="page ev-hub">
      <section className="ev-hero">
        <span className="ev-kicker">🎉 {t('ev.kicker')}</span>
        <h1 className="ev-hero-title">{t('ev.heroTitle')}</h1>
        <p className="ev-hero-sub">{t('ev.heroSub')}</p>
      </section>

      <div className="ev-lvl" role="radiogroup" aria-label={t('ev.lvl')}>
        <span>{t('ev.lvl')}:</span>
        {LEVELS.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={lvl === l.id} className={lvl === l.id ? 'is-on' : ''} onClick={() => setLvl(l.id)}>
            {t(l.key)}
          </button>
        ))}
      </div>

      <article className="ev-card ev-card-quiz">
        <span className="ev-card-new">{t('ev.new')}</span>
        <div className="ev-card-head">
          <span className="ev-card-ico" aria-hidden="true">
            ❓
          </span>
          <h2>{t('ev.quizTitle')}</h2>
        </div>
        <p>{t('ev.quizDesc')}</p>
        <ul className="ev-rules">
          <li>⏱ {t('ev.quizR1')}</li>
          <li>❌ {t('ev.quizR2')}</li>
          <li>🤝 {t('ev.quizR3')}</li>
        </ul>
        <button type="button" className="ev-play" onClick={() => navigate(`/event/quiz?lvl=${lvl}`)}>
          {t('ev.play')}
        </button>
      </article>

      <article className="ev-card ev-card-kings">
        <div className="ev-card-head">
          <span className="ev-card-ico" aria-hidden="true">
            <LuCrown />
          </span>
          <h2>{t('ev.kingsTitle')}</h2>
        </div>
        <p>{t('ev.kingsDesc')}</p>
        <button type="button" className="ev-play" onClick={() => navigate(`/event/kings?lvl=${lvl}`)}>
          {t('ev.play')}
        </button>
      </article>

      <article className="ev-card ev-card-trivia">
        <span className="ev-card-new">{t('ev.new')}</span>
        <div className="ev-card-head">
          <span className="ev-card-ico" aria-hidden="true">
            💞
          </span>
          <h2>{t('tv.title')}</h2>
        </div>
        <p>{t('tv.desc')}</p>
        <span className="ev-soon-tag">🌐 {t('tv.online')}</span>
        <button type="button" className="ev-play" onClick={() => navigate('/event/trivia')}>
          {t('ev.play')}
        </button>
      </article>

      {(
        [
          { id: 'bomb', ico: '💣', title: 'ev.bombTitle', desc: 'ev.bombDesc' },
          { id: 'fog', ico: '🌫️', title: 'ev.fogTitle', desc: 'ev.fogDesc' },
          { id: 'reverse', ico: '🔄', title: 'ev.reverseTitle', desc: 'ev.reverseDesc' },
        ] as Array<{ id: string; ico: string; title: TKey; desc: TKey }>
      ).map((m) => (
        <article key={m.id} className={`ev-card ev-card-${m.id}`}>
          <span className="ev-card-new">{t('ev.new')}</span>
          <div className="ev-card-head">
            <span className="ev-card-ico" aria-hidden="true">
              {m.ico}
            </span>
            <h2>{t(m.title)}</h2>
          </div>
          <p>{t(m.desc)}</p>
          <button type="button" className="ev-play" onClick={() => navigate(`/event/${m.id}?lvl=${lvl}`)}>
            {t('ev.play')}
          </button>
        </article>
      ))}

      <h3 className="ev-soon-h">{t('ev.soon')}</h3>
      <div className="ev-soon">
        {soon.map((s) => (
          <article key={s.title} className="ev-soon-card">
            <span className="ev-soon-ico" aria-hidden="true">
              {s.ico}
            </span>
            <span className="ev-soon-text">
              <b>{t(s.title)}</b>
              <small>{t(s.desc)}</small>
            </span>
            <LuLock className="ev-soon-lock" aria-hidden="true" />
          </article>
        ))}
      </div>

      <p className="ev-note">{t('ev.betaNote')}</p>
    </div>
  );
}
