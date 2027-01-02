import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Flame,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { learningService } from '@/services/learning.service';
import type { CommLevel } from '@/types/communication.types';
import {
  GRAMMAR_LEVELS,
  GRAMMAR_TOPICS,
  type GrammarQuestion,
  type GrammarTopic,
} from '@/components/communication/grammarData';

interface GrammarProgress {
  points: number;
  streak: number;
  readTopicIds: string[];
  masteredTopicIds: string[];
  bestScoreByTopic: Record<string, number>;
}

const STORAGE_KEY = 'rightpath:grammar-studio:v1';
const PASS_PERCENT = 80;

const EMPTY_PROGRESS: GrammarProgress = {
  points: 0,
  streak: 0,
  readTopicIds: [],
  masteredTopicIds: [],
  bestScoreByTopic: {},
};

function loadProgress(): GrammarProgress {
  if (typeof window === 'undefined') return EMPTY_PROGRESS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<GrammarProgress>;
    return {
      points: typeof parsed.points === 'number' ? parsed.points : 0,
      streak: typeof parsed.streak === 'number' ? parsed.streak : 0,
      readTopicIds: Array.isArray(parsed.readTopicIds) ? parsed.readTopicIds : [],
      masteredTopicIds: Array.isArray(parsed.masteredTopicIds) ? parsed.masteredTopicIds : [],
      bestScoreByTopic:
        parsed.bestScoreByTopic && typeof parsed.bestScoreByTopic === 'object' ? parsed.bestScoreByTopic : {},
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

function saveProgress(next: GrammarProgress) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

function hasAnyProgress(p: GrammarProgress): boolean {
  return (
    p.points > 0 ||
    p.streak > 0 ||
    p.readTopicIds.length > 0 ||
    p.masteredTopicIds.length > 0 ||
    Object.keys(p.bestScoreByTopic).length > 0
  );
}

function normalizeProgress(raw: Partial<GrammarProgress>): GrammarProgress {
  return {
    points: typeof raw.points === 'number' ? raw.points : 0,
    streak: typeof raw.streak === 'number' ? raw.streak : 0,
    readTopicIds: Array.isArray(raw.readTopicIds) ? raw.readTopicIds : [],
    masteredTopicIds: Array.isArray(raw.masteredTopicIds) ? raw.masteredTopicIds : [],
    bestScoreByTopic:
      raw.bestScoreByTopic && typeof raw.bestScoreByTopic === 'object' ? raw.bestScoreByTopic : {},
  };
}

function questionBadge(type: GrammarQuestion['type']) {
  if (type === 'SPOT_ERROR') return { label: 'Spot the Error', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300' };
  if (type === 'FILL_BLANK') return { label: 'Fill in the Blank', cls: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300' };
  return { label: 'MCQ', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' };
}

export function GrammarPanel() {
  const [level, setLevel] = useState<CommLevel>('BEGINNER');
  const [progress, setProgress] = useState<GrammarProgress>(loadProgress);
  const progressRef = useRef<GrammarProgress>(progress);
  progressRef.current = progress;

  // Hydrate persisted Grammar Studio progress from the database (migrating any legacy localStorage once).
  useEffect(() => {
    let cancelled = false;
    learningService
      .getGrammarProgress()
      .then((remote) => {
        if (cancelled) return;
        const dbProgress = normalizeProgress(remote);
        const localProgress = loadProgress();
        if (!hasAnyProgress(dbProgress) && hasAnyProgress(localProgress)) {
          void learningService.saveGrammarProgress(localProgress).catch(() => undefined);
          return;
        }
        progressRef.current = dbProgress;
        setProgress(dbProgress);
        saveProgress(dbProgress);
      })
      .catch(() => {
        // Keep local cache if server is temporarily unreachable
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);
  const [view, setView] = useState<'learn' | 'test'>('learn');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [justEarnedPoint, setJustEarnedPoint] = useState(false);

  const levelTopics = useMemo(() => GRAMMAR_TOPICS.filter((t) => t.level === level), [level]);
  const activeTopic: GrammarTopic | null = useMemo(
    () => (activeTopicId ? GRAMMAR_TOPICS.find((t) => t.id === activeTopicId) ?? null : null),
    [activeTopicId],
  );

  const levelMastered = useMemo(
    () => levelTopics.filter((t) => progress.masteredTopicIds.includes(t.id)).length,
    [levelTopics, progress.masteredTopicIds],
  );
  const totalMastered = progress.masteredTopicIds.length;
  const levelPct = levelTopics.length ? Math.round((levelMastered / levelTopics.length) * 100) : 0;

  const updateProgress = (updater: (prev: GrammarProgress) => GrammarProgress) => {
    const next = updater(progressRef.current);
    progressRef.current = next;
    setProgress(next);
    saveProgress(next);
    void learningService.saveGrammarProgress(next).catch(() => undefined);
  };

  const openTopic = (topic: GrammarTopic, mode: 'learn' | 'test' = 'learn') => {
    setActiveTopicId(topic.id);
    setView(mode);
    setAnswers({});
    setSubmitted(false);
    setJustEarnedPoint(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeTopic = () => {
    setActiveTopicId(null);
    setAnswers({});
    setSubmitted(false);
    setJustEarnedPoint(false);
  };

  const handleCompleteLessonAndStartTest = () => {
    if (!activeTopic) return;
    updateProgress((prev) => ({
      ...prev,
      readTopicIds: prev.readTopicIds.includes(activeTopic.id)
        ? prev.readTopicIds
        : [...prev.readTopicIds, activeTopic.id],
    }));
    setAnswers({});
    setSubmitted(false);
    setJustEarnedPoint(false);
    setView('test');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const allAnswered = activeTopic ? activeTopic.questions.every((q) => answers[q.id] !== undefined) : false;

  const handleSubmitTest = () => {
    if (!activeTopic || !allAnswered) return;
    const correctCount = activeTopic.questions.filter((q) => answers[q.id] === q.correctIndex).length;
    const score = Math.round((correctCount / activeTopic.questions.length) * 100);
    const passed = score >= PASS_PERCENT;
    setSubmitted(true);

    updateProgress((prev) => {
      const alreadyMastered = prev.masteredTopicIds.includes(activeTopic.id);
      const earnedNew = passed && !alreadyMastered;
      setJustEarnedPoint(earnedNew);
      return {
        points: earnedNew ? prev.points + 1 : prev.points,
        streak: passed ? prev.streak + 1 : 0,
        readTopicIds: prev.readTopicIds.includes(activeTopic.id)
          ? prev.readTopicIds
          : [...prev.readTopicIds, activeTopic.id],
        masteredTopicIds: earnedNew ? [...prev.masteredTopicIds, activeTopic.id] : prev.masteredTopicIds,
        bestScoreByTopic: {
          ...prev.bestScoreByTopic,
          [activeTopic.id]: Math.max(prev.bestScoreByTopic[activeTopic.id] ?? 0, score),
        },
      };
    });
  };

  const handleRetake = () => {
    setAnswers({});
    setSubmitted(false);
    setJustEarnedPoint(false);
  };

  const handleNextTopic = () => {
    if (!activeTopic) return;
    const idx = GRAMMAR_TOPICS.findIndex((t) => t.id === activeTopic.id);
    const next = GRAMMAR_TOPICS[idx + 1];
    if (next) {
      setLevel(next.level);
      openTopic(next, 'learn');
    } else {
      closeTopic();
    }
  };

  const testScore = useMemo(() => {
    if (!activeTopic || !submitted) return { correct: 0, total: 0, pct: 0, passed: false };
    const total = activeTopic.questions.length;
    const correct = activeTopic.questions.filter((q) => answers[q.id] === q.correctIndex).length;
    const pct = total ? Math.round((correct / total) * 100) : 0;
    return { correct, total, pct, passed: pct >= PASS_PERCENT };
  }, [activeTopic, answers, submitted]);

  // ── Topic Detail: Learn → Test ─────────────────────────────────────────
  if (activeTopic) {
    const mastered = progress.masteredTopicIds.includes(activeTopic.id);
    const readDone = progress.readTopicIds.includes(activeTopic.id);

    return (
      <div className="mx-auto w-full max-w-[1360px] space-y-4 pb-24">
        {/* Top breadcrumb & step switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" size="sm" leftIcon={<ArrowLeft size={15} />} onClick={closeTopic}>
            All Grammar Topics
          </Button>
          <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setView('learn')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                view === 'learn'
                  ? 'bg-[var(--primary)] text-white shadow-sm'
                  : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
              }`}
            >
              <BookOpen size={13} /> 1. Learn Topic
            </button>
            <button
              type="button"
              onClick={() => setView('test')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                view === 'test'
                  ? 'bg-[var(--primary)] text-white shadow-sm'
                  : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
              }`}
            >
              <ClipboardCheck size={13} /> 2. Take Test ({activeTopic.questions.length})
            </button>
          </div>
        </div>

        {/* Topic Title Banner */}
        <section className="rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50 via-[var(--surface)] to-[var(--surface)] p-5 shadow-sm dark:border-[var(--border)] dark:from-emerald-950/30 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--primary)]/10 px-2.5 py-0.5 text-xs font-bold text-[var(--primary)]">
                  {GRAMMAR_LEVELS.find((l) => l.key === activeTopic.level)?.label}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-[var(--textTertiary)]">
                  <Clock size={12} /> {activeTopic.readTime}
                </span>
                {mastered && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 size={12} /> Mastered
                  </span>
                )}
              </div>
              <h2 className="text-2xl font-bold text-[var(--text)]">{activeTopic.title}</h2>
              <p className="max-w-3xl text-sm leading-relaxed text-[var(--textSecondary)]">{activeTopic.summary}</p>
            </div>
            {readDone && !mastered && (
              <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                Ready for test
              </span>
            )}
          </div>
        </section>

        {view === 'learn' ? (
          <div className="space-y-5">
            {/* Rules & Formulas */}
            <section className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                Key Rules &amp; Examples
              </h3>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {activeTopic.rules.map((rule) => (
                  <article
                    key={rule.title}
                    className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm"
                  >
                    <h4 className="font-bold text-[var(--text)]">{rule.title}</h4>
                    {rule.formula && (
                      <p className="mt-2 rounded-lg bg-[var(--primary)]/10 px-2.5 py-1.5 font-mono text-xs font-semibold text-[var(--primary)]">
                        {rule.formula}
                      </p>
                    )}
                    <p className="mt-2.5 flex-1 text-sm leading-relaxed text-[var(--textSecondary)]">
                      {rule.explanation}
                    </p>
                    <ul className="mt-3 space-y-1.5 border-t border-[var(--border)] pt-3 text-xs text-[var(--text)]">
                      {rule.examples.map((ex) => (
                        <li key={ex} className="flex items-start gap-1.5">
                          <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-600" />
                          <span>{ex}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </section>

            {/* Common Mistakes */}
            <section className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                Common Mistakes to Avoid
              </h3>
              <div className="grid gap-4 md:grid-cols-2">
                {activeTopic.mistakes.map((m, idx) => (
                  <div
                    key={idx}
                    className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"
                  >
                    <p className="flex items-start gap-2 text-sm text-rose-700 dark:text-rose-300">
                      <XCircle size={16} className="mt-0.5 shrink-0" />
                      <span className="line-through">{m.wrong}</span>
                    </p>
                    <p className="flex items-start gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                      <span>{m.right}</span>
                    </p>
                    <p className="pl-6 text-xs text-[var(--textSecondary)]">{m.why}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Pro Tip */}
            <div className="rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/10 p-4">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--warning)]">
                <Lightbulb size={14} /> Quick Interview Tip
              </p>
              <p className="mt-1 text-sm text-[var(--text)]">{activeTopic.tip}</p>
            </div>

            {/* CTA to take the topic test */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200/70 bg-emerald-50/70 p-5 dark:border-[var(--border)] dark:bg-emerald-950/20">
              <div>
                <p className="font-bold text-[var(--text)]">Finished reading {activeTopic.title}?</p>
                <p className="text-sm text-[var(--textSecondary)]">
                  Take the {activeTopic.questions.length}-question test (score {PASS_PERCENT}%+ to earn{' '}
                  <b className="text-[var(--primary)]">+1 pt</b> and master this topic).
                </p>
              </div>
              <Button size="md" rightIcon={<ArrowRight size={16} />} onClick={handleCompleteLessonAndStartTest}>
                Mark Complete &amp; Take Test
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {submitted && (
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
                  testScore.passed
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-200'
                    : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {testScore.passed ? (
                    <Sparkles size={18} className="mt-0.5 shrink-0" />
                  ) : (
                    <BookOpen size={18} className="mt-0.5 shrink-0" />
                  )}
                  <div>
                    <p className="text-sm font-bold">
                      {justEarnedPoint
                        ? `Topic Mastered! +1 point earned (${testScore.correct}/${testScore.total} correct)`
                        : testScore.passed
                          ? `Passed! ${testScore.correct}/${testScore.total} correct (already mastered)`
                          : `${testScore.correct}/${testScore.total} correct — score ${PASS_PERCENT}%+ to master this topic`}
                    </p>
                    <p className="mt-0.5 text-xs opacity-85">
                      Review each explanation below to lock in the rule.
                    </p>
                  </div>
                </div>
                <span className="text-2xl font-black">{testScore.pct}%</span>
              </div>
            )}

            <div className="space-y-4">
              {activeTopic.questions.map((q, idx) => {
                const badge = questionBadge(q.type);
                const picked = answers[q.id];
                return (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5"
                  >
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <p className="text-sm font-semibold text-[var(--text)]">
                        {idx + 1}. {q.prompt}
                      </p>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      {q.options.map((opt, oIdx) => {
                        const isPicked = picked === oIdx;
                        const isCorrect = oIdx === q.correctIndex;
                        let style =
                          'border-[var(--border)] bg-[var(--background)] text-[var(--text)] hover:border-[var(--primary)]/60';
                        if (submitted) {
                          if (isCorrect) {
                            style =
                              'border-emerald-500 bg-emerald-50 font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200';
                          } else if (isPicked) {
                            style = 'border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200';
                          }
                        } else if (isPicked) {
                          style = 'border-[var(--primary)] bg-[var(--primary)]/10 font-semibold text-[var(--primary)]';
                        }
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            disabled={submitted}
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: oIdx }))}
                            className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-sm transition ${style}`}
                          >
                            <span>
                              <strong className="mr-2">{String.fromCharCode(65 + oIdx)}.</strong>
                              {opt}
                            </span>
                            {submitted && isCorrect && <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />}
                            {submitted && isPicked && !isCorrect && (
                              <XCircle size={15} className="shrink-0 text-rose-600" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {submitted && (
                      <p className="mt-3 text-xs leading-relaxed text-[var(--textSecondary)]">
                        <strong className="text-[var(--text)]">Explanation:</strong> {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {!submitted ? (
                <>
                  <Button size="md" disabled={!allAnswered} onClick={handleSubmitTest}>
                    Submit Test (+1 pt)
                  </Button>
                  <Button variant="outline" size="md" onClick={() => setView('learn')}>
                    Review Lesson
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="outline" size="md" leftIcon={<BookOpen size={15} />} onClick={() => setView('learn')}>
                    Review Lesson
                  </Button>
                  <Button variant="outline" size="md" leftIcon={<RotateCcw size={15} />} onClick={handleRetake}>
                    Retake Test
                  </Button>
                  <Button size="md" rightIcon={<ArrowRight size={15} />} onClick={handleNextTopic}>
                    Next Topic
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Topic Catalog Home ─────────────────────────────────────────────────
  return (
    <div className="mx-auto w-full max-w-[1360px] space-y-4 pb-24">
      {/* Studio Header */}
      <section className="rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50 via-[var(--surface)] to-[var(--surface)] p-4 shadow-sm dark:border-[var(--border)] dark:from-emerald-950/30 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)]">
              <BookOpen size={22} />
            </span>
            <div>
              <h2 className="text-xl font-bold text-[var(--text)]">Grammar Studio</h2>
              <p className="text-sm text-[var(--textSecondary)]">
                Learn each grammar rule with clear examples and mistakes to avoid, then take a topic test — earn{' '}
                <b className="text-[var(--primary)]">+1 pt</b> per mastered topic.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 shadow-sm">
              <CheckCircle2 size={16} className="text-emerald-500" />
              <span className="text-xs font-medium text-[var(--textSecondary)]">Mastered</span>
              <span className="text-base font-black text-[var(--text)]">
                {totalMastered}/{GRAMMAR_TOPICS.length}
              </span>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 shadow-sm">
              <Trophy size={16} className="text-amber-500" />
              <span className="text-xs font-medium text-[var(--textSecondary)]">Points</span>
              <span className="text-base font-black text-[var(--text)]">{progress.points}</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 shadow-sm">
              <Flame size={16} className="text-orange-500" />
              <span className="text-xs font-medium text-[var(--textSecondary)]">Streak</span>
              <span className="text-base font-black text-[var(--text)]">{progress.streak}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Level Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">Level</span>
          <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--background)] p-1">
            {GRAMMAR_LEVELS.map((l) => (
              <button
                key={l.key}
                type="button"
                onClick={() => setLevel(l.key)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  l.key === level
                    ? 'bg-[var(--primary)] text-white shadow-sm'
                    : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
          <span className="hidden text-xs text-[var(--textTertiary)] sm:inline">
            {GRAMMAR_LEVELS.find((l) => l.key === level)?.hint}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-[var(--textSecondary)]">
            {levelMastered} / {levelTopics.length} mastered
          </span>
          <div className="h-2 w-24 overflow-hidden rounded-full bg-[var(--border)]">
            <div className="h-full rounded-full bg-[var(--primary)] transition-all" style={{ width: `${levelPct}%` }} />
          </div>
        </div>
      </div>

      {/* Topic Grid */}
      <section className="grid gap-4 sm:grid-cols-2">
        {levelTopics.map((topic) => {
          const mastered = progress.masteredTopicIds.includes(topic.id);
          const readDone = progress.readTopicIds.includes(topic.id);
          const best = progress.bestScoreByTopic[topic.id];
          return (
            <article
              key={topic.id}
              className={`flex flex-col rounded-2xl border bg-[var(--surface)] p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
                mastered ? 'border-emerald-300/80 dark:border-emerald-500/40' : 'border-[var(--border)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--textTertiary)]">
                  <Clock size={12} /> {topic.readTime} · {topic.rules.length} rules
                </span>
                {mastered ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 size={12} /> Mastered
                  </span>
                ) : readDone ? (
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    Lesson read
                  </span>
                ) : (
                  <span className="rounded-full bg-[var(--background)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--textSecondary)]">
                    {topic.questions.length}-Q test
                  </span>
                )}
              </div>

              <h3 className="mt-2.5 text-lg font-bold text-[var(--text)]">{topic.title}</h3>
              <p className="mt-1 flex-1 text-sm leading-relaxed text-[var(--textSecondary)]">{topic.shortDesc}</p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                <span
                  className={`text-xs font-semibold ${
                    mastered
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : best != null
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'font-medium text-[var(--textTertiary)]'
                  }`}
                >
                  {mastered
                    ? `Best: ${best ?? PASS_PERCENT}% · Passed`
                    : best != null
                      ? `Best: ${best}% · ${PASS_PERCENT}% to pass`
                      : `Pass mark: ${PASS_PERCENT}%`}
                </span>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => openTopic(topic, 'test')}>
                    Take Test
                  </Button>
                  <Button size="sm" rightIcon={<ArrowRight size={14} />} onClick={() => openTopic(topic, 'learn')}>
                    Learn
                  </Button>
                </div>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
