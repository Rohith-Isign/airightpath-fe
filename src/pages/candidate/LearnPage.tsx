import { useCallback, useMemo, useState, type ReactElement } from 'react';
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
  MessageSquareWarning,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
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
import { GrowPlanPanel } from '@/components/learning/GrowPlanPanel';
import { CareerPlanPanel } from '@/components/learning/CareerPlanPanel';
import { useCachedLoad } from '@/hooks/useCachedLoad';
import { LearningServiceError, learningService } from '@/services/learning.service';
import { LEVEL_LABEL, type ChapterTip, type SkillLink } from '@/types/practice.types';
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
          <LearnHeader recommended={report?.gaps.filter((g) => g.status !== 'NOT_ASSESSED').length ?? 0} plan={null} />
          <Card>
            <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-[var(--text)]">Build your learning plan</h2>
                <p className="mt-1 text-sm text-[var(--textSecondary)]">
                  We turn the gaps below into a step-by-step roadmap of lessons.
                </p>
              </div>
              <Button isLoading={building} leftIcon={<Sparkles size={16} />} onClick={() => build(false)}>
                Build my plan
              </Button>
            </CardContent>
          </Card>
          <SkillGapOverview report={report} dashboard={dashboard} plan={null} />
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="min-w-0 flex-1">
              <SkillBar
                skills={Array.from(new Set(plan.topics.map((t) => t.skillName)))}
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
              ) : (
                <div className="space-y-6">
                  <LearnHeader recommended={new Set(plan.topics.map((t) => t.skillName)).size} plan={plan} />
                  <UpskillRoadmap plan={plan} report={report} links={links} onStart={openTopic} onFinal={openFinal} />
                  <SkillGapOverview report={report} dashboard={dashboard} plan={plan} />
                </div>
              )}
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
}: {
  plan: LearningPlan;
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
    return Array.from(map.entries());
  }, [plan.topics, skill]);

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

