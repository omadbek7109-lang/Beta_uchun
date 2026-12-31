/**
 * DAMEO Pass (season pass, "Royale Pass" style): pure rules shared by the beta (demo) adapter and mirrored 1:1 in SQL
 * (supabase/migrations/0031_season_pass.sql). No React, no I/O — unit-tested in core.test.ts.
 *
 *  - Every season lasts 21 days (00:00 Tashkent) and has 20 levels; SEASONS holds the first season's start.
 *  - XP comes from playing, winning, daily check-in, daily missions and invited friends; daily / per-season caps
 *    stop farming. XP is derived by the server from its own rows — the client never reports XP.
 *  - Two reward tracks per level: Free (everyone) and Elite (bought once per season, for coins or Stars).
 *    Every reward is claimed by pressing "Olish" (never automatic), once per season, level and track.
 */

/* ------------------------------------------------------------------ Uzbekistan time (UTC+5, no DST) */
export const TZ_OFFSET_MS = 5 * 3600 * 1000;
export const DAY_MS = 86_400_000;
export const tashkentDay = (ts: number): string => new Date(ts + TZ_OFFSET_MS).toISOString().slice(0, 10);
export const dayStartUtc = (day: string): number => Date.parse(`${day}T00:00:00Z`) - TZ_OFFSET_MS;

/* ------------------------------------------------------------------ seasons */
/** Length of every season after the ones listed in SEASONS. */
export const SEASON_DAYS = 21;

export interface SeasonTheme {
  name_uz: string;
  name_en: string;
  /** colour accent of the season (CSS) */
  hue: number;
}
/** Themes rotate; the season number picks one. */
export const THEMES: SeasonTheme[] = [
  { name_uz: 'Royal Legacy', name_en: 'Royal Legacy', hue: 275 },
  { name_uz: 'Winter City ❄️', name_en: 'Winter City ❄️', hue: 210 },
  { name_uz: 'Muz va Olov', name_en: 'Ice and Fire', hue: 205 },
  { name_uz: 'Tungi arena', name_en: 'Night Arena', hue: 265 },
  { name_uz: 'Bahor shamoli', name_en: 'Spring Wind', hue: 140 },
  { name_uz: 'Olov jangi', name_en: 'Battle of Fire', hue: 12 },
];

/** Seasons with their own dates (Tashkent day of the start, length in days). Change only together with the server table. */
export interface SeasonDef {
  start: string;
  days: number;
  theme: SeasonTheme;
}
export const SEASONS: SeasonDef[] = [
  // Season 01 "Royal Legacy"
  { start: '2026-11-12', days: 21, theme: THEMES[0] },
  // Season 02 "Winter City" — beta preview from 3 Dec (the main app sets its own dates at launch)
  { start: '2026-12-03', days: 21, theme: THEMES[1] },
];

export interface Season {
  n: number;
  start: number; // UTC ms, inclusive
  end: number; // UTC ms, exclusive
  theme: SeasonTheme;
}
export function seasonAt(ts: number, list: SeasonDef[] = SEASONS): Season {
  const at = (i: number) => dayStartUtc(list[i].start);
  // before the first season: Season 1 (it has not started yet)
  if (ts < at(0)) return { n: 1, start: at(0), end: at(0) + list[0].days * DAY_MS, theme: list[0].theme };
  for (let i = 0; i < list.length; i++) {
    const end = at(i) + list[i].days * DAY_MS;
    if (ts < end) return { n: i + 1, start: at(i), end, theme: list[i].theme };
  }
  // after the listed ones: every SEASON_DAYS days, themes rotate
  const lastEnd = at(list.length - 1) + list[list.length - 1].days * DAY_MS;
  const len = SEASON_DAYS * DAY_MS;
  const k = Math.floor((ts - lastEnd) / len);
  const n = list.length + 1 + k;
  const start = lastEnd + k * len;
  return { n, start, end: start + len, theme: THEMES[(n - 1) % THEMES.length] };
}

/* ------------------------------------------------------------------ levels */
export const MAX_LEVEL = 20;
/**
 * XP needed to go from level n-1 to level n (index = n). Level 1 is reached at 0 XP.
 * Season 02: easier, so an everyday player finishes the whole Free track inside the season and sees every locked
 * Premium reward: steps 100 / 200 / 300 / 400, total 4 900 (Season 01 was 100 / 250 / 450 / 800, total 7 900).
 */
export const LEVEL_STEP: number[] = [0, 0, ...Array.from({ length: MAX_LEVEL - 1 }, (_, i) => {
  const n = i + 2;
  return n <= 5 ? 100 : n <= 10 ? 200 : n <= 15 ? 300 : 400;
})];
/** Cumulative XP at which level n is reached. */
export const LEVEL_XP: number[] = LEVEL_STEP.reduce<number[]>((acc, step, n) => {
  acc[n] = n === 0 ? 0 : (acc[n - 1] ?? 0) + step;
  return acc;
}, []);

export interface LevelInfo {
  level: number;
  /** XP into the current level */
  into: number;
  /** XP of the current level step (0 at max) */
  step: number;
  /** total XP needed for the next level (null at max) */
  nextAt: number | null;
}
export function levelOf(xp: number): LevelInfo {
  let level = 1;
  while (level < MAX_LEVEL && xp >= LEVEL_XP[level + 1]) level++;
  if (level === MAX_LEVEL) return { level, into: 0, step: 0, nextAt: null };
  return { level, into: xp - LEVEL_XP[level], step: LEVEL_STEP[level + 1], nextAt: LEVEL_XP[level + 1] };
}

