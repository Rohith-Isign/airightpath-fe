import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleDashed, Loader2, RotateCcw, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { codingTestName } from '@/utils/learning-exam.utils';
import { formatDateTime } from '@/utils/format.utils';
import type { CodingQuestionReview, CodingTestAttempt, CodingTestResult } from '@/types/coding-test.types';

const LANGUAGE: Record<string, string> = {
  java: 'Java',
  python: 'Python',
  c: 'C',
  cpp: 'C++',
  javascript: 'JavaScript',
};

/**
 * A marked coding test: the score, then each question with the code written. For the candidate and for the admin.
 * Earlier tries are shown too; with `onRetry` the candidate can take it again until every test case passes.
 */
export function CodingResultView({
  load,
  onRetry,
  onMore,
}: Readonly<{
  load: () => Promise<CodingTestResult>;
  onRetry?: (testId: string) => Promise<void>;
  onMore?: () => void;
}>) {
  const [result, setResult] = useState<CodingTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  const fetchResult = useCallback(() => {
    setError(null);
    loadRef
      .current()
      .then(setResult)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load this result.'));
  }, []);
  useEffect(fetchResult, [fetchResult]);

  if (error) {
    return (
      <div className="space-y-3 py-6 text-center">
        <p className="text-sm text-[var(--error)]">{error}</p>
        <Button size="sm" variant="outline" onClick={fetchResult}>
          Try again
        </Button>
      </div>
    );
  }
  if (!result) {
    return (
      <div className="flex justify-center py-10" role="status" aria-label="Loading result">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  const { test, questions, warnings, endReason } = result;
  const solved = questions.filter((q) => q.testsTotal > 0 && q.testsPassed === q.testsTotal).length;
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-base font-bold text-[var(--text)]">{codingTestName(test)}</p>
            <p className="text-xs text-[var(--textSecondary)]">
              {test.jobPrefix}
              {test.submittedAt && ` · submitted ${formatDateTime(test.submittedAt)}`}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-2xl font-extrabold tabular-nums text-[var(--text)]">{test.score}%</span>
            <CodingOutcome test={test} />
          </div>
        </div>
        <p className="mt-2 text-xs text-[var(--textSecondary)]">
          {solved} of {questions.length} questions fully solved · {test.testsPassed} of {test.testsTotal} test cases
          passed{warnings ? ` · ${warnings} proctoring warning${warnings === 1 ? '' : 's'}` : ''}
        </p>
        {endReason && (
          <p className="mt-1 text-xs text-[var(--textSecondary)]">The test ended automatically: {endReason}</p>
        )}
      </div>
      <PracticeJourney result={result} onRetry={onRetry} onMore={test.kind === 'PRACTICE' ? onMore : undefined} />
      {questions.map((q, i) => (
        <QuestionCard key={q.questionId} n={i + 1} q={q} />
      ))}
    </div>
  );
}

/** Passed or not for a test; practice is completed only when every test case passes. */
export function CodingOutcome({ test, size }: Readonly<{ test: CodingTestAttempt; size?: 'sm' }>) {
  if (test.kind !== 'PRACTICE') {
    return (
      <Badge size={size} variant={test.passed ? 'success' : 'warning'}>
        {test.passed ? 'Passed' : 'Not passed'}
      </Badge>
    );
  }
  return (
    <Badge size={size} variant={test.complete ? 'success' : 'warning'}>
      {test.complete ? (
        <>
          <CheckCircle2 size={12} className="mr-1 inline" />
          Completed
        </>
      ) : (
        'Not completed'
      )}
    </Badge>
  );
}

/** How the test went over its tries, and the next step. */
function PracticeJourney({
  result,
  onRetry,
  onMore,
}: Readonly<{ result: CodingTestResult; onRetry?: (testId: string) => Promise<void>; onMore?: () => void }>) {
  const [starting, setStarting] = useState(false);
  const { test, canRetry } = result;
  const tries = result.tries ?? [];
  const first = tries[0]?.score ?? 0;
  const best = Math.max(0, ...tries.map((t) => t.score ?? 0));
  const last = tries[tries.length - 1];
  const failing = last ? (last.testsTotal ?? 0) - (last.testsPassed ?? 0) : 0;
  const skill = test.topic ?? 'problem solving';

  const retry = async () => {
    setStarting(true);
    await onRetry?.(test.id);
    setStarting(false);
  };

  return (
    <div
      className={`space-y-3 rounded-xl border bg-[var(--background)] p-4 ${
        canRetry ? 'border-[var(--border)]' : 'border-[var(--success)]'
      }`}
    >
      <div className="flex items-start gap-3">
        {!canRetry && <CheckCircle2 size={28} className="shrink-0 text-[var(--success)]" />}
        <div className="min-w-0">
          <p className="text-sm font-bold text-[var(--text)]">
            {canRetry
              ? `${failing} test case${failing === 1 ? '' : 's'} still to pass`
              : 'Completed. Every test case passes'}
          </p>
          <p className="mt-0.5 text-xs text-[var(--textSecondary)]">
            {canRetry
              ? tries.length > 1 && best > first
                ? `Improving: from ${first}% on the first try to ${best}%.${onRetry ? ' Fix the failing cases and submit again.' : ''}`
                : onRetry
                  ? test.kind !== 'PRACTICE' && test.passed
                    ? 'You passed. Take it again if you want to improve your score.'
                    : 'Fix your code and submit again; it is completed when every test case passes.'
                  : 'The candidate can try again until every test case passes.'
              : tries.length > 1
                ? `Improved in ${skill}: from ${first}% to 100% in ${tries.length} tries.`
                : `Solved on the first try. Strong work in ${skill}.`}
          </p>
        </div>
      </div>
      {tries.length > 1 && (
        <ol className="space-y-1.5">
          {tries.map((t) => (
            <li key={t.id} className="flex items-center gap-3 text-xs text-[var(--text)]">
              <span className="w-10 shrink-0 text-[var(--textSecondary)]">Try {t.tryNo}</span>
              <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--surface2)]">
                <span
                  className={`block h-full rounded-full ${t.complete ? 'bg-[var(--success)]' : 'bg-[var(--warning)]'}`}
                  style={{ width: `${t.score ?? 0}%` }}
                />
              </span>
              <span className="w-10 shrink-0 text-right font-semibold tabular-nums">{t.score}%</span>
            </li>
          ))}
        </ol>
      )}
      {canRetry && onRetry && (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" isLoading={starting} leftIcon={<RotateCcw size={14} />} onClick={() => void retry()}>
            Retake
          </Button>
          <span className="text-xs text-[var(--textSecondary)]">Same questions. Your code is kept.</span>
        </div>
      )}
      {!canRetry && onMore && (
        <Button size="sm" variant="outline" onClick={onMore}>
          Practise more
        </Button>
      )}
    </div>
  );
}

