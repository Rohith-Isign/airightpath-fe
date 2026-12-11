import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ArrowUpRight, Award, ClipboardCheck, LifeBuoy, Loader2, Send, Sparkles, TrendingUp } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useToast } from '@/components/ui/Toast';
import { RichText } from '@/components/learning/RichText';
import { LearningServiceError, learningService } from '@/services/learning.service';
import {
  SUPPORT_CATEGORY_LABEL,
  type CareerSupportRequest,
  type ReassessmentAttempt,
  type ReassessmentGenerated,
  type RoleReadinessProfile,
  type SupportCategory,
} from '@/types/learning.types';

interface CareerPlanPanelProps {
  jobPrefix: string;
  onSwitchToGrow?: () => void;
}

const pct = (v?: number | null) => (v == null ? '—' : `${v}%`);
const signed = (v?: number | null) => (v == null ? '—' : v >= 0 ? `+${v}` : `${v}`);

/**
 * Career — role readiness, reassessment and career support.
 *
 * Business rules (server-side):
 * - Needs the CAREER plan.
 * - Reassessment uses the same 0-100 per-skill scale and 70 target as the
 *   original results, so before/after is like for like. A skill never assessed
 *   has no baseline, so no "improvement" is claimed for it.
 * - Requesting a reassessment while one is unsubmitted returns the same one.
 * - Progress is practice feedback; it never changes an interview result or
 *   guarantees hiring.
 */
