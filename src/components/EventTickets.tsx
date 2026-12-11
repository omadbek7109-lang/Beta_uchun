import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { LuClock, LuPlus, LuShoppingCart, LuX } from 'react-icons/lu';
import { useI18n } from '../i18n/index.tsx';
import { TICKET_PACKS, TRIVIA_UNLOCK, buyPack, unlockTrivia, useTickets, type TicketPack } from '../services/eventTickets.ts';
import { haptic } from '../services/telegram.ts';
import { useToast } from './Toast.tsx';

const som = (n: number) => `${n.toLocaleString('ru-RU').replace(/ /g, ' ')} so'm`;

export function TicketIcon({ size = 22 }: { size?: number }) {
  return <img className="tk-ico" src="event/ticket.webp" alt="" width={size} height={Math.round(size * 0.78)} aria-hidden="true" />;
}

/** "🎟 100 +" counter — tap opens the ticket shop */
export function TicketPill({ onClick }: { onClick: () => void }) {
  const { t } = useI18n();
  const n = useTickets();
  return (
    <button type="button" className="tk-pill" onClick={onClick} aria-label={t('tk.buy')}>
      <TicketIcon size={28} />
      <b>{n}</b>
      <span className="tk-pill-plus" aria-hidden="true">
        <LuPlus />
      </span>
    </button>
  );
}

/** full-screen dimmed layer, rendered on <body> so it sits above the header and the bottom bar */
export function Overlay({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return createPortal(
    <div className="tk-over" onClick={onClose}>
      {children}
    </div>,
    document.body,
  );
}

function useEsc(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
}

/** two ways to pay: Stars (automatic) or card via @dameo_moderator. Beta: test payment, adds right away. */
function PayStep({ title, onPaid, onBack }: { title: string; onPaid: () => void; onBack: () => void }) {
  const { t } = useI18n();
  return (
    <div className="tk-pay">
      <p className="tk-pay-title">{title}</p>
      <button type="button" className="tk-pay-btn" onClick={onPaid}>
        ⭐ {t('tk.payStars')}
      </button>
      <button type="button" className="tk-pay-btn tk-pay-card" onClick={onPaid}>
        💳 {t('tk.payCard')}
        <small>@dameo_moderator</small>
      </button>
      <p className="tk-beta">{t('tk.betaPay')}</p>
      <button type="button" className="tk-later" onClick={onBack}>
        {t('tk.back')}
      </button>
    </div>
  );
}

/** ticket shop: 50 / 100 / 250 packs */
export function TicketShop({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { toast } = useToast();
  const n = useTickets();
  const [pick, setPick] = useState<TicketPack | null>(null);
  useEsc(open, onClose);
  useEffect(() => {
    if (!open) setPick(null);
  }, [open]);
  if (!open) return null;
  const paid = () => {
    if (!pick) return;
    buyPack(pick.id);
    haptic('win');
    toast('success', t('tk.added', { n: pick.tickets }));
    setPick(null);
    onClose();
  };
  return (
    <Overlay onClose={onClose}>
      <div className="tk-sheet" role="dialog" aria-modal="true" aria-label={t('tk.shopTitle')} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="tk-x" onClick={onClose} aria-label={t('common.close')}>
          <LuX />
        </button>
        <div className="tk-sheet-head">
          <h2>{t('tk.shopTitle')}</h2>
          <span className="tk-have">
            <TicketIcon /> {t('tk.have', { n })}
          </span>
        </div>
        {pick ? (
          <PayStep title={t('tk.packLine', { n: pick.tickets, p: som(pick.som), s: pick.stars })} onPaid={paid} onBack={() => setPick(null)} />
        ) : (
          <>
            <p className="tk-sub">{t('tk.shopSub')}</p>
            <div className="tk-packs">
              {TICKET_PACKS.map((p) => (
                <button key={p.id} type="button" className={`tk-pack ${p.best ? 'is-best' : ''} ${p.main ? 'is-main' : ''}`} onClick={() => setPick(p)}>
                  {p.best && <span className="tk-ribbon">👑 {t('tk.best')}</span>}
                  <b className="tk-pack-n">{p.tickets}</b>
                  <span className="tk-pack-l">{t('tk.tickets')}</span>
                  <img src={`event/pack-${p.tickets}.webp`} alt="" aria-hidden="true" />
                  <span className="tk-price">{som(p.som)}</span>
                  <small className="tk-stars">⭐ {p.stars}</small>
                </button>
              ))}
            </div>
            <p className="tk-info">ℹ️ {t('tk.info')}</p>
          </>
        )}
      </div>
    </Overlay>
  );
}

/** "Chiptalar tugadi!" — shown when a mode costs more than the player has */
export function OutOfTickets({ open, onClose, onShop }: { open: boolean; onClose: () => void; onShop: () => void }) {
  const { t } = useI18n();
  useEsc(open, onClose);
  if (!open) return null;
  return (
    <Overlay onClose={onClose}>
      <div className="tk-out" role="dialog" aria-modal="true" aria-label={t('tk.outTitle')} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="tk-x" onClick={onClose} aria-label={t('common.close')}>
          <LuX />
        </button>
        <img className="tk-out-art" src="event/ticket.webp" alt="" aria-hidden="true" />
        <h2 className="tk-out-title">{t('tk.outTitle')}</h2>
        <div className="tk-out-offer">
          <img src="event/pack-100.webp" alt="" aria-hidden="true" />
          <span>
            {t('tk.outOffer1')}
            <br />
            {t('tk.outOffer2')} <b>{som(5_900)}</b>
          </span>
        </div>
        <button type="button" className="tk-buy" onClick={onShop}>
          <LuShoppingCart /> {t('tk.buyNow')}
        </button>
        <button type="button" className="tk-later" onClick={onClose}>
          <LuClock /> {t('tk.later')}
        </button>
      </div>
    </Overlay>
  );
}

/** "Meni qanchalar bilasan?": the free game is used — one-time unlock for unlimited play */
export function TriviaUnlock({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [pay, setPay] = useState(false);
  useEsc(open, onClose);
  useEffect(() => {
    if (!open) setPay(false);
  }, [open]);
  if (!open) return null;
  return (
    <Overlay onClose={onClose}>
      <div className="tk-out" role="dialog" aria-modal="true" aria-label={t('tk.unlockTitle')} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="tk-x" onClick={onClose} aria-label={t('common.close')}>
          <LuX />
        </button>
        <img className="tk-out-art tk-out-mode" src="event/m-trivia.webp" alt="" aria-hidden="true" />
        <h2 className="tk-out-title">{t('tk.unlockTitle')}</h2>
        {pay ? (
          <PayStep
            title={t('tk.unlockLine', { p: som(TRIVIA_UNLOCK.som), s: TRIVIA_UNLOCK.stars })}
            onPaid={() => {
              unlockTrivia();
              haptic('win');
              toast('success', t('tk.unlocked'));
              onDone();
            }}
            onBack={() => setPay(false)}
          />
        ) : (
          <>
            <p className="tk-out-text">{t('tk.unlockText')}</p>
            <button type="button" className="tk-buy" onClick={() => setPay(true)}>
              🔓 {t('tk.unlockBtn', { p: som(TRIVIA_UNLOCK.som) })}
            </button>
            <button type="button" className="tk-later" onClick={onClose}>
              <LuClock /> {t('tk.later')}
            </button>
          </>
        )}
      </div>
    </Overlay>
  );
}
