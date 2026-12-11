import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Circle,
  CircleDot,
  HelpCircle,
  Loader2,
  Lock,
  Sparkles,
  ThumbsUp,
  Trophy,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { assessmentService } from '@/services/assessment.service';
import { LearningServiceError, learningService } from '@/services/learning.service';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { LearningChatbot } from '@/components/learning/TutorChat';
import { ROUTES } from '@/config/routes';
import { formatDate } from '@/utils/format.utils';
import type { Assessment } from '@/types/assessment.types';
import type { Result } from '@/types/result.types';
import {
  STAGE_LEVELS,
  type EvidenceSource,
  type LearningJob,
  type LearningPlan,
  type ModuleEntitlement,
  type SkillGapItem,
  type SkillGapReport,
} from '@/types/learning.types';

/** The pass line used across the platform (skill gaps, topic tests). */
const TARGET = 70;

/**
 * My Results: the candidate's journey for one job, level by level, and what to do next.
 *
 * Business flow:
 * 1. Only the levels the admin released (Manage Access) are shown; the server
 *    returns them in `report.visibleLevels` and never sends a withheld result.
 *    A released level without a scored result says "not available yet", never zero.
 * 2. Personal performance summary: strengths, weaknesses (scored below target),
 *    skill gaps (needed by the job but not tested) and summary bullets derived
 *    from those same numbers. Nothing is invented on this page.
 * 3. Plan cards (Learn, Grow, Career) follow the admin's per-plan switches; a plan
 *    that is off shows as unavailable and its data is not requested.
 * 4. "Where to improve" lists the skill gaps by priority with the evidence they
 *    came from (question numbers, what was missed, unanswered questions). Skills
 *    the job needs but no question tested are listed apart, not as low marks.
 * 3. The suggested plan turns those gaps into topics; building it is free, and
 *    the lessons, MCQ topic tests and final test live in Learn.
 * All of it comes from the server's evidence-based gap report; nothing is
 * estimated on this page. The AI assistant in the corner answers questions
 * about these same results.
 */
