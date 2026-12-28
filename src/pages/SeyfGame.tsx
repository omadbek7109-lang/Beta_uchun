import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LuArrowLeft, LuDelete, LuMusic, LuMusic2, LuRotateCcw } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { OutOfTickets, TicketIcon, TicketShop } from '../components/EventTickets.tsx';
import { useI18n, type TKey } from '../i18n/index.tsx';
import { navigate, useRoute } from '../router.tsx';
import { DEMO_WALLET_EVENT, demoBalance, demoWalletApply } from '../services/demoWallet.ts';
import type { OnlineCtx } from '../services/eventRoom.ts';
import { playWeek } from '../components/EventWeek.tsx';
import { TICKET_COST, canPlay, newPass, useTickets } from '../services/eventTickets.ts';
import { enterEvent, isWeekPass, useWeek, weekWon } from '../services/eventWeek.ts';
import { readJSON, readString, writeJSON, writeString } from '../services/localStore.ts';
import { LUPA_PRICE, SeyfMatch, type Guess, type SeyfLevel, type SeyfSound } from '../services/seyf.ts';
import { playSound, quizSound, startEventMusic, stopEventMusic } from '../services/sound.ts';
import { haptic } from '../services/telegram.ts';

/** on this phone: games finished against the bot, the free Lupa, "2x yurish" explained once */
const KEY = 'dameobeta.seyf.v1';
interface Mem {
  games: number;
  lupaUsed: boolean;
  x2Seen: boolean;
}
const mem = () => readJSON<Mem>(KEY, { games: 0, lupaUsed: false, x2Seen: false });
const remember = (m: Partial<Mem>) => writeJSON(KEY, { ...mem(), ...m });
const MUSIC_KEY = 'dameo.event.music';

const sound = (s: SeyfSound) => {
  if (s === 'key') quizSound('tick');
  else if (s === 'turn') quizSound('go');
  else if (s === 'hit') playSound('move');
  else if (s === 'miss') quizSound('wrong');
  else if (s === 'open') quizSound('right');
  else if (s === 'power') quizSound('question');
  else {
    playSound(s);
    haptic(s === 'win' ? 'win' : 'move');
  }
};

