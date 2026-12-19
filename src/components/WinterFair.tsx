import { useEffect, useState } from 'react';
import { LuBot, LuBox, LuCheck, LuClock, LuLock } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useCosmetics } from '../cosmetics/CosmeticsProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { backendConfigured } from '../services/config.ts';
import { demoWalletApply } from '../services/demoWallet.ts';
import { navigate } from '../router.tsx';
import { demoBuyStars } from '../services/demoShop.ts';
import { countdown, FAIR, FAIR_ITEMS, FAIR_OFFERS, FAIR_PIECE_ITEMS, fairEndsAt, fairState, fairTest, fairTryBoard, setFairTest, type FairOffer, type FairTest } from '../services/fair.ts';
import { equipCosmetic, getPass, PASS_EVENT } from '../services/pass/index.ts';
import { demoGrantFrame } from '../services/pass/demo.ts';
import { coins, equipItem, newKey, shopBuy, shopCatalog } from '../services/shop.ts';
import { SbError } from '../services/supabase.ts';
import { haptic } from '../services/telegram.ts';
import { FairFrame3D } from './FairFrame3D.tsx';
import { FairStone3D } from './FairStone3D.tsx';
import { Modal } from './Modal.tsx';
import { useToast } from './Toast.tsx';

/** both prices of an item: Stars first, coins as the dearer way */
function FairPrice({ o }: { o: FairOffer }) {
  return (
    <span className="fair-prices">
      <strong className="fair-stars">⭐ {o.stars}</strong>
      <span className="fair-coins">🪙 {coins(o.price)}</span>
    </span>
  );
}

interface Mine {
  owned: Set<string>; // `${kind}:${id}`
  board: string | null;
  piece: string | null;
  frame: string | null;
}
async function loadMine(): Promise<Mine> {
  const [cat, pass] = await Promise.all([shopCatalog(), getPass().catch(() => null)]);
  const owned = new Set<string>();
  for (const i of cat.items) if (i.collection === 'fair' && i.owned) owned.add(`${i.slot}:${i.slug}`);
  for (const o of pass?.owned ?? []) if (o.kind === 'frame') owned.add(`frame:${o.id}`);
  return { owned, board: cat.equipped?.board ?? null, piece: cat.equipped?.piece ?? null, frame: pass?.equipped?.frame ?? null };
}

