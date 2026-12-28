import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  Flag,
  Layers,
  Sparkles,
  Target,
} from 'lucide-react';
import { BackBar } from '@/components/learning/BackBar';
import type { LearningPlan, LearningTopic, SkillGapItem } from '@/types/learning.types';
import type { PracticeLevel, SubjectView, TopicRow } from '@/types/practice.types';

type StageKey = 'ALL' | 'FOUNDATION' | 'INTERMEDIATE' | 'ADVANCED';

const STAGE_META: Record<
  Exclude<StageKey, 'ALL'>,
  { label: string; subtitle: string; badgeClass: string; accentBorder: string }
> = {
  FOUNDATION: {
    label: 'Basic',
    subtitle: 'Core fundamentals and concepts expected in every interview',
    badgeClass: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:ring-sky-800',
    accentBorder: 'border-sky-200/80 dark:border-sky-900/60',
  },
  INTERMEDIATE: {
    label: 'Intermediate',
    subtitle: 'Hands-on patterns, real workflows, and practical problem solving',
    badgeClass: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800',
    accentBorder: 'border-amber-200/80 dark:border-amber-900/60',
  },
  ADVANCED: {
    label: 'Advanced',
    subtitle: 'Deep dives, production best practices, and senior interview readiness',
    badgeClass: 'bg-violet-50 text-violet-700 ring-1 ring-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:ring-violet-800',
    accentBorder: 'border-violet-200/80 dark:border-violet-900/60',
  },
};

const STAGE_ORDER: Exclude<StageKey, 'ALL'>[] = ['FOUNDATION', 'INTERMEDIATE', 'ADVANCED'];

interface RoadmapSkillViewProps {
  skill: string;
  plan: LearningPlan;
  gap?: SkillGapItem;
  subject?: SubjectView | null;
  focusTopicId?: string | null;
  onBackToRoadmap: () => void;
  onOpenTopic: (topicId: string, tab?: 'lesson' | 'test') => void;
  onOpenChapter?: (topicKey: string, tab?: 'lesson' | 'practice') => void;
}

/**
 * Dedicated single-skill roadmap view (e.g., clicking "Java" stays inside Java's own
 * roadmap rather than redirecting to the generic tutorial).
 *
 * Shows ONLY this skill's topics organized into Basic → Intermediate → Advanced,
 * transcript-backed gap evidence, live MCQ test scores, and direct Learn + MCQ Exam actions.
 */