/* ------------------------------------------------------------------ XP rules */
export interface XpRules {
  liveGame: number; // finished game vs a person or a virtual opponent (rated)
  liveWin: number; // extra for winning it
  botGame: number; // any finished game vs the practice bot
  botWin: number; // extra for beating the bot
  firstWin: number; // the first win of the day (person or bot)
  streak: number; // every 7 days of check-ins in a row
  checkin: number; // first visit of the day ("Kirish")
  mission: number; // each daily mission claimed
  missionBonus: number; // all missions of the day claimed
  referral: number; // a new friend joined by the player's invite link
  /** live games a day that give XP win or lose; after them only wins count (no limit) */
  liveGamesPerDay: number;
  /** games vs the same opponent that count per day (no farming between two friends) */
  sameOpponentPerDay: number;
  botGamesPerDay: number;
  botWinsPerDay: number;
  referralsPerDay: number;
  /** most XP a day; 0 = no daily limit */
  dailyCap: number;
  minMoves: number;
  /** Elite owners get +X% XP (whole numbers) */
  eliteBoostPct: number;
}
export const DEFAULT_RULES: XpRules = {
  liveGame: 15,
  liveWin: 25,
  botGame: 5,
  botWin: 10,
  firstWin: 50,
  checkin: 25,
  streak: 100,
  mission: 20,
  missionBonus: 40,
  referral: 100,
  liveGamesPerDay: 20,
  sameOpponentPerDay: 3,
  botGamesPerDay: 15,
  botWinsPerDay: 10,
  referralsPerDay: 2,
  dailyCap: 0,
  minMoves: 12,
  eliteBoostPct: 0,
};

export type XpSource = 'live_game' | 'live_win' | 'bot_game' | 'bot_win' | 'first_win' | 'checkin' | 'streak' | 'mission' | 'mission_bonus' | 'referral';
export interface PassGame {
  ts: number;
  live: boolean; // vs a person / virtual opponent, rated by the server
  outcome: 'win' | 'loss' | 'draw';
  moves: number;
  vsBot: boolean; // practice bot
  /** opponent id / name (same-opponent limit) */
  opp?: string;
}
export interface SeasonActivity {
  games: PassGame[];
  /** Tashkent days with a check-in */
  checkins: string[];
  /** day → missions claimed that day (bonus excluded) */
  missions: Record<string, number>;
  /** days on which the mission bonus was claimed */
  missionBonus: string[];
  /** times new friends joined by the player's invite link */
  referrals: number[];
}
/** a timed XP booster from a pass reward: +pct% on every Tashkent day it touches */
export interface XpBoost {
  pct: number;
  /** 'rating' boosters raise the rating won in rated wins; they never touch XP */
  target?: 'xp' | 'rating';
  from: number; // UTC ms
  until: number; // UTC ms, exclusive
}
export interface XpLine {
  source: XpSource;
  count: number;
  xp: number;
}
export interface XpResult {
  total: number;
  today: number;
  /** what today's XP came from (before the cap) */
  todayLines: XpLine[];
  capped: boolean;
}

/** The strongest booster that touches this Tashkent day (boosters do not stack with each other). */
export function boostPct(boosts: XpBoost[], day: string): number {
  const t0 = dayStartUtc(day);
  const t1 = t0 + DAY_MS;
  return boosts.filter((b) => b.from < t1 && b.until > t0).reduce((m, b) => Math.max(m, b.pct), 0);
}

