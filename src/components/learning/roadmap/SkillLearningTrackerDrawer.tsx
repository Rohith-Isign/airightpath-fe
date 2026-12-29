import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Award,
  CalendarDays,
  CheckCircle2,
  Circle,
  CircleDot,
  ClipboardList,
  History,
  NotebookPen,
  Sparkles,
  Target,
  TrendingUp,
  X,
  XCircle,
} from 'lucide-react';
import { LearningUpdatesPanel } from '@/components/learning/LearningUpdatesPanel';
import { useToast } from '@/components/ui/Toast';
import { ROUTES } from '@/config/routes';
import { learningService } from '@/services/learning.service';
import type { LearningExam } from '@/types/coding-test.types';
import type {
  AdminCandidateLearningSummary,
  AdminTopicProgress,
  LearningPlan,
  LearningTopic,
} from '@/types/learning.types';

export interface TrackerStageInfo {
  stage: 'FOUNDATION' | 'INTERMEDIATE' | 'ADVANCED';
  label: string;
  done: number;
  total: number;
  inProgress: number;
}

export interface TrackerSkillSnapshot {
  name: string;
  statusLabel: string;
  baselineScore: number | null;
  topics: LearningTopic[];
  roadmapDone: number;
  roadmapTotal: number;
  roadmapInProgress: number;
  chaptersMastered: number;
  chaptersTotal: number;
  combinedPercent: number;
  bestTestScore: number | null;
  avgTestScore: number | null;
  stages: TrackerStageInfo[];
  nextTopic: LearningTopic | null;
  subjectKey: string | null;
}

type TrackerTab = 'skills' | 'topics' | 'updates' | 'daily' | 'tests';
type TopicFilter = 'ALL' | 'COMPLETED' | 'IN_PROGRESS' | 'NOT_STARTED';
type ExamFilter = 'ALL' | 'ROADMAP' | 'SYLLABUS' | 'REASSESSMENT' | 'COMMUNICATION';

function examKindMeta(kind: string): { label: string; cls: string; group: ExamFilter } {
  switch (kind) {
    case 'RETEST':
      return {
        label: 'Re-test',
        cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
        group: 'ROADMAP',
      };
    case 'FINAL':
      return {
        label: 'Final Exam',
        cls: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300',
        group: 'ROADMAP',
      };
    case 'PRACTICE_MCQ':
      return {
        label: 'Syllabus MCQ',
        cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
        group: 'SYLLABUS',
      };
    case 'PRACTICE_CODING':
      return {
        label: 'Coding Exam',
        cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
        group: 'SYLLABUS',
      };
    case 'CODING_TEST':
      return {
        label: 'Coding Test',
        cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
        group: 'ROADMAP',
      };
    case 'REASSESSMENT':
      return {
        label: 'Reassessment',
        cls: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300',
        group: 'REASSESSMENT',
      };
    case 'COMMUNICATION':
      return {
        label: 'Communication',
        cls: 'bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-300',
        group: 'COMMUNICATION',
      };
    default:
      return {
        label: 'Topic Test',
        cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
        group: 'ROADMAP',
      };
  }
}

interface SkillLearningTrackerDrawerProps {
  open: boolean;
  initialTab?: TrackerTab;
  onClose: () => void;
  plan: LearningPlan;
  skills: TrackerSkillSnapshot[];
  tracking: AdminCandidateLearningSummary | null;
  syncing: boolean;
  lastSyncedAt: string | null;
  onSync: () => void;
  onOpenSkill: (skillName: string) => void;
  onOpenTopic: (topicId: string, tab?: 'lesson' | 'test') => void;
  onOpenTutorial: (subjectKey: string, topicKey?: string) => void;
  onFinal: () => void;
}

