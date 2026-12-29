import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, ClipboardList, Loader2, Target, Trophy, Video } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useMyResults } from '@/hooks/useMyResults';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import { formatDate, scorePercent } from '@/utils/format.utils';
import { assessmentTypeBadgeLabel } from '@/utils/exam-duration.utils';
import { INTERVIEW_ROUND_LABELS } from '@/types/interview.types';
import type { InterviewRound, InterviewSchedule } from '@/types/interview.types';

const TH = 'text-left px-6 py-4 text-sm font-semibold text-[var(--textSecondary)]';
const ROW =
  'border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--surface1)] transition-colors cursor-pointer';

const INTERVIEW_LEVELS: { round: InterviewRound; short: string }[] = [
  { round: 'L2_TECHNICAL', short: 'L2' },
  { round: 'L3_ADVANCED_TECHNICAL', short: 'L3' },
  { round: 'L4_MANAGERIAL', short: 'L4' },
];

function recommendationVariant(rec?: string): 'success' | 'warning' | 'error' {
  if (rec === 'STRONG_HIRE' || rec === 'HIRE') return 'success';
  if (rec === 'NO_HIRE') return 'warning';
  return 'error';
}

/** True only when the backend returned released evaluation data (not a redacted placeholder row). */
function hasReleasedInterviewResult(iv: InterviewSchedule): boolean {
  return (
    iv.evaluation != null ||
    Boolean(iv.evaluationJson) ||
    Boolean(iv.interviewResult) ||
    Boolean(iv.overriddenResult)
  );
}

function LevelHeading({
  icon,
  short,
  title,
  count,
}: {
  icon: ReactNode;
  short: string;
  title: string;
  count: number;
}) {
  return (
    <h2 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-[var(--text)]">
      {icon}
      <span>{short}</span>
      <span className="font-normal text-[var(--textSecondary)]">— {title}</span>
      <Badge variant="info" size="sm">
        {count}
      </Badge>
    </h2>
  );
}

/**
 * Candidate Results page (`/candidate/results`).
 * Displays ONLY released L1, L2, L3, and L4 results — no plans, no unreleased jobs,
 * no redacted interview placeholders, and no empty sections.
 */
export function ResultsListPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const { assessmentResults, interviews, loading, assessmentLoadError, interviewLoadError } = useMyResults(user?.email);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  const releasedInterviews = interviews.filter(hasReleasedInterviewResult);
  const hasAnyReleasedResult = assessmentResults.length > 0 || releasedInterviews.length > 0;

  if (!hasAnyReleasedResult && !assessmentLoadError && !interviewLoadError) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-bold text-[var(--text)]">My Results</h1>
        <div className="py-16 text-center">
          <Trophy className="mx-auto mb-4 h-12 w-12 text-[var(--textTertiary)]" />
          <p className="text-lg font-medium text-[var(--text)]">No results released yet</p>
          <p className="mt-1 text-[var(--textSecondary)]">
            Your L1, L2, L3, and L4 results will appear here once released by the admin.
          </p>
        </div>
      </div>
    );
  }

  // Schedules booked before rounds existed carry no round and are the technical round.
  const byRound = (round: InterviewRound) =>
    releasedInterviews.filter((iv) => (iv.round ?? 'L2_TECHNICAL') === round);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-[var(--text)]">My Results</h1>
        {hasAnyReleasedResult && (
          <Button leftIcon={<Target size={16} />} onClick={() => navigate(ROUTES.CANDIDATE.SKILL_GAP)}>
            Skill Gap
          </Button>
        )}
      </div>

      {(assessmentLoadError || interviewLoadError) && (
        <Card padding="none">
          <p className="px-6 py-4 text-sm text-[var(--textSecondary)]">
            Some results could not be loaded right now. Please refresh to try again.
          </p>
        </Card>
      )}

      {/* L1 — aptitude and coding assessments (shown ONLY when released) */}
      {assessmentResults.length > 0 && (
        <section className="space-y-3">
          <LevelHeading
            icon={<ClipboardList size={20} className="text-[var(--primary)]" />}
            short="L1"
            title="Assessments (Aptitude, Coding & Expert DSA)"
            count={assessmentResults.length}
          />
          <Card padding="none">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th className={TH}>Assessment Type</th>
                    <th className={TH}>Job</th>
                    <th className={TH}>Score</th>
                    <th className={TH}>Date</th>
                    <th className={TH} />
                  </tr>
                </thead>
                <tbody>
                  {assessmentResults.map((result) => {
                    const date = result.submittedAt ?? result.createdAt;
                    return (
                      <tr
                        key={result.id}
                        onClick={() => navigate(`/candidate/results/${result.id}`, { state: { result } })}
                        className={ROW}
                      >
                        <td className="px-6 py-4">
                          <Badge
                            variant={
                              result.assessmentType === 'APTITUDE'
                                ? 'info'
                                : result.assessmentType === 'CODING_EXPERT'
                                  ? 'error'
                                  : 'warning'
                            }
                            size="sm"
                          >
                            {assessmentTypeBadgeLabel(result.assessmentType)}
                          </Badge>
                        </td>
                        <td className="px-6 py-4 text-sm text-[var(--text)]">{result.jobPrefix || '-'}</td>
                        <td className="px-6 py-4">
                          <span className="text-sm font-semibold text-[var(--text)]">
                            {result.score}
                            {result.totalMarks ? ` / ${result.totalMarks}` : ''}
                          </span>
                          {result.percentage !== undefined && (
                            <span className="ml-2 text-xs text-[var(--textSecondary)]">({result.percentage}%)</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-sm text-[var(--textSecondary)]">
                          {date ? formatDate(date) : '-'}
                        </td>
                        <td className="px-6 py-4">
                          <ChevronRight size={18} className="text-[var(--textTertiary)]" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </section>
      )}

      {/* L2, L3, L4 — shown ONLY when released */}
      {INTERVIEW_LEVELS.map(({ round, short }) => {
        const rows = byRound(round);
        if (rows.length === 0) return null;
        const title = INTERVIEW_ROUND_LABELS[round].replace(/^L\d\s—\s/, '');
        return (
          <section key={round} className="space-y-3">
            <LevelHeading
              icon={<Video size={20} className="text-[var(--primary)]" />}
              short={short}
              title={`${title} Interview`}
              count={rows.length}
            />
            <Card padding="none">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[var(--border)]">
                      <th className={TH}>Job</th>
                      <th className={TH}>Score</th>
                      <th className={TH}>Outcome</th>
                      <th className={TH}>Date</th>
                      <th className={TH} />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((iv) => (
                      <tr
                        key={iv.id}
                        onClick={() => navigate(ROUTES.CANDIDATE.INTERVIEW_SUMMARY, { state: { interview: iv } })}
                        className={ROW}
                      >
                        <td className="px-6 py-4 text-sm text-[var(--text)]">{iv.jobPrefix || '-'}</td>
                        <td className="px-6 py-4 text-sm font-semibold text-[var(--text)]">
                          {scorePercent(iv.evaluation?.overallScore)}
                        </td>
                        <td className="px-6 py-4">
                          {iv.evaluation?.recommendation ? (
                            <Badge variant={recommendationVariant(iv.evaluation.recommendation)} size="sm">
                              {iv.evaluation.recommendation.replace(/_/g, ' ')}
                            </Badge>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="px-6 py-4 text-sm text-[var(--textSecondary)]">
                          {formatDate(iv.endedAt ?? iv.assignedAt)}
                        </td>
                        <td className="px-6 py-4">
                          <ChevronRight size={18} className="text-[var(--textTertiary)]" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </section>
        );
      })}
    </div>
  );
}
