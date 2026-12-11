import { describe, expect, test } from 'bun:test';

// minimal browser stubs (bun test has no DOM)
const mem = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
(globalThis as any).window = { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
(globalThis as any).Event = class {
  constructor(public type: string) {}
};

const T = await import('./eventTickets.ts');

describe('Event tickets (beta)', () => {
  test('a new player starts with 5 tickets', () => {
    mem.clear();
    expect(T.ticketBalance()).toBe(T.START_TICKETS);
    expect(T.START_TICKETS).toBe(5);
  });

  test('spending takes the mode price and never goes below zero', () => {
    mem.clear();
    expect(T.spendTickets('bomb')).toBe(true); // 2
    expect(T.spendTickets('fog')).toBe(true); // 2
    expect(T.ticketBalance()).toBe(1);
    expect(T.canPlay('quiz')).toBe(false);
    expect(T.spendTickets('quiz')).toBe(false);
    expect(T.ticketBalance()).toBe(1);
    expect(T.spendTickets('kings')).toBe(true);
    expect(T.ticketBalance()).toBe(0);
  });

  test('packs: 50 / 100 / 250 for 2 900 / 5 900 / 11 900 so\'m', () => {
    mem.clear();
    expect(T.TICKET_PACKS.map((p) => [p.tickets, p.som])).toEqual([[50, 2900], [100, 5900], [250, 11900]]);
    T.buyPack('p100');
    expect(T.ticketBalance()).toBe(105);
  });

  test('Meni qanchalar bilasan: first game free, then locked until unlocked', () => {
    mem.clear();
    expect(T.triviaAccess()).toBe('free');
    expect(T.claimTrivia()).toBe(true);
    expect(T.triviaAccess()).toBe('locked');
    expect(T.claimTrivia()).toBe(false);
    T.unlockTrivia();
    expect(T.claimTrivia()).toBe(true);
    expect(T.claimTrivia()).toBe(true);
    expect(T.ticketBalance()).toBe(5); // never touches tickets
  });
});
