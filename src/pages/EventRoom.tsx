import { weekTitle } from '../services/eventWeek.ts';
import { useEffect, useMemo, useState } from 'react';
import { LuArrowLeft, LuCopy, LuSend, LuWifiOff } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { OutOfTickets, TicketIcon, TicketShop } from '../components/EventTickets.tsx';
import { useToast } from '../components/Toast.tsx';
import { useI18n, type TKey } from '../i18n/index.tsx';
import { navigate, useRoute } from '../router.tsx';
import { TICKET_COST, canPlay, type TicketMode } from '../services/eventTickets.ts';
import { cleanCode, isRoomCode, newPlayerId, newRoomCode, openRoom, type OnlineCtx, type RoomStatus } from '../services/eventRoom.ts';
import { botUsername, openTelegramUrl } from '../services/telegram.ts';
import { cleanEvery } from '../services/fateWheel.ts';
import { EventGame } from './EventGame.tsx';
import { SeyfGame } from './SeyfGame.tsx';

const ONLINE_MODES: TicketMode[] = ['quiz', 'kings', 'reverse', 'bomb', 'fog', 'trivia', 'choice', 'wheel', 'mine', 'seyf'];
const isMode = (m: string | null): m is TicketMode => !!m && (ONLINE_MODES as string[]).includes(m);
export const MODE_TITLE: Record<TicketMode, TKey> = { quiz: 'ev.quizTitle', kings: 'ev.kingsTitle', reverse: 'ev.reverseTitle', bomb: 'ev.bombTitle', fog: 'ev.fogTitle', trivia: 'tv.title', choice: 'ch.title', wheel: 'wh.title', mine: 'mn.title', seyf: 'sf.title' };

type St = 'wait' | 'notfound' | 'full' | 'noTickets' | 'started';

/**
 * /event/room?mode=quiz  → open a room (host, white) and wait for a friend
 * /event/room?code=K7M2Q → join a friend's room (guest, black)
 * The room's connection lives here, so it stays open while EventGame runs inside.
 */
