import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { ROUTES } from '@/config/routes';
import { learningService } from '@/services/learning.service';
import type {
  LearningDashboard,
  LearningPlan,
  LearningTopic,
  SkillGapReport,
  TopicProgressStatus,
} from '@/types/learning.types';
import type { PracticeHub } from '@/types/practice.types';

type OverviewTab = 'plans' | 'materials' | 'tasks' | 'skills';
type SelectedModuleKey = 'learn' | 'grow' | 'career';

const STATUS_META: Record<
  TopicProgressStatus,
  { label: string; variant: 'success' | 'warning' | 'default' }
> = {
  COMPLETED: { label: 'Completed', variant: 'success' },
  IN_PROGRESS: { label: 'In Progress', variant: 'warning' },
  NOT_STARTED: { label: 'Pending', variant: 'default' },
};

const READINESS_THRESHOLD = 70;

/**
 * Learning Dashboard Overview embedded on CandidateDashboardPage.
 *
 * Mirrors the candidate learning workflow end-to-end using existing real APIs:
 * 1. Learning plans available (completed vs. pending status, enabled modules)
 * 2. Learning materials & saved notes linked to each skill/topic
 * 3. Assigned practice tasks (topic tests, final test, Job-ready skills up-next)
 * 4. Overall learning progress & individual skill progress
 * 5. Ready-for-reassessment callout to take another assessment / final test & evaluate improvement
 */