/** "PERSONALIZED LEARNING / Learn & Upskill" with the two headline stats. */
function LearnHeader({ recommended, plan }: { recommended: number; plan: LearningPlan | null }) {
  const stats = [
    { label: 'Recommended Skills', value: String(recommended) },
    {
      label: 'Topics Completed',
      value: plan ? `${plan.progress.topicsCompleted}/${plan.progress.topicsTotal}` : '0/0',
    },
  ];
  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-[#282A35] p-6 text-white sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#04AA6D]">Personalized Learning</p>
        <h2 className="text-2xl font-bold">Learn &amp; Upskill</h2>
        <p className="mt-1 text-sm text-white/70">Lessons on your weak skills, with a test after every topic.</p>
      </div>
      <div className="flex gap-3">
        {stats.map((s) => (
          <div key={s.label} className="min-w-[120px] rounded-xl bg-white/10 px-4 py-3">
            <p className="text-2xl font-bold">{s.value}</p>
            <p className="text-xs text-white/70">{s.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

const PROGRAM_STAGES = ['FOUNDATION', 'INTERMEDIATE', 'ADVANCED'] as const;
const STAGE_NAME: Record<(typeof PROGRAM_STAGES)[number], string> = {
  FOUNDATION: 'Foundation',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
};

type StepState = 'done' | 'active' | 'todo' | 'none';

const average = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

/**
 * One card per weak skill with its six-step upskill program:
 * Foundation → Intermediate → Advanced (the skill's topics by programStage),
 * Practical exercises (the practice tab in each lesson), Skill assessment (every
 * topic test passed) and Reassessment (re-tests on completed topics), with the
 * baseline score from the interview against the current test and re-test scores.
 * All states come from saved progress; nothing is estimated.
 */
function UpskillRoadmap({
  plan,
  report,
  links,
  onStart,
  onFinal,
}: {
  plan: LearningPlan;
  report: SkillGapReport | null;
  links: SkillLink[] | undefined;
  onStart: (topicId: string) => void;
  onFinal: () => void;
}) {
  const skills = useMemo(() => {
    const map = new Map<string, LearningTopic[]>();
    plan.topics.forEach((t) => map.set(t.skillName, [...(map.get(t.skillName) ?? []), t]));
    return Array.from(map.entries());
  }, [plan.topics]);

  if (skills.length === 0) return null;
  const allDone = plan.progress.topicsTotal > 0 && plan.progress.topicsCompleted === plan.progress.topicsTotal;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold text-[var(--text)]">Your Personalized Upskill Roadmap</h3>
        <Button size="sm" variant={allDone ? 'primary' : 'outline'} leftIcon={<Trophy size={14} />} onClick={onFinal}>
          Final test
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {skills.map(([skill, topics]) => {
          const gap = report?.gaps.find((g) => g.skillName.toLowerCase() === skill.toLowerCase());
          const baseline =
            gap?.currentScore ?? average(topics.flatMap((t) => (t.baselineScore != null ? [t.baselineScore] : [])));
          const current = average(topics.flatMap((t) => (t.testScore != null ? [t.testScore] : [])));
          const retest = average(topics.flatMap((t) => (t.retestScore != null ? [t.retestScore] : [])));
          const completed = topics.filter((t) => t.status === 'COMPLETED').length;
          const started = topics.some((t) => t.status !== 'NOT_STARTED');
          const next = topics.find((t) => t.status !== 'COMPLETED') ?? topics[0];

          const stageState = (stage: (typeof PROGRAM_STAGES)[number]): StepState => {
            // Older plans have no stage: their topics count as Foundation.
            const inStage = topics.filter((t) => (t.programStage ?? 'FOUNDATION') === stage);
            if (inStage.length === 0) return 'none';
            if (inStage.every((t) => t.status === 'COMPLETED')) return 'done';
            return inStage.some((t) => t.status !== 'NOT_STARTED') ? 'active' : 'todo';
          };
          const assessed: StepState = completed === topics.length ? 'done' : completed > 0 ? 'active' : 'todo';
          const completedTopics = topics.filter((t) => t.status === 'COMPLETED');
          const reassessed: StepState =
            completedTopics.length > 0 && completedTopics.every((t) => t.retestScore != null)
              ? 'done'
              : completedTopics.some((t) => t.retestScore != null)
                ? 'active'
                : 'todo';

          const steps: { label: string; state: StepState }[] = [
            ...PROGRAM_STAGES.map((s) => ({
              label: STAGE_NAME[s],
              state: stageState(s),
            })),
            {
              label: 'Practical exercises',
              state: assessed === 'done' ? 'done' : started ? 'active' : 'todo',
            },
            { label: 'Skill assessment', state: assessed },
            { label: 'Reassessment', state: reassessed },
          ];

          return (
            <Card key={skill}>
              <CardContent className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-semibold text-[var(--text)]">{skill}</span>
                    {gap && (
                      <Badge
                        variant={gap.priority === 'HIGH' ? 'error' : gap.priority === 'MEDIUM' ? 'warning' : 'info'}
                        size="sm"
                      >
                        {gap.priority.toLowerCase()} priority
                      </Badge>
                    )}
                  </div>
                  <span className="text-xs text-[var(--textSecondary)]">
                    {completed}/{topics.length} topics
                  </span>
                </div>

                <ol className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {steps.map((s, i) => (
                    <li key={s.label} className="flex flex-col items-center gap-1 text-center">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                          s.state === 'done'
                            ? 'bg-[var(--success)] text-white'
                            : s.state === 'active'
                              ? 'bg-[var(--primary)] text-white'
                              : 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]'
                        }`}
                      >
                        {s.state === 'done' ? <CheckCircle2 size={14} /> : i + 1}
                      </span>
                      <span
                        className={`text-[11px] leading-tight ${s.state === 'none' ? 'text-[var(--textTertiary)] line-through' : 'text-[var(--textSecondary)]'}`}
                      >
                        {s.label}
                      </span>
                    </li>
                  ))}
                </ol>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <ScoreBox label="Baseline" value={baseline} />
                  <ScoreBox label="Topic tests" value={current} />
                  <ScoreBox label="Reassessment" value={retest} compare={baseline} />
                </div>

                {(() => {
                  const link = links?.find((l) => l.skillName === skill);
                  return link ? <CoverChapters link={link} /> : null;
                })()}

                <Button className="w-full" onClick={() => onStart(next.id)} leftIcon={<BookOpen size={16} />}>
                  {completed === topics.length ? 'Review & re-test' : started ? 'Continue Learning' : 'Start Learning'}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

const TIP_STYLE: Record<ChapterTip['source'], { label: string; className: string }> = {
  INTERVIEW: {
    label: 'From your interview',
    className: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
  },
  PRACTICE: {
    label: 'Weak in practice',
    className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  },
  NEXT: {
    label: 'Next to study',
    className: 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]',
  },
};

/**
 * "What to cover more" for one weak skill: the matching chapters of its tutorial in
 * Job-ready skills, each with why it is suggested, and a link to the whole tutorial.
 */
function CoverChapters({ link }: { link: SkillLink }) {
  const navigate = useNavigate();
  const here = useLocation();
  const from = here.pathname + here.search;
  if (link.chapters.length === 0) return null;
  return (
    <div className="rounded-xl border border-[#04AA6D]/30 bg-[#04AA6D]/5 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#04AA6D]">
          <BookMarked size={13} /> Cover more in the {link.subjectTitle} tutorial
        </p>
        <span className="text-[11px] text-[var(--textSecondary)]">
          {link.chaptersMastered}/{link.chaptersTotal} chapters mastered
        </span>
      </div>
      <ul className="mt-2 space-y-1">
        {link.chapters.map((c) => (
          <li key={c.topicKey}>
            <button
              type="button"
              onClick={() => navigate(ROUTES.CANDIDATE.learnSkills(link.subjectKey, c.topicKey, from))}
              className="group flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--surface)]"
            >
              {c.mastered ? (
                <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[var(--success)]" />
              ) : c.source === 'NEXT' ? (
                <Circle size={15} className="mt-0.5 shrink-0 text-[var(--textTertiary)]" />
              ) : (
                <MessageSquareWarning size={15} className="mt-0.5 shrink-0 text-rose-500" />
              )}
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-medium text-[var(--text)] group-hover:text-[#04AA6D]">{c.title}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${TIP_STYLE[c.source].className}`}
                  >
                    {TIP_STYLE[c.source].label}
                  </span>
                  <span className="text-[10px] uppercase tracking-wide text-[var(--textTertiary)]">
                    {LEVEL_LABEL[c.level]}
                  </span>
                </span>
                <span className="block text-xs text-[var(--textSecondary)]">{c.reason}</span>
              </span>
              <ArrowRight size={14} className="mt-1 shrink-0 text-[var(--textTertiary)] group-hover:text-[#04AA6D]" />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => navigate(ROUTES.CANDIDATE.learnSkills(link.subjectKey, undefined, from))}
        className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#04AA6D] hover:underline"
      >
        Open the full {link.subjectTitle} tutorial <ArrowRight size={12} />
      </button>
    </div>
  );
}

/** Above a roadmap lesson: the same subject's tutorial chapter, to read in depth with runnable examples. */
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

function ScoreBox({ label, value, compare }: { label: string; value: number | null; compare?: number | null }) {
  const delta = value != null && compare != null ? value - compare : null;
  return (
    <div className="rounded-lg bg-[var(--surfaceHover)] px-2 py-2">
      <p className="text-lg font-bold text-[var(--text)]">{value != null ? `${value}%` : '—'}</p>
      <p className="text-[11px] text-[var(--textSecondary)]">{label}</p>
      {delta != null && (
        <p className={`text-[11px] font-semibold ${delta >= 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'}`}>
          {delta >= 0 ? '+' : ''}
          {delta} vs baseline
        </p>
      )}
    </div>
  );
}

function errorText(err: unknown, fallback: string): string {
  return err instanceof LearningServiceError ? err.message : fallback;
}
