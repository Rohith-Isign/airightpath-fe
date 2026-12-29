import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { BackBar } from '@/components/learning/BackBar';
import { CodingOutcome, CodingResultView } from '@/components/learning/CodingResultView';
import { LockedModule } from '@/components/learning/LockedModule';
import { ROUTES } from '@/config/routes';
import { useCachedLoad } from '@/hooks/useCachedLoad';
import { LearningServiceError, learningService } from '@/services/learning.service';
import { codingTestName } from '@/utils/learning-exam.utils';
import { formatDateTime } from '@/utils/format.utils';
import type { CodingTestAttempt, CodingTestKind, LearningExam } from '@/types/coding-test.types';

const FILTERS: { key: CodingTestKind | 'ALL'; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'PRACTICE', label: 'Practice' },
  { key: 'WEEKLY', label: 'Weekly' },
  { key: 'FINAL', label: 'Final' },
];

/** Learn → My coding results: every finished practice, weekly and final coding test; `?test=` opens one. */
export function CodingResultsPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { state } = useLocation();
  const [params] = useSearchParams();
  const testId = params.get('test');
  const backTo = (state as { backTo?: string } | null)?.backTo ?? ROUTES.CANDIDATE.LEARN;
  const { data, error, reload } = useCachedLoad<CodingTestAttempt[]>(
    'coding-tests:results',
    learningService.codingTests.results,
  );
  const [filter, setFilter] = useState<CodingTestKind | 'ALL'>('ALL');

  if (error instanceof LearningServiceError && error.isLocked) return <LockedModule requiredTier="LEARN" />;

  const retry = async (id: string) => {
    try {
      const attempt = await learningService.codingTests.retry(id);
      const learningExam: LearningExam = { attempt, returnTo: backTo };
      navigate(ROUTES.CANDIDATE.INSTRUCTIONS, { state: { learningExam } });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not open the practice. Please try again.', 'error');
    }
  };

  const toList = () => navigate(ROUTES.CANDIDATE.LEARN_CODING_RESULTS, { state });
  const back = (
    <BackBar
      label={testId ? 'All coding results' : 'Back'}
      onBack={() => (testId ? toList() : navigate(backTo))}
      trail={[
        { label: 'Learn', onClick: () => navigate(backTo) },
        ...(testId
          ? [{ label: 'My coding results', onClick: toList }, { label: 'Result' }]
          : [{ label: 'My coding results' }]),
      ]}
    />
  );

  if (testId) {
    return (
      <div className="space-y-5">
        {back}
        <CodingResultView
          key={testId}
          load={() => learningService.codingTests.result(testId)}
          onRetry={retry}
          onMore={() => navigate(backTo)}
        />
      </div>
    );
  }

  const shown = (data ?? []).filter((t) => filter === 'ALL' || t.kind === filter);
  const average = shown.length ? Math.round(shown.reduce((sum, t) => sum + (t.score ?? 0), 0) / shown.length) : 0;
  const best = shown.length ? Math.max(...shown.map((t) => t.score ?? 0)) : 0;

  return (
    <div className="space-y-5">
      {back}
      <div>
        <h1 className="text-2xl font-bold text-[var(--text)]">My coding results</h1>
        <p className="mt-1 text-sm text-[var(--textSecondary)]">
          Every coding test you have finished. Open one to see your code and the score of each question.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
              filter === f.key
                ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                : 'border-[var(--border)] text-[var(--textSecondary)] hover:border-[var(--primary)]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {!data && error ? (
        <div className="space-y-3">
          <p className="text-sm text-[var(--error)]">Could not load your results.</p>
          <Button size="sm" variant="outline" onClick={() => void reload()}>
            Try again
          </Button>
        </div>
      ) : !data ? (
        <div className="flex justify-center py-10" role="status" aria-label="Loading results">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
        </div>
      ) : shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] p-6 text-sm text-[var(--textSecondary)]">
          No finished tests here yet. Your score and code appear as soon as you submit one.
        </p>
      ) : (
        <>
          <p className="text-sm text-[var(--text)]">
            <span className="font-bold tabular-nums">{shown.length}</span> finished · average score{' '}
            <span className="font-bold tabular-nums">{average}%</span> · best{' '}
            <span className="font-bold tabular-nums">{best}%</span>
          </p>
          <ul className="space-y-2">
            {shown.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() =>
                    navigate(`${ROUTES.CANDIDATE.LEARN_CODING_RESULTS}?test=${encodeURIComponent(t.id)}`, { state })
                  }
                  className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 text-left transition hover:border-[var(--primary)]"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-[var(--text)]">{codingTestName(t)}</span>
                    <span className="block text-xs text-[var(--textSecondary)]">
                      {t.jobPrefix}
                      {t.submittedAt && ` · ${formatDateTime(t.submittedAt)}`} · {t.testsPassed}/{t.testsTotal} test
                      cases
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="text-lg font-extrabold tabular-nums text-[var(--text)]">{t.score}%</span>
                    <CodingOutcome size="sm" test={t} />
                    <ArrowRight size={16} className="text-[var(--primary)]" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
