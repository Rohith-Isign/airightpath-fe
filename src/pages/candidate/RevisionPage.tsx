import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Loader2, RotateCcw, Sparkles, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { BackBar } from '@/components/learning/BackBar';
import { LockedModule } from '@/components/learning/LockedModule';
import { RichText } from '@/components/learning/RichText';
import { ROUTES } from '@/config/routes';
import { useCachedLoad } from '@/hooks/useCachedLoad';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { MistakeItem, PracticeItemView } from '@/types/practice.types';

/**
 * Learn → Revise my mistakes: every practice MCQ answered wrong, grouped by
 * subject and chapter, and a revision round that asks them again.
 *
 * The first answer on a practice question is final, so a revision answer is
 * checked here against the known right answer and is not saved: it is for
 * learning, not marks. "Got it" questions are counted for this round only.
 */
export function RevisionPage() {
  const navigate = useNavigate();
  const { data, error, reload } = useCachedLoad<MistakeItem[]>('practice:mistakes', learningService.practice.mistakes);
  const [round, setRound] = useState<MistakeItem[] | null>(null);
  const [filter, setFilter] = useState<string>('all');

  const groups = useMemo(() => {
    const out = new Map<string, { title: string; chapters: Map<string, { title: string; items: MistakeItem[] }> }>();
    for (const m of data ?? []) {
      if (filter !== 'all' && m.subjectKey !== filter) continue;
      const g = out.get(m.subjectKey) ?? { title: m.subjectTitle, chapters: new Map() };
      const c = g.chapters.get(m.topicKey) ?? { title: m.topicTitle, items: [] };
      c.items.push(m);
      g.chapters.set(m.topicKey, c);
      out.set(m.subjectKey, g);
    }
    return out;
  }, [data, filter]);
  const subjects = useMemo(() => {
    const seen = new Map<string, string>();
    (data ?? []).forEach((m) => seen.set(m.subjectKey, m.subjectTitle));
    return [...seen.entries()];
  }, [data]);
  const shown = [...groups.values()].flatMap((g) => [...g.chapters.values()].flatMap((c) => c.items));

  if (error instanceof LearningServiceError && error.isLocked) return <LockedModule requiredTier="LEARN" />;

  const back = (
    <BackBar
      label="Back to Learn"
      onBack={() => navigate(ROUTES.CANDIDATE.LEARN)}
      trail={[{ label: 'Learn', onClick: () => navigate(ROUTES.CANDIDATE.LEARN) }, { label: 'Revise my mistakes' }]}
    />
  );

  if (round) {
    return (
      <div className="space-y-5">
        {back}
        <RevisionRound
          items={round}
          onExit={() => {
            setRound(null);
            void reload();
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {back}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[var(--text)] sm:text-3xl">Revise my mistakes</h1>
          <p className="mt-1 text-sm text-[var(--textSecondary)]">
            Every practice question you answered wrong, in one place. Try them again until they stick.
          </p>
        </div>
        {shown.length > 0 && (
          <Button leftIcon={<RotateCcw size={16} />} onClick={() => setRound(shown.slice(0, 20))}>
            Start revision ({Math.min(shown.length, 20)})
          </Button>
        )}
      </div>

      {!data ? (
        error ? (
          <div className="rounded-lg border border-[var(--error)] p-3 text-sm text-[var(--error)]" role="alert">
            Could not load your mistakes.{' '}
            <button type="button" className="underline" onClick={() => void reload()}>
              Retry
            </button>
          </div>
        ) : (
          <div className="flex justify-center py-16" role="status" aria-label="Loading mistakes">
            <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
          </div>
        )
      ) : data.length === 0 ? (
        <EmptyState
          icon={<Sparkles size={48} />}
          title="No mistakes to revise"
          description="Questions you answer wrong in practice show up here, so you can try them again."
          action={{ label: 'Practise Job-ready skills', onClick: () => navigate(ROUTES.CANDIDATE.learnSkills()) }}
        />
      ) : (
        <>
          {subjects.length > 1 && (
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter by subject">
              {[['all', `All (${data.length})`] as const, ...subjects].map(([key, title]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  onClick={() => setFilter(key)}
                  className={`rounded-full border px-3 py-1 text-sm transition ${
                    filter === key
                      ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                      : 'border-[var(--border)] text-[var(--text)] hover:border-[var(--primary)]'
                  }`}
                >
                  {key === 'all' ? title : `${title} (${data.filter((m) => m.subjectKey === key).length})`}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-4">
            {[...groups.entries()].map(([key, g]) => (
              <section key={key} className="rounded-2xl border border-[var(--border)] p-4">
                <h2 className="text-lg font-bold text-[var(--text)]">{g.title}</h2>
                <div className="mt-3 space-y-3">
                  {[...g.chapters.entries()].map(([tk, c]) => (
                    <div key={tk}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-[var(--text)]">
                          {c.title} <span className="text-xs text-[var(--error)]">· {c.items.length} wrong</span>
                        </p>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" onClick={() => setRound(c.items)}>
                            Revise these
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => navigate(ROUTES.CANDIDATE.learnSkills(key, tk))}
                          >
                            Re-read chapter
                          </Button>
                        </div>
                      </div>
                      <ul className="mt-1 space-y-0.5">
                        {c.items.map((m) => (
                          <li key={m.itemId}>
                            <button
                              type="button"
                              onClick={() => navigate(ROUTES.CANDIDATE.practiceItem(m.itemId))}
                              className="inline-flex items-center gap-1.5 text-left text-sm text-[var(--textSecondary)] hover:text-[var(--primary)]"
                            >
                              <XCircle size={13} className="shrink-0 text-[var(--error)]" /> {m.title}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Asks each question again, one at a time, and checks it against the known right answer. */
function RevisionRound({ items, onExit }: { items: MistakeItem[]; onExit: () => void }) {
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [gotIt, setGotIt] = useState(0);
  const current = items[index];
  const { data: view, error } = useCachedLoad<PracticeItemView>(
    current ? `practice:item:${current.itemId}` : null,
    () => learningService.practice.getItem(current.itemId),
  );
  const mcq = view?.mcq;
  const finished = index >= items.length;

  if (finished) {
    const pct = Math.round((gotIt / items.length) * 100);
    return (
      <section className="max-w-3xl space-y-4 rounded-2xl border-2 border-[var(--primary)] p-6 text-center">
        <p className="text-4xl font-extrabold text-[var(--primary)]">{pct}%</p>
        <p className="text-lg font-bold text-[var(--text)]">
          You got {gotIt} of {items.length} right this time
        </p>
        <p className="text-sm text-[var(--textSecondary)]">
          {pct >= 70 ? 'Great progress. These ideas are sticking.' : 'Re-read those chapters, then revise again.'}
        </p>
        <Button onClick={onExit}>Back to my mistakes</Button>
      </section>
    );
  }

  const next = () => {
    if (choice === mcq?.correctIndex) setGotIt((n) => n + 1);
    setIndex((i) => i + 1);
    setChoice(null);
    setChecked(false);
  };

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="font-semibold text-[var(--text)]">
          Revision {index + 1} of {items.length}
        </span>
        <span className="text-xs text-[var(--textSecondary)]">
          {current.subjectTitle} · {current.topicTitle}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
        <div
          className="h-full rounded-full bg-[var(--primary)] transition-all"
          style={{ width: `${(index / items.length) * 100}%` }}
        />
      </div>

      {!mcq ? (
        error ? (
          <p className="text-sm text-[var(--error)]">Could not load this question.</p>
        ) : (
          <div className="flex justify-center py-12" role="status" aria-label="Loading question">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
          </div>
        )
      ) : (
        <>
          <div className="rounded-2xl border border-[var(--border)] p-5">
            <RichText text={mcq.prompt} />
          </div>
          <div className="space-y-2" role="radiogroup" aria-label="Options">
            {mcq.options.map((opt, o) => {
              const selected = choice === o;
              const right = checked && o === mcq.correctIndex;
              const wrong = checked && selected && o !== mcq.correctIndex;
              return (
                <button
                  key={o}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={checked}
                  onClick={() => setChoice((c) => (c === o ? null : o))}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left text-sm transition ${
                    right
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
                      selected && !checked
                        ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                        : 'border-[var(--border)] text-[var(--textSecondary)]'
                    }`}
                  >
                    {String.fromCharCode(65 + o)}
                  </span>
                  <span className="flex-1 whitespace-pre-wrap text-[var(--text)]">{opt}</span>
                  {right && <CheckCircle2 size={18} className="text-[var(--success)]" />}
                  {wrong && <XCircle size={18} className="text-[var(--error)]" />}
                </button>
              );
            })}
          </div>
          {checked && (
            <div
              className={`rounded-xl border-l-4 p-4 text-sm ${
                choice === mcq.correctIndex
                  ? 'border-[var(--success)] bg-[var(--success)]/10'
                  : 'border-[var(--warning)] bg-[var(--warning)]/10'
              }`}
            >
              <p className="font-semibold text-[var(--text)]">
                {choice === mcq.correctIndex ? 'Got it this time!' : 'Not yet — read the explanation.'}
              </p>
              {mcq.explanation && <RichText text={mcq.explanation} className="mt-1" />}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {!checked ? (
              <Button disabled={choice == null} onClick={() => setChecked(true)}>
                Check
              </Button>
            ) : (
              <Button onClick={next}>{index + 1 === items.length ? 'See result' : 'Next question'}</Button>
            )}
            <Button variant="ghost" onClick={onExit}>
              Stop revision
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
