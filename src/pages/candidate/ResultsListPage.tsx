import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trophy, Loader2, ChevronRight, Video, ClipboardList, Target, Clock } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useMyResults } from '@/hooks/useMyResults';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import { formatDate, scorePercent } from '@/utils/format.utils';
import { INTERVIEW_ROUND_LABELS } from '@/types/interview.types';
import type { InterviewRound } from '@/types/interview.types';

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

function EmptyLevel({ text }: { text: string }) {
  return (
    <Card padding="none">
      <p className="px-6 py-5 text-sm text-[var(--textSecondary)]">{text}</p>
    </Card>
  );
}

export function ResultsListPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const { assessmentResults, interviews, loading, unreleasedAssessmentJobs, assessmentLoadError, interviewLoadError } = useMyResults(user?.email);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  if (interviews.length === 0 && assessmentResults.length === 0 && unreleasedAssessmentJobs.length === 0 && !assessmentLoadError && !interviewLoadError) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-bold text-[var(--text)]">My Results</h1>
        <div className="text-center py-16">
          <Trophy className="w-12 h-12 mx-auto text-[var(--textTertiary)] mb-4" />
          <p className="text-lg font-medium text-[var(--text)]">No results yet</p>
          <p className="text-[var(--textSecondary)] mt-1">
            Complete assessments or interviews to see your results here.
          </p>
        </div>
      </div>
    );
  }

  // Schedules booked before rounds existed carry no round and are the technical round.
  const byRound = (round: InterviewRound) => interviews.filter((iv) => (iv.round ?? 'L2_TECHNICAL') === round);

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-[var(--text)]">My Results</h1>
        <Button leftIcon={<Target size={16} />} onClick={() => navigate(ROUTES.CANDIDATE.SKILL_GAP)}>
          Skill Gap
        </Button>
      </div>

      {/* L1 — aptitude and coding assessments */}
      <section className="space-y-3">
        <LevelHeading
          icon={<ClipboardList size={20} className="text-[var(--primary)]" />}
          short="L1"
          title="Assessments (Aptitude & Coding)"
          count={assessmentResults.length}
        />
        {unreleasedAssessmentJobs.length > 0 && (
          <Card padding="none">
            <div className="flex items-start gap-3 p-4 sm:p-6" role="status">
              <Clock size={20} className="mt-0.5 shrink-0 text-[var(--textSecondary)]" />
              <div className="min-w-0 space-y-2">
                <p className="font-semibold text-[var(--text)]">Assessment results awaiting release</p>
                <p className="text-sm text-[var(--textSecondary)]">
                  Your assessment results will appear here once the hiring team releases them.
                </p>
                <ul className="space-y-1 text-sm text-[var(--textSecondary)]">
                  {unreleasedAssessmentJobs.map((prefix) => (
                    <li key={prefix} className="break-words">{prefix}</li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>
        )}
        {assessmentLoadError && (
          <EmptyLevel text="Some assessment results could not be loaded. Please refresh the page to try again." />
        )}
        {assessmentResults.length === 0 ? (
          unreleasedAssessmentJobs.length === 0 && !assessmentLoadError ? <EmptyLevel text="No assessment results available yet." /> : null
        ) : (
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
                          <Badge variant={result.assessmentType === 'APTITUDE' ? 'info' : 'warning'} size="sm">
                            {result.assessmentType}
                          </Badge>
                        </td>
                        <td className="px-6 py-4 text-sm text-[var(--text)]">{result.jobPrefix || '-'}</td>
                        <td className="px-6 py-4">
                          <span className="text-sm font-semibold text-[var(--text)]">
                            {result.score}
                            {result.totalMarks ? ` / ${result.totalMarks}` : ''}
                          </span>
                          {result.percentage !== undefined && (
                            <span className="text-xs text-[var(--textSecondary)] ml-2">({result.percentage}%)</span>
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
        )}
      </section>

      {/* L2, L3, L4 — one section per interview round */}
      {INTERVIEW_LEVELS.map(({ round, short }) => {
        const rows = byRound(round);
        const title = INTERVIEW_ROUND_LABELS[round].replace(/^L\d\s—\s/, '');
        return (
          <section key={round} className="space-y-3">
            <LevelHeading
              icon={<Video size={20} className="text-[var(--primary)]" />}
              short={short}
              title={`${title} Interview`}
              count={rows.length}
            />
            {rows.length === 0 ? (
              <EmptyLevel text={interviewLoadError ? 'Interview results could not be loaded. Please refresh the page to try again.' : `No ${short} interview taken yet.`} />
            ) : (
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
            )}
          </section>
        );
      })}
    </div>
  );
}
