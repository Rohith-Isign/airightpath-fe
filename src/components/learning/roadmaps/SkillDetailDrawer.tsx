import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  ClipboardCheck,
  Code2,
  Copy,
  ExternalLink,
  HelpCircle,
  Lock,
  Map as MapIcon,
  SkipForward,
  X,
} from 'lucide-react';
import { useMemo } from 'react';
import type { NodeProgressStatus, SkillDetailContent, TopicQuizResult } from './roadmap.types';
import { QUIZ_PASS_PERCENT } from './roadmapStorage';
import { getTopicMcqs } from './topicMcqs';
import { TopicMcqQuiz } from './TopicMcqQuiz';

interface SkillDetailDrawerProps {
  detail: SkillDetailContent | null;
  roadmapTitle: string;
  sectionTitle: string;
  status: NodeProgressStatus;
  quizResult?: TopicQuizResult | null;
  initialMode?: 'guide' | 'quiz';
  onStatusChange: (status: NodeProgressStatus) => void;
  onQuizSubmit: (result: TopicQuizResult) => void;
  onClose: () => void;
  onOpenTutorial?: (subjectKey: string, topicKey?: string) => void;
  onOpenRoadmap?: (roadmapId: string) => void;
  onAskTutor?: (topicTitle: string) => void;
  onPrev?: () => void;
  onNext?: () => void;
  prevTitle?: string;
  nextTitle?: string;
}

const STATUS_OPTIONS: {
  value: NodeProgressStatus;
  label: string;
  activeClass: string;
  icon: React.ReactNode;
}[] = [
  {
    value: 'pending',
    label: 'Pending',
    activeClass: 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200 dark:bg-slate-700 dark:text-white dark:ring-slate-600',
    icon: <Circle size={12} />,
  },
  {
    value: 'learning',
    label: 'Learning',
    activeClass: 'bg-amber-500 text-white shadow-sm',
    icon: <BookOpen size={12} />,
  },
  {
    value: 'done',
    label: 'Done',
    activeClass: 'bg-emerald-600 text-white shadow-sm',
    icon: <CheckCircle2 size={12} />,
  },
  {
    value: 'skip',
    label: 'Skip',
    activeClass: 'bg-slate-600 text-white shadow-sm',
    icon: <SkipForward size={12} />,
  },
];

