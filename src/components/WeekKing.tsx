import { FaCrown } from 'react-icons/fa6';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { useWeekTitle } from '../services/eventWeek.ts';

/** "Hafta qiroli" after a name: a gold pill, or with `small` only its crown (narrow places) */
export function KingMark({ small = false }: { small?: boolean }) {
  const { t } = useI18n();
  return (
    <span className={`wk-king ${small ? 'is-small' : ''}`} title={t('ew.king')} aria-label={t('ew.king')}>
      <FaCrown aria-hidden="true" />
      {!small && <span>{t('ew.king')}</span>}
    </span>
  );
}

/** shows the mark if this player holds the title now. Beta: the title is known only on the winner's own phone */
export function WeekKing({ userId, small }: { userId?: string | null; small?: boolean }) {
  const { me } = useAuth();
  const title = useWeekTitle();
  return title.active && !!userId && userId === me?.id ? <KingMark small={small} /> : null;
}
