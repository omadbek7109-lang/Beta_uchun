import { describe, expect, test } from 'bun:test';
import { LEVEL_100_RATING, levelOf, levelTone } from './levels.ts';

describe('levels', () => {
  test('table boundaries', () => {
    const cases: Array<[number, number]> = [
      [0, 1], [1200, 1], [1299, 1], [1300, 2], [1399, 2], [1400, 3], [1499, 3], [1500, 4], [1600, 5],
      [2000, 9], [2099, 9], [2100, 10], [2900, 18], [7526, 64], [11_099, 99], [11_100, 100], [11_604, 100], [40_000, 100],
    ];
    for (const [r, l] of cases) expect(levelOf(r).level).toBe(l);
  });
  test('Level 100 starts at 11 100', () => {
    expect(LEVEL_100_RATING).toBe(11_100);
  });
  test('new player (1200) is Level 1 with 100 points to Level 2', () => {
    const l = levelOf(1200);
    expect(l.level).toBe(1);
    expect(l.next! - 1200).toBe(100);
  });
  test('level 100 has no next level', () => {
    expect(levelOf(11_150).next).toBeNull();
  });
  test('an Afsona stays Level 100 even after the rating drops', () => {
    const l = levelOf(10_400, { legend: true });
    expect(l.level).toBe(100);
    expect(l.locked).toBe(true);
    expect(levelOf(10_400).level).toBe(93);
  });
  test('badge tones', () => {
    expect(levelTone(1)).toBe('1');
    expect(levelTone(10)).toBe('1');
    expect(levelTone(64)).toBe('7');
    expect(levelTone(99)).toBe('10');
    expect(levelTone(100)).toBe('legend');
  });
});