function stageLabel(stage?: string | null): string {
  if (stage === 'ADVANCED') return 'Advanced';
  if (stage === 'INTERMEDIATE') return 'Intermediate';
  return 'Basic';
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function CircularRing({
  percent,
  size = 104,
  stroke = 9,
  colorClass = 'stroke-emerald-600 dark:stroke-emerald-400',
  label,
}: {
  percent: number;
  size?: number;
  stroke?: number;
  colorClass?: string;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-slate-200 dark:stroke-slate-700"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className={`${colorClass} transition-all duration-700 ease-out`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-2xl font-extrabold leading-none text-slate-900 tabular-nums dark:text-white">
          {clamped}%
        </span>
        {label && (
          <span className="mt-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {label}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Full-screen, 100% opaque Learning Progress & Mastery Command Center.
 * Uses solid surfaces (no glass transparency bleed-through) so every metric,
 * skill stage, completed topic, daily log, and MCQ score is crystal clear.
 */
export function SkillLearningTrackerDrawer({
  open,
  initialTab = 'skills',
  onClose,
  plan,
  skills,
  tracking,
  syncing: _syncing,
  lastSyncedAt,
  onSync,
  onOpenSkill,
  onOpenTopic,
  onOpenTutorial,
  onFinal,
}: SkillLearningTrackerDrawerProps) {
  const [tab, setTab] = useState<TrackerTab>(initialTab);
  const [topicFilter, setTopicFilter] = useState<TopicFilter>('ALL');
  const [skillFilter, setSkillFilter] = useState<string>('ALL');
  const [examFilter, setExamFilter] = useState<ExamFilter>('ALL');

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  // Escape closes and lock body scroll while open.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const stats = useMemo(() => {
    const roadmapTotal = skills.reduce((s, k) => s + k.roadmapTotal, 0);
    const roadmapDone = skills.reduce((s, k) => s + k.roadmapDone, 0);
    const chaptersTotal = skills.reduce((s, k) => s + k.chaptersTotal, 0);
    const chaptersMastered = skills.reduce((s, k) => s + k.chaptersMastered, 0);
    const combinedTotal = roadmapTotal + chaptersTotal;
    const combinedDone = roadmapDone + chaptersMastered;
    const combinedPercent = combinedTotal > 0 ? Math.round((combinedDone * 100) / combinedTotal) : 0;

    const scoredTopics = plan.topics.filter((t) => t.testScore != null);
    const avgTest =
      tracking?.avgTestScore ??
      (scoredTopics.length > 0
        ? Math.round(scoredTopics.reduce((s, t) => s + (t.testScore ?? 0), 0) / scoredTopics.length)
        : null);
    const testsTaken = tracking?.testsTaken ?? scoredTopics.length;
    const testsPassed =
      tracking?.testsPassed ?? scoredTopics.filter((t) => (t.testScore ?? 0) >= 70).length;

    const practiceAnswered = tracking?.practiceAnswered ?? 0;
    const practiceCorrect = tracking?.practiceCorrect ?? 0;
    const practiceAcc =
      practiceAnswered > 0 ? Math.round((practiceCorrect * 100) / practiceAnswered) : null;

    const streakDays = tracking?.currentStreakDays ?? 0;
    const masteredSkills = skills.filter(
      (k) => k.roadmapTotal > 0 && k.roadmapDone === k.roadmapTotal,
    ).length;

    const sortedIncomplete = skills
      .filter((k) => k.roadmapDone < k.roadmapTotal || k.chaptersMastered < k.chaptersTotal)
      .sort((a, b) => a.combinedPercent - b.combinedPercent || (a.bestTestScore ?? -1) - (b.bestTestScore ?? -1));
    const prioritySkill = sortedIncomplete[0] ?? null;

    const now = new Date();
    const todayIso = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
    const todayLog = tracking?.dailyActivity.find((d) => d.date === todayIso);
    const todayTopics = todayLog?.topicsCompleted ?? 0;
    const todayPractice = todayLog?.practiceSolved ?? 0;
    const todayTests = todayLog?.testsTaken ?? 0;

    return {
      roadmapTotal,
      roadmapDone,
      chaptersTotal,
      chaptersMastered,
      combinedPercent,
      avgTest,
      testsTaken,
      testsPassed,
      practiceAnswered,
      practiceCorrect,
      practiceAcc,
      streakDays,
      masteredSkills,
      prioritySkill,
      todayTopics,
      todayPractice,
      todayTests,
    };
  }, [skills, plan.topics, tracking]);

  // Topic-by-topic progress rows (uses backend tracking timestamps/attempts when available).
  const allTopicRows = useMemo<AdminTopicProgress[]>(() => {
    if (tracking?.topics && tracking.topics.length > 0) {
      return tracking.topics;
    }
    return plan.topics.map((t) => ({
      topicId: t.id,
      skillName: t.skillName,
      stage: t.programStage ?? 'FOUNDATION',
      title: t.title,
      status: t.status,
      baselineScore: t.baselineScore ?? null,
      bestTestScore: t.testScore ?? null,
      latestRetestScore: t.retestScore ?? null,
      attemptsCount: t.testScore != null ? 1 : 0,
      startedAt: null,
      completedAt: null,
    }));
  }, [tracking, plan.topics]);

  const filteredTopics = useMemo(() => {
    return allTopicRows.filter((t) => {
      if (topicFilter !== 'ALL' && t.status !== topicFilter) return false;
      if (skillFilter !== 'ALL' && t.skillName.toLowerCase() !== skillFilter.toLowerCase()) return false;
      return true;
    });
  }, [allTopicRows, topicFilter, skillFilter]);

  const topicCounts = useMemo(
    () => ({
      ALL: allTopicRows.length,
      COMPLETED: allTopicRows.filter((t) => t.status === 'COMPLETED').length,
      IN_PROGRESS: allTopicRows.filter((t) => t.status === 'IN_PROGRESS').length,
      NOT_STARTED: allTopicRows.filter((t) => t.status === 'NOT_STARTED').length,
    }),
    [allTopicRows],
  );

  const testHistory = useMemo(() => {
    if (tracking?.recentTests && tracking.recentTests.length > 0) {
      return tracking.recentTests.map((t) => ({
        id: t.testId,
        topicTitle: t.topicTitle,
        skillName: t.skillName,
        kind: t.kind,
        score: t.score ?? 0,
        correctCount: t.correctCount,
        totalQuestions: t.totalQuestions,
        passed: Boolean(t.passed ?? (t.score ?? 0) >= 70),
        submittedAt: t.submittedAt,
        topicId:
          t.kind === 'TOPIC' || t.kind === 'RETEST'
            ? plan.topics.find(
                (tp) => tp.title === t.topicTitle && tp.skillName.toLowerCase() === t.skillName.toLowerCase(),
              )?.id
            : undefined,
      }));
    }
    return plan.topics
      .filter((t) => t.testScore != null)
      .map((t) => ({
        id: `topic-${t.id}`,
        topicTitle: t.title,
        skillName: t.skillName,
        kind: 'TOPIC' as const,
        score: t.testScore ?? 0,
        correctCount: null,
        totalQuestions: 10,
        passed: (t.testScore ?? 0) >= 70,
        submittedAt: null as string | null,
        topicId: t.id,
      }));
  }, [tracking, plan.topics]);

  const coachingLine = useMemo(() => {
    if (skills.length > 0 && stats.masteredSkills === skills.length) {
      return `All ${skills.length} required job skill${skills.length === 1 ? '' : 's'} completed! Review notes or retake exams to sharpen your score.`;
    }
    const p = stats.prioritySkill;
    if (p) {
      if (p.bestTestScore != null && p.bestTestScore < 70) {
        return `Focus next on ${p.name}: your best MCQ test is ${p.bestTestScore}%. Review weak concepts and score 70%+ to mark the topic complete.`;
      }
      if (p.nextTopic) {
        return `Up next in ${p.name}: "${p.nextTopic.title}".`;
      }
      return `Keep building momentum on ${p.name} — ${p.chaptersMastered}/${p.chaptersTotal} syllabus chapters mastered so far.`;
    }
    return 'Complete skill lessons, pass MCQ tests (70%+), and solve practice problems to update your live tracker automatically.';
  }, [skills.length, stats.masteredSkills, stats.prioritySkill]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-label="My Skill Learning Tracker"
    >
      {/* Solid Opaque Top Header */}
      <header className="shrink-0 border-b border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3.5">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-emerald-500 dark:hover:text-emerald-300"
            >
              <ArrowLeft size={14} /> Back
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  <Activity size={11} /> Live Skill Tracker
                </span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {plan.jobPrefix}
                  {lastSyncedAt ? ` · Updated ${lastSyncedAt}` : ''}
                </span>
              </div>
              <h2 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
                Learning Progress &amp; Mastery
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {plan.jobTitle ?? 'Personalized Job Roadmap'} · Shared live with your administrator as you complete topics &amp; tests
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close learning tracker"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            <X size={15} /> Close
          </button>
        </div>
      </header>

      {/* Independently Scrollable Full-Screen Body */}
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-7xl space-y-6 px-5 py-6 sm:px-8">
          {/* Full-width Readiness Summary */}
          <div className="flex flex-col gap-5 rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center dark:border-emerald-900/70 dark:bg-slate-900">
            <CircularRing
              percent={stats.combinedPercent}
              size={108}
              stroke={9}
              label="Mastery"
            />
            <div className="min-w-0 flex-1 space-y-2.5">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                <Sparkles size={14} /> Smart Next Step
              </p>
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">{coachingLine}</p>
            </div>
          </div>

          {/* Solid Horizontal Navigation Tabs */}
          <div
            role="tablist"
            aria-label="Learning tracker sections"
            className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            {(
              [
                { id: 'skills', label: `Skills & Stages (${skills.length})`, icon: TrendingUp },
                { id: 'topics', label: `Topic Completion (${allTopicRows.length})`, icon: ClipboardList },
                { id: 'updates', label: 'Daily / Weekly Updates', icon: NotebookPen },
                { id: 'daily', label: 'Daily Activity', icon: CalendarDays },
                { id: 'tests', label: `Test History (${testHistory.length})`, icon: History },
              ] as const
            ).map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={`inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                    active
                      ? 'bg-[#04AA6D] text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  <t.icon size={15} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: Skills & Stages */}
          {tab === 'skills' && (
            <div className={`grid gap-5 ${skills.length > 1 ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'}`}>
              {skills.map((skill) => {
                const isPriority = stats.prioritySkill?.name.toLowerCase() === skill.name.toLowerCase();
                const delta =
                  skill.baselineScore != null && skill.avgTestScore != null
                    ? skill.avgTestScore - skill.baselineScore
                    : null;
                const complete = skill.roadmapTotal > 0 && skill.roadmapDone === skill.roadmapTotal;

                return (
                  <section
                    key={skill.name}
                    className={`space-y-4 rounded-2xl border bg-white p-6 shadow-sm dark:bg-slate-900 ${
                      complete
                        ? 'border-emerald-300 dark:border-emerald-800'
                        : isPriority
                          ? 'border-emerald-400/80 dark:border-emerald-700'
                          : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-xl font-extrabold capitalize text-slate-900 dark:text-white">
                            {skill.name}
                          </h3>
                          {complete ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                              <CheckCircle2 size={13} /> Completed
                            </span>
                          ) : isPriority ? (
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                              Focus Next
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              {skill.statusLabel}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Roadmap: <strong className="text-slate-800 dark:text-slate-200">{skill.roadmapDone}/{skill.roadmapTotal}</strong> topics
                          {skill.chaptersTotal > 0 && (
                            <>
                              {' '}· Syllabus:{' '}
                              <strong className="text-slate-800 dark:text-slate-200">
                                {skill.chaptersMastered}/{skill.chaptersTotal}
                              </strong>{' '}
                              chapters
                            </>
                          )}
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">
                          {skill.combinedPercent}%
                        </span>
                        {delta != null && (
                          <span
                            className={`block text-xs font-bold tabular-nums ${
                              delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {delta >= 0 ? `+${delta}%` : `${delta}%`} vs interview
                          </span>
                        )}
                      </div>
                    </div>

                    {/* One-Line Visual Skill Track: Where you are · Completed · Not Completed */}
                    {(() => {
                      const totalItems = skill.roadmapTotal + skill.chaptersTotal;
                      const completedItems = skill.roadmapDone + skill.chaptersMastered;
                      const remainingItems = Math.max(0, totalItems - completedItems);
                      const remainingPct = Math.max(0, 100 - skill.combinedPercent);
                      const currentStageIdx = skill.stages.findIndex((st) => st.total > 0 && st.done < st.total);
                      const activeStage =
                        currentStageIdx >= 0 ? skill.stages[currentStageIdx] : null;
                      const trackFillPct =
                        complete || skill.stages.length === 0
                          ? 100
                          : Math.max(4, Math.min(100, skill.combinedPercent));

                      return (
                        <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-800/50">
                          {/* One-line clear summary */}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                            <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-900 dark:text-white">
                              <span
                                className={`h-2.5 w-2.5 rounded-full ${
                                  complete ? 'bg-emerald-600' : 'bg-amber-500 animate-pulse'
                                }`}
                              />
                              {complete
                                ? `Completed: ${skill.name}`
                                : `Where you are: ${activeStage?.label ?? 'Start'}`}
                            </span>
                            <span className="text-slate-300 dark:text-slate-600">|</span>
                            <span className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                              ✓ {completedItems} completed ({skill.combinedPercent}%)
                            </span>
                            <span className="text-slate-300 dark:text-slate-600">|</span>
                            <span className="font-bold text-slate-600 tabular-nums dark:text-slate-300">
                              ○ {remainingItems} not completed ({remainingPct}%)
                            </span>
                            {skill.nextTopic && (
                              <>
                                <span className="text-slate-300 dark:text-slate-600">|</span>
                                <span className="truncate font-semibold text-amber-700 dark:text-amber-300">
                                  Next: {skill.nextTopic.title}
                                </span>
                              </>
                            )}
                          </div>

                          {/* Single-Line Visual Progress Track with Milestones */}
                          <div className="relative pt-1">
                            {/* Base track line */}
                            <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-600 transition-all duration-700"
                                style={{ width: `${trackFillPct}%` }}
                              />
                            </div>

                            {/* Milestone cards along the single track */}
                            <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                              {skill.stages.map((st, idx) => {
                                const stDone = st.total > 0 && st.done === st.total;
                                const isCurrent = !complete && idx === currentStageIdx;
                                const stRemaining = Math.max(0, st.total - st.done);
                                return (
                                  <div
                                    key={st.stage}
                                    className={`relative rounded-xl border px-3 py-2.5 transition ${
                                      stDone
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                                        : isCurrent
                                          ? 'border-amber-400 bg-white text-slate-900 shadow-sm ring-2 ring-amber-400/20 dark:border-amber-600 dark:bg-slate-900 dark:text-white'
                                          : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                                    }`}
                                  >
                                    {isCurrent && (
                                      <span className="absolute -top-3.5 left-3 whitespace-nowrap rounded-full bg-amber-500 px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-white shadow-sm">
                                        You are here
                                      </span>
                                    )}
                                    <div className="flex items-center gap-2">
                                      {stDone ? (
                                        <CheckCircle2 size={15} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                                      ) : isCurrent ? (
                                        <CircleDot size={15} className="shrink-0 text-amber-500" />
                                      ) : (
                                        <Circle size={15} className="shrink-0 text-slate-400" />
                                      )}
                                      <div className="min-w-0">
                                        <span className="block truncate text-xs font-extrabold">{st.label}</span>
                                        <span className="block text-[10.5px] tabular-nums opacity-85">
                                          {st.done} done · {stRemaining} left
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          if (skill.nextTopic) onOpenTopic(skill.nextTopic.id, 'lesson');
                          else onOpenSkill(skill.name);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#04AA6D] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#059862]"
                      >
                        {complete ? 'Review Skill' : 'Continue Learning'} <ArrowRight size={14} />
                      </button>
                      {skill.subjectKey && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenTutorial(skill.subjectKey!);
                          }}
                          className="text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          Open full syllabus ({skill.chaptersTotal} chapters) →
                        </button>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {/* TAB 2: Exact Topic Completion Log */}
          {tab === 'topics' && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: `All (${topicCounts.ALL})` },
                      { id: 'COMPLETED', label: `Completed (${topicCounts.COMPLETED})` },
                      { id: 'IN_PROGRESS', label: `In Progress (${topicCounts.IN_PROGRESS})` },
                      { id: 'NOT_STARTED', label: `Not Started (${topicCounts.NOT_STARTED})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setTopicFilter(f.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                        topicFilter === f.id
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {skills.length > 1 && (
                  <select
                    aria-label="Filter by skill"
                    value={skillFilter}
                    onChange={(e) => setSkillFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option value="ALL">All Skills</option>
                    {skills.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Topic</th>
                      <th className="px-4 py-3">Skill</th>
                      <th className="px-4 py-3">Level</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Best Score</th>
                      <th className="px-4 py-3">Attempts</th>
                      <th className="px-4 py-3">Completed On</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredTopics.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                          No topics match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredTopics.map((row) => (
                        <tr key={row.topicId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                          <td className="px-5 py-3.5 font-semibold text-slate-900 dark:text-white">{row.title}</td>
                          <td className="px-4 py-3.5 capitalize text-slate-600 dark:text-slate-300">{row.skillName}</td>
                          <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">{stageLabel(row.stage)}</td>
                          <td className="px-4 py-3.5">
                            <StatusPill status={row.status} />
                          </td>
                          <td className="px-4 py-3.5 font-bold tabular-nums">
                            {row.bestTestScore != null ? (
                              <span
                                className={
                                  row.bestTestScore >= 70
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }
                              >
                                {row.bestTestScore}%
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-slate-600 tabular-nums dark:text-slate-300">
                            {row.attemptsCount}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            {row.completedAt ? formatTimestamp(row.completedAt) : row.startedAt ? `Started ${formatShortDate(row.startedAt)}` : '—'}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenTopic(row.topicId, row.status === 'COMPLETED' ? 'lesson' : 'test');
                              }}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              {row.status === 'COMPLETED' ? 'Review' : 'Open'}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* TAB: Daily & Weekly Learning Updates */}
          {tab === 'updates' && (
            <LearningUpdatesPanel
              jobPrefix={plan.jobPrefix}
              suggestedTopics={[
                ...skills.map((s) => s.name),
                ...plan.topics.map((t) => t.title),
              ].slice(0, 10)}
              onChanged={onSync}
            />
          )}

          {/* TAB 3: Daily Activity */}
          {tab === 'daily' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <KpiTile
                  icon={<CheckCircle2 size={16} className="text-emerald-600" />}
                  label="Topics Completed Today"
                  value={`${stats.todayTopics}`}
                  hint="Lessons and tests passed"
                />
                <KpiTile
                  icon={<Award size={16} className="text-indigo-600" />}
                  label="Tests Taken Today"
                  value={`${stats.todayTests}`}
                  hint="MCQ & re-tests"
                />
                <KpiTile
                  icon={<Target size={16} className="text-blue-600" />}
                  label="Practice Solved Today"
                  value={`${stats.todayPractice}`}
                  hint="Answered correctly"
                />
              </div>

              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">30-Day Activity Log</h3>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {tracking?.dailyActivity.length ?? 0} active day(s)
                  </span>
                </div>
                {!tracking || tracking.dailyActivity.length === 0 ? (
                  <p className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    No daily activity recorded yet. Start any topic or MCQ test to begin building your streak!
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[650px] border-collapse text-sm">
                      <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        <tr>
                          <th className="px-5 py-3">Date</th>
                          <th className="px-4 py-3">Topics Done</th>
                          <th className="px-4 py-3">Topics Started</th>
                          <th className="px-4 py-3">Tests (Pass / Taken)</th>
                          <th className="px-4 py-3">Avg Score</th>
                          <th className="px-5 py-3">Practice Solved</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {[...tracking.dailyActivity].map((d) => (
                          <tr key={d.date}>
                            <td className="px-5 py-3 font-semibold text-slate-900 tabular-nums dark:text-white">
                              {formatShortDate(d.date)}
                            </td>
                            <td className="px-4 py-3 font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                              {d.topicsCompleted}
                            </td>
                            <td className="px-4 py-3 text-slate-600 tabular-nums dark:text-slate-300">
                              {d.topicsStarted}
                            </td>
                            <td className="px-4 py-3 text-slate-700 tabular-nums dark:text-slate-200">
                              {d.testsPassed}/{d.testsTaken}
                            </td>
                            <td className="px-4 py-3 font-semibold text-slate-900 tabular-nums dark:text-white">
                              {d.avgTestScore != null ? `${d.avgTestScore}%` : '—'}
                            </td>
                            <td className="px-5 py-3 text-slate-700 tabular-nums dark:text-slate-200">
                              {d.practiceSolved}/{d.practiceAttempted}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 4: Unified Learning Exam & Assessment History */}
          {tab === 'tests' && (() => {
            const filteredExams =
              examFilter === 'ALL'
                ? testHistory
                : testHistory.filter((t) => examKindMeta(t.kind).group === examFilter);
            return (
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      All Learning Exams &amp; Assessment History
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tracks roadmap MCQ tests, re-tests, final exams, syllabus MCQs, coding exams, reassessments, and communication tests.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'ALL', label: `All (${testHistory.length})` },
                        { id: 'ROADMAP', label: 'Roadmap' },
                        { id: 'SYLLABUS', label: 'Syllabus / Coding' },
                        { id: 'REASSESSMENT', label: 'Reassessment' },
                        { id: 'COMMUNICATION', label: 'Communication' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setExamFilter(f.id)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                          examFilter === f.id
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
                {filteredExams.length === 0 ? (
                  <p className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    {testHistory.length === 0
                      ? 'No exams submitted yet. Take any topic MCQ, coding problem, syllabus exam, or reassessment to see it here.'
                      : 'No exams match this filter.'}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredExams.map((t) => {
                      const meta = examKindMeta(t.kind);
                      return (
                        <li key={t.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-700 capitalize dark:bg-slate-800 dark:text-slate-200">
                                {t.skillName}
                              </span>
                              <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider ${meta.cls}`}>
                                {meta.label}
                              </span>
                              {t.submittedAt && (
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                  · {formatTimestamp(t.submittedAt)}
                                </span>
                              )}
                            </div>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{t.topicTitle}</p>
                            {t.correctCount != null && (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {t.correctCount} of {t.totalQuestions} solved correctly
                              </p>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-3">
                            <div className="text-right">
                              <span
                                className={`inline-flex items-center gap-1 text-lg font-extrabold tabular-nums ${
                                  t.passed
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {t.passed ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                                {t.score}%
                              </span>
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                {t.passed ? 'Passed' : 'Retry Needed'}
                              </span>
                            </div>
                            <ExamAction
                              exam={t}
                              jobPrefix={plan.jobPrefix}
                              onTopic={(id) => {
                                onClose();
                                onOpenTopic(id, 'test');
                              }}
                              onFinal={() => {
                                onClose();
                                onFinal();
                              }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })()}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Retake for an exam that was not passed; Review, or another go, for one that was. */
function ExamAction({
  exam,
  jobPrefix,
  onTopic,
  onFinal,
}: {
  exam: { id: string; kind: string; passed: boolean; topicId?: string };
  jobPrefix: string;
  onTopic: (topicId: string) => void;
  onFinal: () => void;
}) {
  const navigate = useNavigate();
  const here = useLocation();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const { kind, passed, topicId } = exam;
  // The topic of an older roadmap is gone, so there is nothing to open.
  if ((kind === 'TOPIC' || kind === 'RETEST') && !topicId) return null;

  const openChapter = async () => {
    // "hub-java|loops|MCQ"
    const [subjectKey, topicKey, itemKind] = exam.id.replace('hub-', '').split('|');
    const subject = await learningService.practice.getSubject(subjectKey);
    const items = subject.topics.find((t) => t.key === topicKey)?.items.filter((i) => i.kind === itemKind) ?? [];
    const item = items.find((i) => i.status === 'ATTEMPTED') ?? items[0];
    if (!item) throw new Error('These questions are not available any more.');
    const retake = !passed && itemKind === 'MCQ' ? '?retake=1' : '';
    navigate(`${ROUTES.CANDIDATE.practiceItem(item.id)}${retake}`);
  };

  const openCoding = async () => {
    const id = exam.id.replace('coding-', '');
    const back = here.pathname + here.search;
    if (passed) {
      navigate(`${ROUTES.CANDIDATE.LEARN_CODING_RESULTS}?test=${encodeURIComponent(id)}`, { state: { backTo: back } });
      return;
    }
    const learningExam: LearningExam = { attempt: await learningService.codingTests.retry(id), returnTo: back };
    navigate(ROUTES.CANDIDATE.INSTRUCTIONS, { state: { learningExam } });
  };

  const open = async () => {
    if (topicId) return onTopic(topicId);
    if (kind === 'FINAL') return onFinal();
    if (kind === 'REASSESSMENT') return navigate(ROUTES.CANDIDATE.careerForJob(jobPrefix));
    if (kind === 'COMMUNICATION') return navigate(ROUTES.CANDIDATE.communication());
    setBusy(true);
    try {
      await (kind === 'CODING_TEST' ? openCoding() : openChapter());
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not open this exam. Please try again.', 'error');
      setBusy(false);
    }
  };

  const again = kind === 'REASSESSMENT' || kind === 'COMMUNICATION';
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void open()}
      className="min-w-[84px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-500 hover:text-emerald-700 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
    >
      {busy ? 'Opening…' : !passed ? 'Retake' : again ? 'Take again' : 'Review'}
    </button>
  );
}

function StatusPill({ status }: { status: AdminTopicProgress['status'] }) {
  if (status === 'COMPLETED') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
        <CheckCircle2 size={12} /> Completed
      </span>
    );
  }
  if (status === 'IN_PROGRESS') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
        <CircleDot size={12} /> In Progress
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
      <Circle size={12} /> Not Started
    </span>
  );
}

function KpiTile({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </span>
        {icon}
      </div>
      <p className="mt-2 text-2xl font-extrabold leading-none text-slate-900 tabular-nums dark:text-white">
        {value}
      </p>
      <p className="mt-1.5 truncate text-xs text-slate-500 dark:text-slate-400">{hint}</p>
    </div>
  );
}
