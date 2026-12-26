import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  CheckCircle2,
  Loader2,
  ArrowRight,
  BookMarked,
  Map as MapIcon,
  MessageCircle,
  Mic,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ROUTES } from '@/config/routes';
import { SkillGapOverview } from '@/components/learning/SkillGapOverview';
import { JobReadySkills } from '@/components/learning/JobReadySkills';
import { CommunicationPage } from '@/pages/candidate/CommunicationPage';
import { GrammarPanel } from '@/components/communication/GrammarPanel';
import { LessonViewer } from '@/components/learning/LessonViewer';
import { LearningChatbot } from '@/components/learning/TutorChat';
import { FinalTestPanel } from '@/components/learning/FinalTestPanel';
import { LockedModule } from '@/components/learning/LockedModule';
import { BackBar } from '@/components/learning/BackBar';
import { RoadmapPlan } from '@/components/learning/RoadmapPlan';
import { StarterRoadmap } from '@/components/learning/StarterRoadmap';
import { MenuLink, SkillTutorial } from '@/components/learning/SkillTutorial';
import { isSoftSkill, orderSkills } from '@/utils/learning-order';
import { GrowPlanPanel } from '@/components/learning/GrowPlanPanel';
import { SpeakWithAIPanel } from '@/components/learning/SpeakWithAIPanel';
import { ConnectMentorPanel } from '@/components/learning/ConnectMentorPanel';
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
    text: 'Grow beyond the lessons: coaching from your AI Professor and communication practice with AI feedback.',
  },
  career: {
    title: 'Career',
    text: 'Grow beyond the lessons: coaching from your AI Professor, communication practice with AI feedback, and mentor support.',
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
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedJob = searchParams.get('jobPrefix');
  const topicId = searchParams.get('topic');
  const showFinal = searchParams.get('view') === 'final';
  /** A tutorial chapter opened inside the roadmap's skill view (?skill=Java&chapter=java-oop). */
  const chapterKey = searchParams.get('chapter');
  const sectionParam = searchParams.get('section');
  /**
   * Learn's section is its path: /learn is the hub that offers the two, and each
   * opens at its own address. Older ?section= links still land in the right place.
   */
  const pathSection: LearnSection | null =
    location.pathname === ROUTES.CANDIDATE.LEARN_ROADMAP
      ? 'roadmap'
      : location.pathname === ROUTES.CANDIDATE.LEARN_SKILLS
        ? 'skills'
        : sectionParam === 'roadmap' || sectionParam === 'skills'
          ? sectionParam
          : null;

  // 1. Who am I, what can I use, which jobs have results.
  const dash = useCachedLoad('learn:dashboard', learningService.getDashboard);
  // The skill map is requested together with the dashboard, not after it.
  useEffect(() => {
    if (searchParams.get('section') !== 'roadmap') {
      prefetchCached('practice:hub', learningService.practice.getHub, 5_000);
    }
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
  /** Which section is open; the hub renders when none is. */
  const learnSection: LearnSection = pathSection ?? (topicId || showFinal ? 'roadmap' : 'skills');
  const onHub = module === 'learn' && pathSection === null && !topicId && !showFinal;
  const learnOn = Boolean(access?.learnEnabled);
  /** Jobs with results the administrator has not released yet: shown as a wait, not as "no results". */
  const awaitingRelease = dashboard?.jobsAwaitingRelease ?? 0;
  const growOn = Boolean(access?.growEnabled);
  const careerOn = Boolean(access?.careerEnabled);
  // Learn needs the roadmap only in its roadmap tab; Grow and Career coach on the roadmap's topics.
  const needJob =
    module === 'learn' ? learnOn && learnSection === 'roadmap' : module === 'grow' ? growOn : careerOn;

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

  // A Job-ready skills chapter that is open: the chatbot becomes that chapter's tutor.
  const openSubject = module === 'learn' && learnSection === 'skills' ? searchParams.get('subject') : null;
  const openChapterKey = openSubject ? searchParams.get('ptopic') : null;
  const { data: openSubjectView } = useCachedLoad(
    openSubject && openChapterKey ? `practice:subject:${openSubject}` : null,
    () => learningService.practice.getSubject(openSubject!),
    60_000,
  );
  const chapterChat =
    openSubject && openChapterKey && learnOn
      ? {
          subjectKey: openSubject,
          topicKey: openChapterKey,
          title: openSubjectView?.topics.find((t) => t.key === openChapterKey)?.title ?? 'This chapter',
        }
      : null;
  // The W3-style subject bar: the open topic's skill, or the one picked in ?skill, or Home (null).
  const activeSkill = selectedTopic?.skillName ?? (showFinal ? null : searchParams.get('skill'));

  const openSection = (section: LearnSection) => {
    const next = new URLSearchParams();
    if (jobPrefix && section === 'roadmap') next.set('jobPrefix', jobPrefix);
    navigate({
      pathname: section === 'roadmap' ? ROUTES.CANDIDATE.LEARN_ROADMAP : ROUTES.CANDIDATE.LEARN_SKILLS,
      search: next.toString(),
    });
  };

  /** Opens a topic (or Home with null), clearing the other views, like a chapter link. */
  const openTopic = (id: string | null) => {
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    next.delete('skill');
    next.delete('chapter');
    next.set('section', 'roadmap');
    if (id) next.set('topic', id);
    else next.delete('topic');
    setSearchParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /**
   * A skill tab opens that skill's tutorial inside the roadmap: its chapters Basic → Advanced,
   * or one chapter. Home (null) goes back to the roadmap overview.
   */
  const openSkill = (skill: string | null, chapter: string | null = null) => {
    if (!skill) return openTopic(null);
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    next.delete('topic');
    next.set('section', 'roadmap');
    next.set('skill', skill);
    if (chapter) next.set('chapter', chapter);
    else next.delete('chapter');
    setSearchParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openFinal = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('topic');
    next.delete('skill');
    next.delete('chapter');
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

  // A section the hub opened carries its own title, so the module heading would
  // only repeat it; the breadcrumb above is what leads back.
  const showModuleHeader = module !== 'learn' || onHub;

  return (
    <div className="space-y-5">
      {showModuleHeader && (
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-bold text-[var(--text)]">{MODULE_HEADER[module].title}</h1>
          <p className="text-sm text-[var(--textSecondary)]">{MODULE_HEADER[module].text}</p>
        </div>
      )}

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
          growSection={
            searchParams.get('section') === 'communication'
              ? 'communication'
              : searchParams.get('section') === 'grammar'
                ? 'grammar'
                : module === 'career' && searchParams.get('section') === 'mentor'
                  ? 'mentor'
                  : 'professor'
          }
          onGrowSection={(section) => {
            const next = new URLSearchParams();
            if (jobPrefix) next.set('jobPrefix', jobPrefix);
            if (section !== 'professor') next.set('section', section);
            setSearchParams(next);
          }}
        />
      ) : !learnOn ? (
        <LockedModule requiredTier="LEARN" />
      ) : onHub ? (
        <LearnHub hasResults={jobs.length > 0} awaitingRelease={awaitingRelease} onOpen={openSection} />
      ) : (
        <>
          {learnSection === 'skills' ? (
            <JobReadySkills />
          ) : jobs.length === 0 ? (
            <StarterRoadmap awaitingRelease={awaitingRelease} />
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
              chapterKey={chapterKey}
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
      {(jobPrefix || chapterChat) && (
        <LearningChatbot
          key={chapterChat ? 'chapter' : 'job'}
          chapter={chapterChat}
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
  growSection,
  onGrowSection,
}: {
  module: 'grow' | 'career';
  enabled: boolean;
  growSection: GrowSection;
  onGrowSection: (s: GrowSection) => void;
  careerOn: boolean;
  jobs: { jobPrefix: string; jobTitle: string }[];
  jobPrefix: string | null;
  onJob: (prefix: string) => void;
  job: ReturnType<typeof useCachedLoad<JobData>>;
  onGenerate: (regenerate: boolean) => Promise<void>;
}) {
  if (!enabled) return <LockedModule requiredTier={module === 'grow' ? 'GROW' : 'CAREER'} />;
  return (
    <div className="space-y-5">
      <GrowTabs
        section={growSection}
        onChange={onGrowSection}
        showMentorButton={module === 'career'}
        ariaLabel={module === 'career' ? 'Career sections' : 'Grow sections'}
      />
      {growSection === 'communication' ? (
        <CommunicationPage embedded />
      ) : growSection === 'grammar' ? (
        <GrammarPanel />
      ) : module === 'career' && growSection === 'mentor' ? (
        <ConnectMentorPanel
          jobPrefix={jobPrefix}
          jobTitle={jobs.find((j) => j.jobPrefix === jobPrefix)?.jobTitle}
        />
      ) : (
        <PlanModuleBody
          module={module}
          careerOn={careerOn}
          jobs={jobs}
          jobPrefix={jobPrefix}
          onJob={onJob}
          job={job}
          onGenerate={onGenerate}
        />
      )}
    </div>
  );
}

type GrowSection = 'professor' | 'communication' | 'grammar' | 'mentor';

/** Grow and Career sections: AI Professor (needs released results), Communication skills, Grammar, plus Connect With Mentor on Career. */
function GrowTabs({
  section,
  onChange,
  showMentorButton = false,
  ariaLabel = 'Grow sections',
}: {
  section: GrowSection;
  onChange: (s: GrowSection) => void;
  showMentorButton?: boolean;
  ariaLabel?: string;
}) {
  const tabs: { key: GrowSection; label: string; hint?: string; icon: ReactElement }[] = [
    { key: 'professor', label: 'AI Professor', hint: 'Coaching on your roadmap topics', icon: <Sparkles size={16} /> },
    {
      key: 'communication',
      label: 'Communication skills',
      hint: 'Speaking and listening',
      icon: <MessageCircle size={16} />,
    },
    {
      key: 'grammar',
      label: 'Grammar',
      hint: 'Learn rules & take topic tests',
      icon: <BookOpen size={16} />,
    },
  ];
  return (
    <div
      className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-[var(--border)]"
      role="tablist"
      aria-label={ariaLabel}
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
              {t.hint && (
                <span className="hidden text-xs font-normal text-[var(--textSecondary)] sm:block">{t.hint}</span>
              )}
            </span>
          </button>
        );
      })}
      {showMentorButton && (
        <button
          type="button"
          role="tab"
          aria-selected={section === 'mentor'}
          onClick={() => onChange('mentor')}
          className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-left transition ${
            section === 'mentor'
              ? 'border-[var(--primary)] text-[var(--primary)]'
              : 'border-transparent text-[var(--textSecondary)] hover:text-[var(--text)]'
          }`}
        >
          <Users size={16} />
          <span>
            <span className="block text-sm font-semibold">Connect With Mentor</span>
            <span className="hidden text-xs font-normal text-[var(--textSecondary)] sm:block">
              Talk to a mentor
            </span>
          </span>
        </button>
      )}
    </div>
  );
}

/** Grow's AI Professor and Career: both work on one job with released results. */
function PlanModuleBody({
  module,
  careerOn,
  jobs,
  jobPrefix,
  onJob,
  job,
  onGenerate,
}: {
  module: 'grow' | 'career';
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
      {error && (
        <div className="rounded-lg border border-[var(--error)] p-3 text-sm text-[var(--error)]" role="alert">
          {error}
        </div>
      )}
      {job.data.plan ? (
        <GrowPlanPanel
          plan={job.data.plan}
          report={job.data.report}
          headerRight={picker}
          onSwitchToCareer={
            module === 'grow' && careerOn ? () => navigate(ROUTES.CANDIDATE.careerForJob(jobPrefix)) : undefined
          }
        />
      ) : (
        <>
          {picker}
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
        </>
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
  chapterKey,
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
  chapterKey: string | null;
  showFinal: boolean;
  onGenerate: (regenerate: boolean) => Promise<void>;
  openTopic: (id: string | null) => void;
  openSkill: (skill: string | null, chapter?: string | null) => void;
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
  const skillLink = activeSkill ? links?.find((l) => l.skillName === activeSkill) : undefined;
  const focusChapters = useMemo(
    () => skillLink?.path?.filter((c) => c.suggested).map((c) => c.topicKey) ?? [],
    [skillLink],
  );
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
          <section className="relative overflow-hidden rounded-3xl border border-emerald-100 bg-gradient-to-br from-emerald-50 via-[var(--surface)] to-[var(--surface)] text-[var(--text)] dark:border-[var(--border)] dark:from-emerald-950/30 p-6 shadow-sm sm:p-8">
            <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[var(--primary)]/5" />
            <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.2em] text-[var(--textSecondary)]">
                  <Sparkles size={14} /> Your personal upskill roadmap
                </p>
                <h2 className="mt-1 text-2xl font-black sm:text-3xl">
                  Turn your interview gaps into a plan to get hired
                </h2>
                <p className="mt-2 text-sm text-[var(--textSecondary)]">
                  Your results show {report?.gaps.filter((g) => g.status !== 'NOT_ASSESSED').length ?? 0} skill(s) to
                  improve. In one click we build your roadmap:
                </p>
                <ul className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
                  {[
                    'Where you are in each skill',
                    'What to learn, Basics → Advanced',
                    'Lessons, practice and tests, week by week',
                  ].map((t) => (
                    <li key={t} className="flex items-start gap-2 rounded-xl bg-[var(--primary)]/10 px-3 py-2">
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> {t}
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                disabled={building}
                onClick={() => build(false)}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-[var(--primary)] px-6 py-4 font-bold text-white shadow-md transition hover:-translate-y-0.5 hover:shadow-lg disabled:opacity-70"
              >
                {building ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
                {building ? 'Building your roadmap…' : 'Build my roadmap'}
              </button>
            </div>
          </section>
          <SkillGapOverview report={report} dashboard={dashboard} plan={null} />
        </div>
      ) : !showFinal && !selectedTopic && !activeSkill ? (
        // The overview: the full-width journey. The subject bar and chapter menu appear inside a lesson.
        <div className="space-y-6">
          {plan.outdated && (
            <div className="flex flex-wrap items-center justify-end gap-3">
              {plan.outdated && (
                <div className="flex flex-1 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-4 py-2 text-sm text-[var(--warning)] dark:border-[var(--warning)]/40 dark:bg-[var(--warning)]/10 dark:text-[var(--warning)]">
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
            </div>
          )}
          <RoadmapPlan
            plan={plan}
            report={report}
            links={links}
            headerRight={jobPicker}
            onOpenTopic={openTopic}
            onOpenChapter={(skill, chapter) => openSkill(skill, chapter ?? null)}
            onFinal={openFinal}
          />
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
                onSkill={(sk) => openSkill(sk)}
                onFinal={openFinal}
              />
            </div>
            {jobPicker}
          </div>
          {showFinal ? (
            <div className="space-y-4">
              <BackBar
                label="Back to roadmap"
                onBack={() => openTopic(null)}
                trail={[{ label: 'My roadmap', onClick: () => openTopic(null) }, { label: 'Final test' }]}
              />
              <FinalTestPanel plan={plan} onOpenTopic={openTopic} />
            </div>
          ) : selectedTopic ? (
            <LessonLayout
              topic={selectedTopic}
              plan={plan}
              link={lessonLink}
              onRoadmap={() => openTopic(null)}
              openTopic={openTopic}
              openSkill={openSkill}
              onStatusChange={onStatusChange}
            />
          ) : activeSkill ? (
            <SkillView
              skill={activeSkill}
              link={skillLink}
              linksLoaded={links !== undefined}
              chapterKey={chapterKey}
              focus={focusChapters}
              plan={plan}
              onChapter={(chapter) => openSkill(activeSkill, chapter)}
              onRoadmap={() => openTopic(null)}
              onOpenTopic={openTopic}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

type LearnSection = 'skills' | 'roadmap';

/**
 * Learn's front door: the two things it offers, and nothing else. The content of
 * each opens at its own address, so the candidate chooses before they read.
 */
function LearnHub({
  hasResults,
  awaitingRelease,
  onOpen,
}: {
  hasResults: boolean;
  awaitingRelease: number;
  onOpen: (s: LearnSection) => void;
}) {
  const waiting = !hasResults && awaitingRelease > 0;
  const cards: {
    key: LearnSection;
    label: string;
    hint: string;
    body: string;
    cta: string;
    icon: ReactElement;
  }[] = [
    {
      key: 'roadmap',
      label: 'My interview roadmap',
      hint: hasResults
        ? 'Built from your own results'
        : waiting
          ? 'Starter roadmap · results waiting to be released'
          : 'Starter roadmap · no interview needed',
      body: hasResults
        ? 'See how each interview round went, which skills are rising or falling, and the step-by-step plan to clear the round you are working towards.'
        : waiting
          ? 'Your results are in, but not released to you yet. Start with the step-by-step starter roadmap; it turns into your personal roadmap the moment they are released.'
          : 'Just starting out? Follow a step-by-step roadmap of the skills every fresher interview tests. After your first interview it is rebuilt from your own answers.',
      cta: hasResults ? 'Open my roadmap' : 'Start my roadmap',
      icon: <MapIcon size={22} />,
    },
    {
      key: 'skills',
      label: 'Job-ready skills',
      hint: 'Tutorials + practice, Basic → Advanced',
      body: 'Every skill companies hire freshers on: Java, DSA, SQL, aptitude and CS fundamentals. Read it, run the code, then practise. No results needed.',
      cta: 'Start learning',
      icon: <Target size={22} />,
    },
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {cards.map((c) => (
        <button
          key={c.key}
          type="button"
          onClick={() => onOpen(c.key)}
          className="group flex h-full flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[var(--primary)] hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]">
            {c.icon}
          </span>
          <span className="mt-4 text-lg font-bold text-[var(--text)]">{c.label}</span>
          <span className="mt-0.5 text-xs font-semibold uppercase tracking-wide text-[var(--primary)]">{c.hint}</span>
          <span className="mt-3 flex-1 text-sm leading-relaxed text-[var(--textSecondary)]">{c.body}</span>
          <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[var(--primary)]">
            {c.cta}
            <ArrowRight size={16} className="transition group-hover:translate-x-0.5" />
          </span>
        </button>
      ))}
    </div>
  );
}

/**
 * The roadmap's skill tabs: Home, one tab per skill in study order, and the final test.
 * Light pills that match the rest of the app.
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
    `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition ${
      selected
        ? 'bg-[var(--primary)] text-white shadow-sm'
        : 'text-[var(--textSecondary)] hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/30'
    }`;
  return (
    <nav
      aria-label="Skills in your roadmap"
      className="flex items-center gap-1 overflow-x-auto overflow-y-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-sm"
    >
      <button type="button" className={tab(!active && !finalActive)} onClick={onHome}>
        <MapIcon size={15} /> My roadmap
      </button>
      <span className="mx-1 h-6 w-px shrink-0 bg-[var(--border)]" aria-hidden />
      {skills.map((s) => (
        <button key={s} type="button" className={tab(active === s)} onClick={() => onSkill(s)}>
          {isSoftSkill(s) ? <MessageCircle size={15} /> : <BookOpen size={15} />} {s}
        </button>
      ))}
      <button type="button" className={`${tab(finalActive)} ml-auto`} onClick={onFinal}>
        <Trophy size={15} /> Final test
      </button>
    </nav>
  );
}

/**
 * One skill of the roadmap: where the candidate stands, then the skill's full tutorial
 * (chapters Basic → Advanced with lessons, practice and tests), the interview's weak
 * chapters marked "Focus". Skills without a tutorial list their interview lessons instead.
 */
function SkillView({
  skill,
  link,
  linksLoaded,
  chapterKey,
  focus,
  plan,
  onChapter,
  onRoadmap,
  onOpenTopic,
}: {
  skill: string;
  link: SkillLink | undefined;
  linksLoaded: boolean;
  chapterKey: string | null;
  focus: string[];
  plan: LearningPlan;
  onChapter: (chapter: string | null) => void;
  onRoadmap: () => void;
  onOpenTopic: (id: string) => void;
}) {
  const navigate = useNavigate();
  const soft = isSoftSkill(skill);
  const path = link?.path ?? [];
  const mastered = path.filter((c) => c.mastered).length;
  const percent = path.length ? Math.round((mastered * 100) / path.length) : 0;
  const nextFocus = path.find((c) => c.suggested && !c.mastered);
  const lessons = plan.topics.filter((t) => t.skillName === skill);

  return (
    <div className="space-y-4">
      <BackBar
        label="Back to roadmap"
        onBack={onRoadmap}
        trail={[
          { label: 'My roadmap', onClick: onRoadmap },
          chapterKey ? { label: skill, onClick: () => onChapter(null) } : { label: skill },
          ...(chapterKey ? [{ label: path.find((c) => c.topicKey === chapterKey)?.title ?? 'Chapter' }] : []),
        ]}
      />

      {!chapterKey && link && (
        <section className="flex flex-wrap items-center gap-5 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-emerald-50 p-5 dark:border-emerald-900/50 dark:from-emerald-950/30 dark:to-emerald-950/20">
          <div className="relative h-16 w-16 shrink-0">
            <svg viewBox="0 0 36 36" className="h-16 w-16 -rotate-90">
              <circle
                cx="18"
                cy="18"
                r="15.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.5"
                className="text-emerald-100 dark:text-emerald-900"
              />
              <circle
                cx="18"
                cy="18"
                r="15.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={`${(percent / 100) * 97.4} 97.4`}
                className="text-emerald-500"
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-sm font-bold text-emerald-700 dark:text-emerald-300">
              {percent}%
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold text-[var(--text)]">{link.subjectTitle}: Basic → Advanced</p>
            <p className="text-sm text-[var(--textSecondary)]">
              {mastered} of {path.length} chapters mastered
              {focus.length > 0 && ` · ${focus.length} chapters marked Focus from your interview`}
            </p>
          </div>
          {(nextFocus ?? path.find((c) => !c.mastered)) && (
            <Button
              rightIcon={<ArrowRight size={16} />}
              onClick={() => onChapter((nextFocus ?? path.find((c) => !c.mastered))!.topicKey)}
            >
              {nextFocus ? 'Start with a Focus chapter' : 'Continue learning'}
            </Button>
          )}
        </section>
      )}

      {soft && (
        <button
          type="button"
          onClick={() => navigate(ROUTES.CANDIDATE.communication('speaking'))}
          className="flex w-full flex-wrap items-center gap-3 rounded-2xl border border-[var(--primary)]/30 bg-[var(--primary)]/5 p-4 text-left transition hover:shadow-md"
        >
          <MessageCircle className="text-[var(--primary)]" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-[var(--text)]">
              Practise speaking and listening
            </span>
            <span className="block text-sm text-[var(--textSecondary)]">
              In Grow → Communication skills, AI gives feedback on your spoken and listening practice.
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--primary)]">
            Open <ArrowRight size={15} />
          </span>
        </button>
      )}

      {link ? (
        <SkillTutorial
          embedded
          subjects={[]}
          subjectKey={link.subjectKey}
          topicKey={chapterKey}
          focus={focus}
          onNavigate={(_subject, chapter) => onChapter(chapter)}
          onSkillMap={onRoadmap}
        />
      ) : !linksLoaded ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading tutorial">
          <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
        </div>
      ) : (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 className="mb-3 font-semibold text-[var(--text)]">Lessons for {skill}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {lessons.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => onOpenTopic(t.id)}
                  className="flex w-full items-center gap-3 rounded-xl border border-[var(--border)] p-4 text-left transition hover:border-[var(--primary)] hover:shadow-sm"
                >
                  {t.status === 'COMPLETED' ? (
                    <CheckCircle2 size={18} className="text-[var(--success)]" />
                  ) : (
                    <BookOpen size={18} className="text-[var(--primary)]" />
                  )}
                  <span className="flex-1 font-medium text-[var(--text)]">{t.title}</span>
                  <ArrowRight size={16} className="text-[var(--textTertiary)]" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/**
 * A roadmap lesson in the same layout as the tutorial: on the left the lessons from the
 * interview for this skill, then the skill's tutorial chapters Basic → Advanced; the lesson on the right.
 */
function LessonLayout({
  topic,
  plan,
  link,
  onRoadmap,
  openTopic,
  openSkill,
  onStatusChange,
}: {
  topic: LearningTopic;
  plan: LearningPlan;
  link: SkillLink | undefined;
  onRoadmap: () => void;
  openTopic: (id: string | null) => void;
  openSkill: (skill: string | null, chapter?: string | null) => void;
  onStatusChange: (id: string, status: TopicProgressStatus, testScore?: number) => void;
}) {
  const lessons = plan.topics.filter((t) => t.skillName === topic.skillName);
  const menu = (
    <nav className="pb-3" aria-label={`${topic.skillName} lessons`}>
      <p className="tutorial-menu-bg sticky top-0 z-10 px-4 pb-2 pt-3 text-sm font-semibold uppercase tracking-[0.15em] text-[var(--textSecondary)]">
        From your interview
      </p>
      {lessons.map((t) => (
        <MenuLink key={t.id} active={t.id === topic.id} onClick={() => openTopic(t.id)}>
          <span className="flex-1">{t.title}</span>
          {t.status === 'COMPLETED' && (
            <CheckCircle2
              size={14}
              className={t.id === topic.id ? 'shrink-0 text-white' : 'shrink-0 text-[var(--primary)]'}
            />
          )}
        </MenuLink>
      ))}
    </nav>
  );
  const content = (
    <div className="space-y-4">
      {link && <TutorialBanner link={link} topicTitle={topic.title} />}
      <LessonViewer key={topic.id} topic={topic} onNavigate={openTopic} onStatusChange={onStatusChange} />
    </div>
  );

  return (
    <div className="space-y-4">
      <BackBar
        label="Back to roadmap"
        onBack={onRoadmap}
        trail={[
          { label: 'My roadmap', onClick: onRoadmap },
          { label: topic.skillName, onClick: () => openSkill(topic.skillName) },
          { label: topic.title },
        ]}
      />
      {link ? (
        <SkillTutorial
          embedded
          subjects={[]}
          subjectKey={link.subjectKey}
          topicKey={null}
          focus={link.path?.filter((c) => c.suggested).map((c) => c.topicKey) ?? []}
          onNavigate={(_subject, chapter) => openSkill(topic.skillName, chapter)}
          onSkillMap={onRoadmap}
          lessonsMenu={menu}
          content={content}
          scrollKey={topic.id}
        />
      ) : (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)]">
            <aside className="border-b border-[var(--border)] bg-emerald-50/50 dark:bg-[var(--surfaceHover)] lg:rounded-l-2xl lg:border-b-0 lg:border-r">
              {menu}
            </aside>
            <main className="min-w-0 px-5 py-8 sm:px-10">{content}</main>
          </div>
        </div>
      )}
    </div>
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
