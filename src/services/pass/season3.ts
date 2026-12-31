/**
 * DAMEO Pass Season 03 "Muz va Olov" (Ice and Fire), agreed with the owner on 30 Dec 2026: the Free track is ice, the Premium
 * track is fire. Emoji, frames and the lava background are the owner's art (public/pass/s3-*); coins and tickets reuse the
 * season's shop art; the booster bolts, title plates and the Premium emblem are composed from the same pictures.
 *
 * WAITING FOR ART (owner): the ice background (free 15) and the board (elite 19). Until it comes those two levels give coins; see WAIT below.
 */
import { DEFAULT_REWARDS, type Rarity, type Reward, type Track } from './core.ts';

type R = Omit<Reward, 'level' | 'track' | 'fallbackCoins'> & { fallbackCoins?: number };
const at = (track: Track) => (level: number, r: R): Reward => ({ fallbackCoins: 0, ...r, level, track });
const F = at('free');
const P = at('elite');
const A = (f: string) => `pass/s3-${f}.webp`;

const coin = (n: number, art: string, rarity: Rarity = 'common'): R => ({
  kind: 'coins', value: String(n), rarity, art: A(art), label_uz: `${n} Dameo Coin`, label_en: `${n} Dameo Coins`,
});
const tickets = (n: number, fire: boolean, rarity: Rarity): R => ({
  kind: 'currency', value: 'ticket', amount: n, rarity, art: A(fire ? 'tickets-fire' : 'tickets-ice'),
  label_uz: `${n} ta chipta`, label_en: `${n} tickets`,
  note_uz: "Event o'yinlari uchun chipta — balansingizga darrov qo'shiladi",
  note_en: 'Tickets for the Event games — added to your balance at once',
});
const boost = (pct: number, hours: number, fire: boolean, rarity: Rarity): R => ({
  kind: 'xp_boost', target: 'rating', value: String(pct), hours, keepDays: 30, rarity, art: A(fire ? 'boost-fire' : 'boost-ice'),
  label_uz: `Reyting +${pct}% (${hours} soat)`, label_en: `Rating +${pct}% (${hours} hours)`,
  note_uz: `Inventarga tushadi: 30 kun ichida xohlagan paytda yoqing, ${hours} soat har bir reytingli g'alabada reyting +${pct}%`,
  note_en: `Goes to your inventory: turn it on any time within 30 days, +${pct}% rating on every rated win for ${hours} hours`,
});
const emoji = (id: string, rarity: Rarity, uz: string, en: string): R => ({
  kind: 'emoji', value: `em-s3-${id}`, rarity, art: A(`em-${id}`), label_uz: uz, label_en: en,
  note_uz: "Emoji — ism yoningizda ko'rinadi", note_en: 'Emoji — shown next to your name',
});
const frame = (id: string, rarity: Rarity, uz: string, en: string, nuz: string, nen: string): R => ({
  kind: 'frame', value: `f-s3-${id}`, rarity, art: A(`f-${id}`), label_uz: uz, label_en: en, note_uz: nuz, note_en: nen,
});
/** a level whose picture is not drawn yet: coins for now, the note says what will come */
const WAIT = (n: number, art: string, uz: string, en: string): R => ({
  ...coin(n, art, 'rare'), note_uz: `Vaqtincha coin. Rasmi tayyor bo'lgach: ${uz}`, note_en: `Coins for now. Once the art is ready: ${en}`,
});

