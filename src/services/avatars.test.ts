import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
};
(globalThis as any).window ??= { dispatchEvent: () => true, addEventListener: () => undefined };
const { AVATAR_PICS, COUPLES, SINGLES, avatarIdOf, avatarImg, avatarSeed, buyAvatar, ownedAvatars, ownLook, rememberOwnLook } = await import('./avatars.ts');
const { BETA_START_COINS, demoBalance } = await import('./demoWallet.ts');

describe('ready-made profile pictures', () => {
  const fresh = () => mem.clear();
  test('every picture exists in both sizes; a couple is cheaper than two singles', () => {
    fresh();
    for (const p of AVATAR_PICS) for (const small of [false, true]) expect(existsSync(`public/${avatarImg(p.id, small)}`)).toBe(true);
    for (const c of COUPLES) {
      const apart = c.pics.map((id) => SINGLES.find((s) => s.id === id)!);
      expect(c.stars).toBeLessThan(apart.reduce((n, s) => n + s.stars, 0));
      expect(c.coins).toBeLessThan(apart.reduce((n, s) => n + s.coins, 0));
    }
  });
  test('seed: only known pictures count', () => {
    fresh();
    expect(avatarIdOf(avatarSeed('boss'))).toBe('boss');
    expect(avatarIdOf('ava:../x')).toBe(null);
    expect(avatarIdOf('210:1234')).toBe(null);
  });
  test('coins: charged once per attempt, refused when short or already owned', () => {
    fresh();
    expect(buyAvatar('boss', 'coins', 'k1')).toEqual({ ok: true, pics: ['boss'] });
    expect(demoBalance()).toBe(BETA_START_COINS - 6000);
    expect(buyAvatar('boss', 'coins', 'k2')).toEqual({ ok: false, error: 'owned' });
    expect(buyAvatar('snow', 'coins', 'k3')).toEqual({ ok: false, error: 'funds' });
    expect(demoBalance()).toBe(BETA_START_COINS - 6000);
    expect(ownedAvatars()).toEqual(['boss']);
  });
  test('a couple gives both pictures, Stars leave the coins alone', () => {
    fresh();
    expect(buyAvatar('pair-ice-fire', 'stars', 'k').ok).toBe(true);
    expect(ownedAvatars().sort()).toEqual(['fire', 'ice']);
    expect(demoBalance()).toBe(BETA_START_COINS);
  });
  test("the player's own look is kept, a bought picture never overwrites it", () => {
    fresh();
    rememberOwnLook('210:1234');
    rememberOwnLook('ava:boss');
    expect(ownLook()).toBe('210:1234');
  });
});
