import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock, Loader2, Trophy, X, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { RichText } from '@/components/learning/RichText';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { ItemSummary, PracticeItemView, PracticeStatus } from '@/types/practice.types';

const SECONDS_PER_QUESTION = 60;
const PASS_MARK = 70;

interface Q {
  view: PracticeItemView;
  choice: number | null;
  correctIndex?: number;
  explanation?: string;
}

/**
 * A timed test over the chapter's MCQs not answered right yet, all on one page, like a real
 * aptitude round: a minute per question, answers can be changed (click again to
 * clear) until Submit, then every answer is checked at once and the result shown.
 * Each answer is saved through the normal practice API, so progress counts.
 */
export function ChapterTest({
  items,
  topicTitle,
  onClose,
  onRetake,
  onAnswered,
}: {
  /** The questions to ask. Must stay the same array while the test is open. */
  items: ItemSummary[];
  topicTitle: string;
  onClose: () => void;
  /** Called with the ids still not right, to take those again. */
  onRetake: (ids: string[]) => void;
  onAnswered: (id: string, status: PracticeStatus) => void;
}) {
  const [qs, setQs] = useState<Q[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [left, setLeft] = useState(items.length * SECONDS_PER_QUESTION);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const submittedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all(items.map((i) => learningService.practice.getItem(i.id)))
      .then((views) => {
        if (!cancelled) setQs(views.filter((v) => v.mcq).map((v) => ({ view: v, choice: null })));
      })
      .catch((err) => {
        if (!cancelled)
          setLoadError(err instanceof LearningServiceError ? err.message : 'Could not load the test questions.');
      });
    return () => {
      cancelled = true;
    };
  }, [items]);

  const submit = useCallback(async () => {
    if (!qs || submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    const next = await Promise.all(
      qs.map(async (q) => {
        if (q.choice == null) return q;
        try {
          const r = await learningService.practice.answer(q.view.id, q.choice);
          onAnswered(q.view.id, r.item.status);
          return { ...q, correctIndex: r.correctIndex, explanation: r.explanation };
        } catch {
          return q;
        }
      }),
    );
    setQs(next);
    setSubmitting(false);
    setDone(true);
  }, [qs, onAnswered]);

  // Countdown; time up submits whatever is answered.
  useEffect(() => {
    if (!qs || done) return;
    if (left <= 0) {
      void submit();
      return;
    }
    const t = window.setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left, qs, done, submit]);

  const answered = qs?.filter((q) => q.choice != null).length ?? 0;
  const result = useMemo(() => {
    if (!done || !qs) return null;
    const right = qs.filter((q) => q.choice != null && q.choice === q.correctIndex).length;
    return { right, score: Math.round((right / qs.length) * 100) };
  }, [done, qs]);

  const pick = (idx: number, opt: number) =>
    setQs((all) => all && all.map((q, i) => (i === idx ? { ...q, choice: q.choice === opt ? null : opt } : q)));

  const mm = String(Math.floor(Math.max(left, 0) / 60)).padStart(2, '0');
  const ss = String(Math.max(left, 0) % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--background)]" role="dialog" aria-modal="true">
      <div className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--background)]">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[var(--text)]">Chapter test · {topicTitle}</p>
            <p className="text-xs text-[var(--textSecondary)]">
              {done ? 'Finished' : `${answered} of ${qs?.length ?? items.length} answered`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!done && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-bold tabular-nums ${
                  left < 60
                    ? 'bg-[var(--error)]/10 text-[var(--error)]'
                    : 'bg-[var(--primary)]/10 text-[var(--primary)]'
                }`}
              >
                <Clock size={14} /> {mm}:{ss}
              </span>
            )}
            <button
              type="button"
              aria-label="Close test"
              onClick={() => (done || window.confirm('Leave the test? Your answers will not be saved.')) && onClose()}
              className="rounded-lg p-2 text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)]"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        {loadError && (
          <p className="rounded-lg border border-[var(--error)] p-3 text-sm text-[var(--error)]">{loadError}</p>
        )}
        {!qs && !loadError && (
          <div className="flex justify-center py-16" role="status" aria-label="Loading test">
            <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
          </div>
        )}

        {result && qs && (
          <section
            aria-live="polite"
            className={`flex flex-wrap items-center gap-4 rounded-2xl border-2 p-5 ${
              result.score >= PASS_MARK ? 'border-[var(--success)]' : 'border-[var(--warning)]'
            }`}
          >
            <span
              className={`flex h-20 w-20 items-center justify-center rounded-full border-4 text-2xl font-extrabold ${
                result.score >= PASS_MARK
                  ? 'border-[var(--success)] text-[var(--success)]'
                  : 'border-[var(--warning)] text-[var(--warning)]'
              }`}
            >
              {result.score}%
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
                {result.score >= PASS_MARK && <Trophy size={18} className="text-[var(--success)]" />}
                {result.score >= PASS_MARK ? 'Passed!' : 'Not passed yet'}
              </p>
              <p className="text-sm text-[var(--textSecondary)]">
                {result.right} of {qs.length} correct · {qs.filter((q) => q.choice == null).length} skipped · pass mark{' '}
                {PASS_MARK}%. Review the answers below.
              </p>
            </div>
            <div className="flex gap-2">
              {result.right < qs.length && (
                <Button
                  onClick={() =>
                    onRetake(qs.filter((q) => q.choice == null || q.choice !== q.correctIndex).map((q) => q.view.id))
                  }
                >
                  Retake
                </Button>
              )}
              <Button variant={result.right < qs.length ? 'outline' : 'primary'} onClick={onClose}>
                Done
              </Button>
            </div>
          </section>
        )}

        {qs?.map((q, i) => (
          <section key={q.view.id} className="space-y-3 rounded-2xl border border-[var(--border)] p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-[var(--primary)]">
              Question {i + 1} of {qs.length}
            </p>
            <RichText text={q.view.mcq!.prompt} />
            <div className="space-y-2" role="radiogroup" aria-label={`Options for question ${i + 1}`}>
              {q.view.mcq!.options.map((opt, o) => {
                const selected = q.choice === o;
                const correct = done && o === q.correctIndex;
                const wrong = done && selected && o !== q.correctIndex;
                return (
                  <button
                    key={o}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={done || submitting}
                    onClick={() => pick(i, o)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left text-sm transition ${
                      correct
                        ? 'border-[var(--success)] bg-[var(--success)]/10'
                        : wrong
                          ? 'border-[var(--error)] bg-[var(--error)]/10'
                          : selected
                            ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                            : 'border-[var(--border)] hover:border-[var(--primary)]/50'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                        selected && !done
                          ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                          : 'border-[var(--border)] text-[var(--textSecondary)]'
                      }`}
                    >
                      {String.fromCharCode(65 + o)}
                    </span>
                    <span className="flex-1 whitespace-pre-wrap text-[var(--text)]">{opt}</span>
                    {correct && <CheckCircle2 size={18} className="text-[var(--success)]" />}
                    {wrong && <XCircle size={18} className="text-[var(--error)]" />}
                  </button>
                );
              })}
            </div>
            {done && q.choice == null && <p className="text-xs font-medium text-[var(--warning)]">Skipped</p>}
            {done && q.explanation && <RichText text={q.explanation} className="text-sm" />}
          </section>
        ))}

        {qs && !done && (
          <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--background)] py-3">
            <span className="text-xs text-[var(--textSecondary)]">
              Click an option again to unselect. Unanswered questions count as wrong.
            </span>
            <Button onClick={() => void submit()} isLoading={submitting}>
              Submit test ({answered}/{qs.length})
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
