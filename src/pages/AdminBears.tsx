import { useEffect, useMemo, useState } from 'react';
import { LuCheck, LuUndo2 } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { Modal } from '../components/Modal.tsx';
import { useToast } from '../components/Toast.tsx';
import { useI18n } from '../i18n/index.tsx';
import { DEMO_PLAYERS } from '../services/demoData.ts';
import { DAY_MS, dayStartUtc, tashkentDay } from '../services/pass/core.ts';
import { awardFor, BEAR_STARS, BEARS_EVENT, dailyBoard, giveBear, inviteBoard, listAwards, revokeBear, type BearKind, type BoardRow } from '../services/rankBoards.ts';

/** Admin → 🧸 Ayiqcha: the admin picks the day's winner by hand and marks the bear as given. */
export function BearsTab() {
  const { lang } = useI18n();
  const L = (uz: string, en: string) => (lang === 'uz' ? uz : en);
  const { me } = useAuth();
  const { toast } = useToast();
  const [kind, setKind] = useState<BearKind>('invite');
  const [which, setWhich] = useState<'yesterday' | 'today'>('yesterday');
  const [ask, setAsk] = useState<BoardRow | null>(null);
  const [awards, setAwards] = useState(listAwards);
  useEffect(() => {
    const on = () => setAwards(listAwards());
    window.addEventListener(BEARS_EVENT, on);
    return () => window.removeEventListener(BEARS_EVENT, on);
  }, []);

  const now = Date.now();
  const day = tashkentDay(which === 'today' ? now : now - DAY_MS);
  // a finished day is read at its last minute; today is read as of now
  const at = which === 'today' ? now : dayStartUtc(day) + DAY_MS - 60_000;
  const pool = useMemo(() => (me ? [...DEMO_PLAYERS.filter((p) => p.id !== me.id), me] : DEMO_PLAYERS), [me]);
  const rows = useMemo(() => (kind === 'invite' ? inviteBoard : dailyBoard)(pool, at, me?.id).filter((r) => r.points > 0).slice(0, 10), [kind, pool, at, me?.id]);
  const given = awardFor(kind, day, awards);
  const value = (r: BoardRow) => (kind === 'invite' ? L(`${r.points} do'st`, `${r.points} friends`) : `+${r.points}`);

  const confirm = () => {
    if (!ask) return;
    const ok = giveBear({ kind, day, userId: ask.player.id, username: ask.player.username, points: ask.points });
    toast(ok ? 'success' : 'error', ok ? L(`🧸 ${ask.player.username} ga berildi`, `🧸 given to ${ask.player.username}`) : L('Bu kun uchun ayiqcha allaqachon berilgan', 'This day already has a bear'));
    setAsk(null);
  };

  return (
    <div className="admin-section bears-admin">
      <p className="bears-intro small">
        {L(
          `G'olibni o'zingiz tanlaysiz va ayiqchani belgilaysiz. Har bir turnirda kuniga 1 ta 🧸 (${BEAR_STARS} Stars). Do'st faqat 2 ta haqiqiy o'yindan keyin hisoblanadi; teng bo'lsa — oldin yetgan birinchi turadi.`,
          `You pick the winner and mark the bear. One 🧸 per board per day (${BEAR_STARS} Stars). A friend counts only after 2 real games; on a tie, whoever got there first is first.`,
        )}
      </p>
      <div className="chip-tabs chip-tabs-sm">
        <button className={`chip-tab ${kind === 'invite' ? 'chip-tab-on' : ''}`} onClick={() => setKind('invite')}>
          {L('Taklif chempioni', 'Invite champion')}
        </button>
        <button className={`chip-tab ${kind === 'daily' ? 'chip-tab-on' : ''}`} onClick={() => setKind('daily')}>
          {L("Kunlik g'olib", 'Daily winner')}
        </button>
      </div>
      <div className="chip-tabs chip-tabs-sm">
        <button className={`chip-tab ${which === 'yesterday' ? 'chip-tab-on' : ''}`} onClick={() => setWhich('yesterday')}>
          {L('Kecha', 'Yesterday')} · {tashkentDay(now - DAY_MS).slice(5)}
        </button>
        <button className={`chip-tab ${which === 'today' ? 'chip-tab-on' : ''}`} onClick={() => setWhich('today')}>
          {L('Bugun (davom etmoqda)', 'Today (running)')}
        </button>
      </div>

      {which === 'today' && <p className="bears-warn">{L("Kun hali tugamagan — ayiqcha odatda 00:00 dan keyin, kechagi kun uchun beriladi.", 'The day is not over yet — the bear is usually given after 00:00, for yesterday.')}</p>}

      {given && (
        <div className="bears-given">
          <LuCheck aria-hidden="true" />
          <span>
            🧸 {L('Berilgan', 'Given')}: <b>{given.username}</b> · {new Date(given.at).toLocaleTimeString('uz-UZ', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit' })}
          </span>
          <button className="btn btn-ghost btn-sm" onClick={() => revokeBear(kind, day)}>
            <LuUndo2 /> {L('Bekor qilish', 'Undo')}
          </button>
        </div>
      )}

      <ol className="bears-list">
        {rows.map((r) => (
          <li key={r.player.id} className={`bears-row ${given?.userId === r.player.id ? 'is-given' : ''}`}>
            <span className="bears-n">{r.rank}</span>
            <Avatar userId={r.player.id} name={r.player.username} seed={r.player.avatar} size={32} />
            <span className="bears-name">
              {r.player.username}
              {kind === 'invite' && !!r.pending && <small className="muted">{L(`+${r.pending} kutilmoqda`, `+${r.pending} pending`)}</small>}
            </span>
            <span className="bears-val">{value(r)}</span>
            <button className="btn btn-primary btn-sm" disabled={!!given} onClick={() => setAsk(r)}>
              🧸 {L('Berish', 'Give')}
            </button>
          </li>
        ))}
      </ol>

      {awards.length > 0 && (
        <section className="bears-history">
          <h3>{L('Berilganlar tarixi', 'History')}</h3>
          <ul>
            {awards.slice(0, 14).map((a) => (
              <li key={`${a.kind}-${a.day}`}>
                <span>{a.day.slice(5)}</span>
                <span>{a.kind === 'invite' ? L('Taklif', 'Invite') : L('Kunlik', 'Daily')}</span>
                <b>{a.username}</b>
                <span className="muted">{a.kind === 'invite' ? L(`${a.points} do'st`, `${a.points} friends`) : `+${a.points}`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Modal open={!!ask} onClose={() => setAsk(null)} title={L('Ayiqcha berish', 'Give the bear')}>
        {ask && (
          <div className="bears-confirm">
            <p>
              <b>{ask.player.username}</b> — {value(ask)} ({day})
            </p>
            <p className="muted small">{L(`🧸 ${BEAR_STARS} Stars. Betada faqat belgilanadi — Telegram sovg'asi asosiy botdan yuboriladi.`, `🧸 ${BEAR_STARS} Stars. In the beta it is only marked — the Telegram gift is sent from the main bot.`)}</p>
            <div className="row-gap">
              <button className="btn btn-ghost" onClick={() => setAsk(null)}>
                {L('Bekor', 'Cancel')}
              </button>
              <button className="btn btn-primary" onClick={confirm}>
                🧸 {L('Berish', 'Give')}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
