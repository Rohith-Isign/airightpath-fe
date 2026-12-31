import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Check,
  ChevronDown,
  CheckCircle2,
  Loader2,
  Lock,
  Map as MapIcon,
  MessageCircle,
  Mic,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ROUTES } from '@/config/routes';
import { LearnHub } from '@/components/learning/LearnHub';
import { GrowHub } from '@/components/learning/GrowHub';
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
import { RoadmapSkillView } from '@/components/learning/roadmap/RoadmapSkillView';
import { RoadmapChapterView } from '@/components/learning/roadmap/RoadmapChapterView';
import { MenuLink } from '@/components/learning/SkillTutorial';
import type { SubjectView } from '@/types/practice.types';
import { isSoftSkill, orderSkills } from '@/utils/learning-order';
import { GrowPlanPanel } from '@/components/learning/GrowPlanPanel';
import { SpeakWithAIPanel } from '@/components/learning/SpeakWithAIPanel';
import { CareerReadinessPanel } from '@/components/learning/CareerReadinessPanel';
import { ConnectMentorPanel } from '@/components/learning/ConnectMentorPanel';
import { prefetchCached, useCachedLoad } from '@/hooks/useCachedLoad';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { SkillLink } from '@/types/practice.types';
import {
  type LearningJobCatalogItem,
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
  const topicTabParam: 'lesson' | 'test' = searchParams.get('tab') === 'test' ? 'test' : 'lesson';
  const showFinal = searchParams.get('view') === 'final';
  /** A tutorial chapter opened inside the roadmap's skill view (?skill=Java&chapter=java-oop). */
  const chapterKey = searchParams.get('chapter');
  /** Optional topic highlighted when navigating Overview → Skill Roadmap → Lesson. */
  const focusTopicId = searchParams.get('focusTopic');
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

  // 1. Who am I, what can I use, which jobs have results, and every active admin-created Job ID.
  const dash = useCachedLoad('learn:dashboard', learningService.getDashboard);
  const catalogLoad = useCachedLoad<LearningJobCatalogItem[]>(
    'learn:job-catalog',
    learningService.getJobCatalog,
    60_000,
  );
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
  /** Unified dropdown list: every active admin-created Job ID (with safe fallback to released jobs). */
  const jobOptions = useMemo<LearningJobCatalogItem[]>(() => {
    const map = new Map<string, LearningJobCatalogItem>();
    for (const item of catalogLoad.data ?? []) {
      map.set(item.jobPrefix, item);
    }
    for (const j of jobs) {
      const existing = map.get(j.jobPrefix);
      map.set(j.jobPrefix, {
        jobPrefix: j.jobPrefix,
        jobTitle: j.jobTitle,
        keySkills: existing?.keySkills ?? [],
        attempted: true,
        resultsReleased: true,
        hasPlan: j.hasPlan,
      });
    }
    return Array.from(map.values());
  }, [catalogLoad.data, jobs]);
  const selectedDropdownPrefix = requestedJob || jobs[0]?.jobPrefix || jobOptions[0]?.jobPrefix || null;
  const selectedCatalogJob = useMemo(
    () => (selectedDropdownPrefix ? jobOptions.find((j) => j.jobPrefix === selectedDropdownPrefix) ?? null : null),
    [jobOptions, selectedDropdownPrefix],
  );
  const requestedJobAllowed = useMemo(
    () => !requestedJob || jobs.some((j) => j.jobPrefix === requestedJob),
    [jobs, requestedJob],
  );
  const jobPrefix = useMemo(() => {
    if (requestedJob) {
      return jobs.some((j) => j.jobPrefix === requestedJob) ? requestedJob : null;
    }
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

  /** Opens a topic (or Home with null), clearing the other views, optionally straight into the MCQ test tab. */
  const openTopic = (id: string | null, tab: 'lesson' | 'test' = 'lesson') => {
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    next.delete('skill');
    next.delete('chapter');
    next.delete('focusTopic');
    next.set('section', 'roadmap');
    if (id) {
      next.set('topic', id);
      if (tab === 'test') next.set('tab', 'test');
      else next.delete('tab');
    } else {
      next.delete('topic');
      next.delete('tab');
    }
    setSearchParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /**
   * A skill tab opens that skill's roadmap (Basic → Intermediate → Advanced) first,
   * optionally highlighting one topic before opening its lesson/exam.
   */
  const openSkill = (
    skill: string | null,
    chapter: string | null = null,
    tab?: 'lesson' | 'test',
    highlightTopicId?: string | null,
  ) => {
    if (!skill) return openTopic(null);
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    next.delete('topic');
    next.set('section', 'roadmap');
    next.set('skill', skill);
    if (chapter) next.set('chapter', chapter);
    else next.delete('chapter');
    if (highlightTopicId) next.set('focusTopic', highlightTopicId);
    else next.delete('focusTopic');
    if (tab === 'test') next.set('tab', 'test');
    else next.delete('tab');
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
  // only repeat it; the breadcrumb above is what leads back. In Grow focus mode
  // the top bar already identifies the module, so omit the duplicate title row
  // and give the entire viewport height to the session workspace.
  const showModuleHeader = module !== 'learn' || onHub;

  return (
    <div className={module === 'grow' || module === 'career' ? 'space-y-3' : 'space-y-5'}>
      {showModuleHeader && module !== 'grow' && module !== 'career' && (
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-bold text-[var(--text)]">{MODULE_HEADER[module].title}</h1>
          <p className="text-sm text-[var(--textSecondary)]">{MODULE_HEADER[module].text}</p>
        </div>
      )}

      {module !== 'learn' ? (
        !searchParams.get('section') ? (
          !(module === 'grow' ? growOn : careerOn) ? (
            <LockedModule requiredTier={module === 'grow' ? 'GROW' : 'CAREER'} />
          ) : (
            <GrowHub
              mode={module}
              dashboard={dashboard}
              onOpenSection={(section) => {
                const next = new URLSearchParams();
                if (jobPrefix) next.set('jobPrefix', jobPrefix);
                next.set('section', section);
                setSearchParams(next);
              }}
            />
          )
        ) : (
        <PlanModule
          module={module}
          enabled={module === 'grow' ? growOn : careerOn}
          careerOn={careerOn}
          jobs={jobs}
          jobPrefix={jobPrefix}
          onJob={(prefix) => {
            const next = new URLSearchParams({ jobPrefix: prefix });
            const sec = searchParams.get('section');
            if (sec) next.set('section', sec);
            setSearchParams(next);
          }}
          job={job}
          onGenerate={generate}
          onTopicStatusChange={onStatusChange}
          growSection={
            searchParams.get('section') === 'speak'
              ? 'speak'
              : searchParams.get('section') === 'communication'
                ? 'communication'
                : searchParams.get('section') === 'grammar'
                  ? 'grammar'
                  : module === 'career' && searchParams.get('section') === 'readiness'
                    ? 'readiness'
                    : module === 'career' && searchParams.get('section') === 'mentor'
                      ? 'mentor'
                      : 'professor'
          }
          onGrowSection={(section) => {
            const next = new URLSearchParams();
            if (jobPrefix) next.set('jobPrefix', jobPrefix);
            next.set('section', section);
            setSearchParams(next);
          }}
        />
        )
      ) : !learnOn ? (
        <LockedModule requiredTier="LEARN" />
      ) : onHub ? (
        <LearnHub
          dashboard={dashboard}
          onRoadmap={() => openSection('roadmap')}
          onSkills={() => openSection('skills')}
        />
      ) : (
        <>
          {learnSection === 'skills' ? (
            <JobReadySkills />
          ) : jobs.length === 0 || !requestedJobAllowed || !jobPrefix ? (
            <div className="space-y-5">
              {jobOptions.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[var(--textSecondary)]">
                      My Interview Roadmap
                    </p>
                    <p className="text-sm font-semibold text-[var(--text)]">
                      Select any Job ID created by admin to check status and its required skills
                    </p>
                  </div>
                  <JobIdDropdown
                    options={jobOptions}
                    value={selectedDropdownPrefix ?? ''}
                    onChange={(prefix) =>
                      setSearchParams(new URLSearchParams({ jobPrefix: prefix, section: 'roadmap' }))
                    }
                  />
                </div>
              )}

              <EmptyState
                icon={<Lock size={44} />}
                title={
                  selectedCatalogJob?.attempted && !selectedCatalogJob.resultsReleased
                    ? `Awaiting admin approval for ${selectedCatalogJob.jobPrefix}`
                    : selectedCatalogJob && !selectedCatalogJob.attempted
                      ? `Not attempted yet: ${selectedCatalogJob.jobPrefix}`
                      : requestedJob && !requestedJobAllowed
                        ? `Access not enabled for ${requestedJob}`
                        : awaitingRelease > 0
                          ? 'Waiting for administrator approval'
                          : 'No released results yet'
                }
                description={
                  selectedCatalogJob?.attempted && !selectedCatalogJob.resultsReleased
                    ? `You have attempted "${selectedCatalogJob.jobTitle}", and your results stay hidden until your administrator releases access. Once released, you can build your roadmap using its required skills.`
                    : selectedCatalogJob && !selectedCatalogJob.attempted
                      ? `Complete the assessment/interview for "${selectedCatalogJob.jobTitle}" and wait for administrator release to unlock your personalized skill-gap roadmap.`
                      : requestedJob && !requestedJobAllowed
                        ? 'Your administrator has not released results or learning access for this job ID yet. Once access is granted, your results and roadmap will appear here.'
                        : awaitingRelease > 0
                          ? `You have ${awaitingRelease} job${awaitingRelease === 1 ? '' : 's'} awaiting release by your administrator. Results and your personal roadmap stay hidden until access is allowed.`
                          : 'Once an administrator releases your assessment or interview results for a job ID, they will appear here so you can build your roadmap.'
                }
                action={{ label: 'View my results', onClick: () => navigate(ROUTES.CANDIDATE.RESULTS) }}
              />

              {selectedCatalogJob && selectedCatalogJob.keySkills.length > 0 && (
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-[var(--text)]">
                    Required Skills Configured for {selectedCatalogJob.jobPrefix} · {selectedCatalogJob.jobTitle}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--textSecondary)]">
                    Start preparing these skills in Job-ready skills while waiting for your released results.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {selectedCatalogJob.keySkills.map((sk) => (
                      <button
                        key={sk}
                        type="button"
                        onClick={() => openSection('skills')}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
                      >
                        {sk} →
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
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
              jobOptions={jobOptions}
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
              initialTopicTab={topicTabParam}
              activeSkill={activeSkill}
              chapterKey={chapterKey}
              focusTopicId={focusTopicId}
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
  onTopicStatusChange,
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
  onTopicStatusChange?: (id: string, status: TopicProgressStatus, testScore?: number) => void;
}) {
  const navigate = useNavigate();
  if (!enabled) return <LockedModule requiredTier={module === 'grow' ? 'GROW' : 'CAREER'} />;
  return (
    <div className="space-y-3">
      <GrowTabs
        section={growSection}
        onChange={onGrowSection}
        compact
        showMentorButton={module === 'career'}
        backLabel={module === 'career' ? 'Career' : 'Grow'}
        ariaLabel={module === 'career' ? 'Career sections' : 'Grow sections'}
        onBackToHub={() => navigate(module === 'career' ? ROUTES.CANDIDATE.CAREER : ROUTES.CANDIDATE.GROW)}
      />
      {growSection === 'speak' ? (
        <SpeakWithAIPanel />
      ) : growSection === 'communication' ? (
        <CommunicationPage embedded />
      ) : growSection === 'grammar' ? (
        <GrammarPanel />
      ) : module === 'career' && growSection === 'readiness' ? (
        <CareerReadinessPanel
          jobPrefix={jobPrefix}
          jobTitle={jobs.find((j) => j.jobPrefix === jobPrefix)?.jobTitle}
          onGoToGrow={() => onGrowSection('professor')}
        />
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
          onTopicStatusChange={onTopicStatusChange}
        />
      )}
    </div>
  );
}

type GrowSection = 'professor' | 'speak' | 'communication' | 'grammar' | 'readiness' | 'mentor';

/** Grow and Career sections: AI Professor (needs released results), Communication skills, Grammar, plus Connect With Mentor on Career. */
function GrowTabs({
  section,
  onChange,
  compact = false,
  showMentorButton = false,
  backLabel = 'Grow',
  ariaLabel = 'Grow sections',
  onBackToHub,
}: {
  section: GrowSection;
  onChange: (s: GrowSection) => void;
  compact?: boolean;
  showMentorButton?: boolean;
  backLabel?: string;
  ariaLabel?: string;
  onBackToHub?: () => void;
}) {
  const tabs: { key: GrowSection; label: string; hint?: string; icon: ReactElement }[] = [
    { key: 'professor', label: 'AI Professor', hint: 'Coaching on your roadmap topics', icon: <Sparkles size={15} /> },
    {
      key: 'speak',
      label: 'Speak with AI',
      hint: 'Natural hands-free voice chat with AI',
      icon: <Mic size={15} />,
    },
    {
      key: 'communication',
      label: 'Communication skills',
      hint: 'Speaking and listening',
      icon: <MessageCircle size={15} />,
    },
    {
      key: 'grammar',
      label: 'Grammar',
      hint: 'Learn rules & take topic tests',
      icon: <BookOpen size={15} />,
    },
    ...(showMentorButton
      ? [
          {
            key: 'readiness' as GrowSection,
            label: 'Readiness & Reassessment',
            hint: 'Readiness score, role paths & reassessment quiz',
            icon: <TrendingUp size={15} />,
          },
          {
            key: 'mentor' as GrowSection,
            label: 'Connect With Mentor',
            hint: 'Request 1-on-1 guidance from a mentor',
            icon: <Users size={15} />,
          },
        ]
      : []),
  ];
  if (compact) {
    const activeTab = tabs.find((t) => t.key === section) ?? tabs[0];
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
        <div className="flex items-center gap-2.5">
          {onBackToHub && (
            <button
              type="button"
              onClick={onBackToHub}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--textSecondary)] shadow-sm transition hover:border-[var(--primary)]/50 hover:text-[var(--primary)]"
            >
              &larr; {backLabel}
            </button>
          )}
          <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--primary)]/20 bg-[var(--primary)]/8 px-3.5 py-1.5 text-sm font-bold text-[var(--primary)]">
            {activeTab.icon}
            <span>{activeTab.label}</span>
          </div>
        </div>
        <p className="hidden text-xs text-[var(--textSecondary)] sm:block">
          {activeTab.hint}
        </p>
      </div>
    );
  }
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
  onTopicStatusChange,
}: {
  module: 'grow' | 'career';
  careerOn: boolean;
  jobs: { jobPrefix: string; jobTitle: string }[];
  jobPrefix: string | null;
  onJob: (prefix: string) => void;
  job: ReturnType<typeof useCachedLoad<JobData>>;
  onGenerate: (regenerate: boolean) => Promise<void>;
  onTopicStatusChange?: (id: string, status: TopicProgressStatus, testScore?: number) => void;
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
          focusMode={module === 'grow' || module === 'career'}
          headerRight={picker}
          onTopicStatusChange={onTopicStatusChange}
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
const JOB_STATUS: Record<string, { label: string; cls: string }> = {
  saved: { label: 'Roadmap saved', cls: 'bg-[var(--success)]/12 text-[var(--success)]' },
  released: { label: 'Results released', cls: 'bg-[var(--primary)]/10 text-[var(--primary)]' },
  waiting: { label: 'Awaiting release', cls: 'bg-[var(--warning)]/15 text-[var(--warning)]' },
  none: { label: 'Not attempted', cls: 'bg-[var(--border)] text-[var(--textSecondary)]' },
};

function jobStatus(j: LearningJobCatalogItem) {
  return JOB_STATUS[j.hasPlan ? 'saved' : j.resultsReleased ? 'released' : j.attempted ? 'waiting' : 'none'];
}

/**
 * The job picker opposite the roadmap title: the chosen job's title, its ID and
 * status, and a list that opens below without covering the page's figures.
 * Keyboard: Enter / Space opens, arrows move, Escape closes.
 */
function JobIdDropdown({
  options,
  value,
  onChange,
}: {
  options: LearningJobCatalogItem[];
  value: string;
  onChange: (prefix: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.jobPrefix === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  if (!current) return null;
  const choose = (prefix: string) => {
    setOpen(false);
    if (prefix !== value) onChange(prefix);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if ((e.key === 'Enter' || e.key === ' ') && open) {
      e.preventDefault();
      choose(options[active].jobPrefix);
    }
  };
  const st = jobStatus(current);

  return (
    <div ref={boxRef} className="relative w-full sm:w-[340px]" onKeyDown={onKey}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setActive(Math.max(0, options.indexOf(current)));
          setOpen((o) => !o);
        }}
        className="flex w-full items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left shadow-sm transition hover:border-[var(--primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">
            Job · {current.jobPrefix}
          </span>
          <span className="block truncate text-sm font-semibold text-[var(--text)]">{current.jobTitle}</span>
        </span>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
        <ChevronDown size={16} className={`shrink-0 text-[var(--textSecondary)] transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label="Select job"
          className="absolute right-0 z-30 mt-2 max-h-80 w-full overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-xl sm:w-[380px]"
        >
          {options.map((j, i) => {
            const s = jobStatus(j);
            const selected = j.jobPrefix === current.jobPrefix;
            return (
              <li key={j.jobPrefix} role="option" aria-selected={selected}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(j.jobPrefix)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition ${
                    i === active ? 'bg-[var(--surfaceHover)]' : ''
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[var(--text)]">{j.jobTitle}</span>
                    <span className="block text-xs text-[var(--textSecondary)]">{j.jobPrefix}</span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${s.cls}`}>{s.label}</span>
                  {selected && <Check size={15} className="shrink-0 text-[var(--primary)]" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Roadmap({
  jobs: _jobs,
  jobOptions,
  jobPrefix,
  onJob,
  plan,
  report,
  dashboard,
  selectedTopic,
  initialTopicTab,
  activeSkill,
  chapterKey,
  focusTopicId,
  showFinal,
  onGenerate,
  openTopic,
  openSkill,
  openFinal,
  onStatusChange,
}: {
  jobs: { jobPrefix: string; jobTitle: string }[];
  jobOptions: LearningJobCatalogItem[];
  jobPrefix: string;
  onJob: (prefix: string) => void;
  plan: LearningPlan | null;
  report: SkillGapReport | null;
  dashboard: Parameters<typeof SkillGapOverview>[0]['dashboard'];
  selectedTopic: LearningTopic | null;
  initialTopicTab: 'lesson' | 'test';
  activeSkill: string | null;
  chapterKey: string | null;
  focusTopicId: string | null;
  showFinal: boolean;
  onGenerate: (regenerate: boolean) => Promise<void>;
  openTopic: (id: string | null, tab?: 'lesson' | 'test') => void;
  openSkill: (skill: string | null, chapter?: string | null, tab?: 'lesson' | 'test', highlightTopicId?: string | null) => void;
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
  // Resolve the active skill's full PracticeCatalog subject so ALL Basic → Intermediate → Advanced chapters appear!
  const matchedLink = activeSkill
    ? links?.find((l) => l.skillName.toLowerCase() === activeSkill.toLowerCase())
    : undefined;
  const activeSubjectKey = useMemo(
    () => matchedLink?.subjectKey ?? resolveSubjectKey(activeSkill),
    [matchedLink, activeSkill],
  );
  const { data: skillSubject, reload: reloadSkillSubject } = useCachedLoad<SubjectView>(
    activeSubjectKey ? `practice:subject:${activeSubjectKey}` : null,
    () => learningService.practice.getSubject(activeSubjectKey!),
    60_000,
  );
  void chapterKey;
  // Technical skills first, soft skills last; strictly match the Job ID's required skills when configured.
  const skillOrder = useMemo(() => {
    if (!plan) return [];
    const ordered = orderSkills(plan.topics, report?.gaps);
    const req = report?.requiredSkills ?? [];
    if (req.length === 0) return ordered;
    const reqSet = new Set(req.map((s) => s.trim().toLowerCase()));
    const matched = ordered.filter((s) => reqSet.has(s.trim().toLowerCase()));
    return matched.length > 0 ? matched : ordered;
  }, [plan, report]);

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

  void _jobs;
  const jobPicker =
    jobOptions.length >= 1 ? (
      <JobIdDropdown options={jobOptions} value={jobPrefix} onChange={onJob} />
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
                    'Lessons, practice and tests, step by step',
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
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-4 py-2.5 text-sm text-[var(--warning)]">
              <span>You have newer results. Update the roadmap to match them.</span>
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
          <RoadmapPlan
            plan={plan}
            report={report}
            links={links}
            headerRight={jobPicker}
            onOpenTopic={openTopic}
            onOpenChapter={(skill, chapter, highlightTopicId) =>
              openSkill(skill, chapter ?? null, undefined, highlightTopicId ?? null)
            }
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
          ) : selectedTopic || (activeSkill && chapterKey && skillSubject) ? (
            <LessonLayout
              skill={activeSkill ?? selectedTopic!.skillName}
              topic={selectedTopic}
              initialTab={initialTopicTab}
              chapterKey={chapterKey}
              subject={skillSubject ?? null}
              plan={plan}
              onRoadmap={() => openTopic(null)}
              openTopic={openTopic}
              openSkill={openSkill}
              onPracticeChanged={() => void reloadSkillSubject()}
              onStatusChange={onStatusChange}
            />
          ) : activeSkill ? (
            <RoadmapSkillView
              skill={activeSkill}
              plan={plan}
              gap={report?.gaps.find((g) => g.skillName.toLowerCase() === activeSkill.toLowerCase())}
              subject={skillSubject ?? null}
              focusTopicId={focusTopicId}
              onBackToRoadmap={() => openTopic(null)}
              onOpenTopic={(id, tab) => openTopic(id, tab ?? 'lesson')}
              onOpenChapter={(tKey, tab) => openSkill(activeSkill, tKey, tab === 'practice' ? 'test' : 'lesson')}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

type LearnSection = 'skills' | 'roadmap';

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
        <button key={s} type="button" className={`${tab(active === s)} capitalize`} onClick={() => onSkill(s)}>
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
 * A roadmap lesson with ONLY the current skill's own Basic → Intermediate → Advanced
 * roadmap topics in the sidebar.
 */
function LessonLayout({
  skill,
  topic,
  initialTab,
  chapterKey,
  subject,
  plan,
  onRoadmap,
  openTopic,
  openSkill,
  onPracticeChanged,
  onStatusChange,
}: {
  skill: string;
  topic: LearningTopic | null;
  initialTab: 'lesson' | 'test';
  chapterKey: string | null;
  subject: SubjectView | null;
  plan: LearningPlan;
  onRoadmap: () => void;
  openTopic: (id: string | null, tab?: 'lesson' | 'test') => void;
  openSkill: (skill: string | null, chapter?: string | null, tab?: 'lesson' | 'test') => void;
  onPracticeChanged: () => void;
  onStatusChange: (id: string, status: TopicProgressStatus, testScore?: number) => void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLElement>(null);

  // Measure where the split frame starts so it fills the remaining viewport height:
  // ONLY the right content pane (and sidebar if long) scrolls — the page chrome stays fixed!
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const fit = () => {
      const top = frame.getBoundingClientRect().top + window.scrollY;
      frame.style.setProperty('--lesson-frame-top', `${Math.round(top)}px`);
    };
    fit();
    const settled = window.setTimeout(fit, 450);
    window.addEventListener('resize', fit);
    const ro = new ResizeObserver(fit);
    if (frame.parentElement) ro.observe(frame.parentElement);
    return () => {
      window.clearTimeout(settled);
      window.removeEventListener('resize', fit);
      ro.disconnect();
    };
  }, []);

  const scrollContentToTop = useCallback(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [topic?.id, chapterKey, initialTab]);

  const lessons = plan.topics.filter((t) => t.skillName.toLowerCase() === skill.toLowerCase());
  const activeChapter = chapterKey && subject ? subject.topics.find((c) => c.key === chapterKey) ?? null : null;
  const stageLabel = (stage: 'FOUNDATION' | 'INTERMEDIATE' | 'ADVANCED') =>
    stage === 'ADVANCED' ? 'Advanced' : stage === 'INTERMEDIATE' ? 'Intermediate' : 'Basic';

  const menu = (
    <nav className="pb-5" aria-label={`${skill} roadmap topics`}>
      <p className="sticky top-0 z-10 border-b border-emerald-200/70 bg-emerald-50/95 px-5 pb-2.5 pt-4 text-xs font-bold uppercase tracking-[0.14em] text-emerald-800 backdrop-blur-sm dark:border-[var(--border)] dark:bg-[var(--surfaceHover)] dark:text-emerald-300">
        {skill} Topics
      </p>
      {(['FOUNDATION', 'INTERMEDIATE', 'ADVANCED'] as const).map((stage) => {
        const level = stage === 'ADVANCED' ? 'ADVANCED' : stage === 'INTERMEDIATE' ? 'INTERMEDIATE' : 'BASIC';
        const items = lessons.filter((t) => (t.programStage ?? 'FOUNDATION') === stage);
        const chapters = subject?.topics.filter((c) => c.level === level) ?? [];
        if (items.length === 0 && chapters.length === 0) return null;
        return (
          <div key={stage} className="mt-2.5">
            <p className="px-5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">
              {stageLabel(stage)} ({items.length + chapters.length})
            </p>
            <div className="space-y-0.5 px-2">
              {items.map((t) => (
                <MenuLink key={t.id} active={!activeChapter && t.id === topic?.id} onClick={() => openTopic(t.id, 'lesson')}>
                  <span className="flex-1 text-[13px] leading-snug">{t.title}</span>
                  {t.status === 'COMPLETED' ? (
                    <CheckCircle2
                      size={14}
                      className={!activeChapter && t.id === topic?.id ? 'shrink-0 text-white' : 'shrink-0 text-emerald-600'}
                    />
                  ) : t.testScore != null ? (
                    <span
                      className={`shrink-0 text-[10px] font-bold tabular-nums ${
                        !activeChapter && t.id === topic?.id ? 'text-white/90' : 'text-amber-600'
                      }`}
                    >
                      {t.testScore}%
                    </span>
                  ) : (
                    <span
                      className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-bold uppercase ${
                        !activeChapter && t.id === topic?.id
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      Exam
                    </span>
                  )}
                </MenuLink>
              ))}
              {chapters.map((c) => {
                const isActive = activeChapter?.key === c.key;
                return (
                  <MenuLink key={c.key} active={isActive} onClick={() => openSkill(skill, c.key)}>
                    <span className="flex-1 text-[13px] leading-snug">{c.title}</span>
                    {c.mastered ? (
                      <CheckCircle2
                        size={14}
                        className={isActive ? 'shrink-0 text-white' : 'shrink-0 text-emerald-600'}
                      />
                    ) : c.solved > 0 ? (
                      <span
                        className={`shrink-0 text-[10px] font-bold tabular-nums ${
                          isActive ? 'text-white/90' : 'text-emerald-700'
                        }`}
                      >
                        {c.solved}
                      </span>
                    ) : null}
                  </MenuLink>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );

  const content = activeChapter && subject ? (
    <RoadmapChapterView
      key={`${subject.key}-${activeChapter.key}`}
      skillLabel={skill}
      subject={subject}
      topic={activeChapter}
      initialTab={initialTab === 'test' ? 'practice' : 'lesson'}
      onSelectChapter={(tKey) => openSkill(skill, tKey)}
      onPracticeChanged={onPracticeChanged}
      onScrollToTop={scrollContentToTop}
    />
  ) : topic ? (
    <LessonViewer
      key={`${topic.id}-${initialTab}`}
      topic={topic}
      initialTab={initialTab}
      onNavigate={(id) => openTopic(id, 'lesson')}
      onBackToTopics={() => openSkill(skill)}
      onScrollToTop={scrollContentToTop}
      onStatusChange={onStatusChange}
    />
  ) : null;

  return (
    <div className="space-y-4">
      <BackBar
        label={`Back to ${skill} topics`}
        onBack={() => openSkill(skill)}
        trail={[
          { label: 'My roadmap', onClick: onRoadmap },
          { label: skill, onClick: () => openSkill(skill) },
          { label: activeChapter?.title ?? topic?.title ?? 'Topic' },
        ]}
      />
      <div
        ref={frameRef}
        className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm lg:flex lg:h-[max(520px,calc(100vh-var(--lesson-frame-top,190px)-32px))] lg:flex-col"
      >
        <div className="grid grid-cols-1 lg:min-h-0 lg:flex-1 lg:grid-cols-[296px_minmax(0,1fr)]">
          <aside className="scrollbar-thin border-b border-[var(--border)] bg-emerald-50/50 dark:bg-[var(--surfaceHover)] lg:h-full lg:overflow-y-auto lg:border-b-0 lg:border-r">
            {menu}
          </aside>
          <main
            ref={contentRef}
            className="scrollbar-thin min-w-0 px-6 py-6 sm:px-8 lg:h-full lg:overflow-y-auto"
          >
            {content}
          </main>
        </div>
      </div>
    </div>
  );
}

/** Maps common admin-entered skill names directly to PracticeCatalog subject keys. */
function resolveSubjectKey(skillName: string | null): string | null {
  if (!skillName) return null;
  const k = skillName.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!k) return null;
  if (k === 'java' || k === 'corejava' || k === 'oop') return 'java';
  if (k.includes('spring')) return 'spring';
  if (k.includes('react')) return 'react';
  if (k.includes('typescript') || k === 'ts') return 'typescript';
  if (k.includes('javascript') || k === 'js' || k === 'es6') return 'javascript';
  if (k.includes('node') || k.includes('express')) return 'node';
  if (k.includes('python') || k.includes('django') || k.includes('flask')) return 'python';
  if (k.includes('cpp') || k === 'c++' || skillName.toLowerCase().includes('c++')) return 'cpp';
  if (k.includes('mongo') || k.includes('nosql')) return 'mongodb';
  if (k.includes('sql') || k.includes('mysql') || k.includes('postgres') || k.includes('dbms')) return 'sql';
  if (k.includes('git')) return 'git';
  if (k.includes('html') || k.includes('css') || k.includes('tailwind') || k.includes('bootstrap')) return 'web';
  if (k.includes('docker') || k.includes('devops') || k.includes('linux') || k.includes('aws') || k.includes('cicd')) return 'devops';
  if (k.includes('dsa') || k.includes('algorithm') || k.includes('datastructure')) return 'dsa';
  if (k.includes('aptitude') || k.includes('reasoning')) return 'aptitude';
  return null;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function errorText(err: unknown, fallback: string): string {
  return err instanceof LearningServiceError ? err.message : fallback;
}