/** Season XP: per Tashkent day sum every source, apply the Elite boost, then the daily cap. */
export function seasonXp(a: SeasonActivity, season: Season, r: XpRules, elite: boolean, now: number, boosts: XpBoost[] = []): XpResult {
  const inSeason = (ts: number) => ts >= season.start && ts < season.end;
  // boosters shorter than a day (e.g. +30% for 5 hours) count per event, by its time; day-long ones per day
  const short = boosts.filter((b) => b.until - b.from < DAY_MS);
  const long = boosts.filter((b) => b.until - b.from >= DAY_MS);
  const shortPct = (ts: number) => short.filter((b) => ts >= b.from && ts < b.until).reduce((m, b) => Math.max(m, b.pct), 0);
  const days = new Map<string, Map<XpSource, XpLine>>();
  const timed = new Map<string, Array<[number, number]>>(); // day → [ts, base xp] (for the short boosters)
  const add = (day: string, source: XpSource, xp: number, count = 1, ts?: number) => {
    if (ts !== undefined && short.length) timed.set(day, [...(timed.get(day) ?? []), [ts, xp]]);
    const m = days.get(day) ?? new Map<XpSource, XpLine>();
    const l = m.get(source) ?? { source, count: 0, xp: 0 };
    l.count += count;
    l.xp += xp;
    m.set(source, l);
    days.set(day, m);
  };

  const byDay = new Map<string, PassGame[]>();
  for (const g of a.games) {
    if (!inSeason(g.ts) || g.moves < r.minMoves) continue;
    const d = tashkentDay(g.ts);
    byDay.set(d, [...(byDay.get(d) ?? []), g]);
  }
  for (const [d, games] of byDay) {
    const sorted = [...games].sort((x, y) => x.ts - y.ts);
    // live games (at most M a day against the same opponent): the first N of the day give XP win or lose,
    // after that only wins do — with no limit
    const perOpp = new Map<string, number>();
    const counted = sorted
      .filter((g) => g.live)
      .filter((g) => {
        if (!g.opp) return true;
        const k = (perOpp.get(g.opp) ?? 0) + 1;
        perOpp.set(g.opp, k);
        return k <= r.sameOpponentPerDay;
      });
    const live = counted.filter((g, i) => i < r.liveGamesPerDay || g.outcome === 'win');
    live.forEach((g, i) => {
      if (i < r.liveGamesPerDay) add(d, 'live_game', r.liveGame, 1, g.ts);
      if (g.outcome === 'win') add(d, 'live_win', r.liveWin, 1, g.ts);
    });
    // practice bot: every finished game a little, a win a bit more
    const bot = sorted.filter((g) => g.vsBot && !g.live).slice(0, r.botGamesPerDay);
    let botWins = 0;
    for (const g of bot) {
      add(d, 'bot_game', r.botGame, 1, g.ts);
      if (g.outcome === 'win' && botWins < r.botWinsPerDay) {
        botWins++;
        add(d, 'bot_win', r.botWin, 1, g.ts);
      }
    }
    // the first win of the day (among the games that counted)
    const first = [...live, ...bot].filter((g) => g.outcome === 'win').sort((x, y) => x.ts - y.ts)[0];
    if (first) add(d, 'first_win', r.firstWin, 1, first.ts);
  }
  const ins = [...new Set(a.checkins)].filter((d) => inSeason(dayStartUtc(d))).sort();
  let run = 0;
  for (let i = 0; i < ins.length; i++) {
    const d = ins[i];
    add(d, 'checkin', r.checkin);
    run = i > 0 && dayStartUtc(d) - dayStartUtc(ins[i - 1]) === DAY_MS ? run + 1 : 1;
    if (run % 7 === 0) add(d, 'streak', r.streak); // 7, 14, 21 days in a row
  }
  for (const [d, n] of Object.entries(a.missions)) if (n > 0 && inSeason(dayStartUtc(d))) add(d, 'mission', r.mission * n, n);
  for (const d of new Set(a.missionBonus)) if (inSeason(dayStartUtc(d))) add(d, 'mission_bonus', r.missionBonus);
  // invited friends: at most N a day count
  const refDays = new Map<string, number>();
  for (const ts of a.referrals.filter(inSeason).sort((x, y) => x - y)) {
    const d = tashkentDay(ts);
    const k = (refDays.get(d) ?? 0) + 1;
    refDays.set(d, k);
    if (k <= r.referralsPerDay) add(d, 'referral', r.referral, 1, ts);
  }

  const today = tashkentDay(now);
  let total = 0;
  let todayXp = 0;
  let capped = false;
  for (const [d, m] of days) {
    const raw = [...m.values()].reduce((s, l) => s + l.xp, 0);
    const dayPct = boostPct(long, d);
    const pct = (elite ? r.eliteBoostPct : 0) + dayPct;
    // a short booster stronger than the day's one adds only the difference (no stacking)
    const extra = (timed.get(d) ?? []).reduce((sum, [ts, xp]) => sum + Math.floor((xp * Math.max(0, shortPct(ts) - dayPct)) / 100), 0);
    const boosted = Math.floor((raw * (100 + pct)) / 100) + extra;
    const v = r.dailyCap > 0 ? Math.min(boosted, r.dailyCap) : boosted;
    total += v;
    if (d === today) {
      todayXp = v;
      capped = r.dailyCap > 0 && boosted > r.dailyCap;
    }
  }
  const order: XpSource[] = ['live_game', 'live_win', 'bot_game', 'bot_win', 'first_win', 'checkin', 'streak', 'mission', 'mission_bonus', 'referral'];
  const todayLines = order.map((s) => days.get(today)?.get(s)).filter((l): l is XpLine => !!l);
  return { total, today: todayXp, todayLines, capped };
}

/* ------------------------------------------------------------------ rewards */
export type Track = 'free' | 'elite';
/**
 * coins      — value = amount
 * item       — value = shop item slug (non-limited boards / pieces / effects); owned → fallbackCoins
 * xp_boost   — value = percent, days = duration (from the claim)
 * box        — random coins between min and max; with pool: a random item from the pool (coins when all owned)
 * combo      — value = combo effect id (cb-double / cb-triple): plays on 2 / 3+ captures in one move
 * victory    — value = victory animation id
 * currency   — value = 'crystal' | 'ticket', amount = how many
 * perk       — value = 'mission_slot', amount = +N, days = duration
 * emoji      — value = one or more emoji ids (comma list): status emoji next to the name
 * frame / background / badge — value = cosmetic id
 * title      — value = title id, days = how long (0 = forever)
 */
export type RewardKind = 'coins' | 'item' | 'xp_boost' | 'box' | 'currency' | 'perk' | 'emoji' | 'frame' | 'background' | 'badge' | 'title' | 'combo' | 'victory';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
export interface Reward {
  level: number;
  track: Track;
  kind: RewardKind;
  value: string;
  fallbackCoins: number;
  rarity: Rarity;
  label_uz: string;
  label_en: string;
  /** picture of the reward (one file per reward, public/pass/*.webp) */
  art?: string;
  days?: number;
  /** xp_boost: duration in hours (instead of days) */
  hours?: number;
  /** xp_boost: what it boosts — XP (default) or the rating won in rated wins */
  target?: 'xp' | 'rating';
  /** xp_boost: kept in the inventory for this many days; the player turns it on whenever they like */
  keepDays?: number;
  /** box: shop item slugs (comma list) — a random one not owned yet is given; all owned → coins min..max */
  pool?: string;
  min?: number;
  max?: number;
  amount?: number;
  /** what it is in the game, shown in the reward details */
  note_uz?: string;
  note_en?: string;
}
export type CosmeticKind = 'emoji' | 'frame' | 'background' | 'badge' | 'title' | 'combo' | 'victory';
export const COSMETIC_KINDS: CosmeticKind[] = ['emoji', 'frame', 'background', 'badge', 'title', 'combo', 'victory'];
export const isCosmetic = (k: RewardKind): k is CosmeticKind => (COSMETIC_KINDS as string[]).includes(k);
export type Currency = 'crystal' | 'ticket';

