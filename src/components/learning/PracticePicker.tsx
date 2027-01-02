import { useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { codingTestName } from '@/utils/learning-exam.utils';
import type { CodingPracticeProgress, CodingTestSummary } from '@/types/coding-test.types';

/** Coding practice → what to practise: sets still to finish, the overall mix, or one topic. */
export function PracticePicker({
  summary,
  busy,
  onClose,
  onStart,
  onRetry,
}: Readonly<{
  summary?: CodingTestSummary | null;
  busy: boolean;
  onClose: () => void;
  /** Null for the overall mix. */
  onStart: (topic: string | null) => void;
  onRetry: (testId: string) => void;
}>) {
  const [chosen, setChosen] = useState<string | null>(null);
  const practice = summary?.practice ?? [];
  const toRetry = summary?.toRetry ?? [];
  const choose = (id: string, run: () => void) => {
    setChosen(id);
    run();
  };
  const writing = busy && practice.some((p) => (p.key ?? 'ALL') === chosen && p.left === 0);

  return (
    <Modal isOpen size="lg" title="Coding practice" onClose={() => !busy && onClose()}>
      <div className="space-y-5">
        {writing && (
          <p role="status" className="rounded-lg bg-[var(--surface1)] p-3 text-sm text-[var(--text)]">
            Writing new questions for you. This can take a few minutes, please keep this page open.
          </p>
        )}
        {toRetry.length > 0 && (
          <section>
            <h3 className="text-sm font-bold text-[var(--text)]">Finish these first</h3>
            <p className="text-xs text-[var(--textSecondary)]">
              Some test cases still fail. Your code is kept, so you can fix it and submit again.
            </p>
            <ul className="mt-2 space-y-2">
              {toRetry.map((t) => (
                <li
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] p-3"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-[var(--text)]">{codingTestName(t)}</span>
                    <span className="block text-xs tabular-nums text-[var(--textSecondary)]">
                      {t.score}% · {t.testsPassed} of {t.testsTotal} test cases passed
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    isLoading={busy && chosen === t.id}
                    leftIcon={<RotateCcw size={14} />}
                    onClick={() => choose(t.id, () => onRetry(t.id))}
                  >
                    Try again
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <h3 className="text-sm font-bold text-[var(--text)]">New practice</h3>
          {practice.length === 0 ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-[var(--textSecondary)]">
              <Loader2 size={14} className="animate-spin" /> Loading topics
            </p>
          ) : (
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {practice.map((p) => (
                <TopicButton
                  key={p.key ?? 'ALL'}
                  topic={p}
                  disabled={busy}
                  loading={busy && chosen === (p.key ?? 'ALL')}
                  onClick={() => choose(p.key ?? 'ALL', () => onStart(p.key))}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}

function TopicButton({
  topic,
  disabled,
  loading,
  onClick,
}: Readonly<{ topic: CodingPracticeProgress; disabled: boolean; loading: boolean; onClick: () => void }>) {
  const { sets, completed, firstScore, bestScore, left } = topic;
  const done = sets > 0 && completed === sets;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-left transition enabled:hover:border-[var(--primary)] disabled:cursor-not-allowed ${
        topic.key === null ? 'sm:col-span-2' : ''
      }`}
    >
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
          {topic.title}
          {done && <CheckCircle2 size={15} className="shrink-0 text-[var(--success)]" aria-label="Completed" />}
        </span>
        <span className="block text-xs text-[var(--textSecondary)]">
          {sets > 0 ? `${completed} of ${sets} completed · ` : ''}
          {left > 0 ? `${left} new question${left === 1 ? '' : 's'}` : 'New questions are written when you start'}
        </span>
        {sets > 0 && (
          <span className="block text-xs font-semibold tabular-nums text-[var(--text)]">
            {(bestScore ?? 0) > (firstScore ?? 0)
              ? `Improved from ${firstScore}% to ${bestScore}%`
              : `Score ${bestScore}%`}
          </span>
        )}
      </span>
      {loading ? (
        <Loader2 size={16} className="shrink-0 animate-spin text-[var(--primary)]" />
      ) : (
        <ArrowRight size={16} className="shrink-0 text-[var(--primary)]" />
      )}
    </button>
  );
}
