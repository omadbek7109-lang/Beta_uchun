import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LuArrowLeft, LuCheck, LuDices, LuMusic, LuMusic2, LuPencil, LuRotateCcw, LuX } from 'react-icons/lu';
import { Board } from '../components/Board.tsx';
import { colorOf, commit, countPieces, initialBoard, initialState, legalMoves, type Color, type GameState, type Move } from '../engine/index.ts';
import { useI18n, type TKey } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { playSound, quizSound, startEventMusic, stopEventMusic } from '../services/sound.ts';
import { haptic } from '../services/telegram.ts';
import { TriviaUnlock } from '../components/EventTickets.tsx';
import { claimTrivia } from '../services/eventTickets.ts';
import { TRIVIA_CATS, triviaDeck, type TriviaCat } from '../services/triviaQuestions.ts';

/**
 * "Kim ko'proq biladi?" — two people on ONE phone (pass and play).
 * Before every move the other player asks a personal question (from the list or their own);
 * the one who asked marks ✅ Topdi → the answerer moves, ❌ Topolmadi → the move is lost and passes back.
 */
const MUSIC_KEY = 'dameo.event.music';
const opp = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const prefixMatches = (path: number[], prefix: number[]) => prefix.every((p, i) => path[i] === p);
const startIds = () => {
  let n = 0;
  return initialBoard().map((c) => (c === 0 ? -1 : n++));
};
const CAT_KEY: Record<TriviaCat, TKey> = { couple: 'tv.catCouple', friends: 'tv.catFriends', family: 'tv.catFamily', fun: 'tv.catFun' };

type Phase = 'setup' | 'ask' | 'judge' | 'move' | 'over';

