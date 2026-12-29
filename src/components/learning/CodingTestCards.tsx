import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarCheck, Code2, History, Loader2, ShieldCheck, Trophy, type LucideIcon } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { ROUTES } from '@/config/routes';
import { useCachedLoad } from '@/hooks/useCachedLoad';
import { learningService } from '@/services/learning.service';
import { CODING_TEST_TITLE } from '@/utils/learning-exam.utils';
import { formatDateTime } from '@/utils/format.utils';
import type { CodingTestAttempt, CodingTestKind, LearningExam } from '@/types/coding-test.types';

const CARDS: { kind: CodingTestKind; icon: LucideIcon; what: string; action: string }[] = [
  {
    kind: 'PRACTICE',
    icon: Code2,
    what: 'Practise any time. Questions are never repeated',
    action: 'Start practice',
  },
  { kind: 'WEEKLY', icon: CalendarCheck, what: 'Assigned to you by your administrator', action: 'Start weekly test' },
  {
    kind: 'FINAL',
    icon: Trophy,
    what: 'Assigned by your administrator when you are ready',
    action: 'Start final test',
  },
];

/**
 * Coding practice, weekly and final coding tests, shown beside the skill cards of a job's roadmap. Each opens the
 * same instructions, exam screen and proctoring as the L1 coding assessment.
 */
export function CodingTestCards({ jobPrefix }: Readonly<{ jobPrefix: string }>) {
  const navigate = useNavigate();
  const here = useLocation();
  const { showToast } = useToast();
  const { data } = useCachedLoad(`coding-tests:${jobPrefix}`, () => learningService.codingTests.summary(jobPrefix));
  const [starting, setStarting] = useState<CodingTestKind | null>(null);

  const start = async (kind: CodingTestKind) => {
    setStarting(kind);
    try {
      const attempt = await learningService.codingTests.start(jobPrefix, kind);
      const learningExam: LearningExam = { attempt, returnTo: here.pathname + here.search };
      navigate(ROUTES.CANDIDATE.INSTRUCTIONS, { state: { learningExam } });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not open the test. Please try again.', 'error');
      setStarting(null);
    }
  };

  const results: Record<CodingTestKind, CodingTestAttempt | null | undefined> = {
    PRACTICE: data?.lastPractice,
    WEEKLY: data?.lastWeekly,
    FINAL: data?.bestFinal,
  };

  const assigned: Partial<Record<CodingTestKind, CodingTestAttempt | null>> = {
    PRACTICE: data?.openPractice,
    WEEKLY: data?.openWeekly,
    FINAL: data?.openFinal,
  };

  return (
    <>
      {CARDS.map(({ kind, icon: Icon, what, action }) => {
        const result = results[kind];
        const open = assigned[kind];
        const waiting = !open && kind !== 'PRACTICE';
        const running = !!open?.startedAt;
        const busy = starting === kind;
        return (
          <button
            key={kind}
            type="button"
            disabled={starting !== null || waiting}
            onClick={() => void start(kind)}
            className="group flex h-full flex-col justify-between gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 text-left transition enabled:hover:-translate-y-0.5 enabled:hover:border-[var(--primary)] enabled:hover:shadow-sm disabled:cursor-not-allowed"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-bold text-[var(--text)]">
                  <Icon size={15} className="shrink-0 text-[var(--primary)]" />
                  {CODING_TEST_TITLE[kind]}
                </span>
                {result && (
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      result.passed
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {result.passed ? 'Passed' : 'Not passed yet'}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--textSecondary)]">
                {busy && kind === 'PRACTICE' && !open && !data?.practiceLeft
                  ? 'Writing new questions for you. This can take a few minutes, please keep this page open.'
                  : what}
              </p>
              {kind === 'PRACTICE' && data && !open && data.practiceLeft > 0 && (
                <p className="text-xs text-[var(--text)]">
                  {data.practiceLeft} new question{data.practiceLeft === 1 ? '' : 's'} left
                </p>
              )}
              {open && (
                <p className="text-xs text-[var(--text)]">
                  {open.questionCount} questions · {open.durationMinutes} min
                  {!running && open.opensAt && ` · opens ${formatDateTime(open.opensAt)}`}
                  {!running && open.dueAt && ` · start before ${formatDateTime(open.dueAt)}`}
                </p>
              )}
              {result && (
                <p className="text-xs font-semibold tabular-nums text-[var(--text)]">
                  {kind === 'FINAL' ? 'Best' : 'Last'} score: {result.score}% · {result.testsPassed}/{result.testsTotal}{' '}
                  test cases
                </p>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-[var(--border)]/70 pt-2 text-[11px]">
              <span className="inline-flex items-center gap-1 font-medium text-[var(--textSecondary)]">
                <ShieldCheck size={12} /> Proctored
              </span>
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  waiting ? 'text-[var(--textSecondary)]' : 'text-[var(--primary)]'
                }`}
              >
                {waiting ? (
                  'Not assigned yet'
                ) : (
                  <>
                    {busy
                      ? kind === 'PRACTICE'
                        ? 'Preparing questions…'
                        : 'Opening…'
                      : running
                        ? 'Continue test'
                        : action}{' '}
                    {busy ? <Loader2 size={12} className="animate-spin" /> : <ArrowRight size={12} />}
                  </>
                )}
              </span>
            </div>
          </button>
        );
      })}
      <button
        type="button"
        onClick={() =>
          navigate(ROUTES.CANDIDATE.LEARN_CODING_RESULTS, { state: { backTo: here.pathname + here.search } })
        }
        className="group flex h-full flex-col justify-between gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 text-left transition hover:-translate-y-0.5 hover:border-[var(--primary)] hover:shadow-sm"
      >
        <div className="space-y-2">
          <span className="flex items-center gap-1.5 text-sm font-bold text-[var(--text)]">
            <History size={15} className="shrink-0 text-[var(--primary)]" />
            My coding results
          </span>
          <p className="text-xs text-[var(--textSecondary)]">
            Every coding test you have finished, with your code and the score of each question
          </p>
        </div>
        <span className="inline-flex items-center justify-end gap-1 border-t border-[var(--border)]/70 pt-2 text-[11px] font-bold text-[var(--primary)]">
          View results <ArrowRight size={12} />
        </span>
      </button>
    </>
  );
}