type R = Omit<Reward, 'level' | 'track' | 'fallbackCoins' | 'art'> & { fallbackCoins?: number; art?: string };
const F = (level: number, r: R): Reward => ({ fallbackCoins: 0, art: `pass/free-${String(level).padStart(2, '0')}.webp`, ...r, level, track: 'free' });
const P = (level: number, r: R): Reward => ({ fallbackCoins: 0, art: `pass/prem-${String(level).padStart(2, '0')}.webp`, ...r, level, track: 'elite' });
const coinR = (n: number, rarity: Rarity = 'common'): R => ({ kind: 'coins', value: String(n), rarity, label_uz: `${n} Dameo Coin`, label_en: `${n} Dameo Coins` });
const item = (slug: string, fallback: number, rarity: Rarity, uz: string, en: string, nuz: string, nen: string): R => ({
  kind: 'item', value: slug, fallbackCoins: fallback, rarity, label_uz: uz, label_en: en, note_uz: nuz, note_en: nen,
});

/* Season 02 "Winter City" (Dec 2026) — built from the owner's winter art (tools/s2_art/README.md).
 * One picture serves every reward of its kind (coins, XP ticket, chests); the amount is written over it by the app. */
const A = (f: string) => `pass/s2-${f}.webp`;
const coin2 = (n: number, rarity: Rarity = 'common', art = 'coins'): R => ({ ...coinR(n, rarity), art: A(art) });
const boost2 = (pct: number, hours: number, rarity: Rarity): R => ({
  kind: 'xp_boost', value: String(pct), hours, keepDays: 30, rarity, art: A('xp'),
  label_uz: `XP Booster +${pct}% (${hours} soat)`, label_en: `XP Booster +${pct}% (${hours} hours)`,
  note_uz: `Inventarga tushadi: 30 kun ichida xohlagan paytda yoqing, ${hours} soat har bir o'yin XP'si +${pct}%`,
  note_en: `Goes to your inventory: turn it on any time within 30 days, +${pct}% XP per game for ${hours} hours`,
});
/** Rating booster: +pct% to the rating won in a rated win, for `hours` after it is turned on.
 * Afsonalar are locked at 11 100 (no effect); the daily 🧸 board counts game points, not rating. */
