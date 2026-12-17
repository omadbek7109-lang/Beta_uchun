/**
 * "Ajdar ko'zi" stones (Winter Fair): the eye is cut into layers — iris + pupil, eyelid, scales with an opening —
 * so it can look at a square, widen its pupil and blink. Everything moves with transforms only, and only for a moment
 * (after a move / one blink now and then): a resting board draws no new frames.
 */
import type { CSSProperties } from 'react';

const SLUG = 'wf-eye-stones';
const RIG_W = new RegExp(`(^| )sk-(p|pw)-${SLUG}( |$)`);
const RIG_B = new RegExp(`(^| )sk-(p|pb)-${SLUG}( |$)`);
/** which sides of a board with these skin classes are living eyes */
export const eyeSides = (skin: string) => ({ w: RIG_W.test(skin), b: RIG_B.test(skin) });

/** where an eye at (x, y) looks to see (tx, ty): a direction, weaker when the square is next to it */
export function gaze(x: number, y: number, tx: number, ty: number): { gx: number; gy: number } {
  const dx = tx - x;
  const dy = ty - y;
  const d = Math.hypot(dx, dy);
  if (d < 0.01) return { gx: 0, gy: 0 };
  const k = Math.min(1, 0.45 + d * 0.16) / d;
  return { gx: +(dx * k).toFixed(3), gy: +(dy * k).toFixed(3) };
}

export function EyeRig({ side, king, look, blink }: { side: 'w' | 'b'; king: boolean; look?: { gx: number; gy: number } | null; blink?: boolean }) {
  return (
    <span className={`eye-rig er-${side}${king ? 'k' : 'm'} ${blink ? 'er-blink' : ''}`} style={look ? ({ '--gx': look.gx, '--gy': look.gy } as CSSProperties) : undefined}>
      <i className="er-ball">
        <i className="er-pupil" />
      </i>
      <i className="er-glint" />
      <i className="er-lid" />
      <i className="er-face" />
    </span>
  );
}
