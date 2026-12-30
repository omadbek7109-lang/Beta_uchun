import { useEffect, useMemo, useState } from 'react';
import { LuChevronRight, LuClock, LuCrown, LuInfo, LuTrophy, LuUserPlus, LuZap } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { Link, navigate } from '../router.tsx';
import { DEMO_PLAYERS } from '../services/demoData.ts';
import { DAY_MS, tashkentDay } from '../services/pass/core.ts';
import { awardFor, BEARS_EVENT, currentSeason, dailyBoard, inviteBoard, listAwards, msToMidnight, seasonBoard, type BearKind, type BoardRow } from '../services/rankBoards.ts';
import { everyActive } from '../services/telegram.ts';
import { splitDuration } from '../services/weekly.ts';
import type { Player } from '../types/models.ts';
import { isIceFire } from '../services/season.ts';
import { Avatar } from './Avatar.tsx';
import { NameMark } from './PrestigeBadge.tsx';

const pad = (n: number) => String(n).padStart(2, '0');

function usePool(): Player[] {
  const { me } = useAuth();
  return useMemo(() => (me ? [...DEMO_PLAYERS.filter((p) => p.id !== me.id), me] : DEMO_PLAYERS), [me]);
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => everyActive(() => setNow(Date.now()), ms), [ms]);
  return now;
}

/* ------------------------------------------------------------ podium on snow */
export interface PodiumEntry {
  id: string;
  username: string;
  avatar: string;
  value: string;
}

export function WinterPodium({ top }: { top: PodiumEntry[] }) {
  if (top.length < 3) return null;
  const slots = [
    { p: top[1], n: 2, cls: 'wlb-pod-2' },
    { p: top[0], n: 1, cls: 'wlb-pod-1' },
    { p: top[2], n: 3, cls: 'wlb-pod-3' },
  ];
  return (
    <section className={`wlb-podium ${isIceFire() ? 's3-podium' : ''}`}>
      <img className="wlb-podium-img" src={isIceFire() ? 's3/podium.webp' : 'winter/podium.webp'} alt="" aria-hidden="true" />
      {slots.map(({ p, n, cls }) => (
        <Link key={p.id} to={`/profile/${p.id}`} className={`wlb-pod ${cls}`}>
          <Avatar userId={p.id} name={p.username} seed={p.avatar} size={n === 1 ? 62 : 50} ring={n === 1 ? 'gold' : n === 2 ? 'silver' : 'bronze'} />
          <span className="wlb-pod-name">
            {p.username} <NameMark userId={p.id} size={16} />
          </span>
          <span className="wlb-pod-val">{p.value}</span>
        </Link>
      ))}
    </section>
  );
}

/* ------------------------------------------------------------ season banner */
export function SeasonBanner({ compact = false }: { compact?: boolean }) {
  const { t, num } = useI18n();
  const pool = usePool();
  const now = useNow(60_000);
  const s = currentSeason(now);
  const leader = useMemo(() => seasonBoard(pool, now)[0], [pool, Math.floor(now / 3_600_000)]);
  const days = Math.ceil(s.left / DAY_MS);
  const body = (
    <>
      <span className="wlb-banner-kicker">Winter Season {pad(s.n)}</span>
      <strong className="wlb-banner-title">{t(compact ? 'wlb.seasonLeader' : 'wlb.seasonWinner')}</strong>
      {compact && leader ? (
        <span className="wlb-banner-who">
          <Avatar userId={leader.player.id} name={leader.player.username} seed={leader.player.avatar} size={26} />
          <b>{leader.player.username}</b>
          <span>· {num(leader.points)} {t('wlb.pts')}</span>
        </span>
      ) : (
        <span className="wlb-banner-prize">{t('wlb.seasonPrize')}</span>
      )}
      <span className="wlb-banner-time">
        <LuClock aria-hidden="true" /> {t('wlb.daysLeft', { n: days })} · {t('wlb.dayOf', { d: s.dayN, n: s.days })}
      </span>
      {compact && (
        <span className="wlb-banner-more">
          {t('wlb.toSeason')} <LuChevronRight aria-hidden="true" />
        </span>
      )}
    </>
  );
  return compact ? (
    <button type="button" className="wlb-banner wlb-banner-compact" onClick={() => navigate('/leaderboard?tab=season')}>
      {body}
      <img className="wlb-banner-cup" src="winter/cup.webp" alt="" aria-hidden="true" />
    </button>
  ) : (
    <section className="wlb-banner">
      {body}
      <img className="wlb-banner-cup" src="winter/cup.webp" alt="" aria-hidden="true" />
    </section>
  );
}