/** ❄️ Qishki yarmarka — the Shop tab: 3 days only, then the items are never sold again. */
export function WinterFair({ onChanged }: { onChanged: () => void | Promise<void> }) {
  const { t, lang } = useI18n();
  const { toast } = useToast();
  const { signedIn } = useAuth();
  const cos = useCosmetics();
  const [now, setNow] = useState(Date.now());
  const [mine, setMine] = useState<Mine | null>(null);
  const [pick, setPick] = useState<FairOffer | null>(null);
  const [view, setView] = useState<FairOffer | null>(null);
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<FairTest>(fairTest());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const refresh = () => void loadMine().then(setMine).catch(() => undefined);
  useEffect(() => {
    refresh();
    window.addEventListener(PASS_EVENT, refresh);
    return () => window.removeEventListener(PASS_EVENT, refresh);
  }, [signedIn]);

  const state = fairState(now);
  const open = state === 'open';
  const name = (o: FairOffer) => (lang === 'uz' ? o.name_uz : o.name_en);
  const has = (o: FairOffer) => !!mine?.owned.has(`${o.kind}:${o.id}`);
  const worn = (o: FairOffer) => mine?.[o.kind] === o.id;

  const buy = async (o: FairOffer, pay: 'stars' | 'coins') => {
    setBusy(true);
    try {
      if (fairState() !== 'open') throw new SbError('fair closed', 409);
      if (pay === 'stars') {
        // beta: no Stars are charged; main DAMEO: a Telegram Stars invoice, the server hands the item over
        if (backendConfigured) throw new SbError('server needed', 501);
        if (o.kind === 'frame') demoGrantFrame(o.id);
        else await demoBuyStars(o.id);
      } else if (o.kind !== 'frame') {
        await shopBuy(o.id, newKey());
      } else {
        // beta: test coins on this device; main DAMEO: a server frame_buy that checks the fair window
        if (backendConfigured) throw new SbError('server needed', 501);
        try {
          demoWalletApply(-o.price, 'purchase', 'fair', o.id, o.name_en, `fair:${o.id}`);
        } catch {
          throw new SbError('insufficient funds', 402);
        }
        demoGrantFrame(o.id);
      }
      haptic('win');
      toast('success', t('fair.bought', { name: name(o) }));
      setPick(null);
      await onChanged();
      await cos?.refreshWallet();
      refresh();
    } catch (e) {
      const st = e instanceof SbError ? e.status : 0;
      const msg = String((e as Error)?.message ?? '');
      toast('error', st === 402 || msg.includes('insufficient') ? t('fair.noCoins') : msg.includes('fair closed') ? t('fair.closedErr') : t('fair.failed'));
    } finally {
      setBusy(false);
    }
  };
  const wear = async (o: FairOffer) => {
    const off = worn(o);
    if (o.kind !== 'frame') {
      const ok = await equipItem(o.kind, off ? null : o.id).then(() => true).catch(() => false);
      const item = [...FAIR_ITEMS, ...FAIR_PIECE_ITEMS].find((i) => i.slug === o.id);
      // games read the worn skin from the cosmetics context: update it at once
      if (ok) cos?.setEquipped(o.kind, off || !item ? null : { slug: item.slug, style: item.style });
    }
    else await equipCosmetic('frame', off ? null : o.id).catch(() => undefined);
    haptic('move');
    await onChanged();
    refresh();
  };

  const card = (o: FairOffer) => {
    const own = has(o);
    return (
      <article key={`${o.kind}:${o.id}`} className={`fair-card fair-${o.rarity} ${own ? 'is-mine' : ''} ${!open && !own ? 'is-closed' : ''}`}>
        {o.kind === 'frame' ? (
          <button className="fair-art fair-art-frame" onClick={() => setView(o)} aria-label={`${name(o)}: ${t('fair.view')}`}>
            <img src={o.image} alt="" loading="lazy" />
            {!own && <span className="fair-only">{t('fair.only')}</span>}
            <span className="fair-3d">
              <LuBox /> 3D
            </span>
          </button>
        ) : (
          <div className={`fair-art fair-art-${o.kind}`}>
            <img src={o.image} alt="" loading="lazy" />
            {!own && <span className="fair-only">{t('fair.only')}</span>}
          </div>
        )}
        <h3 className="fair-name">{name(o)}</h3>
        {own ? (
          <>
            <span className="fair-mine">
              <LuCheck /> {t('fair.owned')}
            </span>
            <button className={`btn btn-sm btn-block ${worn(o) ? 'btn-secondary' : 'btn-primary'}`} onClick={() => void wear(o)}>
              {worn(o) ? t('fair.worn') : t('fair.wear')}
            </button>
          </>
        ) : (
          <>
            <FairPrice o={o} />
            <button className="btn btn-sm btn-block btn-primary" disabled={!open || !signedIn} onClick={() => setPick(o)}>
              {open ? t('fair.buy') : <><LuLock /> {t('fair.testClosed')}</>}
            </button>
          </>
        )}
      </article>
    );
  };

  const setBoard = (o: FairOffer) => (o.kind === 'piece' ? FAIR_OFFERS.find((b) => b.kind === 'board' && b.id === fairTryBoard(o.id)) : undefined);
  const tryIt = (o: FairOffer) => navigate(`/game?mode=bot&level=easy&try=${o.id}`);
  const pieceCard = (o: FairOffer) => {
    const own = has(o);
    return (
      <article key={o.id} className={`fair-card fair-piece fair-${o.rarity} ${own ? 'is-mine' : ''}`}>
        <button className="fair-art fair-art-piece" onClick={() => setView(o)} aria-label={t('fair.view')}>
          <img src={o.image} alt="" />
          {!own && <span className="fair-only">{t('fair.only')}</span>}
          <span className="fair-3d">
            <LuBox /> {t('fair.view')}
          </span>
        </button>
        <div className="fair-piece-row">
          <h3 className="fair-name">{name(o)}</h3>
          {own ? (
            <span className="fair-mine">
              <LuCheck /> {t('fair.owned')}
            </span>
          ) : (
            <FairPrice o={o} />
          )}
        </div>
        {!own && setBoard(o) && (
          <div className="fair-set">
            <img src={setBoard(o)!.image} alt="" />
            <span>{t('fair.withBoard', { name: name(setBoard(o)!) })}</span>
          </div>
        )}
        <div className="fair-piece-row">
          <button className="btn btn-sm btn-secondary" onClick={() => tryIt(o)}>
            <LuBot /> {t('fair.try')}
          </button>
          {own ? (
            <button className={`btn btn-sm ${worn(o) ? 'btn-secondary' : 'btn-primary'}`} onClick={() => void wear(o)}>
              {worn(o) ? t('fair.worn') : t('fair.wear')}
            </button>
          ) : (
            <button className="btn btn-sm btn-primary" disabled={!open || !signedIn} onClick={() => setPick(o)}>
              {open ? t('fair.buy') : <><LuLock /> {t('fair.testClosed')}</>}
            </button>
          )}
        </div>
      </article>
    );
  };

  const boards = FAIR_OFFERS.filter((o) => o.kind === 'board');
  const frames = FAIR_OFFERS.filter((o) => o.kind === 'frame');
  return (
    <section className="fair" aria-label={t('fair.title')}>
      <div className={`fair-hero ${open ? '' : 'is-off'}`}>
        <h2 className="fair-title">❄️ {open ? t('fair.title') : state === 'soon' ? t('fair.soon') : t('fair.closedTitle')}</h2>
        <p className="fair-sub">{open ? t('fair.sub') : state === 'closed' ? t('fair.closedSub') : t('fair.sub')}</p>
        {state === 'soon' && (
          <div className="fair-timer" role="timer">
            <LuClock aria-hidden="true" /> {t('fair.startsIn')} <b>{countdown(FAIR.start - now, t('fair.day'))}</b>
          </div>
        )}
        {open && (
          <div className="fair-timer" role="timer">
            <LuClock aria-hidden="true" /> {t('fair.endsIn')} <b>{countdown(fairEndsAt(now) - now, t('fair.day'))}</b>
          </div>
        )}
      </div>

      {!backendConfigured && (
        <div className="fair-test">
          <span>{t('fair.test')}</span>
          {(['open', 'closed', null] as FairTest[]).map((v) => (
            <button
              key={String(v)}
              className={`chip-tab ${test === v ? 'chip-tab-on' : ''}`}
              onClick={() => {
                setFairTest(v);
                setTest(v);
              }}
            >
              {v === 'open' ? t('fair.testOpen') : v === 'closed' ? t('fair.testClosed') : t('fair.testReal')}
            </button>
          ))}
        </div>
      )}

      <h3 className="fair-h">{t('fair.pieces')}</h3>
      {FAIR_OFFERS.filter((o) => o.kind === 'piece').map(pieceCard)}
      <h3 className="fair-h">{t('fair.boards')}</h3>
      <div className="fair-grid">{boards.map(card)}</div>
      <h3 className="fair-h">{t('fair.frames')}</h3>
      <div className="fair-grid">{frames.map(card)}</div>

      <Modal open={!!view} onClose={() => setView(null)} title={view ? name(view) : ''} wide>
        {view?.kind === 'frame' && (
          <FairFrame3D id={view.id} image={view.image}>
            {has(view) ? (
              <button className={`btn btn-block ${worn(view) ? 'btn-secondary' : 'btn-primary'}`} onClick={() => void wear(view)}>
                {worn(view) ? t('fair.worn') : t('fair.wear')}
              </button>
            ) : (
              <button
                className="btn btn-primary btn-block"
                disabled={!open || !signedIn}
                onClick={() => {
                  setPick(view);
                  setView(null);
                }}
              >
                {open ? <>{t('fair.buy')} · {view.stars} ⭐ {t('fair.or')} {coins(view.price)} 🪙</> : <><LuLock /> {t('fair.testClosed')}</>}
              </button>
            )}
          </FairFrame3D>
        )}
        {view?.kind === 'piece' && (
          <FairStone3D slug={view.id}>
            <button className="btn btn-primary btn-block" onClick={() => tryIt(view)}>
              <LuBot /> {t('fair.try')}
            </button>
          </FairStone3D>
        )}
      </Modal>
      <Modal open={!!pick} onClose={() => !busy && setPick(null)} title={t('fair.title')}>
        {pick && (
          <div className="fair-confirm">
            <div className={`fair-art fair-art-${pick.kind}`}>
              <img src={pick.image} alt="" />
            </div>
            <p>{t('fair.choose', { name: name(pick) })}</p>
            {setBoard(pick) && (
              <div className="fair-set">
                <img src={setBoard(pick)!.image} alt="" />
                <span>{t('fair.withBoard', { name: name(setBoard(pick)!) })}</span>
              </div>
            )}
            {!backendConfigured && <p className="muted small">{t('fair.betaStars')}</p>}
            <button className="btn btn-primary btn-block" disabled={busy} onClick={() => void buy(pick, 'stars')}>
              ⭐ {t('fair.payStars', { stars: pick.stars })}
            </button>
            <button className="btn btn-secondary btn-block" disabled={busy} onClick={() => void buy(pick, 'coins')}>
              🪙 {t('fair.payCoins', { price: coins(pick.price) })}
            </button>
          </div>
        )}
      </Modal>
    </section>
  );
}
