import { useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Flame,
  Loader2,
  Target,
  XCircle,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { learningService } from '@/services/learning.service';
import type { AdminCandidateLearningSummary } from '@/types/learning.types';

/**
 * Staff tracking panel inside Admin → User Details showing:
 * - How much the candidate has learned on each saved job roadmap
 * - Every admin-entered skill's completion %, baseline score, and MCQ test scores
 * - Day-by-day learning and assessment activity (topics started/completed, tests taken/passed, practice solved)
 * - Recent submitted MCQ / re-test / final exam attempts
 */
export function CandidateLearningTracker({ email }: { email: string }) {
  const [summaries, setSummaries] = useState<AdminCandidateLearningSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedPrefix, setSelectedPrefix] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    setSummaries(null);
    setError(null);
    learningService.admin
      .getCandidateProgress(email)
      .then((data) => {
        if (cancelled) return;
        setSummaries(data ?? []);
        if (data && data.length > 0) {
          setSelectedPrefix(data[0].jobPrefix);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not load learning progress.');
      });
    return () => {
      cancelled = true;
    };
  }, [email]);

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen size={18} className="text-[var(--primary)]" /> Learning & Daily Assessment Tracking
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-[var(--textSecondary)]">{error}</p>
        </CardContent>
      </Card>
    );
  }

  if (summaries === null) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-8 text-sm text-[var(--textSecondary)]">
          <Loader2 size={16} className="animate-spin text-[var(--primary)]" /> Loading learning tracker…
        </CardContent>
      </Card>
    );
  }

  if (summaries.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen size={18} className="text-[var(--primary)]" /> Learning & Daily Assessment Tracking
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-[var(--textSecondary)]">
            This candidate has not built an interview roadmap or submitted learning assessments yet.
          </p>
        </CardContent>
      </Card>
    );
  }

  const current = summaries.find((s) => s.jobPrefix === selectedPrefix) ?? summaries[0];
  const maxDailyTotal = Math.max(
    1,
    ...current.dailyActivity.map((d) => d.topicsCompleted + d.testsTaken + d.practiceSolved),
  );

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Activity size={18} className="text-[var(--primary)]" /> Learning & Daily Assessment Tracking
          </CardTitle>
          <p className="mt-1 text-xs text-[var(--textSecondary)]">
            Live roadmap completion, MCQ test scores, and daily study history for {email}.
          </p>
        </div>

        {summaries.length > 1 && (
          <select
            aria-label="Select job roadmap"
            value={current.jobPrefix}
            onChange={(e) => setSelectedPrefix(e.target.value)}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--text)]"
          >
            {summaries.map((s) => (
              <option key={s.jobPrefix || 'none'} value={s.jobPrefix}>
                {s.jobTitle} ({s.jobPrefix || 'Practice'})
              </option>
            ))}
          </select>
        )}
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Top KPI tiles */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile
            icon={<Target size={16} className="text-emerald-600" />}
            label="Roadmap Progress"
            value={`${current.percentComplete}%`}
            sub={`${current.topicsCompleted}/${current.topicsTotal} topics completed`}
          />
          <StatTile
            icon={<Award size={16} className="text-indigo-600" />}
            label="Avg Test Score"
            value={current.avgTestScore != null ? `${current.avgTestScore}%` : '—'}
            sub={`${current.testsPassed}/${current.testsTaken} tests passed`}
          />
          <StatTile
            icon={<CheckCircle2 size={16} className="text-teal-600" />}
            label="Practice Questions"
            value={`${current.practiceCorrect}/${current.practiceAnswered}`}
            sub="MCQs solved correctly"
          />
          <StatTile
            icon={<Flame size={16} className="text-amber-500" />}
            label="Daily Streak"
            value={`${current.currentStreakDays} day${current.currentStreakDays === 1 ? '' : 's'}`}
            sub={current.hasPlan ? `Job: ${current.jobPrefix}` : 'No roadmap saved yet'}
          />
        </div>

        {/* Required Skills Progress Table */}
        {current.skills.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--text)]">Skill-by-Skill Progress</h3>
              {current.requiredSkills.length > 0 && (
                <span className="text-xs text-[var(--textSecondary)]">
                  Admin job skills: {current.requiredSkills.join(', ')}
                </span>
              )}
            </div>
            <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="w-full min-w-[600px] border-collapse text-sm">
                <thead className="bg-[var(--surface1)] text-left text-xs font-semibold text-[var(--textSecondary)]">
                  <tr>
                    <th className="px-4 py-2.5">Skill</th>
                    <th className="px-4 py-2.5">Interview Score</th>
                    <th className="px-4 py-2.5">Topics Learned</th>
                    <th className="px-4 py-2.5">Avg Test Score</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {current.skills.map((sk) => (
                    <tr key={sk.skillName} className="border-t border-[var(--border)]">
                      <td className="px-4 py-3 font-semibold text-[var(--text)]">{sk.skillName}</td>
                      <td className="px-4 py-3 text-[var(--textSecondary)] tabular-nums">
                        {sk.baselineScore != null ? `${sk.baselineScore}%` : 'Not assessed'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${sk.percentComplete}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-[var(--text)] tabular-nums">
                            {sk.topicsCompleted}/{sk.topicsTotal} ({sk.percentComplete}%)
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[var(--text)] tabular-nums">
                        {sk.avgTestScore != null ? `${sk.avgTestScore}%` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          size="sm"
                          variant={
                            sk.status === 'COMPLETED'
                              ? 'success'
                              : sk.status === 'IN_PROGRESS'
                                ? 'warning'
                                : 'secondary'
                          }
                        >
                          {sk.status.replace(/_/g, ' ')}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Daily Learning & Assessment Log */}
        <section className="space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-[var(--text)]">
            <CalendarDays size={15} className="text-[var(--primary)]" /> Daily Learning & Assessment Activity
          </h3>
          {current.dailyActivity.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border)] p-4 text-xs text-[var(--textSecondary)]">
              No daily learning or assessment activity recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="w-full min-w-[600px] border-collapse text-sm">
                <thead className="bg-[var(--surface1)] text-left text-xs font-semibold text-[var(--textSecondary)]">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Activity</th>
                    <th className="px-4 py-2.5">Topics</th>
                    <th className="px-4 py-2.5">Tests (Pass / Taken)</th>
                    <th className="px-4 py-2.5">Avg Score</th>
                    <th className="px-4 py-2.5">Practice Solved</th>
                  </tr>
                </thead>
                <tbody>
                  {current.dailyActivity.map((d) => {
                    const totalWork = d.topicsCompleted + d.testsTaken + d.practiceSolved;
                    const barPct = Math.round((totalWork * 100) / maxDailyTotal);
                    return (
                      <tr key={d.date} className="border-t border-[var(--border)]">
                        <td className="px-4 py-2.5 font-medium text-[var(--text)] tabular-nums">{d.date}</td>
                        <td className="px-4 py-2.5">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                            <div
                              className="h-full rounded-full bg-[var(--primary)]"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-[var(--text)] tabular-nums">
                          {d.topicsCompleted} done · {d.topicsStarted} started
                        </td>
                        <td className="px-4 py-2.5 text-xs text-[var(--text)] tabular-nums">
                          {d.testsPassed}/{d.testsTaken}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-[var(--text)] tabular-nums">
                          {d.avgTestScore != null ? `${d.avgTestScore}%` : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-[var(--text)] tabular-nums">
                          {d.practiceSolved}/{d.practiceAttempted}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Submitted Tests */}
        {current.recentTests.length > 0 && (
          <section className="space-y-2.5">
            <h3 className="text-sm font-bold text-[var(--text)]">Recent MCQ Assessments</h3>
            <ul className="space-y-2">
              {current.recentTests.slice(0, 10).map((t) => (
                <li
                  key={t.testId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface1)] px-4 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text)]">{t.topicTitle}</p>
                    <p className="text-xs text-[var(--textSecondary)]">
                      {t.skillName} · {t.kind}
                      {t.submittedAt ? ` · ${t.submittedAt.slice(0, 10)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[var(--text)] tabular-nums">
                      {t.score ?? 0}% ({t.correctCount ?? 0}/{t.totalQuestions})
                    </span>
                    {t.passed ? (
                      <Badge variant="success" size="sm">
                        <CheckCircle2 size={11} className="mr-1 inline" /> Passed
                      </Badge>
                    ) : (
                      <Badge variant="error" size="sm">
                        <XCircle size={11} className="mr-1 inline" /> Failed
                      </Badge>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardContent>
    </Card>
  );
}

function StatTile({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-4">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--textSecondary)]">
        {icon}
        <span>{label}</span>
      </div>
      <p className="mt-1.5 text-2xl font-extrabold text-[var(--text)] tabular-nums">{value}</p>
      <p className="mt-0.5 text-[11px] text-[var(--textSecondary)]">{sub}</p>
    </div>
  );
}
