import { describe, expect, test } from 'bun:test';
import { boostedRatingDelta } from './demo.ts';
import { DEFAULT_REWARDS } from './core.ts';

describe('Rating Booster', () => {
  test('raises only the rating won in a win', () => {
    expect(boostedRatingDelta(20, 10)).toBe(22);
    expect(boostedRatingDelta(20, 30)).toBe(26);
    expect(boostedRatingDelta(-15, 30)).toBe(-15);
    expect(boostedRatingDelta(0, 30)).toBe(0);
    expect(boostedRatingDelta(20, 0)).toBe(20);
  });
  test('Season 02: Free +10% for 2 h, Premium +30% for 6 h', () => {
    const r = DEFAULT_REWARDS.filter((x) => x.kind === 'xp_boost' && x.target === 'rating');
    const free = r.find((x) => x.track === 'free');
    const prem = r.find((x) => x.track === 'elite');
    expect(free?.value).toBe('10');
    expect(free?.hours).toBe(2);
    expect(prem?.value).toBe('30');
    expect(prem?.hours).toBe(6);
  });
});