function QuestionCard({ n, q }: Readonly<{ n: number; q: CodingQuestionReview }>) {
  const solved = q.testsTotal > 0 && q.testsPassed === q.testsTotal;
  const Icon = solved ? CheckCircle2 : q.code ? XCircle : CircleDashed;
  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="flex min-w-0 items-start gap-2 text-sm font-bold text-[var(--text)]">
          <Icon
            size={16}
            className={`mt-0.5 shrink-0 ${
              solved ? 'text-[var(--success)]' : q.code ? 'text-[var(--warning)]' : 'text-[var(--textSecondary)]'
            }`}
          />
          <span className="min-w-0 break-words">
            {n}. {q.title || `Problem ${n}`}
          </span>
        </h3>
        <span className="text-xs font-semibold tabular-nums text-[var(--text)]">
          {q.testsPassed}/{q.testsTotal} test cases
        </span>
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer text-xs font-semibold text-[var(--primary)]">Show the question</summary>
        <p className="mt-2 whitespace-pre-wrap break-words text-xs text-[var(--textSecondary)]">{q.description}</p>
      </details>
      {q.code ? (
        <div className="mt-3 overflow-hidden rounded-lg border border-[var(--border)]">
          <p className="border-b border-[var(--border)] bg-[var(--surface1)] px-3 py-1.5 text-xs font-semibold text-[var(--textSecondary)]">
            Submitted code{q.language ? ` · ${LANGUAGE[q.language] ?? q.language}` : ''}
          </p>
          <pre className="max-h-96 overflow-auto bg-[var(--surface1)] p-3 font-mono text-xs leading-5 text-[var(--text)]">
            {q.code}
          </pre>
        </div>
      ) : (
        <p className="mt-3 text-xs text-[var(--textSecondary)]">Not answered</p>
      )}
    </section>
  );
}
