/**
 * ❄️ Qishki yarmarka (Winter Fair) — a time-limited shop: boards and avatar frames that can be bought ONLY while the
 * fair is open (3 days). After it closes they are never sold again; whoever bought one keeps it forever.
 *
 * BETA: everything runs on the device with TEST coins (demoShop / pass demo). The art is a placeholder (the beta's
 * New Year boards and frames) until the owner sends the fair's own pictures — swap `from` / `image` below.
 * Main DAMEO: the window and prices must live on the server (fair table + checks in shop_buy / frame_buy).
 */
import { NY_ITEMS } from './newYear.ts';
import { readJSON, writeJSON } from './localStore.ts';
import type { ShopItem } from './shop.ts';

const H = 3600_000;
/** 00:00 Tashkent (UTC+5) of a date */
const tashkent = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) - 5 * H;

export const FAIR = {
  id: 'winter-fair-1',
  start: tashkent(2026, 12, 13),
  end: tashkent(2026, 12, 16), // 3 days
};

export type FairKind = 'board' | 'frame';
export interface FairOffer {
  kind: FairKind;
  /** board: shop slug · frame: cosmetic id */
  id: string;
  name_uz: string;
  name_en: string;
  price: number;
  image: string;
  rarity: 'rare' | 'epic' | 'legendary' | 'mythic';
}

/** boards: [placeholder art from, fair slug, name uz, name en, price, rarity] */
const BOARDS: Array<[string, string, string, string, number, FairOffer['rarity']]> = [
  ['ny-aurora-board', 'wf-aurora-board', 'Shimol Qiroli', 'King of the North', 6000, 'mythic'],
  ['ny-castle-board', 'wf-castle-board', "Qor Qal'asi", 'Snow Castle', 4500, 'legendary'],
  ['ny-crystal-board', 'wf-crystal-board', 'Muz Kristali', 'Ice Crystal', 3000, 'epic'],
];
/** frames: [cosmetic id, art, name uz, name en, price, rarity] */
const FRAMES: Array<[string, string, string, string, number, FairOffer['rarity']]> = [
  ['f-ny-royal', 'pass/frame-ny-royal.webp', 'Qirollik', 'Royal', 6000, 'mythic'],
  ['f-ny-dragon', 'pass/frame-ny-dragon.webp', "Bo'ron", 'Blizzard', 5000, 'legendary'],
  ['f-ny-aurora', 'pass/frame-ny-aurora.webp', 'Shimoliy Nur', 'Northern Lights', 3500, 'epic'],
];

/** the fair boards as shop items (sold only through the fair tab: category 'fair') */
export const FAIR_ITEMS: ShopItem[] = BOARDS.flatMap(([from, slug, uz, en, price, rarity]) => {
  const src = NY_ITEMS.find((i) => i.slug === from);
  if (!src) return [];
  return [{
    ...src,
    slug,
    category_id: 'fair',
    collection: 'fair',
    name_uz: uz,
    name_en: en,
    desc_uz: "❄️ Qishki yarmarka: faqat 3 kun sotiladi, keyin hech qachon qaytmaydi.",
    desc_en: '❄️ Winter Fair: on sale for 3 days only, never again after that.',
    rarity,
    price,
    final_price: price,
    discount_percent: 0,
    is_free: false,
    is_default: false,
    retired: false,
    premium_only: false,
    owned: false,
  }];
});

export const FAIR_OFFERS: FairOffer[] = [
  ...FAIR_ITEMS.map((i) => ({ kind: 'board' as const, id: i.slug, name_uz: i.name_uz, name_en: i.name_en, price: i.final_price, image: i.image_url ?? '', rarity: i.rarity as FairOffer['rarity'] })),
  ...FRAMES.map(([id, image, name_uz, name_en, price, rarity]) => ({ kind: 'frame' as const, id, name_uz, name_en, price, image, rarity })),
];
/** frame ids that are sold in the fair (the beta no longer hands them to everyone) */
export const FAIR_FRAME_IDS = new Set(FRAMES.map((f) => f[0]));
export const fairOffer = (kind: FairKind, id: string) => FAIR_OFFERS.find((o) => o.kind === kind && o.id === id);

/** BETA test switch: see the fair open or closed whatever the date */
const TEST_KEY = 'dameobeta.fair.test';
export type FairTest = 'open' | 'closed' | null;
export const fairTest = (): FairTest => readJSON<FairTest>(TEST_KEY, null);
export const setFairTest = (v: FairTest) => writeJSON(TEST_KEY, v);

export type FairState = 'soon' | 'open' | 'closed';
export function fairState(now = Date.now()): FairState {
  const t = fairTest();
  if (t) return t;
  return now < FAIR.start ? 'soon' : now < FAIR.end ? 'open' : 'closed';
}
export const fairOpen = (now = Date.now()) => fairState(now) === 'open';
/** the end the countdown shows (a test 'open' outside the real window counts to the next midnight) */
export function fairEndsAt(now = Date.now()): number {
  if (now < FAIR.end && now >= FAIR.start) return FAIR.end;
  return tashkent(new Date(now + 5 * H).getUTCFullYear(), new Date(now + 5 * H).getUTCMonth() + 1, new Date(now + 5 * H).getUTCDate() + 1);
}

/** "2 kun 13:04:09" */
export function countdown(ms: number, dayWord: string): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const p = (n: number) => String(n).padStart(2, '0');
  const hms = `${p(Math.floor((s % 86400) / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
  return d > 0 ? `${d} ${dayWord} ${hms}` : hms;
}