const rboost2 = (pct: number, hours: number, rarity: Rarity): R => ({
  kind: 'xp_boost', target: 'rating', value: String(pct), hours, keepDays: 30, rarity, art: A('xp'),
  label_uz: `Reyting Booster +${pct}% (${hours} soat)`, label_en: `Rating Booster +${pct}% (${hours} hours)`,
  note_uz: `Inventarga tushadi: 30 kun ichida xohlagan paytda yoqing, ${hours} soat har bir reytingli g'alabada reyting +${pct}%`,
  note_en: `Goes to your inventory: turn it on any time within 30 days, +${pct}% rating on every rated win for ${hours} hours`,
});
const sticker = (id: string, rarity: Rarity, uz: string, en: string): R => ({
  kind: 'emoji', value: id, rarity, art: A(id.replace('em-s2-', 'st-')), label_uz: uz, label_en: en,
  note_uz: "Stiker-emoji — ism yoningizda ko'rinadi", note_en: 'Sticker emoji — shown next to your name',
});
export const DEFAULT_REWARDS: Reward[] = [
  F(1, coin2(50)),
  F(2, sticker('em-s2-flake', 'common', 'Qor parchasi', 'Snowflake')),
  F(3, rboost2(10, 2, 'common')),
  F(4, coin2(75, 'common', 'bag')),
  F(5, { kind: 'frame', value: 'f-s2-ice', rarity: 'rare', label_uz: 'Muzli ramka', label_en: 'Ice Frame', note_uz: 'Avatar ramkasi: muz va qor', note_en: 'Avatar frame: ice and snow', art: A('f-ice') }),
  F(6, { kind: 'box', value: 'box-bronze', min: 50, max: 250, rarity: 'rare', label_uz: "Qishki sovg'a", label_en: 'Winter Gift', note_uz: "Tasodifiy sovg'a · 50–250 coin", note_en: 'Random gift · 50–250 coins', art: A('gift') }),
  F(7, sticker('em-s2-snowman', 'rare', 'Qor odam', 'Snowman')),
  F(8, coin2(100)),
  F(9, { kind: 'background', value: 'bg-s2-night', rarity: 'rare', label_uz: 'Qishki tun', label_en: 'Winter Night', note_uz: "Profil foni: muzlagan daryo, tog'lar va qal'a", note_en: 'Profile background: frozen river, mountains and a castle', art: A('bg-night') }),
  F(10, boost2(15, 3, 'rare')),
  F(11, sticker('em-s2-tree', 'rare', 'Archa', 'Christmas Tree')),
  F(12, coin2(125, 'rare')),
  F(13, { kind: 'title', value: 't-winter', days: 7, rarity: 'epic', label_uz: 'Winter Player', label_en: 'Winter Player', note_uz: '7 kunlik qishki unvon', note_en: '7-day winter title', art: A('t-winter') }),
  F(14, { kind: 'box', value: 'box-mystery', min: 150, max: 500, rarity: 'epic', label_uz: "Sirli sovg'a", label_en: 'Mystery Gift', note_uz: "Sirli sovg'a · 150–500 coin", note_en: 'Mystery gift · 150–500 coins', art: A('gift') }),
  F(15, coin2(150, 'rare', 'bag')),
  F(16, { kind: 'perk', value: 'promo_s03', amount: 10, days: 60, rarity: 'rare', label_uz: 'Season 03 chegirma', label_en: 'Season 03 discount', note_uz: '10% chegirma promo-kod', note_en: '10% discount promo code', art: A('promo') }),
  F(17, { kind: 'frame', value: 'f-s2-wood', rarity: 'epic', label_uz: 'Qishki fonar ramkasi', label_en: 'Winter Lantern Frame', note_uz: "Avatar ramkasi: qorli yog'och, fonar, archa va sharf", note_en: 'Avatar frame: snowy wood, a lantern, a pine and a scarf', art: A('f-wood') }),
  F(18, { ...item('s2-wood-board', 600, 'epic', 'Wooden Frost', 'Wooden Frost', "O'yin doskasi · qorli yog'och ramka va muz kataklar, inventarga tushadi", 'Game board · snowy wooden frame and ice squares, goes to your inventory'), art: A('board-wood') }),
  F(19, coin2(200, 'rare')),
  F(20, { kind: 'badge', value: 'b-s2', rarity: 'epic', label_uz: 'Season 02 Member', label_en: 'Season 02 Member', note_uz: 'Doimiy mavsum belgisi', note_en: 'Permanent season badge', art: A('b-s2') }),

  P(1, coin2(300, 'rare')),
  P(2, { ...item('s2-ice-stone', 2500, 'legendary', 'Muz billur donalar', 'Ice Crystal Stones', "Premium dona skin · oq va ko'k muz donalar, damkada toj, inventarga tushadi", 'Premium piece skin · white and blue ice pieces, a crown on kings, goes to your inventory'), art: A('stones') }),
  P(3, rboost2(30, 6, 'epic')),
  P(4, { kind: 'emoji', value: 'em-s2-snow', rarity: 'epic', label_uz: 'Qor emoji', label_en: 'Snow Emoji', note_uz: "Ism yoningizda yaltirab turuvchi qor parchasi", note_en: 'A sparkling snowflake next to your name', art: A('em-snow') }),
  P(5, { kind: 'background', value: 'bg-s2-castle', rarity: 'legendary', label_uz: "Qishki qal'a", label_en: 'Winter Castle', note_uz: "Premium profil foni: muz qal'a, fonarlar va bayroqlar", note_en: 'Premium profile background: the ice castle, lanterns and banners', art: A('bg-castle') }),
  P(6, { kind: 'box', value: 'box-gold', min: 200, max: 500, rarity: 'epic', label_uz: "Oltin sovg'a", label_en: 'Golden Gift', note_uz: "Tasodifiy sovg'a · 200–500 coin", note_en: 'Random gift · 200–500 coins', art: A('gift') }),
  P(7, { kind: 'frame', value: 'f-s2-crown', rarity: 'legendary', label_uz: 'Muz toji ramkasi', label_en: 'Ice Crown Frame', note_uz: 'Avatar ramkasi: muz kristallardan toj', note_en: 'Avatar frame: a crown of ice crystals', art: A('f-crown') }),
  P(8, coin2(500, 'epic', 'bag')),
  P(9, sticker('em-s2-deer', 'epic', "Bug'u", 'Reindeer')),
  P(10, { kind: 'title', value: 't-iceking', days: 30, rarity: 'legendary', label_uz: 'Ice King', label_en: 'Ice King', note_uz: '30 kunlik maxsus unvon', note_en: '30-day special title', art: A('t-iceking') }),
  P(11, { kind: 'background', value: 'bg-s2-aurora', rarity: 'legendary', label_uz: "Shimol yog'dusi", label_en: 'Northern Lights', note_uz: "Premium profil foni: shimol yog'dusi va muz qal'a", note_en: 'Premium profile background: the northern lights and the ice castle', art: A('bg-aurora') }),
  P(12, { kind: 'victory', value: 'v-fireworks', rarity: 'legendary', label_uz: 'Fişeyerk', label_en: 'Fireworks', note_uz: "G'alaba animatsiyasi: osmonda rang-barang fişeyerklar", note_en: 'Victory animation: colourful fireworks over the board', art: A('fireworks') }),
  P(13, { kind: 'box', value: 'box-epic', min: 400, max: 1000, rarity: 'legendary', label_uz: 'Oltin sandiq', label_en: 'Golden Chest', note_uz: "Katta sovg'a · 400–1000 coin", note_en: 'Big gift · 400–1000 coins', art: A('chest') }),
  P(14, sticker('em-s2-santa', 'legendary', 'Oltin Qorbobo', 'Golden Santa')),
  P(15, coin2(700, 'epic')),
  P(16, { kind: 'frame', value: 'f-s2-king', rarity: 'mythic', label_uz: 'Qor qiroli ramkasi', label_en: 'Snow King Frame', note_uz: 'Eng oliy avatar ramkasi: oltin toj, muz va qor', note_en: 'The top avatar frame: a gold crown, ice and snow', art: A('f-king') }),
  P(17, { ...item('s2-castle-board', 4000, 'mythic', 'Winter Castle', 'Winter Castle', "Premium o'yin doskasi · oltin toj, minoralar, fonarlar va muz qal'a, inventarga tushadi", 'Premium board · gold crown, towers, lanterns and an ice castle, goes to your inventory'), art: A('board-castle') }),
  P(18, coin2(1000, 'legendary', 'bag')),
  P(19, { kind: 'combo', value: 'cb-ice', rarity: 'mythic', label_uz: 'Ice Strike', label_en: 'Ice Strike', note_uz: "Combo effekti · bir yurishda 2+ toshni ursangiz, muz portlashi", note_en: 'Combo effect · capture 2+ pieces in one move: an ice burst', art: 'pass/combo-ice.webp' }),
  P(20, { kind: 'badge', value: 'b-s2-gold', rarity: 'mythic', label_uz: 'Season 02 Premium', label_en: 'Season 02 Premium', note_uz: 'Eksklyuziv doimiy belgi', note_en: 'Exclusive permanent badge', art: A('b-s2-gold') }),
];

