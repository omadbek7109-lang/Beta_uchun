import { useEffect } from 'react';
import { navigate } from '../router.tsx';
import { recapSeason, recapSeen } from '../services/yearRecap.ts';

/** ✨ The year in review opens by itself, once, on the Arena. BETA: without accounts there is nothing else to check (main has more rules). */
export function YearRecapOpener({ home }: { home: boolean }) {
  useEffect(() => {
    if (!home || !recapSeason() || recapSeen()) return;
    const id = window.setTimeout(() => navigate('/yil'), 700);
    return () => window.clearTimeout(id);
  }, [home]);
  return null;
}