/** /event/seyf — "Seyf" against the bot; with `online` against a friend in the same room */
export function SeyfGame({ online }: { online?: OnlineCtx }) {
  const { t } = useI18n();
  const { me } = useAuth();
  const route = useRoute();
  const lvlQ = route.query.get('lvl') ?? '';
  const level = (['easy', 'medium', 'hard'].includes(lvlQ) ? lvlQ : 'medium') as SeyfLevel;
  const pass = online ? `room:${online.code}:${online.me}` : route.query.get('t');
  /** opened from "Event haftaligi": no Lupa and 2x yurish, so nobody buys help for the prize */
  const isWeek = !online && isWeekPass(pass);
  const week = useWeek();
  const [round, setRound] = useState<{ pass: string | null }>({ pass });
  const [, setTick] = useState(0);
  const redraw = useCallback(() => setTick((x) => x + 1), []);
  const [ask, setAsk] = useState<'lupa' | 'x2' | null>(null);
  const [shop, setShop] = useState(false);
  const [noTickets, setNoTickets] = useState(false);
  const [music, setMusic] = useState(() => readString(MUSIC_KEY) !== 'off');
  const tickets = useTickets();
  const [m, setM] = useState<SeyfMatch | null>(null);
  const oppName = online?.oppName ?? t('ev.bot');
  const myName = me?.username ?? t('common.you');

  useEffect(() => {
    if (!round.pass) {
      navigate('/event'); // games start only from the Event hub (that is where the ticket is shown)
      return;
    }
    const start = Math.random() < 0.5 ? 'me' : 'op';
    const match = new SeyfMatch({
      room: online?.room,
      // both phones know the seed: the same player starts on both
      first: online ? (((Number(online.seed) || 0) % 2 === 0) === (online.me === 'w') ? 'me' : 'op') : start,
      level,
      // the first game against the bot is without Lupa and 2x yurish: fewer things to learn at once
      powers: !!online || (mem().games > 0 && !isWeekPass(round.pass)),
      pay: () => enterEvent('seyf', round.pass!),
      payLupa: () => {
        if (!mem().lupaUsed) remember({ lupaUsed: true });
        else
          try {
            demoWalletApply(-LUPA_PRICE, 'purchase', 'event', 'seyf', 'lupa', `seyf:${round.pass}`);
          } catch {
            /* the balance was checked before asking */
          }
      },
      change: redraw,
      sound,
    });
    setM(match);
    return () => match.destroy();
  }, [round, online, level]);

  // the opponent left, or no signal for 25 s
  useEffect(() => {
    if (!online || !m) return;
    let seen = Date.now();
    const off = online.room.on((ev) => {
      seen = Date.now();
      if (ev === 'bye') m.left();
    });
    const id = window.setInterval(() => Date.now() - seen > 25_000 && m.left(), 2000);
    return () => {
      off();
      window.clearInterval(id);
    };
  }, [online, m]);

  useEffect(() => {
    const id = window.setInterval(redraw, 250);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    const on = () => redraw();
    window.addEventListener(DEMO_WALLET_EVENT, on);
    return () => window.removeEventListener(DEMO_WALLET_EVENT, on);
  }, []);
  useEffect(() => {
    if (music) startEventMusic();
    else stopEventMusic();
    writeString(MUSIC_KEY, music ? 'on' : 'off');
  }, [music]);
  useEffect(() => () => stopEventMusic(), []);

  const phase = m?.phase ?? 'set';
  const over = phase === 'over';
  const counted = useRef<SeyfMatch | null>(null);
  useEffect(() => {
    if (over && m && !online && counted.current !== m) {
      counted.current = m;
      remember({ games: mem().games + 1 });
      if (m.s.result === 'me') weekWon(round.pass);
    }
  }, [over, m, online, round]);
  const myTurn = !!m?.myTurn;
  useEffect(() => {
    if (!myTurn) setAsk(null); // the time ran out while the question was open
  }, [myTurn]);

  // keyboard (desktop)
  useEffect(() => {
    if (!m) return;
    const k = (e: KeyboardEvent) => {
      if (ask || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) m.type(e.key);
      else if (e.key === 'Backspace') m.erase();
      else if (e.key === 'Enter' && !(e.target as HTMLElement).closest?.('button')) m.ok();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [m, ask]);

  const leave = () => {
    online?.room.send('bye');
    navigate('/event');
  };
  const again = () => {
    if (isWeek) {
      if (m?.s.result === 'me') navigate('/event?tab=week');
      else if (!playWeek()) setNoTickets(true);
      return;
    }
    if (!canPlay('seyf')) setNoTickets(true);
    else setRound({ pass: newPass() });
  };

  const best = useMemo(() => (m?.s.log.me ?? []).length, [m, m?.s.log.me.length]);
  if (!m) return null;
  const { s } = m;
  const canType = (phase === 'set' || myTurn) && !m.unpaid;
  const free = !mem().lupaUsed;
  const coins = demoBalance();
  const poor = !free && coins < LUPA_PRICE;
  const secs = m.deadline ? Math.max(0, Math.ceil((m.deadline - Date.now()) / 1000)) : null;
  const hint = myTurn ? s.lupa.me : null;
  const lost = m.unpaid || noTickets;

  const onLupa = () => (m.lupaUseful() ? setAsk('lupa') : m.sayLupaUseless());
  const onX2 = () => (mem().x2Seen ? m.useX2() : setAsk('x2'));
  const yes = () => {
    if (ask === 'lupa') m.useLupa();
    else {
      remember({ x2Seen: true });
      m.useX2();
    }
    setAsk(null);
  };
  const line = m.msg.p ? t(m.msg.k as TKey, { ...m.msg.p }) : t(m.msg.k as TKey, { a: oppName });

  const list = (rows: Guess[]) => (
    <ol ref={(el: HTMLOListElement | null) => void (el && (el.scrollTop = el.scrollHeight))}>
      {rows.map((g, i) => (
        <li key={i}>
          <b>{g.c}</b>
          <span>
            <i className="sf-a" aria-label={t('sf.inPlace')}>{g.a}</i>
            <i className="sf-b" aria-label={t('sf.elsewhere')}>{g.b}</i>
          </span>
        </li>
      ))}
    </ol>
  );
  const player = (isMe: boolean) => (
    <div className={`sf-pl ${!over && phase !== 'wait' && (phase === 'set' ? isMe : (s.turn === 'me') === isMe) ? 'is-on' : ''}`}>
      {isMe ? <Avatar name={myName} seed={me?.avatar} size={28} userId={me?.id} /> : online ? <Avatar name={oppName} size={28} /> : <span aria-hidden="true">🤖</span>}
      <b>{isMe ? myName : oppName}</b>
    </div>
  );
  const why = m.cheat ? t('sf.cheat') : m.gone ? t('ev.oppGone') : s.result === 'me' ? t('sf.wonIn', { n: best }) : s.result === 'draw' ? t('sf.drawBoth') : t('sf.lostIn', { a: oppName, n: s.log.op.length });

  return createPortal(
    <div className={`sf ${over ? 'is-over' : ''}`} role="dialog" aria-label={t('sf.title')}>
      <div className="sf-in">
        <header className="sf-head">
          <button type="button" className="sf-key" onClick={leave} aria-label={t('ev.back')}>
            <LuArrowLeft />
          </button>
          {player(true)}
          <strong className={`sf-time ${secs !== null && secs <= 7 && myTurn ? 'is-low' : ''}`}>{secs ?? ''}</strong>
          {player(false)}
          <button type="button" className="sf-key" onClick={() => setMusic((v) => !v)} aria-label={t('ev.music')} aria-pressed={music}>
            {music ? <LuMusic /> : <LuMusic2 />}
          </button>
        </header>

        <div className={`sf-safe ${over ? 'is-open' : ''}`}>
          <img src="event/seyf/closed.webp" alt="" />
          <span className="sf-wheel" style={{ transform: `rotate(${m.input.length * 60}deg)` }} />
          <img className="sf-opened" src="event/seyf/open.webp" alt="" />
          <div className="sf-disp" aria-label={m.input}>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={m.input[i] ? '' : hint?.i === i ? 'is-hint' : 'is-empty'}>
                {m.input[i] ?? (hint?.i === i ? hint.d : '•')}
              </span>
            ))}
          </div>
        </div>

        <p className="sf-msg" role="status">
          {over ? t(s.result === 'draw' ? 'sf.bothOpen' : s.result === 'me' ? 'sf.opened' : 'sf.yoursOpen') : line}
        </p>

        {over ? (
          <div className="sf-end">
            <h2>{t(s.result === 'draw' ? 'ev.draw' : s.result === 'me' ? 'ev.win' : online ? 'ev.lossOpp' : 'ev.loss')}</h2>
            <p>{why}</p>
            {m.opCode && <p>{t('sf.codeWas', { a: oppName })} <b>{m.opCode}</b></p>}
            {isWeek && <p className="ew-over">{t(s.result === 'me' ? 'ew.overWon' : 'ew.overLost', { n: week.done })}</p>}
            <button type="button" className="sf-key sf-go" onClick={online ? () => navigate(`/event/room?mode=seyf&r=${newPass()}`) : again}>
              {isWeek && s.result === 'me' ? t('ew.toWeek') : <><LuRotateCcw /> {t(online ? 'rm.newRoom' : 'ev.again')} · <TicketIcon size={22} /> {TICKET_COST.seyf}</>}
            </button>
            <button type="button" className="sf-key" onClick={() => navigate('/event')}>
              {t('ev.toEvents')}
            </button>
            <small>{t('tk.have', { n: tickets })}</small>
          </div>
        ) : (
          <>
            {phase === 'play' ? (
              <div className="sf-logs">
                <section>
                  <h3>{t('sf.youGuess')} {s.lupa.me && <b>{[0, 1, 2, 3].map((i) => (i === s.lupa.me!.i ? s.lupa.me!.d : '•'))}</b>}</h3>
                  {list(s.log.me)}
                </section>
                <section>
                  <h3>{t('sf.yourCode')} <b>{m.myCode}</b></h3>
                  {list(s.log.op)}
                </section>
                <p>
                  <i className="sf-a" /> {t('sf.inPlace')} <i className="sf-b" /> {t('sf.elsewhere')}
                </p>
              </div>
            ) : (
              <p className="sf-note">{t('sf.setNote')}</p>
            )}
            <div className="sf-pad">
              {[...'1234567890'].map((d) => (
                <button key={d} type="button" className="sf-key" disabled={!canType || m.input.length > 3} onClick={() => m.type(d)}>
                  {d}
                </button>
              ))}
              {phase !== 'play' ? (
                <button type="button" className="sf-key sf-txt sf-w2" disabled={phase !== 'set'} onClick={() => m.random()}>
                  {t('mn.random')}
                </button>
              ) : (
                m.powers && (
                  <>
                    <button type="button" className="sf-key sf-txt" disabled={!m.canLupa()} onClick={onLupa}>
                      <img src="event/seyf/lupa.webp" alt="" />
                      {t('sf.lupa')}
                      <i>{free ? t('sf.free') : LUPA_PRICE}</i>
                    </button>
                    <button type="button" className="sf-key sf-txt" disabled={!m.canX2()} onClick={onX2} aria-label={t('sf.x2Name')}>
                      <span className="sf-x2">2x</span>
                      {t('sf.x2')}
                    </button>
                  </>
                )
              )}
              <button type="button" className={`sf-key ${phase === 'play' && !m.powers ? 'sf-w2' : ''}`} disabled={!canType || !m.input} onClick={() => m.erase()} aria-label={t('sf.erase')}>
                <LuDelete />
              </button>
              <button type="button" className={`sf-key sf-go ${phase === 'play' && !m.powers ? 'sf-w3' : 'sf-w2'}`} disabled={!canType || m.input.length < 4} onClick={() => m.ok()}>
                {t(phase === 'play' ? 'sf.check' : 'sf.lock')}
              </button>
            </div>
          </>
        )}
      </div>

      {ask && (
        <div className="sf-ask" onClick={() => setAsk(null)}>
          <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <img src={`event/seyf/${ask === 'lupa' ? 'lupa' : 'qulf'}.webp`} alt="" />
            <h2>{ask === 'x2' ? t('sf.x2Ask') : poor ? t('sf.poor') : free ? t('sf.lupaFree') : t('sf.lupaAsk', { n: LUPA_PRICE })}</h2>
            <p>{ask === 'x2' ? t('sf.x2Info') : t('sf.balance', { n: coins })}</p>
            <div>
              <button type="button" className="sf-key" onClick={() => setAsk(null)}>
                {t('sf.no')}
              </button>
              <button type="button" className="sf-key sf-go" disabled={ask === 'lupa' && poor} onClick={yes}>
                {ask === 'x2' ? t('sf.use') : free ? t('sf.open') : `${LUPA_PRICE} Coin`}
              </button>
            </div>
          </div>
        </div>
      )}
      <OutOfTickets open={lost && !shop} onClose={() => (m.unpaid ? leave() : setNoTickets(false))} onShop={() => setShop(true)} />
      <TicketShop
        open={shop}
        onClose={() => {
          setShop(false);
          setNoTickets(false);
          if (m.unpaid && canPlay('seyf')) m.retryPay();
        }}
      />
    </div>,
    document.body,
  );
}
