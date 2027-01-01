/**
 * 🖼 Ready-made profile pictures (the owner's art, public/ava): sold for Telegram Stars or DAMEO Coins, worn at once.
 * A worn one is stored in profile.avatar as "ava:<id>". The couple set sells two pictures together, cheaper than apart.
 *
 * BETA: owned pictures live on this device, no Stars are charged.
 * Main DAMEO: prices and ownership must be checked on the server, and it must refuse "ava:<id>" for a player who does not own it.
 */
import { demoWalletApply } from './demoWallet.ts';
import { readJSON, writeJSON } from './localStore.ts';

export interface AvatarPic {
  id: string;
  uz: string;
  en: string;
}
export interface AvatarOffer {
  /** what is bought: one picture, or both of a couple set */
  id: string;
  pics: string[];
  uz: string;
  en: string;
  stars: number;
  coins: number;
}

/** the same prices as a fair board or frame (owner, 19 Dec 2026) */
const ONE = { stars: 20, coins: 6000 };

export const AVATAR_PICS: AvatarPic[] = [
  { id: 'boss', uz: 'Qizil damka', en: 'Red King' },
  { id: 'shade', uz: "Ko'k nigoh", en: 'Blue Gaze' },
  { id: 'snow', uz: 'Qor malikasi', en: 'Snow Queen' },
  { id: 'fire', uz: 'Olov shahzodasi', en: 'Prince of Fire' },
  { id: 'ice', uz: 'Muz malikasi', en: 'Princess of Ice' },
];
export const COUPLES: AvatarOffer[] = [{ id: 'pair-ice-fire', pics: ['fire', 'ice'], uz: 'Muz va Olov', en: 'Ice and Fire', stars: 35, coins: 10000 }];
export const SINGLES: AvatarOffer[] = AVATAR_PICS.map((p) => ({ id: p.id, pics: [p.id], uz: p.uz, en: p.en, ...ONE }));
export const avatarOffer = (id: string) => [...COUPLES, ...SINGLES].find((o) => o.id === id);

const PREFIX = 'ava:';
export const avatarSeed = (id: string) => PREFIX + id;
/** "ava:<id>" → id, if it is a picture we have */
export function avatarIdOf(seed: string | undefined | null): string | null {
  if (!seed?.startsWith(PREFIX)) return null;
  const id = seed.slice(PREFIX.length);
  return AVATAR_PICS.some((p) => p.id === id) ? id : null;
}
/** the picture's file; small places (lists, chat) get the 7 KB copy */
export const avatarImg = (id: string, small = false) => `ava/${id}${small ? '-s' : ''}.webp`;

const KEY = 'dameobeta.avatars.v1';
interface State {
  owned: string[];
  /** the player's own look before the first bought picture, so it can be put back */
  own: string | null;
}
const load = (): State => ({ owned: [], own: null, ...readJSON<Partial<State>>(KEY, {}) });

export const ownedAvatars = (): string[] => load().owned.filter((id) => AVATAR_PICS.some((p) => p.id === id));
export const ownLook = (): string | null => load().own;
export function rememberOwnLook(seed: string): void {
  if (!avatarIdOf(seed)) writeJSON(KEY, { ...load(), own: seed });
}

export type BuyError = 'unknown' | 'owned' | 'funds';
/** Buys an offer. `key` is one purchase attempt: a repeated tap is never charged twice. */
export function buyAvatar(offerId: string, pay: 'stars' | 'coins', key: string): { ok: true; pics: string[] } | { ok: false; error: BuyError } {
  const o = avatarOffer(offerId);
  if (!o) return { ok: false, error: 'unknown' };
  const s = load();
  if (o.pics.every((p) => s.owned.includes(p))) return { ok: false, error: 'owned' };
  if (pay === 'coins') {
    try {
      demoWalletApply(-o.coins, 'purchase', 'avatar', o.id, o.en, `ava:${key}`);
    } catch {
      return { ok: false, error: 'funds' };
    }
  }
  writeJSON(KEY, { ...s, owned: [...new Set([...s.owned, ...o.pics])] });
  return { ok: true, pics: o.pics };
}
