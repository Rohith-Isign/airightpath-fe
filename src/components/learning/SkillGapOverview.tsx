import { AlertTriangle, BookOpen, CheckCircle2, ClipboardCheck, FileSearch, GraduationCap, NotebookPen, Target, UserCheck } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import type {
  LearningDashboard,
  LearningPlan,
  SkillGapItem,
  SkillGapReport,
} from '@/types/learning.types';

const PRIORITY_VARIANT = { HIGH: 'error', MEDIUM: 'warning', LOW: 'info' } as const;
const STATUS_LABEL = { WEAK: 'Weak', PARTIAL: 'Partly shown', NOT_ASSESSED: 'Not assessed' } as const;

function stageLabel(stage: string): string {
  return stage.replace(/_/g, ' ').replace(/\bL(\d)\b/, 'L$1');
}

/**
 * The learning dashboard and the evidence behind the plan.
 *
 * Business rules shown here:
 * - Every gap lists the evidence it came from (question numbers, what was missed).
 * - "Not assessed" is shown without a score: the interview never tested it, which
 *   is a gap in coverage, not a low mark.
 * - Sources say how many questions went unanswered and whether a person reviewed
 *   the result, so the candidate can see how solid the evidence is.
 */
export function SkillGapOverview({
  report,
  dashboard,
  plan,
}: {
  report: SkillGapReport | null;
  dashboard: LearningDashboard | null;
  plan: LearningPlan | null;
}) {
  return (
    <div className="space-y-6">
      {dashboard && <DashboardStats dashboard={dashboard} plan={plan} />}

      {report && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Target className="h-4 w-4 text-[var(--primary)]" />
                Where to improve — {report.jobTitle}
              </CardTitle>
              <p className="text-xs text-[var(--textSecondary)]">{report.disclaimer}</p>
            </CardHeader>
            <CardContent className="space-y-3">
              {report.gaps.length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-[var(--textSecondary)]">
                  <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                  Every skill in your results met the target. Keep practising to stay sharp.
                </p>
              ) : (
                report.gaps.map((gap) => <GapCard key={gap.id} gap={gap} />)
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                  Your strengths
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {report.strengths.length === 0 ? (
                  <p className="text-sm text-[var(--textSecondary)]">No skill reached the target yet.</p>
                ) : (
                  report.strengths.map((s) => (
                    <div key={s.skillName} className="rounded-lg border border-[var(--border)] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[var(--text)]">{s.skillName}</span>
                        <Badge variant="success" size="sm">
                          {s.score}/100
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--textSecondary)]">{s.evidence}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileSearch className="h-4 w-4 text-[var(--primary)]" />
                  Evidence used
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {report.sources.length === 0 ? (
                  <p className="text-sm text-[var(--textSecondary)]">No scored results for this job yet.</p>
                ) : (
                  report.sources.map((src, i) => (
                    <div key={i} className="rounded-lg border border-[var(--border)] p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[var(--text)]">{src.label}</span>
                        {src.overallScore != null && (
                          <Badge variant="default" size="sm">
                            {src.overallScore}/100
                          </Badge>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--textSecondary)]">
                        {src.completedAt && <span>{new Date(src.completedAt).toLocaleDateString()}</span>}
                        {src.unansweredCount > 0 && (
                          <span className="text-[var(--warning)]">
                            {src.unansweredCount} unanswered
                            {src.unansweredTopics.length > 0 && ` (${src.unansweredTopics.slice(0, 3).join(', ')})`}
                          </span>
                        )}
                        {src.humanReviewed && (
                          <span className="inline-flex items-center gap-1">
                            <UserCheck size={12} /> Reviewed by the hiring team
                          </span>
                        )}
                        {!src.humanReviewed && src.needsHumanReview && <span>Awaiting human review</span>}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function GapCard({ gap }: { gap: SkillGapItem }) {
  const notAssessed = gap.status === 'NOT_ASSESSED';
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-[var(--text)]">{gap.skillName}</span>
          <Badge variant={PRIORITY_VARIANT[gap.priority]} size="sm">
            {gap.priority} priority
          </Badge>
          <Badge variant={notAssessed ? 'secondary' : 'warning'} size="sm">
            {STATUS_LABEL[gap.status]}
          </Badge>
        </div>
        <span className="text-xs text-[var(--textSecondary)]">{stageLabel(gap.sourceStage)}</span>
      </div>

      {notAssessed ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-[var(--textSecondary)]">
          <AlertTriangle size={12} /> No score — this was never tested, so it is shown apart from low marks.
        </p>
      ) : (
        <div className="mt-3 space-y-1">
          <div className="flex justify-between text-xs text-[var(--textSecondary)]">
            <span>Your score {gap.currentScore}/100</span>
            <span>Target {gap.targetScore}</span>
          </div>
          <ProgressBar value={gap.currentScore ?? 0} max={100} />
        </div>
      )}

      {gap.evidence.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-[var(--textSecondary)]">
          {gap.evidence.slice(0, 5).map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
      {gap.questionNumbers.length > 0 && (
        <p className="mt-2 text-xs text-[var(--textTertiary)]">
          From interview question{gap.questionNumbers.length > 1 ? 's' : ''} {gap.questionNumbers.join(', ')}
        </p>
      )}
      {gap.recommendedAction && (
        <p className="mt-2 text-xs text-[var(--text)]">
          <strong>Suggested action:</strong> {gap.recommendedAction}
        </p>
      )}
    </div>
  );
}

function DashboardStats({ dashboard, plan }: { dashboard: LearningDashboard; plan: LearningPlan | null }) {
  const accuracy =
    dashboard.practiceAnswered > 0 ? Math.round((dashboard.practiceCorrect * 100) / dashboard.practiceAnswered) : null;
  const stats = [
    {
      icon: <BookOpen className="h-4 w-4" />,
      label: 'Topics completed',
      value: plan ? `${plan.progress.topicsCompleted}/${plan.progress.topicsTotal}` : '—',
    },
    {
      icon: <ClipboardCheck className="h-4 w-4" />,
      label: 'Practice accuracy',
      value: accuracy == null ? '—' : `${accuracy}%`,
      hint: `${dashboard.practiceAnswered} answered`,
    },
    { icon: <NotebookPen className="h-4 w-4" />, label: 'Notes', value: String(dashboard.notesCount) },
    {
      icon: <GraduationCap className="h-4 w-4" />,
      label: 'Coaching sessions',
      value: String(dashboard.professorSessions),
      hint: dashboard.averageMastery != null ? `avg mastery ${dashboard.averageMastery}%` : undefined,
    },
  ];
  return (
    <div className="space-y-3">
      {plan && plan.progress.topicsTotal > 0 && (
        <Card>
          <CardContent className="space-y-2 p-5">
            <div className="flex justify-between text-sm">
              <span className="font-medium text-[var(--text)]">Plan progress</span>
              <span className="text-[var(--textSecondary)]">{plan.progress.percentComplete}%</span>
            </div>
            <ProgressBar value={plan.progress.percentComplete} max={100} />
          </CardContent>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardContent className="p-4">
              <p className="flex items-center gap-1.5 text-xs text-[var(--textSecondary)]">
                {s.icon}
                {s.label}
              </p>
              <p className="mt-1 text-2xl font-bold text-[var(--text)]">{s.value}</p>
              {s.hint && <p className="text-xs text-[var(--textTertiary)]">{s.hint}</p>}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
