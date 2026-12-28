import { WeekKing } from '../components/WeekKing.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LuCornerUpLeft, LuInfo, LuEllipsisVertical, LuSend, LuSmile, LuSwords, LuTriangleAlert, LuTrophy, LuX } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { BadgeArt, PassFrame, useWorn } from '../components/PassArt.tsx';
import { useToast } from '../components/Toast.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { isBlockedText } from '../services/chatFilter.ts';
import { haptic } from '../services/telegram.ts';
import { levelOf } from '../services/levels.ts';
import {
  MAX_LEN, SLOW_MS, hasCardNumber, hasLink, loadMessages, onlineCount, reportMessage, reportedIds, sampleBadge, sampleFrame, sampleMessage, saveMessages,
  type ArenaMsg,
} from '../services/arenaChat.ts';

const QUICK = ['👋', '🔥', '😎', '😅', '🤝', '❄️', '🎁', '💪'];
const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function ArenaChat() {
  const { me, signedIn } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const myWorn = useWorn(me?.id ?? null, !!me);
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
  useEffect(() => {
    const el = list.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [msgs.length]);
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

      {!rules && (
        <div className="achat-notice">
          <LuInfo aria-hidden="true" />
          <span>{t('achat.notice')}</span>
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
        {shown.map((m) => {
          if (m.kind === 'system')
            return (
              <div key={m.id} className="achat-sys">
                <LuTrophy aria-hidden="true" /> {t('achat.dayWinner', { name: m.body })}
              </div>
            );
          const mine = !!me && m.userId === me.id;
          const lv = levelOf(m.rating).level;
          const frame = mine ? myWorn.frame : m.userId ? sampleFrame(m.userId) : null;
          const badge = mine ? myWorn.badge : m.userId ? sampleBadge(m.userId) : null;
          if (mine)
            return (
              <div key={m.id} className="achat-row achat-mine">
                <span className="achat-time">{hhmm(m.at)}</span>
                <div className="achat-bubble achat-bubble-mine">
                  {m.replyTo && (
                    <span className="achat-quote">
                      <b>{m.replyTo.name}</b> {m.replyTo.body}
                    </span>
                  )}
                  {m.body}
                </div>
              </div>
            );
          return (
            <div key={m.id} className={`achat-row ${menu === m.id ? 'achat-row-menu' : ''}`}>
              <button className="achat-av" onClick={() => m.userId && navigate(`/profile/${m.userId}`)} aria-label={m.name}>
                <PassFrame id={frame} size={34}>
                  <Avatar name={m.name} seed={m.avatar} size={34} />
                </PassFrame>
              </button>
              <div className="achat-main">
                <div className="achat-meta">
                  <span className="achat-name">{m.name}</span>
                  <WeekKing userId={m.userId} />
                  <span className="achat-lv">LV {lv}</span>
                  {badge && <BadgeArt id={badge} size={18} />}
                  <span className="achat-time">{hhmm(m.at)}</span>
                </div>
                <div className="achat-bubble-wrap">
                  <div
                    className="achat-bubble"
                    onContextMenu={(e: { preventDefault: () => void; currentTarget: Element }) => {
                      e.preventDefault();
                      setMenu(m.id, e.currentTarget);
                    }}
                  >
                    {m.body}
                  </div>
                  <button
                    className="achat-more"
                    aria-label={t('achat.actions')}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenu(menu === m.id ? null : m.id, e.currentTarget.parentElement);
                    }}
                  >
                    <LuEllipsisVertical />
                  </button>
                  {menu === m.id && (
                    <div className={`achat-menu ${menuUp ? 'achat-menu-up' : ''}`} role="menu" onClick={(e) => e.stopPropagation()}>
                      <button
                        role="menuitem"
                        onClick={() => {
                          setReply(m);
                          setMenu(null);
                          input.current?.focus();
                        }}
                      >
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
          );
        })}
      </div>

      <div className="achat-compose">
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