export function ResultsListPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [jobs, setJobs] = useState<LearningJob[]>([]);
  const [jobPrefix, setJobPrefix] = useState<string | null>(null);
  const [report, setReport] = useState<SkillGapReport | null>(null);
  const [plan, setPlan] = useState<LearningPlan | null>(null);
  const [access, setAccess] = useState<ModuleEntitlement | null>(null);
  const [attempts, setAttempts] = useState<Result[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingJob, setLoadingJob] = useState(false);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Jobs with scored results, and the raw L1 attempts list (kept for the per-question detail page).
  useEffect(() => {
    const email = user?.email;
    if (!email) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [jobsResult, assessmentsResult, accessResult] = await Promise.allSettled([
        learningService.getJobs(),
        assessmentService.getCandidateAssessments(email),
        learningService.getMyAccess(),
      ]);
      if (cancelled) return;
      // A failed access call leaves every plan off, which is the safe reading.
      if (accessResult.status === 'fulfilled') setAccess(accessResult.value);
      if (jobsResult.status === 'fulfilled') {
        setJobs(jobsResult.value);
        setJobPrefix(jobsResult.value[0]?.jobPrefix ?? null);
      } else {
        setError(errorText(jobsResult.reason, 'Could not load your results.'));
      }
      if (assessmentsResult.status === 'fulfilled') {
        const assessments: Assessment[] = assessmentsResult.value.data ?? [];
        setAttempts(
          assessments
            .filter((a) => a.examAttended)
            .map((a, index) => ({
              id: a.id ?? index,
              candidateEmail: a.candidateEmail,
              assessmentType: a.assessmentType,
              score: 0,
              jobPrefix: a.jobPrefix,
              createdAt: a.assignedAt,
            })),
        );
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.email]);

  // The roadmap belongs to Learn and Grow; with both off it is not requested (the server would refuse).
  const roadmapOn = Boolean(access?.learnEnabled || access?.growEnabled);

  const loadJob = useCallback(async (prefix: string, withPlan: boolean) => {
    setLoadingJob(true);
    setError(null);
    try {
      const [r, p] = await Promise.all([
        learningService.getSkillGaps(prefix),
        withPlan ? learningService.getPlan(prefix) : Promise.resolve(null),
      ]);
      setReport(r);
      setPlan(p);
    } catch (err) {
      setError(errorText(err, 'Could not load the results for this job.'));
    } finally {
      setLoadingJob(false);
    }
  }, []);

  useEffect(() => {
    // Wait for the access flags so the plan is requested only when a plan is on.
    if (jobPrefix && !loading) void loadJob(jobPrefix, roadmapOn);
  }, [jobPrefix, loading, roadmapOn, loadJob]);

  const buildPlan = async () => {
    if (!jobPrefix) return;
    setBuilding(true);
    setError(null);
    try {
      setPlan(await learningService.generatePlan(jobPrefix, false));
    } catch (err) {
      setError(errorText(err, 'Could not build your plan. Please try again.'));
    } finally {
      setBuilding(false);
    }
  };

  const job = jobs.find((j) => j.jobPrefix === jobPrefix);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-[var(--text)]">My Results</h1>
          <p className="mt-1 text-sm text-[var(--textSecondary)]">
            Your results level by level, where to improve, and a plan to get there.
          </p>
        </div>
        {jobs.length > 1 && (
          <select
            aria-label="Job"
            value={jobPrefix ?? ''}
            onChange={(e) => setJobPrefix(e.target.value)}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
          >
            {jobs.map((j) => (
              <option key={j.jobPrefix} value={j.jobPrefix}>
                {j.jobTitle}
              </option>
            ))}
          </select>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-[var(--error)] p-3 text-sm text-[var(--error)]" role="alert">
          {error}
        </div>
      )}

      {jobs.length === 0 && !error ? (
        <div className="py-16 text-center">
          <Trophy className="mx-auto mb-4 h-12 w-12 text-[var(--textTertiary)]" />
          <p className="text-lg font-medium text-[var(--text)]">No results yet</p>
          <p className="mt-1 text-[var(--textSecondary)]">
            Once your assessment or an interview has been scored, your results and learning plan appear here.
          </p>
        </div>
      ) : loadingJob || !report ? (
        jobs.length > 0 && (
          <div className="flex justify-center py-16">
            <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
          </div>
        )
      ) : (
        <>
          <h2 className="text-lg font-semibold text-[var(--text)]">{report.jobTitle}</h2>
          <LevelJourney sources={report.sources} visibleLevels={report.visibleLevels} />
          {report.visibleLevels.length > 0 && <PerformanceSummary report={report} />}
          <PlanCards access={access} report={report} plan={plan} onGo={(path) => navigate(path)} />
          <h3 className="pt-2 text-lg font-semibold text-[var(--text)]">Detailed analysis</h3>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
            <WeakAreas report={report} />
            <div className="space-y-6">
              {roadmapOn && (
              <SuggestedPlan
                plan={plan}
                gapsCount={report.gaps.filter((g) => g.status !== 'NOT_ASSESSED').length}
                building={building}
                onBuild={buildPlan}
                onOpen={(topicId) =>
                  navigate(
                    `${ROUTES.CANDIDATE.learnForJob(report.jobPrefix)}${topicId ? `&topic=${encodeURIComponent(topicId)}` : ''}`,
                  )
                }
              />
              )}
              <Strengths report={report} />
            </div>
          </div>
          <p className="text-xs text-[var(--textTertiary)]">{report.disclaimer}</p>
        </>
      )}

      {attempts.length > 0 && <AttemptsTable attempts={attempts} onOpen={(r) => navigate(`/candidate/results/${r.id}`, { state: { result: r } })} />}

      {jobPrefix && <LearningChatbot jobPrefix={jobPrefix} jobTitle={job?.jobTitle} tutorAvailable={false} />}
    </div>
  );
}

// ── L1 → L4 journey ─────────────────────────────────────────────────────────

