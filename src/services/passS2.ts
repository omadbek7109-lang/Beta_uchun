/**
 * DAMEO Pass Season 02 "Winter City" game items (beta). They are Pass rewards only — not sold in the shop
 * (retired: true), the Pass puts them into the inventory. Art: public/boards/s2-*, public/stones/s2-ice-*
 * (cut from the owner's pictures with tools/s2_art).
 */
import type { ShopItem } from './shop.ts';

const base = {
  collection: 'pass',
  price: 0,
  final_price: 0,
  discount_percent: 0,
  is_free: false,
  is_default: false,
  retired: true,
  premium_only: false,
  owned: false,
} as const;

export const S2_ITEMS: ShopItem[] = [
  {
    ...base,
    slug: 's2-wood-board',
    category_id: 'boards',
    slot: 'board',
    name_uz: 'Wooden Frost',
    name_en: 'Wooden Frost',
    desc_uz: "DAMEO Pass · Season 02: qorli yog'och ramka, fonarlar, muz kataklar.",
    desc_en: 'DAMEO Pass · Season 02: snowy wooden frame, lanterns, ice squares.',
    rarity: 'epic',
    image_url: 'boards/s2-wood.webp',
    style: {
      light: '#bad4fb',
      dark: '#034daf',
      edge: '#5a3a22',
      edge2: '#d9a44a',
      hl: '#ffcf6b',
      coord: '#e2ecff',
      lt: 's2-wood-l',
      dt: 's2-wood-d',
      fr: 's2-wood-frame',
      fi: [0.1616, 0.146, 0.8707, 0.8339],
      amb: 's2wood',
    },
  },
  {
    ...base,
    slug: 's2-castle-board',
    category_id: 'boards',
    slot: 'board',
    name_uz: 'Winter Castle',
    name_en: 'Winter Castle',
    desc_uz: "DAMEO Pass · Season 02 Premium: oltin toj, minoralar, fonarlar va muz qal'a.",
    desc_en: 'DAMEO Pass · Season 02 Premium: gold crown, towers, lanterns and an ice castle.',
    rarity: 'mythic',
    image_url: 'boards/s2-castle.webp',
    style: {
      light: '#b6d0fa',
      dark: '#044ab3',
      edge: '#3b2a7a',
      edge2: '#e0a52c',
      hl: '#ffd772',
      coord: '#e2ecff',
      lt: 's2-castle-l',
      dt: 's2-castle-d',
      fr: 's2-castle-frame',
      fi: [0.1468, 0.1531, 0.8566, 0.8113],
      amb: 's2castle',
    },
  },
  {
    ...base,
    slug: 's2-ice-stone',
    category_id: 'stones',
    slot: 'piece',
    name_uz: 'Muz billur donalar',
    name_en: 'Ice Crystal Stones',
    desc_uz: "DAMEO Pass · Season 02 Premium: oq va ko'k muz donalar, damkada muz toj.",
    desc_en: 'DAMEO Pass · Season 02 Premium: white and blue ice pieces, an ice crown on kings.',
    rarity: 'legendary',
    image_url: 'stones/s2-ice.webp',
    style: {
      w: { c1: '#ffffff', c2: '#dbe7fb', c3: '#9fb6dc', ring: 'rgba(190,220,255,.95)', pattern: 'frost', po: 0.55, crown: '#e9f3ff', glow: 'rgba(170,210,255,.55)', ktex: 's2-ice-wk' },
      b: { c1: '#5fb4ff', c2: '#1d63d8', c3: '#0a2f86', ring: 'rgba(90,170,255,.95)', pattern: 'frost', po: 0.5, crown: '#bfe3ff', glow: 'rgba(60,140,255,.55)', ktex: 's2-ice-bk' },
    },
  },
];
