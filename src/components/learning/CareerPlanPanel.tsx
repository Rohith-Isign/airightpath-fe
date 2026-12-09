import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useToast } from '@/components/ui/Toast';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type {
  ReassessmentAttempt,
  ReassessmentQuestion,
  RoleReadinessProfile,
} from '@/types/learning.types';

interface CareerPlanPanelProps {
  jobPrefix?: string;
  onSwitchToGrow?: () => void;
}

/**
 * Plan 3 — CAREER (Role Readiness, Career Plans & `RP-020` Reassessment).
 *
 * Rendered inside the unified Candidate Learning Module alongside Learn and Grow.
 */
export function CareerPlanPanel({ jobPrefix, onSwitchToGrow }: CareerPlanPanelProps) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<RoleReadinessProfile | null>(null);

  const [questions, setQuestions] = useState<ReassessmentQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [latestAttempt, setLatestAttempt] = useState<ReassessmentAttempt | null>(null);

  const handleError = useCallback(
    (err: unknown, fallback: string) => {
      const msg = err instanceof LearningServiceError ? err.message : fallback;
      showToast(msg, 'error');
    },
    [showToast],
  );

  useEffect(() => {
    let cancelled = false;
    const loadProfile = async () => {
      setLoading(true);
      try {
        const readiness = await learningService.getCareerReadiness(jobPrefix);
        if (!cancelled) setProfile(readiness);
      } catch (err) {
        if (!cancelled) handleError(err, 'Unable to load Career Plans and Role Readiness.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, [jobPrefix, handleError]);

  const handleGenerateReassessment = async () => {
    setGeneratingQuiz(true);
    setLatestAttempt(null);
    try {
      const generated = await learningService.generateReassessment(profile?.jobPrefix ?? jobPrefix);
      setQuestions(generated);
      setAnswers({});
    } catch (err) {
      handleError(err, 'Unable to generate practice reassessment.');
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleSubmitReassessment = async () => {
    if (questions.length === 0 || submittingQuiz) return;
    if (Object.keys(answers).length < questions.length) {
      showToast('Please answer all reassessment questions before submitting.', 'warning');
      return;
    }
    setSubmittingQuiz(true);
    try {
      const attempt = await learningService.submitReassessment(
        profile?.jobPrefix ?? jobPrefix,
        answers,
      );
      setLatestAttempt(attempt);
      setQuestions([]);
      setAnswers({});
      const updated = await learningService.getCareerReadiness(profile?.jobPrefix ?? jobPrefix);
      setProfile(updated);
      showToast('Reassessment scored and readiness progress updated.', 'success');
    } catch (err) {
      handleError(err, 'Unable to score reassessment.');
    } finally {
      setSubmittingQuiz(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[280px] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {profile && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card>
            <CardContent className="p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--textSecondary)]">
                Baseline Assessment Score
              </p>
              <p className="mt-2 text-3xl font-bold text-[var(--text)]">
                {profile.baselineScore}%
              </p>
              <p className="mt-1 text-xs text-[var(--textTertiary)]">
                Target Role: {profile.jobTitle ?? profile.jobPrefix}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--textSecondary)]">
                Current Readiness Score
              </p>
              <p className="mt-2 text-3xl font-bold text-[var(--primary)]">
                {profile.currentReadinessScore}%
              </p>
              <p className="mt-1 text-xs text-[var(--textTertiary)]">
                Updated via completed learning & reassessments
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--textSecondary)]">
                Measured Skill Growth
              </p>
              <div className="mt-2 flex items-center gap-2">
                <TrendingUp className="h-6 w-6 text-[var(--success)]" />
                <span className="text-3xl font-bold text-[var(--success)]">
                  {profile.deltaScore >= 0 ? `+${profile.deltaScore}%` : `${profile.deltaScore}%`}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--textTertiary)]">
                Comparable rubric delta vs. baseline
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: RP-020 Fresh Practice Reassessment */}
        <div className="space-y-4 lg:col-span-7">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <ClipboardCheck className="h-4 w-4 text-[var(--primary)]" />
                RP-020 Fresh Practice Reassessment
              </CardTitle>
              <Button
                size="sm"
                variant={questions.length > 0 ? 'outline' : 'primary'}
                disabled={generatingQuiz}
                onClick={handleGenerateReassessment}
              >
                {generatingQuiz ? (
                  <>
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <RefreshCw className="mr-1.5 h-4 w-4" />
                    {questions.length > 0 ? 'Regenerate Quiz' : 'Start Reassessment'}
                  </>
                )}
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {latestAttempt && (
                <div className="rounded-xl border border-[var(--success)] bg-[var(--surfaceHover)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Award className="h-5 w-5 text-[var(--success)]" />
                      <span className="text-sm font-semibold text-[var(--text)]">
                        Latest Reassessment Result
                      </span>
                    </div>
                    <Badge variant="success" size="sm">
                      {latestAttempt.reassessmentScore}% (
                      {latestAttempt.improvementDelta >= 0
                        ? `+${latestAttempt.improvementDelta}%`
                        : `${latestAttempt.improvementDelta}%`}{' '}
                      vs baseline)
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-[var(--textSecondary)]">{latestAttempt.summary}</p>
                </div>
              )}

              {questions.length > 0 ? (
                <div className="space-y-4">
                  {questions.map((question, qIdx) => (
                    <div
                      key={question.id}
                      className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--primary)]">
                          Question {qIdx + 1} · {question.skillName}
                        </span>
                        <Badge variant="info" size="sm">
                          {question.difficulty}
                        </Badge>
                      </div>
                      <p className="text-sm font-medium text-[var(--text)]">{question.prompt}</p>
                      <div className="space-y-2">
                        {question.options.map((option, optIdx) => {
                          const checked = answers[question.id] === optIdx;
                          return (
                            <label
                              key={optIdx}
                              className={`flex cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 text-sm transition ${
                                checked
                                  ? 'border-[var(--primary)] bg-[var(--surfaceHover)] text-[var(--text)]'
                                  : 'border-[var(--border)] text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)]'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`reassess-${question.id}`}
                                checked={checked}
                                onChange={() =>
                                  setAnswers((prev) => ({ ...prev, [question.id]: optIdx }))
                                }
                              />
                              <span>{option}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  <Button
                    className="w-full"
                    disabled={submittingQuiz}
                    onClick={handleSubmitReassessment}
                  >
                    {submittingQuiz ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Scoring Reassessment...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="mr-2 h-4 w-4" />
                        Submit Reassessment & Compare Progress
                      </>
                    )}
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-[var(--textSecondary)]">
                  Click <strong className="text-[var(--text)]">Start Reassessment</strong> to
                  generate fresh questions targeting your previous skill gaps and measure progress
                  against your {profile?.baselineScore ?? 0}% baseline.
                </p>
              )}

              {profile && profile.reassessmentHistory.length > 0 && (
                <div className="space-y-2 border-t border-[var(--border)] pt-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                    Before / After Comparison History
                  </h3>
                  <div className="space-y-2">
                    {profile.reassessmentHistory.map((attempt) => (
                      <div
                        key={attempt.id}
                        className="flex flex-col gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-sm font-medium text-[var(--text)]">
                            {attempt.skillName}
                          </p>
                          <p className="text-xs text-[var(--textSecondary)]">{attempt.summary}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="default" size="sm">
                            Baseline {attempt.baselineScore}%
                          </Badge>
                          <Badge variant="success" size="sm">
                            Now {attempt.reassessmentScore}% (
                            {attempt.improvementDelta >= 0
                              ? `+${attempt.improvementDelta}%`
                              : `${attempt.improvementDelta}%`}
                            )
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Career Role Paths */}
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-[var(--primary)]" />
                Recommended Career Paths
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {profile?.recommendedRoles.map((role) => (
                <div
                  key={role.id}
                  className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text)]">{role.roleTitle}</h3>
                      <p className="mt-0.5 text-xs text-[var(--textSecondary)]">
                        {role.isInternalMatch ? 'Internal Role Track' : 'Adjacent Career Track'}
                      </p>
                    </div>
                    <Badge
                      variant={
                        role.readinessPercentage >= 75
                          ? 'success'
                          : role.readinessPercentage >= 55
                            ? 'warning'
                            : 'info'
                      }
                      size="sm"
                    >
                      {role.readinessPercentage}% Ready
                    </Badge>
                  </div>

                  {role.matchingSkills.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-[var(--textSecondary)]">
                        Validated Strengths
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {role.matchingSkills.map((skill) => (
                          <Badge key={skill} variant="success" size="sm">
                            {skill}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {role.missingSkills.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-[var(--textSecondary)]">
                        Skills to Strengthen
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {role.missingSkills.map((skill) => (
                          <Badge key={skill} variant="warning" size="sm">
                            {skill}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  <p className="text-xs text-[var(--textSecondary)]">{role.recommendedAction}</p>

                  {onSwitchToGrow && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={onSwitchToGrow}
                    >
                      Train Missing Skills in Grow
                      <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
