import { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { useBackgroundRefresh } from '@/hooks/useBackgroundRefresh';
import { CANDIDATE_REFRESH_MS } from '@/config/refresh.config';
import { useRbac } from '@/hooks/useRbac';
import { interviewService } from '@/services/interview.service';
import type { InterviewSchedule } from '@/types/interview.types';
import { createSingleFlight } from '@/utils/refresh-request.utils';

/**
 * Interviews the signed-in candidate still has to sit.
 *
 * The interview twin of PendingAssessmentsContext, and a context for the same
 * reason: the sidebar dot and the notification bell both need the count, and a
 * hook would have each of them fetch it separately.
 *
 * Candidates only. Admins schedule interviews rather than sit them, so for them
 * this stays empty and never calls the endpoint.
 */
interface PendingInterviewsContextType {
  /** Shared with the interview page so it does not fetch and poll a second copy. */
  interviews: InterviewSchedule[];
  failed: boolean;
  /** Everything the interviews page still offers a Start button for. */
  pending: InterviewSchedule[];
  loading: boolean;
  refresh: () => Promise<void>;
}

const PendingInterviewsContext = createContext<PendingInterviewsContextType | undefined>(
  undefined
);

/**
 * The same rule the interviews list uses to decide it still shows a Start
 * button — status alone, no deadline arithmetic.
 *
 * Deliberately unlike the assessments badge, which re-checks the deadline: that
 * endpoint returns attended and expired papers too, while `/api/interview/active`
 * has already dropped anything the candidate can no longer sit. Re-filtering
 * here only put the badge out of step with the page, which happened for real:
 * a deadline stamped earlier today still lists with a Start button, and a
 * `deadline >= now` test silently withheld its badge.
 */
function isPending(interview: InterviewSchedule): boolean {
  return interview.attemptStatus !== 'COMPLETED';
}

/** Soonest deadline first; an unparseable one sinks rather than jumping the queue. */
function byDeadline(a: InterviewSchedule, b: InterviewSchedule): number {
  const left = new Date(a.deadlineTime).getTime();
  const right = new Date(b.deadlineTime).getTime();
  if (Number.isNaN(left)) return Number.isNaN(right) ? 0 : 1;
  if (Number.isNaN(right)) return -1;
  return left - right;
}

export function PendingInterviewsProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const { hasAnyRole } = useRbac();
  const isCandidate = isAuthenticated && !hasAnyRole(['ADMIN', 'SUPER_ADMIN']);
  const email = isCandidate ? user?.email ?? '' : '';
  const currentEmail = useRef(email);
  currentEmail.current = email;
  const loadOnce = useRef(createSingleFlight<string, InterviewSchedule[]>());
  const [state, setState] = useState({ email: '', interviews: [] as InterviewSchedule[], loading: false, failed: false });

  const fetchPending = useCallback(async () => {
    if (!email) return;
    setState(previous => ({ email, interviews: previous.email === email ? previous.interviews : [], loading: true, failed: false }));
    try {
      const interviews = await loadOnce.current(email, async () => {
        const res = await interviewService.getActiveInterviews(email, { silent: true });
        return res.data ?? [];
      });
      if (currentEmail.current === email) setState({ email, interviews, loading: false, failed: false });
    } catch {
      if (currentEmail.current === email) setState(previous => ({ ...previous, loading: false, failed: true }));
    }
  }, [email]);

  // Never expose the previous account's list while the next account is loading.
  const interviews = email && state.email === email ? state.interviews : [];
  const loading = !!email && (state.email !== email || state.loading);
  const failed = !!email && state.email === email && state.failed;
  const pending = failed ? [] : interviews.filter(isPending).sort(byDeadline);

  useEffect(() => {
    fetchPending();
  }, [fetchPending]);

  // Re-check on a timer and whenever the tab is shown again, so something an admin sends while this page is open
  // reaches the badge — and finishing in another tab, or a deadline passing, clears it.
  useBackgroundRefresh(fetchPending, CANDIDATE_REFRESH_MS, isCandidate);

  return (
    <PendingInterviewsContext.Provider value={{ interviews, failed, pending, loading, refresh: fetchPending }}>
      {children}
    </PendingInterviewsContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePendingInterviews() {
  const context = useContext(PendingInterviewsContext);
  if (!context) {
    throw new Error('usePendingInterviews must be used within PendingInterviewsProvider');
  }
  return context;
}