export function EventRoom() {
  const { t } = useI18n();
  const { me } = useAuth();
  const { toast } = useToast();
  const route = useRoute();
  const qMode = route.query.get('mode');
  const qCode = route.query.get('code');
  const host = !qCode && isMode(qMode);
  const myEvery = cleanEvery(route.query.get('every'));
  const [every, setEvery] = useState<number>(myEvery);
  const [code] = useState(() => (host ? newRoomCode() : cleanCode(qCode ?? '')));
  const myId = useMemo(newPlayerId, []);
  const myName = me?.username ?? t('common.you');
  const [st, setSt] = useState<St>(() => (host && !canPlay(qMode as TicketMode) ? 'noTickets' : 'wait'));
  const [conn, setConn] = useState<RoomStatus>('connecting');
  const [roomMode, setRoomMode] = useState<TicketMode | null>(host ? (qMode as TicketMode) : null);
  const [ctx, setCtx] = useState<{ mode: TicketMode; online: OnlineCtx } | null>(null);
  const [shop, setShop] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!isRoomCode(code) || st === 'noTickets') return;
    const r = openRoom(code);
    const offS = r.onStatus(setConn);
    let started = false;
    let guest: string | null = null;
    let hostMode: TicketMode | null = null;
    const seed = Math.floor(Math.random() * 1e9);
    const hello = () => {
      if (started) return;
      if (host) r.send('host', { mode: qMode, name: myName, hid: myId, every: myEvery });
      else if (hostMode) r.send('join', { gid: myId, name: myName, king: weekTitle().active });
    };
    hello();
    const timer = window.setInterval(hello, 1500);
    const notFound = host ? undefined : window.setTimeout(() => !hostMode && setSt('notfound'), 12_000);
    const off = r.on((ev, p) => {
      if (host) {
        if (ev !== 'join' || typeof p.gid !== 'string') return;
        if (!guest) guest = p.gid;
        if (p.gid !== guest) {
          r.send('full', { gid: p.gid });
          return;
        }
        const name = String(p.name ?? '').slice(0, 32) || '—';
        r.send('start', { gid: guest, seed, mode: qMode, hname: myName, gname: name, every: myEvery, hking: weekTitle().active });
        if (!started) {
          started = true;
          setCtx({ mode: qMode as TicketMode, online: { room: r, me: 'w', oppName: name, oppKing: p.king === true, seed, code, every: myEvery } });
          setSt('started');
        }
        return;
      }
      if (ev === 'host' && !started && isMode(p.mode)) {
        hostMode = p.mode;
        setRoomMode(p.mode);
        setEvery(cleanEvery(p.every));
        if (!canPlay(p.mode)) {
          setSt('noTickets');
          return;
        }
        r.send('join', { gid: myId, name: myName, king: weekTitle().active });
      } else if (ev === 'start' && isMode(p.mode)) {
        if (p.gid !== myId) {
          if (!started) setSt('full');
          return;
        }
        if (!started) {
          started = true;
          setCtx({ mode: p.mode, online: { room: r, me: 'b', oppName: String(p.hname ?? '').slice(0, 32) || '—', oppKing: p.hking === true, seed: Number(p.seed), code, every: cleanEvery(p.every) } });
          setSt('started');
        }
      } else if (ev === 'full' && p.gid === myId && !started) setSt('full');
    });
    return () => {
      off();
      offS();
      window.clearInterval(timer);
      window.clearTimeout(notFound);
      r.send('bye');
      window.setTimeout(() => r.close(), 300);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, retry, st === 'noTickets']);

  if (ctx) return ctx.mode === 'seyf' ? <SeyfGame online={ctx.online} /> : <EventGame mode={ctx.mode} online={ctx.online} />;

  const share = () => {
    const m = roomMode ? t(MODE_TITLE[roomMode]) : '';
    const text = t('rm.shareText', { m, c: code });
    const bot = botUsername();
    const url = `https://t.me/share/url?url=${encodeURIComponent(bot ? `https://t.me/${bot}` : code)}&text=${encodeURIComponent(text)}`;
    if (!openTelegramUrl(url)) window.open(url, '_blank', 'noopener');
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      /* the code is on screen */
    }
    toast('success', t('rm.copied'));
  };

  return (
    <div className="page ev-hub ev-hub2 rm-page">
      <div className="ev-top">
        <button type="button" className="icon-btn" onClick={() => navigate('/event')} aria-label={t('ev.back')}>
          <LuArrowLeft />
        </button>
        <span className="ev-top-title">{t('rm.title')}</span>
        <span />
      </div>

      <section className="rm-card">
        {roomMode && <img className="rm-mode" src={`event/m-${roomMode}.webp`} alt={t(MODE_TITLE[roomMode])} />}
        {!isRoomCode(code) ? (
          <p className="rm-err">{t('rm.badCode')}</p>
        ) : st === 'notfound' ? (
          <>
            <p className="rm-err">{t('rm.notFound')}</p>
            <button type="button" className="tk-later" onClick={() => (setSt('wait'), setRetry((x) => x + 1))}>
              {t('rm.retry')}
            </button>
          </>
        ) : st === 'full' ? (
          <p className="rm-err">{t('rm.full')}</p>
        ) : (
          <>
            <span className="rm-label">{t('rm.code')}</span>
            <b className="rm-code">{code}</b>
            {host ? (
              <>
                <p className="rm-wait">
                  <span className="rm-dots" aria-hidden="true" /> {t('rm.hostWait')}
                </p>
                <p className="rm-hint">{t('rm.hint')}</p>
                <button type="button" className="tk-buy" onClick={share}>
                  <LuSend /> {t('rm.share')}
                </button>
                <button type="button" className="tk-later" onClick={copy}>
                  <LuCopy /> {t('rm.copy')}
                </button>
              </>
            ) : (
              <p className="rm-wait">
                <span className="rm-dots" aria-hidden="true" /> {t('rm.joining')}
              </p>
            )}
            {roomMode === 'wheel' && <p className="rm-pay">🎡 {t('wh.everyN', { n: every })}</p>}
            {roomMode && (
              <p className="rm-pay">
                <TicketIcon /> {t('rm.payNote', { n: TICKET_COST[roomMode] })}
              </p>
            )}
          </>
        )}
        {conn === 'closed' && (
          <p className="rm-conn">
            <LuWifiOff /> {t('rm.conn')}
          </p>
        )}
      </section>
      <p className="ev-note">{t('rm.betaNote')}</p>

      <OutOfTickets open={st === 'noTickets' && !shop} onClose={() => navigate('/event')} onShop={() => setShop(true)} />
      <TicketShop
        open={shop}
        onClose={() => {
          setShop(false);
          if (roomMode && canPlay(roomMode)) setSt('wait');
        }}
      />
    </div>
  );
}
