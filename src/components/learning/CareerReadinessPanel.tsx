import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Award,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  Minus,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type {
  ReassessmentAttempt,
  ReassessmentGenerated,
  RoleReadinessProfile,
} from '@/types/learning.types';

function formatDate(value?: string | null): string {
  if (!value) return 'Recently';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function DeltaPill({ delta }: Readonly<{ delta?: number | null }>) {
  if (delta == null) return null;
  if (delta > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold tabular-nums text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
        <ArrowUpRight size={13} /> +{delta}%
      </span>
    );
  }
  if (delta < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold tabular-nums text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
        <ArrowDownRight size={13} /> {delta}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
      <Minus size={12} /> 0%
    </span>
  );
}

function ScoreRing({ percent }: Readonly<{ percent: number }>) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const r = 42;
  const length = 2 * Math.PI * r;
  return (
    <div className="relative h-28 w-28 shrink-0" role="img" aria-label={`${clamped}% career readiness score`}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--border)" strokeWidth="9" />
        {clamped > 0 && (
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke="var(--primary)"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={length}
            strokeDashoffset={length * (1 - clamped / 100)}
          />
        )}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-2xl font-bold tabular-nums text-[var(--text)]">
        {clamped}%
      </span>
    </div>
  );
}

/**
 * Surfaces Career Readiness, Skill Delta Breakdown, Recommended Career Role Paths,
 * and interactive Reassessment generation/submission inside the Career module.
 */
