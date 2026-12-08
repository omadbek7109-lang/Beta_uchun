/**
 * DAMEO levels (from rating), same as main DAMEO:
 *   Level 1: 0–1299 · Level 2: 1300–1399 · … one level per 100 points … · Level 100: 11 100+
 * New players start at 1200 → Level 1. Rating up → level up; rating down → level down —
 * except for an Afsona (reached 11 100 once): their level stays at 100 forever (see prestige.ts).
 */
export const MAX_LEVEL = 100;
export const LEVEL_100_RATING = 1300 + (MAX_LEVEL - 2) * 100; // 11 100

export interface LevelInfo {
  level: number; // 1..100
  min: number; // first rating of this level
  next: number | null; // first rating of the next level (null at level 100)
  progress: number; // 0..1 within the level
  /** level held at 100 because the player is an Afsona */
  locked: boolean;
}

export function levelOf(rating: number, opts: { legend?: boolean } = {}): LevelInfo {
  if (opts.legend || rating >= LEVEL_100_RATING) return { level: MAX_LEVEL, min: LEVEL_100_RATING, next: null, progress: 1, locked: !!opts.legend };
  const level = rating < 1300 ? 1 : Math.min(MAX_LEVEL, Math.floor((rating - 1300) / 100) + 2);
  const min = level === 1 ? 0 : 1300 + (level - 2) * 100;
  const next = level === 1 ? 1300 : min + 100;
  const span = level === 1 ? 1300 - 1000 : 100; // level 1 bar fills from 1000 so it is not always ~full
  const from = level === 1 ? 1000 : min;
  const progress = Math.max(0, Math.min(1, (rating - from) / span));
  return { level, min, next, progress, locked: false };
}

/** CSS colour step for level badges (the stylesheet has 10 steps; 100 gets its own legend look) */
export const levelTone = (level: number) => (level >= MAX_LEVEL ? 'legend' : String(Math.max(1, Math.min(10, Math.ceil(level / 10)))));
