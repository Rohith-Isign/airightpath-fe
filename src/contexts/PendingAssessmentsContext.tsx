import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { useBackgroundRefresh } from '@/hooks/useBackgroundRefresh';
import { CANDIDATE_REFRESH_MS } from '@/config/refresh.config';
import { useRbac } from '@/hooks/useRbac';
import { assessmentService } from '@/services/assessment.service';
import type { Assessment } from '@/types/assessment.types';

/**
 * Assessments the signed-in candidate still has to sit.
 *
 * Lives in a context rather than a hook because two pieces of chrome need the
 * same answer at once — the sidebar dot and the notification bell — and a hook
 * would have each of them fetch it separately.
 *
 * Candidates only. Admins are assigners, not sitters, so for them this stays
 * empty and never calls the endpoint.
 */
interface PendingAssessmentsContextType {
  /** Not attended, not expired, deadline still ahead — soonest deadline first. */
  pending: Assessment[];
  loading: boolean;
  refresh: () => Promise<void>;
}

const PendingAssessmentsContext = createContext<PendingAssessmentsContextType | undefined>(
  undefined
);

/** The same rule the assessments table uses for its "Pending" badge. */
function isPending(assessment: Assessment, now: number): boolean {
  if (assessment.examAttended || assessment.expired) return false;
  const deadline = new Date(assessment.deadline).getTime();
  // A deadline we cannot parse is not grounds for hiding the exam.
  return Number.isNaN(deadline) || deadline >= now;
}

export function PendingAssessmentsProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const { hasAnyRole } = useRbac();
  const [pending, setPending] = useState<Assessment[]>([]);
  const [loading, setLoading] = useState(false);

  const isCandidate = isAuthenticated && !hasAnyRole(['ADMIN', 'SUPER_ADMIN']);

  const fetchPending = useCallback(async () => {
    if (!isCandidate || !user?.email) {
      setPending([]);
      return;
    }
    setLoading(true);
    try {
      // Silent: this is background chrome. A failed count is worth no badge,
      // not a red toast on a screen the candidate did not ask to load.
      const res = await assessmentService.getCandidateAssessments(user.email, { silent: true });
      const now = Date.now();
      setPending(
        (res.data ?? [])
          .filter((a) => isPending(a, now))
          .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime())
      );
    } catch {
      setPending([]);
    } finally {
      setLoading(false);
    }
  }, [isCandidate, user?.email]);

  useEffect(() => {
    fetchPending();
  }, [fetchPending]);

  // Re-check on a timer and whenever the tab is shown again, so something an admin sends while this page is open
  // reaches the badge — and finishing in another tab, or a deadline passing, clears it.
  useBackgroundRefresh(fetchPending, CANDIDATE_REFRESH_MS, isCandidate);

  return (
    <PendingAssessmentsContext.Provider value={{ pending, loading, refresh: fetchPending }}>
      {children}
    </PendingAssessmentsContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePendingAssessments() {
  const context = useContext(PendingAssessmentsContext);
  if (!context) {
    throw new Error('usePendingAssessments must be used within PendingAssessmentsProvider');
  }
  return context;
}