export function TriviaGame() {
  const { t, num } = useI18n();
  const [phase, setPhase] = useState<Phase>('setup');
  const [names, setNames] = useState({ w: '', b: '' });
  const [cats, setCats] = useState<TriviaCat[]>(['couple', 'friends']);
  const [game, setGame] = useState<GameState>(initialState);
  const [ids, setIds] = useState<number[]>(startIds);
  const [selected, setSelected] = useState<number | null>(null);
  const [prefix, setPrefix] = useState<number[]>([]);
  const [lastMove, setLastMove] = useState<{ from: number; to: number; path: number[] } | null>(null);
  const [question, setQuestion] = useState('');
  const [custom, setCustom] = useState(false);
  const [score, setScore] = useState({ w: { ok: 0, all: 0 }, b: { ok: 0, all: 0 } });
  const [shake, setShake] = useState(0);
  const [note, setNote] = useState<'' | 'ok' | 'miss'>('');
  const [music, setMusic] = useState(() => {
    try {
      return localStorage.getItem(MUSIC_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const deckRef = useRef<() => string>(() => '');
  const gameRef = useRef(game);
  gameRef.current = game;

  useEffect(() => {
    if (music && phase !== 'setup') startEventMusic();
    else stopEventMusic();
    try {
      localStorage.setItem(MUSIC_KEY, music ? 'on' : 'off');
    } catch {
      /* ignore */
    }
  }, [music, phase]);
  useEffect(() => () => stopEventMusic(), []);

  const nameOf = (c: Color) => (names[c].trim() || t(c === 'w' ? 'tv.p1' : 'tv.p2'));
  const mover = game.turn;
  const asker = opp(mover);

  const newQuestion = useCallback(() => {
    setQuestion(deckRef.current());
    setCustom(false);
  }, []);

  const [locked, setLocked] = useState(false);
  const start = () => {
    // first game is free, after that a one-time unlock (beta: test payment)
    if (!claimTrivia()) {
      setLocked(true);
      return;
    }
    deckRef.current = triviaDeck(cats.length ? cats : TRIVIA_CATS);
    setGame(initialState());
    setIds(startIds());
    setSelected(null);
    setPrefix([]);
    setLastMove(null);
    setScore({ w: { ok: 0, all: 0 }, b: { ok: 0, all: 0 } });
    setQuestion(deckRef.current());
    setCustom(false);
    setNote('');
    setPhase('ask');
    quizSound('question');
  };

  /** ✅ Topdi → the answerer moves; ❌ Topolmadi → the move is lost, the asker moves instead */
  const judge = (ok: boolean) => {
    setScore((s) => ({ ...s, [mover]: { ok: s[mover].ok + (ok ? 1 : 0), all: s[mover].all + 1 } }));
    quizSound(ok ? 'right' : 'wrong');
    haptic(ok ? 'win' : 'error');
    setNote(ok ? 'ok' : 'miss');
    if (ok) {
      setPhase('move');
      return;
    }
    // the move passes to the asker (if they can move at all), then the asker will be asked next time
    const g = gameRef.current;
    const flipped: GameState = { ...g, turn: opp(g.turn) };
    if (legalMoves(flipped).length) setGame(flipped);
    setPhase('move');
  };

  const apply = useCallback((m: Move) => {
    const cur = gameRef.current;
    const next = commit(cur, m);
    setIds((prev) => {
      const nid = prev.slice();
      nid[m.to] = nid[m.from];
      if (m.to !== m.from) nid[m.from] = -1;
      for (const c of m.captures) nid[c] = -1;
      return nid;
    });
    setGame(next);
    setSelected(null);
    setPrefix([]);
    setLastMove({ from: m.from, to: m.to, path: m.path });
    haptic(m.captures.length ? 'capture' : 'move');
    playSound(m.captures.length ? 'capture' : 'move');
    setNote('');
    if (next.result.status !== 'playing') {
      setPhase('over');
      playSound(next.result.status === 'draw' ? 'draw' : 'win');
      return;
    }
    setQuestion(deckRef.current());
    setCustom(false);
    window.setTimeout(() => {
      setPhase('ask');
      quizSound('question');
    }, 450);
  }, []);

  const canMove = phase === 'move' && game.result.status === 'playing';
  const legal = useMemo(() => (canMove ? legalMoves(game) : []), [game, canMove]);
  const onSquare = useCallback(
    (i: number) => {
      if (!canMove) {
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
      if (colorOf(game.board[i]) === game.turn && legal.some((m) => m.from === i)) {
        setSelected(i);
        setPrefix([]);
      } else {
        setShake((s) => s + 1);
        haptic('error');
      }
    },
    [canMove, selected, prefix, legal, game.board, game.turn, apply],
  );
  const targets = useMemo(() => {
    if (selected === null) return [] as number[];
    return [...new Set(legal.filter((m) => m.from === selected && prefixMatches(m.path, prefix)).map((m) => m.path[prefix.length]))];
  }, [legal, selected, prefix]);
  const mustMove = useMemo(() => {
    const caps = legal.filter((m) => m.captures.length > 0);
    return caps.length ? [...new Set(caps.map((m) => m.from))] : [];
  }, [legal]);

  const counts = countPieces(game.board);
  const res = game.result;

  /* ---------------- setup ---------------- */
  if (phase === 'setup') {
    return (
      <div className="page ev-game tv-setup">
        <div className="ev-top">
          <button type="button" className="icon-btn" onClick={() => navigate('/event')} aria-label={t('ev.back')}>
            <LuArrowLeft />
          </button>
          <span className="ev-top-title">{t('tv.title')}</span>
          <span style={{ width: 40 }} />
        </div>
        <section className="ev-card ev-card-trivia">
          <p>{t('tv.setupHint')}</p>
          <label className="tv-field">
            <span>⚪ {t('tv.p1')}</span>
            <input value={names.w} maxLength={20} placeholder={t('tv.namePh')} onChange={(e) => setNames((n) => ({ ...n, w: e.target.value }))} />
          </label>
          <label className="tv-field">
            <span>⚫ {t('tv.p2')}</span>
            <input value={names.b} maxLength={20} placeholder={t('tv.namePh')} onChange={(e) => setNames((n) => ({ ...n, b: e.target.value }))} />
          </label>
          <span className="tv-label">{t('tv.cats')}</span>
          <div className="tv-cats">
            {TRIVIA_CATS.map((c) => {
              const on = cats.includes(c);
              return (
                <button key={c} type="button" className={`tv-cat ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => setCats((xs) => (on ? xs.filter((x) => x !== c) : [...xs, c]))}>
                  {t(CAT_KEY[c])}
                </button>
              );
            })}
          </div>
          <button type="button" className="ev-play" onClick={start}>
            {t('ev.play')}
          </button>
        </section>
        <TriviaUnlock
          open={locked}
          onClose={() => setLocked(false)}
          onDone={() => {
            setLocked(false);
            start();
          }}
        />
      </div>
    );
  }

  /* ---------------- game ---------------- */
  const bar = (c: Color) => {
    const active = phase !== 'over' && game.turn === c;
    return (
      <div className={`ev-bar ${active ? 'is-active' : ''}`}>
        <span className="ev-bot-ava">{c === 'w' ? '⚪' : '⚫'}</span>
        <span className="ev-bar-name">
          <b>{nameOf(c)}</b>
          <small>
            {t('ev.pieces', { n: c === 'w' ? counts.w : counts.b })} · ✔ {num(score[c].ok)}/{num(score[c].all)}
          </small>
        </span>
        {active && <span className="ev-bar-dot" aria-hidden="true" />}
      </div>
    );
  };

  return (
    <div className="page ev-game ev-trivia">
      <div className="ev-top">
        <button type="button" className="icon-btn" onClick={() => navigate('/event')} aria-label={t('ev.back')}>
          <LuArrowLeft />
        </button>
        <span className="ev-top-title">{t('tv.title')}</span>
        <button type="button" className={`icon-btn ev-music ${music ? 'is-on' : ''}`} onClick={() => setMusic((v) => !v)} aria-label={t('ev.music')} aria-pressed={music}>
          {music ? <LuMusic /> : <LuMusic2 />}
        </button>
      </div>

      {bar('b')}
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
          disabled={!canMove}
          shake={shake}
          onSquare={onSquare}
        />
        {(phase === 'ask' || phase === 'judge') && (
          <div className="ev-q tv-q" role="dialog" aria-live="polite">
            <p className="tv-who">
              {phase === 'ask' ? t('tv.asks', { a: nameOf(asker), b: nameOf(mover) }) : t('tv.answer', { b: nameOf(mover) })}
            </p>
            {custom && phase === 'ask' ? (
              <textarea className="tv-input" value={question} maxLength={140} placeholder={t('tv.ownPh')} onChange={(e) => setQuestion(e.target.value)} autoFocus />
            ) : (
              <p className="ev-q-text">{question}</p>
            )}
            {phase === 'ask' ? (
              <>
                <div className="tv-row">
                  <button type="button" className="tv-mini" onClick={newQuestion}>
                    <LuDices aria-hidden="true" /> {t('tv.another')}
                  </button>
                  <button
                    type="button"
                    className="tv-mini"
                    onClick={() => {
                      setCustom(true);
                      setQuestion('');
                    }}
                  >
                    <LuPencil aria-hidden="true" /> {t('tv.own')}
                  </button>
                </div>
                <button type="button" className="ev-play" disabled={!question.trim()} onClick={() => setPhase('judge')}>
                  {t('tv.asked')}
                </button>
              </>
            ) : (
              <>
                <p className="tv-judge">{t('tv.judge', { a: nameOf(asker) })}</p>
                <div className="tv-row">
                  <button type="button" className="ev-q-opt is-right" onClick={() => judge(true)}>
                    <LuCheck aria-hidden="true" /> {t('tv.got')}
                  </button>
                  <button type="button" className="ev-q-opt is-wrong" onClick={() => judge(false)}>
                    <LuX aria-hidden="true" /> {t('tv.missed')}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
      {bar('w')}

      <p className={`ev-status ${canMove ? 'is-you' : ''}`} role="status">
        {phase === 'move' ? (note === 'miss' ? t('tv.lostMove', { a: nameOf(game.turn) }) : t('tv.moves', { a: nameOf(game.turn) })) : ''}
      </p>

      {phase === 'over' && (
        <div className="ev-over">
          <div className="ev-over-card">
            <span className="ev-over-ico">{res.status === 'draw' ? '🤝' : '🏆'}</span>
            <strong>{res.status === 'won' ? t('tv.winner', { a: nameOf(res.winner) }) : t('ev.draw')}</strong>
            <span className="ev-over-sub">
              {t('tv.knew', { a: nameOf('w'), n: score.w.ok, m: score.w.all })}
              <br />
              {t('tv.knew', { a: nameOf('b'), n: score.b.ok, m: score.b.all })}
            </span>
            <div className="ev-over-btns">
              <button type="button" className="btn btn-primary" onClick={start}>
                <LuRotateCcw /> {t('ev.again')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => navigate('/event')}>
                {t('ev.toEvents')}
              </button>
            </div>
          </div>
        </div>
      )}
      <TriviaUnlock
        open={locked}
        onClose={() => setLocked(false)}
        onDone={() => {
          setLocked(false);
          start();
        }}
      />
    </div>
  );
}
