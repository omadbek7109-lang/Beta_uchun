import { describe, expect, test } from 'bun:test';
import { makeDemoPlayers } from './demoData.ts';
import { DEMO_PLAYERS } from './demoData.ts';
import { countsAsInvite, currentSeason, dailyBoard, inviteBoard, msToMidnight, rankRows, seasonBoard } from './rankBoards.ts';

const NOW = Date.parse('2026-12-10T12:48:00Z'); // 17:48 Tashkent
const players = makeDemoPlayers();

describe('rank boards', () => {
  test('a friend counts only after 2 real games', () => {
    expect(countsAsInvite(0)).toBe(false);
    expect(countsAsInvite(1)).toBe(false);
    expect(countsAsInvite(2)).toBe(true);
  });

  test('ties go to whoever reached the score first', () => {
    const p = (id: string) => ({ ...players[0], id, username: id });
    const r = rankRows([
      { player: p('late'), points: 5, reachedAt: 200 },
      { player: p('early'), points: 5, reachedAt: 100 },
      { player: p('top'), points: 9, reachedAt: 300 },
      { player: p('zero'), points: 0, reachedAt: 1 },
    ]);
    expect(r.map((x) => x.player.id)).toEqual(['top', 'early', 'late']);
    expect(r.map((x) => x.rank)).toEqual([1, 2, 3]);
  });

  test('time to Tashkent midnight', () => {
    expect(msToMidnight(NOW)).toBe((6 * 60 + 12) * 60_000);
  });

  test('Winter Season 02: day 8 of 21', () => {
    const s = currentSeason(NOW);
    expect(s.n).toBe(2);
    expect(s.dayN).toBe(8);
    expect(s.days).toBe(21);
  });

  test('boards are stable and sorted', () => {
    const a = seasonBoard(players, NOW);
    expect(a).toEqual(seasonBoard(players, NOW));
    for (let i = 1; i < a.length; i++) expect(a[i - 1].points).toBeGreaterThanOrEqual(a[i].points);
    const inv = inviteBoard(players, NOW, 'me');
    expect(inv.length).toBeGreaterThan(0);
    expect(inv.every((r) => Number.isInteger(r.points))).toBe(true);
  });

  test('Afsonalar are not on the rating boards (daily / season)', () => {
    expect(seasonBoard(DEMO_PLAYERS, NOW).some((r) => r.player.username === 'mercury')).toBe(false);
    expect(dailyBoard(DEMO_PLAYERS, NOW).some((r) => r.player.username === 'mercury')).toBe(false);
  });
});
