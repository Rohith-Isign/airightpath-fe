import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Circle,
  CircleDot,
  ClipboardList,
  Flame,
  Loader2,
  Maximize2,
  MessageSquareText,
  NotebookPen,
  Send,
  Target,
  X,
  XCircle,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { learningService } from '@/services/learning.service';
import type {
  AdminCandidateLearningSummary,
  AdminTopicProgress,
  LearningUpdate,
} from '@/types/learning.types';

type TopicStatusFilter = 'ALL' | 'COMPLETED' | 'IN_PROGRESS' | 'NOT_STARTED';

function stageLabel(stage?: string | null): string {
  if (stage === 'ADVANCED') return 'Advanced';
  if (stage === 'INTERMEDIATE') return 'Intermediate';
  return 'Basic';
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Staff tracking panel inside Admin → User Details showing:
 * - How much the candidate has learned on each saved job roadmap
 * - Every admin-entered skill's completion %, baseline score, and MCQ test scores
 * - Exact TOPIC-BY-TOPIC completion tracker (where and what is Completed, In Progress, or Not Started)
 * - Day-by-day learning and assessment activity
 * - Recent submitted MCQ / re-test / final exam attempts
 * - Full-screen Expand view (solid opaque surface) for easy review
 */
export function CandidateLearningTracker({ email }: { email: string }) {
  const [summaries, setSummaries] = useState<AdminCandidateLearningSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedPrefix, setSelectedPrefix] = useState<string>('');
  const [topicFilter, setTopicFilter] = useState<TopicStatusFilter>('ALL');
  const [skillFilter, setSkillFilter] = useState<string>('ALL');
  const [fullScreen, setFullScreen] = useState(false);
  const [updates, setUpdates] = useState<LearningUpdate[]>([]);
  const [feedbackDraft, setFeedbackDraft] = useState<Record<string, string>>({});
  const [savingReviewId, setSavingReviewId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSummaries(null);
    setError(null);
    Promise.all([
      learningService.admin.getCandidateProgress(email),
      learningService.admin.getCandidateUpdates(email).catch(() => [] as LearningUpdate[]),
    ])
      .then(([data, updateRows]) => {
        if (cancelled) return;
        setSummaries(data ?? []);
        setUpdates(updateRows ?? []);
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

  const submitReview = async (updateId: string) => {
    const note = (feedbackDraft[updateId] ?? '').trim();
    if (!note) return;
    setSavingReviewId(updateId);
    try {
      const updated = await learningService.admin.reviewUpdate(updateId, note);
      setUpdates((prev) => prev.map((u) => (u.id === updateId ? updated : u)));
      setFeedbackDraft((prev) => ({ ...prev, [updateId]: '' }));
    } finally {
      setSavingReviewId(null);
    }
  };

  useEffect(() => {
    if (!fullScreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullScreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [fullScreen]);

  const current = summaries?.find((s) => s.jobPrefix === selectedPrefix) ?? summaries?.[0] ?? null;
  const topics: AdminTopicProgress[] = useMemo(() => current?.topics ?? [], [current]);

  const filteredTopics = useMemo(() => {
    return topics.filter((t) => {
      if (topicFilter !== 'ALL' && t.status !== topicFilter) return false;
      if (skillFilter !== 'ALL' && t.skillName.toLowerCase() !== skillFilter.toLowerCase()) return false;
      return true;
    });
  }, [topics, topicFilter, skillFilter]);

  const topicCounts = useMemo(
    () => ({
      ALL: topics.length,
      COMPLETED: topics.filter((t) => t.status === 'COMPLETED').length,
      IN_PROGRESS: topics.filter((t) => t.status === 'IN_PROGRESS').length,
      NOT_STARTED: topics.filter((t) => t.status === 'NOT_STARTED').length,
    }),
    [topics],
  );

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen size={18} className="text-[var(--primary)]" /> Learning &amp; Daily Assessment Tracking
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

  if (summaries.length === 0 || !current) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen size={18} className="text-[var(--primary)]" /> Learning &amp; Daily Assessment Tracking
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

  const maxDailyTotal = Math.max(
    1,
    ...current.dailyActivity.map((d) => d.topicsCompleted + d.testsTaken + d.practiceSolved),
  );

  const trackerBody = (
    <div className="space-y-6">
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
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Skill-by-Skill Progress</h3>
            {current.requiredSkills.length > 0 && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Admin job skills: {current.requiredSkills.join(', ')}
              </span>
            )}
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full min-w-[600px] border-collapse text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Skill</th>
                  <th className="px-4 py-2.5">Interview Score</th>
                  <th className="px-4 py-2.5">Topics Learned</th>
                  <th className="px-4 py-2.5">Avg Test Score</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {current.skills.map((sk) => (
                  <tr key={sk.skillName}>
                    <td className="px-4 py-3 font-semibold capitalize text-slate-900 dark:text-white">{sk.skillName}</td>
                    <td className="px-4 py-3 text-slate-600 tabular-nums dark:text-slate-300">
                      {sk.baselineScore != null ? `${sk.baselineScore}%` : 'Not assessed'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                          <div
                            className="h-full rounded-full bg-emerald-600"
                            style={{ width: `${sk.percentComplete}%` }}
                          />
                        </div>
                        <span className="text-xs font-bold text-slate-900 tabular-nums dark:text-white">
                          {sk.topicsCompleted}/{sk.topicsTotal} ({sk.percentComplete}%)
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 tabular-nums dark:text-white">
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

      {/* Exact Topic-by-Topic Completion Tracker (WHERE & WHAT the candidate completed) */}
      {topics.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
              <ClipboardList size={15} className="text-emerald-600" />
              Topic-by-Topic Completion Tracker
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'ALL', label: `All (${topicCounts.ALL})` },
                    { id: 'COMPLETED', label: `Done (${topicCounts.COMPLETED})` },
                    { id: 'IN_PROGRESS', label: `In Progress (${topicCounts.IN_PROGRESS})` },
                    { id: 'NOT_STARTED', label: `Pending (${topicCounts.NOT_STARTED})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTopicFilter(f.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      topicFilter === f.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {current.skills.length > 1 && (
                <select
                  aria-label="Filter topics by skill"
                  value={skillFilter}
                  onChange={(e) => setSkillFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="ALL">All skills</option>
                  {current.skills.map((s) => (
                    <option key={s.skillName} value={s.skillName}>
                      {s.skillName}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full min-w-[760px] border-collapse text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Topic</th>
                  <th className="px-4 py-2.5">Skill</th>
                  <th className="px-4 py-2.5">Level</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Best MCQ</th>
                  <th className="px-4 py-2.5">Attempts</th>
                  <th className="px-4 py-2.5">Started</th>
                  <th className="px-4 py-2.5">Completed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTopics.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-500">
                      No topics match this filter.
                    </td>
                  </tr>
                ) : (
                  filteredTopics.map((tp) => (
                    <tr key={tp.topicId}>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{tp.title}</td>
                      <td className="px-4 py-3 capitalize text-slate-600 dark:text-slate-300">{tp.skillName}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{stageLabel(tp.stage)}</td>
                      <td className="px-4 py-3">
                        {tp.status === 'COMPLETED' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            <CheckCircle2 size={12} /> Completed
                          </span>
                        ) : tp.status === 'IN_PROGRESS' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            <CircleDot size={12} /> In Progress
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            <Circle size={12} /> Not Started
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-bold tabular-nums">
                        {tp.bestTestScore != null ? (
                          <span
                            className={
                              tp.bestTestScore >= 70
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            {tp.bestTestScore}%
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 tabular-nums dark:text-slate-300">
                        {tp.attemptsCount}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {formatDateTime(tp.startedAt)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {formatDateTime(tp.completedAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Daily Learning & Assessment Log */}
      <section className="space-y-2.5">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
          <CalendarDays size={15} className="text-emerald-600" /> Daily Learning &amp; Assessment Activity
        </h3>
        {current.dailyActivity.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
            No daily learning or assessment activity recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full min-w-[600px] border-collapse text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Activity</th>
                  <th className="px-4 py-2.5">Topics</th>
                  <th className="px-4 py-2.5">Tests (Pass / Taken)</th>
                  <th className="px-4 py-2.5">Avg Score</th>
                  <th className="px-4 py-2.5">Practice Solved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {current.dailyActivity.map((d) => {
                  const totalWork = d.topicsCompleted + d.testsTaken + d.practiceSolved;
                  const barPct = Math.round((totalWork * 100) / maxDailyTotal);
                  return (
                    <tr key={d.date}>
                      <td className="px-4 py-2.5 font-medium text-slate-900 tabular-nums dark:text-white">{d.date}</td>
                      <td className="px-4 py-2.5">
                        <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                          <div
                            className="h-full rounded-full bg-emerald-600"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-700 tabular-nums dark:text-slate-200">
                        {d.topicsCompleted} done · {d.topicsStarted} started
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-700 tabular-nums dark:text-slate-200">
                        {d.testsPassed}/{d.testsTaken}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 tabular-nums dark:text-white">
                        {d.avgTestScore != null ? `${d.avgTestScore}%` : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-700 tabular-nums dark:text-slate-200">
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

      {/* Submitted Daily & Weekly Learning Updates */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
            <NotebookPen size={15} className="text-emerald-600" />
            Submitted Daily &amp; Weekly Updates ({updates.length})
          </h3>
        </div>
        {updates.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
            No daily or weekly learning updates submitted by this candidate yet.
          </p>
        ) : (
          <div className="space-y-3">
            {updates.map((u) => (
              <div
                key={u.id}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        u.cadence === 'DAILY'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300'
                      }`}
                    >
                      {u.cadence}
                    </span>
                    <span className="text-xs font-bold text-slate-900 tabular-nums dark:text-white">
                      {u.periodDate}
                    </span>
                    {u.hoursSpent != null && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        · {u.hoursSpent}h
                      </span>
                    )}
                    {u.confidenceLevel != null && (
                      <span className="text-[11px] text-amber-700 dark:text-amber-300">
                        · Confidence {u.confidenceLevel}/5
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {formatDateTime(u.createdAt)}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
                  <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800">
                    <p className="font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Topics</p>
                    <p className="mt-1 whitespace-pre-line text-slate-700 dark:text-slate-200">{u.topicsCovered}</p>
                  </div>
                  <div className="rounded-lg bg-amber-50/60 p-2.5 dark:bg-amber-950/25">
                    <p className="font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">Challenges</p>
                    <p className="mt-1 whitespace-pre-line text-slate-700 dark:text-slate-200">
                      {u.challenges || 'None reported'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-emerald-50/50 p-2.5 dark:bg-emerald-950/25">
                    <p className="font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">Next Steps</p>
                    <p className="mt-1 whitespace-pre-line text-slate-700 dark:text-slate-200">{u.nextSteps}</p>
                  </div>
                </div>

                {u.reviewerNote && (
                  <p className="flex items-start gap-1.5 rounded-lg border-l-4 border-indigo-500 bg-indigo-50/60 px-3 py-2 text-xs text-slate-800 dark:bg-indigo-950/30 dark:text-slate-200">
                    <MessageSquareText size={13} className="mt-0.5 shrink-0 text-indigo-600" />
                    <span>
                      <strong>Feedback ({u.reviewedBy ?? 'Staff'}):</strong> {u.reviewerNote}
                    </span>
                  </p>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={feedbackDraft[u.id] ?? ''}
                    onChange={(e) => setFeedbackDraft((prev) => ({ ...prev, [u.id]: e.target.value }))}
                    placeholder={u.reviewerNote ? 'Update feedback note…' : 'Add mentor/admin feedback note…'}
                    className="h-8 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={savingReviewId === u.id || !(feedbackDraft[u.id] ?? '').trim()}
                    onClick={() => void submitReview(u.id)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Send size={12} /> {savingReviewId === u.id ? 'Saving…' : 'Send'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent Submitted Exams & Assessments (ALL Learning exam types) */}
      {current.recentTests.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            All Learning Exams &amp; Assessments ({current.recentTests.length})
          </h3>
          <ul className="space-y-2">
            {current.recentTests.slice(0, 25).map((t) => (
              <li
                key={t.testId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{t.topicTitle}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.skillName} · {t.kind.replace(/_/g, ' ')}
                    {t.submittedAt ? ` · ${formatDateTime(t.submittedAt)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                    {t.correctCount != null
                      ? `${t.score ?? 0}% (${t.correctCount}/${t.totalQuestions})`
                      : `${t.score ?? 0}%`}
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
    </div>
  );

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      {summaries.length > 1 && (
        <select
          aria-label="Select job roadmap"
          value={current.jobPrefix}
          onChange={(e) => {
            setSelectedPrefix(e.target.value);
            setTopicFilter('ALL');
            setSkillFilter('ALL');
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          {summaries.map((s) => (
            <option key={s.jobPrefix || 'none'} value={s.jobPrefix}>
              {s.jobTitle} ({s.jobPrefix || 'Practice'})
            </option>
          ))}
        </select>
      )}
      {fullScreen ? (
        <button
          type="button"
          onClick={() => setFullScreen(false)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
        >
          <X size={15} /> Close
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setFullScreen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <Maximize2 size={13} /> Full Screen
        </button>
      )}
    </div>
  );

  if (fullScreen) {
    return createPortal(
      <div
        className="fixed inset-0 z-[9999] flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
        role="dialog"
        aria-modal="true"
        aria-label={`Learning tracker for ${email}`}
      >
        <header className="shrink-0 border-b border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
            <div>
              <h2 className="flex items-center gap-2 text-xl font-extrabold text-slate-900 dark:text-white">
                <Activity size={20} className="text-emerald-600" /> Learning &amp; Topic Completion Report
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Candidate: <strong>{email}</strong> · {current.jobTitle} ({current.jobPrefix})
              </p>
            </div>
            {controls}
          </div>
        </header>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-7xl px-5 py-6 sm:px-8">{trackerBody}</div>
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Activity size={18} className="text-[var(--primary)]" /> Learning &amp; Daily Assessment Tracking
          </CardTitle>
          <p className="mt-1 text-xs text-[var(--textSecondary)]">
            Live roadmap completion, exact topic-by-topic progress, MCQ test scores, and daily study history for {email}.
          </p>
        </div>
        {controls}
      </CardHeader>
      <CardContent>{trackerBody}</CardContent>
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
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {icon}
        <span>{label}</span>
      </div>
      <p className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">{value}</p>
      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{sub}</p>
    </div>
  );
}
