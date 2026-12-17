import { useCallback, useEffect, useState } from 'react';
import { Award, Loader2, Lock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { TestRunner } from '@/components/learning/TopicTestPanel';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { LearningPlan, TopicTest } from '@/types/learning.types';

/**
 * The final test across the whole plan: the "test again on the topics" after
 * every topic has been completed.
 *
 * Business rules (server-side): it opens only when every topic is completed
 * (passed its topic test); questions come from every topic; the result is
 * broken down per topic so the ones to revise are named; it can be retaken
 * with new questions, and an open test resumes rather than rerolls.
 */
export function FinalTestPanel({ plan, onOpenTopic }: { plan: LearningPlan; onOpenTopic: (id: string) => void }) {
  const [history, setHistory] = useState<TopicTest[]>([]);
  const [active, setActive] = useState<TopicTest | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remaining = plan.topics.filter((t) => t.status !== 'COMPLETED');
  const unlocked = plan.topics.length > 0 && remaining.length === 0;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const tests = await learningService.getFinalTests(plan.jobPrefix);
      setHistory(tests);
      setActive(tests.find((t) => t.status === 'GENERATED') ?? null);
    } catch (err) {
      setError(err instanceof LearningServiceError ? err.message : 'Could not load your final tests.');
    } finally {
      setLoading(false);
    }
  }, [plan.jobPrefix]);

  useEffect(() => {
    void load();
  }, [load]);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      setActive(await learningService.startFinalTest(plan.jobPrefix));
    } catch (err) {
      setError(err instanceof LearningServiceError ? err.message : 'Could not start the final test.');
    } finally {
      setStarting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  if (active) {
    return (
      <div className="space-y-4">
        <TestRunner
          test={active}
          onSubmitted={(t) => {
            setActive(t);
            setHistory((h) => [t, ...h.filter((x) => x.id !== t.id)]);
          }}
        />
        {active.status === 'SUBMITTED' && (
          <Button variant="outline" onClick={() => setActive(null)}>
            Back
          </Button>
        )}
      </div>
    );
  }

  const submitted = history.filter((t) => t.status === 'SUBMITTED');
  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-[var(--primary)]">{plan.jobTitle}</p>
        <h1 className="text-3xl font-normal text-[var(--text)] sm:text-4xl">Final test</h1>
        <p className="text-sm text-[var(--textSecondary)]">
          One test across every topic in your plan, with new questions, after you have completed them all. Your
          result is broken down per topic so you know exactly what to revise. Pass mark 70%.
        </p>
      </header>

      {!unlocked ? (
        <div className="space-y-3 rounded-xl border border-dashed border-[var(--border)] p-5">
          <p className="flex items-center gap-2 font-semibold text-[var(--text)]">
            <Lock size={16} /> Complete every topic first ({plan.progress.topicsCompleted}/{plan.progress.topicsTotal})
          </p>
          <p className="text-sm text-[var(--textSecondary)]">A topic is completed by passing its topic test. Still to pass:</p>
          <ul className="space-y-1">
            {remaining.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => onOpenTopic(t.id)}
                  className="text-sm text-[var(--primary)] hover:underline"
                >
                  {t.title}
                </button>
                {t.testScore != null && (
                  <span className="ml-2 text-xs text-[var(--textSecondary)]">best test {t.testScore}%</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-[var(--primary)] p-5">
          <Award className="h-8 w-8 text-[var(--primary)]" />
          <div className="flex-1">
            <p className="font-semibold text-[var(--text)]">All topics completed — well done!</p>
            <p className="text-sm text-[var(--textSecondary)]">Take the final test to confirm it all fits together.</p>
          </div>
          <Button isLoading={starting} onClick={start}>
            {submitted.length ? 'Retake final test' : 'Start final test'}
          </Button>
        </div>
      )}
      {starting && <p className="text-xs text-[var(--textSecondary)]">Writing your questions — this takes a few seconds…</p>}
      {error && <p className="text-sm text-[var(--error)]">{error}</p>}

      {submitted.length > 0 && (
        <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
          {submitted.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => setActive(t)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:bg-[var(--surfaceHover)]"
              >
                <span className="text-[var(--text)]">
                  Final test · {t.submittedAt ? new Date(t.submittedAt).toLocaleDateString() : ''}
                </span>
                <Badge variant={t.passed ? 'success' : 'warning'} size="sm">
                  {t.score ?? 0}% {t.passed ? 'passed' : 'not passed'}
                </Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
