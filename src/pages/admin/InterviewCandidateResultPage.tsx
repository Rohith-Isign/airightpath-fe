import { withRecordedLevelEvidence, earnedInterviewScore } from '@/utils/interview-level-evidence.utils';
import { STRINGS } from '@/constants/strings';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  ChevronDown,
  Clock,
  Info,
  Loader2,
  RefreshCw,
  MessageSquare,
  Play,
  Shield,
  ShieldAlert,
  Users,
  VideoOff,
  FileSpreadsheet,
  FileText,
  Download,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { RecordingPlayerButton } from '@/components/admin/RecordingPlayerButton';
import { MoveToStrengthOutButton } from '@/components/admin/MoveToStrengthOutButton';
import {
  InterviewRemovalNotice,
  InterviewResultRemoveButton,
} from '@/components/admin/InterviewResultRemoval';
import { EmptyState } from '@/components/ui/EmptyState';
import { RadialScore, SummaryStat, SkillBar } from '@/components/admin/result/ResultPrimitives';
import { PerformanceRating } from '@/components/admin/result/PerformanceRating';
import { AreaQuestions } from '@/components/admin/result/AreaQuestions';
import { answerQuestionNumbers, questionRows } from '@/utils/interview-questions.utils';
import { ScoreBreakdown } from '@/components/admin/result/ScoreBreakdown';
import { TechnicalDomainReport } from '@/components/admin/result/TechnicalDomainReport';
import { AreaBreakdown } from '@/components/admin/result/AreaBreakdown';
import { HiringVerdict } from '@/components/admin/result/HiringVerdict';
import { SkillLevelMatrix } from '@/components/admin/result/SkillLevelMatrix';
import { ImprovementPlan } from '@/components/admin/result/ImprovementPlan';
import { ProctoringCaptures } from '@/components/admin/result/ProctoringCaptures';
import { MobileCaptures } from '@/components/admin/result/MobileCaptures';
import { TranscriptClipModal } from '@/components/admin/result/TranscriptClipModal';
import { availableRecordingKinds, buildTranscriptQaSegments } from '@/utils/transcript-video.utils';
import { CodeBlock } from '@/components/interview/CodeBlock';
import { InterviewReviewPanel } from '@/components/admin/InterviewReviewPanel';
import { InterviewSubmissionInfo } from '@/components/admin/result/InterviewSubmissionInfo';
import { interviewCompletionLabel } from '@/utils/interview-submission.utils';
import { useToast } from '@/components/ui/Toast';
import { jobApplicationService } from '@/services/job-application.service';
import { getAppEmail } from '@/utils/application.utils';
import { downloadBlob } from '@/utils/question-paper.utils';
import {
  buildInterviewWorkbook,
  interviewWorkbookFileName,
} from '@/utils/interview-export.utils';
import {
  buildInterviewReportPdf,
  interviewReportFileName,
} from '@/utils/interview-report.utils';
import { ROUTES } from '@/config/routes';
import type { NavOrigin } from '@/components/ui/BackLink';
import { interviewService, type VoiceConversationEntryDTO } from '@/services/interview.service';
import { aiService } from '@/services/ai.service';
import { attemptStatusLabel, isNotAssessable, isNotAttended, resultDisplay } from '@/utils/interview-standing.utils';
import { performanceLevel } from '@/utils/performance-level.utils';
import { formatElapsedSeconds, parseServerInstant } from '@/utils/format.utils';
import { INTERVIEW_ROUND_LABELS } from '@/types/interview.types';
import type {
  InterviewRound,
  InterviewSchedule,
  ProctoringEvent,
  VoiceEvaluationResult,
} from '@/types/interview.types';
import { scorePercent } from '@/utils/format.utils';
import { missedReason } from '@/utils/score.utils';

/** Pipeline order. L2 precedes L3, and L3 precedes L4, however the rows happen to be dated. */
const ROUND_ORDER: InterviewRound[] = ['L2_TECHNICAL', 'L3_ADVANCED_TECHNICAL', 'L4_MANAGERIAL'];

type Tab = 'overview' | InterviewRound;

/**
 * Everything loaded for one round.
 *
 * Kept per round rather than per page because each round is separately
 * scheduled, separately sat and separately scored — a candidate can pass L2 and
 * fail L3, and merging the two would hide exactly that.
 */
interface RoundDetail {
  schedule: InterviewSchedule;
  evaluation: VoiceEvaluationResult | null;
  transcript: VoiceConversationEntryDTO[];
  proctoring: ProctoringEvent[];
}

/** One sitting, told where it falls in the sequence of sittings of its round. */
interface RoundAttempt extends RoundDetail {
  /** 1-based, oldest first, so "Attempt 2" means the same thing on every visit. */
  attemptNumber: number;
  attemptCount: number;
}

/** Every sitting of one round, newest first. */
interface RoundGroup {
  key: InterviewRound;
  label: string;
  attempts: RoundAttempt[];
}

/**
 * Which round a schedule belongs to.
 *
 * Defaults rather than returning undefined: the server reports the default
 * round for interviews booked before rounds existed, and a tab keyed on
 * undefined would strand those rows with no tab to open them.
 */
function roundKeyOf(schedule: InterviewSchedule): InterviewRound {
  return schedule.round ?? 'L2_TECHNICAL';
}

function roundLabelOf(schedule: InterviewSchedule): string {
  if (schedule.roundLabel) return schedule.roundLabel;
  if (schedule.round) return INTERVIEW_ROUND_LABELS[schedule.round];
  return INTERVIEW_ROUND_LABELS.L2_TECHNICAL;
}

function resultVariant(result: string): 'success' | 'error' | 'warning' {
  if (result === 'PASSED') return 'success';
  if (result === 'FAILED') return 'error';
  return 'warning';
}

function statusVariant(status: string): 'success' | 'info' | 'warning' {
  if (status === 'COMPLETED') return 'success';
  if (status === 'IN_PROGRESS') return 'info';
  return 'warning';
}

function recommendationVariant(recommendation: string): 'success' | 'warning' | 'error' {
  if (recommendation === 'STRONG_HIRE' || recommendation === 'HIRE') return 'success';
  if (recommendation === 'NO_HIRE') return 'warning';
  return 'error';
}

function durationLabel(schedule: InterviewSchedule): string {
  return formatElapsedSeconds(durationSeconds(schedule));
}

function warningsOf(schedule: InterviewSchedule): number {
  return schedule.warningCount ?? schedule.proctoringWarnings ?? 0;
}

/**
 * When a sitting happened, for ordering attempts of the same round.
 *
 * `startedAt` is the sitting itself; `assignedAt` stands in for one that was
 * booked and never opened, so a no-show still takes its place in the sequence
 * instead of collapsing to the epoch alongside every other no-show.
 */
function attemptTime(schedule: InterviewSchedule): number {
  const stamp = parseServerInstant(schedule.startedAt ?? schedule.assignedAt).getTime();
  return Number.isNaN(stamp) ? 0 : stamp;
}

/**
 * The rows for one candidate, split into rounds and then into the sittings of
 * each round.
 *
 * A round can be sat more than once — a repeat L2 after a borderline first
 * attempt — and those rows arrive as siblings with nothing marking them apart.
 * Numbering runs oldest-first so an attempt keeps its number as more are added;
 * the list is handed back newest-first because that is the one being decided on.
 */
function groupByRound(details: RoundDetail[]): RoundGroup[] {
  const byRound = new Map<InterviewRound, RoundDetail[]>();
  for (const detail of details) {
    const key = roundKeyOf(detail.schedule);
    const bucket = byRound.get(key);
    if (bucket) bucket.push(detail);
    else byRound.set(key, [detail]);
  }

  return [...byRound.entries()]
    .sort(([a], [b]) => ROUND_ORDER.indexOf(a) - ROUND_ORDER.indexOf(b))
    .map(([key, bucket]) => {
      // Oldest first to number them, then reversed — id breaks a tie so two
      // sittings stamped the same second do not swap places between renders.
      const chronological = [...bucket].sort(
        (a, b) =>
          attemptTime(a.schedule) - attemptTime(b.schedule) || a.schedule.id - b.schedule.id,
      );
      const attempts = chronological
        .map((detail, index) => ({
          ...detail,
          attemptNumber: index + 1,
          attemptCount: chronological.length,
        }))
        .reverse();
      return { key, label: roundLabelOf(attempts[0].schedule), attempts };
    });
}

