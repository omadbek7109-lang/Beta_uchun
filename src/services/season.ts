/**
 * Seasonal look. Winter Season 02: 1 December – 10 January (Tashkent time) the app wears the winter theme
 * (navy night, ice glass, gold). Outside those dates everything is the usual purple DAMEO — nothing to switch.
 * The original purple design is also kept as the `purple-original` branch of this repo.
 */
export function isWinter(now = Date.now()): boolean {
  if (isIceFire(now)) return true; // Season 03 is drawn on top of the winter look
  const d = new Date(now + 5 * 3_600_000); // Tashkent, UTC+5
  const m = d.getUTCMonth(); // 0 = Jan, 11 = Dec
  return m === 11 || (m === 0 && d.getUTCDate() <= 10);
}

/**
 * Season 03 "Muz va Olov" (Ice and Fire): the winter look with its own art (public/s3) — the Arena, the page background
 * and the bottom bar. BETA: on from 30 December to look at; the main app sets its own start (the day Season 03 opens).
 */
const ICE_FIRE_FROM = Date.parse('2026-12-30T00:00:00+05:00');
const ICE_FIRE_TO = Date.parse('2027-01-24T00:00:00+05:00');
export const isIceFire = (now = Date.now()): boolean => now >= ICE_FIRE_FROM && now < ICE_FIRE_TO;