/**
 * Where the empty hole of each frame picture is (fractions of the square picture), measured from the artwork.
 * The avatar is fitted exactly into this hole, so every frame looks the same size around it.
 */
export const FRAME_FIT: Record<string, { x: number; y: number; w: number; h: number }> = {
  'f-laurel': { x: 0.1406, y: 0.1938, w: 0.7219, h: 0.6219 },
  'f-wings': { x: 0.2437, y: 0.2, w: 0.5219, h: 0.5687 },
  'f-royal-wings': { x: 0.175, y: 0.2062, w: 0.5687, h: 0.5094 },
  'f-gold-wings': { x: 0.2522, y: 0.2727, w: 0.5015, h: 0.5015 },
  'f-crown-wings': { x: 0.2533, y: 0.3093, w: 0.4853, h: 0.4373 },
  // New Year frames (beta): the hole's bounding box; the photo is cut to the hole's own shape (FRAME_MASK)
  'f-ny-snow': { x: 0.1219, y: 0.2031, w: 0.7562, h: 0.6125 },
  'f-ny-tale': { x: 0.1375, y: 0.1844, w: 0.7375, h: 0.5875 },
  'f-ny-cabin': { x: 0.1312, y: 0.2062, w: 0.7031, h: 0.5562 },
  'f-ny-gifts': { x: 0.1188, y: 0.2, w: 0.7375, h: 0.5906 },
  'f-ny-crystal': { x: 0.1531, y: 0.2312, w: 0.7, h: 0.5625 },
  'f-ny-aurora': { x: 0.1156, y: 0.2281, w: 0.7594, h: 0.5531 },
  'f-ny-royal': { x: 0.1611, y: 0.2139, w: 0.6778, h: 0.5472 },
  'f-ny-dragon': { x: 0.1417, y: 0.2167, w: 0.7083, h: 0.5333 },
  // Season 02 frames (tools/s2_art): the hole's bounding box; the photo is cut to the hole (FRAME_MASK)
  'f-s2-ice': { x: 0.1993, y: 0.1844, w: 0.6164, h: 0.5959 },
  'f-s2-crown': { x: 0.2031, y: 0.2788, w: 0.5955, h: 0.5215 },
  'f-s2-king': { x: 0.2316, y: 0.2719, w: 0.5333, h: 0.4754 },
  'f-s2-wood': { x: 0.1939, y: 0.1973, w: 0.5867, h: 0.5476 },
  // Season 03 "Muz va Olov" frames
  'f-s3-lava': { x: 0.1364, y: 0.1539, w: 0.7073, h: 0.685 },
  'f-s3-ice': { x: 0.1443, y: 0.1635, w: 0.7026, h: 0.6619 },
  'f-s3-wings': { x: 0.1794, y: 0.1866, w: 0.6324, h: 0.6116 },
  // ❄️ Winter Fair frames (the owner's art, hole measured by tools)
  'f-wf-butterfly': { x: 0.1544, y: 0.1907, w: 0.6915, h: 0.6196 },
  'f-wf-lion': { x: 0.1828, y: 0.2269, w: 0.6336, h: 0.5456 },
  'f-wf-phoenix': { x: 0.1836, y: 0.2079, w: 0.6328, h: 0.585 },
  'f-wf-wolves': { x: 0.1952, y: 0.2261, w: 0.61, h: 0.5478 },
  'f-wf-santa': { x: 0.1817, y: 0.1966, w: 0.6361, h: 0.6075 },
  'f-wf-royal': { x: 0.1825, y: 0.1904, w: 0.6346, h: 0.6193 },
  'f-wf-icecrown': { x: 0.1707, y: 0.1797, w: 0.6584, h: 0.6404 },
  'f-wf-dragon': { x: 0.1793, y: 0.1812, w: 0.6399, h: 0.6382 },
};

/** Limited New Year frames with extra living layers over the art (PassFrame): a shine sweeping over the frame,
 * glowing eyes / jewels, a comet circling the ring, the dragon's frost breath. */
export const FRAME_FX: Record<string, 'royal' | 'dragon'> = { 'f-ny-royal': 'royal', 'f-ny-dragon': 'dragon' };

