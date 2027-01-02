import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { useBackgroundRefresh } from '@/hooks/useBackgroundRefresh';
import { CANDIDATE_REFRESH_MS } from '@/config/refresh.config';
import { useRbac } from '@/hooks/useRbac';
import { learningService } from '@/services/learning.service';
import type { LearningAlert } from '@/types/learning.types';

/** The candidate's learning alerts, shared by the bell and the Learn home. Always empty for admins. */
interface LearningAlertsContextType {
  /** Assigned tests, soonest last date first. They stay until they are taken. */
  tests: LearningAlert[];
  /** Feedback, mentor replies and access changes since the bell was last opened, newest first. */
  news: LearningAlert[];
  /** News not seen yet; 0 once the bell has been opened, while `news` is still listed. */
  unseen: number;
  markSeen: () => void;
}

const LearningAlertsContext = createContext<LearningAlertsContextType | undefined>(undefined);

export function LearningAlertsProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const { hasAnyRole } = useRbac();
  const [alerts, setAlerts] = useState<LearningAlert[]>([]);
  const [seen, setSeen] = useState(false);

  const isCandidate = isAuthenticated && !hasAnyRole(['ADMIN', 'SUPER_ADMIN']);
  const email = user?.email;

  const refresh = useCallback(async () => {
    if (!isCandidate || !email) {
      setAlerts([]);
      return;
    }
    try {
      setAlerts(await learningService.alerts.list());
      setSeen(false);
    } catch {
      setAlerts([]);
    }
  }, [isCandidate, email]);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  useBackgroundRefresh(refresh, CANDIDATE_REFRESH_MS, isCandidate);

  const value = useMemo(() => {
    const news = alerts.filter((a) => a.type !== 'TEST');
    const unseen = seen ? 0 : news.length;
    return {
      tests: alerts.filter((a) => a.type === 'TEST'),
      news,
      unseen,
      markSeen: () => {
        if (unseen === 0) return;
        setSeen(true);
        // If this fails they are simply shown as new again.
        learningService.alerts.seen().catch(() => undefined);
      },
    };
  }, [alerts, seen]);

  return <LearningAlertsContext.Provider value={value}>{children}</LearningAlertsContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLearningAlerts() {
  const context = useContext(LearningAlertsContext);
  if (!context) throw new Error('useLearningAlerts must be used within LearningAlertsProvider');
  return context;
}
