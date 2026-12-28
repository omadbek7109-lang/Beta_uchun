/**
 * "Event haftaligi" (owner's idea, 25 Dec 2026; beta, 28 Dec): one week, Monday to Sunday, Tashkent time. Every day has its own
 * mode; win it once that day against the bot (same level for everyone), however many games it takes. Rating: more days won is
 * higher; equal days → fewer tries. The hub follows the owner's mock-up (28 Dec): main, weekly rating, prizes, rules.
 *  - the first try of each day is free, more tries cost the mode's tickets: nobody has to pay to take part for the prize;
 *  - bot only: against a friend the win could be a gift;
 *  - a day that is over cannot be won any more. A game begun before midnight counts for the day it began.
 * Beta: kept on this phone only, so there is no table of players yet; main DAMEO needs the server for tries, wins and prizes.
 */
import { useEffect, useState } from 'react';
import { TICKET_COST, enterWithPass, newPass, spendTickets, type TicketMode } from './eventTickets.ts';
import { readJSON, writeJSON } from './localStore.ts';
import { DAY_MS, dayStartUtc, tashkentDay } from './pass/core.ts';

/** Monday … Sunday */
export const WEEK_PLAN: TicketMode[] = ['seyf', 'quiz', 'kings', 'bomb', 'reverse', 'fog', 'wheel'];
const KEY = 'dameobeta.eventweek.v1';
/** "Hafta qiroli": last week's first place carries the title beside the name for one week, then it goes to the next winner */
const TITLE_KEY = 'dameobeta.eventweek.title';
/** beta: the owner puts the title on by hand to see it everywhere; it stays until taken off */
const TRY_KEY = 'dameobeta.eventweek.titletry';
const SHIFT_KEY = 'dameobeta.eventweek.shift';
export const WEEK_EVENT = 'dameobeta:eventweek';

export interface WeekDay {
  tries: number;
  /** tries it took; 0 = not won */
  won: number;
}
interface State {
  /** Monday, YYYY-MM-DD */
  week: string;
  days: WeekDay[];
  /** games opened from the weekly: pass → day, and whether the try was already counted */
  passes: Record<string, { day: number; in: boolean }>;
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
const fresh = (week: string): State => ({ week, days: WEEK_PLAN.map(() => ({ tries: 0, won: 0 })), passes: {} });
function load(): State {
  const { week } = weekAt(weekNow());
  const s = readJSON<State | null>(KEY, null);
  if (s && s.week === week && s.days?.length === 7) return s;
  const now = fresh(week);
  if (s?.week && s.days?.length === 7) {
    // a new week. Beta: this phone's table has one player, so one won day is enough for first place
    const next = tashkentDay(dayStartUtc(s.week) + 7 * DAY_MS + 1);
    if (s.week < week && s.days.some((d) => d.won)) writeJSON(TITLE_KEY, { week: next, times: titleState().times + 1 });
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
  day: number;
  /** end of today, end of the week */
  endsAt: number;
  weekEndsAt: number;
  days: WeekDay[];
  mode: TicketMode;
  /** price of the next try today; 0 = free */
  cost: number;
  done: number;
  /** tries the won days took; allTries: every try of the week */
  tries: number;
  allTries: number;
}
export function weekView(): WeekView {
  const { day, endsAt } = weekAt(weekNow());
  const { days } = load();
  const mode = WEEK_PLAN[day];
  return { day, endsAt, weekEndsAt: endsAt + (6 - day) * DAY_MS, days, mode, cost: days[day].tries === 0 ? 0 : TICKET_COST[mode], done: days.filter((d) => d.won).length, tries: days.reduce((n, d) => n + d.won, 0), allTries: days.reduce((n, d) => n + d.tries, 0) };
}

/** opens today's game: a pass that belongs to the weekly */
export function weekGameUrl(): string {
  const { day } = weekAt(weekNow());
  const s = load();
  const pass = `w${newPass()}`;
  s.passes = Object.fromEntries([...Object.entries(s.passes).slice(-20), [pass, { day, in: false }]]);
  save(s);
  const mode = WEEK_PLAN[day];
  return `/event/${mode}?lvl=medium&t=${pass}${mode === 'wheel' ? '&every=3' : ''}`;
}
export const isWeekPass = (pass: string | null | undefined) => !!pass && !!load().passes[pass];

/** the game starts: a weekly try is counted once (first of the day free); any other game pays as before */
export function enterEvent(mode: TicketMode, pass: string): boolean {
  const s = load();
  const p = s.passes[pass];
  if (!p) return enterWithPass(mode, pass);
  if (p.in) return true;
  if (s.days[p.day].tries > 0 && !spendTickets(mode)) return false;
  p.in = true;
  s.days[p.day].tries++;
  save(s);
  return true;
}
export function weekWon(pass: string | null | undefined) {
  if (!pass) return;
  const s = load();
  const p = s.passes[pass];
  if (!p?.in || s.days[p.day].won) return;
  s.days[p.day].won = s.days[p.day].tries;
  save(s);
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
