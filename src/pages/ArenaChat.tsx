import { WeekKing } from '../components/WeekKing.tsx';
import { createPortal } from 'react-dom';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { LuCheck, LuChevronDown, LuCornerUpLeft, LuInfo, LuKeyboard, LuPencil, LuSend, LuSmile, LuSwords, LuTrash2, LuTriangleAlert, LuTrophy, LuX } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { BadgeArt, PassFrame } from '../components/PassArt.tsx';
import { GameKeyboard } from '../components/GameKeyboard.tsx';
import { useToast } from '../components/Toast.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { isBlockedText } from '../services/chatFilter.ts';
import { eraseAt, insertAt, wantsCapital, type Edit, type KbPage } from '../services/gameKeys.ts';
import { readString, writeString } from '../services/localStore.ts';
import { haptic } from '../services/telegram.ts';
import { levelOf } from '../services/levels.ts';
import {
  MAX_LEN, SLOW_MS, hasCardNumber, hasLink, loadMessages, onlineCount, reportMessage, reportedIds, sampleBadge, sampleFrame, sampleGivesUp, sampleMessage, saveMessages, typingTime,
  type ArenaMsg,
} from '../services/arenaChat.ts';

const QUICK = ['👋', '🔥', '😎', '😅', '🤝', '❄️', '🎁', '💪'];
const QUICK_TEXT = ['achat.q1', 'achat.q2', 'achat.q3', 'achat.q4'] as const;
const NOTICE_KEY = 'dameo.achat.noticeSeen';
const KB_KEY = 'dameo.achat.keyboard';
const EASE = 'cubic-bezier(0.22, 0.8, 0.26, 1)';
/** calm mode / reduced motion: no sliding */
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm');
/** messages of one player closer than this stand together under one name */
const GROUP_MS = 5 * 60_000;
const dayOf = (ms: number) => new Date(ms).toDateString();
const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function ArenaChat() {
  const { me, signedIn } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const [msgs, setMsgs] = useState<ArenaMsg[]>(() => loadMessages());
  const [hidden, setHidden] = useState<Set<string>>(() => reportedIds());
  const [text, setText] = useState('');
  /** why the last message could not be sent (red notice above the input); cleared when the text changes */
  const [blocked, setBlocked] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [reply, setReply] = useState<ArenaMsg | null>(null);
  /** my message being edited, and the text that was in the input before it */
  const [editing, setEditing] = useState<ArenaMsg | null>(null);
  const draft = useRef('');
  const [menu, setMenuId] = useState<string | null>(null);
  const [menuUp, setMenuUp] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const [rules, setRules] = useState(false);
  /** the short rules line: until the player closes it once (the ⓘ button keeps the full rules) */
  const [notice, setNotice] = useState(() => readString(NOTICE_KEY) !== '1');
  /** messages that came while the reader was further up; null = at the newest message */
  const [behind, setBehind] = useState<number | null>(null);
  const [wait, setWait] = useState(0); // ms left in slow mode
  const lastSent = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const online = useMemo(() => onlineCount(), []);

  /** who is writing right now (the header shows it, like Telegram) */
  const [typers, setTypers] = useState<{ id: string; name: string }[]>([]);
  const [top, setTop] = useState<Element | null>(null);
  useEffect(() => setTop(document.getElementById('achat-top')), []);

  // sample players write now and then while the chat is open and visible: "yozmoqda" first, then the message
  useEffect(() => {
    const timers = new Set<number>();
    const later = (ms: number, f: () => void) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        f();
      }, ms);
      timers.add(id);
    };
    const write = () => {
      const m = sampleMessage();
      setTypers((l) => [...l.filter((x) => x.id !== m.userId), { id: m.userId!, name: m.name }]);
      later(typingTime(m.body), () => {
        setTypers((l) => l.filter((x) => x.id !== m.userId));
        if (!sampleGivesUp()) setMsgs((l) => saveMessages([...l, { ...m, at: Date.now() }]));
      });
    };
    const tick = () =>
      later(6_000 + Math.random() * 9_000, () => {
        if (document.visibilityState === 'visible') {
          write();
          if (Math.random() < 0.3) later(900, write);
        }
        tick();
      });
    later(1_500, write);
    tick();
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, []);

  // keep the newest message in view (only if the reader is already near the bottom of the list)
  const atBottom = useRef(true);
  const lastId = msgs[msgs.length - 1]?.id;
  useEffect(() => {
    const el = list.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
    else setBehind((n) => (n ?? 0) + 1);
  }, [lastId]);
  const toNewest = () => {
    atBottom.current = true;
    setBehind(null);
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
  };
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    // a scroll caused by the list changing height (keyboard, rules…) is not the reader scrolling away
    let lastH = el.clientHeight;
    const on = () => {
      if (el.clientHeight !== lastH) {
        lastH = el.clientHeight;
        if (atBottom.current) el.scrollTop = el.scrollHeight;
        return;
      }
      atBottom.current = el.scrollTop + el.clientHeight > el.scrollHeight - 120;
      setBehind((n) => (atBottom.current ? null : (n ?? 0)));
    };
    el.addEventListener('scroll', on, { passive: true });
    // the list gets shorter (keyboard, rules, reply bar, emoji row): stay on the newest message
    const ro = new ResizeObserver(() => {
      lastH = el.clientHeight;
      if (atBottom.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', on);
      ro.disconnect();
    };
  }, []);

  /* ---------------- keyboards: DAMEO's own (default on phones) or the phone's */
  const [game, setGame] = useState(() => readString(KB_KEY) !== 'phone' && window.matchMedia('(pointer: coarse)').matches);
  /** read by the focus handler, which may run before the render */
  const gameNow = useRef(game);
  const [kbPage, setKbPage] = useState<KbPage>('abc');
  const [kbOpen, setKbOpen] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const compose = useRef<HTMLDivElement>(null);
  const blurT = useRef(0);

  // the background keeps its size when the phone's keyboard makes the page shorter (it used to zoom and jump)
  useEffect(() => {
    const root = document.documentElement;
    let w = 0;
    let h = 0;
    const size = () => {
      if (window.innerWidth !== w) h = 0;
      w = window.innerWidth;
      if (window.innerHeight <= h) return;
      h = window.innerHeight;
      root.style.setProperty('--achat-h', `${h}px`);
    };
    size();
    window.addEventListener('resize', size);
    return () => {
      window.removeEventListener('resize', size);
      root.style.removeProperty('--achat-h');
    };
  }, []);

  const slides = useRef<Animation[]>([]);
  const endSlide = useRef<() => void>(() => undefined);
  /** moves the messages and the input together; `end` puts the page into its new layout */
  const slide = (list0: [number, number], input0: [number, number], end: () => void = () => undefined) => {
    const parts: [HTMLElement | null, [number, number]][] = [[inner.current, list0], [compose.current, input0]];
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      end();
      slides.current.forEach((x) => x.cancel());
      slides.current = [];
    };
    endSlide.current = finish;
    if (still()) return finish();
    slides.current = parts.flatMap(([el, [from, to]]) =>
      el ? [el.animate([{ transform: `translate3d(0, ${from}px, 0)` }, { transform: `translate3d(0, ${to}px, 0)` }], { duration: 240, easing: EASE, fill: 'both' })] : [],
    );
    if (slides.current[0]) slides.current[0].onfinish = finish;
    else finish();
  };

  // the game keyboard: the page is laid out for it only after (opening) / before (closing) the slide,
  // so nothing is measured or repainted on the way
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current === kbOpen) return;
    wasOpen.current = kbOpen;
    endSlide.current();
    const p = page.current;
    const l = list.current;
    const kb = p?.querySelector<HTMLElement>('.gk');
    if (!p || !l) return;
    if (kbOpen) {
      if (!kb) return;
      const lift = kb.offsetHeight + 8 - (window.innerHeight - p.getBoundingClientRect().bottom);
      const free = Math.max(0, l.clientHeight - (inner.current?.offsetHeight ?? 0) - 14);
      const from = l.scrollTop;
      slide([0, -Math.max(0, lift - free)], [0, -lift], () => {
        p.style.bottom = `${kb.offsetHeight + 8}px`;
        l.scrollTop = from + lift;
      });
    } else {
      const from = l.scrollTop;
      const was = p.getBoundingClientRect().bottom;
      p.style.bottom = '';
      const lift = p.getBoundingClientRect().bottom - was;
      l.scrollTop = Math.max(0, from - lift);
      slide([l.scrollTop - from, 0], [-lift, 0]);
    }
  }, [kbOpen]);
  useEffect(() => () => slides.current.forEach((x) => x.cancel()), []);

  // the phone's keyboard: Android shrinks the page, iOS / Telegram only the visual viewport (→ --kb). Either way
  // the page changes in one jump, so the input and the messages slide from the old place to the new one.
  const [typing, setTyping] = useState(false);
  const visibleH = useRef(window.innerHeight);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('achat-typing', typing);
    const vv = window.visualViewport;
    const fit = () => {
      const kb = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      root.style.setProperty('--kb', `${Math.round(kb)}px`);
      endSlide.current();
      const l = list.current;
      if (l && atBottom.current) l.scrollTop = l.scrollHeight;
      const h = window.innerHeight - kb;
      const d = visibleH.current - h;
      visibleH.current = h;
      if (Math.abs(d) > 60) slide([d, 0], [d, 0]);
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);
    return () => {
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      window.removeEventListener('resize', fit);
    };
  }, [typing]);
  useEffect(() => () => {
    document.documentElement.classList.remove('achat-typing');
    document.documentElement.style.removeProperty('--kb');
  }, []);
  const onFocus = () => {
    window.clearTimeout(blurT.current);
    setRules(false);
    setKbOpen(gameNow.current);
    setTyping(!gameNow.current);
  };
  const onBlur = () => {
    window.clearTimeout(blurT.current);
    blurT.current = window.setTimeout(() => {
      setTyping(false);
      setKbOpen(false);
    }, 120);
  };
  /** switch between the two keyboards and stay in the input */
  const switchKeyboard = (g: boolean) => {
    writeString(KB_KEY, g ? 'game' : 'phone');
    gameNow.current = g;
    setGame(g);
    setEmoji(false);
    setKbPage('abc');
    setKbOpen(g);
    setTyping(!g);
    const el = input.current;
    if (!el) return;
    // now, not after the render: phones open the keyboard only inside the tap itself
    el.blur();
    el.inputMode = g ? 'none' : 'text';
    el.focus();
  };

  // the game keyboard edits the text at the caret
  const textNow = useRef('');
  textNow.current = text;
  const caret = useRef<number | null>(null);
  const [capital, setCapital] = useState(true);
  const lookCaret = () => {
    const el = input.current;
    if (el) setCapital(wantsCapital(el.value.slice(0, el.selectionStart ?? el.value.length)));
  };
  const edit = (f: (s: string, from: number, to: number) => Edit | null) => {
    const el = input.current;
    const s = textNow.current;
    const from = caret.current ?? el?.selectionStart ?? s.length;
    const to = caret.current ?? el?.selectionEnd ?? s.length;
    const r = f(s, from, to);
    if (!r) return haptic('error');
    textNow.current = r.text;
    caret.current = r.caret;
    setText(r.text);
    setBlocked(null);
    setCapital(wantsCapital(r.text.slice(0, r.caret)));
  };
  useEffect(() => {
    const el = input.current;
    if (el && caret.current !== null) {
      el.setSelectionRange(caret.current, caret.current);
      if (caret.current === text.length) el.scrollLeft = el.scrollWidth;
    }
    caret.current = null;
    if (!text) setCapital(true);
  }, [text]);
  /** buttons near the input keep the keyboard open (like in messengers) */
  const keep = (e: { preventDefault: () => void }) => e.preventDefault();

  // slow-mode countdown
  useEffect(() => {
    if (wait <= 0) return;
    const id = window.setTimeout(() => setWait(Math.max(0, SLOW_MS - (Date.now() - lastSent.current))), 250);
    return () => window.clearTimeout(id);
  }, [wait]);

  // close the message menu on any outside tap
  useEffect(() => {
    if (!menu) return;
    const off = () => setMenu(null);
    const tm = window.setTimeout(() => document.addEventListener('click', off, { once: true }), 0);
    return () => {
      window.clearTimeout(tm);
      document.removeEventListener('click', off);
    };
  }, [menu]);

  // open the message menu upward when the message is near the bottom of the list (so it is never cut off)
  const setMenu = (id: string | null, from?: Element | null) => {
    if (id && from && list.current) {
      const r = from.getBoundingClientRect();
      const l = list.current.getBoundingClientRect();
      setMenuUp(r.bottom + 170 > l.bottom);
    }
    setMenuId(id);
  };

  const startEdit = (m: ArenaMsg) => {
    setMenu(null);
    setReply(null);
    if (!editing) draft.current = textNow.current;
    setEditing(m);
    setBlocked(null);
    setText(m.body);
    caret.current = m.body.length;
    input.current?.focus();
  };
  const stopEdit = () => {
    setEditing(null);
    setBlocked(null);
    setText(draft.current);
    caret.current = draft.current.length;
    draft.current = '';
  };
  const remove = (m: ArenaMsg) => {
    setMenu(null);
    if (editing?.id === m.id) stopEdit();
    setMsgs((l) => saveMessages(l.filter((x) => x.id !== m.id)));
    toast('info', t('achat.deleted'));
  };

  const send = () => {
    const body = text.trim();
    if (!body || !me) return;
    if (!editing && Date.now() - lastSent.current < SLOW_MS) {
      setWait(SLOW_MS - (Date.now() - lastSent.current));
      return;
    }
    // nothing that breaks the rules leaves the phone: card numbers, links, swear words / insults / begging / ads
    const why = hasCardNumber(body) ? t('achat.noCards') : hasLink(body) ? t('achat.noLinks') : isBlockedText(body) ? t('achat.blockedWhy') : null;
    if (why) {
      setBlocked(why);
      setShake((n) => n + 1);
      haptic('error');
      return;
    }
    if (editing) {
      if (body !== editing.body) setMsgs((l) => saveMessages(l.map((x) => (x.id === editing.id ? { ...x, body: body.slice(0, MAX_LEN), edited: true } : x))));
      stopEdit();
      return;
    }
    const m: ArenaMsg = {
      id: `me-${Date.now()}`,
      kind: 'text',
      userId: me.id,
      name: me.username,
      avatar: me.avatar,
      rating: me.rating,
      body: body.slice(0, MAX_LEN),
      at: Date.now(),
      replyTo: reply ? { name: reply.name, body: reply.body.slice(0, 60) } : null,
    };
    lastSent.current = Date.now();
    setWait(SLOW_MS);
    atBottom.current = true;
    setMsgs((l) => saveMessages([...l, m]));
    setText('');
    setReply(null);
    setEmoji(false);
  };

  // swipe a message to the right to answer it
  const drag = useRef<{ x: number; y: number; el: HTMLElement; dx: number; side: boolean } | null>(null);
  const startReply = (m: ArenaMsg) => {
    if (editing) stopEdit();
    setReply(m);
    setMenu(null);
    input.current?.focus();
  };
  const swipe = (m: ArenaMsg) => ({
    onTouchStart: (e: { touches: ArrayLike<{ clientX: number; clientY: number }>; currentTarget: HTMLElement }) => {
      drag.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, el: e.currentTarget, dx: 0, side: false };
    },
    onTouchMove: (e: { touches: ArrayLike<{ clientX: number; clientY: number }> }) => {
      const d = drag.current;
      if (!d) return;
      const dx = e.touches[0].clientX - d.x;
      const dy = Math.abs(e.touches[0].clientY - d.y);
      if (!d.side) {
        if (dy > 10) return void (drag.current = null); // scrolling the list
        if (dx < 10) return;
        d.side = true;
      }
      d.dx = Math.max(0, Math.min(72, dx));
      d.el.style.transform = `translateX(${d.dx}px)`;
    },
    onTouchEnd: () => {
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      d.el.style.transform = '';
      if (d.dx > 52 && canWrite) {
        haptic('move');
        startReply(m);
      }
    },
    onTouchCancel: () => {
      if (drag.current) drag.current.el.style.transform = '';
      drag.current = null;
    },
  });

  const invite = (m: ArenaMsg) => {
    setMenu(null);
    if (!m.userId) return;
    toast('info', t('achat.inviteSent', { name: m.name }));
    window.setTimeout(() => navigate(`/game?mode=demo-rated&opp=${m.userId}`), 900);
  };
  const report = (m: ArenaMsg) => {
    setMenu(null);
    reportMessage(m.id);
    setHidden(reportedIds());
    toast('info', t('achat.reported'));
  };

  const canWrite = signedIn && !!me;
  const canSend = !!text.trim() && (!!editing || wait <= 0);
  /** the messages are drawn again only when they change, not on every typed letter */
  const rows = useMemo(() => {
    const shown = msgs.filter((m) => !hidden.has(m.id));
    return shown.map((m, i) => {
          const prev = shown[i - 1];
          const newDay = !prev || dayOf(prev.at) !== dayOf(m.at);
          const day = newDay && (
            <div className="achat-day">
              <span>{dayOf(m.at) === dayOf(Date.now()) ? t('achat.today') : dayOf(m.at) === dayOf(Date.now() - 86_400_000) ? t('achat.yesterday') : new Date(m.at).toLocaleDateString('ru-RU')}</span>
            </div>
          );
          if (m.kind === 'system')
            return (
              <Fragment key={m.id}>
                {day}
                <div className="achat-sys">
                  <LuTrophy aria-hidden="true" /> {t('achat.dayWinner', { name: m.body })}
                </div>
              </Fragment>
            );
          const mine = !!me && m.userId === me.id;
          /** continues the same player's previous message: no second avatar and name */
          const more = !newDay && prev.kind === 'text' && prev.userId === m.userId && prev.name === m.name && m.at - prev.at < GROUP_MS;
          const quote = m.replyTo && (
            <span className="achat-quote">
              <b>{m.replyTo.name}</b> {m.replyTo.body}
            </span>
          );
          const time = <time className="achat-in-time">{m.edited && `${t('achat.edited')} `}{hhmm(m.at)}</time>;
          if (mine)
            return (
              <Fragment key={m.id}>
                {day}
                <div className={`achat-row achat-mine ${more ? 'is-more' : ''} ${menu === m.id ? 'achat-row-menu' : ''}`}>
                  <button
                    type="button"
                    className={`achat-bubble achat-bubble-mine ${editing?.id === m.id ? 'is-editing' : ''}`}
                    aria-haspopup="menu"
                    aria-expanded={menu === m.id}
                    onContextMenu={(e: { preventDefault: () => void }) => e.preventDefault()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenu(menu === m.id ? null : m.id, e.currentTarget);
                    }}
                  >
                    {quote}
                    {m.body}
                    {time}
                  </button>
                  {menu === m.id && (
                    <div className={`achat-menu achat-menu-mine ${menuUp ? 'achat-menu-up' : ''}`} role="menu" onClick={(e) => e.stopPropagation()}>
                      <button role="menuitem" onClick={() => startEdit(m)}>
                        <LuPencil /> {t('achat.edit')}
                      </button>
                      <button role="menuitem" className="achat-menu-bad" onClick={() => remove(m)}>
                        <LuTrash2 /> {t('achat.delete')}
                      </button>
                    </div>
                  )}
                </div>
              </Fragment>
            );
          const lv = levelOf(m.rating).level;
          const badge = !more && m.userId ? sampleBadge(m.userId) : null;
          return (
            <Fragment key={m.id}>
              {day}
              <div className={`achat-row ${more ? 'is-more' : ''} ${menu === m.id ? 'achat-row-menu' : ''}`}>
                {more ? (
                  <span className="achat-av" />
                ) : (
                  <button className="achat-av" onClick={() => m.userId && navigate(`/profile/${m.userId}`)} aria-label={m.name}>
                    <PassFrame id={m.userId ? sampleFrame(m.userId) : null} size={34}>
                      <Avatar name={m.name} seed={m.avatar} size={34} />
                    </PassFrame>
                  </button>
                )}
                <div className="achat-main">
                  {!more && (
                    <div className="achat-meta">
                      <span className="achat-name">{m.name}</span>
                      <WeekKing userId={m.userId} small />
                      <span className="achat-lv">LV {lv}</span>
                      {badge && <BadgeArt id={badge} size={18} />}
                    </div>
                  )}
                  <div className="achat-bubble-wrap" {...swipe(m)}>
                    {/* a tap opens the actions: answer, invite to a game, report */}
                    <button
                      type="button"
                      className="achat-bubble"
                      aria-haspopup="menu"
                      aria-expanded={menu === m.id}
                      onContextMenu={(e: { preventDefault: () => void }) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenu(menu === m.id ? null : m.id, e.currentTarget.parentElement);
                      }}
                    >
                      {quote}
                      {m.body}
                      {time}
                    </button>
                    {menu === m.id && (
                      <div className={`achat-menu ${menuUp ? 'achat-menu-up' : ''}`} role="menu" onClick={(e) => e.stopPropagation()}>
                        <button role="menuitem" onClick={() => startReply(m)}>
                          <LuCornerUpLeft /> {t('achat.reply')}
                        </button>
                        <button role="menuitem" onClick={() => invite(m)}>
                          <LuSwords /> {t('achat.invite')}
                        </button>
                        <button role="menuitem" className="achat-menu-bad" onClick={() => report(m)}>
                          <LuTriangleAlert /> {t('achat.report')}
                        </button>
                      </div>
                    )}
                  </div>
                  {m.invite && (
                    <button className="achat-play" onClick={() => invite(m)}>
                      <LuSwords aria-hidden="true" /> {t('achat.playQ')}
                    </button>
                  )}
                </div>
              </div>
            </Fragment>
          );
        });
  }, [msgs, hidden, menu, menuUp, me, canWrite, editing, t]);
  const status = typers.length === 0 ? null
    : typers.length === 1 ? t('achat.typing1', { a: typers[0].name })
    : typers.length === 2 ? t('achat.typing2', { a: typers[0].name, b: typers[1].name })
    : t('achat.typingN', { n: typers.length });

  return (
    <div className="page page-achat" ref={page}>
      {top &&
        createPortal(
          <button type="button" className="achat-topbar" onClick={() => setRules((v) => !v)} aria-expanded={rules}>
            <h1>
              {t('achat.title')} <LuInfo aria-hidden="true" />
            </h1>
            {status ? (
              <span className="achat-status is-typing">
                <span>{status}</span>
                <i className="achat-dots" aria-hidden="true"><i /><i /><i /></i>
              </span>
            ) : (
              <span className="achat-status">
                <span className="dot dot-on" /> <span>{t('achat.online', { n: online })}</span>
              </span>
            )}
          </button>,
          top,
        )}

      {!rules && notice && (
        <div className="achat-notice">
          <LuInfo aria-hidden="true" />
          <span>{t('achat.notice')}</span>
          <button
            type="button"
            className="achat-notice-x"
            aria-label={t('common.close')}
            onClick={() => {
              writeString(NOTICE_KEY, '1');
              setNotice(false);
            }}
          >
            <LuX />
          </button>
        </div>
      )}
      {rules && (
        <div className="achat-rules">
          <b>{t('achat.rulesTitle')}</b>
          <ul>
            <li>{t('achat.rule1')}</li>
            <li>{t('achat.rule2')}</li>
            <li>{t('achat.rule3')}</li>
            <li>{t('achat.rule4')}</li>
            <li>{t('achat.rule5')}</li>
          </ul>
          <span className="muted">{t('achat.betaNote')}</span>
        </div>
      )}

      <div className="achat-list" ref={list} role="log" aria-live="polite">
        <div className="achat-list-in" ref={inner}>{rows}</div>
      </div>

      <div className="achat-compose" ref={compose}>
        {behind !== null && (
          <button type="button" className="achat-down" onMouseDown={keep} onClick={toNewest} aria-label={t('achat.toNew')}>
            {behind > 0 && <b>{behind > 99 ? '99+' : behind}</b>}
            <LuChevronDown aria-hidden="true" />
          </button>
        )}
        {editing && (
          <div className="achat-replying">
            <LuPencil aria-hidden="true" />
            <span>
              <b>{t('achat.editing')}</b> {editing.body}
            </span>
            <button className="icon-btn" onMouseDown={keep} onClick={stopEdit} aria-label={t('common.close')}>
              <LuX />
            </button>
          </div>
        )}
        {reply && (
          <div className="achat-replying">
            <LuCornerUpLeft aria-hidden="true" />
            <span>
              <b>{reply.name}</b> {reply.body}
            </span>
            <button className="icon-btn" onMouseDown={keep} onClick={() => setReply(null)} aria-label={t('common.close')}>
              <LuX />
            </button>
          </div>
        )}
        {!game && emoji && (
          <div className="achat-quick">
            {QUICK_TEXT.map((k) => (
              <button key={k} type="button" onMouseDown={keep} onClick={() => setText((s) => `${s}${s && !s.endsWith(' ') ? ' ' : ''}${t(k)}`.slice(0, MAX_LEN))}>
                {t(k)}
              </button>
            ))}
          </div>
        )}
        {!game && emoji && (
          <div className="achat-emoji">
            {QUICK.map((e) => (
              <button key={e} type="button" onMouseDown={keep} onClick={() => setText((s) => (s + e).slice(0, MAX_LEN))}>
                {e}
              </button>
            ))}
          </div>
        )}
        {canWrite && blocked && (
          <div key={shake} className="achat-blocked" role="alert">
            <LuTriangleAlert className="achat-blocked-ico" aria-hidden="true" />
            <span>
              <b>{t('achat.blocked')}</b> {blocked}
            </span>
          </div>
        )}
        {canWrite ? (
          <form
            className={`achat-input ${blocked ? 'is-blocked' : ''}`}
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <button type="button" className="achat-emoji-btn" onMouseDown={keep} onClick={() => {
                if (!game) return setEmoji((v) => !v);
                setKbPage(kbOpen && kbPage === 'emoji' ? 'abc' : 'emoji');
                input.current?.focus();
              }} aria-label="Emoji">
              {game && kbOpen && kbPage === 'emoji' ? <LuKeyboard /> : <LuSmile />}
            </button>
            <input
              ref={input}
              onFocus={onFocus}
              onBlur={onBlur}
              value={text}
              maxLength={MAX_LEN}
              onChange={(e) => {
                setText(e.target.value);
                if (blocked) setBlocked(null);
              }}
              placeholder={wait > 0 ? t('achat.wait', { n: Math.ceil(wait / 1000) }) : t('achat.placeholder')}
              enterKeyHint="send"
              inputMode={game ? 'none' : 'text'}
              onSelect={lookCaret}
              autoComplete="off"
            />
            {!game && typing && (
              <button type="button" className="achat-emoji-btn" onMouseDown={keep} onClick={() => switchKeyboard(true)} aria-label={t('gk.game')}>
                <LuKeyboard />
              </button>
            )}
            <button type="submit" className="achat-send" onMouseDown={keep} disabled={!canSend} aria-label={editing ? t('common.save') : t('achat.send')}>
              {editing ? <LuCheck /> : wait > 0 ? <span className="achat-send-n">{Math.ceil(wait / 1000)}</span> : <LuSend />}
            </button>
          </form>
        ) : (
          <div className="achat-input achat-input-off">{t('achat.signIn')}</div>
        )}
      </div>

      {canWrite && game && (
        <GameKeyboard
          open={kbOpen}
          page={kbPage}
          setPage={setKbPage}
          capital={capital}
          canSend={canSend}
          saving={!!editing}
          phrases={QUICK_TEXT.map((k) => t(k))}
          onText={(x) => edit((v, from, to) => insertAt(v, from, to, x, MAX_LEN))}
          onPhrase={(x) => edit((v, from, to) => insertAt(v, from, to, from > 0 && v[from - 1] !== ' ' ? ` ${x}` : x, MAX_LEN))}
          onBack={() => edit(eraseAt)}
          onSend={send}
          onPhone={() => switchKeyboard(false)}
          onHide={() => input.current?.blur()}
        />
      )}
    </div>
  );
}
