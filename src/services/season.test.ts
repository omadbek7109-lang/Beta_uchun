import { describe, expect, test } from 'bun:test';
import { isIceFire, isWinter } from './season.ts';

describe('winter season dates (Tashkent)', () => {
  test('1 Dec – 10 Jan is winter, and as long as Season 03 lasts', () => {
    expect(isWinter(Date.UTC(2026, 11, 1, 0, 0))).toBe(true); // 05:00 Tashkent, 1 Dec
    expect(isWinter(Date.UTC(2026, 11, 10, 12))).toBe(true);
    expect(isWinter(Date.UTC(2027, 0, 10, 12))).toBe(true);
    expect(isWinter(Date.UTC(2027, 0, 20))).toBe(true);
  });
  test('outside the dates it is the normal look', () => {
    expect(isWinter(Date.UTC(2027, 0, 23, 19, 30))).toBe(false); // 00:30 on 24 Jan in Tashkent
    expect(isWinter(Date.UTC(2027, 11, 31))).toBe(true);
    expect(isWinter(Date.UTC(2028, 0, 10, 19, 30))).toBe(false); // 00:30 on 11 Jan in Tashkent
    expect(isWinter(Date.UTC(2026, 10, 30, 18, 0))).toBe(false); // 23:00 on 30 Nov in Tashkent
    expect(isWinter(Date.UTC(2026, 5, 15))).toBe(false);
  });
  test('Season 03 "Muz va Olov" dates', () => {
    expect(isIceFire(Date.UTC(2026, 11, 29, 18, 59))).toBe(false);
    expect(isIceFire(Date.UTC(2026, 11, 29, 19, 0))).toBe(true); // 00:00 on 30 Dec in Tashkent
    expect(isIceFire(Date.UTC(2027, 0, 23, 19, 0))).toBe(false);
  });
  test('the page intro (index.html) uses the same Season 03 dates', async () => {
    const { readFileSync } = await import('node:fs');
    const dates = (f: string) => readFileSync(f, 'utf8').match(/Date\.parse\('[^']+'\)/g)?.slice(0, 2);
    expect(dates('src/index.html')).toEqual(dates('src/services/season.ts'));
  });
});