/** Seconds a sitting ran for, or null when it was never opened or never closed. */
function durationSeconds(schedule: InterviewSchedule): number | null {
  if (!schedule.startedAt || !schedule.endedAt) return null;
  const seconds =
    (parseServerInstant(schedule.endedAt).getTime() - parseServerInstant(schedule.startedAt).getTime()) / 1000;
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/** "Sep 18, 2026, 14:05" for an attempt heading, or nothing if it will not parse. */
function attemptDateLabel(schedule: InterviewSchedule): string {
  const raw = schedule.startedAt ?? schedule.assignedAt;
  // Read as the UTC instant it is, then shown in the viewer's own timezone.
  // The server's bare stamps were being read as local time, so an admin in
  // IST saw the UTC clock digits — 04:01 for something that happened at 09:31.
  const stamp = parseServerInstant(raw);
  if (Number.isNaN(stamp.getTime())) return '';
  return stamp.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * One candidate's interview across every round they sat.
 *
 * The results table lists rounds, and its detail lived in a dialog — which
 * cannot hold a full transcript, per-area scores and proctoring evidence at
 * once, and cannot be linked to or returned to. This is the assessment result
 * page's shape applied to interviews: a header, the figures, then a tab per
 * round.
 */
export function InterviewCandidateResultPage() {
  const { jobPrefix = '', email = '' } = useParams();
  const location = useLocation();

  /**
   * Where "back" goes.
   *
   * This page is reachable from two places now — the Interview Results list and
   * a candidate row on Candidates — and it used to send everyone to the list
   * regardless. An admin who opened a result from Candidates was put on a
   * screen they had not come from, with their job selection, stage tab and
   * ticked rows gone. Whoever navigated here says where back leads; the list
   * stays the fallback for a link opened cold.
   */
  const back: NavOrigin = (location.state as { from?: NavOrigin } | null)?.from ?? {
    label: STRINGS.candidateResult.backFallbackLabel,
    path: ROUTES.ADMIN.INTERVIEWS_RESULTS,
  };
  const navigate = useNavigate();

  const [rounds, setRounds] = useState<RoundDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  // The address as the candidate entered it. The one in the link is whatever the page that opened it passed, and
  // several of those compare in lower case, so showing it as given printed "jane@x.com" for "Jane@X.com".
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
  const shownEmail = registeredEmail ?? email;

  /**
   * Reads everything again. `silent` leaves the page on screen while it does: the sittings keep which of them are
   * open and where the page is scrolled to, instead of the whole page being replaced by a spinner and rebuilt with
   * only the newest sitting open.
   */
  const load = useCallback(async (silent?: boolean) => {
    if (!silent) setLoading(true);
    setLoadError(null);
    try {
      const [res, appsRes] = await Promise.all([
        interviewService.getResults(jobPrefix),
        jobApplicationService.getByPrefix(jobPrefix).catch(() => null),
      ]);
      const application = (appsRes?.data ?? []).find(
        (app) => getAppEmail(app).toLowerCase() === email.toLowerCase(),
      );
      const mine = (res.data ?? [])
        .filter((row) => row.email?.toLowerCase() === email.toLowerCase())
        .sort(
          (a, b) =>
            ROUND_ORDER.indexOf(a.round ?? 'L2_TECHNICAL') -
            ROUND_ORDER.indexOf(b.round ?? 'L2_TECHNICAL'),
        );

      // Each round's evidence in parallel, and allSettled so one round with no
      // evaluation yet does not blank the rounds either side of it.
      const detailed = await Promise.all(
        mine.map(async (schedule) => {
          const [evaluation, transcript, proctoring] = await Promise.allSettled([
            aiService.getVoiceEvaluation(schedule.id),
            interviewService.getConversation(schedule.id),
            interviewService.getProctoringEvents(schedule.id),
          ]);
          return {
            schedule,
            evaluation: evaluation.status === 'fulfilled' ? evaluation.value.data : null,
            transcript: transcript.status === 'fulfilled' ? transcript.value.data ?? [] : [],
            proctoring: proctoring.status === 'fulfilled' ? proctoring.value.data ?? [] : [],
          };
        }),
      );
      setRounds(detailed);
      // The application holds the address as it was entered; the interview row is the next best, and the link last.
      setRegisteredEmail((application && getAppEmail(application)) || mine[0]?.email || null);
    } catch {
      setLoadError(STRINGS.candidateResult.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [jobPrefix, email]);

  useEffect(() => {
    load();
  }, [load]);

  const groups = useMemo(() => groupByRound(rounds), [rounds]);

  /**
   * Mean over rounds, taking each round's most recent scored sitting.
   *
   * Averaging every row instead would let a failed first attempt keep dragging
   * the headline down after the candidate re-sat and passed — which reads as a
   * worse candidate rather than as an earlier attempt.
   */
  const overall = useMemo(() => {
    const scored = groups
      .map((group) =>
        group.attempts
          // A sitting nobody answered has no score to average: its 0 is "nothing to grade", not a result.
          .filter((a) => !isNotAssessable(a.schedule))
          .map((a) => a.evaluation?.overallScore ?? a.schedule.evaluation?.overallScore)
          .find((score): score is number => score != null),
      )
      .filter((score): score is number => score != null);
    if (scored.length === 0) return null;
    return scored.reduce((sum, score) => sum + score, 0) / scored.length;
  }, [groups]);

  const totalWarnings = useMemo(
    () => rounds.reduce((sum, r) => sum + warningsOf(r.schedule), 0),
    [rounds],
  );

  /**
   * Time actually spent interviewing, summed over sittings.
   *
   * Not the span from the first start to the last end: L2 on Monday and L3 on
   * Friday are four days apart and none of that gap was an interview.
   */
  const totalMinutes = useMemo(() => {
    const measured = rounds
      .map((r) => durationSeconds(r.schedule))
      .filter((seconds): seconds is number => seconds != null);
    if (measured.length === 0) return null;
    return measured.reduce((sum, seconds) => sum + seconds, 0);
  }, [rounds]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 size={36} className="animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  if (loadError || rounds.length === 0) {
    return (
      <div className="space-y-6">
        <BackLink label={back.label} onClick={() => navigate(back.path, { state: back.state })} />
        <EmptyState
          icon={<Users size={48} />}
          title={loadError ? STRINGS.candidateResult.loadFailedTitle : STRINGS.candidateResult.noRoundsTitle}
          description={
            loadError ?? STRINGS.candidateResult.noRounds(shownEmail, jobPrefix)
          }
        />
      </div>
    );
  }

  const tabs: Tab[] = ['overview', ...groups.map((group) => group.key)];

  return (
    <div className="space-y-6">
      <BackLink label={back.label} onClick={() => navigate(back.path, { state: back.state })} />

      {/* ── Header ──────────────────────────────────────────────────── */}
      <Card>
        <CardContent>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-xl font-bold text-white">
                {shownEmail.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h1 className="break-all text-2xl font-bold text-[var(--text)]">{shownEmail}</h1>
                <p className="mt-0.5 text-sm text-[var(--textSecondary)]">
                  {STRINGS.candidateResult.job(jobPrefix)}
                  <span className="mx-2 text-[var(--textTertiary)]">|</span>
                  {STRINGS.candidateResult.rounds(groups.length)}
                  {/* Only worth saying when a round was sat more than once —
                      otherwise it restates the round count. */}
                  {rounds.length > groups.length && (
                    <>
                      <span className="mx-2 text-[var(--textTertiary)]">|</span>
                      {STRINGS.candidateResult.attempts(rounds.length)}
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* The standing of each round is its latest sitting; older ones
                  are read inside the round's own tab. */}
              {groups.map((group) => {
                // The standing is the latest sitting that could be graded; a newer one nobody answered does not
                // replace it with PENDING.
                // The final status of a round is the newest sitting that ended in a pass or a fail; a later sitting that
                // was missed or gave no verdict does not overwrite it.
                const decided = group.attempts.find(
                  (a) => a.schedule.interviewResult === 'PASSED' || a.schedule.interviewResult === 'FAILED',
                );
                const graded = decided ?? group.attempts.find((a) => !isNotAssessable(a.schedule));
                return graded ? (
                  <span key={group.key} title={resultDisplay(graded.schedule).hint}>
                    <Badge variant={resultVariant(graded.schedule.interviewResult)}>
                      {group.label}: {resultDisplay(graded.schedule).label}
                    </Badge>
                  </span>
                ) : (
                  <Badge key={group.key} variant="warning" title={STRINGS.candidateResult.notAssessableHint}>
                    {group.label}: {STRINGS.candidateResult.notAssessable}
                  </Badge>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── The figures ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryStat
          icon={<BarChart3 size={16} />}
          value={overall != null ? scorePercent(overall) : '--'}
          label={STRINGS.candidateResult.overallScore}
          badge={(() => {
            const level = performanceLevel(overall);
            return level ? (
              <Badge variant={level.variant} size="sm">
                {level.label}
              </Badge>
            ) : null;
          })()}
          tone={overall == null ? 'neutral' : overall >= 6 ? 'success' : 'error'}
          hint={STRINGS.candidateResult.overallScoreHint}
        />
        <SummaryStat
          icon={<Users size={16} />}
          value={groups.length}
          label={STRINGS.scoreBreakdown.roundsAttended}
          hint={
            rounds.length > groups.length
              ? STRINGS.candidateResult.attemptsInTotal(rounds.length)
              : undefined
          }
        />
        <SummaryStat
          icon={<Shield size={16} />}
          value={totalWarnings}
          label={STRINGS.candidateResult.proctoringWarnings}
          tone={totalWarnings >= 3 ? 'error' : totalWarnings > 0 ? 'warning' : 'success'}
        />
        <SummaryStat
          icon={<Clock size={16} />}
          value={formatElapsedSeconds(totalMinutes)}
          label={STRINGS.candidateResult.timeInInterview}
          hint={STRINGS.candidateResult.timeInInterviewHint}
        />
      </div>

      {/* ── Tabs ────────────────────────────────────────────────────── */}
      <div className="flex gap-1 rounded-2xl border border-[var(--borderMuted,var(--border))] bg-[var(--bgSubtle,var(--surface1))] p-1.5">
        {tabs.map((tab) => {
          const isActive = activeTab === tab;
          const group = tab === 'overview' ? undefined : groups.find((g) => g.key === tab);
          // The server's label where there is one, and the attempt count beside
          // it so a re-sat round says so before the tab is opened.
          const label =
            tab === 'overview'
              ? STRINGS.candidateResult.overview
              : `${group?.label ?? INTERVIEW_ROUND_LABELS[tab as InterviewRound]}${
                  (group?.attempts.length ?? 0) > 1 ? ` (${group?.attempts.length})` : ''
                }`;
          return (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-2 py-2.5 text-xs font-semibold transition-all duration-200 sm:px-4 sm:text-sm ${
                isActive
                  ? 'bg-[var(--primary)] text-white shadow-sm'
                  : 'text-[var(--textSecondary)] hover:bg-[var(--bgMuted,var(--surface2))] hover:text-[var(--text)]'
              }`}
            >
              <span className="flex-shrink-0">
                {tab === 'overview' ? <BarChart3 size={15} /> : <MessageSquare size={15} />}
              </span>
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'overview' ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {groups.flatMap((group) =>
            group.attempts.map((attempt) => (
              <RoundSummaryCard
                key={attempt.schedule.id}
                attempt={attempt}
                onOpen={() => setActiveTab(group.key)}
              />
            )),
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {(groups.find((group) => group.key === activeTab)?.attempts ?? []).map(
            (attempt) => (
              <AttemptSection
                key={attempt.schedule.id}
                attempt={attempt}
                // Every sitting starts folded: the admin sees the whole list and opens the one they want.
                defaultOpen={false}
                // A full reload rather than patching the row: removing a
                // sitting changes the candidate's overall average and which
                // attempt is the current one, and both are derived here.
                onRemoved={() => load()}
                onRefresh={() => load(true)}
              />
            ),
          )}
        </div>
      )}
    </div>
  );
}

function BackLink({ label, onClick }: Readonly<{ label: string; onClick: () => void }>) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-2 text-sm font-medium text-[var(--textSecondary)] transition-colors hover:text-[var(--text)]"
    >
      <ArrowLeft size={16} />
      {STRINGS.candidateResult.backTo(label)}
    </button>
  );
}

// ── Overview ──────────────────────────────────────────────────────────

function RoundSummaryCard({
  attempt,
  onOpen,
}: Readonly<{ attempt: RoundAttempt; onOpen: () => void }>) {
  const { schedule, evaluation, attemptNumber, attemptCount } = attempt;
  const stored = evaluation ?? schedule.evaluation ?? null;
  const resolved = stored ? withRecordedLevelEvidence(stored, questionRows(attempt.transcript), schedule.round) : null;
  const score = resolved ? earnedInterviewScore(resolved) ?? undefined : undefined;
  const recommendation = resolved?.recommendation;
  const counts = transcriptCounts(attempt.transcript);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <CardTitle>{roundLabelOf(schedule)}</CardTitle>
            {attemptCount > 1 && (
              <p className="mt-0.5 text-xs text-[var(--textTertiary)]">
                {STRINGS.candidateResult.attemptOf(attemptNumber, attemptCount)}
                {attemptDateLabel(schedule) && ` · ${attemptDateLabel(schedule)}`}
              </p>
            )}
          </div>
          <Badge variant={isNotAttended(schedule) ? 'error' : statusVariant(schedule.attemptStatus)} size="sm">
            {attemptStatusLabel(schedule)}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-start gap-4">
          {/* The dial is on a 0-100 track and interview scores are 0-10. */}
          <RadialScore
            score={score != null ? score * 10 : 0}
            label={resolved?.evidenceLevel === 'INSUFFICIENT' ? 'Partial score' : STRINGS.candidateResult.score}
            status={schedule.interviewResult}
          />
          <div className="min-w-0 flex-1 space-y-2">
            {isNotAssessable(schedule) ? (
              <div className="space-y-1">
                <Badge variant="warning" size="md">
                  {STRINGS.candidateResult.notAssessable}
                </Badge>
                <p className="text-xs leading-relaxed text-[var(--textSecondary)]">
                  {STRINGS.candidateResult.notAssessableHint}
                </p>
              </div>
            ) : resolved?.evidenceLevel === 'INSUFFICIENT' ? (
              <p className="text-sm text-[var(--textSecondary)]">
                {resolved.resultReason ?? STRINGS.technicalReport.noDecision}
              </p>
            ) : score != null ? (
              <PerformanceRating
                score={score}
                reason={resolved?.summary}
                size="md"
                showMeaning
                failedLabel={
                  schedule.interviewResult === 'FAILED' || resolved?.meetsPassMark === false
                    ? STRINGS.candidateResult.didNotPass
                    : undefined
                }
              />
            ) : (
              <p className="text-sm text-[var(--textSecondary)]">{STRINGS.candidateResult.notScoredYet}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span title={resultDisplay(schedule).hint}>
                <Badge variant={resultVariant(schedule.interviewResult)} size="sm">
                  {resultDisplay(schedule).label}
                </Badge>
              </span>
              {recommendation && (
                <Badge variant={recommendationVariant(recommendation)} size="sm">
                  {recommendation.replace(/_/g, ' ')}
                </Badge>
              )}
            </div>
            {/* Why it passed or failed, beside the number: 82% and "Failed" with no reason cannot be acted on. */}
            {resolved?.resultReason && resolved.evidenceLevel !== 'INSUFFICIENT' && (
              <p className="text-xs font-medium text-[var(--text)]">{resolved.resultReason}</p>
            )}
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
              <div>
                <dt className="text-[var(--textTertiary)]">{STRINGS.candidateResult.duration}</dt>
                <dd className="text-[var(--textSecondary)]">{durationLabel(schedule)}</dd>
              </div>
              <div>
                <dt className="text-[var(--textTertiary)]">{STRINGS.candidateResult.warnings}</dt>
                <dd className="text-[var(--textSecondary)]">{warningsOf(schedule)}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* The same substance the aptitude and coding overview carries. This
            showed a dial, two numbers and a button — a reviewer could not tell
            from it how much was actually asked, what it covered, or how the
            interview ended, and had to open the round to learn anything. */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <SummaryStat value={counts.asked} label={STRINGS.candidateResult.questions} tone="info" />
          <SummaryStat value={counts.answered} label={STRINGS.candidateResult.answered} tone="success" />
          <SummaryStat value={counts.skipped} label={STRINGS.candidateResult.skipped} tone="warning" />
          <SummaryStat
            value={counts.averageScore == null ? '--' : counts.averageScore.toFixed(1)}
            label={STRINGS.candidateResult.avgAnswer}
            tone="primary"
            hint={STRINGS.candidateResult.avgAnswerHint}
          />
        </div>

        {resolved?.categoryScores?.length ? (
          <div className="mt-4 space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--textTertiary)]">
              {STRINGS.candidateResult.scoresByArea}
            </p>
            <p className="text-xs text-[var(--textTertiary)]">{STRINGS.candidateResult.scoresByAreaNote}</p>
            {resolved.categoryScores.map((category) =>
              category.assessed === false ? (
                <NotAssessedRow key={category.category} label={category.category} />
              ) : (
                <SkillBar
                  key={category.category}
                  label={category.category}
                  // Category scores are 0-10; SkillBar draws a percentage.
                  percentage={Math.round((category.score ?? 0) * 10)}
                  detail={scorePercent(category.score)}
                />
              ),
            )}
          </div>
        ) : null}

        <InterviewSubmissionInfo schedule={schedule} className="mt-4" />

        {resolved?.areasForImprovement?.length ? (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--textTertiary)]">
              {STRINGS.candidateResult.areasToImprove}
            </span>
            {resolved.areasForImprovement.map((area) => (
              <Badge key={area} variant="error" size="sm">
                {area}
              </Badge>
            ))}
          </div>
        ) : null}

        <Button variant="outline" size="sm" className="mt-4 w-full" onClick={onOpen}>
          {STRINGS.candidateResult.transcriptAndScores}
        </Button>
      </CardContent>
    </Card>
  );
}

/**
 * What the transcript says about how much was actually asked and answered.
 *
 * <p>Counted here rather than read off the schedule: {@code totalQuestionsAsked}
 * counts every interviewer turn including follow-ups and rephrases, which is
 * the right number for enforcing a budget and the wrong one for telling a
 * reviewer how much ground was covered.</p>
 */
function transcriptCounts(transcript: VoiceConversationEntryDTO[]) {
  const SKIPPED = '[NO RESPONSE - SKIPPED]';
  const asked = transcript.filter((e) => e.role === 'INTERVIEWER').length;
  const candidateTurns = transcript.filter((e) => e.role === 'CANDIDATE');
  const skipped = candidateTurns.filter((e) => e.content?.trim() === SKIPPED).length;
  const scores = candidateTurns
    .map((e) => e.answerScore)
    .filter((score): score is number => score != null);

  return {
    asked,
    answered: candidateTurns.length - skipped,
    skipped,
    averageScore: scores.length
      ? scores.reduce((sum, score) => sum + score, 0) / scores.length
      : null,
  };
}

// ── Evidence ──────────────────────────────────────────────────────────

/** An area no question tested: named, but with no score to read. */
function NotAssessedRow({ label }: Readonly<{ label: string }>) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-dashed border-[var(--border)] px-3 py-2">
      <span className="text-sm font-medium text-[var(--textSecondary)]">{label}</span>
      <Badge variant="default" size="sm">
        {STRINGS.scoreBreakdown.notAssessed}
      </Badge>
    </div>
  );
}

/** Says how much the score rests on, when it is not everything: too little asked, or some areas never reached. */
function EvidenceNotice({ evaluation }: Readonly<{ evaluation: { evidenceLevel?: string; coverage?: number; assessedScore?: number | null } }>) {
  if (evaluation.evidenceLevel === 'INSUFFICIENT') {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-300">
        <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" />
        <p>{STRINGS.scoreBreakdown.evidenceInsufficient}</p>
      </div>
    );
  }
  if (evaluation.evidenceLevel === 'PARTIAL' && evaluation.coverage != null) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-3 text-sm text-[var(--textSecondary)]">
        <Info size={16} className="mt-0.5 flex-shrink-0 text-[var(--primary)]" />
        <p>
          {STRINGS.scoreBreakdown.evidencePartial(
            Math.round(evaluation.coverage * 100),
            evaluation.assessedScore != null ? evaluation.assessedScore.toFixed(1) : null,
          )}
        </p>
      </div>
    );
  }
  return null;
}

// ── One attempt in full ───────────────────────────────────────────────

/**
 * One sitting, boxed and headed with which sitting it is.
 *
 * A round sat twice used to render as two panels butted together in one flow,
 * so a reviewer scrolling through scores, transcript and proctoring evidence
 * had no way of telling where the first sitting ended and the second began.
 * Each one now opens and closes on its own.
 */
function AttemptSection({
  attempt,
  defaultOpen,
  onRemoved,
  onRefresh,
}: Readonly<{
  attempt: RoundAttempt;
  defaultOpen: boolean;
  /** After a sitting is removed: the whole page is read again. */
  onRemoved: () => void;
  /** After a sitting is graded again: the data is read again without disturbing the page. */
  onRefresh: () => void;
}>) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(defaultOpen);
  const [exporting, setExporting] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const formatMenuRef = useRef<HTMLDivElement>(null);

  // The format menu closes on a click anywhere else or on Escape, like any other menu; it used to stay open until a
  // format was picked.
  useEffect(() => {
    if (!formatOpen) return;
    const onPointer = (event: MouseEvent) => {
      if (!formatMenuRef.current?.contains(event.target as Node)) setFormatOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFormatOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [formatOpen]);
  const [reEvaluating, setReEvaluating] = useState(false);
  const [confirmReEvaluate, setConfirmReEvaluate] = useState(false);
  const { schedule, attemptNumber, attemptCount } = attempt;

  /** Has the AI grade this interview again and shows the new result. */
  async function reEvaluate() {
    if (reEvaluating) return;
    setReEvaluating(true);
    try {
      await interviewService.reEvaluate(schedule.id);
      showToast(STRINGS.scoreBreakdown.reEvaluated, 'success');
      // Read again without a spinner, so this sitting stays open where it is.
      onRefresh();
      setConfirmReEvaluate(false);
    } catch {
      // Error toast auto-handled by the interceptor
    } finally {
      setReEvaluating(false);
    }
  }
  const date = attemptDateLabel(schedule);

  /**
   * This sitting as a workbook: the scored row, plus the transcript.
   *
   * <p>Per attempt rather than per candidate. A round sat twice produces two
   * different interviews with two different scores, and a file merging them
   * would be answering a question nobody asked.</p>
   */
  /**
   * This sitting as a file, in whichever format the reviewer needs.
   *
   * <p>Two, because they are not substitutes. The PDF is watermarked and
   * reads like a document — it goes to a hiring manager or onto the file. The
   * workbook has typed numbers and a transcript sheet, which is what you want
   * when comparing or filtering. Only the workbook existed, so attaching one
   * candidate's interview to an email meant sending a spreadsheet.</p>
   *
   * <p>Per attempt rather than per candidate: a round sat twice is two
   * interviews with two scores, and merging them answers no question.</p>
   */
  async function exportAttempt(format: 'pdf' | 'excel') {
    if (exporting) return;
    setExporting(true);
    setFormatOpen(false);
    try {
      if (format === 'pdf') {
        const blob = await buildInterviewReportPdf({
          schedule,
          evaluation: attempt.evaluation,
          transcript: attempt.transcript,
          reviewReasons: attempt.evaluation?.reviewReasons,
          proctoring: attempt.proctoring,
          generatedAt: new Date(),
        });
        downloadBlob(blob, interviewReportFileName(schedule));
      } else {
        const input = {
          jobTitle: schedule.jobPrefix,
          jobPrefix: schedule.jobPrefix,
          rows: [schedule],
          totalCandidates: 1,
          filters: { round: schedule.roundLabel ?? schedule.round ?? STRINGS.candidateResult.interviewFallback },
          generatedAt: new Date(),
          transcript: attempt.transcript,
        };
        downloadBlob(await buildInterviewWorkbook(input), interviewWorkbookFileName(input));
      }
    } catch {
      showToast(STRINGS.candidateResult.downloadFailed, 'error');
    } finally {
      setExporting(false);
    }
  }

  return (
    // No overflow-hidden: it clipped the Download menu, which opens below the header row and outside the box when
    // the section is folded, leaving only a sliver of it on screen.
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface1)]">
      {confirmReEvaluate && (
        <ConfirmDialog
          isOpen
          variant="warning"
          title={STRINGS.scoreBreakdown.reEvaluateTitle}
          confirmText={STRINGS.scoreBreakdown.reEvaluate}
          isLoading={reEvaluating}
          onClose={() => !reEvaluating && setConfirmReEvaluate(false)}
          onConfirm={reEvaluate}
          message={
            reEvaluating ? STRINGS.scoreBreakdown.reEvaluatingNote : STRINGS.scoreBreakdown.reEvaluateConfirm
          }
        />
      )}
      <div className="flex flex-wrap items-center gap-2 px-2 py-2 sm:px-3">
        <button
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          // A floor on the width: without one the title was squeezed to nothing whenever the badges and buttons
          // beside it filled the row, and the buttons then wrapped underneath it instead of the title keeping its line.
          className="flex min-w-[12rem] flex-1 items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-[var(--bgMuted,var(--surface2))]"
        >
          <ChevronDown
            size={16}
            className={`flex-shrink-0 text-[var(--textTertiary)] transition-transform duration-200 ${
              open ? '' : '-rotate-90'
            }`}
          />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-[var(--text)]">
              {attemptCount > 1
                ? STRINGS.candidateResult.attemptOf(attemptNumber, attemptCount)
                : roundLabelOf(schedule)}
            </span>
            {date && (
              <span className="block truncate text-xs text-[var(--textTertiary)]">{date}</span>
            )}
          </span>
        </button>

        {/* Outside the toggle: a button cannot hold buttons, and these open
            players rather than folding the section. */}
        <div className="flex flex-wrap items-center gap-2 px-2">
          <Badge variant={isNotAttended(schedule) ? 'error' : statusVariant(schedule.attemptStatus)} size="sm">
            {attemptStatusLabel(schedule)}
          </Badge>
          <span title={resultDisplay(schedule).hint}>
            <Badge variant={resultVariant(schedule.interviewResult)} size="sm">
              {resultDisplay(schedule).label}
            </Badge>
          </span>
          <Badge variant="info" size="sm">{interviewCompletionLabel(schedule.completionReason)}</Badge>
          {/* Two separate recordings: the candidate's camera and the screen
              they shared. For a coding round the screen is the only evidence of
              how the answer was reached, so it gets its own button rather than
              being folded into "Recording". */}
          {/* This one interview as a workbook — the same file the list
              exports, narrowed to this candidate and with the transcript
              alongside it. The exam side has had a per-candidate download for
              a while; an interview reviewer had to go back to the list and
              export the whole cohort to get anything. */}
          {schedule.attemptStatus === 'COMPLETED' && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmReEvaluate(true)}
              disabled={reEvaluating}
              leftIcon={reEvaluating ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              title={STRINGS.scoreBreakdown.reEvaluateConfirm}
            >
              {reEvaluating ? STRINGS.scoreBreakdown.reEvaluating : STRINGS.scoreBreakdown.reEvaluate}
            </Button>
          )}
          <div className="relative" ref={formatMenuRef}>
            <Button
              variant="ghost"
              size="sm"
              aria-haspopup="menu"
              aria-expanded={formatOpen}
              leftIcon={
                exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />
              }
              onClick={() => setFormatOpen((open) => !open)}
              disabled={exporting}
            >
              {STRINGS.candidateResult.download}
            </Button>
            {formatOpen && !exporting && (
              <div className="absolute right-0 top-full z-30 mt-1 w-56 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--cardBg)] shadow-lg">
                <FormatOption
                  icon={<FileText size={15} />}
                  title={STRINGS.candidateResult.pdf}
                  hint={STRINGS.candidateResult.pdfHint}
                  onClick={() => exportAttempt('pdf')}
                />
                <FormatOption
                  icon={<FileSpreadsheet size={15} />}
                  title={STRINGS.candidateResult.excel}
                  hint={STRINGS.candidateResult.excelHint}
                  onClick={() => exportAttempt('excel')}
                />
              </div>
            )}
          </div>
          {schedule.recordReferences ? (
            <RecordingPlayerButton
              scheduleId={schedule.id}
              kind="camera"
              label={STRINGS.candidateResult.camera}
              transcript={attempt.transcript}
              scheduleStartedAt={schedule.startedAt}
              endedAt={schedule.endedAt}
            />
          ) : (
            <MissingRecording
              label={STRINGS.candidateResult.camera}
              reason={recordingFailureFor(attempt.proctoring, 'camera')}
              inProgress={schedule.attemptStatus === 'IN_PROGRESS'}
              startedAt={recordingStartedAt(attempt.proctoring, 'camera')}
            />
          )}
          {schedule.screenRecordReferences ? (
            <RecordingPlayerButton
              scheduleId={schedule.id}
              kind="screen"
              label={STRINGS.candidateResult.sharedScreen}
              transcript={attempt.transcript}
              scheduleStartedAt={schedule.startedAt}
              endedAt={schedule.endedAt}
            />
          ) : (
            <MissingRecording
              label={STRINGS.candidateResult.sharedScreen}
              reason={recordingFailureFor(attempt.proctoring, 'screen')}
              inProgress={schedule.attemptStatus === 'IN_PROGRESS'}
              startedAt={recordingStartedAt(attempt.proctoring, 'screen')}
            />
          )}
          {/* The paired phone's recording. Shown only where a phone was in play —
              either it recorded, or the browser said something about it —
              because an interview sat without one would otherwise carry a
              "never recorded" chip for a camera that was never there. */}
          {(schedule.mobileRecordReferences ||
            attempt.proctoring.some(
              (event) =>
                (event.eventType ?? '').startsWith('mobile_recording') ||
                (event.details ?? '').toLowerCase().startsWith('mobile recording'),
            )) &&
            (schedule.mobileRecordReferences ? (
              <RecordingPlayerButton
                scheduleId={schedule.id}
                kind="mobile"
                label={STRINGS.candidateResult.phone}
                transcript={attempt.transcript}
                scheduleStartedAt={schedule.startedAt}
                endedAt={schedule.endedAt}
              />
            ) : (
              <MissingRecording
                label={STRINGS.candidateResult.phone}
                reason={recordingFailureFor(attempt.proctoring, 'mobile')}
                inProgress={schedule.attemptStatus === 'IN_PROGRESS'}
                startedAt={recordingStartedAt(attempt.proctoring, 'mobile')}
              />
            ))}
          {/* Here as well as on the list, because this is where a reviewer
              works out that a sitting is a duplicate or a test run — having
              to go back to the list to act on it is how they end up not
              acting on it. Soft and audited either way. */}
          <MoveToStrengthOutButton interview={schedule} onMoved={() => onRefresh()} variant="primary" />
          {!schedule.deletedAt && (
            <InterviewResultRemoveButton interview={schedule} onRemoved={onRemoved} />
          )}
        </div>
      </div>

      <InterviewRemovalNotice interview={schedule} className="mx-2 mb-2" />

      {open && (
        <div className="border-t border-[var(--border)] p-3 sm:p-4">
          <RoundDetailPanel round={attempt} />
        </div>
      )}
    </section>
  );
}

function RoundDetailPanel({ round }: Readonly<{ round: RoundDetail }>) {
  const { schedule, evaluation, proctoring } = round;
  // Answers a reviewer has re-scored on this screen, applied over what was loaded so the change shows at once.
  const [reviewed, setReviewed] = useState<Map<number, VoiceConversationEntryDTO>>(new Map());
  const transcript = useMemo(
    () => round.transcript.map((entry) => reviewed.get(entry.id) ?? entry),
    [round.transcript, reviewed],
  );
  const onReviewed = useCallback(
    (entry: VoiceConversationEntryDTO) => setReviewed((prev) => new Map(prev).set(entry.id, entry)),
    [],
  );
  const questions = useMemo(() => questionRows(transcript), [transcript]);
  const resolved = useMemo(() => evaluation ? withRecordedLevelEvidence(evaluation, questions, schedule.round) : null, [evaluation, questions, schedule.round]);
  // Which question each answer belongs to, so the grader's note on it can sit under the answer.
  const answerNumbers = useMemo(() => answerQuestionNumbers(transcript), [transcript]);
  const notesByQuestion = useMemo(
    () => new Map((evaluation?.answerNotes ?? []).map((n) => [n.questionNumber, n])),
    [evaluation?.answerNotes],
  );
  const isTechnicalRound = roundKeyOf(schedule) !== 'L4_MANAGERIAL';
  const recordingKinds = useMemo(() => availableRecordingKinds(schedule), [schedule]);
  const { segmentsByQuestionId, orderedSegments } = useMemo(
    () => buildTranscriptQaSegments(transcript, schedule.endedAt),
    [transcript, schedule.endedAt],
  );
  const [playingQuestionId, setPlayingQuestionId] = useState<number | null>(null);

  return (
    <div className="space-y-6">
      <TranscriptClipModal
        isOpen={playingQuestionId !== null}
        scheduleId={schedule.id}
        scheduleStartedAt={schedule.startedAt}
        availableKinds={recordingKinds}
        segments={orderedSegments}
        activeQuestionId={playingQuestionId}
        notesByQuestion={notesByQuestion}
        onSelectQuestion={setPlayingQuestionId}
        onClose={() => setPlayingQuestionId(null)}
      />
      {/* How it ended, first, because it changes how everything below reads.
          This replaces a red banner that fired for one of the six completion
          reasons — the other five ended an interview just as consequentially
          and said nothing at all. */}
      <Card>
        <CardContent className="pt-5">
          <InterviewSubmissionInfo schedule={schedule} />
        </CardContent>
      </Card>

      {/* ── Scores by area ──────────────────────────────────────────── */}
      {/* First, because the verdict is what a reviewer came for; the evidence (proctoring, transcript) supports it
          below. L2 and L3 get the domain report; the managerial round keeps its own area list. */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <BarChart3 size={18} className="text-[var(--primary)]" />
            <CardTitle>{isTechnicalRound ? STRINGS.technicalReport.title : STRINGS.candidateResult.scoresByArea}</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {resolved?.categoryScores?.length && isTechnicalRound ? (
            <div className="space-y-5">
              <EvidenceNotice evaluation={resolved} />
              <HiringVerdict evaluation={resolved} />
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-4">
                <h4 className="mb-2 text-sm font-semibold text-[var(--text)]">{STRINGS.candidateResult.overallAssessment}</h4>
                {resolved.evidenceLevel === 'INSUFFICIENT' ? (
                  <p className="text-sm text-[var(--textSecondary)]">{resolved.resultReason ?? STRINGS.technicalReport.noDecision}</p>
                ) : <PerformanceRating
                  score={resolved.overallScore}
                  reason={resolved.summary}
                  size="md"
                  showMeaning
                  failedLabel={resolved.meetsPassMark === false ? STRINGS.candidateResult.didNotPass : undefined}
                />}
              </div>
              <TechnicalDomainReport evaluation={resolved} rows={questions} round={schedule.round} />
              <div className="border-t border-[var(--border)] pt-4">
                <SkillLevelMatrix evaluation={resolved} rows={questions} />
              </div>
              <div className="border-t border-[var(--border)] pt-4">
                <AreaBreakdown evaluation={resolved} rows={questions} />
              </div>
              <div className="grid gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-2">
                <BulletList title={STRINGS.candidateResult.strengths} items={resolved.strengths} tone="success" />
                <BulletList
                  title={STRINGS.candidateResult.areasToImprove}
                  items={resolved.areasForImprovement}
                  tone="warning"
                />
              </div>
              <ImprovementPlan evaluation={resolved} />
              <details className="rounded-xl border border-[var(--border)] p-3">
                <summary className="cursor-pointer text-sm font-semibold text-[var(--text)]">
                  {STRINGS.technicalReport.howBuilt}
                </summary>
                <div className="mt-3">
                  <ScoreBreakdown evaluation={resolved} transcript={transcript} />
                </div>
              </details>
            </div>
          ) : resolved?.categoryScores?.length ? (
            <div className="space-y-4">
              {/* The verdict first, in words, with the grader's reasoning: which candidate is strongest and why
                  should not need a reviewer to interpret a number. */}
              <EvidenceNotice evaluation={resolved} />
              <HiringVerdict evaluation={resolved} />
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-4">
                <h4 className="mb-2 text-sm font-semibold text-[var(--text)]">{STRINGS.candidateResult.overallAssessment}</h4>
                {resolved.evidenceLevel === 'INSUFFICIENT' ? (
                  <p className="text-sm text-[var(--textSecondary)]">{resolved.resultReason ?? STRINGS.technicalReport.noDecision}</p>
                ) : <PerformanceRating
                  score={resolved.overallScore}
                  reason={resolved.summary}
                  size="md"
                  showMeaning
                />}
              </div>
              <div className="border-t border-[var(--border)] pt-4">
                <AreaBreakdown evaluation={resolved} rows={questions} />
              </div>
              <div className="border-t border-[var(--border)] pt-4">
                <h4 className="mb-3 text-sm font-semibold text-[var(--text)]">{STRINGS.candidateResult.howScoreReached}</h4>
                <ScoreBreakdown evaluation={resolved} transcript={transcript} />
              </div>
              <h4 className="border-t border-[var(--border)] pt-4 text-sm font-semibold text-[var(--text)]">
                {STRINGS.candidateResult.eachAreaWithReasoning}
              </h4>
              {resolved.categoryScores.map((category) => (
                <div key={category.category} className="space-y-1.5">
                  {category.assessed === false ? (
                    <NotAssessedRow label={category.category} />
                  ) : (
                    <>
                      <SkillBar
                        label={category.category}
                        // Category scores are 0-10; SkillBar draws a percentage.
                        percentage={Math.round((category.score ?? 0) * 10)}
                        detail={scorePercent(category.score)}
                      />
                      <PerformanceRating score={category.score} reason={category.feedback} showMeaning />
                    </>
                  )}
                  <AreaQuestions numbers={category.questionNumbers} rows={questions} />
                </div>
              ))}
              <div className="grid gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-2">
                <BulletList title={STRINGS.candidateResult.strengths} items={resolved.strengths} tone="success" />
                <BulletList
                  title={STRINGS.candidateResult.areasToImprove}
                  items={resolved.areasForImprovement}
                  tone="warning"
                />
              </div>
              <ImprovementPlan evaluation={resolved} />
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-[var(--textSecondary)]">
              {STRINGS.candidateResult.notScored}
            </p>
          )}
        </CardContent>
      </Card>


      {/* ── Who sat it, and where ───────────────────────────────────── */}
      <ProctoringCaptures
        interviewScheduleId={schedule.id}
        candidateEmail={schedule.email}
        jobPrefix={schedule.jobPrefix}
        moduleLabel={roundLabelOf(schedule)}
        contextNoun="interview"
      />

      {/* The paired phone's stills: the room as approved, and frames from during
          the interview. Draws nothing when there are none. */}
      <MobileCaptures scheduleId={schedule.id} />

      {/* ── Proctoring ──────────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Shield size={18} className="text-[var(--warning,orange)]" />
            <CardTitle>{STRINGS.candidateResult.proctoringEvents(proctoring.length)}</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {proctoring.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--textSecondary)]">
              {STRINGS.candidateResult.nothingFlagged}
            </p>
          ) : (
            <ul className="space-y-2">
              {proctoring.map((event, index) => (
                <li
                  key={index}
                  className="flex items-start justify-between gap-3 rounded-lg bg-[var(--surface1)] p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text)]">
                      {event.eventType?.replace(/_/g, ' ') ?? STRINGS.candidateResult.event}
                    </p>
                    {event.details && (
                      <p className="text-xs text-[var(--textSecondary)]">{event.details}</p>
                    )}
                  </div>
                  {event.timestamp && (
                    <span className="flex-shrink-0 text-xs text-[var(--textTertiary)]">
                      {parseServerInstant(event.timestamp).toLocaleTimeString()}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* ── The conversation ────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <MessageSquare size={18} className="text-[var(--primary)]" />
            <CardTitle>{STRINGS.candidateResult.transcriptTitle(transcript.length)}</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {transcript.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--textSecondary)]">
              {STRINGS.candidateResult.noTranscript}
            </p>
          ) : (
            <div className="space-y-3">
              {transcript.map((entry) => (
                <TranscriptTurn
                  key={entry.id}
                  entry={entry}
                  scheduleId={schedule.id}
                  onReviewed={onReviewed}
                  questionNumber={segmentsByQuestionId.get(entry.id)?.questionNumber}
                  hasAnyRecording={recordingKinds.length > 0}
                  onPlayQuestion={entry.role === 'INTERVIEWER' ? setPlayingQuestionId : undefined}
                  note={
                    entry.role === 'CANDIDATE' ? notesByQuestion.get(answerNumbers.get(entry.id) ?? -1) : undefined
                  }
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Last, because it is what the reviewer does after reading everything
          above rather than before. The flags that brought them here are
          repeated inside it, so the reason is in front of them as they decide. */}
      <InterviewReviewPanel
        scheduleId={schedule.id}
        aiResult={schedule.interviewResult}
        reviewReasons={resolved?.reviewReasons}
      />
    </div>
  );
}

/**
 * Says a recording is absent, rather than showing nothing.
 *
 * <p>A missing button is ambiguous: it looks the same whether the candidate
 * was never asked to share their screen or the upload failed on the way to
 * storage. Only one of those is a problem to chase, and the reviewer could not
 * tell which. Why it failed, where the client managed to report it, is in the
 * proctoring log beneath as a `recording_upload_failed` event.</p>
 */
/** One row of the download format menu. */
function FormatOption({
  icon,
  title,
  hint,
  onClick,
}: Readonly<{ icon: React.ReactNode; title: string; hint: string; onClick: () => void }>) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface1)]"
    >
      <span className="mt-0.5 text-[var(--primary)]">{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-[var(--text)]">{title}</span>
        <span className="block text-xs text-[var(--textSecondary)]">{hint}</span>
      </span>
    </button>
  );
}

/**
 * The reason a recording is missing, taken from what the candidate's browser
 * reported at the time.
 *
 * <p>The client files a {@code recording_upload_failed} event naming the
 * cause, the size and the number of attempts — and none of it was shown here.
 * The reviewer got "Camera: not saved" and a tooltip telling them to go and
 * read the proctoring log, which is both a worse answer and more work than
 * simply printing the reason that was already fetched for this page.</p>
 *
 * <p>Most recent first: a candidate who re-sat has more than one, and the
 * last attempt is the one being asked about.</p>
 */
function recordingFailureFor(
  events: ProctoringEvent[],
  kind: 'camera' | 'screen' | 'mobile',
): string | null {
  const latest = (match: (event: ProctoringEvent) => boolean) =>
    [...events].reverse().find(match)?.details ?? null;
  const mentions = (event: ProctoringEvent) => (event.details ?? '').toLowerCase().includes(kind);

  // 1. An upload that failed: the most specific answer there is.
  const uploadFailure = latest((event) => event.eventType === 'recording_upload_failed' && mentions(event));
  if (uploadFailure) return uploadFailure;

  // 2. Never started, or stopped. The candidate's browser said so at the
  //    time, so the reviewer is told that rather than "never recorded".
  const types =
    kind === 'camera'
      ? ['camera_recording_not_started']
      : kind === 'screen'
        ? ['screen_share_denied', 'screen_share_stopped']
        : ['mobile_recording_not_started', 'mobile_recording_issue'];
  const started = latest((event) => types.includes(event.eventType ?? ''));
  if (started) {
    // "Camera recording is required but…" reads as "Camera: required but…"
    // once the row's own label is in front of it.
    return started.replace(/^\w+ recording /i, '').replace(/^Candidate stopped/i, 'candidate stopped');
  }

  // Started, and then nothing was saved. Said as that, not as "never recorded": the phone did begin.
  if (kind === 'mobile' && events.some((event) => event.eventType === 'mobile_recording_started')) {
    return STRINGS.candidateResult.recording.phoneStartedNotSaved;
  }

  // 3. Switched off by configuration: absence that is not a failure.
  const policy = latest((event) => event.eventType === 'recording_policy');
  const label = kind === 'camera' ? 'Camera recording' : kind === 'screen' ? 'Screen recording' : 'Phone recording';
  if (policy && policy.includes(`${label}: not required`)) {
    return STRINGS.candidateResult.recording.notRequired;
  }
  return null;
}

/**
 * When the candidate's browser said this recording started, in the viewer's
 * own timezone — the proof, on a sitting still under way, that it did.
 */
function recordingStartedAt(events: ProctoringEvent[], kind: 'camera' | 'screen' | 'mobile'): string | null {
  const type =
    kind === 'camera'
      ? 'camera_recording_started'
      : kind === 'screen'
        ? 'screen_recording_started'
        : 'mobile_recording_started';
  const event = events.find((e) => e.eventType === type);
  if (!event?.timestamp) return null;
  const at = parseServerInstant(event.timestamp);
  return Number.isNaN(at.getTime()) ? null : at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function MissingRecording({
  label,
  reason,
  inProgress,
  startedAt,
}: Readonly<{ label: string; reason?: string | null; inProgress?: boolean; startedAt?: string | null }>) {
  // The interview has not finished, and nothing has gone wrong that the
  // candidate's browser reported. Recordings are saved in parts as it runs
  // (the first after about ten minutes) and the rest when it ends, so "never
  // recorded" would be a claim about something still happening.
  if (inProgress && !reason) {
    return (
      <span
        className="inline-flex items-start gap-1.5 rounded-lg border border-dashed border-sky-400/60 px-2 py-1 text-xs text-sky-700 dark:text-sky-400"
        title={STRINGS.candidateResult.recording.inProgressHint}
      >
        <VideoOff size={13} className="mt-0.5 shrink-0" />
        <span className="max-w-[22rem] truncate">
          {label}: {startedAt ? STRINGS.candidateResult.recording.since(startedAt) : STRINGS.candidateResult.recording.inProgress} — {STRINGS.candidateResult.recording.savingAsItRuns}
        </span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-start gap-1.5 rounded-lg border border-dashed px-2 py-1 text-xs ${
        reason
          ? 'border-amber-400/60 text-amber-700 dark:text-amber-400'
          : 'border-[var(--borderMuted)] text-[var(--textTertiary)]'
      }`}
      // The full text in the tooltip as well: the inline version is clamped
      // so one long failure cannot push the recording buttons off the row.
      title={
        reason ??
        STRINGS.candidateResult.recording.noFailureHint
      }
    >
      <VideoOff size={13} className="mt-0.5 shrink-0" />
      <span className="max-w-[22rem] truncate">
        {label}: {reason ? reason.replace(/^\w+ recording /, '') : STRINGS.candidateResult.recording.neverRecorded}
      </span>
    </span>
  );
}

function BulletList({
  title,
  items,
  tone,
}: Readonly<{ title: string; items?: string[]; tone: 'success' | 'warning' }>) {
  if (!items || items.length === 0) return null;
  const color = tone === 'success' ? 'text-[var(--success)]' : 'text-[var(--warning,orange)]';
  return (
    <div>
      <h4 className="mb-1.5 text-sm font-semibold text-[var(--text)]">{title}</h4>
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item} className="flex gap-2 text-sm text-[var(--textSecondary)]">
            <span className={`flex-shrink-0 ${color}`}>•</span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** How a probe turn is labelled. A new question needs no label — it is the norm. */
const LEVEL_VARIANT = {
  BASIC: 'default',
  INTERMEDIATE: 'info',
  ADVANCED: 'primary',
  EXPERT: 'success',
} as const;

/**
 * Lets a reviewer change one answer's score, with a reason, before the result is finalised. The AI's score stays on
 * record; the next re-evaluation grades from the reviewer's.
 */
function AnswerReviewControl({
  scheduleId,
  entry,
  onReviewed,
}: Readonly<{ scheduleId: number; entry: VoiceConversationEntryDTO; onReviewed: (e: VoiceConversationEntryDTO) => void }>) {
  const [open, setOpen] = useState(false);
  const [score, setScore] = useState<string>(String(entry.reviewedScore ?? entry.answerScore ?? ''));
  const [note, setNote] = useState(entry.reviewNote ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (clear = false) => {
    setSaving(true);
    setError(null);
    try {
      const { data } = await interviewService.reviewAnswer(
        scheduleId,
        entry.id,
        clear ? { score: null } : { score: Number(score), note },
      );
      onReviewed(data);
      setOpen(false);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (err: any) {
      setError(err?.response?.data?.message ?? 'The score could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1.5 text-[11px] font-semibold text-white/80 underline-offset-2 hover:underline"
      >
        {entry.reviewedScore != null ? 'Change reviewed score' : 'Adjust score'}
      </button>
    );
  }
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-white p-2.5 text-xs text-[var(--text)]">
      <div className="flex flex-wrap items-center gap-2">
        <label className="font-semibold" htmlFor={`review-score-${entry.id}`}>
          Score
        </label>
        <select
          id={`review-score-${entry.id}`}
          value={score}
          onChange={(e) => setScore(e.target.value)}
          className="rounded border border-[var(--border)] px-1.5 py-1"
        >
          {Array.from({ length: 11 }, (_, i) => (
            <option key={i} value={i}>
              {i * 10}%
            </option>
          ))}
        </select>
        {entry.answerScore != null && <span className="text-[var(--textSecondary)]">AI gave {scorePercent(entry.answerScore)}</span>}
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        placeholder="Why the score is being changed (required)"
        className="block w-full rounded border border-[var(--border)] p-1.5"
      />
      {error && <p className="text-[var(--error)]">{error}</p>}
      <p className="text-[var(--textTertiary)]">The AI’s score is kept on record. Re-evaluate with AI afterwards to update the overall result.</p>
      <div className="flex flex-wrap justify-end gap-2">
        {entry.reviewedScore != null && (
          <button type="button" disabled={saving} onClick={() => save(true)} className="px-2 py-1 font-semibold text-[var(--error)]">
            Remove review
          </button>
        )}
        <button type="button" disabled={saving} onClick={() => setOpen(false)} className="px-2 py-1 font-semibold">
          Cancel
        </button>
        <button
          type="button"
          disabled={saving || note.trim().length < 3 || score === ''}
          onClick={() => save()}
          className="rounded bg-[var(--primary)] px-3 py-1 font-semibold text-white disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
}

const TURN_KIND_LABELS: Partial<Record<NonNullable<VoiceConversationEntryDTO['turnKind']>, string>> =
  {
    FOLLOW_UP: STRINGS.candidateResult.turn.followUp,
    REPHRASE: STRINGS.candidateResult.turn.rephrased,
  };

function TranscriptTurn({
  entry,
  note,
  scheduleId,
  onReviewed,
  questionNumber,
  hasAnyRecording = false,
  onPlayQuestion,
}: Readonly<{
  entry: VoiceConversationEntryDTO;
  note?: { gotRight: string; missed: string };
  scheduleId: number;
  onReviewed: (entry: VoiceConversationEntryDTO) => void;
  questionNumber?: number;
  hasAnyRecording?: boolean;
  onPlayQuestion?: (questionId: number) => void;
}>) {
  const isCandidate = entry.role === 'CANDIDATE';
  const probeLabel = entry.turnKind ? TURN_KIND_LABELS[entry.turnKind] : undefined;
  // The server keeps a leading [CODING] on a coding question because the candidate's screen reads it to open the
  // notepad. A reviewer does not need the raw tag in the text; it is shown as a badge instead.
  const isCodingQuestion = !isCandidate && /^\s*\[CODING\]/i.test(entry.content ?? '');
  // A code answer is stored with the code and a note for the grader ("[CODE (text)] … [RUN OUTPUT] …") after the
  // spoken words. The code is shown in its own block below, so only the words are shown here, not the same code
  // twice and an internal note the reviewer does not need.
  const shownText = isCodingQuestion
    ? (entry.content ?? '').replace(/^\s*\[CODING\]\s*/i, '')
    : isCandidate && entry.codeContent
      ? (entry.content ?? '').split(/\n*\[CODE \(/)[0].trim() || STRINGS.technicalReport.codeOnly
      : entry.content;
  return (
    <div className={`flex ${isCandidate ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
          isCandidate
            ? 'bg-[var(--primary)] text-white'
            : 'bg-[var(--surface1)] text-[var(--text)]'
        }`}
      >
        {/* Why the interview doubled back, and onto what. Without these a
            reviewer reads three questions on hash maps and cannot tell a
            deliberate probe from the model losing the thread. */}
        {!isCandidate && (
          <div className="mb-1.5 flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              {entry.level && (
                <Badge variant={LEVEL_VARIANT[entry.level]} size="sm">
                  {STRINGS.technicalReport.levelNames[entry.level]}
                </Badge>
              )}
              {isCodingQuestion && (
                <Badge variant="info" size="sm">
                  {STRINGS.technicalReport.codingQuestion}
                </Badge>
              )}
              {probeLabel && (
                <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--textSecondary)]">
                  {probeLabel}
                </span>
              )}
              {/* The evaluation category the interviewer filed this under: a domain, not the kind of question. */}
              {entry.topic && (
                <span className="text-[10px] uppercase tracking-wider text-[var(--textTertiary)]">
                  {entry.skill ? `Skill: ${entry.skill} · ` : ''}
                  {entry.competency ? `Tests: ${entry.competency} · ` : ''}
                  {STRINGS.technicalReport.domainLabel}: {entry.topic}
                </span>
              )}
            </div>
            {onPlayQuestion && (
              <button
                type="button"
                onClick={() => onPlayQuestion(entry.id)}
                disabled={!hasAnyRecording}
                title={
                  hasAnyRecording
                    ? STRINGS.candidateResult.transcriptVideo.playQuestionHint(questionNumber ?? 1)
                    : STRINGS.candidateResult.transcriptVideo.noRecordingHint
                }
                className="inline-flex flex-shrink-0 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--cardBg)] px-2.5 py-1 text-xs font-semibold text-[var(--primary)] shadow-sm transition-colors hover:bg-[var(--primary)] hover:text-white disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-[var(--cardBg)] disabled:hover:text-[var(--primary)]"
              >
                <Play size={11} className="fill-current" />
                <span>{STRINGS.candidateResult.transcriptVideo.playButton}</span>
              </button>
            )}
          </div>
        )}

        {/* The attempt changed nothing — it was fenced off before it reached
            the model — but it is evidence about the candidate, and nobody
            should have to spot it by reading the whole transcript. */}
        {isCandidate && entry.injectionSuspected && (
          <div className="mb-1.5 flex items-center gap-1.5 rounded-lg bg-black/25 px-2 py-1">
            <ShieldAlert size={13} className="flex-shrink-0 text-white/90" />
            <span className="text-[11px] font-medium text-white/90">
              {STRINGS.candidateResult.turn.triedToInstruct}
            </span>
          </div>
        )}

        {/* Flagged by the interviewer and scored 0: the code here answers a different question. */}
        {isCandidate && entry.codeMismatch && (
          <div className="mb-1.5 flex items-center gap-1.5 rounded-lg bg-black/30 px-2 py-1">
            <AlertTriangle size={13} className="flex-shrink-0 text-amber-300" />
            <span className="text-[11px] font-semibold text-white">{STRINGS.technicalReport.codeMismatch}</span>
          </div>
        )}

        <p className="whitespace-pre-wrap text-sm">{shownText}</p>

        {isCandidate && entry.codeContent && (
          <CodeBlock code={entry.codeContent} language={entry.codeLanguage} />
        )}
        {/* The model was shown this when scoring, so a reviewer without it is
            reading a different transcript than the one that produced the score. */}
        {/* A reviewer's correction, shown beside the AI's score, never in place of the record of it. */}
        {isCandidate && entry.reviewedScore != null && (
          <div className="mt-2 rounded-lg bg-black/25 px-2.5 py-1.5 text-xs text-white">
            <span className="font-semibold">
              Reviewer: {scorePercent(entry.reviewedScore)}
              {entry.answerScore != null ? ` (AI gave ${scorePercent(entry.answerScore)})` : ''}
            </span>
            {entry.reviewNote && <span> — {entry.reviewNote}</span>}
            {entry.reviewedBy && <span className="block text-white/70">by {entry.reviewedBy}</span>}
          </div>
        )}
        {isCandidate && entry.answerScore != null && (
          <AnswerReviewControl scheduleId={scheduleId} entry={entry} onReviewed={onReviewed} />
        )}
        {/* Why the answer scored what it did: what was right, and what the missing marks were for. */}
        {/* Also when the answer lost marks and no note came back for it: the reviewer is told that, not shown nothing. */}
        {isCandidate && ((note && (note.gotRight || note.missed)) || (entry.answerScore != null && entry.answerScore < 10)) && (
          <div className="mt-2 space-y-1 rounded-lg bg-white/90 p-2.5 text-xs text-[var(--text)]">
            {entry.answerScore != null && (
              <p className="font-semibold">Why {scorePercent(entry.answerScore)}</p>
            )}
            {note?.gotRight && (
              <p>
                <span className="font-semibold text-[var(--success)]">✓ What was right: </span>
                {note.gotRight}
              </p>
            )}
            {missedReason(note?.missed) ? (
              <p>
                <span className="font-semibold text-[var(--error)]">
                  ✗ What was wrong or missing{entry.answerScore != null && entry.answerScore < 10 ? ` (−${(10 - entry.answerScore) * 10}%)` : ''}:{' '}
                </span>
                {missedReason(note?.missed)}
              </p>
            ) : (
              entry.answerScore != null && entry.answerScore < 10 && (
                <p className="text-[var(--textSecondary)]">
                  {STRINGS.candidateResult.turn.noReasonRecorded((10 - entry.answerScore) * 10)}
                </p>
              )
            )}
          </div>
        )}
        {isCandidate && entry.codeOutput?.trim() && (
          <div className="mt-2 rounded-lg bg-black/20 p-2">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-white/70">
              {STRINGS.candidateResult.turn.runOutput}
            </p>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-xs text-white/90">
              {entry.codeOutput}
            </pre>
          </div>
        )}

        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <span
            className={`text-xs ${isCandidate ? 'text-white/60' : 'text-[var(--textTertiary)]'}`}
          >
            {parseServerInstant(entry.timestamp).toLocaleTimeString()}
          </span>
          {isCandidate && entry.wordsPerMinute != null && (
            <span className="text-xs text-white/60">{STRINGS.candidateResult.turn.wpm(Math.round(entry.wordsPerMinute))}</span>
          )}
          {isCandidate && entry.confidenceScore != null && (
            <span className="text-xs text-white/60">
              {STRINGS.candidateResult.turn.confidence(Math.round(entry.confidenceScore))}
            </span>
          )}
          {/* The interviewer's read on this answer, and the one number here
              that is about whether it was right rather than how it sounded.
              It is what the next question's difficulty was set from. */}
          {isCandidate && entry.answerScore != null && (
            <span className="text-xs font-medium text-white/80">{scorePercent(entry.answerScore)}</span>
          )}
          {/* Correct or not, as the server judged it against the pass mark when the answer was rated. */}
          {isCandidate && entry.answerCorrect != null && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                entry.answerCorrect ? 'bg-white/90 text-[var(--success)]' : 'bg-black/30 text-white'
              }`}
            >
              {/* An answer that passed but lost marks is not shown as simply "Correct" beside what was wrong. */}
              {!entry.answerCorrect
                ? `✗ ${STRINGS.technicalReport.notCorrect}`
                : (entry.reviewedScore ?? entry.answerScore ?? 10) < 10
                  ? `✓ ${STRINGS.technicalReport.mostlyCorrect}`
                  : `✓ ${STRINGS.technicalReport.correct}`}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