export function SkillDetailDrawer({
  detail,
  roadmapTitle,
  sectionTitle,
  status,
  quizResult = null,
  initialMode = 'guide',
  onStatusChange,
  onQuizSubmit,
  onClose,
  onOpenTutorial,
  onOpenRoadmap,
  onAskTutor: _onAskTutor,
  onPrev,
  onNext,
  prevTitle,
  nextTitle,
}: SkillDetailDrawerProps) {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [mode, setMode] = useState<'guide' | 'quiz'>(initialMode);
  const [quizNotice, setQuizNotice] = useState<string | null>(null);

  const mcqQuestions = useMemo(() => (detail ? getTopicMcqs(detail) : []), [detail]);
  const quizPassed = Boolean(quizResult?.passed);

  useEffect(() => {
    setMode(initialMode);
    setQuizNotice(
      initialMode === 'quiz' && !quizResult?.passed
        ? `Pass the MCQ test (${QUIZ_PASS_PERCENT}%+) to mark this topic as completed.`
        : null,
    );
    // Only reset mode when opening a different topic or explicitly requested to open in quiz mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.key, initialMode]);

  useEffect(() => {
    if (!detail) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [detail, onClose]);

  useEffect(() => {
    setCopiedIdx(null);
  }, [detail?.key]);

  if (!detail) return null;

  const copyCode = async (code: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx((cur) => (cur === idx ? null : cur)), 1800);
    } catch {
      // Ignore clipboard failures gracefully.
    }
  };

  const hasActions =
    (detail.subjectKey && onOpenTutorial) ||
    (detail.linkedRoadmapId && onOpenRoadmap);

  // Portal to document.body so the drawer always sits ABOVE the fixed Navbar and Sidebar.
  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={detail.title}
    >
      {/* Full-viewport backdrop */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close topic details"
        className="absolute inset-0 bg-slate-950/50 backdrop-blur-[3px] transition-opacity animate-fade-in"
      />

      {/* Slide-over drawer panel */}
      <aside className="relative z-10 flex h-full w-full max-w-[660px] flex-col border-l border-[var(--border)] bg-[var(--surface)] shadow-[-16px_0_48px_rgba(15,23,42,0.18)] animate-slide-in-right dark:shadow-[-16px_0_48px_rgba(0,0,0,0.5)]">
        {/* Elevated Header */}
        <div className="shrink-0 border-b border-[var(--border)] bg-gradient-to-b from-[var(--surface)] to-[var(--background)]/60 px-6 pb-5 pt-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <span className="truncate">{roadmapTitle}</span>
                <span className="opacity-50">›</span>
                <span className="truncate text-emerald-700 dark:text-emerald-400">{sectionTitle}</span>
              </div>
              <h2 className="mt-2.5 text-[28px] font-extrabold leading-tight tracking-tight text-[var(--text)]">
                {detail.title}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--textSecondary)]">
                {detail.tagline}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--textSecondary)] shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-[var(--text)] dark:hover:bg-slate-800"
            >
              <X size={18} />
            </button>
          </div>

          {/* Segmented status control */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div
              className="inline-flex items-center gap-0.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/90"
              role="group"
              aria-label="Topic progress status"
            >
              {STATUS_OPTIONS.map((opt) => {
                const active = status === opt.value;
                const lockedDone = opt.value === 'done' && !quizPassed;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    title={lockedDone ? `Pass the MCQ test (${QUIZ_PASS_PERCENT}%+) to complete` : undefined}
                    onClick={() => {
                      if (lockedDone) {
                        setMode('quiz');
                        setQuizNotice(`Pass the MCQ exam (${QUIZ_PASS_PERCENT}%+) to mark ${detail.title} as completed.`);
                        return;
                      }
                      onStatusChange(opt.value);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? opt.activeClass
                        : lockedDone
                          ? 'text-slate-400 hover:bg-white/60 hover:text-emerald-700 dark:text-slate-500 dark:hover:bg-slate-700/60'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {lockedDone ? <Lock size={11} /> : opt.icon}
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {quizResult ? (
              <button
                type="button"
                onClick={() => setMode('quiz')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tabular-nums transition ${
                  quizResult.passed
                    ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                <Award size={13} />
                {quizResult.passed ? 'Passed' : 'Last score'}: {quizResult.score}/{quizResult.total} ({quizResult.percent}%)
              </button>
            ) : (
              <span className="text-[11px] font-medium text-[var(--textSecondary)]">
                Press <kbd className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px]">Esc</kbd> to close
              </span>
            )}
          </div>

          {/* Guide vs MCQ Exam tabs */}
          <div className="mt-4 -mb-5 flex items-center gap-5">
            <button
              type="button"
              onClick={() => {
                setMode('guide');
                setQuizNotice(null);
              }}
              className={`inline-flex items-center gap-1.5 border-b-[2.5px] pb-3 text-xs font-bold uppercase tracking-wider transition ${
                mode === 'guide'
                  ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                  : 'border-transparent text-[var(--textSecondary)] hover:text-[var(--text)]'
              }`}
            >
              <BookOpen size={14} /> Study Guide
            </button>
            <button
              type="button"
              onClick={() => setMode('quiz')}
              className={`inline-flex items-center gap-1.5 border-b-[2.5px] pb-3 text-xs font-bold uppercase tracking-wider transition ${
                mode === 'quiz'
                  ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                  : 'border-transparent text-[var(--textSecondary)] hover:text-[var(--text)]'
              }`}
            >
              <ClipboardCheck size={14} /> MCQ Test
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                  quizPassed
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {quizPassed ? `${quizResult!.percent}%` : `${mcqQuestions.length} Qs`}
              </span>
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="scrollbar-thin flex-1 overflow-y-auto px-6 py-6 space-y-7 bg-[var(--background)]">
          {mode === 'quiz' ? (
            <div className="space-y-4">
              {quizNotice && !quizPassed && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  <Lock size={14} className="mt-0.5 shrink-0" />
                  <span>{quizNotice}</span>
                </div>
              )}
              <TopicMcqQuiz
                topicTitle={detail.title}
                questions={mcqQuestions}
                previousResult={quizResult}
                onSubmitResult={(res) => {
                  setQuizNotice(null);
                  onQuizSubmit(res);
                }}
                onBackToGuide={() => setMode('guide')}
                onNextTopic={onNext}
                nextTopicTitle={nextTitle}
              />
            </div>
          ) : (
            <>
          {/* Balanced single-row quick actions */}
          {hasActions && (
            <div className="flex flex-wrap items-center gap-2.5">
              {detail.subjectKey && onOpenTutorial && (
                <button
                  type="button"
                  onClick={() => onOpenTutorial(detail.subjectKey!, detail.topicKey)}
                  className="inline-flex flex-1 min-w-[155px] items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 py-2.5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#047857] hover:shadow"
                >
                  <BookOpen size={15} />
                  <span>Full Tutorial</span>
                </button>
              )}
              {detail.linkedRoadmapId && onOpenRoadmap && (
                <button
                  type="button"
                  onClick={() => onOpenRoadmap(detail.linkedRoadmapId!)}
                  className="inline-flex flex-1 min-w-[140px] items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-[13px] font-semibold text-indigo-700 transition hover:border-indigo-300 hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-300"
                >
                  <MapIcon size={15} />
                  <span>Open Roadmap</span>
                </button>
              )}
            </div>
          )}

          {/* Overview */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-subtle">
            <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-400">
              Overview
            </h3>
            <div className="mt-2.5 space-y-2.5">
              {detail.overview.map((p, i) => (
                <p key={i} className="text-[14.5px] leading-[1.7] text-[var(--text)]">
                  {p}
                </p>
              ))}
            </div>
          </section>

          {/* Core concepts — balanced grid with no orphan hole */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--textSecondary)]">
                Core Concepts
              </h3>
              <span className="text-xs font-medium text-[var(--textSecondary)]">
                {detail.coreConcepts.length} key ideas
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {detail.coreConcepts.map((concept, idx) => {
                const isOrphanLast =
                  detail.coreConcepts.length % 2 === 1 && idx === detail.coreConcepts.length - 1;
                return (
                  <div
                    key={concept.title}
                    className={`rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-subtle transition hover:border-emerald-300 dark:hover:border-emerald-700 ${
                      isOrphanLast ? 'sm:col-span-2' : ''
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--text)]">{concept.title}</p>
                        <p className="mt-1 text-[13px] leading-relaxed text-[var(--textSecondary)]">
                          {concept.description}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Code / CLI examples */}
          {detail.examples && detail.examples.length > 0 && (
            <section className="space-y-3">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[var(--textSecondary)]">
                <Code2 size={14} className="text-emerald-600" /> Essential Commands & Examples
              </h3>
              <div className="space-y-3.5">
                {detail.examples.map((ex, idx) => (
                  <div
                    key={ex.title}
                    className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0b1120] shadow-md"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-4 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="hidden sm:flex items-center gap-1" aria-hidden>
                          <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
                          <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
                          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" />
                        </span>
                        <span className="truncate text-xs font-semibold text-slate-200">{ex.title}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-slate-400">
                          {ex.language}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyCode(ex.code, idx)}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-slate-700"
                        >
                          {copiedIdx === idx ? (
                            <Check size={12} className="text-emerald-400" />
                          ) : (
                            <Copy size={12} />
                          )}
                          {copiedIdx === idx ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                    <pre className="scrollbar-thin overflow-x-auto p-4 font-mono text-[12.5px] leading-6 text-slate-100">
                      <code>{ex.code}</code>
                    </pre>
                    {ex.explanation && (
                      <p className="border-t border-slate-800/80 bg-slate-900/60 px-4 py-2.5 text-xs leading-relaxed text-slate-300">
                        {ex.explanation}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Step-by-step workflow */}
          {detail.workflow && detail.workflow.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--textSecondary)]">
                Recommended Workflow
              </h3>
              <ol className="relative space-y-2.5 border-l-2 border-emerald-200 pl-5 dark:border-emerald-900">
                {detail.workflow.map((w) => (
                  <li
                    key={w.step}
                    className="relative rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-subtle"
                  >
                    <span
                      aria-hidden
                      className="absolute -left-[27px] top-4 h-3 w-3 rounded-full border-2 border-emerald-600 bg-[var(--surface)]"
                    />
                    <p className="text-sm font-bold text-[var(--text)]">{w.step}</p>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--textSecondary)]">{w.detail}</p>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Best practices & Common mistakes */}
          <div className={`grid gap-3.5 ${detail.commonMistakes?.length ? 'sm:grid-cols-2' : ''}`}>
            <section className="space-y-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/25">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 size={14} /> Best Practices
              </h3>
              <ul className="space-y-2 text-[13px] leading-relaxed text-[var(--text)]">
                {detail.bestPractices.map((bp, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                    <span>{bp}</span>
                  </li>
                ))}
              </ul>
            </section>

            {detail.commonMistakes && detail.commonMistakes.length > 0 && (
              <section className="space-y-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/60 p-4 dark:border-amber-900/60 dark:bg-amber-950/25">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  <AlertTriangle size={14} /> Common Mistakes
                </h3>
                <ul className="space-y-2 text-[13px] leading-relaxed text-[var(--text)]">
                  {detail.commonMistakes.map((m, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600" />
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {/* Interview questions */}
          {detail.interviewQuestions.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[var(--textSecondary)]">
                <HelpCircle size={14} className="text-emerald-600" /> Interview Questions
              </h3>
              <div className="space-y-2">
                {detail.interviewQuestions.map((qa, i) => (
                  <details
                    key={i}
                    className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 shadow-subtle open:border-emerald-300 dark:open:border-emerald-800"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-[var(--text)]">
                      <span>{qa.question}</span>
                      <ChevronDown
                        size={16}
                        className="shrink-0 text-[var(--textSecondary)] transition group-open:rotate-180 group-open:text-emerald-600"
                      />
                    </summary>
                    <p className="mt-3 border-t border-[var(--border)] pt-3 text-[13.5px] leading-relaxed text-[var(--textSecondary)]">
                      {qa.answer}
                    </p>
                  </details>
                ))}
              </div>
            </section>
          )}

          {/* Free learning resources (only curated official docs; no Google searches) */}
          {detail.resources.length > 0 ? (
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--textSecondary)]">
                Official Documentation
              </h3>
              <ul className="space-y-2">
                {detail.resources.map((res) => (
                  <li key={res.url}>
                    <a
                      href={res.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-start justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 shadow-subtle transition hover:border-emerald-400 hover:shadow-card"
                    >
                      <div className="min-w-0">
                        <span className="inline-block rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          {res.type}
                        </span>
                        <p className="mt-1.5 text-sm font-semibold text-[var(--text)] group-hover:text-emerald-700 dark:group-hover:text-emerald-400">
                          {res.title}
                        </p>
                        {res.description && (
                          <p className="mt-0.5 text-xs text-[var(--textSecondary)]">{res.description}</p>
                        )}
                      </div>
                      <ExternalLink
                        size={15}
                        className="mt-1 shrink-0 text-[var(--textSecondary)] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-emerald-600"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            detail.subjectKey &&
            onOpenTutorial && (
              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--textSecondary)]">
                  Keep Learning in RightPath
                </h3>
                <button
                  type="button"
                  onClick={() => onOpenTutorial(detail.subjectKey!, detail.topicKey)}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 text-left shadow-subtle transition hover:border-emerald-400"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                      In-App Tutorial
                    </span>
                    <p className="mt-0.5 text-sm font-semibold text-[var(--text)]">
                      Open Interactive Guide &amp; Examples
                    </p>
                  </div>
                  <ArrowRight size={15} className="shrink-0 text-emerald-600" />
                </button>
              </section>
            )
          )}

          {/* Complete topic CTA → MCQ Exam */}
          <section className="rounded-2xl border-2 border-emerald-500/35 bg-gradient-to-br from-emerald-50 via-[var(--surface)] to-teal-50/40 p-5 shadow-sm dark:from-emerald-950/40 dark:to-teal-950/20">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  {quizPassed ? 'Test Passed' : 'Ready to Complete This Topic?'}
                </p>
                <p className="mt-1 text-sm font-bold text-[var(--text)]">
                  {quizPassed
                    ? `Score: ${quizResult!.score}/${quizResult!.total} (${quizResult!.percent}%) — Completed`
                    : `Take the ${mcqQuestions.length}-question MCQ exam (${QUIZ_PASS_PERCENT}% to pass)`}
                </p>
                <p className="mt-0.5 text-xs text-[var(--textSecondary)]">
                  {quizPassed
                    ? 'You can review your answers or retake the exam anytime.'
                    : 'Submitting and passing the test automatically marks this topic as Completed and displays your score.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMode('quiz')}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
              >
                <ClipboardCheck size={16} />
                {quizPassed ? 'View Score / Retake' : 'Take MCQ Test'}
              </button>
            </div>
          </section>
            </>
          )}
        </div>

        {/* Clean Footer Prev / Next navigation */}
        {(onPrev || onNext) && (
          <div className="shrink-0 flex items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-6 py-3.5">
            {onPrev ? (
              <button
                type="button"
                onClick={onPrev}
                className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2 text-left transition hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ArrowLeft size={15} className="shrink-0 text-[var(--textSecondary)] transition group-hover:-translate-x-0.5" />
                <div className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">
                    Previous
                  </span>
                  <span className="block max-w-[160px] truncate text-xs font-semibold text-[var(--text)]">
                    {prevTitle ?? 'Previous'}
                  </span>
                </div>
              </button>
            ) : (
              <span />
            )}
            {onNext ? (
              <button
                type="button"
                onClick={onNext}
                className="group flex min-w-0 items-center gap-2.5 rounded-xl bg-slate-900 px-4 py-2 text-right text-white shadow-sm transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <div className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-300 dark:text-emerald-100">
                    Next
                  </span>
                  <span className="block max-w-[160px] truncate text-xs font-semibold">
                    {nextTitle ?? 'Next'}
                  </span>
                </div>
                <ArrowRight size={15} className="shrink-0 transition group-hover:translate-x-0.5" />
              </button>
            ) : (
              <span />
            )}
          </div>
        )}
      </aside>
    </div>,
    document.body,
  );
}
