import { describe, expect, test } from 'bun:test';
import { commit, initialBoard, initialState, legalMoves, type Cell } from '../engine/index.ts';
import { baseOf, cleanMines, explode, fillMines, MINES, nearMines } from './mines.ts';

const at = (m: Record<number, number>, turn: 'w' | 'b' = 'w') => {
  const board = new Array(64).fill(0) as Cell[];
  for (const k in m) board[+k] = m[k] as Cell;
  return { ...initialState(), board, turn };
};
describe('Sirli mina', () => {
  const w = baseOf('w');
  test('3 different squares of the own base, the chosen ones are kept', () => {
    expect(w.length).toBe(12);
    for (let i = 0; i < 200; i++) {
      const m = fillMines(w, [w[4]]);
      expect(m.length).toBe(MINES);
      expect(new Set(m).size).toBe(MINES);
      expect(m[0]).toBe(w[4]);
      expect(m.every((x) => w.includes(x))).toBe(true);
    }
    expect(fillMines(w, [w[0], w[0], 999, w[1], w[2], w[3]])).toEqual([w[0], w[1], w[2]]);
  });
  test('a wrong list from the other phone is refused', () => {
    expect(cleanMines(w, [w[0], w[1], w[2]])).toEqual([w[0], w[1], w[2]]);
    for (const v of [null, [w[0]], [w[0], w[0], w[1]], [0, w[1], w[2]], [w[0], w[1], w[2], w[3]]]) expect(cleanMines(w, v)).toBe(null);
  });
  test('the base is where the pieces start; a warning only diagonally next to a mine', () => {
    const b0 = initialBoard();
    expect(w).toEqual(b0.map((c, i) => (c > 0 ? i : -1)).filter((i) => i >= 0));
    expect(baseOf('b')).toEqual(b0.map((c, i) => (c < 0 ? i : -1)).filter((i) => i >= 0));
    expect(nearMines(at({ 28: 1, 33: 1, 26: -1 }).board, 'w', [19])).toEqual([28]);
  });
  test('the piece on the mine goes and the turn passes', () => {
    const s = at({ 44: 1, 62: 1, 35: -1, 1: -1 });
    const m = legalMoves(s).find((x) => x.captures.length)!;
    const e = explode(commit(s, m), m.to, 'w');
    expect(e.board.filter((c) => c > 0).length).toBe(1);
    expect(e.board.filter((c) => c < 0).length).toBe(1);
    expect(e.turn).toBe('b');
    expect(e.result.status).toBe('playing');
  });
  test('end of the game: my last piece exploding loses, taking the last enemy piece wins', () => {
    const a = at({ 44: 1, 35: -1, 1: -1 });
    const m = legalMoves(a)[0];
    expect(explode(commit(a, m), m.to, 'w').result).toMatchObject({ status: 'won', winner: 'b' });
    const b = at({ 44: 1, 35: -1 });
    const k = legalMoves(b)[0];
    expect(explode(commit(b, k), k.to, 'w').result).toMatchObject({ status: 'won', winner: 'w' });
  });
  test('a side that was blocked only by the exploded piece plays on', () => {
    // the black man on 40 is blocked by whites on 49; an explosion of that white piece frees it
    const s = { ...at({ 40: -1, 49: 1, 58: 1, 62: 1 }, 'b'), result: { status: 'won' as const, winner: 'w' as const, reason: 'no-moves' as const } };
    expect(explode(s, 49, 'w').result.status).toBe('playing');
  });
});
