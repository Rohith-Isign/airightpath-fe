import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { RichText } from '@/components/learning/RichText';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { LearningTopic, TopicTest } from '@/types/learning.types';

const errorText = (err: unknown, fallback: string) =>
  err instanceof LearningServiceError ? err.message : fallback;

/**
 * The topic's MCQ exam and, once the topic is completed, its re-test.
 *
 * Best-practice flow:
 * - Score 70%+ to mark the topic Completed on the roadmap.
 * - Immediately after submission, shows Correct, Incorrect, Total Score (%),
 *   and clear next actions:
 *   • If NOT passed → Read Lesson Again, Review Explanations, Retake Exam.
 *   • If PASSED     → Back to Skill Topics, Next Topic, or Re-test later.
 */
export function TopicTestPanel({
  topic,
  onPassed,
  onReadLesson,
  onBackToTopics,
  onNextTopic,
  scrollContainerToTop,
}: {
  topic: LearningTopic;
  /** Called when a topic test is passed, so the roadmap can show the topic completed. */
  onPassed: (topicId: string, score: number) => void;
  /** Jumps back to the Learn tab so the candidate can revise before retaking. */
  onReadLesson?: () => void;
  /** Returns to the skill's Basic → Intermediate → Advanced topic list. */
  onBackToTopics?: () => void;
  /** Moves to the next roadmap topic after passing. */
  onNextTopic?: () => void;
  /** Scrolls the right-hand content pane back to the top after submitting/retaking. */
  scrollContainerToTop?: () => void;
}) {
  const [history, setHistory] = useState<TopicTest[]>([]);
  const [active, setActive] = useState<TopicTest | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tests = await learningService.getTopicTests(topic.id);
      setHistory(tests);
      // Resume an open test straight away, so a refresh never loses the candidate's place.
      setActive(tests.find((t) => t.status === 'GENERATED') ?? null);
    } catch (err) {
      setError(errorText(err, 'Could not load your tests.'));
    } finally {
      setLoading(false);
    }
  }, [topic.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const completed = topic.status === 'COMPLETED';
  const kind = completed ? 'RETEST' : 'TOPIC';

  const start = async (overrideKind?: 'TOPIC' | 'RETEST') => {
    setStarting(true);
    setError(null);
    try {
      const next = await learningService.startTopicTest(topic.id, overrideKind ?? kind);
      setActive(next);
      scrollContainerToTop?.();
    } catch (err) {
      setError(errorText(err, 'Could not start the test. Please try again.'));
    } finally {
      setStarting(false);
    }
  };

  const onSubmitted = (result: TopicTest) => {
    setActive(result);
    setHistory((h) => [result, ...h.filter((t) => t.id !== result.id)]);
    if (result.kind === 'TOPIC' && result.passed && result.score != null) {
      onPassed(topic.id, result.score);
    }
    scrollContainerToTop?.();
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  if (active) {
    const isSubmitted = active.status === 'SUBMITTED';
    return (
      <div className="space-y-5">
        <TestRunner
          test={active}
          onSubmitted={onSubmitted}
          onReadLesson={onReadLesson}
          onBackToTopics={onBackToTopics}
          onNextTopic={onNextTopic}
          onRetake={() => void start(active.passed ? 'RETEST' : 'TOPIC')}
          retaking={starting}
        />

        {isSubmitted && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" leftIcon={<ArrowLeft size={14} />} onClick={() => setActive(null)}>
                All attempts
              </Button>
              {onBackToTopics && (
                <Button variant="ghost" size="sm" onClick={onBackToTopics}>
                  Back to {topic.skillName} topics
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!active.passed && onReadLesson && (
                <Button variant="outline" size="sm" leftIcon={<BookOpen size={14} />} onClick={onReadLesson}>
                  Read lesson again
                </Button>
              )}
              <Button
                size="sm"
                variant={active.passed ? 'outline' : 'primary'}
                isLoading={starting}
                leftIcon={<RotateCcw size={14} />}
                onClick={() => void start(active.passed ? 'RETEST' : 'TOPIC')}
              >
                {active.passed ? 'Take re-test' : 'Retake exam'}
              </Button>
              {active.passed && onNextTopic && (
                <Button size="sm" rightIcon={<ArrowRight size={14} />} onClick={onNextTopic}>
                  Next topic
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  const submitted = history.filter((t) => t.status === 'SUBMITTED');
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-sm">
        <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
            <ClipboardCheck className="h-6 w-6" />
          </span>
          <div className="flex-1 space-y-2">
            <h3 className="text-lg font-bold text-[var(--text)]">
              {completed ? 'Re-test: check it stuck' : 'Topic MCQ Exam'}
            </h3>
            <p className="text-sm leading-relaxed text-[var(--textSecondary)]">
              {completed
                ? 'You already passed this topic. Take a fresh re-test to confirm you still remember everything — your new score is compared against your previous best.'
                : 'Answer 10 multiple-choice questions on this lesson. Score 70% or higher to mark the topic Completed. If you do not pass, read the lesson again and retake with fresh questions.'}
            </p>
            {error && <p className="text-sm font-medium text-[var(--error)]">{error}</p>}
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <Button isLoading={starting} onClick={() => void start()}>
                {completed ? 'Start re-test' : submitted.length ? 'Retake topic exam' : 'Start topic exam'}
              </Button>
              {onBackToTopics && (
                <Button variant="outline" onClick={onBackToTopics}>
                  Back to {topic.skillName} topics
                </Button>
              )}
            </div>
            {starting && (
              <p className="text-xs text-[var(--textSecondary)]">Writing fresh questions — this takes a few seconds…</p>
            )}
          </div>
        </div>
      </div>

      {submitted.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-sm font-bold text-[var(--text)]">Your attempts</h4>
          <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            {submitted.map((t) => {
              const correct = t.correctCount ?? 0;
              const incorrect = Math.max(0, t.totalQuestions - correct);
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setActive(t);
                      scrollContainerToTop?.();
                    }}
                    className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left text-sm transition hover:bg-[var(--surfaceHover)]"
                  >
                    <div>
                      <span className="font-semibold text-[var(--text)]">
                        {t.kind === 'RETEST' ? 'Re-test' : 'Topic exam'}
                      </span>
                      <span className="ml-2 text-xs text-[var(--textSecondary)]">
                        {t.submittedAt ? new Date(t.submittedAt).toLocaleDateString() : ''}
                      </span>
                      <span className="ml-3 text-xs font-medium text-[var(--textSecondary)] tabular-nums">
                        {correct} correct · {incorrect} incorrect
                      </span>
                    </div>
                    <Badge variant={t.passed ? 'success' : 'warning'} size="sm">
                      {t.score ?? 0}% · {t.passed ? 'Passed' : 'Not passed'}
                    </Badge>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Takes and reviews one test: all questions on one page, submitted together.
 * Shared by topic tests, re-tests and the final plan test.
 */
export function TestRunner({
  test,
  onSubmitted,
  onReadLesson,
  onBackToTopics,
  onNextTopic,
  onRetake,
  retaking = false,
  onSubmit = learningService.submitTest,
  autoSubmit = false,
}: {
  test: TopicTest;
  onSubmitted: (t: TopicTest) => void;
  /** Sends the answers; the proctored final test adds its own record to them. */
  onSubmit?: (testId: string, answers: Record<string, number>) => Promise<TopicTest>;
  /** Turned on to submit what is answered so far, without asking. */
  autoSubmit?: boolean;
  onReadLesson?: () => void;
  onBackToTopics?: () => void;
  onNextTopic?: () => void;
  onRetake?: () => void;
  retaking?: boolean;
}) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAnswers({});
    setConfirming(false);
    setError(null);
  }, [test.id]);

  const done = test.status === 'SUBMITTED';
  const answered = Object.keys(answers).length;
  const unanswered = test.questions.length - answered;

  const submit = async (force = false) => {
    if (unanswered > 0 && !confirming && !force) {
      setConfirming(true);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      onSubmitted(await onSubmit(test.id, answers));
    } catch (err) {
      setError(errorText(err, 'Could not submit the test. Your answers are still here — try again.'));
    } finally {
      setSubmitting(false);
      setConfirming(false);
    }
  };

  useEffect(() => {
    if (autoSubmit && !done) void submit(true);
    // once, when it is turned on; if sending fails the button below still works
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSubmit]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold text-[var(--text)]">{test.title}</h3>
        <Badge variant="info" size="sm">
          {test.kind === 'FINAL' ? 'Final test' : test.kind === 'RETEST' ? 'Re-test' : 'Topic exam'} · pass{' '}
          {test.passMark}%
        </Badge>
      </div>

      {done && (
        <TestResult
          test={test}
          onReadLesson={onReadLesson}
          onBackToTopics={onBackToTopics}
          onNextTopic={onNextTopic}
          onRetake={onRetake}
          retaking={retaking}
        />
      )}

      <ol className="space-y-4">
        {test.questions.map((q, i) => {
          const chosen = done ? q.selectedOptionIndex : answers[q.id];
          return (
            <li
              key={q.id}
              className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-subtle"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--textSecondary)]">
                  Question {i + 1} of {test.questions.length}
                </p>
                {test.kind === 'FINAL' && (
                  <span className="text-xs font-medium text-[var(--textSecondary)]">{q.topicTitle}</span>
                )}
              </div>
              <RichText text={q.prompt} className="text-[15px] font-medium leading-relaxed text-[var(--text)]" />
              <div className="space-y-2" role="radiogroup" aria-label={`Question ${i + 1}`}>
                {q.options.map((option, idx) => {
                  const isChosen = chosen === idx;
                  const isRight = done && q.correctOptionIndex === idx;
                  const isWrongChoice = done && isChosen && !isRight;
                  return (
                    <button
                      key={idx}
                      type="button"
                      role="radio"
                      aria-checked={isChosen}
                      disabled={done}
                      onClick={() => setAnswers((a) => ({ ...a, [q.id]: idx }))}
                      className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                        isRight
                          ? 'border-2 border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                          : isWrongChoice
                            ? 'border-2 border-rose-500 bg-rose-50 dark:bg-rose-950/40'
                            : isChosen
                              ? 'border-2 border-emerald-600 bg-emerald-50/70 shadow-sm dark:border-emerald-500 dark:bg-emerald-950/35'
                              : 'border-[var(--border)] hover:border-emerald-300 hover:bg-[var(--surfaceHover)]'
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold transition ${
                          isRight || (isChosen && !done)
                            ? 'bg-[#04AA6D] text-white'
                            : isWrongChoice
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {String.fromCharCode(65 + idx)}
                      </span>
                      <span className={`flex-1 leading-snug text-[var(--text)] ${isChosen && !done ? 'font-semibold' : ''}`}>
                        {option}
                      </span>
                      {(isRight || (isChosen && !done)) && (
                        <CheckCircle2
                          className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
                          aria-label={isRight ? 'Correct answer' : 'Selected'}
                        />
                      )}
                      {isWrongChoice && <XCircle className="h-5 w-5 shrink-0 text-rose-600" aria-label="Incorrect answer" />}
                    </button>
                  );
                })}
              </div>
              {done && q.selectedOptionIndex == null && (
                <p className="text-xs font-medium text-[var(--warning)]">Not answered — counted as wrong.</p>
              )}
              {done && q.explanation && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 text-sm leading-relaxed text-[var(--textSecondary)]">
                  <strong className="mr-1 text-[var(--text)]">Explanation:</strong>
                  <RichText text={q.explanation} className="inline" />
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {!done && (
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-lg dark:border-slate-700 dark:bg-slate-900 sm:pr-44">
          <span className="text-sm font-semibold text-[var(--textSecondary)] tabular-nums">
            {answered} of {test.questions.length} answered
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {confirming && (
              <span className="text-xs font-medium text-[var(--warning)]">
                {unanswered} unanswered will count as wrong. Submit anyway?
              </span>
            )}
            {confirming && (
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                Keep answering
              </Button>
            )}
            <Button isLoading={submitting} onClick={() => void submit()}>
              {confirming ? 'Submit anyway' : 'Submit exam'}
            </Button>
          </div>
          {error && <p className="w-full text-sm text-[var(--error)]">{error}</p>}
        </div>
      )}
    </div>
  );
}

function TestResult({
  test,
  onReadLesson,
  onBackToTopics,
  onNextTopic,
  onRetake,
  retaking = false,
}: {
  test: TopicTest;
  onReadLesson?: () => void;
  onBackToTopics?: () => void;
  onNextTopic?: () => void;
  onRetake?: () => void;
  retaking?: boolean;
}) {
  const score = test.score ?? 0;
  const correct = test.correctCount ?? 0;
  const incorrect = Math.max(0, test.totalQuestions - correct);
  const change = test.previousScore != null ? score - test.previousScore : null;
  const weakTopics = test.topicScores.filter((t) => !t.passed);

  return (
    <div
      className={`space-y-4 rounded-2xl border-2 p-5 shadow-sm ${
        test.passed
          ? 'border-emerald-500 bg-gradient-to-br from-emerald-50/80 to-teal-50/40 dark:from-emerald-950/40 dark:to-teal-950/20'
          : 'border-amber-500 bg-gradient-to-br from-amber-50/80 to-orange-50/40 dark:from-amber-950/35 dark:to-orange-950/20'
      }`}
    >
      {/* Top status & score */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              test.passed
                ? 'bg-emerald-600 text-white'
                : 'bg-amber-500 text-white'
            }`}
          >
            {test.passed ? <Award className="h-6 w-6" /> : <RotateCcw className="h-6 w-6" />}
          </span>
          <div>
            <p
              className={`text-xs font-bold uppercase tracking-wider ${
                test.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-300'
              }`}
            >
              {test.kind === 'FINAL'
                ? test.passed
                  ? 'Final test passed'
                  : 'Final test not passed yet'
                : test.passed
                  ? 'Exam Passed · Topic Completed'
                  : 'Not Passed Yet · Read & Retake'}
            </p>
            <p className="mt-0.5 text-2xl font-extrabold text-[var(--text)] tabular-nums">
              {score}% <span className="text-sm font-semibold text-[var(--textSecondary)]">({test.passMark}% required)</span>
            </p>
          </div>
        </div>
      </div>

      {/* Explicit Correct / Incorrect / Total Tiles */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-emerald-200 bg-[var(--surface)] px-4 py-3 text-center dark:border-emerald-900/60">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Correct</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums dark:text-emerald-400">{correct}</p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-[var(--surface)] px-4 py-3 text-center dark:border-rose-900/60">
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">Incorrect</p>
          <p className="mt-1 text-2xl font-extrabold text-rose-700 tabular-nums dark:text-rose-400">{incorrect}</p>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-center">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">Total</p>
          <p className="mt-1 text-2xl font-extrabold text-[var(--text)] tabular-nums">{test.totalQuestions}</p>
        </div>
      </div>

      {/* Guidance message */}
      <p className="text-sm leading-relaxed text-[var(--text)]">
        {test.kind === 'TOPIC'
          ? test.passed
            ? 'Great job! This topic is now marked Completed on your roadmap. Move on to the next topic or take a re-test later to keep it sharp.'
            : 'You have not reached the pass mark yet. Review the explanations below, go back to read the lesson carefully, and retake the exam with fresh questions.'
          : test.kind === 'RETEST'
            ? test.passed
              ? 'You retained what you learned.'
              : 'Some concepts have faded — read the lesson again and retake when ready.'
            : test.passed
              ? 'You passed the final test across your whole roadmap.'
              : 'Revise the topics listed below, then take the final test again.'}
      </p>

      {/* Direct next-step buttons */}
      {(onReadLesson || onRetake || onBackToTopics || onNextTopic) && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {!test.passed && onReadLesson && (
            <Button size="sm" variant="primary" leftIcon={<BookOpen size={14} />} onClick={onReadLesson}>
              Read lesson again
            </Button>
          )}
          {onRetake && (
            <Button
              size="sm"
              variant={test.passed ? 'outline' : 'outline'}
              isLoading={retaking}
              leftIcon={<RotateCcw size={14} />}
              onClick={onRetake}
            >
              {test.passed ? 'Take re-test' : 'Retake exam'}
            </Button>
          )}
          {onBackToTopics && (
            <Button size="sm" variant="outline" leftIcon={<ArrowLeft size={14} />} onClick={onBackToTopics}>
              Back to topics
            </Button>
          )}
          {test.passed && onNextTopic && (
            <Button size="sm" variant="primary" rightIcon={<ArrowRight size={14} />} onClick={onNextTopic}>
              Next topic
            </Button>
          )}
        </div>
      )}

      {change != null && (
        <p className="text-xs text-[var(--textSecondary)]">
          Compared with your previous topic test ({test.previousScore}%):{' '}
          <strong className={change >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'}>
            {change >= 0 ? '+' : ''}
            {change} points
          </strong>
        </p>
      )}
      {test.kind === 'FINAL' && test.topicScores.length > 0 && (
        <ul className="space-y-1 text-sm">
          {test.topicScores.map((t) => (
            <li key={t.topicId} className="flex items-center justify-between gap-2">
              <span className="text-[var(--text)]">{t.topicTitle}</span>
              <Badge variant={t.passed ? 'success' : 'warning'} size="sm">
                {t.correct}/{t.total} · {t.score}%
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {test.kind === 'FINAL' && weakTopics.length > 0 && (
        <p className="text-sm text-[var(--warning)]">Revise: {weakTopics.map((t) => t.topicTitle).join(', ')}</p>
      )}
    </div>
  );
}
