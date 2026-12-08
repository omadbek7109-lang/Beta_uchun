/**
 * Afsonalar (Legends) board for the beta.
 *
 * The beta runs without a backend, so the board shows labelled DEMO data: mercury — the first real player to reach
 * Level 100 (Afsona #001, his hand-drawn frame) — with sample Prestige progress, plus the players closest to Level 100.
 * Server side (main DAMEO): supabase/drafts/prestige.sql keeps the same rules as ./prestige.ts.
 */
import type { Player } from '../types/models.ts';
import { DEMO_NOW } from './demoData.ts';
import { LEGEND_RATING, type PrestigeState } from './prestige.ts';

const DAY = 86_400_000;

/** Players who own a hand-drawn Afsona frame (the number → artwork). Others get the drawn-in-code frame. */
export const LEGEND_ART: Record<number, string> = { 1: 'frames/afsona-001.webp' };

const days = (n: number) => Array.from({ length: n }, (_, i) => new Date(DEMO_NOW - (n - 1 - i) * DAY + 5 * 3_600_000).toISOString().slice(0, 10));

const DEMO_STATES: Record<string, PrestigeState> = {
  'demo-legend-1': {
    legendNo: 1,
    legendAt: DEMO_NOW - 3 * DAY,
    level: 0,
    points: 386,
    curStreak: 4,
    bestStreak: 9,
    top10Beaten: ['demo-2'],
    activeDays: days(3),
    seasonTop3: false,
  },
};

export function legendOf(playerId: string | null | undefined): PrestigeState | null {
  return (playerId && DEMO_STATES[playerId]) || null;
}

export const isLegend = (p: Pick<Player, 'id' | 'rating'>) => !!legendOf(p.id) || p.rating >= LEGEND_RATING;

export interface LegendEntry {
  player: Player;
  state: PrestigeState;
}

/** Legends sorted by Prestige level, then PO, then the Afsona number. */
export function legendBoard(pool: Player[]): LegendEntry[] {
  return pool
    .map((player) => ({ player, state: legendOf(player.id) }))
    .filter((e): e is LegendEntry => !!e.state)
    .sort((a, b) => b.state.level - a.state.level || b.state.points - a.state.points || a.state.legendNo - b.state.legendNo);
}

/** The highest-rated players who are not Afsonas yet. */
export function closestToLegend(pool: Player[], n = 5): Player[] {
  return pool
    .filter((p) => !isLegend(p))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, n);
}
