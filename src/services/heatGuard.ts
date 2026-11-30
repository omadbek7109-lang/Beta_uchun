/**
 * Heat guard (beta). A phone that is getting hot throttles its CPU/GPU, and the first thing you see is the frame
 * rate falling. Every 20 s (only while the app is on screen) we watch 2 s of frames; two slow windows in a row
 * switch the app to "cool mode" (html.cool: no snowfall, fireworks, aurora, glass blur or decorative loops) for
 * 5 minutes, then it tries the full look again. The watch itself costs nothing between windows.
 *
 * `runHeatTest` is the manual test in Settings: 8 s of measuring with the full look on.
 */
const SLOW_FPS = 40; // below this the window counts as slow
const JANK_SHARE = 0.18; // or this share of frames took > 50 ms
const WINDOW_MS = 2000;
const EVERY_MS = 20_000;
const COOL_FOR_MS = 5 * 60_000;

export interface FrameStats {
  fps: number;
  jank: number; // share of frames slower than 50 ms
  frames: number;
}

/** measure frames for `ms` (requestAnimationFrame); resolves with average fps and jank share */
export function measureFrames(ms: number): Promise<FrameStats> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'undefined') return resolve({ fps: 60, jank: 0, frames: 0 });
    let frames = 0;
    let slow = 0;
    let last = 0;
    let start = 0;
    const tick = (t: number) => {
      if (!start) {
        start = t;
        last = t;
      } else {
        frames++;
        if (t - last > 50) slow++;
        last = t;
      }
      if (t - start < ms) requestAnimationFrame(tick);
      else {
        const secs = Math.max(0.001, (t - start) / 1000);
        resolve({ fps: Math.round(frames / secs), jank: frames ? slow / frames : 0, frames });
      }
    };
    requestAnimationFrame(tick);
  });
}

export const isSlow = (s: FrameStats) => s.frames > 10 && (s.fps < SLOW_FPS || s.jank > JANK_SHARE);

type Listener = (cool: boolean) => void;
let cool = false;
let coolUntil = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;
let strikes = 0;
const listeners = new Set<Listener>();

function setCool(on: boolean) {
  if (on === cool) return;
  cool = on;
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('cool', on);
  listeners.forEach((f) => f(on));
}

export const heatCool = () => cool;
export function onHeatChange(f: Listener): () => void {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

async function sample() {
  timer = null;
  if (!running) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
    if (cool) {
      if (Date.now() >= coolUntil) {
        strikes = 0;
        setCool(false); // try the full look again; if it is still slow, it goes back to cool
      }
    } else {
      const s = await measureFrames(WINDOW_MS);
      if (!running) return;
      strikes = isSlow(s) ? strikes + 1 : 0;
      if (strikes >= 2) {
        coolUntil = Date.now() + COOL_FOR_MS;
        setCool(true);
      }
    }
  }
  timer = setTimeout(sample, EVERY_MS);
}

/** start or stop the automatic watch (Settings → "Qizib ketsa yengillashtirish") */
export function setHeatGuard(on: boolean) {
  if (on === running) return;
  running = on;
  if (on) timer = setTimeout(sample, 6000);
  else {
    if (timer) clearTimeout(timer);
    timer = null;
    strikes = 0;
    setCool(false);
  }
}

export type HeatVerdict = 'good' | 'ok' | 'hot';
export interface HeatResult extends FrameStats {
  verdict: HeatVerdict;
}
export function verdictOf(s: FrameStats): HeatVerdict {
  if (isSlow(s)) return 'hot';
  return s.fps >= 52 && s.jank < 0.05 ? 'good' : 'ok';
}

/** manual test: full look on (cool off) for `ms`, then the verdict; a "hot" result turns cool mode on */
export async function runHeatTest(ms = 8000): Promise<HeatResult> {
  const was = cool;
  setCool(false);
  const s = await measureFrames(ms);
  const verdict = verdictOf(s);
  if (verdict === 'hot') {
    coolUntil = Date.now() + COOL_FOR_MS;
    setCool(true);
  } else if (was && verdict === 'good') setCool(false);
  else if (was) setCool(true);
  return { ...s, verdict };
}
