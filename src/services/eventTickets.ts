/**
 * DAMEO BETA — Event tickets (🎟️), on-device test data only (no backend, never the main DAMEO wallet).
 *
 * Rules agreed with the owner (11 Dec 2026):
 *  - every new player gets 5 free tickets once; there is no daily free ticket;
 *  - tickets are sold only for real money (Stars or so'm via @dameo_moderator), never for DAMEO Coins;
 *  - packs: 50 = 2 900 so'm, 100 = 5 900 so'm (main pack), 250 = 11 900 so'm ("Eng foydali");
 *  - a game costs 1–3 tickets depending on the mode; Event games give no coins and no rating
 *    (prizes come only from DAMEO itself, never from ticket money);
 *  - "Meni qanchalar bilasan?" (online only): 5 tickets per game from EACH player (the 5 900 so'm unlock was dropped).
 * In the beta a "purchase" just adds the tickets (test payment) so the flow can be tried.
 */
import { useEffect, useState } from 'react';
import { readJSON, writeJSON } from './localStore.ts';

const KEY = 'dameobeta.tickets.v1';
export const TICKETS_EVENT = 'dameobeta:tickets';
export const START_TICKETS = 5;

export type TicketMode = 'quiz' | 'kings' | 'bomb' | 'fog' | 'reverse' | 'trivia' | 'choice' | 'wheel' | 'mine' | 'seyf';
export const TICKET_COST: Record<TicketMode, number> = { kings: 1, reverse: 1, quiz: 2, bomb: 2, fog: 2, trivia: 5, choice: 2, wheel: 2, mine: 2, seyf: 2 };

export interface TicketPack {
  id: 'p50' | 'p100' | 'p250';
  tickets: number;
  som: number;
  stars: number;
  best?: boolean;
  main?: boolean;
}
/** 1 Star ≈ 238 so'm (Premium Pass: 11 900 so'm = 50 Stars) */
export const TICKET_PACKS: TicketPack[] = [
  { id: 'p50', tickets: 50, som: 2_900, stars: 12 },
  { id: 'p100', tickets: 100, som: 5_900, stars: 25, main: true },
  { id: 'p250', tickets: 250, som: 11_900, stars: 50, best: true },
];

interface State {
  tickets: number;
}

function load(): State {
  const s = readJSON<State | null>(KEY, null);
  if (s && typeof s.tickets === 'number') return s;
  const start: State = { tickets: START_TICKETS };
  writeJSON(KEY, start);
  return start;
}
function save(s: State) {
  writeJSON(KEY, s);
  try {
    window.dispatchEvent(new Event(TICKETS_EVENT));
  } catch {
    /* not in a browser (tests) */
  }
}

export const ticketBalance = () => load().tickets;
export const canPlay = (mode: TicketMode) => load().tickets >= TICKET_COST[mode];

/** takes the mode's price; false (and nothing taken) if there are not enough tickets */
export function spendTickets(mode: TicketMode): boolean {
  const s = load();
  const cost = TICKET_COST[mode];
  if (s.tickets < cost) return false;
  s.tickets -= cost;
  save(s);
  return true;
}

/**
 * entering a game from the hub: the hub passes a one-time pass id in the URL; the price is taken once per pass,
 * so a remount of the game page (same URL) never charges twice.
 */
const USED_KEY = 'dameobeta.tickets.passes';
export function newPass(): string {
  return Math.random().toString(36).slice(2, 10);
}
export function enterWithPass(mode: TicketMode, pass: string): boolean {
  const used = readJSON<string[]>(USED_KEY, []);
  if (used.includes(pass)) return true;
  if (!spendTickets(mode)) return false;
  writeJSON(USED_KEY, [pass, ...used].slice(0, 50));
  return true;
}

/** tickets won (DAMEO Pass rewards) */
export function addTickets(n: number): number {
  const s = load();
  if (n > 0) {
    s.tickets += Math.floor(n);
    save(s);
  }
  return s.tickets;
}

/** beta test purchase: adds the pack's tickets */
export function buyPack(id: TicketPack['id']): number {
  const p = TICKET_PACKS.find((x) => x.id === id);
  const s = load();
  if (p) s.tickets += p.tickets;
  save(s);
  return s.tickets;
}

/** live ticket count (updates after spend / purchase anywhere in the app) */
export function useTickets(): number {
  const [n, setN] = useState(ticketBalance);
  useEffect(() => {
    const on = () => setN(ticketBalance());
    window.addEventListener(TICKETS_EVENT, on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener(TICKETS_EVENT, on);
      window.removeEventListener('storage', on);
    };
  }, []);
  return n;
}
