/**
 * 🎁 "Yangi yil qutisi" (New Year box): a player opens a box, friends write sealed wishes through its link, and every
 * letter opens on 31 December 2026 at 23:59 (Tashkent). The server decides the moment: before it the letter text never
 * leaves the database, only the count does.
 *
 * Main DAMEO: SQL functions of the signed-in player (supabase/drafts/newyear_box_main.sql).
 * BETA: no accounts, so the same functions live in the separate "dameo-beta" project (supabase/beta/newyear_box.sql)
 * and the player is a random secret kept on this phone.
 */
import { isBlockedText } from './chatFilter.ts';
import { backendConfigured } from './config.ts';
import { readJSON, readString, writeJSON, writeString } from './localStore.ts';
import { db } from './supabase.ts';
import { botUsername, DAMEO_BOT, openTelegramUrl, tg } from './telegram.ts';

const TASHKENT = 5 * 3600_000;
export const NY_OPENS_AT = Date.UTC(2026, 11, 31, 23, 59) - TASHKENT;
/** the bottom-bar button stays a few days, so everyone has time to read; then the Shop comes back */
export const NY_ENDS_AT = Date.UTC(2027, 0, 4) - TASHKENT;
export const nyBoxSeason = (now = Date.now()) => now < NY_ENDS_AT;

export interface NyLetter {
  id: number;
  body: string;
  from: string | null;
  /** the handwriting the author picked, 0–3 (boxScene FONTS) */
  style: number;
}
export interface NyBox {
  code: string | null;
  name: string | null;
  count: number;
  open: boolean;
  /** only after the opening */
  letters: NyLetter[] | null;
  opensAt: number;
  /** server clock minus phone clock, ms */
  skew: number;
}
export interface NyInfo {
  name: string;
  mine: boolean;
  open: boolean;
  /** this player has already written to this box (one letter per box) */
  wrote: boolean;
  count: number;
}
export type NyErr = 'auth' | 'closed' | 'notfound' | 'self' | 'empty' | 'long' | 'blocked' | 'once' | 'limit' | 'full' | 'net';
export class NyError extends Error {
  constructor(public kind: NyErr) {
    super(`ny:${kind}`);
  }
}

/* ------------------------------------------------------------------ server calls */
const BETA_URL = 'https://wmwnydsuwdsygusmwcgt.supabase.co';
// public anon key of the dameo-beta project (the same one as in eventRoom.ts); its tables cannot be read with it
const BETA_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indtd255ZHN1d2RzeWd1c213Y2d0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5OTMyNTMsImV4cCI6MjExMjU2OTI1M30.J_JQmYvNKy4hfNf1-1whL1HkwUQ4Jvhn0FfxqFnUgDA';

function deviceKey(): string {
  let k = readString('dameobeta.ny.key');
  if (!k || k.length < 24) {
    const b = crypto.getRandomValues(new Uint8Array(24));
    k = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    writeString('dameobeta.ny.key', k);
  }
  return k;
}
const KINDS: NyErr[] = ['auth', 'closed', 'notfound', 'self', 'empty', 'long', 'blocked', 'once', 'limit', 'full'];
const toErr = (msg: string) => new NyError(KINDS.find((k) => msg.includes(`ny:${k}`)) ?? 'net');

