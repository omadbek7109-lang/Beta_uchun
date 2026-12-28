/**
 * "Haftalik reyting" of the Event games (owner, 29 Dec 2026: points for every Event game; the 7-day challenge is gone).
 * Monday to Sunday, Tashkent time. A win against the bot: easy 1, medium 2, hard 3 points; against a friend online 3, a draw 1.
 *  - no daily limit (owner's decision, 29 Dec 2026): every game costs tickets, who plays more collects more;
 *  - with the same friend only the first FRIEND_GAMES games of a day count, as in the main rating.
 * Beta: kept on this phone only, so there is no table of players yet; main DAMEO needs the server for points and prizes.
 */
import { useEffect, useState } from 'react';
import { readJSON, writeJSON } from './localStore.ts';
import { DAY_MS, dayStartUtc, tashkentDay } from './pass/core.ts';

const KEY = 'dameobeta.eventweek.v2';
/** "Hafta qiroli": last week's first place carries the title beside the name for one week, then it goes to the next winner */
const TITLE_KEY = 'dameobeta.eventweek.title';
/** beta: the owner puts the title on by hand to see it everywhere; it stays until taken off */
const TRY_KEY = 'dameobeta.eventweek.titletry';
const SHIFT_KEY = 'dameobeta.eventweek.shift';
export const WEEK_EVENT = 'dameobeta:eventweek';

export const BOT_POINTS = { easy: 1, medium: 2, hard: 3 } as const;
export const FRIEND_POINTS = 3;
export const DRAW_POINTS = 1;
/** games a day with the same opponent that count */
export const FRIEND_GAMES = 5;

interface State {
  /** Monday, YYYY-MM-DD */
  week: string;
  /** points of each day, Monday first */
  days: number[];
  /** games with each friend, by `day:name`. Beta: a friend is known by his name only */
  foes?: Record<string, number>;
  wins: number;
  /** games already counted */
  ids: Record<string, number>;
}

/** Monday of the Tashkent week, today's index (0 = Monday), and when today ends */
export function weekAt(ts: number): { week: string; day: number; endsAt: number } {
  const start = dayStartUtc(tashkentDay(ts));
  const day = (new Date(`${tashkentDay(ts)}T00:00:00Z`).getUTCDay() + 6) % 7;
  return { week: tashkentDay(start - day * DAY_MS + 1), day, endsAt: start + DAY_MS };
}

/** beta: "next day" button, so the owner need not wait a week to try it */
export const weekNow = () => Date.now() + readJSON<number>(SHIFT_KEY, 0) * DAY_MS;
export function betaNextDay() {
  writeJSON(SHIFT_KEY, readJSON<number>(SHIFT_KEY, 0) + 1);
  window.dispatchEvent(new Event(WEEK_EVENT));
}
export function betaRestart() {
  writeJSON(SHIFT_KEY, 0);
  writeJSON(TITLE_KEY, NO_TITLE);
  writeJSON(TRY_KEY, false);
  save(fresh(weekAt(Date.now()).week));
}

const NO_TITLE = { week: '', times: 0 };
const fresh = (week: string): State => ({ week, days: Array(7).fill(0), foes: {}, wins: 0, ids: {} });
function load(): State {
  const { week } = weekAt(weekNow());
  const s = readJSON<State | null>(KEY, null);
  if (s && s.week === week && s.days?.length === 7) return s;
  const now = fresh(week);
  if (s?.week && s.days?.length === 7) {
    // a new week. Beta: this phone's table has one player, so any points are enough for first place
    const next = tashkentDay(dayStartUtc(s.week) + 7 * DAY_MS + 1);
    if (s.week < week && s.days.some((d) => d > 0)) writeJSON(TITLE_KEY, { week: next, times: titleState().times + 1 });
    writeJSON(KEY, now);
  }
  return now;
}

interface TitleState {
  /** the week (Monday) in which the title is worn */
  week: string;
  times: number;
}
const titleState = () => readJSON<TitleState>(TITLE_KEY, NO_TITLE);
export const titleTry = () => readJSON<boolean>(TRY_KEY, false);
export function betaTryTitle(on: boolean) {
  writeJSON(TRY_KEY, on);
  window.dispatchEvent(new Event(WEEK_EVENT));
}
export function weekTitle(): { active: boolean; times: number } {
  const { week } = load();
  const s = titleState();
  return { active: s.week === week || titleTry(), times: s.times };
}
function save(s: State) {
  writeJSON(KEY, s);
  window.dispatchEvent(new Event(WEEK_EVENT));
}

export interface WeekView {
  weekEndsAt: number;
  points: number;
  today: number;
  wins: number;
}
export function weekView(): WeekView {
  const { day, endsAt } = weekAt(weekNow());
  const s = load();
  return { weekEndsAt: endsAt + (6 - day) * DAY_MS, points: s.days.reduce((n, d) => n + d, 0), today: s.days[day], wins: s.wins };
}

export interface GameEnd {
  result: 'win' | 'draw' | 'loss';
  /** the bot's level, or a friend online */
  against: keyof typeof BOT_POINTS | 'friend';
  /** the friend's name */
  foe?: string;
}
/** a finished Event game, once per id → the points it gave */
export function weekAward(id: string, g: GameEnd): number {
  const s = load();
  if (id in s.ids) return s.ids[id];
  const { day } = weekAt(weekNow());
  let pts = g.result === 'win' ? (g.against === 'friend' ? FRIEND_POINTS : BOT_POINTS[g.against]) : g.result === 'draw' ? DRAW_POINTS : 0;
  if (g.against === 'friend') {
    const k = `${day}:${g.foe ?? ''}`;
    s.foes = { ...s.foes, [k]: (s.foes?.[k] ?? 0) + 1 };
    if (s.foes[k] > FRIEND_GAMES) pts = 0;
  }
  s.days[day] += pts;
  if (g.result === 'win' && pts) s.wins++;
  s.ids = Object.fromEntries([...Object.entries(s.ids).slice(-300), [id, pts]]);
  save(s);
  return pts;
}

/** today's games with this friend are already over the limit */
export function friendOver(foe: string): boolean {
  return (load().foes?.[`${weekAt(weekNow()).day}:${foe}`] ?? 0) > FRIEND_GAMES;
}

export function useWeek(): WeekView {
  const [v, setV] = useState(weekView);
  useEffect(() => {
    const on = () => setV(weekView());
    window.addEventListener(WEEK_EVENT, on);
    const id = window.setInterval(on, 30_000); // the hours left, and midnight
    return () => {
      window.removeEventListener(WEEK_EVENT, on);
      window.clearInterval(id);
    };
  }, []);
  return v;
}

export function useWeekTitle(): { active: boolean; times: number } {
  const [v, setV] = useState(weekTitle);
  useEffect(() => {
    const on = () => setV((o) => {
      const n = weekTitle();
      return n.active === o.active && n.times === o.times ? o : n;
    });
    window.addEventListener(WEEK_EVENT, on);
    const id = window.setInterval(on, 60_000);
    return () => {
      window.removeEventListener(WEEK_EVENT, on);
      window.clearInterval(id);
    };
  }, []);
  return v;
}