/* ------------------------------------------------------------ simple row list */
function Rows({ rows, meId, value }: { rows: BoardRow[]; meId?: string; value: (r: BoardRow) => string }) {
  const { t } = useI18n();
  return (
    <ol className="wlb-rows">
      {rows.map((r) => (
        <li key={r.player.id}>
          <Link to={`/profile/${r.player.id}`} className={`wlb-row ${r.player.id === meId ? 'is-me' : ''}`}>
            <span className={`wlb-row-n ${r.rank <= 3 ? `wlb-row-n-${r.rank}` : ''}`}>{r.rank}</span>
            <Avatar userId={r.player.id} name={r.player.username} seed={r.player.avatar} size={34} />
            <span className="wlb-row-name">
              {r.player.username}
              {r.player.id === meId && <span className="badge badge-you">{t('common.you')}</span>}
            </span>
            <span className="wlb-row-val">{value(r)}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------ Mavsum tab */
export function SeasonTab() {
  const { t, num } = useI18n();
  const { me } = useAuth();
  const pool = usePool();
  const now = useNow(60_000);
  const rows = useMemo(() => seasonBoard(pool, now, me?.id), [pool, me?.id, Math.floor(now / 3_600_000)]);
  const mine = rows.find((r) => r.player.id === me?.id);
  const val = (r: BoardRow) => num(r.points);
  return (
    <div className="wlb-season">
      <SeasonBanner />
      <WinterPodium top={rows.slice(0, 3).map((r) => ({ ...r.player, value: `${num(r.points)} ${t('wlb.pts')}` }))} />
      {mine && (
        <div className="wlb-mine">
          <span className="wlb-mine-n">#{num(mine.rank)}</span>
          <span className="wlb-mine-label">{t('wlb.you')}</span>
          <b>
            {num(mine.points)} {t('wlb.seasonPts')}
          </b>
        </div>
      )}
      <Rows rows={rows.slice(3, 30)} meId={me?.id} value={val} />
    </div>
  );
}

/* ------------------------------------------------------------ Turnirlar: daily boards with a 🧸 */
function useAwards() {
  const [list, setList] = useState(listAwards);
  useEffect(() => {
    const on = () => setList(listAwards());
    window.addEventListener(BEARS_EVENT, on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener(BEARS_EVENT, on);
      window.removeEventListener('storage', on);
    };
  }, []);
  return list;
}

function DayBoard({ kind }: { kind: BearKind }) {
  const { t, num } = useI18n();
  const { me } = useAuth();
  const pool = usePool();
  const now = useNow(1000);
  const awards = useAwards();
  const [open, setOpen] = useState(false);
  const minute = Math.floor(now / 60_000);
  const rows = useMemo(() => (kind === 'invite' ? inviteBoard : dailyBoard)(pool, now, me?.id), [kind, pool, me?.id, minute]);
  const top = rows.filter((r) => r.points > 0);
  const mine = rows.find((r) => r.player.id === me?.id);
  const left = splitDuration(msToMidnight(now));
  const yesterday = awardFor(kind, tashkentDay(now - DAY_MS), awards);
  const invite = kind === 'invite';
  const value = (r: BoardRow) => (invite ? t('wlb.friendsN', { n: num(r.points) }) : t('wlb.ratingN', { n: num(r.points) }));
  const shown = top.slice(0, open ? 10 : 5);

  return (
    <section className={`wlb-day wlb-day-${kind}`}>
      <header className="wlb-day-head">
        <span className="wlb-day-ico" aria-hidden="true">
          {invite ? <LuUserPlus /> : <LuZap />}
        </span>
        <span className="wlb-day-titles">
          <strong>{t(invite ? 'wlb.inviteTitle' : 'wlb.dailyTitle')}</strong>
          <span>{t(invite ? 'wlb.inviteSub' : 'wlb.dailySub')}</span>
        </span>
        <img className="wlb-day-cup" src="winter/cup.webp" alt="" aria-hidden="true" />
      </header>

      <div className="wlb-day-meta">
        <span className="wlb-day-prize">
          {t('wlb.prize')}: <b>{t('wlb.bear')}</b>
        </span>
        <i className="wlb-day-sep" aria-hidden="true" />
        <span className="wlb-day-time">
          <LuClock aria-hidden="true" /> {t('wlb.left', { t: `${pad(left.h)}:${pad(left.m)}:${pad(left.s)}` })}
        </span>
      </div>

      {shown.length === 0 ? (
        <p className="wlb-day-empty">{t('wlb.empty')}</p>
      ) : (
        <ol className="wlb-rows wlb-rows-tight">
          {shown.map((r) => (
            <li key={r.player.id}>
              <Link to={`/profile/${r.player.id}`} className={`wlb-row ${r.rank === 1 ? 'is-lead' : ''}`}>
                <RankMark n={r.rank} />
                <Avatar userId={r.player.id} name={r.player.username} seed={r.player.avatar} size={32} />
                <span className="wlb-row-name">{r.player.username}</span>
                <span className="wlb-row-val">
                  {value(r)}
                  {invite && !!r.pending && <small>{t('wlb.pendingN', { n: r.pending })}</small>}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      {top.length > 5 && (
        <button type="button" className="wlb-day-more" onClick={() => setOpen((v) => !v)}>
          {t(open ? 'wlb.showLess' : 'wlb.showAll')} <LuChevronRight className={open ? 'is-up' : ''} aria-hidden="true" />
        </button>
      )}

      <div className="wlb-day-me">
        <span>
          {t('wlb.you')}: <b>{mine && mine.points > 0 ? `#${num(mine.rank)} · ${value(mine)}` : invite ? t('wlb.friendsN', { n: 0 }) : t('wlb.ratingN', { n: 0 })}</b>
        </span>
        <button type="button" className="wlb-day-cta" onClick={() => navigate(invite ? '/referral' : '/play')}>
          {t(invite ? 'wlb.invite' : 'wlb.play')}
        </button>
      </div>

      {yesterday && (
        <p className="wlb-day-yday">
          🧸 {t('wlb.yesterday')}: <b>{yesterday.username}</b>
        </p>
      )}
      <p className="wlb-day-rule">
        <LuInfo aria-hidden="true" /> {invite ? `${t('wlb.inviteRule')} ${t('wlb.bearBy')}` : t('wlb.bearBy')}
      </p>
    </section>
  );
}

/** 1–3 sit inside a laurel wreath (gold / silver / bronze), the rest in a plain ring */
function RankMark({ n }: { n: number }) {
  return n <= 3 ? (
    <span className={`wlb-wreath wlb-wreath-${n}`}>
      <img src="winter/wreath.webp" alt="" aria-hidden="true" />
      <b>{n}</b>
    </span>
  ) : (
    <span className="wlb-ring">{n}</span>
  );
}

/** past days: the bear given by the admin; yesterday without one → "admin is choosing"; older demo days → that day's leader */
function Winners() {
  const { t, num } = useI18n();
  const { me, mode } = useAuth();
  const pool = usePool();
  const awards = useAwards();
  const now = useNow(60_000);
  const days = useMemo(() => {
    const out: Array<{ day: string; cells: Array<{ kind: BearKind; name: string | null; id?: string; avatar?: string; pts: number; pending: boolean }> }> = [];
    for (let k = 1; k <= 7; k++) {
      const at = now - k * DAY_MS;
      const day = tashkentDay(at);
      const end = Date.parse(`${day}T18:59:00Z`); // 23:59 Tashkent
      const cells = (['invite', 'daily'] as BearKind[]).map((kind) => {
        const a = awardFor(kind, day, awards);
        if (a) {
          const p = pool.find((x) => x.id === a.userId);
          return { kind, name: a.username, id: a.userId, avatar: p?.avatar, pts: a.points, pending: false };
        }
        if (k === 1 || mode === 'live') return { kind, name: null, pts: 0, pending: k === 1 };
        const top = (kind === 'invite' ? inviteBoard : dailyBoard)(pool, end, me?.id)[0];
        return top ? { kind, name: top.player.username, id: top.player.id, avatar: top.player.avatar, pts: top.points, pending: false } : { kind, name: null, pts: 0, pending: false };
      });
      out.push({ day, cells });
    }
    return out;
  }, [awards, pool, me?.id, mode, Math.floor(now / 3_600_000)]);

  return (
    <section className="wlb-day wlb-winners">
      <header className="wlb-day-head">
        <span className="wlb-day-ico" aria-hidden="true">
          <LuTrophy />
        </span>
        <span className="wlb-day-titles">
          <strong>{t('wlb.winnersTitle')}</strong>
          <span>{t('wlb.winnersSub')}</span>
        </span>
        <img className="wlb-day-cup" src="winter/cup.webp" alt="" aria-hidden="true" />
      </header>
      <ol className="wlb-win-days">
        {days.map(({ day, cells }) => (
          <li key={day} className="wlb-win-day">
            <span className="wlb-win-date">{day.slice(8)}.{day.slice(5, 7)}</span>
            {cells.map((c) => (
              <span key={c.kind} className={`wlb-win-cell ${c.name ? '' : 'is-empty'}`}>
                <span className="wlb-win-kind">{c.kind === 'invite' ? <LuUserPlus aria-hidden="true" /> : <LuZap aria-hidden="true" />}</span>
                {c.name ? (
                  <Link to={`/profile/${c.id}`} className="wlb-win-who">
                    <Avatar userId={c.id} name={c.name} seed={c.avatar ?? c.name} size={22} />
                    <span className="wlb-win-name">{c.name}</span>
                    <small>{c.kind === 'invite' ? t('wlb.friendsN', { n: num(c.pts) }) : t('wlb.ratingN', { n: num(c.pts) })}</small>
                  </Link>
                ) : (
                  <span className="wlb-win-who muted">{c.pending ? t('wlb.choosing') : '—'}</span>
                )}
                {c.name && <span className="wlb-win-bear">🧸</span>}
              </span>
            ))}
          </li>
        ))}
      </ol>
    </section>
  );
}

type Sub = 'invite' | 'daily' | 'winners';

export function WinterTourneys() {
  const { t } = useI18n();
  const [sub, setSub] = useState<Sub>(() => {
    const q = new URLSearchParams(location.hash.split('?')[1] ?? '').get('sub');
    return q === 'daily' || q === 'winners' ? q : 'invite';
  });
  const subs: Array<{ id: Sub; label: string; Icon: typeof LuTrophy }> = [
    { id: 'invite', label: t('wlb.subInvite'), Icon: LuTrophy },
    { id: 'daily', label: t('wlb.subDaily'), Icon: LuZap },
    { id: 'winners', label: t('wlb.subWinners'), Icon: LuCrown },
  ];
  return (
    <div className="wlb-tours">
      <div className="wlb-subs" role="tablist">
        {subs.map(({ id, label, Icon }) => (
          <button key={id} type="button" role="tab" aria-selected={sub === id} className={`wlb-sub ${sub === id ? 'is-on' : ''}`} onClick={() => setSub(id)}>
            <Icon aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      {sub === 'winners' ? <Winners /> : <DayBoard key={sub} kind={sub} />}
    </div>
  );
}
