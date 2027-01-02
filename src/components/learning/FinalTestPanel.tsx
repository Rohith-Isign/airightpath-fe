import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Code2,
  ExternalLink,
  ListChecks,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { PROCTORING_CONFIG } from '@/config/proctoring.config';
import { ROUTES } from '@/config/routes';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ProctoredFinalTest } from '@/components/learning/ProctoredFinalTest';
import { TestRunner } from '@/components/learning/TopicTestPanel';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { FinalCodingTask, LearningPlan, TopicTest } from '@/types/learning.types';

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
  const [part, setPart] = useState<'mcq' | 'coding'>('mcq');
  const [refreshing, setRefreshing] = useState(false);
  const [taking, setTaking] = useState(false);

  /** Re-reads the open test so solved coding problems show as solved. */
  const refreshCoding = async () => {
    if (!active) return;
    setRefreshing(true);
    try {
      const tests = await learningService.getFinalTests(plan.jobPrefix);
      const fresh = tests.find((t) => t.id === active.id);
      if (fresh) setActive(fresh);
    } catch {
      /* keep what is shown */
    } finally {
      setRefreshing(false);
    }
  };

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
    const coding = active.coding ?? [];
    const solved = coding.filter((c) => c.status === 'SOLVED').length;
    const need = active.codingToPass ?? 0;
    const submitted = active.status === 'SUBMITTED';
    return (
      <div className="space-y-4">
        {coding.length > 0 && (
          <>
            <div className="rounded-xl border border-[var(--border)] p-3 text-sm text-[var(--textSecondary)]">
              <span className="font-semibold text-[var(--text)]">Two parts: </span>
              Part 1 has {active.totalQuestions} MCQs (pass mark {active.passMark}%). Part 2 has {coding.length} coding
              problem{coding.length === 1 ? '' : 's'}; solve at least {need}. Do the coding part first: your result is
              worked out when you submit the MCQs.
            </div>
            <div className="flex gap-2" role="tablist" aria-label="Final test parts">
              <PartTab
                active={part === 'mcq'}
                onClick={() => setPart('mcq')}
                icon={<ListChecks size={15} />}
                label={`Part 1 · MCQs (${active.totalQuestions})`}
              />
              <PartTab
                active={part === 'coding'}
                onClick={() => setPart('coding')}
                icon={<Code2 size={15} />}
                label={`Part 2 · Coding (${solved}/${coding.length} solved)`}
              />
            </div>
          </>
        )}
        {coding.length > 0 && (
          <div hidden={part !== 'coding'}>
            <CodingPart
              tasks={coding}
              need={need}
              submitted={submitted}
              refreshing={refreshing}
              onRefresh={refreshCoding}
              onNext={() => setPart('mcq')}
            />
          </div>
        )}
        <div hidden={coding.length > 0 && part === 'coding'}>
          {coding.length > 0 && !submitted && solved < need && (
            <p className="rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3 text-sm text-[var(--text)]">
              You have solved {solved} of the {need} coding problem{need === 1 ? '' : 's'} needed to pass. Solve them in
              Part 2 before you submit, or the final test will not pass even with full MCQ marks.
            </p>
          )}
          {coding.length > 0 && submitted && (
            <p className="rounded-lg border border-[var(--border)] p-3 text-sm text-[var(--text)]">
              Coding: {solved} of {coding.length} solved (needed {need}) ·{' '}
              <span
                className={active.passed ? 'font-semibold text-[var(--success)]' : 'font-semibold text-[var(--error)]'}
              >
                Final test {active.passed ? 'passed' : 'not passed'}
              </span>
            </p>
          )}
          {submitted ? (
            <TestRunner test={active} onSubmitted={setActive} />
          ) : (
            <ProctoredStart test={active} onStart={() => setTaking(true)} />
          )}
          {taking && !submitted && (
            <ProctoredFinalTest
              test={active}
              onLeave={() => setTaking(false)}
              onSubmitted={(t) => {
                setTaking(false);
                setActive(t);
                setHistory((h) => [t, ...h.filter((x) => x.id !== t.id)]);
              }}
            />
          )}
        </div>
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
          One test across every topic in your plan, after you have completed them all: MCQs on every topic, plus coding
          problems for the programming skills, solved in the code editor and checked against hidden tests. Pass mark 70%
          on the MCQs and at least half the coding problems solved.
        </p>
      </header>
      <TestPreview plan={plan} />
      {!unlocked ? (
        <div className="space-y-3 rounded-xl border border-dashed border-[var(--border)] p-5">
          <p className="flex items-center gap-2 font-semibold text-[var(--text)]">
            <Lock size={16} /> Complete every topic first ({plan.progress.topicsCompleted}/{plan.progress.topicsTotal})
          </p>
          <p className="text-sm text-[var(--textSecondary)]">
            A topic is completed by passing its topic test. Still to pass:
          </p>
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
      {starting && (
        <p className="text-xs text-[var(--textSecondary)]">
          Writing your questions and checking the coding problems — this can take up to a minute…
        </p>
      )}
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

/** What the proctored part needs and what ends it, before it takes over the screen. */
function ProctoredStart({ test, onStart }: { test: TopicTest; onStart: () => void }) {
  const isDesktop = useIsDesktop();
  const { tabSwitch, eyeDetection } = PROCTORING_CONFIG;
  const limits = [
    tabSwitch.enabled && tabSwitch.maxBeforeAutoSubmit > 0 && `${tabSwitch.maxBeforeAutoSubmit} tab switches`,
    eyeDetection.enabled && eyeDetection.maxBeforeAutoSubmit > 0 && `${eyeDetection.maxBeforeAutoSubmit} face warnings`,
  ].filter(Boolean);
  return (
    <section className="rounded-2xl border border-[var(--primary)]/30 bg-[var(--primary)]/5 p-5">
      <h3 className="flex items-center gap-2 font-bold text-[var(--text)]">
        <ShieldCheck size={20} className="text-[var(--primary)]" /> This part is proctored
      </h3>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-[var(--text)]">
        <li>{test.totalQuestions} questions, answered in full screen with your webcam on.</li>
        <li>Stay on this page, alone, with your face visible. Leaving it or looking away is a warning.</li>
        {limits.length > 0 && <li>Your answers are submitted automatically after {limits.join(' or ')}.</li>}
        <li>Your administrator sees your result and the number of warnings.</li>
        <li>Do not reload the page: answers you have not submitted would be lost.</li>
      </ul>
      {isDesktop ? (
        <Button className="mt-4" onClick={onStart}>
          Start proctored test
        </Button>
      ) : (
        <p className="mt-4 text-sm font-semibold text-[var(--warning)]">
          Open this page on a laptop or desktop with a webcam to take the test.
        </p>
      )}
    </section>
  );
}

function PartTab({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-semibold transition ${
        active
          ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
          : 'border-[var(--border)] text-[var(--text)] hover:border-[var(--primary)]'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

const CODING_STATUS: Record<FinalCodingTask['status'], { label: string; cls: string }> = {
  SOLVED: { label: 'Solved', cls: 'bg-[var(--success)]/12 text-[var(--success)]' },
  ATTEMPTED: { label: 'Tried, not passing yet', cls: 'bg-[var(--warning)]/15 text-[var(--warning)]' },
  NOT_STARTED: { label: 'Not started', cls: 'bg-[var(--border)] text-[var(--textSecondary)]' },
};

/**
 * The coding part: each problem opens in the practice editor in a new tab (so
 * the MCQ answers on this page are kept). "Submit" there runs the hidden tests;
 * all passing solves it. "Check my progress" re-reads the statuses here.
 */
function CodingPart({
  tasks,
  need,
  submitted,
  refreshing,
  onRefresh,
  onNext,
}: {
  tasks: FinalCodingTask[];
  need: number;
  submitted: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onNext: () => void;
}) {
  const solved = tasks.filter((t) => t.status === 'SOLVED').length;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-[var(--textSecondary)]">
          Solve at least <span className="font-semibold text-[var(--text)]">{need}</span> of {tasks.length}. Write your
          program, Run it on the samples, then Submit to run the hidden tests.
        </p>
        <Button
          size="sm"
          variant="outline"
          leftIcon={<RefreshCw size={14} />}
          isLoading={refreshing}
          onClick={onRefresh}
        >
          Check my progress
        </Button>
      </div>
      <ol className="space-y-3">
        {tasks.map((t, i) => {
          const st = CODING_STATUS[t.status];
          return (
            <li
              key={t.itemId}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border)] p-4"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--primary)]/10 text-sm font-bold text-[var(--primary)]">
                {t.status === 'SOLVED' ? <CheckCircle2 size={16} /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[var(--text)]">{t.title}</p>
                <p className="text-xs text-[var(--textSecondary)]">
                  {t.subjectTitle} · {t.difficulty.toLowerCase()}
                </p>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${st.cls}`}>{st.label}</span>
              {!submitted && (
                <a
                  href={ROUTES.CANDIDATE.practiceItem(t.itemId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90"
                >
                  {t.status === 'SOLVED' ? 'Open' : 'Solve'} <ExternalLink size={13} />
                </a>
              )}
            </li>
          );
        })}
      </ol>
      {!submitted && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--primary)]/5 p-3">
          <span className="text-sm text-[var(--text)]">
            {solved >= need
              ? 'Coding part done. Now answer the MCQs and submit.'
              : `${need - solved} more to solve. Come back here and press "Check my progress" after each one.`}
          </span>
          <Button size="sm" onClick={onNext}>
            Go to Part 1 · MCQs
          </Button>
        </div>
      )}
    </section>
  );
}

/** What the final test holds, shown before it unlocks so the candidate knows what is coming. */
function TestPreview({ plan }: { plan: LearningPlan }) {
  const topics = plan.topics.length;
  const skills = [...new Set(plan.topics.map((t) => t.skillName))];
  const coding = skills.filter((s) => /java|python|c\+\+|\bc\b|javascript|node|react|dsa|program|coding/i.test(s));

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl border border-[var(--border)] p-4">
        <p className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
          <ListChecks size={16} className="text-[var(--primary)]" /> Part 1 · MCQs
        </p>
        <p className="mt-1 text-sm text-[var(--textSecondary)]">
          New questions on every one of your {topics} topic{topics === 1 ? '' : 's'}, so the whole plan is covered. Pass
          mark 70%. Proctored: full screen with your webcam on.
        </p>
      </div>
      <div className="rounded-xl border border-[var(--border)] p-4">
        <p className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
          <Code2 size={16} className="text-[var(--primary)]" /> Part 2 · Coding
        </p>
        <p className="mt-1 text-sm text-[var(--textSecondary)]">
          {coding.length > 0
            ? `Up to 2 coding problems in ${coding.join(', ')}, solved in the code editor and checked by hidden tests. Solve at least half.`
            : 'Your plan has no programming skill, so there is no coding part.'}
        </p>
      </div>
    </div>
  );
}
