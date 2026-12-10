import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  CheckCircle2,
  Circle,
  CircleDot,
  Home,
  LayoutDashboard,
  Loader2,
  ArrowRight,
  BookMarked,
  Lock,
  Map as MapIcon,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ROUTES } from '@/config/routes';
import { SkillGapOverview } from '@/components/learning/SkillGapOverview';
import { JobReadySkills } from '@/components/learning/JobReadySkills';
import { LessonViewer } from '@/components/learning/LessonViewer';
import { LearningChatbot } from '@/components/learning/TutorChat';
import { FinalTestPanel } from '@/components/learning/FinalTestPanel';
import { LockedModule } from '@/components/learning/LockedModule';
import { BackBar } from '@/components/learning/BackBar';
import { RoadmapPlan } from '@/components/learning/RoadmapPlan';
import { orderSkills } from '@/utils/learning-order';
import { GrowPlanPanel } from '@/components/learning/GrowPlanPanel';
import { CareerPlanPanel } from '@/components/learning/CareerPlanPanel';
import { prefetchCached, useCachedLoad } from '@/hooks/useCachedLoad';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { SkillLink } from '@/types/practice.types';
import {
  type LearningModuleTab,
  type LearningPlan,
  type LearningTopic,
  type SkillGapReport,
  type TopicProgressStatus,
} from '@/types/learning.types';

/** Heading and line under it for each module the sidebar opens. */
const MODULE_HEADER: Record<LearningModuleTab, { title: string; text: string }> = {
  learn: {
    title: 'Learning',
    text: 'Learn every skill companies hire freshers on: read, run the code, practise, and see where to improve.',
  },
  grow: {
    title: 'Grow',
    text: 'Your AI Professor coaches you through your roadmap topics, one session at a time.',
  },
  career: {
    title: 'Career',
    text: 'Your job readiness, a reassessment to measure progress, and support from our team.',
  },
};

interface JobData {
  plan: LearningPlan | null;
  report: SkillGapReport | null;
}

/**
 * The candidate's learning space (the Learn plan).
 *
 * Business flow:
 * 1. Two sections, chosen with the tabs and kept in ?section:
 *    - "Job-ready skills" (default, works for freshers with no results): every
 *      skill fresher hiring tests, the one area to improve most, and each skill as
 *      a W3Schools-style tutorial with runnable examples and practice (JobReadySkills).
 *    - "My interview roadmap": lessons built from the candidate's released results
 *      for one job (?jobPrefix), with a test per topic and a final test.
 * 2. Speed: every screen is served from an in-memory cache first and refreshed in
 *    the background (useCachedLoad), so moving around never blanks the page; a
 *    spinner shows only for a screen never opened before.
 * 3. The server enforces the Learn plan regardless of what the page shows.
 * 4. The AI chatbot sits in the corner: topic tutor in a lesson, results assistant elsewhere.
 * 5. Grow (AI Professor) and Career (readiness, reassessment, support) open from the
 *    sidebar as their own pages (initialPlan), each behind its own admin switch.
 */
