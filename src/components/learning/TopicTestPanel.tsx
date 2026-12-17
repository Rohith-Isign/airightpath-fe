import { useCallback, useEffect, useState } from 'react';
import { Award, CheckCircle2, ClipboardCheck, Loader2, RotateCcw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { RichText } from '@/components/learning/RichText';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { LearningTopic, TopicTest } from '@/types/learning.types';

const errorText = (err: unknown, fallback: string) =>
  err instanceof LearningServiceError ? err.message : fallback;

/**
 * The topic's MCQ test and, once the topic is completed, its re-test.
 *
 * Business rules (enforced on the server, mirrored here):
 * - Passing the topic test (pass mark from the server, 70%) is what completes
 *   the topic; there is no "mark complete" button.
 * - A failed test can be retaken with new questions.
 * - Once completed, the re-test checks the learning stuck and is compared
 *   with the topic test score. A low re-test suggests revising; it does not
 *   undo completion.
 * - An open test resumes; asking again never swaps in easier questions.
 */
export function TopicTestPanel({
  topic,
  onPassed,
}: {
  topic: LearningTopic;
  /** Called when a topic test is passed, so the roadmap can show the topic completed. */
  onPassed: (topicId: string, score: number) => void;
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

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      setActive(await learningService.startTopicTest(topic.id, kind));
    } catch (err) {
      setError(errorText(err, 'Could not start the test. Please try again.'));
    } finally {
      setStarting(false);
    }
  };

  const onSubmitted = (result: TopicTest) => {
    setActive(result);
    setHistory((h) => [result, ...h.filter((t) => t.id !== result.id)]);
    if (result.kind === 'TOPIC' && result.passed && result.score != null) onPassed(topic.id, result.score);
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
        <TestRunner test={active} onSubmitted={onSubmitted} />
        {active.status === 'SUBMITTED' && (
          <Button variant="outline" onClick={() => setActive(null)}>
            Back to tests
          </Button>
        )}
      </div>
    );
  }

  const submitted = history.filter((t) => t.status === 'SUBMITTED');
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[var(--border)] p-5">
        <div className="flex items-start gap-3">
          <ClipboardCheck className="mt-0.5 h-6 w-6 flex-shrink-0 text-[var(--primary)]" />
          <div className="flex-1 space-y-2">
            <h3 className="text-lg font-semibold text-[var(--text)]">
              {completed ? 'Re-test: check it stuck' : 'Topic test'}
            </h3>
            <p className="text-sm text-[var(--textSecondary)]">
              {completed
                ? 'You passed this topic. Take the re-test with new questions to confirm you still know it — your score is compared with your topic test.'
                : '10 multiple-choice questions on this lesson. Score 70% or more to complete the topic. Unanswered questions count as wrong. You can retake it with new questions.'}
            </p>
            {error && <p className="text-sm text-[var(--error)]">{error}</p>}
            <Button isLoading={starting} onClick={start}>
              {completed ? 'Start re-test' : submitted.length ? 'Retake topic test' : 'Start topic test'}
            </Button>
            {starting && (
              <p className="text-xs text-[var(--textSecondary)]">Writing fresh questions — this takes a few seconds…</p>
            )}
          </div>
        </div>
      </div>

      {submitted.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-semibold text-[var(--text)]">Your attempts</h4>
          <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
            {submitted.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => setActive(t)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:bg-[var(--surfaceHover)]"
                >
                  <span className="text-[var(--text)]">
                    {t.kind === 'RETEST' ? 'Re-test' : 'Topic test'} ·{' '}
                    {t.submittedAt ? new Date(t.submittedAt).toLocaleDateString() : ''}
                  </span>
                  <Badge variant={t.passed ? 'success' : 'warning'} size="sm">
                    {t.score ?? 0}% {t.passed ? 'passed' : 'not passed'}
                  </Badge>
                </button>
              </li>
            ))}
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
export function TestRunner({ test, onSubmitted }: { test: TopicTest; onSubmitted: (t: TopicTest) => void }) {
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

  const submit = async () => {
    // Unanswered questions count as wrong, so ask once before submitting with gaps.
    if (unanswered > 0 && !confirming) {
      setConfirming(true);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      onSubmitted(await learningService.submitTest(test.id, answers));
    } catch (err) {
      setError(errorText(err, 'Could not submit the test. Your answers are still here — try again.'));
    } finally {
      setSubmitting(false);
      setConfirming(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold text-[var(--text)]">{test.title}</h3>
        <Badge variant="info" size="sm">
          {test.kind === 'FINAL' ? 'Final test' : test.kind === 'RETEST' ? 'Re-test' : 'Topic test'} · pass{' '}
          {test.passMark}%
        </Badge>
      </div>

      {done && <TestResult test={test} />}

      <ol className="space-y-4">
        {test.questions.map((q, i) => {
          const chosen = done ? q.selectedOptionIndex : answers[q.id];
          return (
            <li key={q.id} className="space-y-3 rounded-xl border border-[var(--border)] p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold text-[var(--text)]">Question {i + 1}</p>
                {test.kind === 'FINAL' && (
                  <span className="text-xs text-[var(--textSecondary)]">{q.topicTitle}</span>
                )}
              </div>
              <RichText text={q.prompt} />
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
                      className={`flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${
                        isRight
                          ? 'border-[var(--success)] bg-[var(--success)]/10'
                          : isWrongChoice
                            ? 'border-[var(--error)] bg-[var(--error)]/10'
                            : isChosen
                              ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                              : 'border-[var(--border)] hover:bg-[var(--surfaceHover)]'
                      }`}
                    >
                      <span className="font-semibold text-[var(--textSecondary)]">{String.fromCharCode(65 + idx)}.</span>
                      <span className="flex-1 text-[var(--text)]">{option}</span>
                      {isRight && <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-[var(--success)]" />}
                      {isWrongChoice && <XCircle className="h-4 w-4 flex-shrink-0 text-[var(--error)]" />}
                    </button>
                  );
                })}
              </div>
              {done && q.selectedOptionIndex == null && (
                <p className="text-xs text-[var(--warning)]">Not answered — counted as wrong.</p>
              )}
              {done && q.explanation && (
                <div className="rounded-lg bg-[var(--surfaceHover)] p-3 text-sm">
                  <RichText text={q.explanation} />
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {!done && (
        <div className="sticky bottom-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--cardBg,var(--surface))] p-3 shadow">
          <span className="text-sm text-[var(--textSecondary)]">
            {answered} of {test.questions.length} answered
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {confirming && (
              <span className="text-sm text-[var(--warning)]">
                {unanswered} unanswered will count as wrong. Submit anyway?
              </span>
            )}
            {confirming && (
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                Keep answering
              </Button>
            )}
            <Button isLoading={submitting} onClick={submit}>
              {confirming ? 'Submit anyway' : 'Submit test'}
            </Button>
          </div>
          {error && <p className="w-full text-sm text-[var(--error)]">{error}</p>}
        </div>
      )}
    </div>
  );
}

function TestResult({ test }: { test: TopicTest }) {
  const score = test.score ?? 0;
  const change = test.previousScore != null ? score - test.previousScore : null;
  const weakTopics = test.topicScores.filter((t) => !t.passed);
  return (
    <div
      className={`space-y-3 rounded-xl border-2 p-5 ${
        test.passed ? 'border-[var(--success)]' : 'border-[var(--warning)]'
      }`}
    >
      <div className="flex flex-wrap items-center gap-3">
        {test.passed ? (
          <Award className="h-8 w-8 text-[var(--success)]" />
        ) : (
          <RotateCcw className="h-8 w-8 text-[var(--warning)]" />
        )}
        <div>
          <p className="text-2xl font-bold text-[var(--text)]">{score}%</p>
          <p className="text-sm text-[var(--textSecondary)]">
            {test.correctCount ?? 0} of {test.totalQuestions} correct · pass mark {test.passMark}%
          </p>
        </div>
      </div>
      <p className="text-sm text-[var(--text)]">
        {test.kind === 'TOPIC'
          ? test.passed
            ? 'Passed — this topic is now completed on your roadmap. Come back later for the re-test.'
            : 'Not passed yet. Review the explanations below, revisit the lesson or ask the AI tutor, then retake the test with new questions.'
          : test.kind === 'RETEST'
            ? test.passed
              ? 'You kept what you learned.'
              : 'Some of this has faded — a quick revision of the lesson is recommended.'
            : test.passed
              ? 'You passed the final test across your whole plan.'
              : 'Revise the topics listed below, then take the final test again.'}
      </p>
      {change != null && (
        <p className="text-sm text-[var(--textSecondary)]">
          Compared with your topic test ({test.previousScore}%):{' '}
          <strong className={change >= 0 ? 'text-[var(--success)]' : 'text-[var(--warning)]'}>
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