function scoreTone(score: number | null | undefined) {
  if (score == null) return 'text-[var(--textSecondary)]';
  if (score >= TARGET) return 'text-[var(--success)]';
  if (score >= 50) return 'text-[var(--warning)]';
  return 'text-[var(--error)]';
}

/** One card per level. Several attempts at one stage: the newest counts, as it does in the gap report. */
function LevelJourney({ sources, visibleLevels }: { sources: EvidenceSource[]; visibleLevels: string[] }) {
  const latest = useMemo(() => {
    const map = new Map<string, EvidenceSource>();
    sources.forEach((s) => {
      const prev = map.get(s.stage);
      if (!prev || (s.completedAt ?? '') > (prev.completedAt ?? '')) map.set(s.stage, s);
    });
    return map;
  }, [sources]);

  const levels = STAGE_LEVELS.filter((l) => visibleLevels.includes(l.level));
  if (levels.length === 0) {
    return (
      <Card>
        <div className="flex items-center gap-3 p-5 text-sm text-[var(--textSecondary)]">
          <Lock className="h-5 w-5 shrink-0" />
          Your assessment results have not been released yet. They will appear here once the iSignTech team shares
          them.
        </div>
      </Card>
    );
  }

  return (
    <ol className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${LEVEL_GRID[levels.length] ?? 'xl:grid-cols-4'}`}>
      {levels.map((level, i) => {
        const found = level.stages.map((s) => latest.get(s)).filter((s): s is EvidenceSource => Boolean(s));
        return (
          <li key={level.level} className="relative">
            <Card className="h-full">
              <div className="space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold ${
                      found.length ? 'bg-[var(--primary)] text-white' : 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]'
                    }`}
                  >
                    {level.level}
                  </span>
                  {found.length === 0 && (
                    <Badge variant="default" size="sm">
                      Not available yet
                    </Badge>
                  )}
                </div>
                <p className="text-sm font-semibold text-[var(--text)]">{level.title}</p>
                {found.length === 0 ? (
                  <p className="text-xs text-[var(--textSecondary)]">
                    No scored result at this level yet. It appears here once it is available.
                  </p>
                ) : (
                  found.map((s) => (
                    <div key={s.stage} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs capitalize text-[var(--textSecondary)]">{s.label}</span>
                        <span className={`text-xl font-bold ${scoreTone(s.overallScore)}`}>
                          {s.overallScore != null ? `${s.overallScore}%` : '—'}
                        </span>
                      </div>
                      {s.overallScore != null && (
                        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surfaceHover)]">
                          <div
                            className={`h-full rounded-full ${
                              s.overallScore >= TARGET
                                ? 'bg-[var(--success)]'
                                : s.overallScore >= 50
                                  ? 'bg-[var(--warning)]'
                                  : 'bg-[var(--error)]'
                            }`}
                            style={{ width: `${Math.min(100, s.overallScore)}%` }}
                          />
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1 pt-1">
                        {s.completedAt && (
                          <span className="text-xs text-[var(--textTertiary)]">{formatDate(s.completedAt)}</span>
                        )}
                        {s.unansweredCount > 0 && (
                          <Badge variant="warning" size="sm">
                            {s.unansweredCount} unanswered
                          </Badge>
                        )}
                        {s.needsHumanReview && !s.humanReviewed && (
                          <Badge variant="info" size="sm">
                            Under review
                          </Badge>
                        )}
                        {s.humanReviewed && (
                          <Badge variant="success" size="sm">
                            Reviewed
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
            {i < levels.length - 1 && (
              <ChevronRight
                className="absolute -right-3 top-1/2 z-10 hidden -translate-y-1/2 text-[var(--textTertiary)] xl:block"
                size={18}
                aria-hidden
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Literal class names so Tailwind keeps them (it cannot see built strings). */
const LEVEL_GRID: Record<number, string> = { 1: 'xl:grid-cols-1', 2: 'xl:grid-cols-2', 3: 'xl:grid-cols-3' };

// ── Personal performance summary ────────────────────────────────────────────

/**
 * Summary bullets built only from the report's own numbers, so every line can be
 * traced to evidence. Order: what to fix first, coverage gaps, unanswered
 * questions, then what to build on.
 */
function summaryBullets(report: SkillGapReport): string[] {
  const bullets: string[] = [];
  const scored = report.gaps.filter((g) => g.status !== 'NOT_ASSESSED');
  const untested = report.gaps.filter((g) => g.status === 'NOT_ASSESSED');
  const high = scored.filter((g) => g.priority === 'HIGH');
  const first = (high.length ? high : scored).slice(0, 2);

  if (first.length) {
    bullets.push(
      `Focus first on ${first
        .map((g) => `${g.skillName} (${g.currentScore}% against a ${g.targetScore}% target)`)
        .join(' and ')}.`,
    );
  }
  if (scored.length > first.length) {
    bullets.push(`${scored.length - first.length} more skill${scored.length - first.length === 1 ? '' : 's'} scored below the target.`);
  }
  if (scored.length === 0 && report.strengths.length > 0) {
    bullets.push(`Every assessed skill met the ${TARGET}% target.`);
  }
  if (untested.length) {
    bullets.push(
      `${untested.length} skill${untested.length === 1 ? '' : 's'} the job needs ${untested.length === 1 ? 'was' : 'were'} not tested yet; prepare for ${untested
        .slice(0, 3)
        .map((g) => g.skillName)
        .join(', ')} before the next round.`,
    );
  }
  const unanswered = report.sources.reduce((n, s) => n + s.unansweredCount, 0);
  if (unanswered > 0) {
    bullets.push(`You left ${unanswered} question${unanswered === 1 ? '' : 's'} unanswered; attempting every question lifts your score.`);
  }
  if (report.strengths.length) {
    bullets.push(`Build on your strength in ${report.strengths[0].skillName} (${report.strengths[0].score}%).`);
  }
  return bullets;
}

function PerformanceSummary({ report }: { report: SkillGapReport }) {
  const weaknesses = report.gaps.filter((g) => g.status !== 'NOT_ASSESSED');
  const untested = report.gaps.filter((g) => g.status === 'NOT_ASSESSED');
  const bullets = summaryBullets(report);
  return (
    <Card>
      <div className="space-y-5 p-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
            Personal Performance Summary
          </p>
          <h3 className="text-xl font-bold text-[var(--text)]">Your Skill Analysis</h3>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <SummaryColumn
            icon={<ThumbsUp size={16} className="text-[var(--success)]" />}
            title="Strengths"
            empty="No skill reached the target yet."
            items={report.strengths.map((s) => ({ name: s.skillName, detail: `${s.score}%` }))}
          />
          <SummaryColumn
            icon={<AlertTriangle size={16} className="text-[var(--error)]" />}
            title="Weaknesses"
            empty={`None — every assessed skill met ${TARGET}%.`}
            items={weaknesses.map((g) => ({ name: g.skillName, detail: `${g.currentScore}%` }))}
          />
          <SummaryColumn
            icon={<HelpCircle size={16} className="text-[var(--warning)]" />}
            title="Skill Gaps"
            empty="Every skill the job needs was tested."
            items={untested.map((g) => ({ name: g.skillName, detail: 'not tested' }))}
          />
        </div>
        {bullets.length > 0 && (
          <div className="rounded-xl bg-[var(--surfaceHover)] p-4">
            <p className="mb-2 text-sm font-semibold text-[var(--text)]">Improvement summary</p>
            <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--textSecondary)]">
              {bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

function SummaryColumn({
  icon,
  title,
  empty,
  items,
}: {
  icon: React.ReactNode;
  title: string;
  empty: string;
  items: { name: string; detail: string }[];
}) {
  return (
    <div className="space-y-2 rounded-xl border border-[var(--border)] p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
        {icon} {title}
      </p>
      {items.length === 0 ? (
        <p className="text-xs text-[var(--textSecondary)]">{empty}</p>
      ) : (
        <ul className="space-y-1">
          {items.slice(0, 6).map((i) => (
            <li key={i.name} className="flex justify-between gap-2 text-sm">
              <span className="text-[var(--text)]">{i.name}</span>
              <span className="text-[var(--textSecondary)]">{i.detail}</span>
            </li>
          ))}
          {items.length > 6 && <li className="text-xs text-[var(--textTertiary)]">+{items.length - 6} more</li>}
        </ul>
      )}
    </div>
  );
}

// ── Plan cards ──────────────────────────────────────────────────────────────

/**
 * Learn, Grow and Career, each gated by its own admin switch. A plan that is off
 * still shows (so the candidate knows it exists) but cannot be opened; the
 * server refuses its endpoints regardless.
 */
function PlanCards({
  access,
  report,
  plan,
  onGo,
}: {
  access: ModuleEntitlement | null;
  report: SkillGapReport;
  plan: LearningPlan | null;
  onGo: (path: string) => void;
}) {
  const weak = report.gaps.filter((g) => g.status !== 'NOT_ASSESSED').map((g) => g.skillName);
  const progress = plan ? `${plan.progress.topicsCompleted}/${plan.progress.topicsTotal} topics` : 'Roadmap';
  const cards = [
    {
      key: 'learn',
      title: 'Learn Plan',
      icon: <BookOpen size={20} />,
      text: 'Lessons, AI tutor, practice and a test on every topic for your weak skills.',
      chips: [...(weak.length ? weak.slice(0, 3) : ['Lessons', 'Topic tests']), progress],
      enabled: Boolean(access?.learnEnabled),
      path: `${ROUTES.CANDIDATE.learnForJob(report.jobPrefix)}&section=roadmap`,
      cta: 'Go to Learn Plan',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4">
      {cards.map((c) => (
        <Card key={c.key} className={c.enabled ? '' : 'opacity-70'}>
          <div className="flex h-full flex-col gap-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${
                  c.enabled ? 'bg-[var(--primary)] text-white' : 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]'
                }`}
              >
                {c.icon}
              </span>
              {!c.enabled && (
                <Badge variant="default" size="sm">
                  <Lock size={11} className="mr-1 inline" />
                  Unavailable
                </Badge>
              )}
            </div>
            <p className="text-base font-semibold text-[var(--text)]">{c.title}</p>
            <p className="text-sm text-[var(--textSecondary)]">{c.text}</p>
            <div className="flex flex-wrap gap-1">
              {c.chips.map((chip) => (
                <Badge key={chip} variant={c.enabled ? 'primary' : 'default'} size="sm">
                  {chip}
                </Badge>
              ))}
            </div>
            <div className="mt-auto pt-2">
              {c.enabled ? (
                <Button className="w-full" rightIcon={<ArrowRight size={16} />} onClick={() => onGo(c.path)}>
                  {c.cta}
                </Button>
              ) : (
                <p className="text-xs text-[var(--textSecondary)]">
                  Not enabled for you. Ask the iSignTech team to enable it.
                </p>
              )}
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}

// ── Where to improve ────────────────────────────────────────────────────────

const PRIORITY_VARIANT = { HIGH: 'error', MEDIUM: 'warning', LOW: 'info' } as const;

const stageLevel = (stage: string) => stage.split('_')[0];

function WeakAreas({ report }: { report: SkillGapReport }) {
  const scored = report.gaps.filter((g) => g.status !== 'NOT_ASSESSED');
  const untested = report.gaps.filter((g) => g.status === 'NOT_ASSESSED');
  return (
    <Card>
      <div className="space-y-4 p-5">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-[var(--warning)]" />
          <h3 className="text-base font-semibold text-[var(--text)]">Where you need to improve</h3>
        </div>
        {scored.length === 0 ? (
          <p className="text-sm text-[var(--textSecondary)]">
            No weak areas in your scored results — every assessed skill met the {TARGET}% target.
          </p>
        ) : (
          <ul className="space-y-3">
            {scored.map((g) => (
              <GapRow key={g.id} gap={g} />
            ))}
          </ul>
        )}
        {untested.length > 0 && (
          <div className="space-y-2 border-t border-[var(--border)] pt-4">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
              <HelpCircle size={15} /> Not tested yet
            </p>
            <p className="text-xs text-[var(--textSecondary)]">
              The job needs these, but no question tested them — this is a gap in coverage, not a low mark.
            </p>
            <div className="flex flex-wrap gap-2">
              {untested.map((g) => (
                <Badge key={g.id} variant="default" size="sm">
                  {g.skillName}
                </Badge>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

function GapRow({ gap }: { gap: SkillGapItem }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? gap.evidence : gap.evidence.slice(0, 2);
  return (
    <li className="space-y-2 rounded-xl border border-[var(--border)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[var(--text)]">{gap.skillName}</span>
          <Badge variant={PRIORITY_VARIANT[gap.priority]} size="sm">
            {gap.priority.toLowerCase()} priority
          </Badge>
          <span className="text-xs text-[var(--textTertiary)]">from {stageLevel(gap.sourceStage)}</span>
        </div>
        <span className={`text-sm font-bold ${scoreTone(gap.currentScore)}`}>
          {gap.currentScore}% <span className="font-normal text-[var(--textTertiary)]">/ {gap.targetScore}%</span>
        </span>
      </div>
      <div className="relative h-1.5 overflow-hidden rounded-full bg-[var(--surfaceHover)]">
        <div
          className={`h-full rounded-full ${gap.status === 'WEAK' ? 'bg-[var(--error)]' : 'bg-[var(--warning)]'}`}
          style={{ width: `${Math.min(100, gap.currentScore ?? 0)}%` }}
        />
        <div className="absolute top-0 h-full w-0.5 bg-[var(--text)]" style={{ left: `${gap.targetScore}%` }} aria-hidden />
      </div>
      {shown.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--textSecondary)]">
          {shown.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
      {gap.evidence.length > 2 && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-xs font-medium text-[var(--primary)] hover:underline"
        >
          {expanded ? 'Show less' : `Show all ${gap.evidence.length} pieces of evidence`}
        </button>
      )}
      {gap.recommendedAction && (
        <p className="text-sm text-[var(--text)]">
          <strong>What to do:</strong> {gap.recommendedAction}
        </p>
      )}
    </li>
  );
}

function Strengths({ report }: { report: SkillGapReport }) {
  if (report.strengths.length === 0) return null;
  return (
    <Card>
      <div className="space-y-3 p-5">
        <div className="flex items-center gap-2">
          <ThumbsUp className="h-5 w-5 text-[var(--success)]" />
          <h3 className="text-base font-semibold text-[var(--text)]">Your strengths</h3>
        </div>
        <ul className="space-y-2">
          {report.strengths.map((s) => (
            <li key={s.skillName} className="flex items-center justify-between gap-2 text-sm">
              <span className="text-[var(--text)]">{s.skillName}</span>
              <span className="font-semibold text-[var(--success)]">{s.score}%</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

// ── Suggested plan ──────────────────────────────────────────────────────────

const STATUS_ICON = {
  COMPLETED: <CheckCircle2 size={15} className="text-[var(--success)]" />,
  IN_PROGRESS: <CircleDot size={15} className="text-[var(--primary)]" />,
  NOT_STARTED: <Circle size={15} className="text-[var(--textTertiary)]" />,
};

function SuggestedPlan({
  plan,
  gapsCount,
  building,
  onBuild,
  onOpen,
}: {
  plan: LearningPlan | null;
  gapsCount: number;
  building: boolean;
  onBuild: () => void;
  onOpen: (topicId?: string) => void;
}) {
  return (
    <Card>
      <div className="space-y-4 p-5">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-[var(--primary)]" />
          <h3 className="text-base font-semibold text-[var(--text)]">Your suggested learning plan</h3>
        </div>
        {!plan ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--textSecondary)]">
              {gapsCount > 0
                ? `Turn your ${gapsCount} weak area${gapsCount === 1 ? '' : 's'} into a step-by-step plan: lessons in the style of W3Schools, an MCQ test on every topic, and a final test. Building the plan is free.`
                : 'Build a plan from your results to keep improving. It is free.'}
            </p>
            <Button isLoading={building} leftIcon={<Sparkles size={16} />} onClick={onBuild}>
              Build my learning plan
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <div className="mb-1 flex justify-between text-xs text-[var(--textSecondary)]">
                <span>
                  {plan.progress.topicsCompleted} of {plan.progress.topicsTotal} topics completed
                </span>
                <span>{plan.progress.percentComplete}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--surfaceHover)]">
                <div
                  className="h-full rounded-full bg-[var(--primary)]"
                  style={{ width: `${plan.progress.percentComplete}%` }}
                />
              </div>
            </div>
            <ol className="space-y-1">
              {plan.topics.slice(0, 8).map((t, i) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(t.id)}
                    className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-[var(--surfaceHover)]"
                  >
                    <span className="mt-0.5">{STATUS_ICON[t.status]}</span>
                    <span className="flex-1 text-[var(--text)]">
                      <span className="text-[var(--textTertiary)]">{i + 1}.</span> {t.title}
                      <span className="block text-xs text-[var(--textSecondary)]">{t.skillName}</span>
                    </span>
                    {t.testScore != null && (
                      <span className="text-xs text-[var(--textSecondary)]">{t.testScore}%</span>
                    )}
                  </button>
                </li>
              ))}
            </ol>
            {plan.topics.length > 8 && (
              <p className="text-xs text-[var(--textSecondary)]">+{plan.topics.length - 8} more topics</p>
            )}
            {plan.outdated && (
              <p className="text-xs text-[var(--warning)]">You have newer results — update the plan from Learn.</p>
            )}
            <Button rightIcon={<ArrowRight size={16} />} onClick={() => onOpen()}>
              Continue learning
            </Button>
          </div>
        )}
        <p className="text-xs text-[var(--textTertiary)]">
          Learning improves your readiness; it does not guarantee a hiring decision.{' '}
          <Link to={ROUTES.CANDIDATE.LEARN} className="text-[var(--primary)] hover:underline">
            Open Learn
          </Link>
        </p>
      </div>
    </Card>
  );
}

// ── L1 attempts (per-question detail) ───────────────────────────────────────

function AttemptsTable({ attempts, onOpen }: { attempts: Result[]; onOpen: (r: Result) => void }) {
  return (
    <div className="space-y-2">
      <h3 className="text-base font-semibold text-[var(--text)]">L1 assessment attempts</h3>
      <Card padding="none">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[var(--border)]">
                <th className="px-6 py-3 text-left text-sm font-semibold text-[var(--textSecondary)]">Assessment</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-[var(--textSecondary)]">Job</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-[var(--textSecondary)]">Date</th>
                <th className="px-6 py-3" aria-label="Open" />
              </tr>
            </thead>
            <tbody>
              {attempts.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => onOpen(r)}
                  className="cursor-pointer border-b border-[var(--border)] transition-colors last:border-b-0 hover:bg-[var(--surface1)]"
                >
                  <td className="px-6 py-3">
                    <Badge variant={r.assessmentType === 'APTITUDE' ? 'info' : 'warning'} size="sm">
                      {r.assessmentType}
                    </Badge>
                  </td>
                  <td className="px-6 py-3 text-sm text-[var(--text)]">{r.jobPrefix || '-'}</td>
                  <td className="px-6 py-3 text-sm text-[var(--textSecondary)]">
                    {r.createdAt ? formatDate(r.createdAt) : '-'}
                  </td>
                  <td className="px-6 py-3">
                    <ChevronRight size={18} className="text-[var(--textTertiary)]" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function errorText(err: unknown, fallback: string) {
  return err instanceof LearningServiceError ? err.message : fallback;
}
