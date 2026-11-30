import { describe, expect, test } from 'bun:test';
import { isSlow, verdictOf } from './heatGuard.ts';

describe('heat guard', () => {
  test('a smooth window is not slow', () => {
    expect(isSlow({ fps: 58, jank: 0.01, frames: 116 })).toBe(false);
    expect(verdictOf({ fps: 58, jank: 0.01, frames: 116 })).toBe('good');
  });
  test('low fps or many long frames count as hot', () => {
    expect(verdictOf({ fps: 31, jank: 0.02, frames: 62 })).toBe('hot');
    expect(verdictOf({ fps: 50, jank: 0.25, frames: 100 })).toBe('hot');
  });
  test('in between is ok; too few frames never trips it', () => {
    expect(verdictOf({ fps: 45, jank: 0.08, frames: 90 })).toBe('ok');
    expect(isSlow({ fps: 5, jank: 1, frames: 4 })).toBe(false);
  });
});
