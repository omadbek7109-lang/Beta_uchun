import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LuArrowLeft, LuCheck, LuMusic, LuMusic2, LuRotateCcw, LuX } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import type { Difficulty } from '../bot/ai.ts';
import { requestBotMove } from '../bot/botClient.ts';
import { Avatar } from '../components/Avatar.tsx';
import { Board } from '../components/Board.tsx';
import { colorOf, commit, countPieces, initialBoard, initialState, legalMoves, positionKey, type Cell, type Color, type GameState, type Move } from '../engine/index.ts';
import { useI18n } from '../i18n/index.tsx';
import { navigate, useRoute } from '../router.tsx';
import { botAnswer, questionDeck, type QuizQuestion } from '../services/quiz.ts';
import { playSound, quizSound, startEventMusic, stopEventMusic } from '../services/sound.ts';
import { haptic } from '../services/telegram.ts';

/**
 * DAMEO Event games against the bot (beta, no server):
 *  - quiz:  "Savolli shashka" — before every move both players get the same easy question;
 *           whoever answers right FIRST makes the move (so one side can move twice in a row).
 *           Nobody right within 10 s → the move goes to whoever's turn it normally is.
 *  - kings: "Damka jangi" — every piece starts as a king; 60 plies max, then the side with more pieces wins.
 */
export type EventMode = 'quiz' | 'kings';

const HUMAN: Color = 'w';
const BOT: Color = 'b';
const ASK_MS = 10_000;
const PLY_LIMIT = 60;
const MUSIC_KEY = 'dameo.event.music';

const prefixMatches = (path: number[], prefix: number[]) => prefix.every((p, i) => path[i] === p);

function startState(mode: EventMode): GameState {
  if (mode !== 'kings') return initialState();
  const board = initialBoard().map((c) => (c * 2) as Cell);
  return { ...initialState(), board, seen: { [positionKey(board, 'w')]: 1 } };
}
const startIds = () => {
  let n = 0;
  return initialBoard().map((c) => (c === 0 ? -1 : n++));
};

/** a draw (repetition / kings-only) or the ply limit is decided by the piece count */
function finalResult(s: GameState, mode: EventMode): GameState {
  if (mode !== 'kings') return s;
  const limit = s.history.length >= PLY_LIMIT && s.result.status === 'playing';
  if (!limit && s.result.status !== 'draw') return s;
  const n = countPieces(s.board);
  if (n.w === n.b) return { ...s, result: { status: 'draw', reason: 'agreement' } };
  return { ...s, result: { status: 'won', winner: n.w > n.b ? 'w' : 'b', reason: 'no-moves' } };
}

type Phase = 'ask' | 'reveal' | 'move' | 'next' | 'over';