export const S3_REWARDS: Reward[] = [
  F(1, coin(50, 'coins-1')),
  F(2, tickets(2, false, 'common')),
  F(3, emoji('flake', 'common', 'Muz kristali', 'Ice Crystal')),
  F(4, coin(50, 'coins-1')),
  F(5, boost(10, 2, false, 'common')),
  F(6, coin(100, 'coins-2')),
  F(7, tickets(2, false, 'common')),
  F(8, coin(100, 'coins-2')),
  F(9, emoji('wolf', 'rare', "Muz bo'ri", 'Ice Wolf')),
  F(10, frame('ice', 'epic', 'Muz ramka', 'Ice Frame', 'Avatar ramkasi: muz kristallar va qor', 'Avatar frame: ice crystals and snow')),
  F(11, coin(100, 'coins-2')),
  F(12, tickets(3, false, 'rare')),
  F(13, boost(10, 2, false, 'rare')),
  F(14, coin(100, 'coins-2')),
  F(15, WAIT(100, 'coins-2', 'Muzli tog\' foni', 'the Frozen Peaks background')),
  F(16, coin(150, 'coins-3', 'rare')),
  F(17, tickets(3, false, 'rare')),
  F(18, boost(10, 2, false, 'rare')),
  F(19, coin(200, 'coins-3', 'rare')),
  F(20, { kind: 'title', value: 't-s3-ice', days: 7, rarity: 'epic', art: A('t-ice'), label_uz: 'Muz sardori', label_en: 'Ice Captain', note_uz: '7 kunlik unvon', note_en: '7-day title' }),

  P(1, emoji('fire', 'epic', 'Olov', 'Fire')),
  P(2, coin(300, 'coins-4', 'rare')),
  P(3, tickets(5, true, 'rare')),
  P(4, boost(30, 6, true, 'epic')),
  P(5, frame('lava', 'legendary', 'Olov ramka', 'Lava Frame', "Avatar ramkasi: yorilgan lava tosh va alanga", 'Avatar frame: cracked lava rock and flames')),
  P(6, coin(300, 'coins-4', 'rare')),
  P(7, emoji('phoenix', 'legendary', 'Feniks', 'Phoenix')),
  P(8, tickets(10, true, 'epic')),
  P(9, boost(30, 6, true, 'epic')),
  P(10, { kind: 'background', value: 'bg-s3-lava', rarity: 'legendary', art: A('bg-lava'), label_uz: 'Lava vodiysi', label_en: 'Lava Valley', note_uz: "Premium profil foni: lava daryosi va qizil oy", note_en: 'Premium profile background: a lava river and a red moon' }),
  P(11, coin(500, 'coins-5', 'epic')),
  P(12, tickets(10, true, 'epic')),
  P(13, emoji('dragon', 'legendary', 'Olov ajdar', 'Fire Dragon')),
  P(14, boost(30, 6, true, 'epic')),
  P(15, { kind: 'item', value: 's3-ice-fire-stones', fallbackCoins: 1000, rarity: 'legendary', art: A('stones'), label_uz: 'Muz va Olov donalari', label_en: 'Ice and Fire Stones', note_uz: "O'yin donalari: oqlar muz, qoralar lava, damkada katta toj. Olganingizda o'zi taqiladi", note_en: 'Game pieces: white is ice, black is lava, a big crown on kings. Put on at once' }),
  P(16, coin(500, 'coins-5', 'epic')),
  P(17, tickets(15, true, 'legendary')),
  P(18, { kind: 'title', value: 't-s3-fire', days: 30, rarity: 'legendary', art: A('t-fire'), label_uz: 'Olov hukmdori', label_en: 'Lord of Fire', note_uz: '30 kunlik maxsus unvon', note_en: '30-day special title' }),
  P(19, WAIT(100, 'coins-2', 'Muz va Olov doskasi', 'the Ice and Fire board')),
  P(20, frame('wings', 'mythic', 'Muz va Olov qanotlari', 'Wings of Ice and Fire', "Eng oliy ramka: bir qanoti muz, biri olov. Faqat shu mavsum Premium'ida", 'The top frame: one wing of ice, one of fire. Only in this Premium Pass')),
];

/** The rewards of a season (the beta plays the server; main DAMEO reads them from pass_rewards). */
export const rewardsOf = (season: number): Reward[] => (season >= 3 ? S3_REWARDS : DEFAULT_REWARDS);
