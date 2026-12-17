import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Plus, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { RichText } from '@/components/learning/RichText';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { PracticeQuestion } from '@/types/learning.types';

/**
 * Topic practice: multiple-choice questions marked on the server.
 *
 * Business rules (enforced server-side, mirrored here):
 * - The correct answer is not sent until the question is answered.
 * - The first answer counts; a question cannot be re-answered for a better score.
 * - A new set is offered only once every current question is answered.
 */
export function PracticePanel({ topicId }: { topicId: string }) {
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    learningService
      .getPractice(topicId)
      .then((qs) => !cancelled && setQuestions(qs))
      .catch((err) => !cancelled && setError(message(err, 'Could not load practice questions.')))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [topicId]);

  const submit = async (q: PracticeQuestion) => {
    const choice = selected[q.id];
    if (choice == null) return;
    setSubmitting(q.id);
    try {
      const result = await learningService.submitPractice(q.id, choice);
      setQuestions((prev) =>
        prev.map((x) =>
          x.id === q.id
            ? {
                ...x,
                selectedIndex: choice,
                correct: result.correct,
                correctOptionIndex: result.correctOptionIndex,
                explanation: result.explanation,
              }
            : x,
        ),
      );
    } catch (err) {
      setError(message(err, 'Could not submit your answer.'));
    } finally {
      setSubmitting(null);
    }
  };

  const loadMore = async () => {
    setLoadingMore(true);
    setError(null);
    try {
      setQuestions(await learningService.morePractice(topicId));
    } catch (err) {
      setError(message(err, 'Could not load more questions.'));
    } finally {
      setLoadingMore(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-sm text-[var(--textSecondary)]" role="status">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
        Preparing practice questions…
      </div>
    );
  }

  const answered = questions.filter((q) => q.selectedIndex != null);
  const correct = answered.filter((q) => q.correct).length;
  const allAnswered = questions.length > 0 && answered.length === questions.length;

  return (
    <div className="space-y-4">
      {questions.length > 0 && (
        <p className="text-sm text-[var(--textSecondary)]">
          {answered.length} of {questions.length} answered · {correct} correct
        </p>
      )}
      {error && <p className="text-sm text-[var(--error)]">{error}</p>}

      {questions.map((q, idx) => {
        const done = q.selectedIndex != null;
        return (
          <div key={q.id} className="space-y-3 rounded-xl border border-[var(--border)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--primary)]">Question {idx + 1}</span>
              <Badge variant="info" size="sm">
                {q.difficulty}
              </Badge>
            </div>
            <RichText text={q.prompt} />
            <div className="space-y-2">
              {q.options.map((opt, i) => {
                const isChosen = done ? q.selectedIndex === i : selected[q.id] === i;
                const isCorrect = done && q.correctOptionIndex === i;
                const isWrongChoice = done && isChosen && !q.correct;
                return (
                  <label
                    key={i}
                    className={`flex items-center gap-2.5 rounded-lg border p-2.5 text-sm transition ${
                      isCorrect
                        ? 'border-[var(--success)] bg-[var(--surfaceHover)]'
                        : isWrongChoice
                          ? 'border-[var(--error)]'
                          : isChosen
                            ? 'border-[var(--primary)] bg-[var(--surfaceHover)]'
                            : 'border-[var(--border)] hover:bg-[var(--surfaceHover)]'
                    } ${done ? 'cursor-default' : 'cursor-pointer'}`}
                  >
                    <input
                      type="radio"
                      name={`practice-${q.id}`}
                      disabled={done}
                      checked={isChosen}
                      onChange={() => setSelected((s) => ({ ...s, [q.id]: i }))}
                    />
                    <span className="flex-1 text-[var(--text)]">{opt}</span>
                    {isCorrect && <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />}
                    {isWrongChoice && <XCircle className="h-4 w-4 text-[var(--error)]" />}
                  </label>
                );
              })}
            </div>
            {done ? (
              q.explanation && (
                <div className="rounded-lg bg-[var(--surfaceHover)] p-3 text-sm">
                  <strong className="text-[var(--text)]">{q.correct ? 'Correct. ' : 'Not quite. '}</strong>
                  <span className="text-[var(--textSecondary)]">{q.explanation}</span>
                </div>
              )
            ) : (
              <Button
                size="sm"
                disabled={selected[q.id] == null}
                isLoading={submitting === q.id}
                onClick={() => submit(q)}
              >
                Check answer
              </Button>
            )}
          </div>
        );
      })}

      {allAnswered && (
        <Button variant="outline" leftIcon={<Plus size={16} />} isLoading={loadingMore} onClick={loadMore}>
          More questions
        </Button>
      )}
    </div>
  );
}

function message(err: unknown, fallback: string): string {
  return err instanceof LearningServiceError ? err.message : fallback;
}
