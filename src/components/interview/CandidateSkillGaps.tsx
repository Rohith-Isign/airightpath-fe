import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Loader2,
  Minus,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ROUTES } from '@/config/routes';
import type { GapTrend, SkillGap, SkillGapAnalysis } from '@/utils/skill-gap.utils';
import type { SkillGapPriority } from '@/types/learning.types';

interface Props {
  analysis: SkillGapAnalysis | null;
  /** Earlier records are still loading; the gaps shown so far come from this interview. */
  loadingHistory: boolean;
  /** Earlier records could not be read, so the gaps rest on this interview alone. */
  historyUnavailable: boolean;
  /** Where the Learning screen should open: the job this interview was for. */
  jobPrefix?: string;
}

const PRIORITY: Record<SkillGapPriority, { label: string; variant: 'error' | 'warning' | 'info'; bar: string }> = {
  HIGH: { label: 'High priority', variant: 'error', bar: 'bg-red-500' },
  MEDIUM: { label: 'Medium priority', variant: 'warning', bar: 'bg-amber-500' },
  LOW: { label: 'Low priority', variant: 'info', bar: 'bg-sky-500' },
};

const TREND: Record<GapTrend, { label: string; icon: typeof Minus; className: string } | null> = {
  NEW: null,
  STEADY: { label: 'No change since last time', icon: Minus, className: 'text-[var(--textTertiary)]' },
  IMPROVING: { label: 'Improving', icon: TrendingUp, className: 'text-emerald-600 dark:text-emerald-400' },
  DECLINING: { label: 'Slipping', icon: TrendingDown, className: 'text-red-600 dark:text-red-400' },
};

/** What to tell the candidate to do about a gap the grader gave no advice on. */
function fallbackAdvice(gap: SkillGap): string {
  const notShown = gap.evidence[0]?.notShown;
  return notShown
    ? `This skill is needed for the role but did not come up in your answers. Learn the fundamentals of ${gap.skill} and practise explaining it aloud.`
    : `Review the fundamentals of ${gap.skill}, then practise answering questions on it out loud.`;
}

