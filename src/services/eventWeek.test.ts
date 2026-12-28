import { describe, expect, test } from 'bun:test';
import { DAY_CAP, betaNextDay, betaRestart, betaTryTitle, weekAt, weekAward, weekTitle, weekView } from './eventWeek.ts';

const g = globalThis as any;
const clean = () => {
  const m = new Map<string, string>();
  g.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k) };
  g.window = { dispatchEvent: () => true, addEventListener() {}, removeEventListener() {} };
  betaRestart();
};
const nextWeek = () => {
  const end = weekView().weekEndsAt;
  do betaNextDay();
  while (weekView().weekEndsAt === end);
};

describe('Event: haftalik reyting', () => {
  test('the week is Monday–Sunday in Tashkent', () => {
    expect(weekAt(Date.UTC(2026, 11, 28, 14))).toEqual({ week: '2026-12-28', day: 0, endsAt: Date.UTC(2026, 11, 28, 19) });
    expect(weekAt(Date.UTC(2026, 11, 28, 19)).day).toBe(1); // 00:00 Tuesday in Tashkent
    expect(weekAt(Date.UTC(2027, 0, 3, 18, 59))).toMatchObject({ week: '2026-12-28', day: 6 });
    expect(weekAt(Date.UTC(2027, 0, 3, 19))).toMatchObject({ week: '2027-01-04', day: 0 });
  });
  test('points by the opponent, once per game', () => {
    clean();
    expect(weekAward('a', { result: 'win', against: 'easy' })).toBe(1);
    expect(weekAward('b', { result: 'win', against: 'medium' })).toBe(2);
    expect(weekAward('b', { result: 'win', against: 'medium' })).toBe(2); // the same game again
    expect(weekAward('c', { result: 'win', against: 'hard' })).toBe(3);
    expect(weekAward('d', { result: 'loss', against: 'hard' })).toBe(0);
    expect(weekAward('e', { result: 'draw', against: 'easy' })).toBe(1);
    expect(weekView()).toMatchObject({ points: 7, today: 7, wins: 3 });
  });
  test('one friend win a day', () => {
    clean();
    expect(weekAward('a', { result: 'win', against: 'friend' })).toBe(3);
    expect(weekAward('b', { result: 'win', against: 'friend' })).toBe(0);
    betaNextDay();
    expect(weekAward('c', { result: 'win', against: 'friend' })).toBe(3);
  });
  test('the daily cap; a new day goes on, a new week starts at 0', () => {
    clean();
    if (weekAt(Date.now()).day === 6) betaNextDay();
    for (let i = 0; i < 9; i++) weekAward(`a${i}`, { result: 'win', against: 'hard' });
    expect(weekView()).toMatchObject({ points: DAY_CAP, today: DAY_CAP });
    betaNextDay();
    weekAward('x', { result: 'win', against: 'medium' });
    expect(weekView()).toMatchObject({ points: DAY_CAP + 2, today: 2 });
    nextWeek();
    expect(weekView()).toMatchObject({ points: 0, today: 0, wins: 0 });
  });
  test('"Hafta qiroli": worn for the week after the win, then it is gone, the count stays', () => {
    clean();
    weekAward('a', { result: 'win', against: 'easy' });
    expect(weekTitle()).toEqual({ active: false, times: 0 }); // not before the week is over
    nextWeek();
    expect(weekTitle()).toEqual({ active: true, times: 1 });
    weekAward('b', { result: 'win', against: 'easy' });
    nextWeek();
    expect(weekTitle()).toEqual({ active: true, times: 2 });
    nextWeek(); // no points
    expect(weekTitle()).toEqual({ active: false, times: 2 });
  });
  test('the title is only for the very next week', () => {
    clean();
    weekAward('a', { result: 'win', against: 'easy' });
    g.localStorage.setItem('dameobeta.eventweek.shift', '14'); // the app was closed for two weeks
    expect(weekTitle()).toEqual({ active: false, times: 1 });
  });
  test('beta: trying the title on does not touch the real one', () => {
    clean();
    betaTryTitle(true);
    expect(weekTitle()).toEqual({ active: true, times: 0 });
    betaTryTitle(false);
    expect(weekTitle()).toEqual({ active: false, times: 0 });
  });
});
