import { useRef, useState } from 'react';
import { LuArrowLeft, LuCheck } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { Modal } from '../components/Modal.tsx';
import { PassFrame } from '../components/PassArt.tsx';
import { CoinBadge } from '../components/ShopParts.tsx';
import { useToast } from '../components/Toast.tsx';
import { useCosmetics } from '../cosmetics/CosmeticsProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { AVATAR_PICS, avatarImg, avatarSeed, buyAvatar, COUPLES, ownedAvatars, ownLook, rememberOwnLook, SINGLES, type AvatarOffer } from '../services/avatars.ts';
import { demoPass } from '../services/pass/demo.ts';
import { coins, newKey } from '../services/shop.ts';
import { haptic } from '../services/telegram.ts';

/** 🖼 #/avatar — ready-made profile pictures: the couple set on top, then singles, then what the player has. */
export function Avatars() {
  const { t, lang } = useI18n();
  const { me, updateProfile } = useAuth();
  const { toast } = useToast();
  const cos = useCosmetics();
  const [owned, setOwned] = useState(ownedAvatars);
  const [view, setView] = useState<AvatarOffer | null>(null);
  const [side, setSide] = useState(0); // which picture of a couple is shown in the round preview
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());
  if (!me) return null;

  const name = (o: { uz: string; en: string }) => (lang === 'en' ? o.en : o.uz);
  const has = (o: AvatarOffer) => o.pics.every((p) => owned.includes(p));
  const frame = demoPass().equipped.frame ?? null;
  const own = ownLook() ?? me.avatar;
  const open = (o: AvatarOffer) => {
    key.current = newKey();
    setSide(0);
    setView(o);
  };

  const wear = async (seed: string) => {
    rememberOwnLook(me.avatar);
    await updateProfile({ avatar: seed });
    haptic('win');
    toast('success', t('ava.worn'));
  };
  const buy = async (o: AvatarOffer, pay: 'stars' | 'coins') => {
    if (busy) return;
    setBusy(true);
    try {
      const r = buyAvatar(o.id, pay, key.current);
      if (!r.ok) {
        toast('error', t(r.error === 'funds' ? 'ava.noCoins' : 'ava.have'));
        return;
      }
      setOwned(ownedAvatars());
      await cos?.refreshWallet();
      // what is bought is worn at once: of a couple, the half the player is looking at
      await wear(avatarSeed(r.pics[side] ?? r.pics[0]));
      setView(null);
    } finally {
      setBusy(false);
    }
  };

  const mine: Array<{ seed: string; label: string }> = [{ seed: own, label: t('ava.own') }, ...AVATAR_PICS.filter((p) => owned.includes(p.id)).map((p) => ({ seed: avatarSeed(p.id), label: name(p) }))];

  return (
    <div className="page page-ava">
      <div className="ava-head">
        <button type="button" className="icon-btn" onClick={() => navigate('/profile')} aria-label={t('game.back')}>
          <LuArrowLeft />
        </button>
        <h1 className="h1">{t('ava.title')}</h1>
        <CoinBadge value={cos?.balance ?? null} to="/wallet" />
      </div>

      {COUPLES.map((o) => (
        <button key={o.id} type="button" className="ava-pair" onClick={() => open(o)}>
          <span className="ava-pair-art">
            {o.pics.map((p) => (
              <img key={p} src={avatarImg(p)} alt="" />
            ))}
          </span>
          <span className="ava-pair-foot">
            <span>
              <b>{name(o)}</b>
              <small>{t('ava.pairSub')}</small>
            </span>
            {has(o) ? (
              <span className="ava-have">
                <LuCheck /> {t('ava.have')}
              </span>
            ) : (
              <span className="ava-price">⭐ {o.stars}</span>
            )}
          </span>
        </button>
      ))}

      <div className="ava-grid">
        {SINGLES.map((o) => (
          <button key={o.id} type="button" className="ava-card" onClick={() => open(o)}>
            <img src={avatarImg(o.id)} alt="" loading="lazy" />
            <span className="ava-card-foot">
              <b>{name(o)}</b>
              {me.avatar === avatarSeed(o.id) ? <LuCheck className="ava-on" aria-label={t('ava.worn')} /> : has(o) ? <small>{t('ava.have')}</small> : <span className="ava-price">⭐ {o.stars}</span>}
            </span>
          </button>
        ))}
      </div>

      <h2 className="ava-h2">{t('ava.mine')}</h2>
      <div className="ava-mine">
        {mine.map((m) => (
          <button key={m.seed} type="button" className={m.seed === me.avatar ? 'is-on' : ''} onClick={() => m.seed !== me.avatar && void wear(m.seed)} aria-pressed={m.seed === me.avatar}>
            <Avatar name={me.username} seed={m.seed} size={64} frame={null} />
            <span>{m.label}</span>
          </button>
        ))}
      </div>

      <Modal open={!!view} onClose={() => !busy && setView(null)} title={view ? name(view) : ''}>
        {view && (
          <div className="ava-buy">
            <div className={`ava-buy-art ${view.pics.length > 1 ? 'is-pair' : ''}`}>
              {view.pics.map((p, i) => (
                <button key={p} type="button" className={view.pics.length > 1 && i === side ? 'is-on' : ''} onClick={() => setSide(i)} aria-label={name(AVATAR_PICS.find((x) => x.id === p)!)}>
                  <img src={avatarImg(p)} alt="" />
                </button>
              ))}
            </div>
            <div className="ava-look">
              <PassFrame id={frame} size={56}>
                <Avatar name={me.username} seed={avatarSeed(view.pics[side])} size={56} frame={null} />
              </PassFrame>
              <span>
                <b>{me.username}</b>
                <small>{t(view.pics.length > 1 ? 'ava.lookPair' : 'ava.look')}</small>
              </span>
            </div>
            {has(view) ? (
              <button className="btn btn-primary btn-block" disabled={me.avatar === avatarSeed(view.pics[side])} onClick={() => void wear(avatarSeed(view.pics[side])).then(() => setView(null))}>
                {t(me.avatar === avatarSeed(view.pics[side]) ? 'ava.isWorn' : 'ava.wear')}
              </button>
            ) : (
              <>
                <button className="btn btn-primary btn-block" disabled={busy} onClick={() => void buy(view, 'stars')}>
                  ⭐ {t('fair.payStars', { stars: view.stars })}
                </button>
                <button className="btn btn-secondary btn-block" disabled={busy || (cos?.balance ?? 0) < view.coins} onClick={() => void buy(view, 'coins')}>
                  🪙 {t('fair.payCoins', { price: coins(view.coins) })}
                </button>
                <p className="muted small">{t('fair.betaStars')}</p>
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