export function CareerReadinessPanel({
  jobPrefix,
  jobTitle,
  onGoToGrow,
}: Readonly<{
  jobPrefix: string | null;
  jobTitle?: string;
  onGoToGrow?: () => void;
}>) {
  const [profile, setProfile] = useState<RoleReadinessProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeQuiz, setActiveQuiz] = useState<ReassessmentGenerated | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [latestResult, setLatestResult] = useState<ReassessmentAttempt | null>(null);
  const [quizError, setQuizError] = useState<string | null>(null);

  const loadReadiness = useCallback(async () => {
    if (!jobPrefix) {
      setProfile(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await learningService.getCareerReadiness(jobPrefix);
      setProfile(data);
    } catch (err) {
      setError(
        err instanceof LearningServiceError
          ? err.message
          : 'Could not load your career readiness profile right now.',
      );
    } finally {
      setLoading(false);
    }
  }, [jobPrefix]);

  useEffect(() => {
    setActiveQuiz(null);
    setAnswers({});
    setLatestResult(null);
    setQuizError(null);
    void loadReadiness();
  }, [loadReadiness]);

  const handleStartReassessment = async () => {
    if (!jobPrefix) return;
    setGenerating(true);
    setQuizError(null);
    setLatestResult(null);
    try {
      const generated = await learningService.generateReassessment(jobPrefix);
      if (!generated.questions?.length) {
        setQuizError('No reassessment questions were generated yet. Complete more roadmap topics and try again.');
        return;
      }
      setActiveQuiz(generated);
      setAnswers({});
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setQuizError(
        err instanceof LearningServiceError
          ? err.message
          : 'Could not generate a reassessment right now. Please try again.',
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmitReassessment = async () => {
    if (!activeQuiz) return;
    setSubmitting(true);
    setQuizError(null);
    try {
      const result = await learningService.submitReassessment(activeQuiz.attemptId, answers);
      setLatestResult(result);
      setActiveQuiz(null);
      setAnswers({});
      await loadReadiness();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setQuizError(
        err instanceof LearningServiceError
          ? err.message
          : 'Could not submit your reassessment answers. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!jobPrefix) {
    return (
      <div className="mx-auto w-full max-w-[1360px] pb-24">
        <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-sm">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)]">
            <TrendingUp size={26} />
          </span>
          <h2 className="mt-4 text-xl font-bold text-[var(--text)]">No released job results yet</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-[var(--textSecondary)]">
            Career Readiness and Skill Reassessments unlock once your administrator releases assessment or interview
            results for a job.
          </p>
        </div>
      </div>
    );
  }

  // ── Active Reassessment Quiz ───────────────────────────────────────────────
  if (activeQuiz) {
    const total = activeQuiz.questions.length;
    const answeredCount = activeQuiz.questions.filter((q) => answers[q.id] !== undefined).length;
    const allAnswered = answeredCount === total;
    const progressPct = total ? Math.round((answeredCount / total) * 100) : 0;

    return (
      <div className="mx-auto w-full max-w-[1040px] space-y-5 pb-24">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
              Skill Reassessment · {jobPrefix}
            </p>
            <h2 className="mt-0.5 text-xl font-bold text-[var(--text)]">
              Measure your progress across {jobTitle ?? jobPrefix}
            </h2>
            <p className="mt-1 text-xs text-[var(--textSecondary)]">
              Answer every question below to update your career readiness score and compare against your baseline.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setActiveQuiz(null);
              setAnswers({});
              setQuizError(null);
            }}
            disabled={submitting}
          >
            Cancel
          </Button>
        </div>

        {/* Sticky progress bar */}
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-[var(--text)]">
              Answered {answeredCount} of {total}
            </span>
            <span className="tabular-nums text-[var(--primary)]">{progressPct}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--border)]">
            <div
              className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {quizError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
            <AlertCircle size={16} className="shrink-0" />
            <span>{quizError}</span>
          </div>
        )}

        <div className="space-y-4">
          {activeQuiz.questions.map((q, idx) => {
            const selected = answers[q.id];
            return (
              <div
                key={q.id}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-[var(--textSecondary)]">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--primary)]/10 text-[var(--primary)]">
                      {idx + 1}
                    </span>
                    {q.skillName}
                  </span>
                  <span className="rounded-full bg-[var(--bg)] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                    {q.difficulty}
                  </span>
                </div>
                <p className="mt-3 text-sm font-semibold leading-relaxed text-[var(--text)] sm:text-base">
                  {q.prompt}
                </p>
                <div className="mt-4 grid gap-2.5">
                  {q.options.map((opt, optIdx) => {
                    const active = selected === optIdx;
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                        className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                          active
                            ? 'border-[var(--primary)] bg-[var(--primary)]/8 font-semibold text-[var(--text)] ring-1 ring-[var(--primary)]/30'
                            : 'border-[var(--border)] bg-[var(--bg)]/40 text-[var(--text)] hover:border-[var(--primary)]/40'
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${
                            active
                              ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                              : 'border-[var(--border)] text-[var(--textSecondary)]'
                          }`}
                        >
                          {String.fromCharCode(65 + optIdx)}
                        </span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <p className="text-xs text-[var(--textSecondary)]">
            {allAnswered
              ? 'All questions answered — ready to submit and calculate your new readiness score.'
              : `Answer ${total - answeredCount} more question${total - answeredCount === 1 ? '' : 's'} to submit.`}
          </p>
          <Button
            size="lg"
            disabled={!allAnswered || submitting}
            onClick={() => void handleSubmitReassessment()}
            leftIcon={submitting ? <Loader2 size={16} className="animate-spin" /> : <ClipboardCheck size={16} />}
          >
            {submitting ? 'Submitting…' : 'Submit Reassessment'}
          </Button>
        </div>
      </div>
    );
  }

  // ── Loading & Error ────────────────────────────────────────────────────────
  if (loading && !profile) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center" role="status" aria-label="Loading career readiness">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  if (error && !profile) {
    return (
      <div className="mx-auto w-full max-w-[1360px] pb-24">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center dark:border-rose-900/50 dark:bg-rose-950/30">
          <AlertCircle size={28} className="mx-auto text-rose-600" />
          <p className="mt-2 text-sm font-semibold text-rose-700 dark:text-rose-300">{error}</p>
          <Button className="mt-4" variant="outline" size="sm" onClick={() => void loadReadiness()}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  if (!profile) return null;

  const displayScore = profile.currentReadinessScore ?? profile.baselineScore ?? 0;

  return (
    <div className="mx-auto w-full max-w-[1360px] space-y-6 pb-24">
      {/* Just-submitted Reassessment Result Banner */}
      {latestResult && (
        <section className="rounded-2xl border border-emerald-300/80 bg-emerald-50/80 p-5 shadow-sm dark:border-emerald-800 dark:bg-emerald-950/40">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <Award size={20} />
              </span>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Reassessment Complete
                </p>
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold text-[var(--text)]">
                    You scored {latestResult.score ?? 0}%
                  </h3>
                  <DeltaPill delta={latestResult.delta} />
                </div>
                <p className="mt-1 text-sm text-[var(--textSecondary)]">{latestResult.summary}</p>
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setLatestResult(null)}>
              Dismiss
            </Button>
          </div>
        </section>
      )}

      {quizError && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertCircle size={16} className="shrink-0" />
          <span>{quizError}</span>
        </div>
      )}

      {/* Hero Readiness Card */}
      <section className="overflow-hidden rounded-3xl border border-[var(--primary)]/20 bg-gradient-to-br from-[var(--primary)]/10 via-[var(--surface)] to-[var(--surface)] p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center">
          <ScoreRing percent={displayScore} />

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-[var(--primary)]">
                Career Readiness · {profile.jobTitle ?? profile.jobPrefix}
              </p>
              <DeltaPill delta={profile.deltaScore} />
            </div>
            <h2 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">
              {displayScore >= 80
                ? 'Strong readiness for your target role'
                : displayScore >= 60
                  ? 'Steady progress — keep building momentum'
                  : 'Focused practice will lift your readiness fast'}
            </h2>
            <div className="flex flex-wrap items-center gap-4 text-sm text-[var(--text)]">
              <span>
                Baseline: <strong className="tabular-nums">{profile.baselineScore ?? '—'}%</strong>
              </span>
              <span>
                Current: <strong className="tabular-nums">{profile.currentReadinessScore ?? '—'}%</strong>
              </span>
              <span>
                Reassessments: <strong className="tabular-nums">{profile.reassessmentHistory.length}</strong>
              </span>
            </div>
            {profile.disclaimer && (
              <p className="text-xs leading-relaxed text-[var(--textSecondary)]">{profile.disclaimer}</p>
            )}
          </div>

          <div className="flex shrink-0 flex-col gap-2 sm:flex-row md:flex-col">
            <Button
              size="lg"
              disabled={generating}
              onClick={() => void handleStartReassessment()}
              leftIcon={generating ? <Loader2 size={16} className="animate-spin" /> : <ClipboardCheck size={16} />}
            >
              {generating ? 'Generating…' : 'Take Reassessment'}
            </Button>
            {onGoToGrow && (
              <Button variant="outline" size="sm" leftIcon={<Sparkles size={14} />} onClick={onGoToGrow}>
                Coach with AI Professor
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* Skills Progress Breakdown */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-[var(--text)]">Skill Readiness Breakdown</h3>
          <button
            type="button"
            onClick={() => void loadReadiness()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--textSecondary)] hover:text-[var(--primary)]"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        {profile.skills.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--textSecondary)]">
            No skill readiness scores available yet. Take a reassessment to establish your skill breakdown.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {profile.skills.map((skill) => {
              const curr = Math.max(0, Math.min(100, skill.currentScore ?? skill.baselineScore ?? 0));
              const base = skill.baselineScore != null ? Math.max(0, Math.min(100, skill.baselineScore)) : null;
              return (
                <div
                  key={skill.skillName}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[var(--text)]">{skill.skillName}</span>
                    <div className="flex items-center gap-2">
                      <DeltaPill delta={skill.delta} />
                      <span className="text-sm font-extrabold tabular-nums text-[var(--text)]">{curr}%</span>
                    </div>
                  </div>
                  <div className="relative mt-2.5 h-2.5 overflow-hidden rounded-full bg-[var(--border)]">
                    <div
                      className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                      style={{ width: `${curr}%` }}
                    />
                    {base != null && (
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-slate-800/70 dark:bg-white/70"
                        style={{ left: `${base}%` }}
                        title={`Baseline: ${base}%`}
                      />
                    )}
                  </div>
                  <p className="mt-1.5 text-[11px] text-[var(--textSecondary)]">
                    Baseline: {base != null ? `${base}%` : '—'} · Current: {skill.currentScore ?? '—'}%
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recommended Career Role Paths */}
      {profile.recommendedRoles.length > 0 && (
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
            <Briefcase size={18} className="text-[var(--primary)]" />
            Recommended Career Role Paths
          </h3>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {profile.recommendedRoles.map((role) => (
              <div
                key={role.id}
                className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-base font-bold text-[var(--text)]">{role.roleTitle}</h4>
                    {role.internalMatch && (
                      <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <CheckCircle2 size={10} /> Internal Match
                      </span>
                    )}
                  </div>
                  <span className="rounded-xl bg-[var(--primary)]/10 px-2.5 py-1 text-sm font-extrabold tabular-nums text-[var(--primary)]">
                    {role.readinessPercentage}%
                  </span>
                </div>

                {role.matchingSkills.length > 0 && (
                  <div className="mt-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">
                      Matching skills
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {role.matchingSkills.map((sk) => (
                        <span
                          key={sk}
                          className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                        >
                          {sk}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {role.missingSkills.length > 0 && (
                  <div className="mt-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">
                      Skills to strengthen
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {role.missingSkills.map((sk) => (
                        <span
                          key={sk}
                          className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                        >
                          {sk}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {role.recommendedAction && (
                  <p className="mt-auto pt-4 text-xs leading-relaxed text-[var(--textSecondary)]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[var(--text)]">
                      Next step <ArrowRight size={12} />
                    </span>{' '}
                    {role.recommendedAction}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Reassessment History */}
      <section className="space-y-3">
        <h3 className="text-lg font-bold text-[var(--text)]">
          Reassessment History ({profile.reassessmentHistory.length})
        </h3>
        {profile.reassessmentHistory.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-6 text-center">
            <p className="text-sm font-semibold text-[var(--text)]">No reassessments taken yet</p>
            <p className="mt-1 text-xs text-[var(--textSecondary)]">
              Click <strong>Take Reassessment</strong> above whenever you want to measure how much your skills have improved.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {profile.reassessmentHistory.map((attempt) => (
              <div
                key={attempt.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[var(--text)]">
                      Score: <span className="tabular-nums">{attempt.score ?? '—'}%</span>
                    </span>
                    <DeltaPill delta={attempt.delta} />
                    <span className="inline-flex items-center gap-1 text-xs text-[var(--textSecondary)]">
                      <Clock size={12} /> {formatDate(attempt.submittedAt)}
                    </span>
                  </div>
                  {attempt.summary && (
                    <p className="mt-1 text-xs leading-relaxed text-[var(--textSecondary)]">{attempt.summary}</p>
                  )}
                </div>
                <span className="text-xs text-[var(--textSecondary)] tabular-nums">
                  Baseline {attempt.baselineScore ?? '—'}%
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
