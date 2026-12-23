/**
 * "Sirli mina" — owner, 24 Dec 2026. Before the game each player secretly marks 3 of his own pieces as mines. The opponent
 * does not see them. A piece that captures a mine explodes with it (after its whole move). Mines are kept by piece id, so
 * they move with the piece and stay with it when it becomes a king.
 */
import { countPieces, legalMoves, type Cell, type Color, type GameState } from '../engine/index.ts';

export const MINES = 3;
export const MINE_SETUP_MS = 30_000;

/** ids of one side's pieces on the board */
export const idsOf = (board: Cell[], ids: number[], c: Color): number[] => ids.filter((id, i) => id >= 0 && (c === 'w' ? board[i] > 0 : board[i] < 0));

/** fills a choice up to 3 with random own pieces */
export function fillMines(own: number[], picked: number[], r: () => number = Math.random): number[] {
  const out = picked.filter((x, i) => own.includes(x) && picked.indexOf(x) === i).slice(0, MINES);
  const rest = own.filter((x) => !out.includes(x));
  while (out.length < MINES && rest.length) out.push(rest.splice(Math.floor(r() * rest.length), 1)[0]);
  return out;
}
/** mines that came from the other phone: exactly 3 different pieces of his, or null */
export function cleanMines(own: number[], v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length !== MINES) return null;
  const xs = v.map(Number);
  return new Set(xs).size === MINES && xs.every((x) => own.includes(x)) ? xs : null;
}

/**
 * `s` is the state after the move of `by`, whose piece now stands on `sq` and has just captured a mine: that piece is gone too.
 * Taking the last enemy piece still wins the game, even if it was a mine.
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