export function EventGame({ mode }: { mode: EventMode }) {
  const { t, num } = useI18n();
  const { me } = useAuth();
  const route = useRoute();
  const lvlQ = route.query.get('lvl') ?? '';
  const level = (['easy', 'medium', 'hard'].includes(lvlQ) ? lvlQ : 'medium') as Difficulty;
  const quiz = mode === 'quiz';

  const [game, setGame] = useState<GameState>(() => startState(mode));
  const [ids, setIds] = useState<number[]>(startIds);
  const [selected, setSelected] = useState<number | null>(null);
  const [prefix, setPrefix] = useState<number[]>([]);
  const [lastMove, setLastMove] = useState<{ from: number; to: number; path: number[] } | null>(null);
  const [phase, setPhase] = useState<Phase>(quiz ? 'ask' : 'move');
  const [mover, setMover] = useState<Color>('w');
  const [q, setQ] = useState<QuizQuestion | null>(null);
  const [myPick, setMyPick] = useState<number | null>(null);
  const [botPick, setBotPick] = useState<number | null>(null);
  const [firstRight, setFirstRight] = useState<Color | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [score, setScore] = useState({ me: 0, bot: 0 });
  const [thinking, setThinking] = useState(false);
  const [shake, setShake] = useState(0);
  const [music, setMusic] = useState(() => {
    try {
      return localStorage.getItem(MUSIC_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const deck = useMemo(() => questionDeck(seed), [seed]);
  const token = useRef(0);
  const gameRef = useRef(game);
  gameRef.current = game;
  const idsRef = useRef(ids);
  idsRef.current = ids;

  /* ---------------- music ---------------- */
  useEffect(() => {
    if (music) startEventMusic();
    else stopEventMusic();
    try {
      localStorage.setItem(MUSIC_KEY, music ? 'on' : 'off');
    } catch {
      /* ignore */
    }
  }, [music]);
  useEffect(() => () => stopEventMusic(), []);

  /* ---------------- applying a move ---------------- */
  const apply = useCallback(
    (m: Move) => {
      const cur = gameRef.current;
      let next = commit(cur, m);
      if (mode === 'kings') next = finalResult(next, mode);
      const nid = idsRef.current.slice();
      nid[m.to] = nid[m.from];
      if (m.to !== m.from) nid[m.from] = -1;
      for (const c of m.captures) nid[c] = -1;
      setIds(nid);
      setGame(next);
      setSelected(null);
      setPrefix([]);
      setLastMove({ from: m.from, to: m.to, path: m.path });
      haptic(m.captures.length ? 'capture' : 'move');
      playSound(m.captures.length ? 'capture' : colorOf(cur.board[m.from]) === HUMAN ? 'move' : 'opponent');
      if (next.result.status !== 'playing') {
        setPhase('over');
        const won = next.result.status === 'won' && next.result.winner === HUMAN;
        playSound(next.result.status === 'draw' ? 'draw' : won ? 'win' : 'loss');
        return;
      }
      if (quiz) {
        setPhase('next');
        window.setTimeout(() => setPhase((p) => (p === 'next' ? 'ask' : p)), 500);
      }
      else setMover(next.turn);
    },
    [mode, quiz],
  );

  /* ---------------- quiz: ask ---------------- */
  useEffect(() => {
    if (!quiz || phase !== 'ask') return;
    const my = ++token.current;
    const question = deck();
    setQ(question);
    setMyPick(null);
    setBotPick(null);
    setFirstRight(null);
    setDeadline(Date.now() + ASK_MS);
    quizSound('question');
    const b = botAnswer(question, level);
    const bt = window.setTimeout(() => {
      if (token.current !== my) return;
      setBotPick(b.pick);
    }, b.ms);
    return () => window.clearTimeout(bt);
  }, [quiz, phase, deck, level]);

  // timer + ticks in the last 3 s
  useEffect(() => {
    if (phase !== 'ask') return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [phase]);
  const left = Math.max(0, deadline - now);
  const lastSec = useRef(99);
  useEffect(() => {
    if (phase !== 'ask') return;
    const s = Math.ceil(left / 1000);
    if (s !== lastSec.current && s <= 3 && s > 0) quizSound('tick');
    lastSec.current = s;
  }, [left, phase]);

  // decide who moves
  const decide = useCallback(
    (who: Color | null) => {
      const g = gameRef.current;
      let m: Color = who ?? g.turn;
      // the winner of the question must have a legal move, otherwise the other side moves
      if (legalMoves({ ...g, turn: m }).length === 0) m = m === 'w' ? 'b' : 'w';
      setFirstRight(who);
      setMover(m);
      setPhase('reveal');
      token.current++;
      window.setTimeout(() => {
        setGame((s) => (s.turn === m ? s : { ...s, turn: m }));
        setPhase('move');
        if (m === HUMAN) quizSound('go');
      }, 1100);
    },
    [],
  );

  useEffect(() => {
    if (phase !== 'ask' || !q) return;
    const meRight = myPick !== null && myPick === q.answer;
    const botRight = botPick !== null && botPick === q.answer;
    if (meRight) return decide(HUMAN);
    if (botRight) return decide(BOT);
    const meDone = myPick !== null;
    const botDone = botPick !== null;
    if ((meDone && botDone) || left <= 0) decide(null);
  }, [phase, q, myPick, botPick, left, decide]);

  const answer = (i: number) => {
    if (phase !== 'ask' || !q || myPick !== null) return;
    setMyPick(i);
    const ok = i === q.answer;
    quizSound(ok ? 'right' : 'wrong');
    haptic(ok ? 'win' : 'error');
    if (ok) setScore((s) => ({ ...s, me: s.me + 1 }));
  };
  // the bot's right answers count too
  useEffect(() => {
    if (q && botPick !== null && botPick === q.answer && (myPick === null || myPick !== q.answer)) setScore((s) => ({ ...s, bot: s.bot + 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botPick]);

  /* ---------------- the bot's move ---------------- */
  useEffect(() => {
    if (phase !== 'move' || game.result.status !== 'playing' || game.turn !== BOT || (quiz && mover !== BOT)) return;
    const my = ++token.current;
    setThinking(true);
    const started = Date.now();
    requestBotMove(game, level).then((m) => {
      const wait = Math.max(0, 650 - (Date.now() - started));
      window.setTimeout(() => {
        if (token.current !== my) return;
        setThinking(false);
        if (m) {
          const legal = legalMoves(gameRef.current).find((x) => x.from === m.from && x.path.join() === m.path.join());
          if (legal) apply(legal);
        }
      }, wait);
    });
  }, [phase, game, mover, quiz, level, apply]);

  /* ---------------- the player's move ---------------- */
  const myTurn = phase === 'move' && game.turn === HUMAN && game.result.status === 'playing';
  const legal = useMemo(() => (myTurn ? legalMoves(game) : []), [game, myTurn]);
  const onSquare = useCallback(
    (i: number) => {
      if (!myTurn) {
        setShake((s) => s + 1);
        return;
      }
      if (selected !== null) {
        const cands = legal.filter((m) => m.from === selected && prefixMatches(m.path, prefix));
        if (cands.some((m) => m.path[prefix.length] === i)) {
          const np = [...prefix, i];
          const done = cands.filter((m) => m.path.length === np.length && prefixMatches(m.path, np));
          if (done.length === 1) apply(done[0]);
          else setPrefix(np);
          return;
        }
        if (prefix.length) return;
      }
      if (colorOf(game.board[i]) === HUMAN && legal.some((m) => m.from === i)) {
        setSelected(i);
        setPrefix([]);
      } else {
        setShake((s) => s + 1);
        haptic('error');
      }
    },
    [myTurn, selected, prefix, legal, game.board, apply],
  );
  const targets = useMemo(() => {
    if (selected === null) return [] as number[];
    return [...new Set(legal.filter((m) => m.from === selected && prefixMatches(m.path, prefix)).map((m) => m.path[prefix.length]))];
  }, [legal, selected, prefix]);
  const mustMove = useMemo(() => {
    const caps = legal.filter((m) => m.captures.length > 0);
    return caps.length ? [...new Set(caps.map((m) => m.from))] : [];
  }, [legal]);

  /* ---------------- restart / leave ---------------- */
  const restart = () => {
    token.current++;
    setGame(startState(mode));
    setIds(startIds());
    setSelected(null);
    setPrefix([]);
    setLastMove(null);
    setScore({ me: 0, bot: 0 });
    setThinking(false);
    setMover('w');
    setSeed(Math.floor(Math.random() * 1e9));
    setPhase(quiz ? 'ask' : 'move');
  };

  const counts = countPieces(game.board);
  const over = phase === 'over';
  const res = game.result;
  const won = res.status === 'won' && res.winner === HUMAN;
  const plyLeft = Math.max(0, PLY_LIMIT - game.history.length);

  const status = over
    ? ''
    : quiz
      ? phase === 'ask'
        ? t('ev.answerFirst')
        : phase === 'reveal'
          ? firstRight === HUMAN
            ? t('ev.youFirst')
            : firstRight === BOT
              ? t('ev.botFirst')
              : t('ev.nobody')
          : mover === HUMAN
            ? t('ev.yourMove')
            : t('ev.botMoves')
      : game.turn === HUMAN
        ? t('ev.yourMove')
        : t('ev.botMoves');

  const bar = (who: 'bot' | 'me') => {
    const isMe = who === 'me';
    const color = isMe ? HUMAN : BOT;
    const active = !over && (quiz ? phase === 'move' && mover === color : game.turn === color);
    return (
      <div className={`ev-bar ${active ? 'is-active' : ''}`}>
        {isMe ? <Avatar name={me?.username ?? t('common.you')} seed={me?.avatar} size={34} userId={me?.id} /> : <span className="ev-bot-ava">🤖</span>}
        <span className="ev-bar-name">
          <b>{isMe ? (me?.username ?? t('common.you')) : t('ev.bot')}</b>
          <small>
            {t('ev.pieces', { n: isMe ? counts.w : counts.b })}
            {quiz && <> · ✔ {num(isMe ? score.me : score.bot)}</>}
          </small>
        </span>
        {active && <span className="ev-bar-dot" aria-hidden="true" />}
      </div>
    );
  };

  return (
    <div className={`page ev-game ev-${mode}`}>
      <div className="ev-top">
        <button type="button" className="icon-btn" onClick={() => navigate('/event')} aria-label={t('ev.back')}>
          <LuArrowLeft />
        </button>
        <span className="ev-top-title">{t(quiz ? 'ev.quizTitle' : 'ev.kingsTitle')}</span>
        <button type="button" className={`icon-btn ev-music ${music ? 'is-on' : ''}`} onClick={() => setMusic((v) => !v)} aria-label={t('ev.music')} aria-pressed={music}>
          {music ? <LuMusic /> : <LuMusic2 />}
        </button>
      </div>

      {bar('bot')}
      <div className="ev-board">
        <Board
          board={game.board}
          ids={ids}
          flipped={false}
          selected={selected}
          targets={targets}
          pathMarks={prefix}
          mustMove={mustMove}
          hint={null}
          lastMove={lastMove}
          showLegal
          disabled={!myTurn}
          shake={shake}
          onSquare={onSquare}
        />
        {quiz && (phase === 'ask' || phase === 'reveal') && q && (
          <div className="ev-q" role="dialog" aria-live="polite">
            <div className="ev-q-time" aria-hidden="true">
              <span style={{ width: `${phase === 'ask' ? (left / ASK_MS) * 100 : 0}%` }} />
            </div>
            <p className="ev-q-text">{q.q}</p>
            <div className="ev-q-opts">
              {q.options.map((o, i) => {
                const reveal = phase === 'reveal' || myPick !== null;
                const cls = reveal && i === q.answer && (phase === 'reveal' || myPick === i) ? 'is-right' : myPick === i && i !== q.answer ? 'is-wrong' : '';
                return (
                  <button key={i} type="button" className={`ev-q-opt ${cls}`} disabled={myPick !== null || phase !== 'ask'} onClick={() => answer(i)}>
                    <span>{o}</span>
                    {cls === 'is-right' && <LuCheck aria-hidden="true" />}
                    {cls === 'is-wrong' && <LuX aria-hidden="true" />}
                    {botPick === i && phase === 'reveal' && <span className="ev-q-bot">🤖</span>}
                  </button>
                );
              })}
            </div>
            {phase === 'ask' && myPick !== null && myPick !== q.answer && <p className="ev-q-note">{t('ev.waitBot')}</p>}
          </div>
        )}
      </div>
      {bar('me')}

      <p className={`ev-status ${myTurn ? 'is-you' : ''}`} role="status">
        {thinking ? t('ev.botThinking') : status}
        {mode === 'kings' && !over && <span className="ev-plies"> · {t('ev.pliesLeft', { n: Math.ceil(plyLeft / 2) })}</span>}
      </p>

      {over && (
        <div className="ev-over">
          <div className="ev-over-card">
            <span className="ev-over-ico">{res.status === 'draw' ? '🤝' : won ? '🏆' : '🙂'}</span>
            <strong>{res.status === 'draw' ? t('ev.draw') : won ? t('ev.win') : t('ev.loss')}</strong>
            {quiz && <span className="ev-over-sub">{t('ev.answers', { me: score.me, bot: score.bot })}</span>}
            {mode === 'kings' && <span className="ev-over-sub">{t('ev.piecesLeft', { me: counts.w, bot: counts.b })}</span>}
            <div className="ev-over-btns">
              <button type="button" className="btn btn-primary" onClick={restart}>
                <LuRotateCcw /> {t('ev.again')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => navigate('/event')}>
                {t('ev.toEvents')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
