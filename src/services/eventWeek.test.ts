import { describe, expect, test } from 'bun:test';
import { betaNextDay, betaRestart, betaTryTitle, friendOver, weekAt, weekAward, weekTitle, weekView } from './eventWeek.ts';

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
  test('with the same friend the first 5 games a day count, lost ones too', () => {
    clean();
    if (weekAt(Date.now()).day === 6) betaNextDay();
    expect(weekAward('l', { result: 'loss', against: 'friend', foe: 'Ali' })).toBe(0);
    for (let i = 0; i < 4; i++) expect(weekAward(`a${i}`, { result: 'win', against: 'friend', foe: 'Ali' })).toBe(3);
    expect(friendOver('Ali')).toBe(false);
    expect(weekAward('a5', { result: 'win', against: 'friend', foe: 'Ali' })).toBe(0);
    expect(friendOver('Ali')).toBe(true);
    expect(weekAward('v', { result: 'win', against: 'friend', foe: 'Vali' })).toBe(3); // another friend
    betaNextDay();
    expect(weekAward('n', { result: 'win', against: 'friend', foe: 'Ali' })).toBe(3);
    expect(weekView()).toMatchObject({ points: 18, wins: 6 });
  });
  test('no daily limit: 30 easy wins are 30 points; a new week starts at 0', () => {
    clean();
    for (let i = 0; i < 30; i++) weekAward(`a${i}`, { result: 'win', against: 'easy' });
    expect(weekView()).toMatchObject({ points: 30, today: 30, wins: 30 });
    weekAward('a0', { result: 'win', against: 'easy' }); // the first game's page reloaded
    expect(weekView().points).toBe(30);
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
