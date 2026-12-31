import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
};
const { COSMETIC_ART, EMOJI_ART, FRAME_FIT, FRAME_MASK, MAX_LEVEL, trackCoins } = await import('./core.ts');
const { S3_REWARDS, rewardsOf } = await import('./season3.ts');
const { demoBuyElite, demoPass, demoPassClaim, demoBoosters } = await import('./demo.ts');
const { ticketBalance } = await import('../eventTickets.ts');
const { demoOwns } = await import('../demoShop.ts');
const { skinCss } = await import('../skins.ts');
const { S3_PASS_ITEMS } = await import('../passS3.ts');
const NOW = Date.UTC(2026, 11, 31, 5);

describe('Season 03 "Muz va Olov"', () => {
  test('one free and one Premium reward on every level, every picture exists', () => {
    for (let l = 1; l <= MAX_LEVEL; l++) for (const t of ['free', 'elite']) expect(S3_REWARDS.filter((r) => r.level === l && r.track === t).length).toBe(1);
    for (const r of S3_REWARDS) {
      expect(existsSync(`public/${r.art}`)).toBe(true);
      if (r.kind === 'emoji') expect(existsSync(`public/${EMOJI_ART[r.value]}`)).toBe(true);
      if (r.kind === 'frame' || r.kind === 'background') expect(existsSync(`public/${COSMETIC_ART[r.value]}`)).toBe(true);
      if (r.kind === 'frame') expect(!!FRAME_FIT[r.value] && existsSync(`public/${FRAME_MASK[r.value]}`)).toBe(true);
    }
    expect(trackCoins(S3_REWARDS, 'free')).toBeLessThanOrEqual(1000);
    expect(trackCoins(S3_REWARDS, 'elite')).toBeLessThanOrEqual(1800);
    expect(rewardsOf(3)).toBe(S3_REWARDS);
    expect(rewardsOf(2)).not.toBe(S3_REWARDS);
  });
  test('the piece set: every face exists, a king shows his own face instead of the drawn crown', () => {
    const css = skinCss({ slug: S3_PASS_ITEMS[0].slug, slot: 'piece', style: S3_PASS_ITEMS[0].style });
    for (const k of ['w', 'wk', 'b', 'bk']) {
      expect(css).toContain(`stones/s3-ice-fire-${k}.webp`);
      expect(existsSync(`public/stones/s3-ice-fire-${k}.webp`)).toBe(true);
    }
    expect(css).toContain('.piece-w.piece-king .piece-crown{display:none;}');
  });
  test('claiming everything: 50 tickets, 6 boosters, cosmetics owned, nothing twice', () => {
    mem.clear();
    expect(demoPass(NOW).season.n).toBe(3);
    const t0 = ticketBalance();
    const b0 = demoPass(NOW).balance;
    expect(demoPassClaim(1, 'elite', NOW).ok).toBe(false);
    demoBuyElite(NOW);
    for (const r of S3_REWARDS) expect(demoPassClaim(r.level, r.track, NOW).ok).toBe(true);
    for (const r of S3_REWARDS) expect(demoPassClaim(r.level, r.track, NOW).ok).toBe(false);
    expect(ticketBalance() - t0).toBe(50);
    expect(demoBoosters(NOW).stored.length).toBe(6);
    const p = demoPass(NOW);
    expect(p.balance - b0).toBe(trackCoins(S3_REWARDS, 'free') + trackCoins(S3_REWARDS, 'elite'));
    expect(demoOwns('s3-ice-fire-stones')).toBe(true);
    for (const id of ['f-s3-ice', 'f-s3-lava', 'f-s3-wings', 'bg-s3-lava', 'em-s3-dragon', 't-s3-fire']) expect(p.owned.some((o) => o.id === id)).toBe(true);
  });
});
