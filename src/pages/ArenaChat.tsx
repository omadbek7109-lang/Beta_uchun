import { WeekKing } from '../components/WeekKing.tsx';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { LuChevronDown, LuCornerUpLeft, LuInfo, LuSend, LuSmile, LuSwords, LuTriangleAlert, LuTrophy, LuX } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { BadgeArt, PassFrame } from '../components/PassArt.tsx';
import { useToast } from '../components/Toast.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { isBlockedText } from '../services/chatFilter.ts';
import { readString, writeString } from '../services/localStore.ts';
import { haptic } from '../services/telegram.ts';
import { levelOf } from '../services/levels.ts';
import {
  MAX_LEN, SLOW_MS, hasCardNumber, hasLink, loadMessages, onlineCount, reportMessage, reportedIds, sampleBadge, sampleFrame, sampleMessage, saveMessages,
  type ArenaMsg,
} from '../services/arenaChat.ts';

const QUICK = ['👋', '🔥', '😎', '😅', '🤝', '❄️', '🎁', '💪'];
const QUICK_TEXT = ['achat.q1', 'achat.q2', 'achat.q3', 'achat.q4'] as const;
const NOTICE_KEY = 'dameo.achat.noticeSeen';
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

  // sample players write now and then while the chat is open and visible
  useEffect(() => {
    let id = 0;
    const tick = () => {
      id = window.setTimeout(() => {
        if (document.visibilityState === 'visible') setMsgs((l) => saveMessages([...l, sampleMessage()]));
        tick();
      }, 9_000 + Math.random() * 11_000);
    };
    tick();
    return () => window.clearTimeout(id);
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

  // typing mode: while the keyboard is open the tab bar, the title and the notice step aside and the input
  // sits right above the keyboard (Android shrinks the page; iOS / Telegram only the visual viewport → --kb)
  const [typing, setTyping] = useState(false);
  const blurT = useRef(0);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('achat-typing', typing);
    const vv = window.visualViewport;
    const fit = () => {
      const kb = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      root.style.setProperty('--kb', `${Math.round(kb)}px`);
      if (list.current && atBottom.current) requestAnimationFrame(() => list.current && (list.current.scrollTop = list.current.scrollHeight));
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
    setTyping(true);
  };
  const onBlur = () => {
    window.clearTimeout(blurT.current);
    blurT.current = window.setTimeout(() => setTyping(false), 180);
  };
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

  const send = () => {
    const body = text.trim();
    if (!body || !me) return;
    if (Date.now() - lastSent.current < SLOW_MS) {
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

  const shown = msgs.filter((m) => !hidden.has(m.id));
  const canWrite = signedIn && !!me;

  return (
    <div className="page page-achat">
      <div className="achat-head">
        <h1 className="achat-title">{t('achat.title')}</h1>
        <span className="achat-online">
          <span className="dot dot-on" /> {t('achat.online', { n: online })}
        </span>
        <button className="icon-btn achat-info" onClick={() => setRules((v) => !v)} aria-label={t('achat.rulesTitle')} aria-expanded={rules}>
          <LuInfo />
        </button>
      </div>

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
        {shown.map((m, i) => {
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
          const time = <time className="achat-in-time">{hhmm(m.at)}</time>;
          if (mine)
            return (
              <Fragment key={m.id}>
                {day}
                <div className={`achat-row achat-mine ${more ? 'is-more' : ''}`}>
                  <div className="achat-bubble achat-bubble-mine">
                    {quote}
                    {m.body}
                    {time}
                  </div>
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
        })}
      </div>

      <div className="achat-compose">
        {behind !== null && (
          <button type="button" className="achat-down" onMouseDown={keep} onClick={toNewest} aria-label={t('achat.toNew')}>
            {behind > 0 && <b>{behind > 99 ? '99+' : behind}</b>}
            <LuChevronDown aria-hidden="true" />
          </button>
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
        {emoji && (
          <div className="achat-quick">
            {QUICK_TEXT.map((k) => (
              <button key={k} type="button" onMouseDown={keep} onClick={() => setText((s) => `${s}${s && !s.endsWith(' ') ? ' ' : ''}${t(k)}`.slice(0, MAX_LEN))}>
                {t(k)}
              </button>
            ))}
          </div>
        )}
        {emoji && (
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
            <button type="button" className="achat-emoji-btn" onMouseDown={keep} onClick={() => setEmoji((v) => !v)} aria-label="Emoji">
              <LuSmile />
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
            />
            <button type="submit" className="achat-send" onMouseDown={keep} disabled={!text.trim() || wait > 0} aria-label={t('achat.send')}>
              {wait > 0 ? <span className="achat-send-n">{Math.ceil(wait / 1000)}</span> : <LuSend />}
            </button>
          </form>
        ) : (
          <div className="achat-input achat-input-off">{t('achat.signIn')}</div>
        )}
      </div>
    </div>
  );
}
