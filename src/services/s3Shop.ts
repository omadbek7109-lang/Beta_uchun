/**
 * Season 03 shop: new boards drawn by the owner, sold in very small numbered editions (10–15 copies, never sold again).
 * BETA: test coins and a counter on this device only. Main DAMEO: rows in the shop table with the same style; the copies
 * are counted by the server, one per player.
 * The art is cut so that everything hanging over the squares (flowers, gems) belongs to the board picture: pieces stand
 * on top of it, the frame above the pieces ends exactly at the squares.
 */
import type { BoardStock, ShopItem } from './shop.ts';

interface ArtBoard {
  /** picture name in public/boards (<n>.webp, -g, -cut, -base, -l, -d) and slug `<n>-board` */
  n: string;
  uz: string;
  en: string;
  duz: string;
  den: string;
  rarity: string;
  /** copies in the edition; null = always on sale */
  supply: number | null;
  light: string;
  dark: string;
  edge: string;
  hl: string;
  coord: string;
  fi: [number, number, number, number];
}
const PRICE = 9000;

const ART: ArtBoard[] = [
  {
    n: 'qoplon', uz: "Qor qoploni", en: 'Snow Leopard', rarity: 'legendary', supply: 10,
    duz: "Qorli tog'lar, ko'k yoqutlar va doskani qo'riqlayotgan to'rtta qor qoploni.",
    den: 'Snowy peaks, blue sapphires and four snow leopards guarding the board.',
    light: '#dfcbb9', dark: '#3c628e', edge: '#1c2b45', hl: '#ffd36b', coord: '#ffffff',
    fi: [0.1376, 0.1257, 0.8632, 0.8655],
  },
  {
    n: 'ormon', uz: "Sehrli o'rmon", en: 'Enchanted Forest', rarity: 'legendary', supply: 10,
    duz: "Qadimiy daraxt, ichida barg qotib qolgan qahrabo, mox va qo'ziqorinlar.",
    den: 'Ancient wood, leaves frozen in glowing amber, moss and mushrooms.',
    light: '#e2bd85', dark: '#4e2a18', edge: '#2c1a10', hl: '#ffd36b', coord: '#fff1d6',
    fi: [0.1459, 0.1204, 0.8573, 0.8389],
  },
  {
    n: 'ametist', uz: 'Ametist', en: 'Amethyst', rarity: 'legendary', supply: 15,
    duz: "Yorilgan tosh ichidagi binafsha kristallar, agat to'lqinlari va pushti tilla.",
    den: 'Violet crystals inside a split geode, agate waves and rose gold.',
    light: '#e8ccb5', dark: '#64226f', edge: '#2a1038', hl: '#ffd36b', coord: '#ffffff',
    fi: [0.1443, 0.1305, 0.8581, 0.8383],
  },
  {
    n: 'sakura', uz: 'Sakura', en: 'Sakura', rarity: 'epic', supply: 15,
    duz: "Sadaf va pushti kvars kataklar, tilla novdalarda ochilgan sakura gullari.",
    den: 'Mother-of-pearl and rose quartz squares with cherry blossom on rose gold branches.',
    light: '#e8e0df', dark: '#da878d', edge: '#8a4a3c', hl: '#7be0c0', coord: '#5a2531',
    fi: [0.1172, 0.1144, 0.8828, 0.8905],
  },
];

export const S3_ITEMS: ShopItem[] = ART.map(
  (b) =>
    ({
      slug: `${b.n}-board`,
      category_id: 'boards',
      collection: 'limited', // shown in the Boards tab with the other art boards
      slot: 'board',
      name_uz: b.uz,
      name_en: b.en,
      desc_uz: b.duz,
      desc_en: b.den,
      rarity: b.rarity,
      image_url: `boards/${b.n}.webp`,
      style: {
        light: b.light, dark: b.dark, edge: b.edge, edge2: b.light, hl: b.hl, coord: b.coord,
        lt: `${b.n}-l`, dt: `${b.n}-d`, gi: `${b.n}-g`, fr: `${b.n}-cut`, ba: `${b.n}-base`, fi: b.fi,
      },
      price: PRICE,
      final_price: PRICE,
      discount_percent: 0,
      is_free: false,
      is_default: false,
      retired: false,
      premium_only: false,
      owned: false,
    }) as unknown as ShopItem,
);

export const S3_BOARD_STOCK: BoardStock[] = S3_ITEMS.map((i, k) => ({
  slug: i.slug, tier: 7, icon: '', supply: ART[k].supply, sold: 0, remaining: ART[k].supply, sold_out: false, mine: null,
  fresh: true, always: ART[k].supply === null,
  name_uz: i.name_uz, name_en: i.name_en, rarity: i.rarity, image_url: i.image_url,
}));