/** Frames whose photo is cut to the exact shape of the hole (a mask picture of the hole, cropped to FRAME_FIT). */
export const FRAME_MASK: Record<string, string> = {
  'f-ny-snow': 'pass/frame-ny-snow-hole.webp',
  'f-ny-tale': 'pass/frame-ny-tale-hole.webp',
  'f-ny-cabin': 'pass/frame-ny-cabin-hole.webp',
  'f-ny-gifts': 'pass/frame-ny-gifts-hole.webp',
  'f-ny-crystal': 'pass/frame-ny-crystal-hole.webp',
  'f-ny-aurora': 'pass/frame-ny-aurora-hole.webp',
  'f-ny-royal': 'pass/frame-ny-royal-hole.webp',
  'f-ny-dragon': 'pass/frame-ny-dragon-hole.webp',
  'f-s2-ice': 'pass/s2-f-ice-hole.webp',
  'f-s2-crown': 'pass/s2-f-crown-hole.webp',
  'f-s2-king': 'pass/s2-f-king-hole.webp',
  'f-s2-wood': 'pass/s2-f-wood-hole.webp',
  'f-s3-lava': 'pass/s3-f-lava-hole.webp',
  'f-s3-ice': 'pass/s3-f-ice-hole.webp',
  'f-s3-wings': 'pass/s3-f-wings-hole.webp',
  'f-wf-butterfly': 'pass/fr-wf-butterfly-hole.webp',
  'f-wf-lion': 'pass/fr-wf-lion-hole.webp',
  'f-wf-phoenix': 'pass/fr-wf-phoenix-hole.webp',
  'f-wf-wolves': 'pass/fr-wf-wolves-hole.webp',
  'f-wf-santa': 'pass/fr-wf-santa-hole.webp',
  'f-wf-royal': 'pass/fr-wf-royal-hole.webp',
  'f-wf-icecrown': 'pass/fr-wf-icecrown-hole.webp',
  'f-wf-dragon': 'pass/fr-wf-dragon-hole.webp',
};

/** picture of a cosmetic by id */
export const COSMETIC_ART: Record<string, string> = {
  // Season 03
  'f-s3-lava': 'pass/s3-f-lava.webp',
  'f-s3-ice': 'pass/s3-f-ice.webp',
  'f-s3-wings': 'pass/s3-f-wings.webp',
  'bg-s3-lava': 'pass/s3-bg-lava.webp',
  'f-wf-butterfly': 'pass/fr-wf-butterfly.webp',
  'f-wf-lion': 'pass/fr-wf-lion.webp',
  'f-wf-phoenix': 'pass/fr-wf-phoenix.webp',
  'f-wf-wolves': 'pass/fr-wf-wolves.webp',
  'f-wf-santa': 'pass/fr-wf-santa.webp',
  'f-wf-royal': 'pass/fr-wf-royal.webp',
  'f-wf-icecrown': 'pass/fr-wf-icecrown.webp',
  'f-wf-dragon': 'pass/fr-wf-dragon.webp',
  'f-laurel': 'pass/frame-free-laurel.webp',
  'f-wings': 'pass/frame-prem-wings.webp',
  'f-royal-wings': 'pass/frame-prem-royal.webp',
  'f-gold-wings': 'pass/frame-prem-goldwings.webp',
  'f-crown-wings': 'pass/frame-prem-crownwings.webp',
  'f-ny-snow': 'pass/frame-ny-snow.webp',
  'f-ny-tale': 'pass/frame-ny-tale.webp',
  'f-ny-cabin': 'pass/frame-ny-cabin.webp',
  'f-ny-gifts': 'pass/frame-ny-gifts.webp',
  'f-ny-crystal': 'pass/frame-ny-crystal.webp',
  'f-ny-aurora': 'pass/frame-ny-aurora.webp',
  'f-ny-royal': 'pass/frame-ny-royal.webp',
  'f-ny-dragon': 'pass/frame-ny-dragon.webp',
  'b-rookie': 'pass/free-14.webp',
  'b-s1': 'pass/free-20.webp',
  'b-s1-gold': 'pass/prem-17.webp',
  'b-legend': 'pass/prem-18.webp',
  'cb-double': 'pass/combo-double.webp',
  'cb-triple': 'pass/combo-triple.webp',
  'cb-ice': 'pass/combo-ice.webp',
  'v-royal': 'pass/prem-19.webp',
  'bg-simple': 'pass/bg-simple.webp',
  'bg-pattern': 'pass/bg-pattern.webp',
  'bg-laurel': 'pass/bg-laurel.webp',
  'bg-throne': 'pass/hall-throne.webp',
  'bg-throne-hall': 'pass/bg-throne-hall.webp',
  // Season 02
  'f-s2-ice': 'pass/s2-f-ice.webp',
  'f-s2-crown': 'pass/s2-f-crown.webp',
  'f-s2-king': 'pass/s2-f-king.webp',
  'f-s2-wood': 'pass/s2-f-wood.webp',
  'b-s2': 'pass/s2-b-s2.webp',
  'b-s2-gold': 'pass/s2-b-s2-gold.webp',
  'v-fireworks': 'pass/s2-fireworks.webp',
  'bg-s2-night': 'pass/s2-bg-night.webp',
  'bg-s2-castle': 'pass/s2-bg-castle.webp',
  'bg-s2-aurora': 'pass/s2-bg-aurora.webp',
};

/** status emoji pictures (shown next to the name) */
export const EMOJI_ART: Record<string, string> = {
  'em-cool': 'pass/emoji-cool.webp',
  'em-king': 'pass/emoji-king.webp',
  'em-fire': 'pass/emoji-fire.webp',
  'em-hood': 'pass/emoji-hood.webp',
  'em-dragon': 'pass/emoji-dragon.webp',
  'em-bolt': 'pass/emoji-bolt.webp',
  'em-gem': 'pass/emoji-gem.webp',
  'em-cup': 'pass/emoji-cup.webp',
  'e-win': 'pass/free-13.webp',
  // Season 02 stickers
  'em-s2-flake': 'pass/s2-st-flake.webp',
  'em-s2-snowman': 'pass/s2-st-snowman.webp',
  'em-s2-tree': 'pass/s2-st-tree.webp',
  'em-s2-deer': 'pass/s2-st-deer.webp',
  'em-s2-santa': 'pass/s2-st-santa.webp',
  'em-s2-snow': 'pass/s2-em-snow.webp',
  // Season 03
  'em-s3-flake': 'pass/s3-em-flake.webp',
  'em-s3-wolf': 'pass/s3-em-wolf.webp',
  'em-s3-fire': 'pass/s3-em-fire.webp',
  'em-s3-phoenix': 'pass/s3-em-phoenix.webp',
  'em-s3-dragon': 'pass/s3-em-dragon.webp',
};