export function CareerPlanPanel({ jobPrefix, onSwitchToGrow }: CareerPlanPanelProps) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<RoleReadinessProfile | null>(null);
  const [quiz, setQuiz] = useState<ReassessmentGenerated | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [latest, setLatest] = useState<ReassessmentAttempt | null>(null);

  const fail = useCallback(
    (err: unknown, fallback: string) =>
      showToast(err instanceof LearningServiceError ? err.message : fallback, 'error'),
    [showToast],
  );

  const load = useCallback(async () => {
    try {
      setProfile(await learningService.getCareerReadiness(jobPrefix));
    } catch (err) {
      fail(err, 'Could not load your career readiness.');
    } finally {
      setLoading(false);
    }
  }, [jobPrefix, fail]);

  useEffect(() => {
    setLoading(true);
    setQuiz(null);
    setLatest(null);
    void load();
  }, [load]);

  const generate = async () => {
    setGenerating(true);
    setLatest(null);
    try {
      setQuiz(await learningService.generateReassessment(jobPrefix));
      setAnswers({});
    } catch (err) {
      fail(err, 'Could not prepare the reassessment.');
    } finally {
      setGenerating(false);
    }
  };

  const submit = async () => {
    if (!quiz) return;
    const unanswered = quiz.questions.length - Object.keys(answers).length;
    // Unanswered questions count as wrong on the server; make sure that is a choice.
    if (unanswered > 0) {
      showToast(`${unanswered} question${unanswered > 1 ? 's are' : ' is'} unanswered. Answer all to submit.`, 'warning');
      return;
    }
    setSubmitting(true);
    try {
      const attempt = await learningService.submitReassessment(quiz.attemptId, answers);
      setLatest(attempt);
      setQuiz(null);
      setAnswers({});
      await load();
    } catch (err) {
      fail(err, 'Could not mark the reassessment.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[280px] items-center justify-center" role="status" aria-label="Loading career plan">
        <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {profile && (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Stat label="Baseline (your results)" value={pct(profile.baselineScore)} hint={profile.jobTitle ?? profile.jobPrefix} />
            <Stat label="Current readiness" value={pct(profile.currentReadinessScore)} hint="Updated by reassessments" accent />
            <Stat
              label="Change"
              value={signed(profile.deltaScore)}
              hint="Same rubric as your baseline"
              icon={<TrendingUp className="h-5 w-5 text-[var(--success)]" />}
            />
          </div>
          <p className="text-xs text-[var(--textSecondary)]">{profile.disclaimer}</p>
        </>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <ClipboardCheck className="h-4 w-4 text-[var(--primary)]" />
                Reassessment
              </CardTitle>
              {!quiz && (
                <Button size="sm" isLoading={generating} onClick={generate}>
                  Start reassessment
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              {latest && (
                <div className="rounded-xl border border-[var(--success)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                      <Award className="h-5 w-5 text-[var(--success)]" /> Result
                    </span>
                    <Badge variant="success" size="sm">
                      {pct(latest.score)} ({signed(latest.delta)} vs baseline)
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-[var(--textSecondary)]">{latest.summary}</p>
                </div>
              )}

              {quiz ? (
                <div className="space-y-4">
                  {quiz.questions.map((q, idx) => (
                    <div key={q.id} className="space-y-2.5 rounded-xl border border-[var(--border)] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--primary)]">
                          Question {idx + 1} · {q.skillName}
                        </span>
                        <Badge variant="info" size="sm">
                          {q.difficulty}
                        </Badge>
                      </div>
                      <RichText text={q.prompt} />
                      {q.options.map((opt, i) => (
                        <label
                          key={i}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 text-sm ${
                            answers[q.id] === i
                              ? 'border-[var(--primary)] bg-[var(--surfaceHover)]'
                              : 'border-[var(--border)] hover:bg-[var(--surfaceHover)]'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`reassess-${q.id}`}
                            checked={answers[q.id] === i}
                            onChange={() => setAnswers((a) => ({ ...a, [q.id]: i }))}
                          />
                          <span className="text-[var(--text)]">{opt}</span>
                        </label>
                      ))}
                    </div>
                  ))}
                  <Button className="w-full" isLoading={submitting} onClick={submit}>
                    Submit and compare with my baseline
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-[var(--textSecondary)]">
                  A fresh set of questions on the skills your results flagged, marked on the same scale as your
                  baseline so you can see real progress.
                </p>
              )}

              {profile && profile.skills.length > 0 && (
                <div className="space-y-2 border-t border-[var(--border)] pt-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                    Skill progress
                  </h3>
                  {profile.skills.map((s) => (
                    <div
                      key={s.skillName}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] p-3"
                    >
                      <span className="text-sm font-medium text-[var(--text)]">{s.skillName}</span>
                      <span className="flex gap-2">
                        <Badge variant="default" size="sm">
                          Baseline {s.baselineScore == null ? 'not assessed' : s.baselineScore}
                        </Badge>
                        <Badge variant={s.delta != null && s.delta > 0 ? 'success' : 'info'} size="sm">
                          Now {s.currentScore ?? '—'}
                          {s.delta != null && ` (${signed(s.delta)})`}
                        </Badge>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <SupportPanel jobPrefix={jobPrefix} onError={fail} />
        </div>

        <div className="space-y-4 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-[var(--primary)]" />
                Roles that fit your skills
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {profile?.recommendedRoles.map((role) => (
                <div key={role.id} className="space-y-3 rounded-xl border border-[var(--border)] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[var(--text)]">{role.roleTitle}</h3>
                    <Badge
                      variant={role.readinessPercentage >= 70 ? 'success' : role.readinessPercentage >= 50 ? 'warning' : 'info'}
                      size="sm"
                    >
                      {role.readinessPercentage}% match
                    </Badge>
                  </div>
                  {role.matchingSkills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {role.matchingSkills.map((s) => (
                        <Badge key={s} variant="success" size="sm">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {role.missingSkills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {role.missingSkills.map((s) => (
                        <Badge key={s} variant="warning" size="sm">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-[var(--textSecondary)]">{role.recommendedAction}</p>
                  {onSwitchToGrow && role.missingSkills.length > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      rightIcon={<ArrowUpRight size={14} />}
                      onClick={onSwitchToGrow}
                    >
                      Practise with the AI Professor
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

function Stat({
  label,
  value,
  hint,
  accent,
  icon,
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: boolean;
  icon?: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-xs font-medium uppercase tracking-wide text-[var(--textSecondary)]">{label}</p>
        <p className={`mt-2 flex items-center gap-2 text-3xl font-bold ${accent ? 'text-[var(--primary)]' : 'text-[var(--text)]'}`}>
          {icon}
          {value}
        </p>
        {hint && <p className="mt-1 text-xs text-[var(--textTertiary)]">{hint}</p>}
      </CardContent>
    </Card>
  );
}

const CATEGORIES = Object.keys(SUPPORT_CATEGORY_LABEL) as SupportCategory[];

/** Ask the iSignTech team for help and see their replies. */
function SupportPanel({
  jobPrefix,
  onError,
}: {
  jobPrefix: string;
  onError: (err: unknown, fallback: string) => void;
}) {
  const { showToast } = useToast();
  const [requests, setRequests] = useState<CareerSupportRequest[]>([]);
  const [category, setCategory] = useState<SupportCategory>('CAREER_GUIDANCE');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    learningService.getMySupportRequests().then(setRequests).catch(() => undefined);
  }, []);

  const send = async () => {
    if (!message.trim()) return;
    setSending(true);
    try {
      const created = await learningService.createSupportRequest(category, message, jobPrefix);
      setRequests((r) => [created, ...r]);
      setMessage('');
      showToast('Request sent. The team will follow up here.', 'success');
    } catch (err) {
      onError(err, 'Could not send your request.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <LifeBuoy className="h-4 w-4 text-[var(--primary)]" />
          Ask the iSignTech team
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <select
          aria-label="Request type"
          value={category}
          onChange={(e) => setCategory(e.target.value as SupportCategory)}
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {SUPPORT_CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
        <textarea
          aria-label="Your request"
          rows={3}
          maxLength={4000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="What would you like help with?"
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
        />
        <Button size="sm" leftIcon={<Send size={14} />} isLoading={sending} disabled={!message.trim()} onClick={send}>
          Send request
        </Button>

        {requests.length > 0 && (
          <div className="space-y-2 border-t border-[var(--border)] pt-3">
            {requests.map((r) => (
              <div key={r.id} className="rounded-lg border border-[var(--border)] p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-[var(--text)]">{SUPPORT_CATEGORY_LABEL[r.category]}</span>
                  <Badge variant={r.status === 'RESOLVED' ? 'success' : 'warning'} size="sm">
                    {r.status.replace('_', ' ')}
                  </Badge>
                </div>
                <p className="mt-1 text-[var(--textSecondary)]">{r.message}</p>
                {r.followUp && (
                  <p className="mt-2 rounded bg-[var(--surfaceHover)] p-2 text-[var(--text)]">
                    <strong>Team reply:</strong> {r.followUp}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