export function CandidateLearningOverview() {
  const navigate = useNavigate();

  const [dashboard, setDashboard] = useState<LearningDashboard | null>(null);
  const [selectedJob, setSelectedJob] = useState<string | null>(null);
  const [plan, setPlan] = useState<LearningPlan | null>(null);
  const [report, setReport] = useState<SkillGapReport | null>(null);
  const [practiceHub, setPracticeHub] = useState<PracticeHub | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingJob, setLoadingJob] = useState(false);

  const [activeTab, setActiveTab] = useState<OverviewTab>('plans');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED'>('ALL');
  const [selectedModule, setSelectedModule] = useState<SelectedModuleKey>('learn');

  // 1. Load dashboard + optional Practice Hub (only when Learn is enabled)
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    learningService
      .getDashboard()
      .then(async (dash) => {
        if (cancelled) return;
        setDashboard(dash);
        const firstJob = dash.jobs.find((j) => j.hasPlan)?.jobPrefix ?? dash.jobs[0]?.jobPrefix ?? null;
        setSelectedJob(firstJob);
        if (dash.access?.learnEnabled) setSelectedModule('learn');
        else if (dash.access?.growEnabled) setSelectedModule('grow');
        else if (dash.access?.careerEnabled) setSelectedModule('career');

        if (dash.access?.learnEnabled) {
          learningService.practice
            .getHub()
            .then((hub) => {
              if (!cancelled) setPracticeHub(hub);
            })
            .catch(() => undefined);
        }
      })
      .catch(() => {
        if (!cancelled) setDashboard(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Load selected job's roadmap & skill gaps when Learn or Grow is enabled
  useEffect(() => {
    const canLoadPlan = Boolean(dashboard?.access?.learnEnabled || dashboard?.access?.growEnabled);
    if (!canLoadPlan || !selectedJob) {
      setPlan(null);
      setReport(null);
      return;
    }

    let cancelled = false;
    setLoadingJob(true);
    Promise.allSettled([
      learningService.getPlan(selectedJob),
      learningService.getSkillGaps(selectedJob),
    ])
      .then(([planRes, gapRes]) => {
        if (cancelled) return;
        setPlan(planRes.status === 'fulfilled' ? planRes.value : null);
        setReport(gapRes.status === 'fulfilled' ? gapRes.value : null);
      })
      .finally(() => {
        if (!cancelled) setLoadingJob(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dashboard?.access?.learnEnabled, dashboard?.access?.growEnabled, selectedJob]);

  const topics = useMemo<LearningTopic[]>(() => plan?.topics ?? [], [plan]);

  const completedTopics = useMemo(
    () => topics.filter((t) => t.status === 'COMPLETED'),
    [topics],
  );
  const pendingTopics = useMemo(
    () => topics.filter((t) => t.status !== 'COMPLETED'),
    [topics],
  );

  const filteredTopics = useMemo(() => {
    if (statusFilter === 'COMPLETED') return completedTopics;
    if (statusFilter === 'PENDING') return pendingTopics;
    return topics;
  }, [statusFilter, completedTopics, pendingTopics, topics]);

  // Overall learning progress (prefers active job plan, falls back to dashboard totals)
  const overallProgress = useMemo(() => {
    if (plan) {
      return {
        total: plan.progress.topicsTotal,
        completed: plan.progress.topicsCompleted,
        inProgress: plan.progress.topicsInProgress,
        pending: Math.max(0, plan.progress.topicsTotal - plan.progress.topicsCompleted),
        percent: plan.progress.percentComplete,
      };
    }
    const total = dashboard?.topicsTotal ?? 0;
    const completed = dashboard?.topicsCompleted ?? 0;
    const inProgress = dashboard?.topicsInProgress ?? 0;
    return {
      total,
      completed,
      inProgress,
      pending: Math.max(0, total - completed),
      percent: total > 0 ? Math.round((completed * 100) / total) : 0,
    };
  }, [plan, dashboard]);

  // Per-skill progress aggregated from roadmap topics + skill gap baseline scores
  const skillProgress = useMemo(() => {
    const map = new Map<
      string,
      {
        skillName: string;
        total: number;
        completed: number;
        inProgress: number;
        baselineScore: number | null;
        testScores: number[];
        firstPendingTopicId: string | null;
      }
    >();

    for (const t of topics) {
      const key = t.skillName.toLowerCase();
      const existing = map.get(key) ?? {
        skillName: t.skillName,
        total: 0,
        completed: 0,
        inProgress: 0,
        baselineScore: t.baselineScore ?? null,
        testScores: [],
        firstPendingTopicId: null,
      };
      existing.total += 1;
      if (t.status === 'COMPLETED') existing.completed += 1;
      if (t.status === 'IN_PROGRESS') existing.inProgress += 1;
      if (existing.baselineScore == null && t.baselineScore != null) {
        existing.baselineScore = t.baselineScore;
      }
      if (t.testScore != null) existing.testScores.push(t.testScore);
      if (!existing.firstPendingTopicId && t.status !== 'COMPLETED') {
        existing.firstPendingTopicId = t.id;
      }
      map.set(key, existing);
    }

    // Merge gap report scores for any skill not yet in the plan
    for (const g of report?.gaps ?? []) {
      const key = g.skillName.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          skillName: g.skillName,
          total: 0,
          completed: 0,
          inProgress: 0,
          baselineScore: g.currentScore,
          testScores: [],
          firstPendingTopicId: null,
        });
      } else if (map.get(key)!.baselineScore == null && g.currentScore != null) {
        map.get(key)!.baselineScore = g.currentScore;
      }
    }

    return Array.from(map.values())
      .map((s) => ({
        ...s,
        percent: s.total > 0 ? Math.round((s.completed * 100) / s.total) : 0,
        avgTestScore:
          s.testScores.length > 0
            ? Math.round(s.testScores.reduce((a, b) => a + b, 0) / s.testScores.length)
            : null,
      }))
      .sort((a, b) => a.percent - b.percent);
  }, [topics, report]);

  // Practice tasks: pending topic tests + completed retests + Job-ready skills up-next
  const practiceTasks = useMemo(() => {
    const topicTests = topics.map((t) => ({
      id: `topic-test-${t.id}`,
      title: t.title,
      skillName: t.skillName,
      kind: t.status === 'COMPLETED' ? 'Retest' : 'Topic Test',
      completed: t.status === 'COMPLETED' && t.testScore != null,
      score: t.testScore ?? null,
      estimatedMinutes: t.estimatedMinutes,
      onOpen: () =>
        navigate(
          `${ROUTES.CANDIDATE.LEARN_ROADMAP}?jobPrefix=${encodeURIComponent(plan?.jobPrefix ?? '')}&topic=${encodeURIComponent(t.id)}`,
        ),
    }));
    return topicTests;
  }, [topics, plan?.jobPrefix, navigate]);

  // Hide cleanly if learning dashboard failed or no plans are enabled at all
  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center gap-2 py-10 text-sm text-[var(--textSecondary)]">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" />
          Loading your learning plans &amp; progress...
        </CardContent>
      </Card>
    );
  }

  if (!dashboard) return null;

  const access = dashboard.access;
  const anyPlanEnabled = Boolean(access?.learnEnabled || access?.growEnabled || access?.careerEnabled);
  if (!anyPlanEnabled) return null;

  const enabledModules = [
    access.learnEnabled
      ? {
          key: 'learn' as SelectedModuleKey,
          label: 'Learn',
          hint: 'Skill tutorials, roadmap lessons & topic tests',
          path: ROUTES.CANDIDATE.LEARN,
          icon: <BookOpen size={15} />,
        }
      : null,
    access.growEnabled
      ? {
          key: 'grow' as SelectedModuleKey,
          label: 'Grow',
          hint: 'AI Professor, communication skills & grammar',
          path: selectedJob ? ROUTES.CANDIDATE.growForJob(selectedJob) : ROUTES.CANDIDATE.GROW,
          icon: <Sparkles size={15} />,
        }
      : null,
    access.careerEnabled
      ? {
          key: 'career' as SelectedModuleKey,
          label: 'Career',
          hint: 'AI Professor, communication & connect with mentor',
          path: selectedJob ? ROUTES.CANDIDATE.careerForJob(selectedJob) : ROUTES.CANDIDATE.CAREER,
          icon: <Briefcase size={15} />,
        }
      : null,
  ].filter(Boolean) as {
    key: SelectedModuleKey;
    label: string;
    hint: string;
    path: string;
    icon: React.ReactNode;
  }[];

  const activeModule =
    enabledModules.find((m) => m.key === selectedModule) ?? enabledModules[0];

  const navigateToSelectedModule = (topicId?: string) => {
    if (!activeModule) return;
    if (activeModule.key === 'learn') {
      if (topicId || selectedJob) {
        openRoadmapTopic(topicId);
      } else {
        navigate(ROUTES.CANDIDATE.LEARN);
      }
      return;
    }
    navigate(activeModule.path);
  };

  const readyForReassessment = overallProgress.total > 0 && overallProgress.percent >= READINESS_THRESHOLD;
  const practiceAccuracy =
    dashboard.practiceAnswered > 0
      ? Math.round((dashboard.practiceCorrect * 100) / dashboard.practiceAnswered)
      : null;

  const openRoadmapTopic = (topicId?: string) => {
    const params = new URLSearchParams();
    if (selectedJob) params.set('jobPrefix', selectedJob);
    if (topicId) params.set('topic', topicId);
    navigate(`${ROUTES.CANDIDATE.LEARN_ROADMAP}${params.toString() ? `?${params.toString()}` : ''}`);
  };

  const openFinalTest = () => {
    const params = new URLSearchParams({ view: 'final' });
    if (selectedJob) params.set('jobPrefix', selectedJob);
    navigate(`${ROUTES.CANDIDATE.LEARN_ROADMAP}?${params.toString()}`);
  };

  const tabs: { key: OverviewTab; label: string; count?: number; icon: React.ReactNode }[] = [
    { key: 'plans', label: 'Learning Plans', count: topics.length, icon: <BookOpen size={14} /> },
    {
      key: 'materials',
      label: 'Materials & Notes',
      count: topics.length + (dashboard.recentNotes?.length ?? 0),
      icon: <FileText size={14} />,
    },
    {
      key: 'tasks',
      label: 'Practice Tasks',
      count: practiceTasks.filter((t) => !t.completed).length + (practiceHub?.upNext ? 1 : 0),
      icon: <ClipboardCheck size={14} />,
    },
    {
      key: 'skills',
      label: 'Skill Progress',
      count: skillProgress.length,
      icon: <Target size={14} />,
    },
  ];

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-[var(--border)] bg-[var(--background)] pb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Sparkles className="h-5 w-5 text-[var(--primary)]" />
              Learning Dashboard
            </CardTitle>
            <p className="mt-0.5 text-xs text-[var(--textSecondary)]">
              Track your plans, study materials, practice tasks, skill progress, and readiness for reassessment.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Selectable Module Pills (Learn / Grow / Career) + Start to Continue */}
            <div
              className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1"
              role="radiogroup"
              aria-label="Choose learning module"
            >
              {enabledModules.map((m) => {
                const isSelected = activeModule?.key === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setSelectedModule(m.key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      isSelected
                        ? 'bg-[var(--primary)] text-white shadow-sm'
                        : 'text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)] hover:text-[var(--text)]'
                    }`}
                  >
                    {m.icon}
                    {m.label}
                  </button>
                );
              })}
            </div>

            {activeModule && (
              <Button
                size="sm"
                rightIcon={<ArrowRight size={14} />}
                onClick={() => navigateToSelectedModule()}
              >
                Start {activeModule.label}
              </Button>
            )}

            {/* Job Selector when multiple jobs exist */}
            {dashboard.jobs.length > 1 && (
              <select
                aria-label="Select job roadmap"
                value={selectedJob ?? ''}
                onChange={(e) => setSelectedJob(e.target.value)}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
              >
                {dashboard.jobs.map((j) => (
                  <option key={j.jobPrefix} value={j.jobPrefix}>
                    {j.jobTitle || j.jobPrefix}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        {activeModule && (
          <p className="mt-2 text-xs text-[var(--textSecondary)]">
            Selected: <strong className="text-[var(--text)]">{activeModule.label}</strong> — {activeModule.hint}
          </p>
        )}
      </CardHeader>

      <CardContent className="space-y-5 p-5">
        {/* Overall Learning Progress Row */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--text)]">Overall Learning Progress</span>
              <span className="text-sm font-bold text-[var(--primary)]">{overallProgress.percent}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--border)]/70">
              <div
                className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                style={{ width: `${overallProgress.percent}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--textSecondary)]">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 size={13} className="text-[var(--success)]" />
                <strong className="text-[var(--text)]">{overallProgress.completed}</strong> Completed
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock size={13} className="text-[var(--warning)]" />
                <strong className="text-[var(--text)]">{overallProgress.pending}</strong> Pending
              </span>
              {dashboard.practiceAnswered > 0 && (
                <span>
                  Practice accuracy:{' '}
                  <strong className="text-[var(--text)]">
                    {practiceAccuracy}% ({dashboard.practiceCorrect}/{dashboard.practiceAnswered})
                  </strong>
                </span>
              )}
              {dashboard.averageMastery != null && (
                <span>
                  AI Coach mastery: <strong className="text-[var(--text)]">{dashboard.averageMastery}%</strong>
                </span>
              )}
            </div>
          </div>

          {/* Ready for Reassessment? Card (matches workflow diagram) */}
          <div
            className={`flex flex-col justify-between gap-3 rounded-xl border p-4 lg:col-span-5 ${
              readyForReassessment
                ? 'border-emerald-500/40 bg-emerald-500/5'
                : 'border-[var(--border)] bg-[var(--background)]'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--text)]">Ready for Reassessment?</span>
                <Badge variant={readyForReassessment ? 'success' : 'warning'} size="sm">
                  {readyForReassessment ? 'Ready' : 'Keep Learning'}
                </Badge>
              </div>
              <p className="text-xs text-[var(--textSecondary)]">
                {readyForReassessment
                  ? 'You have completed enough of your plan. Take an assessment to measure your improvement.'
                  : overallProgress.total > 0
                    ? `Complete more notes and practice tasks (target ${READINESS_THRESHOLD}%+), or test yourself anytime.`
                    : 'Start your learning plan or practice tasks to evaluate and improve your skills.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {plan && access.learnEnabled && (
                <Button size="sm" leftIcon={<Trophy size={14} />} onClick={openFinalTest}>
                  Take Assessment
                </Button>
              )}
              {!plan && access.learnEnabled && (
                <Button size="sm" leftIcon={<BookOpen size={14} />} onClick={() => navigate(ROUTES.CANDIDATE.LEARN)}>
                  Open Learning Plan
                </Button>
              )}
              {access.careerEnabled && (
                <Button
                  size="sm"
                  variant={plan && access.learnEnabled ? 'outline' : 'primary'}
                  leftIcon={<RefreshCw size={14} />}
                  onClick={() =>
                    navigate(
                      selectedJob
                        ? ROUTES.CANDIDATE.careerForJob(selectedJob)
                        : ROUTES.CANDIDATE.CAREER,
                    )
                  }
                >
                  Open Career
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                rightIcon={<ArrowRight size={14} />}
                onClick={() => navigate(ROUTES.CANDIDATE.RESULTS)}
              >
                Results
              </Button>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-[var(--border)] pb-2">
          {tabs.map((t) => {
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-[var(--primary)] text-white shadow-sm'
                    : 'border border-[var(--border)] bg-[var(--background)] text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)] hover:text-[var(--text)]'
                }`}
              >
                {t.icon}
                {t.label}
                {typeof t.count === 'number' && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      active ? 'bg-white/20 text-white' : 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {loadingJob ? (
          <div className="flex justify-center py-8" role="status" aria-label="Loading roadmap">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
          </div>
        ) : (
          <>
            {/* TAB 1: Learning Plans (Completed & Pending Status) */}
            {activeTab === 'plans' && (
              <div className="space-y-3">
                {topics.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center">
                    <BookOpen className="mx-auto h-8 w-8 text-[var(--textTertiary)]" />
                    <p className="mt-2 text-sm font-semibold text-[var(--text)]">
                      {dashboard.jobs.length > 0
                        ? 'Your personalized learning roadmap is ready to build'
                        : 'Start with Job-Ready Skills'}
                    </p>
                    <p className="mt-1 text-xs text-[var(--textSecondary)]">
                      {dashboard.jobs.length > 0
                        ? 'Open your interview roadmap to generate topics from your released results.'
                        : 'No released interview results yet — practice core skills right away in Learn.'}
                    </p>
                    <Button
                      size="sm"
                      className="mt-3"
                      onClick={() =>
                        dashboard.jobs.length > 0 ? openRoadmapTopic() : navigate(ROUTES.CANDIDATE.LEARN)
                      }
                    >
                      {dashboard.jobs.length > 0 ? 'Build / Open Roadmap' : 'Explore Learn'}
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        {([
                          { key: 'ALL', label: `All (${topics.length})` },
                          { key: 'PENDING', label: `Pending (${pendingTopics.length})` },
                          { key: 'COMPLETED', label: `Completed (${completedTopics.length})` },
                        ] as const).map((f) => (
                          <button
                            key={f.key}
                            type="button"
                            onClick={() => setStatusFilter(f.key)}
                            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                              statusFilter === f.key
                                ? 'bg-[var(--primary)]/15 font-semibold text-[var(--primary)]'
                                : 'text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)]'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        rightIcon={<ArrowRight size={14} />}
                        onClick={() => openRoadmapTopic()}
                      >
                        Full Roadmap
                      </Button>
                    </div>

                    <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                      {filteredTopics.map((topic) => {
                        const st = STATUS_META[topic.status] ?? STATUS_META.NOT_STARTED;
                        return (
                          <div
                            key={topic.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-[var(--text)]">{topic.title}</span>
                                <Badge variant="info" size="sm">
                                  {topic.skillName}
                                </Badge>
                                <Badge variant={st.variant} size="sm">
                                  {st.label}
                                </Badge>
                              </div>
                              <p className="mt-0.5 line-clamp-1 text-xs text-[var(--textSecondary)]">
                                {topic.conceptSummary || topic.objectives[0]}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant={topic.status === 'COMPLETED' ? 'outline' : 'primary'}
                              onClick={() => navigateToSelectedModule(topic.id)}
                            >
                              {topic.status === 'COMPLETED' ? 'Review' : 'Start'}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* TAB 2: Learning Materials & Notes */}
            {activeTab === 'materials' && (
              <div className="space-y-4">
                {topics.length > 0 && (
                  <div className="grid max-h-64 grid-cols-1 gap-2.5 overflow-y-auto pr-1 md:grid-cols-2">
                    {topics.map((topic) => (
                      <div
                        key={topic.id}
                        className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-sm font-semibold text-[var(--text)]">{topic.title}</span>
                            <Badge variant={topic.lessonReady ? 'success' : 'info'} size="sm">
                              {topic.lessonReady ? 'Notes Ready' : 'Generate Lesson'}
                            </Badge>
                          </div>
                          <p className="text-[11px] font-medium text-[var(--primary)]">
                            {topic.skillName} · ~{topic.estimatedMinutes} min
                          </p>
                          <p className="line-clamp-2 text-xs text-[var(--textSecondary)]">
                            {topic.conceptSummary || topic.objectives.slice(0, 2).join(' · ')}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          leftIcon={<BookOpen size={13} />}
                          onClick={() => openRoadmapTopic(topic.id)}
                        >
                          Open Material
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Saved Candidate Notes */}
                {dashboard.recentNotes && dashboard.recentNotes.length > 0 && (
                  <div className="space-y-2 border-t border-[var(--border)] pt-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                      Your Saved Notes ({dashboard.notesCount})
                    </h4>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {dashboard.recentNotes.slice(0, 4).map((note) => (
                        <button
                          key={note.topicId}
                          type="button"
                          onClick={() => openRoadmapTopic(note.topicId)}
                          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-left transition hover:border-[var(--primary)]"
                        >
                          <p className="text-xs font-semibold text-[var(--text)]">{note.topicTitle}</p>
                          <p className="mt-1 line-clamp-2 text-xs text-[var(--textSecondary)]">{note.content}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {topics.length === 0 && (!dashboard.recentNotes || dashboard.recentNotes.length === 0) && (
                  <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center">
                    <FileText className="mx-auto h-8 w-8 text-[var(--textTertiary)]" />
                    <p className="mt-2 text-sm font-medium text-[var(--text)]">No topic materials loaded yet</p>
                    <Button
                      size="sm"
                      className="mt-3"
                      variant="outline"
                      onClick={() => navigate(ROUTES.CANDIDATE.LEARN_SKILLS)}
                    >
                      Browse Job-Ready Tutorials
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: Assigned Practice Tasks */}
            {activeTab === 'tasks' && (
              <div className="space-y-3">
                {/* Up-Next Practice Hub task */}
                {practiceHub?.upNext && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--primary)]/30 bg-[var(--primary)]/5 p-3.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="info" size="sm">
                          Up Next · {practiceHub.upNext.kind ?? 'Practice'}
                        </Badge>
                        <span className="text-sm font-semibold text-[var(--text)]">
                          {practiceHub.upNext.itemTitle || practiceHub.upNext.topicTitle}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--textSecondary)]">
                        {practiceHub.upNext.subjectTitle} → {practiceHub.upNext.topicTitle}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      leftIcon={<Play size={13} />}
                      onClick={() =>
                        navigate(
                          ROUTES.CANDIDATE.learnSkills(
                            practiceHub.upNext!.subjectKey,
                            practiceHub.upNext!.topicKey,
                          ),
                        )
                      }
                    >
                      Practice Now
                    </Button>
                  </div>
                )}

                {practiceTasks.length > 0 ? (
                  <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                    {practiceTasks.map((task) => (
                      <div
                        key={task.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[var(--text)]">{task.title}</span>
                            <Badge variant="default" size="sm">
                              {task.skillName}
                            </Badge>
                            <Badge variant={task.completed ? 'success' : 'warning'} size="sm">
                              {task.completed ? `Passed ${task.score}%` : task.kind}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--textSecondary)]">
                            ~{task.estimatedMinutes} min practice &amp; topic assessment
                          </p>
                        </div>
                        <Button size="sm" variant="outline" onClick={task.onOpen}>
                          {task.completed ? 'Retake' : 'Start Task'}
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  !practiceHub?.upNext && (
                    <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center">
                      <ClipboardCheck className="mx-auto h-8 w-8 text-[var(--textTertiary)]" />
                      <p className="mt-2 text-sm font-medium text-[var(--text)]">No roadmap tasks assigned yet</p>
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-3"
                        onClick={() => navigate(ROUTES.CANDIDATE.LEARN_SKILLS)}
                      >
                        Open Practice Hub
                      </Button>
                    </div>
                  )
                )}
              </div>
            )}

            {/* TAB 4: Individual Skill Progress */}
            {activeTab === 'skills' && (
              <div className="space-y-3">
                {skillProgress.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-xs text-[var(--textSecondary)]">
                    Individual skill progress will appear once your learning roadmap or released results are available.
                  </p>
                ) : (
                  <div className="grid max-h-72 grid-cols-1 gap-3 overflow-y-auto pr-1 md:grid-cols-2">
                    {skillProgress.map((sk) => (
                      <div
                        key={sk.skillName}
                        className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[var(--text)]">{sk.skillName}</span>
                          <span className="text-xs font-bold text-[var(--primary)]">
                            {sk.total > 0 ? `${sk.completed}/${sk.total} (${sk.percent}%)` : 'Gap Identified'}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--border)]/70">
                          <div
                            className={`h-full rounded-full transition-all ${
                              sk.percent >= 100
                                ? 'bg-[var(--success)]'
                                : sk.percent >= 40
                                  ? 'bg-[var(--primary)]'
                                  : 'bg-[var(--warning)]'
                            }`}
                            style={{ width: `${sk.percent}%` }}
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--textSecondary)]">
                          <div className="flex flex-wrap gap-3">
                            {sk.baselineScore != null && <span>Baseline: {sk.baselineScore}%</span>}
                            {sk.avgTestScore != null && <span>Latest test: {sk.avgTestScore}%</span>}
                          </div>
                          {sk.firstPendingTopicId && (
                            <button
                              type="button"
                              onClick={() => openRoadmapTopic(sk.firstPendingTopicId!)}
                              className="font-semibold text-[var(--primary)] hover:underline"
                            >
                              Continue →
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
