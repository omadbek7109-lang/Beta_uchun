import { useMemo } from 'react';
import { LuCrown, LuLock } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { Link } from '../router.tsx';
import { DEMO_PLAYERS } from '../services/demoData.ts';
import { closestToLegend, legendBoard, legendOf } from '../services/legends.ts';
import { LEGEND_RATING, legendClose, legendTag } from '../services/prestige.ts';
import { levelOf } from '../services/levels.ts';
import { Avatar } from './Avatar.tsx';
import { LegendAvatar, PrestigeProgress, PrestigeRules, PrestigeStars, prestigeTitleKey } from './Legend.tsx';
import { EmptyState } from './States.tsx';

/** Rating → "Afsonalar" tab: Level 100 players by Prestige, then the players closest to Level 100. */
export function LegendsBoard() {
  const { t, num } = useI18n();
  const { me, mode } = useAuth();
  const pool = useMemo(() => (me ? [...DEMO_PLAYERS.filter((p) => p.id !== me.id), me] : DEMO_PLAYERS), [me]);
  const legends = useMemo(() => legendBoard(pool), [pool]);
  const closest = useMemo(() => closestToLegend(pool, 5), [pool]);
  const meLegend = legendOf(me?.id);

  return (
    <div className="lgb">
      <section className="card lgb-hero">
        <LuCrown className="lgb-hero-ico" aria-hidden="true" />
        <div>
          <h2 className="lgb-title">{t('lg.title')}</h2>
          <p className="lgb-sub">{t('lg.sub')}</p>
        </div>
        {mode !== 'live' && <span className="badge badge-demo">{t('demo.badge')}</span>}
      </section>

      {me && !meLegend && (
        <p className="lgb-locked">
          <LuLock aria-hidden="true" /> {t('lg.locked', { n: num(Math.max(0, LEGEND_RATING - me.rating)) })}
        </p>
      )}

      {legends.length === 0 ? (
        <EmptyState title={t('lg.empty')} />
      ) : (
        <ol className="lgb-list">
          {legends.map(({ player, state }, i) => (
            <li key={player.id}>
              <Link to={`/profile/${player.id}`} className={`lgb-card ${player.id === me?.id ? 'is-me' : ''}`}>
                <span className="lgb-rank">{i + 1}</span>
                <LegendAvatar player={player} state={state} size={56} />
                <span className="lgb-main">
                  <span className="lgb-name">{player.username}</span>
                  <span className="lgb-title-line">
                    {t('lg.tag', { no: legendTag(state.legendNo) })} · <b>{t(prestigeTitleKey(state.level))}</b>
                  </span>
                  <PrestigeStars level={state.level} />
                  <PrestigeProgress state={state} />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}

      <section className="card lgb-closest" aria-label={t('lg.closest')}>
        <div className="lgb-closest-head">
          <h3>{t('lg.closest')}</h3>
          <span className="muted small">{t('lg.closestHint')}</span>
        </div>
        <ul>
          {closest.map((p) => {
            const pct = Math.round(legendClose(p.rating) * 100);
            return (
              <li key={p.id}>
                <Link to={`/profile/${p.id}`} className="lgb-near">
                  <Avatar name={p.username} seed={p.avatar} size={34} userId={p.id} />
                  <span className="lgb-near-main">
                    <span className="lgb-near-name">
                      {p.username} <span className="muted small">· {t('level.short', { n: levelOf(p.rating).level })}</span>
                    </span>
                    <span className="pr-bar pr-bar-thin" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                      <span style={{ width: `${pct}%` }} />
                    </span>
                  </span>
                  <span className="lgb-near-pct">
                    <b>{pct}%</b>
                    <span className="muted small">{num(p.rating)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card lgb-rules">
        <PrestigeRules />
      </section>
    </div>
  );
}