export function LearnPage({ initialPlan = 'learn' }: { initialPlan?: LearningModuleTab }) {
  const module = initialPlan;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedJob = searchParams.get('jobPrefix');
  const topicId = searchParams.get('topic');
  const showFinal = searchParams.get('view') === 'final';
  const learnSection: LearnSection =
    searchParams.get('section') === 'roadmap' || topicId || showFinal ? 'roadmap' : 'skills';

  // 1. Who am I, what can I use, which jobs have results.
  const dash = useCachedLoad('learn:dashboard', learningService.getDashboard);
  // The skill map is requested together with the dashboard, not after it.
  useEffect(() => {
    if (learnSection === 'skills') prefetchCached('practice:hub', learningService.practice.getHub, 5_000);
    // only on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dashboard = dash.data;
  const access = dashboard?.access;
  const jobs = useMemo(() => dashboard?.jobs ?? [], [dashboard]);
  const jobPrefix = useMemo(() => {
    if (requestedJob && jobs.some((j) => j.jobPrefix === requestedJob)) return requestedJob;
    return jobs[0]?.jobPrefix ?? null;
  }, [jobs, requestedJob]);
  const learnOn = Boolean(access?.learnEnabled);
  const growOn = Boolean(access?.growEnabled);
  const careerOn = Boolean(access?.careerEnabled);
  // Learn needs the roadmap only in its roadmap tab; Grow always coaches on the roadmap's topics.
  const needJob = module === 'learn' ? learnOn && learnSection === 'roadmap' : module === 'grow' && growOn;

  // 2. The roadmap and its evidence, loaded only once the roadmap is opened.
  const job = useCachedLoad<JobData>(needJob && jobPrefix ? `learn:job:${jobPrefix}` : null, async () => {
    const [plan, report] = await Promise.all([
      learningService.getPlan(jobPrefix!),
      learningService.getSkillGaps(jobPrefix!),
    ]);
    return { plan, report };
  });
  const plan = job.data?.plan ?? null;
  const report = job.data?.report ?? null;
  const { data: jobData, setData: setJobData } = job;

  const generate = async (regenerate: boolean) => {
    if (!jobPrefix) return;
    try {
      const next = await learningService.generatePlan(jobPrefix, regenerate);
      setJobData({ plan: next, report });
      void dash.reload();
    } catch (err) {
      throw new Error(errorText(err, 'Could not build your plan. Please try again.'));
    }
  };

  /** Mirrors a topic's status change (and a just-passed test score) into the roadmap without refetching. */
  const onStatusChange = useCallback(
    (id: string, status: TopicProgressStatus, testScore?: number) => {
      const p = jobData?.plan;
      if (!p) return;
      const topics = p.topics.map((t) =>
        t.id === id
          ? {
              ...t,
              status,
              testScore: testScore != null ? Math.max(testScore, t.testScore ?? 0) : t.testScore,
            }
          : t,
      );
      const done = topics.filter((t) => t.status === 'COMPLETED').length;
      setJobData({
        ...jobData,
        plan: {
          ...p,
          topics,
          progress: {
            topicsTotal: topics.length,
            topicsCompleted: done,
            topicsInProgress: topics.filter((t) => t.status === 'IN_PROGRESS').length,
            percentComplete: topics.length ? Math.round((done * 100) / topics.length) : 0,
          },
        },
      });
    },
    [jobData, setJobData],
  );

  const selectedTopic = plan?.topics.find((t) => t.id === topicId) ?? null;
  // The W3-style subject bar: the open topic's skill, or the one picked in ?skill, or Home (null).
  const activeSkill = selectedTopic?.skillName ?? (showFinal ? null : searchParams.get('skill'));

  const openSection = (section: LearnSection) => {
    const next = new URLSearchParams();
    if (jobPrefix && section === 'roadmap') next.set('jobPrefix', jobPrefix);
    next.set('section', section);
    setSearchParams(next);
  };

  /** Opens a topic (or Home with null), clearing the other views, like a chapter link. */
  const openTopic = (id: string | null) => {
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    next.delete('skill');
    next.set('section', 'roadmap');
    if (id) next.set('topic', id);
    else next.delete('topic');
    setSearchParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** A subject tab opens that skill's first topic, the way W3Schools opens a tutorial's home page. */
  const openSkill = (skill: string | null) => {
    const first = skill ? plan?.topics.find((t) => t.skillName === skill) : undefined;
    openTopic(first?.id ?? null);
  };

  const openFinal = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('topic');
    next.delete('skill');
    next.set('section', 'roadmap');
    next.set('view', 'final');
    setSearchParams(next);
  };

  if (!dashboard) {
    return dash.error ? (
      <EmptyState
        icon={<BookOpen size={48} />}
        title="Learning is unavailable right now"
        description={errorText(dash.error, 'Please try again in a moment.')}
        action={{ label: 'Retry', onClick: () => void dash.reload() }}
      />
    ) : (
      <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Loading learning">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold text-[var(--text)]">{MODULE_HEADER[module].title}</h1>
        <p className="text-sm text-[var(--textSecondary)]">{MODULE_HEADER[module].text}</p>
      </div>

      {module !== 'learn' ? (
        <PlanModule
          module={module}
          enabled={module === 'grow' ? growOn : careerOn}
          careerOn={careerOn}
          jobs={jobs}
          jobPrefix={jobPrefix}
          onJob={(prefix) => setSearchParams(new URLSearchParams({ jobPrefix: prefix }))}
          job={job}
          onGenerate={generate}
        />
      ) : !learnOn ? (
        <LockedModule requiredTier="LEARN" />
      ) : (
        <>
          <LearnSections section={learnSection} onChange={openSection} hasResults={jobs.length > 0} />

          {learnSection === 'skills' ? (
            <JobReadySkills />
          ) : jobs.length === 0 ? (
            <EmptyState
              icon={<Sparkles size={48} />}
              title="Your interview roadmap starts with your results"
              description="Once an assessment or interview of yours has been scored and released, lessons on exactly the skills you missed appear here. Until then, use Job-ready skills."
              action={{
                label: 'View my results',
                onClick: () => navigate(ROUTES.CANDIDATE.RESULTS),
              }}
            />
          ) : !job.data ? (
            job.error ? (
              <div className="rounded-lg border border-[var(--error)] p-3 text-sm text-[var(--error)]" role="alert">
                {errorText(job.error, 'Could not load your learning plan.')}{' '}
                <button type="button" className="underline" onClick={() => void job.reload()}>
                  Retry
                </button>
              </div>
            ) : (
              <div className="flex justify-center py-16" role="status" aria-label="Loading plan">
                <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
              </div>
            )
          ) : (
            <Roadmap
              jobs={jobs}
              jobPrefix={jobPrefix!}
              onJob={(prefix) =>
                setSearchParams(
                  new URLSearchParams({
                    jobPrefix: prefix,
                    section: 'roadmap',
                  }),
                )
              }
              plan={plan}
              report={report}
              dashboard={dashboard}
              selectedTopic={selectedTopic}
              activeSkill={activeSkill}
              showFinal={showFinal}
              onGenerate={generate}
              openTopic={openTopic}
              openSkill={openSkill}
              openFinal={openFinal}
              onStatusChange={onStatusChange}
            />
          )}
        </>
      )}

      {/* The AI chatbot in the corner: topic tutor in an open lesson, results assistant elsewhere. */}
      {jobPrefix && (
        <LearningChatbot
          jobPrefix={jobPrefix}
          jobTitle={jobs.find((j) => j.jobPrefix === jobPrefix)?.jobTitle}
          topic={module === 'learn' && !showFinal ? selectedTopic : null}
          tutorAvailable={learnOn}
        />
      )}
    </div>
  );
}

/**
 * Grow and Career, opened from the sidebar. Both work on one job with released
 * results; Grow coaches on that job's roadmap, so it offers to build it first.
 */
function PlanModule({
  module,
  enabled,
  careerOn,
  jobs,
  jobPrefix,
  onJob,
  job,
  onGenerate,
}: {
  module: 'grow' | 'career';
  enabled: boolean;
  careerOn: boolean;
  jobs: { jobPrefix: string; jobTitle: string }[];
  jobPrefix: string | null;
  onJob: (prefix: string) => void;
  job: ReturnType<typeof useCachedLoad<JobData>>;
  onGenerate: (regenerate: boolean) => Promise<void>;
}) {
  const navigate = useNavigate();
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!enabled) return <LockedModule requiredTier={module === 'grow' ? 'GROW' : 'CAREER'} />;
  if (jobs.length === 0 || !jobPrefix) {
    return (
      <EmptyState
        icon={<Sparkles size={48} />}
        title={module === 'grow' ? 'Grow starts with your results' : 'Career starts with your results'}
        description="Once an assessment or interview of yours has been scored and released, this plan works on the skills it measured."
        action={{
          label: 'View my results',
          onClick: () => navigate(ROUTES.CANDIDATE.RESULTS),
        }}
      />
    );
  }

  const picker =
    jobs.length > 1 ? (
      <div className="flex justify-end">
        <select
          aria-label="Job"
          value={jobPrefix}
          onChange={(e) => onJob(e.target.value)}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
        >
          {jobs.map((j) => (
            <option key={j.jobPrefix} value={j.jobPrefix}>
              {j.jobTitle}
            </option>
          ))}
        </select>
      </div>
    ) : null;

  if (module === 'career') {
    return (
      <div className="space-y-4">
        {picker}
        <CareerPlanPanel
          jobPrefix={jobPrefix}
          onSwitchToGrow={() => navigate(ROUTES.CANDIDATE.growForJob(jobPrefix))}
        />
      </div>
    );
  }

  if (!job.data) {
    return job.error ? (
      <div className="rounded-lg border border-[var(--error)] p-3 text-sm text-[var(--error)]" role="alert">
        {errorText(job.error, 'Could not load your roadmap.')}{' '}
        <button type="button" className="underline" onClick={() => void job.reload()}>
          Retry
        </button>
      </div>
    ) : (
      <div className="flex justify-center py-16" role="status" aria-label="Loading plan">
        <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  const build = async () => {
    setBuilding(true);
    setError(null);
    try {
      await onGenerate(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build your roadmap. Please try again.');
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div className="space-y-4">
      {picker}
      {error && (
        <div className="rounded-lg border border-[var(--error)] p-3 text-sm text-[var(--error)]" role="alert">
          {error}
        </div>
      )}
      {job.data.plan ? (
        <GrowPlanPanel
          plan={job.data.plan}
          onSwitchToCareer={careerOn ? () => navigate(ROUTES.CANDIDATE.careerForJob(jobPrefix)) : undefined}
        />
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <Sparkles className="h-10 w-10 text-[var(--primary)]" />
            <h2 className="text-lg font-semibold text-[var(--text)]">Build your roadmap first</h2>
            <p className="max-w-md text-sm text-[var(--textSecondary)]">
              The AI Professor coaches you on the topics in your roadmap, which is built from your released results.
            </p>
            <Button isLoading={building} leftIcon={<Sparkles size={16} />} onClick={build}>
              Build my roadmap
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** "My interview roadmap": the plan built from released results for one job. */
function Roadmap({
  jobs,
  jobPrefix,
  onJob,
  plan,
  report,
  dashboard,
  selectedTopic,
  activeSkill,
  showFinal,
  onGenerate,
  openTopic,
  openSkill,
  openFinal,
  onStatusChange,
}: {
  jobs: { jobPrefix: string; jobTitle: string }[];
  jobPrefix: string;
  onJob: (prefix: string) => void;
  plan: LearningPlan | null;
  report: SkillGapReport | null;
  dashboard: Parameters<typeof SkillGapOverview>[0]['dashboard'];
  selectedTopic: LearningTopic | null;
  activeSkill: string | null;
  showFinal: boolean;
  onGenerate: (regenerate: boolean) => Promise<void>;
  openTopic: (id: string | null) => void;
  openSkill: (skill: string | null) => void;
  openFinal: () => void;
  onStatusChange: (id: string, status: TopicProgressStatus, testScore?: number) => void;
}) {
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Each weak skill's tutorial in Job-ready skills and the chapters to cover most (optional: the roadmap works without it).
  const skillTopics = useMemo(() => {
    const map = new Map<string, string[]>();
    plan?.topics.forEach((t) => map.set(t.skillName, [...(map.get(t.skillName) ?? []), t.title]));
    return Array.from(map.entries()).map(([skillName, topics]) => ({
      skillName,
      topics,
    }));
  }, [plan]);
  const { data: links } = useCachedLoad<SkillLink[]>(
    plan && skillTopics.length ? `practice:links:${jobPrefix}:${skillTopics.map((s) => s.skillName).join('|')}` : null,
    () => learningService.practice.skillLinks(skillTopics),
  );
  const lessonLink = selectedTopic ? links?.find((l) => l.skillName === selectedTopic.skillName) : undefined;
  // Technical skills first, soft skills (communication…) last; the same order everywhere on the roadmap.
  const skillOrder = useMemo(() => (plan ? orderSkills(plan.topics, report?.gaps) : []), [plan, report]);

  const build = async (regenerate: boolean) => {
    setBuilding(true);
    setError(null);
    try {
      await onGenerate(regenerate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build your plan. Please try again.');
    } finally {
      setBuilding(false);
    }
  };

  const jobPicker =
    jobs.length > 1 ? (
      <select
        aria-label="Job"
        value={jobPrefix}
        onChange={(e) => onJob(e.target.value)}
        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
      >
        {jobs.map((j) => (
          <option key={j.jobPrefix} value={j.jobPrefix}>
            {j.jobTitle}
          </option>
        ))}
      </select>
    ) : null;

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-lg border border-[var(--error)] p-3 text-sm text-[var(--error)]" role="alert">
          {error}
        </div>
      )}
      {!plan ? (
        <div className="space-y-6">
          {jobPicker && <div className="flex justify-end">{jobPicker}</div>}
          <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-600 p-6 text-white shadow-lg sm:p-8">
            <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10" />
            <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.2em] text-emerald-100">
                  <Sparkles size={14} /> Your personal upskill roadmap
                </p>
                <h2 className="mt-1 text-2xl font-black sm:text-3xl">
                  Turn your interview gaps into a plan to get hired
                </h2>
                <p className="mt-2 text-sm text-emerald-50">
                  Your results show {report?.gaps.filter((g) => g.status !== 'NOT_ASSESSED').length ?? 0} skill(s) to
                  improve. In one click we build your roadmap:
                </p>
                <ul className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
                  {[
                    'Where you are in each skill',
                    'What to learn, Basics → Advanced',
                    'Lessons, practice and tests, week by week',
                  ].map((t) => (
                    <li key={t} className="flex items-start gap-2 rounded-xl bg-white/15 px-3 py-2">
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> {t}
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                disabled={building}
                onClick={() => build(false)}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-white px-6 py-4 font-bold text-emerald-700 shadow-md transition hover:-translate-y-0.5 hover:shadow-lg disabled:opacity-70"
              >
                {building ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
                {building ? 'Building your roadmap…' : 'Build my roadmap'}
              </button>
            </div>
          </section>
          <SkillGapOverview report={report} dashboard={dashboard} plan={null} />
        </div>
      ) : !showFinal && !selectedTopic ? (
        // The overview: the full-width journey. The subject bar and chapter menu appear inside a lesson.
        <div className="space-y-6">
          {(jobPicker || plan.outdated) && (
            <div className="flex flex-wrap items-center justify-end gap-3">
              {plan.outdated && (
                <div className="flex flex-1 flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  You have newer results. Update the roadmap to match them.
                  <Button
                    size="sm"
                    variant="outline"
                    isLoading={building}
                    leftIcon={<RefreshCw size={12} />}
                    onClick={() => build(true)}
                  >
                    Update roadmap
                  </Button>
                </div>
              )}
              {jobPicker}
            </div>
          )}
          <RoadmapPlan plan={plan} report={report} links={links} onOpenTopic={openTopic} onFinal={openFinal} />
          <details className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            <summary className="cursor-pointer list-none px-5 py-4 font-semibold text-[var(--text)]">
              See the evidence from your interview
              <span className="ml-2 text-sm font-normal text-[var(--textSecondary)]">
                strengths, gaps and the answers they came from
              </span>
            </summary>
            <div className="border-t border-[var(--border)] p-5">
              <SkillGapOverview report={report} dashboard={dashboard} plan={plan} />
            </div>
          </details>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="min-w-0 flex-1">
              <SkillBar
                skills={skillOrder}
                active={activeSkill}
                finalActive={showFinal}
                onHome={() => openSkill(null)}
                onSkill={openSkill}
                onFinal={openFinal}
              />
            </div>
            {jobPicker}
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
            <TopicNav
              plan={plan}
              skill={activeSkill}
              selectedId={selectedTopic?.id ?? null}
              finalActive={showFinal}
              onSelect={openTopic}
              onFinal={openFinal}
              onRebuild={() => build(true)}
              rebuilding={building}
              order={skillOrder}
            />
            <main className="min-w-0 space-y-4">
              {(showFinal || selectedTopic) && (
                <BackBar
                  label="Back to roadmap"
                  onBack={() => openTopic(null)}
                  trail={[
                    { label: 'My roadmap', onClick: () => openTopic(null) },
                    ...(selectedTopic
                      ? [
                          { label: selectedTopic.skillName, onClick: () => openSkill(selectedTopic.skillName) },
                          { label: selectedTopic.title },
                        ]
                      : [{ label: 'Final test' }]),
                  ]}
                />
              )}
              {showFinal ? (
                <FinalTestPanel plan={plan} onOpenTopic={openTopic} />
              ) : selectedTopic ? (
                <div className="space-y-4">
                  {lessonLink && <TutorialBanner link={lessonLink} topicTitle={selectedTopic.title} />}
                  <LessonViewer
                    key={selectedTopic.id}
                    topic={selectedTopic}
                    onNavigate={openTopic}
                    onStatusChange={onStatusChange}
                  />
                </div>
              ) : null}
            </main>
          </div>
        </>
      )}
    </div>
  );
}

type LearnSection = 'skills' | 'roadmap';

/**
 * Learn's two sections as the page's main tabs. Job-ready skills works for
 * everyone, freshers included; the interview roadmap needs released results.
 */
function LearnSections({
  section,
  onChange,
  hasResults,
}: {
  section: LearnSection;
  onChange: (s: LearnSection) => void;
  hasResults: boolean;
}) {
  const tabs: {
    key: LearnSection;
    label: string;
    hint: string;
    icon: ReactElement;
  }[] = [
    {
      key: 'skills',
      label: 'Job-ready skills',
      hint: 'Tutorials + practice, Basic → Advanced',
      icon: <Target size={16} />,
    },
    {
      key: 'roadmap',
      label: 'My interview roadmap',
      hint: hasResults ? 'Lessons on the skills you missed' : 'Opens once your results are released',
      icon: <MapIcon size={16} />,
    },
  ];
  return (
    <div
      className="flex gap-1 overflow-x-auto border-b border-[var(--border)]"
      role="tablist"
      aria-label="Learn sections"
    >
      {tabs.map((t) => {
        const active = section === t.key;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.key)}
            className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-left transition ${
              active
                ? 'border-[var(--primary)] text-[var(--primary)]'
                : 'border-transparent text-[var(--textSecondary)] hover:text-[var(--text)]'
            }`}
          >
            {t.icon}
            <span>
              <span className="block text-sm font-semibold">{t.label}</span>
              <span className="hidden text-xs font-normal text-[var(--textSecondary)] sm:block">{t.hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The W3Schools-style subject bar: a dark strip with Home, one tab per skill in
 * the plan, and the final test at the end.
 */
function SkillBar({
  skills,
  active,
  finalActive,
  onHome,
  onSkill,
  onFinal,
}: {
  skills: string[];
  active: string | null;
  finalActive: boolean;
  onHome: () => void;
  onSkill: (skill: string) => void;
  onFinal: () => void;
}) {
  const tab = (selected: boolean) =>
    `whitespace-nowrap px-4 py-2.5 text-sm font-semibold uppercase tracking-wide transition ${
      selected ? 'bg-[var(--primary)] text-white' : 'text-white/85 hover:bg-white/10 hover:text-white'
    }`;
  return (
    <nav aria-label="Subjects" className="flex overflow-x-auto rounded-xl bg-[#282A35] shadow-sm">
      <button type="button" className={tab(!active && !finalActive)} onClick={onHome}>
        <span className="inline-flex items-center gap-1.5">
          <Home size={14} /> Home
        </span>
      </button>
      {skills.map((s) => (
        <button key={s} type="button" className={tab(active === s)} onClick={() => onSkill(s)}>
          {s}
        </button>
      ))}
      <button type="button" className={`${tab(finalActive)} ml-auto`} onClick={onFinal}>
        <span className="inline-flex items-center gap-1.5">
          <Trophy size={14} /> Final test
        </span>
      </button>
    </nav>
  );
}

const STATUS_ICON: Record<TopicProgressStatus, ReactElement> = {
  COMPLETED: <CheckCircle2 size={14} className="text-[var(--success)]" />,
  IN_PROGRESS: <CircleDot size={14} className="text-[var(--primary)]" />,
  NOT_STARTED: <Circle size={14} className="text-[var(--textTertiary)]" />,
};

/**
 * The W3Schools-style left menu. With a subject chosen it lists only that
 * skill's chapters under "<SKILL> TUTORIAL"; on Home it shows the whole roadmap
 * grouped by skill, in study order.
 */
function TopicNav({
  plan,
  skill,
  selectedId,
  finalActive,
  onSelect,
  onFinal,
  onRebuild,
  rebuilding,
  order,
}: {
  plan: LearningPlan;
  order: string[];
  skill: string | null;
  selectedId: string | null;
  finalActive: boolean;
  onSelect: (id: string | null) => void;
  onFinal: () => void;
  onRebuild: () => void;
  rebuilding: boolean;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, LearningTopic[]>();
    plan.topics
      .filter((t) => !skill || t.skillName === skill)
      .forEach((t) => map.set(t.skillName, [...(map.get(t.skillName) ?? []), t]));
    return Array.from(map.entries()).sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
  }, [plan.topics, skill, order]);

  return (
    <aside className="lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
      <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="border-b border-[var(--border)] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">Your roadmap</p>
          <p className="mt-1 text-sm font-semibold text-[var(--text)]">{plan.jobTitle ?? plan.jobPrefix}</p>
          <p className="mt-1 text-xs text-[var(--textSecondary)]">
            {plan.progress.topicsCompleted}/{plan.progress.topicsTotal} topics · {plan.progress.percentComplete}%
          </p>
        </div>

        {plan.outdated && (
          <div className="space-y-2 border-b border-[var(--border)] bg-[var(--surfaceHover)] p-3">
            <p className="text-xs text-[var(--text)]">You have newer results. Update the plan to match them.</p>
            <Button
              size="sm"
              variant="outline"
              isLoading={rebuilding}
              leftIcon={<RefreshCw size={12} />}
              onClick={onRebuild}
            >
              Update plan
            </Button>
          </div>
        )}

        <nav className="p-2" aria-label="Topics">
          <button
            type="button"
            onClick={() => onSelect(null)}
            className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${
              selectedId === null && !finalActive
                ? 'bg-[var(--primary)] font-medium text-white'
                : 'text-[var(--text)] hover:bg-[var(--surfaceHover)]'
            }`}
          >
            <LayoutDashboard size={14} /> Overview & skill gaps
          </button>
          {groups.map(([groupSkill, topics]) => (
            <div key={groupSkill} className="mt-3">
              <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                {skill ? `${groupSkill} tutorial` : groupSkill}
              </p>
              {topics.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelect(t.id)}
                  className={`flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm transition ${
                    selectedId === t.id
                      ? 'bg-[var(--primary)] font-medium text-white'
                      : 'text-[var(--text)] hover:bg-[var(--surfaceHover)]'
                  }`}
                >
                  <span className="mt-0.5">{STATUS_ICON[t.status]}</span>
                  <span className="flex-1">
                    {t.title}
                    {t.programStage && (
                      <span
                        className={`block text-[10px] uppercase tracking-wide ${
                          selectedId === t.id ? 'text-white/80' : 'text-[var(--textTertiary)]'
                        }`}
                      >
                        {t.programStage.toLowerCase()}
                      </span>
                    )}
                  </span>
                  {t.testScore != null && (
                    <span
                      className={`mt-0.5 text-xs ${selectedId === t.id ? 'text-white/90' : 'text-[var(--textSecondary)]'}`}
                    >
                      {t.testScore}%
                    </span>
                  )}
                </button>
              ))}
            </div>
          ))}
          <button
            type="button"
            onClick={onFinal}
            className={`mt-3 flex w-full items-center gap-2 rounded-lg border-t border-[var(--border)] px-3 py-2 text-left text-sm ${
              finalActive
                ? 'bg-[var(--primary)] font-medium text-white'
                : 'text-[var(--text)] hover:bg-[var(--surfaceHover)]'
            }`}
          >
            <Trophy size={14} /> Final test
            {plan.progress.topicsCompleted < plan.progress.topicsTotal && <Lock size={12} className="ml-auto" />}
          </button>
          {plan.topics.length === 0 && (
            <p className="px-3 py-2 text-sm text-[var(--textSecondary)]">
              No gaps to study — every skill in your results met the target.
            </p>
          )}
        </nav>
      </div>
    </aside>
  );
}

// ── Learn dashboard ─────────────────────────────────────────────────────────

function TutorialBanner({ link, topicTitle }: { link: SkillLink; topicTitle: string }) {
  const navigate = useNavigate();
  const here = useLocation();
  const from = here.pathname + here.search;
  const chapter =
    link.chapters.find((c) => c.source === 'INTERVIEW' && c.reason.toLowerCase().includes(topicTitle.toLowerCase())) ??
    link.chapters[0];
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-[#04AA6D]/30 bg-[#04AA6D]/5 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <BookMarked size={20} className="mt-0.5 shrink-0 text-[#04AA6D]" />
        <div>
          <p className="text-sm font-semibold text-[var(--text)]">
            Go deeper in the {link.subjectTitle} tutorial
            {chapter ? `: ${chapter.title}` : ''}
          </p>
          <p className="text-xs text-[var(--textSecondary)]">
            Read the full chapter with examples you can run, then practise MCQs{' '}
            {chapter ? 'and coding problems on it.' : 'and coding problems.'}
          </p>
        </div>
      </div>
      <Button
        size="sm"
        rightIcon={<ArrowRight size={14} />}
        onClick={() => navigate(ROUTES.CANDIDATE.learnSkills(link.subjectKey, chapter?.topicKey, from))}
      >
        Open chapter
      </Button>
    </div>
  );
}

function errorText(err: unknown, fallback: string): string {
  return err instanceof LearningServiceError ? err.message : fallback;
}
