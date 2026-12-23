/**
 * "Sirli mina" — owner, 24 Dec 2026 (second version the same day: mines lie on squares, not on pieces). Before the game each
 * player secretly marks 3 dark squares of his own base (his three back rows). An enemy piece that ends its move on one of them
 * explodes and the mine is used up; passing over it does nothing, own pieces are safe. A piece standing diagonally next to an
 * enemy mine gets a warning sign: its owner knows that a mine is near, not where.
 */
import { countPieces, legalMoves, type Cell, type Color, type GameState } from '../engine/index.ts';

export const MINES = 3;
export const MINE_SETUP_MS = 30_000;

/** the dark squares of a side's three back rows */
export const baseOf = (c: Color): number[] =>
  Array.from({ length: 64 }, (_, i) => i).filter((i) => (Math.floor(i / 8) + (i % 8)) % 2 === 1 && (c === 'w' ? i >= 40 : i < 24));

/** pieces of `c` that stand diagonally next to one of these mines */
export function nearMines(board: Cell[], c: Color, mines: number[]): number[] {
  return board
    .map((v, i) => i)
    .filter((i) => (c === 'w' ? board[i] > 0 : board[i] < 0) && mines.some((m) => Math.abs((m >> 3) - (i >> 3)) === 1 && Math.abs((m % 8) - (i % 8)) === 1));
}

/** fills a choice up to 3 with random squares of the base */
export function fillMines(own: number[], picked: number[], r: () => number = Math.random): number[] {
  const out = picked.filter((x, i) => own.includes(x) && picked.indexOf(x) === i).slice(0, MINES);
  const rest = own.filter((x) => !out.includes(x));
  while (out.length < MINES && rest.length) out.push(rest.splice(Math.floor(r() * rest.length), 1)[0]);
  return out;
}
/** mines that came from the other phone: exactly 3 different squares of his base, or null */
export function cleanMines(own: number[], v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length !== MINES) return null;
  const xs = v.map(Number);
  return new Set(xs).size === MINES && xs.every((x) => own.includes(x)) ? xs : null;
}

/**
 * `s` is the state after the move of `by`, whose piece has just stopped on the enemy mine `sq`: that piece is gone.
 * Taking the last enemy piece still wins the game, even if the move ended on a mine.
 */
export function explode(s: GameState, sq: number, by: Color): GameState {
  const foe: Color = by === 'w' ? 'b' : 'w';
  const board = s.board.slice() as Cell[];
  board[sq] = 0;
  const n = countPieces(board);
  if (n[foe] === 0) return s.result.status === 'won' ? s : { ...s, result: { status: 'won', winner: by, reason: 'no-moves' } };
  const next: GameState = { ...s, board, turn: foe, quietPlies: 0, seen: {}, result: { status: 'playing' } };
  if (n[by] === 0) return { ...next, result: { status: 'won', winner: foe, reason: 'no-moves' } };
  if (!legalMoves(next).length) return { ...next, result: { status: 'won', winner: by, reason: 'no-moves' } };
  return next;
}