export interface PassPrice {
  /** old so'm price (not shown: digital goods in Telegram are sold for Stars) */
  som: number;
  /** Premium price in Telegram Stars */
  stars: number;
  /** price before the discount (struck through); the discount is shown as a percent */
  starsBefore?: number;
}
export const DEFAULT_PRICE: PassPrice = { som: 11_900, stars: 50, starsBefore: 55 };
/** who opens Premium for players paying in so'm (they write to this Telegram account, the admin gives Premium) */
export const PASS_ADMIN_USERNAME = 'Flect_stars';
/** discount in whole percent (55 → 50 = 10%) */
export const priceDiscount = (p: PassPrice) => (p.starsBefore && p.starsBefore > p.stars ? Math.ceil((1 - p.stars / p.starsBefore) * 100) : 0);

/** Coins a reward pays now (a box needs its roll; an owned item pays its fallback). */
export function rewardCoins(r: Reward, alreadyOwned: boolean, roll = 0): number {
  if (r.kind === 'coins') return Number(r.value) || 0;
  if (r.kind === 'item') return alreadyOwned ? r.fallbackCoins : 0;
  if (r.kind === 'box') {
    const lo = r.min ?? 0;
    const hi = Math.max(lo, r.max ?? lo);
    return lo + Math.floor(Math.max(0, Math.min(0.999999, roll)) * (hi - lo + 1));
  }
  return 0;
}

/** Sum of fixed coins a track pays (boxes at their average, items as not owned). */
export const trackCoins = (rewards: Reward[], track: Track) =>
  rewards
    .filter((r) => r.track === track)
    .reduce((s, r) => s + (r.kind === 'box' ? (r.pool ? 0 : ((r.min ?? 0) + (r.max ?? 0)) / 2) : rewardCoins(r, false)), 0);

/* ------------------------------------------------------------------ board (what the UI shows) */
export type RewardState = 'locked' | 'ready' | 'claimed' | 'elite_locked';
export interface RewardView extends Reward {
  state: RewardState;
}
export interface PassBoard {
  season: Season;
  xp: number;
  level: LevelInfo;
  elite: boolean;
  price: PassPrice;
  today: XpResult;
  checkedInToday: boolean;
  rewards: RewardView[];
  readyCount: number;
  /** strongest XP booster active today (percent) */
  boostToday: number;
  /** XP really earned this season (the beta "everything open" switch does not change it) */
  earned: number;
}

export const claimKey = (level: number, track: Track) => `${track}:${level}`;

export function buildPass(
  season: Season,
  a: SeasonActivity,
  rules: XpRules,
  rewards: Reward[],
  claims: string[],
  elite: boolean,
  price: PassPrice,
  now: number,
  boosts: XpBoost[] = [],
  /** beta showcase: treat the season as finished (every level reached) */
  allOpen = false,
): PassBoard {
  const xp = seasonXp(a, season, rules, elite, now, boosts);
  const earned = xp.total;
  // the XP bar always shows what was really earned; the beta "everything open" switch only unlocks the rewards
  const lv = levelOf(xp.total);
  const openTo = allOpen ? MAX_LEVEL : lv.level;
  const done = new Set(claims);
  const views = [...rewards]
    .sort((x, y) => x.level - y.level || (x.track === y.track ? 0 : x.track === 'free' ? -1 : 1))
    .map((r): RewardView => {
      const k = claimKey(r.level, r.track);
      const state: RewardState = done.has(k)
        ? 'claimed'
        : r.level > openTo
          ? 'locked'
          : r.track === 'elite' && !elite
            ? 'elite_locked'
            : 'ready';
      return { ...r, state };
    });
  return {
    season,
    xp: xp.total,
    level: lv,
    elite,
    price,
    today: xp,
    checkedInToday: a.checkins.includes(tashkentDay(now)),
    rewards: views,
    readyCount: views.filter((v) => v.state === 'ready').length,
    earned,
    boostToday:
      Math.max(
        boostPct(boosts.filter((b) => b.until - b.from >= DAY_MS), tashkentDay(now)),
        boosts.filter((b) => b.until - b.from < DAY_MS && now >= b.from && now < b.until).reduce((m, b) => Math.max(m, b.pct), 0),
      ) + (elite ? rules.eliteBoostPct : 0),
  };
}

export type PassClaimError = 'unknown' | 'locked' | 'elite' | 'already';
export type PassClaimCheck = { ok: true; reward: Reward } | { ok: false; error: PassClaimError };
export function checkPassClaim(board: PassBoard, level: number, track: Track): PassClaimCheck {
  const r = board.rewards.find((x) => x.level === level && x.track === track);
  if (!r) return { ok: false, error: 'unknown' };
  if (r.state === 'claimed') return { ok: false, error: 'already' };
  if (r.state === 'locked') return { ok: false, error: 'locked' };
  if (r.state === 'elite_locked') return { ok: false, error: 'elite' };
  return { ok: true, reward: r };
}
