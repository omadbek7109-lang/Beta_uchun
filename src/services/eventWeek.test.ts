import { describe, expect, test } from 'bun:test';
import { buyPack, ticketBalance } from './eventTickets.ts';
import { WEEK_PLAN, betaNextDay, betaRestart, betaTryTitle, enterEvent, isWeekPass, weekAt, weekGameUrl, weekTitle, weekView, weekWon } from './eventWeek.ts';

const g = globalThis as any;
const passOf = (url: string) => new URLSearchParams(url.split('?')[1]).get('t')!;

const clean = () => {
  const m = new Map<string, string>();
  g.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k) };
  g.window = { dispatchEvent: () => true, addEventListener() {}, removeEventListener() {} };
};

describe('Event haftaligi', () => {
  test('the week is Monday–Sunday in Tashkent', () => {
    expect(weekAt(Date.UTC(2026, 11, 28, 14))).toEqual({ week: '2026-12-28', day: 0, endsAt: Date.UTC(2026, 11, 28, 19) });
    expect(weekAt(Date.UTC(2026, 11, 28, 19)).day).toBe(1); // 00:00 Tuesday in Tashkent
    expect(weekAt(Date.UTC(2027, 0, 3, 18, 59))).toMatchObject({ week: '2026-12-28', day: 6 });
    expect(weekAt(Date.UTC(2027, 0, 3, 19))).toMatchObject({ week: '2027-01-04', day: 0 });
    expect(new Set(WEEK_PLAN).size).toBe(7);
  });
  test('first try of the day is free, the next ones cost tickets; one page = one try', () => {
    clean();
    betaRestart();
    const had = ticketBalance();
    const { mode } = weekView();
    const a = passOf(weekGameUrl());
    expect(isWeekPass(a)).toBe(true);
    expect([enterEvent(mode, a), enterEvent(mode, a)]).toEqual([true, true]);
    expect([ticketBalance(), weekView().days[weekView().day].tries]).toEqual([had, 1]);
    const cost = weekView().cost;
    expect(cost).toBeGreaterThan(0);
    const b = passOf(weekGameUrl());
    expect(enterEvent(mode, b)).toBe(true);
    expect(ticketBalance()).toBe(had - cost);
    weekWon(b);
    weekWon(a);
    expect(weekView()).toMatchObject({ done: 1, tries: 2 });
  });
  test('without tickets a second try does not start and is not counted', () => {
    clean();
    betaRestart();
    const { mode, day } = weekView();
    for (let i = 0; i < 9; i++) enterEvent(mode, passOf(weekGameUrl()));
    const n = weekView().days[day].tries;
    expect(n).toBeLessThan(9);
    expect(enterEvent(mode, passOf(weekGameUrl()))).toBe(false);
    expect(weekView().days[day].tries).toBe(n);
    buyPack('p50');
    expect(enterEvent(mode, passOf(weekGameUrl()))).toBe(true);
  });
  test('a win counts only for a started weekly game; a new week starts empty', () => {
    clean();
    betaRestart();
    weekWon(passOf(weekGameUrl())); // never started
    weekWon('other');
    expect(weekView().done).toBe(0);
    const { mode, day } = weekView();
    const p = passOf(weekGameUrl());
    enterEvent(mode, p);
    weekWon(p);
    expect(weekView().done).toBe(1);
    for (let i = day; i < 7; i++) betaNextDay();
    expect(weekView()).toMatchObject({ day: 0, done: 0 });
  });
  test('"Hafta qiroli": worn for the week after the win, then it is gone, the count stays', () => {
    clean();
    betaRestart();
    const winToday = () => {
      const p = passOf(weekGameUrl());
      enterEvent(weekView().mode, p);
      weekWon(p);
    };
    const nextWeek = () => {
      do betaNextDay();
      while (weekView().day !== 0);
    };
    winToday();
    expect(weekTitle()).toEqual({ active: false, times: 0 }); // not before the week is over
    nextWeek();
    expect(weekTitle()).toEqual({ active: true, times: 1 });
    winToday();
    nextWeek();
    expect(weekTitle()).toEqual({ active: true, times: 2 });
    nextWeek(); // nothing won
    expect(weekTitle()).toEqual({ active: false, times: 2 });
    betaRestart();
    expect(weekTitle()).toEqual({ active: false, times: 0 });
  });
  test('the title is only for the very next week', () => {
    clean();
    betaRestart();
    const p = passOf(weekGameUrl());
    enterEvent(weekView().mode, p);
    weekWon(p);
    g.localStorage.setItem('dameobeta.eventweek.shift', '14'); // the app was closed for two weeks
    expect(weekTitle()).toEqual({ active: false, times: 1 });
  });
  test('beta: trying the title on does not touch the real one', () => {
    clean();
    betaRestart();
    betaTryTitle(true);
    expect(weekTitle()).toEqual({ active: true, times: 0 });
    betaTryTitle(false);
    expect(weekTitle()).toEqual({ active: false, times: 0 });
  });
});
