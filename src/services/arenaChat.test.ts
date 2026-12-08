import { describe, expect, test } from 'bun:test';
import { hasCardNumber, hasLink, maskBad } from './arenaChat.ts';

describe('arena chat rules', () => {
  test('bank card numbers are blocked in any common spelling', () => {
    expect(hasCardNumber('8600123456789012')).toBe(true);
    expect(hasCardNumber('karta: 8600 1234 5678 9012 ga tashlang')).toBe(true);
    expect(hasCardNumber('9860-1234-5678-9012')).toBe(true);
    expect(hasCardNumber('4278.1234.5678.9012')).toBe(true);
  });
  test('ordinary numbers pass', () => {
    expect(hasCardNumber('reytingim 11604, #1')).toBe(false);
    expect(hasCardNumber('3 daqiqa, 5 daqiqa yoki 8 daqiqa')).toBe(false);
    expect(hasCardNumber('+998 90 123 45 67')).toBe(false); // 12 digits
  });
  test('links and rude words', () => {
    expect(hasLink('t.me/xyz')).toBe(true);
    expect(hasLink("yaxshi o'yin")).toBe(false);
    expect(maskBad('ahmoq')).toBe('a****');
  });
});
