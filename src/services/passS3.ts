/**
 * DAMEO Pass Season 03 "Muz va Olov" game items. Pass rewards only, never sold (retired: true); the art is the owner's.
 * `ktex` = the king's own face (his crown is part of the picture), see pieceSideCss in skins.ts.
 */
import type { ShopItem } from './shop.ts';

export const S3_PASS_ITEMS: ShopItem[] = [
  {
    slug: 's3-ice-fire-stones',
    category_id: 'stones',
    collection: 'pass',
    slot: 'piece',
    name_uz: 'Muz va Olov donalari',
    name_en: 'Ice and Fire Stones',
    desc_uz: "DAMEO Pass · Season 03 Premium: oqlar muzdan, qoralar yorilgan lavadan, damkada katta toj.",
    desc_en: 'DAMEO Pass · Season 03 Premium: white is ice, black is cracked lava, kings wear a big crown.',
    rarity: 'legendary',
    image_url: 'stones/s3-ice-fire.webp',
    price: 0,
    final_price: 0,
    discount_percent: 0,
    is_free: false,
    is_default: false,
    retired: true,
    premium_only: false,
    owned: false,
    style: {
      w: { c1: '#eaf7ff', c2: '#8fcaf2', c3: '#4a9ad6', ring: 'rgba(225,244,255,.55)', edge: '', glow: 'rgba(120,200,255,.45)', tex: 's3-ice-fire-w', ktex: 's3-ice-fire-wk', mat: 'ice' },
      b: { c1: '#4a4048', c2: '#241c22', c3: '#5a1e0c', ring: 'rgba(255,130,50,.45)', edge: '', glow: 'rgba(255,100,30,.5)', tex: 's3-ice-fire-b', ktex: 's3-ice-fire-bk', mat: 'lava' },
    },
  } as unknown as ShopItem,
];
