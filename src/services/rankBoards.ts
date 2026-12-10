/**
 * DAMEO BETA — Rating page boards that have no server yet (demo data, on-device only):
 *  - Mavsum: points won during the current 21-day Pass season (Winter Season 02).
 *  - Kunlik g'olib: rating won today (Tashkent day).
 *  - Taklif chempioni: friends invited during the day. A friend counts only after playing
 *    MIN_FRIEND_GAMES real games; ties go to whoever reached the score first.
 * The 🧸 for both day boards is given by an admin by hand (admin panel → "Ayiqcha"), never automatically.
 * Awards are kept in localStorage in the beta; the main app will keep them on the server.
 */
import type { Player } from '../types/models.ts';
import { DAY_MS, dayStartUtc, seasonAt, tashkentDay } from './pass/core.ts';
import { isLegend } from './legends.ts';

/** rating boards (Kunlik reyting, Mavsum) are for regular players only: an Afsona's rating is locked at 11 100 */
const regular = (players: Player[]) => players.filter((p) => !isLegend(p));

export const MIN_FRIEND_GAMES = 2;
export const BEAR_STARS = 15;

/** an invited friend is counted only after this many real (rated, vs human) games */
export const countsAsInvite = (friendGames: number) => friendGames >= MIN_FRIEND_GAMES;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const frac = (s: string) => (hash(s) % 10_000) / 10_000;

export interface BoardRow {
  player: Player;
  rank: number;
  points: number;
  /** invites only: friends who have not played 2 games yet */
  pending?: number;
  /** when the score was reached (tie-break: earlier wins) */
  reachedAt: number;
}

/** rank by points desc, then earliest reachedAt; players with 0 points are dropped (except `keep`) */
export function rankRows(rows: Omit<BoardRow, 'rank'>[], keep?: string): BoardRow[] {
  return rows
    .filter((r) => r.points > 0 || r.player.id === keep)
    .sort((a, b) => b.points - a.points || a.reachedAt - b.reachedAt || a.player.username.localeCompare(b.player.username))
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

export function msToMidnight(now = Date.now()): number {
  return dayStartUtc(tashkentDay(now)) + DAY_MS - now;
}

export function currentSeason(now = Date.now()) {
  const s = seasonAt(now);
  const dayN = Math.min(Math.max(1, Math.floor((now - s.start) / DAY_MS) + 1), Math.round((s.end - s.start) / DAY_MS));
  return { ...s, dayN, days: Math.round((s.end - s.start) / DAY_MS), left: Math.max(0, s.end - now) };
}

/** season points: stronger players earn more, scaled by how far the season has gone */
export function seasonBoard(players: Player[], now = Date.now(), meId?: string): BoardRow[] {
  const s = currentSeason(now);
  const day0 = s.start;
  return rankRows(
    regular(players).map((p) => {
      const skill = Math.min(1, Math.max(0, (p.rating - 900) / 2200));
      const f = frac(`${p.id}|s${s.n}`);
      const active = p.id === meId || f > 0.18;
      const pts = active ? Math.round((8 + skill * 46 + f * 30) * s.dayN * (0.6 + frac(`${p.id}|a${s.n}`) * 0.8)) : 0;
      return { player: p, points: p.id === meId ? Math.round(pts * 0.35) : pts, reachedAt: day0 + Math.floor(frac(`${p.id}|t${s.n}`) * (now - day0)) };
    }),
    meId,
  );
}

/** rating won today (only gains count, like the main app's daily rating) */
export function dailyBoard(players: Player[], now = Date.now(), meId?: string): BoardRow[] {
  const day = tashkentDay(now);
  const start = dayStartUtc(day);
  const passed = Math.max(0.05, (now - start) / DAY_MS);
  return rankRows(
    regular(players).map((p) => {
      const f = frac(`${p.id}|d${day}`);
      const pts = p.id === meId ? 0 : f < 0.35 ? 0 : Math.round((f - 0.3) * 120 * passed + (p.rating > 1700 ? 12 : 0) * passed);
      return { player: p, points: pts, reachedAt: start + Math.floor(frac(`${p.id}|dt${day}`) * (now - start)) };
    }),
    meId,
  );
}

/** friends invited today: `points` = counted (played 2+ games), `pending` = still need games */
export function inviteBoard(players: Player[], now = Date.now(), meId?: string): BoardRow[] {
  const day = tashkentDay(now);
  const start = dayStartUtc(day);
  const passed = Math.max(0.08, (now - start) / DAY_MS);
  return rankRows(
    players.map((p) => {
      const f = frac(`${p.id}|i${day}`);
      const counted = p.id === meId || f < 0.6 ? 0 : Math.max(1, Math.round(Math.pow((f - 0.6) / 0.4, 2) * 14 * passed));
      const pending = p.id === meId ? 0 : Math.floor(frac(`${p.id}|ip${day}`) * 4);
      return { player: p, points: counted, pending, reachedAt: start + Math.floor(frac(`${p.id}|it${day}`) * (now - start)) };
    }),
    meId,
  );
}

/* ------------------------------------------------------------ 🧸 awards (admin, by hand) */
export type BearKind = 'invite' | 'daily';
export interface BearAward {
  kind: BearKind;
  /** Tashkent day the board belongs to (YYYY-MM-DD) */
  day: string;
  userId: string;
  username: string;
  points: number;
  at: number;
}

const KEY = 'dameo.beta.bears';
export const BEARS_EVENT = 'dameo:bears';

export function listAwards(): BearAward[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? (v as BearAward[]) : [];
  } catch {
    return [];
  }
}

export const awardFor = (kind: BearKind, day: string, list = listAwards()) => list.find((a) => a.kind === kind && a.day === day) ?? null;

/** one bear per board per day; returns false if that day's bear was already given */
export function giveBear(a: Omit<BearAward, 'at'>, now = Date.now()): boolean {
  const list = listAwards();
  if (awardFor(a.kind, a.day, list)) return false;
  const next = [{ ...a, at: now }, ...list].slice(0, 200);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return false;
  }
  try {
    window.dispatchEvent(new Event(BEARS_EVENT));
  } catch {
    /* no window in tests */
  }
  return true;
}

/** undo a mistaken award (same day only) */
export function revokeBear(kind: BearKind, day: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(listAwards().filter((a) => !(a.kind === kind && a.day === day))));
    window.dispatchEvent(new Event(BEARS_EVENT));
  } catch {
    /* ignore */
  }
}