export function RoadmapSkillView({
  skill,
  plan,
  gap,
  subject = null,
  focusTopicId = null,
  onBackToRoadmap,
  onOpenTopic,
  onOpenChapter,
}: RoadmapSkillViewProps) {
  const [stageFilter, setStageFilter] = useState<StageKey>('ALL');

  useEffect(() => {
    if (!focusTopicId) return;
    const timer = window.setTimeout(() => {
      document.getElementById(`roadmap-topic-${focusTopicId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [focusTopicId]);

  const topics = useMemo(
    () =>
      plan.topics
        .filter((t) => t.skillName.toLowerCase() === skill.toLowerCase())
        .sort((a, b) => {
          const sa = STAGE_ORDER.indexOf(stageOf(a));
          const sb = STAGE_ORDER.indexOf(stageOf(b));
          return sa - sb || a.position - b.position;
        }),
    [plan.topics, skill],
  );

  const grouped = useMemo(
    () =>
      STAGE_ORDER.map((stage) => {
        const level: PracticeLevel =
          stage === 'ADVANCED' ? 'ADVANCED' : stage === 'INTERMEDIATE' ? 'INTERMEDIATE' : 'BASIC';
        return {
          stage,
          meta: STAGE_META[stage],
          items: topics.filter((t) => stageOf(t) === stage),
          chapters: subject?.topics.filter((c) => c.level === level) ?? [],
        };
      }),
    [topics, subject],
  );

  const visibleGroups =
    stageFilter === 'ALL'
      ? grouped.filter((g) => g.items.length > 0 || g.chapters.length > 0)
      : grouped.filter((g) => g.stage === stageFilter);

  const totalChapters = subject?.topics.length ?? 0;
  const chaptersMastered = subject?.topics.filter((c) => c.mastered).length ?? 0;
  const total = topics.length + totalChapters;
  const completed = topics.filter((t) => t.status === 'COMPLETED').length + chaptersMastered;
  const inProgress = topics.filter((t) => t.status === 'IN_PROGRESS').length;
  const percent = total > 0 ? Math.round((completed * 100) / total) : 0;

  const scored = topics.filter((t) => t.testScore != null);
  const avgScore = scored.length
    ? Math.round(scored.reduce((sum, t) => sum + (t.testScore ?? 0), 0) / scored.length)
    : null;

  const nextTopic = topics.find((t) => t.status !== 'COMPLETED') ?? topics[0] ?? null;

  const evidenceLines = gap?.evidence?.filter(Boolean) ?? [];
  const gapScore = gap?.currentScore ?? null;
  const statusBadge =
    gapScore != null && gapScore < 50
      ? { label: 'High Gap · Fix First', cls: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300' }
      : gapScore != null && gapScore < 70
        ? { label: 'Needs Improvement', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' }
        : gap?.status === 'NOT_ASSESSED'
          ? { label: 'Job Required · Not Assessed Yet', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' }
          : { label: 'On Track', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' };

  return (
    <div className="space-y-6">
      <BackBar
        label="Back to my roadmap"
        onBack={onBackToRoadmap}
        trail={[{ label: 'My roadmap', onClick: onBackToRoadmap }, { label: skill }]}
      />

      {/* Hero Summary Card */}
      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
        <div className="flex flex-col gap-6 bg-gradient-to-br from-emerald-50/70 via-[var(--surface)] to-teal-50/40 p-6 dark:from-emerald-950/25 dark:via-[var(--surface)] dark:to-teal-950/15 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            {/* Progress Ring */}
            <div className="relative h-20 w-20 shrink-0">
              <svg viewBox="0 0 36 36" className="h-20 w-20 -rotate-90">
                <circle
                  cx="18"
                  cy="18"
                  r="15.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.2"
                  className="text-slate-200 dark:text-slate-700"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="15.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeDasharray={`${(percent / 100) * 97.4} 97.4`}
                  className="text-emerald-600 transition-all duration-500"
                />
              </svg>
              <span className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-base font-extrabold text-[var(--text)] tabular-nums">{percent}%</span>
                <span className="text-[9px] font-semibold uppercase tracking-wide text-[var(--textSecondary)]">done</span>
              </span>
            </div>

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text)] sm:text-3xl">{skill}</h1>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadge.cls}`}>
                  {statusBadge.label}
                </span>
              </div>
              <p className="text-sm text-[var(--textSecondary)]">
                Focused {skill} roadmap — Basic → Intermediate → Advanced. Complete each topic by passing its MCQ exam (70%+).
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-semibold text-[var(--textSecondary)]">
                <span className="inline-flex items-center gap-1.5 text-[var(--text)]">
                  <Target size={14} className="text-emerald-600" />
                  {completed}/{total} completed{inProgress > 0 ? ` · ${inProgress} in progress` : ''}
                </span>
                {gapScore != null && (
                  <span className="inline-flex items-center gap-1.5 text-[var(--text)]">
                    <Sparkles size={14} className="text-amber-500" />
                    Interview score: {gapScore}% / 70%
                  </span>
                )}
                {avgScore != null && (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                    <Award size={14} />
                    Avg MCQ score: {avgScore}%
                  </span>
                )}
              </div>
            </div>
          </div>

          {nextTopic && (
            <button
              type="button"
              onClick={() => onOpenTopic(nextTopic.id, 'lesson')}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <span>{completed === 0 && inProgress === 0 ? 'Start Learning' : 'Continue Learning'}</span>
              <ArrowRight size={16} />
            </button>
          )}
        </div>

        {/* Transcript Gap Evidence Panel */}
        {evidenceLines.length > 0 && (
          <div className="border-t border-[var(--border)] bg-amber-50/50 px-6 py-4 dark:bg-amber-950/20">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              <Flag size={13} /> Gap Insights from Your Interview Transcript
            </p>
            <ul className="mt-2 space-y-1.5 text-sm text-[var(--text)]">
              {evidenceLines.slice(0, 4).map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                  <span className="leading-relaxed">{line}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Stage Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-sm"
              role="tablist"
              aria-label={`${skill} difficulty levels`}
            >
              {(
                [
                  { key: 'ALL', label: `All (${total})` },
                  ...STAGE_ORDER.map((st) => {
                    const g = grouped.find((x) => x.stage === st);
                    const count = (g?.items.length ?? 0) + (g?.chapters.length ?? 0);
                    return {
                      key: st,
                      label: `${STAGE_META[st].label} (${count})`,
                    };
                  }),
                ] as const
              ).map((item) => {
            const active = stageFilter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStageFilter(item.key)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-[var(--textSecondary)] hover:bg-slate-100 hover:text-[var(--text)] dark:hover:bg-slate-800'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--textSecondary)]">
          <Layers size={14} className="text-emerald-600" />
          Showing <strong className="text-[var(--text)]">{skill}</strong> topics only
        </p>
      </div>

      {/* Stage Sections: Basic → Intermediate → Advanced */}
      {visibleGroups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-10 text-center">
          <p className="text-base font-bold text-[var(--text)]">No topics in this level yet</p>
          <p className="mt-1 text-sm text-[var(--textSecondary)]">
            Try switching to All stages to view all {skill} topics on your roadmap.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {visibleGroups.map(({ stage, meta, items, chapters }) => {
            const sDone = items.filter((t) => t.status === 'COMPLETED').length + chapters.filter((c) => c.mastered).length;
            const sTotal = items.length + chapters.length;
            return (
              <section key={stage} className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                      <h2 className="text-lg font-bold capitalize text-[var(--text)]">
                        {skill} {meta.label} Topics
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--textSecondary)]">{meta.subtitle}</p>
                  </div>
                  <span className="text-xs font-semibold text-[var(--textSecondary)] tabular-nums">
                    {sDone}/{sTotal} completed
                  </span>
                </div>

                {sTotal === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-4 text-xs text-[var(--textSecondary)]">
                    No {meta.label.toLowerCase()}-level topics are assigned for {skill}.
                  </p>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {items.map((topic, idx) => (
                      <TopicCard
                        key={topic.id}
                        topic={topic}
                        index={idx + 1}
                        highlighted={Boolean(focusTopicId && topic.id === focusTopicId)}
                        stageBadge={meta.badgeClass}
                        stageLabel={meta.label}
                        accentBorder={meta.accentBorder}
                        onLearn={() => onOpenTopic(topic.id, 'lesson')}
                        onMcq={() => onOpenTopic(topic.id, 'test')}
                      />
                    ))}
                    {onOpenChapter &&
                      chapters.map((chapter) => (
                        <ChapterTopicCard
                          key={chapter.key}
                          chapter={chapter}
                          stageBadge={meta.badgeClass}
                          stageLabel={meta.label}
                          hasCoding={Boolean(subject?.coding)}
                          onExplain={() => onOpenChapter(chapter.key, 'lesson')}
                          onPractice={() => onOpenChapter(chapter.key, 'practice')}
                        />
                      ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TopicCard({
  topic,
  index,
  highlighted = false,
  stageBadge,
  stageLabel,
  accentBorder,
  onLearn,
  onMcq,
}: {
  topic: LearningTopic;
  index: number;
  highlighted?: boolean;
  stageBadge: string;
  stageLabel: string;
  accentBorder: string;
  onLearn: () => void;
  onMcq: () => void;
}) {
  const done = topic.status === 'COMPLETED';
  const started = topic.status === 'IN_PROGRESS';

  return (
    <article
      id={`roadmap-topic-${topic.id}`}
      className={`flex h-full flex-col rounded-2xl border bg-[var(--surface)] p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md scroll-mt-24 ${
        highlighted
          ? 'border-2 border-emerald-500 ring-4 ring-emerald-500/15'
          : done
            ? 'border-emerald-300 dark:border-emerald-800'
            : accentBorder
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${stageBadge}`}>
            {stageLabel} · #{index}
          </span>
          {highlighted && (
            <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              Selected Topic
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--textSecondary)]">
            <Clock size={12} /> ~{topic.estimatedMinutes || 30} min
          </span>
        </div>

        {done ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 size={12} /> Completed{topic.testScore != null ? ` · ${topic.testScore}%` : ''}
          </span>
        ) : started ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            <Circle size={9} className="fill-current" /> In Progress
            {topic.testScore != null ? ` · Best ${topic.testScore}%` : ''}
          </span>
        ) : (
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
            Not started
          </span>
        )}
      </div>

      <h3 className="mt-3 text-base font-bold text-[var(--text)]">{topic.title}</h3>
      {topic.conceptSummary && (
        <p className="mt-1.5 text-sm leading-relaxed text-[var(--textSecondary)]">{topic.conceptSummary}</p>
      )}

      {topic.objectives.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-[var(--text)]">
          {topic.objectives.slice(0, 3).map((obj, i) => (
            <li key={i} className="flex items-start gap-2">
              <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-600" />
              <span className="leading-snug">{obj}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-4">
          <button
            type="button"
            onClick={onLearn}
            className="inline-flex flex-1 min-w-[115px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <BookOpen size={14} /> {done ? 'Review Lesson' : started ? 'Continue Lesson' : 'Learn Topic'}
          </button>
          <button
            type="button"
            onClick={onMcq}
            className="inline-flex flex-1 min-w-[115px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            <ClipboardCheck size={14} /> {done ? 'Retake MCQ' : 'MCQ Exam'}
          </button>
        </div>
      </div>
    </article>
  );
}

function ChapterTopicCard({
  chapter,
  stageBadge,
  stageLabel,
  hasCoding,
  onExplain,
  onPractice,
}: {
  chapter: TopicRow;
  stageBadge: string;
  stageLabel: string;
  hasCoding: boolean;
  onExplain: () => void;
  onPractice: () => void;
}) {
  return (
    <article
      className={`flex h-full flex-col rounded-2xl border bg-[var(--surface)] p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
        chapter.mastered ? 'border-emerald-300 dark:border-emerald-800' : 'border-[var(--border)]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${stageBadge}`}>
          {stageLabel} · Syllabus
        </span>
        {chapter.mastered ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 size={12} /> Mastered{chapter.accuracy != null ? ` · ${chapter.accuracy}%` : ''}
          </span>
        ) : chapter.solved > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            <Circle size={9} className="fill-current" /> {chapter.solved} solved
          </span>
        ) : (
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
            {hasCoding ? 'MCQ + Coding' : 'MCQs'}
          </span>
        )}
      </div>

      <h3 className="mt-3 text-base font-bold text-[var(--text)]">{chapter.title}</h3>
      {chapter.focus && (
        <p className="mt-1.5 text-sm leading-relaxed text-[var(--textSecondary)]">Covers: {chapter.focus}</p>
      )}

      <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-4">
          <button
            type="button"
            onClick={onExplain}
            className="inline-flex flex-1 min-w-[115px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <BookOpen size={14} /> Explanation
          </button>
          <button
            type="button"
            onClick={onPractice}
            className="inline-flex flex-1 min-w-[115px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            <ClipboardCheck size={14} /> {hasCoding ? 'MCQ & Coding' : 'MCQ Exam'}
          </button>
        </div>
      </div>
    </article>
  );
}

function stageOf(topic: LearningTopic): Exclude<StageKey, 'ALL'> {
  const s = (topic.programStage ?? 'FOUNDATION').toUpperCase();
  if (s === 'ADVANCED') return 'ADVANCED';
  if (s === 'INTERMEDIATE') return 'INTERMEDIATE';
  return 'FOUNDATION';
}