/** Reading is safe to repeat: a sleeping server or a weak network gets two more tries before the player sees an error. */
async function read<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await call<T>(fn, args);
    } catch (e) {
      if (i >= 2 || (e as NyError).kind !== 'net') throw e;
      await new Promise((ok) => setTimeout(ok, 1200 * (i + 1)));
    }
  }
}
async function call<T>(fn: string, args: Record<string, unknown> = {}, betaArgs: Record<string, unknown> = {}): Promise<T> {
  if (backendConfigured) {
    try {
      return await db.rpc<T>(fn, args, { timeoutMs: 15_000 });
    } catch (e) {
      throw toErr(String((e as Error)?.message ?? e));
    }
  }
  const base = readString('dameobeta.ny.url') ?? BETA_URL; // tests point it at a local server
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15_000);
  try {
    const r = await fetch(`${base}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: BETA_KEY, Authorization: `Bearer ${BETA_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_key: deviceKey(), ...args, ...betaArgs }),
      signal: ctl.signal,
    });
    const text = await r.text();
    if (!r.ok) throw toErr(text);
    return (text ? JSON.parse(text) : undefined) as T;
  } catch (e) {
    throw e instanceof NyError ? e : new NyError('net');
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ my box */
const SEEN_KEY = 'dameo.ny.box';
export const NY_EVENT = 'dameo:ny-box';
/** the last known state, for the bottom-bar badge (no request on every page) */
export const nyCached = () => readJSON<{ made: boolean; count: number } | null>(SEEN_KEY, null);

function box(r: any): NyBox {
  const b: NyBox = {
    code: r?.code ?? null,
    name: r?.name ?? null,
    count: Number(r?.count ?? 0),
    open: r?.open === true,
    letters: Array.isArray(r?.letters)
      ? r.letters.map((l: any) => ({ id: Number(l.id), body: isBlockedText(String(l.body)) ? '' : String(l.body), from: l.from ?? null, style: Number(l.style ?? 0) }))
      : null,
    opensAt: Date.parse(r?.opens_at) || NY_OPENS_AT,
    skew: (Date.parse(r?.now) || Date.now()) - Date.now(),
  };
  writeJSON(SEEN_KEY, { made: !!b.code, count: b.count });
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(NY_EVENT));
  return b;
}
export const nyMyBox = async () => box(await read('ny_box'));
/** BETA only: see the opening before the date (the main DAMEO has no such function) */
export const nyPreview = async () => box(await read('ny_box_preview'));
export const nyCreate = async (name: string) => box(await call('ny_box_create', {}, { p_name: name }));

/* ------------------------------------------------------------------ a friend's box */
export const nyInfo = (code: string) => read<NyInfo>('ny_box_info', { p_code: code });
export async function nySend(code: string, name: string, body: string, anon: boolean, style: number): Promise<number> {
  if (isBlockedText(body)) throw new NyError('blocked');
  const r = await call<{ count: number }>('ny_letter_send', { p_code: code, p_body: body, p_anon: anon, p_style: style }, { p_name: name });
  return Number(r?.count ?? 1);
}
export const nyReport = (id: number) => call<void>('ny_letter_report', { p_id: id });

/* ------------------------------------------------------------------ links */
const CODE = /^[A-Z0-9]{8}$/;
export const nyCode = (s: string | null | undefined) => {
  const c = (s ?? '').trim().toUpperCase();
  return CODE.test(c) ? c : null;
};
/** t.me/<bot>?startapp=quti_<CODE> → the code */
export function startBoxCode(param = tg?.initDataUnsafe?.start_param ?? ''): string | null {
  return /^quti_/i.test(param) ? nyCode(param.slice(5)) : null;
}
/**
 * Main DAMEO: the link goes through the bot's Start on purpose (owner, 23 Dec 2026): the bot can write only to people
 * who pressed Start. The bot answers with one button that opens the writing page. The beta has no such bot: its site.
 */
export function nyLink(code: string): string {
  if (backendConfigured) return `https://t.me/${botUsername() || DAMEO_BOT}?start=quti_${code}`;
  return `${window.location.origin}${window.location.pathname}?quti=${code}`;
}
/** Telegram's own "choose a chat" window with the text and the link */
export function nyShare(link: string, text: string): void {
  const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
  if (!openTelegramUrl(url)) window.open(url, '_blank', 'noopener,noreferrer');
}
/**
 * The bot must be able to tell the player that the box is open, so a box needs the right to write to them. People who
 * pressed Start already gave it (no window appears); others see Telegram's own question once.
 */
export function nyAllowWrite(): Promise<boolean> {
  const w = tg as any;
  if (!w?.requestWriteAccess || w.initDataUnsafe?.user?.allows_write_to_pm || w.isVersionAtLeast?.('6.9') === false) return Promise.resolve(true);
  return new Promise((ok) => {
    try {
      w.requestWriteAccess((allowed: boolean) => ok(allowed === true));
    } catch {
      ok(true); // the client cannot ask: do not stand in the way
    }
  });
}
