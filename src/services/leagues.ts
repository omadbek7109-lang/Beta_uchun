/**
 * Leagues — a name and a shield colour for a rating band. Pure arithmetic on the rating the app already has, so it costs
 * the server nothing. Bands follow the level scale (start 1200 = Bronze, Level 2 at 1300 = Silver …).
 */
export type LeagueKey = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'master';

export interface League {
  key: LeagueKey;
  /** lowest rating of the band */
  min: number;
  /** lowest rating of the next band, null for the top one */
  next: number | null;
  /** shield colours: light, mid, dark */
  colors: [string, string, string];
}

const BANDS: Array<Omit<League, 'next'>> = [
  { key: 'bronze', min: 0, colors: ['#ffd2a6', '#d98a4e', '#7a3f16'] },
  { key: 'silver', min: 1300, colors: ['#ffffff', '#c3cedd', '#5b6b82'] },
  { key: 'gold', min: 1500, colors: ['#fff3b0', '#f2c24a', '#9a6408'] },
  { key: 'platinum', min: 1700, colors: ['#e6fffb', '#6ee7d8', '#0f766e'] },
  { key: 'diamond', min: 1900, colors: ['#e0f2ff', '#7cc4ff', '#1d4ed8'] },
  { key: 'master', min: 2200, colors: ['#ffe4f1', '#e879c6', '#7e1d6b'] },
];

export const LEAGUES: League[] = BANDS.map((b, i) => ({ ...b, next: BANDS[i + 1]?.min ?? null }));

export function leagueOf(rating: number): League {
  let out = LEAGUES[0];
  for (const l of LEAGUES) if (rating >= l.min) out = l;
  return out;
}

/** "Top N%" for a rank among `total` players (at least 1%). */
export function topPercent(rank: number | null | undefined, total: number | null | undefined): number | null {
  if (!rank || !total) return null;
  return Math.max(1, Math.ceil((rank / total) * 100));
}