function GapRow({ gap }: { gap: SkillGap }) {
  const [open, setOpen] = useState(false);
  const p = PRIORITY[gap.priority];
  const trend = TREND[gap.trend];
  const TrendIcon = trend?.icon;

  return (
    <li className="rounded-lg border border-[var(--border)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-[var(--text)]">{gap.skill}</span>
        <div className="flex items-center gap-2">
          {trend && TrendIcon && (
            <span className={`flex items-center gap-1 text-xs ${trend.className}`}>
              <TrendIcon size={14} />
              {trend.label}
            </span>
          )}
          <Badge variant={p.variant} size="sm">
            {p.label}
          </Badge>
        </div>
      </div>

      {/* Current score against the target, so the size of the gap is visible at a glance. */}
      <div className="mt-3">
        <div className="relative h-2 w-full rounded-full bg-[var(--surface1)]">
          <div
            className={`h-full rounded-full ${p.bar}`}
            style={{ width: `${gap.currentScore}%` }}
            role="progressbar"
            aria-valuenow={gap.currentScore}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${gap.skill} score`}
          />
          <div
            className="absolute -top-1 h-4 w-0.5 bg-[var(--text)]"
            style={{ left: `${gap.targetScore}%` }}
            title={`Target ${gap.targetScore}%`}
          />
        </div>
        <div className="mt-1 flex justify-between text-xs text-[var(--textTertiary)]">
          <span>You: {gap.currentScore}%</span>
          <span>Target: {gap.targetScore}%</span>
        </div>
      </div>

      <p className="mt-2 text-xs text-[var(--textSecondary)]">
        {gap.observations > 1
          ? `Below target in ${gap.timesBelowTarget} of ${gap.observations} records.`
          : 'Found in this interview.'}
      </p>

      {gap.evidence.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="mt-2 flex items-center gap-1 text-xs font-medium text-[var(--primary)]"
            aria-expanded={open}
          >
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            {open ? 'Hide' : 'Show'} where this came from
          </button>
          {open && (
            <ul className="mt-2 space-y-2">
              {gap.evidence.map((e, i) => (
                <li key={i} className="rounded-md bg-[var(--surface1)] p-3 text-xs">
                  <div className="flex justify-between gap-2 text-[var(--textSecondary)]">
                    <span>{e.origin}</span>
                    <span className="font-semibold text-[var(--text)]">{e.score}%</span>
                  </div>
                  {e.note && <p className="mt-1 text-[var(--textTertiary)]">{e.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </li>
  );
}

const MAX_RECOMMENDATIONS = 5;

export function CandidateSkillGaps({ analysis, loadingHistory, historyUnavailable, jobPrefix }: Props) {
  const navigate = useNavigate();
  const learnPath = jobPrefix ? ROUTES.CANDIDATE.learnForJob(jobPrefix) : ROUTES.CANDIDATE.LEARN;

  if (!analysis) {
    return loadingHistory ? (
      <Card>
        <CardContent>
          <div className="flex items-center justify-center gap-3 py-8">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" />
            <span className="text-[var(--textSecondary)]">Analysing your skill gaps...</span>
          </div>
        </CardContent>
      </Card>
    ) : null;
  }

  const { gaps, strengths } = analysis;
  const recommended = gaps.slice(0, MAX_RECOMMENDATIONS);

  return (
    <>
      {/* Skill gaps */}
      <Card>
        <CardHeader>
          <CardTitle>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Target className="h-5 w-5 text-[var(--primary)]" />
                Skill Gaps
              </div>
              <span className="text-xs font-normal text-[var(--textTertiary)]">
                Based on {analysis.interviewsConsidered}{' '}
                {analysis.interviewsConsidered === 1 ? 'interview' : 'interviews'}
                {analysis.assessmentsConsidered > 0 &&
                  ` and ${analysis.assessmentsConsidered} ${
                    analysis.assessmentsConsidered === 1 ? 'assessment' : 'assessments'
                  }`}
              </span>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loadingHistory && (
            <p className="mb-3 flex items-center gap-2 text-xs text-[var(--textTertiary)]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Adding your earlier interviews and assessments...
            </p>
          )}
          {historyUnavailable && !loadingHistory && (
            <p className="mb-3 text-xs text-[var(--textTertiary)]">
              Your earlier records could not be loaded, so these gaps come from this interview only.
            </p>
          )}

          {gaps.length === 0 ? (
            <p className="py-4 text-center text-sm text-[var(--textSecondary)]">
              No skill gaps found — every skill assessed so far is at or above its target. Nice work.
            </p>
          ) : (
            <ul className="space-y-3">
              {gaps.map((gap) => (
                <GapRow key={gap.key} gap={gap} />
              ))}
            </ul>
          )}

          {strengths.length > 0 && (
            <div className="mt-5">
              <p className="mb-2 text-xs font-medium text-[var(--textSecondary)]">On target</p>
              <div className="flex flex-wrap gap-2">
                {strengths.map((s) => (
                  <Badge key={s.skill} variant="success" size="sm">
                    {s.skill} · {s.score}%
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recommended learning + the way into the Learning module */}
      {gaps.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>
              <div className="flex items-center gap-2">
                <GraduationCap className="h-5 w-5 text-[var(--primary)]" />
                Recommended Learning
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3">
              {recommended.map((gap, i) => (
                <li key={gap.key} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-[var(--primary)]/10 text-xs font-semibold text-[var(--primary)]">
                    {i + 1}
                  </span>
                  <div>
                    <p className="text-sm font-medium text-[var(--text)]">{gap.skill}</p>
                    <p className="text-sm text-[var(--textSecondary)]">{gap.recommendation ?? fallbackAdvice(gap)}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-5 flex flex-col gap-3 rounded-lg bg-[var(--surface1)] p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-[var(--textSecondary)]">
                Your Learning plan is built from these gaps, with lessons, an AI tutor and practice questions.
                Access is switched on by your administrator.
              </p>
              <Button
                className="flex-shrink-0"
                leftIcon={<BookOpen size={16} />}
                onClick={() => navigate(learnPath)}
              >
                Go to Learning
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}
