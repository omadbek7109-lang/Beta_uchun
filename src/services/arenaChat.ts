/**
 * Arena chat (beta): one public room for all players.
 * In the beta it runs on this device: the sample players (demo data) write now and then, your own
 * messages are kept in local storage. The rules are the same the server version will enforce:
 * slow mode (1 message / 10 s), no links, no bank card numbers, max 200 characters, swear words / insults / begging /
 * channel ads not sent at all (./chatFilter.ts), reports hide a message.
 */
import { DEMO_PLAYERS, isOnline } from './demoData.ts';
import { readJSON, writeJSON } from './localStore.ts';
import type { Player } from '../types/models.ts';

export interface ArenaMsg {
  id: string;
  kind: 'text' | 'system';
  userId: string | null;
  name: string;
  avatar?: string;
  rating: number;
  body: string;
  at: number;
  replyTo?: { name: string; body: string } | null;
  /** an invite to play attached by the author (sample players looking for a game) */
  invite?: boolean;
  /** the author changed the text later */
  edited?: boolean;
}

export const SLOW_MS = 10_000;
export const MAX_LEN = 200;
const KEEP = 60;
const KEY = 'dameobeta.arenaChat.v1';
const REPORTED_KEY = 'dameobeta.arenaChat.reported';

const LINK = /(https?:\/\/|www\.|t\.me\/|\b[a-z0-9-]+\.(uz|com|ru|net|org|me|io|app|xyz)\b|@[a-z0-9_]{4,})/i;

export const hasLink = (s: string) => LINK.test(s);
/** bank card numbers (16 digits, also with spaces/dashes/dots, e.g. 8600 1234 5678 9012) are never sent — no begging for money */
const CARD = /(?:\d[\s.-]*){15}\d/;
export const hasCardNumber = (s: string) => CARD.test(s.replace(/[\u2000-\u200f\u00a0]/g, ' '));

const LINES: { text: string; invite?: boolean }[] = [
  { text: "Kim 5 daqiqalikka o'ynaydi? 🔥", invite: true },
  { text: "Bugun reytingda 3-o'rindaman 😎" },
  { text: "Premium pass oldim, ramkasi zo'r ekan" },
  { text: 'Mashq rejimida yangi kombinatsiya topdim' },
  { text: 'Salom hammaga 👋' },
  { text: "3 daqiqalik tez o'yinga kim bor? ⚡", invite: true },
  { text: 'Yangi mavsum qachon boshlanadi? 👀' },
  { text: "Bugun 5 ta o'yindan 4 tasini yutdim 💪" },
  { text: "Kunlik topshiriqlarni bajardingizmi?" },
  { text: "Kim reytingda 1500 dan oshdi?" },
  { text: "Damka o'ynashni yaxshi ko'raman, 8 daqiqalikka kim tayyor?", invite: true },
  { text: "Qaysi doska eng chiroyli deb o'ylaysiz?" },
  { text: 'Yaxshi o\'yin edi, rahmat! 🤝' },
  { text: 'Pass sovg\'alari zo\'r ekan 🎁' },
  { text: "Bot bilan Hard rejimda o'ynab ko'rdingizmi? Qiyin ekan 😅" },
  { text: "Bir o'yin? Men Level 4 man", invite: true },
  { text: "Afsona ramkasini ko'rdingizmi? 👑" },
  { text: 'Hammaga omad! 🍀' },
];

const rnd = (n: number) => Math.floor(Math.random() * n);
const pickPlayer = (): Player => {
  const on = DEMO_PLAYERS.filter((p) => isOnline(p));
  const pool = on.length > 4 ? on : DEMO_PLAYERS;
  return pool[rnd(pool.length)];
};
const fromPlayer = (p: Player, at: number, line = LINES[rnd(LINES.length)]): ArenaMsg => ({
  id: `m-${at}-${p.id}-${rnd(1e6)}`,
  kind: 'text',
  userId: p.id,
  name: p.username,
  avatar: p.avatar,
  rating: p.rating,
  body: line.text,
  at,
  invite: !!line.invite,
});

function seed(now: number): ArenaMsg[] {
  const out: ArenaMsg[] = [];
  const top = [...DEMO_PLAYERS].sort((a, b) => b.rating - a.rating)[0];
  LINES.slice(0, 5).forEach((line, i) => {
    out.push(fromPlayer(DEMO_PLAYERS[(i * 7 + 3) % DEMO_PLAYERS.length], now - (6 - i) * 95_000, line));
    if (i === 3 && top) out.push({ id: `sys-${now}`, kind: 'system', userId: null, name: '', rating: 0, body: top.username, at: now - 2 * 95_000 });
  });
  return out;
}

export function loadMessages(now = Date.now()): ArenaMsg[] {
  const saved = readJSON<ArenaMsg[] | null>(KEY, null);
  if (!saved || !Array.isArray(saved) || saved.length === 0) {
    const s = seed(now);
    writeJSON(KEY, s);
    return s;
  }
  return saved;
}
export function saveMessages(list: ArenaMsg[]): ArenaMsg[] {
  const kept = list.slice(-KEEP);
  writeJSON(KEY, kept);
  return kept;
}
/** a sample player writes something (called on a timer while the chat is open) */
export const sampleMessage = (now = Date.now()) => fromPlayer(pickPlayer(), now);

/** a sample player does not finish the message (stops writing) now and then */
export const sampleGivesUp = () => Math.random() < 0.15;
/** how long a sample player writes this text (shown as "… yozmoqda") */
export const typingTime = (text: string) => Math.min(6_000, 1_600 + text.length * 70);

export function onlineCount(): number {
  return DEMO_PLAYERS.filter((p) => isOnline(p)).length * 6 + 17;
}

export const reportedIds = () => new Set(readJSON<string[]>(REPORTED_KEY, []));
export function reportMessage(id: string) {
  const s = reportedIds();
  s.add(id);
  writeJSON(REPORTED_KEY, [...s].slice(-200));
}

/** stable cosmetics for the sample players, so the room looks like the real one */
const FRAMES = [null, 'f-laurel', 'f-wings', null, 'f-gold-wings', 'f-royal-wings', null, 'f-crown-wings'];
const BADGES = [null, 'b-rookie', 'b-s1', null, 'b-s1-gold', 'b-legend'];
const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
export const sampleFrame = (id: string) => FRAMES[hash(id) % FRAMES.length];
export const sampleBadge = (id: string) => BADGES[hash(id + 'b') % BADGES.length];
