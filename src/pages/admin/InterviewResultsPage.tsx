import { STRINGS } from '@/constants/strings';
import { formatElapsedSeconds, parseServerInstant } from '@/utils/format.utils';
import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Loader2,
  Video,
  Eye,
  Download,
  Users,
  TrendingUp,
  Clock,
  Award,
  FileSpreadsheet,
  Trash2,
  X,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Select } from '@/components/ui/Select';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/Table';
import { EmptyState } from '@/components/ui/EmptyState';
import { RecordingPlayerButton } from '@/components/admin/RecordingPlayerButton';
import { MoveToStrengthOutButton } from '@/components/admin/MoveToStrengthOutButton';
import {
  InterviewRemovalNotice,
  InterviewResultRemoveButton,
  InterviewResultRestoreButton,
} from '@/components/admin/InterviewResultRemoval';
import { jobService } from '@/services/job.service';
import { interviewService } from '@/services/interview.service';
import { jobApplicationService } from '@/services/job-application.service';
import { getAppEmail } from '@/utils/application.utils';
import { performanceLevel } from '@/utils/performance-level.utils';
import { usePersistentState } from '@/hooks/usePersistentState';
import { useToast } from '@/components/ui/Toast';
import { downloadBlob } from '@/utils/question-paper.utils';
import {
  buildInterviewWorkbook,
  interviewWorkbookFileName,
} from '@/utils/interview-export.utils';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/config/routes';
import type { JobPostDTO } from '@/types/job.types';
import { attemptStatusLabel, isNotAssessable, isNotAttended, resultDisplay } from '@/utils/interview-standing.utils';
import type { InterviewSchedule, InterviewStats, InterviewRound } from '@/types/interview.types';
import { INTERVIEW_ROUND_LABELS } from '@/types/interview.types';
import {
  interviewCompletionLabel,
  interviewCompletionTone,
} from '@/utils/interview-submission.utils';
import { scorePercent } from '@/utils/format.utils';

/**
 * Widths for the fixed-layout table, in two sets.
 *
 * Pixels, not percentages. Each header carries 32px of padding and is a single
 * uppercase word with no break opportunity, so a percentage column that ends up
 * narrower than its own heading cannot wrap — "DURATION", "WARNINGS" and
 * "RECOMMENDATION" simply overflowed into the next column and the header row
 * read as one run-on word. Absolute widths are sized to the longest heading and
 * to the badges underneath it, and `TABLE_MIN_WIDTH` lets the table scroll
 * inside its card rather than compress below them.
 *
 * Kept as values rather than Tailwind `w-[..]` classes because Tailwind only
 * emits classes it can see in the source, never ones built at runtime.
 */
const COLUMN_WIDTHS = {
  withRound: {
    candidate: '200px', round: '130px', status: '115px', result: '100px', score: '85px',
    duration: '100px', submitted: '120px', warnings: '105px', completion: '125px', recommendation: '155px',
    actions: '150px',
  },
  withoutRound: {
    // `round` is never read here — the column is not rendered — but both sets
    // need the same keys for the lookup below to typecheck.
    candidate: '230px', round: '0', status: '125px', result: '110px', score: '95px',
    duration: '105px', submitted: '125px', warnings: '110px', completion: '135px', recommendation: '165px',
    actions: '160px',
  },
} as const;

/** Narrowest the table may get before the card scrolls it sideways. */
const TABLE_MIN_WIDTH = '1385px';

/** 'ALL' is the default view; the rest mirror the server's InterviewRound. */
type RoundFilter = 'ALL' | InterviewRound;

const ROUND_FILTER_OPTIONS: { value: RoundFilter; label: string }[] = [
  { value: 'ALL', label: STRINGS.interviewResults.allRounds },
  { value: 'L2_TECHNICAL', label: INTERVIEW_ROUND_LABELS.L2_TECHNICAL },
  { value: 'L3_ADVANCED_TECHNICAL', label: INTERVIEW_ROUND_LABELS.L3_ADVANCED_TECHNICAL },
  { value: 'L4_MANAGERIAL', label: INTERVIEW_ROUND_LABELS.L4_MANAGERIAL },
];

/**
 * What to call an interview's round.
 *
 * Prefers the label the server rendered, falls back to mapping the enum, and
 * only then to the technical round — which is what a row with no round at all
 * means, since that is the round the server defaults historic schedules to.
 */
function roundLabelOf(interview: InterviewSchedule): string {
  if (interview.roundLabel) return interview.roundLabel;
  if (interview.round) return INTERVIEW_ROUND_LABELS[interview.round];
  return INTERVIEW_ROUND_LABELS.L2_TECHNICAL;
}

function getStatusVariant(status: string): 'warning' | 'info' | 'success' {
  switch (status) {
    case 'NOT_ATTEMPTED':
      return 'warning';
    case 'IN_PROGRESS':
      return 'info';
    case 'COMPLETED':
      return 'success';
    default:
      return 'warning';
  }
}

function getResultVariant(result: string): 'warning' | 'success' | 'error' {
  switch (result) {
    case 'PASSED':
      return 'success';
    case 'FAILED':
      return 'error';
    default:
      return 'warning';
  }
}


/**
 * Colour for a recommendation badge.
 *
 * Grouped the way the server groups them: STRONG_HIRE, HIRE and LEAN_HIRE are
 * all passes, the other two are not. LEAN_HIRE previously fell past every
 * branch to the red default, so a candidate the AI recommended hiring was shown
 * in the same colour as one it rejected — and the "lean" verdicts are exactly
 * the ones a reviewer is meant to look at closely, so getting them backwards
 * was worse than showing nothing.
 */
function getRecommendationVariant(recommendation: string): 'success' | 'warning' | 'error' {
  if (recommendation === 'STRONG_HIRE' || recommendation === 'HIRE') return 'success';
  // Both "lean" verdicts are borderline; amber says "read this one" without
  // pre-judging which way it went.
  if (recommendation === 'LEAN_HIRE' || recommendation === 'LEAN_NO_HIRE') return 'warning';
  return 'error';
}

/** Warnings are reported under either field depending on interview vintage. */
function warningCountOf(interview: InterviewSchedule): number {
  return interview.warningCount ?? interview.proctoringWarnings ?? 0;
}

// ── Cells shared by the desktop row and the mobile card ────────────────

function ScoreCell({ interview }: Readonly<{ interview: InterviewSchedule }>) {
  const score = interview.evaluation?.overallScore;
  if (score == null) return <span className="text-sm text-[var(--textTertiary)]">--</span>;
  const level = performanceLevel(score);
  return (
    <span className="flex flex-col items-start gap-0.5">
      <span className="font-semibold text-[var(--text)]">{scorePercent(score)}</span>
      {level && (
        <Badge variant={level.variant} size="sm">
          {level.label}
        </Badge>
      )}
    </span>
  );
}

function RoundCell({ interview }: Readonly<{ interview: InterviewSchedule }>) {
  // Managerial reads as the later, softer round; technical as the default one.
  // Neither is a pass/fail signal, so both stay clear of success/error colours.
  const round = interview.round ?? 'L2_TECHNICAL';
  return (
    <Badge variant={round === 'L4_MANAGERIAL' ? 'secondary' : 'info'} size="sm">
      {roundLabelOf(interview)}
    </Badge>
  );
}

function WarningsCell({ interview }: Readonly<{ interview: InterviewSchedule }>) {
  const count = warningCountOf(interview);
  if (count === 0) return <span className="text-sm text-[var(--textTertiary)]">0</span>;
  return (
    <Badge variant={count >= 3 ? 'error' : 'warning'} size="sm">
      {count}
    </Badge>
  );
}

/**
 * The result that stands, and whether a person put it there.
 *
 * A screen showing only the final answer cannot say the machine was overruled,
 * which is the part someone opening this next actually needs to know — so the
 * AI's own verdict stays visible beside it rather than being replaced.
 */
function ResultCell({ interview }: Readonly<{ interview: InterviewSchedule }>) {
  const overridden = interview.overriddenResult;
  if (!overridden) {
    if (isNotAssessable(interview)) {
      return (
        <Badge
          variant="warning"
          size="sm"
          title={STRINGS.interviewResults.notAssessableHint}
        >
          {STRINGS.interviewResults.notAssessable}
        </Badge>
      );
    }
    return (
      <span title={resultDisplay(interview).hint}>
        <Badge variant={getResultVariant(interview.interviewResult)} size="sm">
          {resultDisplay(interview).label}
        </Badge>
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5">
      <Badge variant={getResultVariant(overridden)} size="sm">
        {overridden}
      </Badge>
      <span
        className="text-[10px] uppercase tracking-wider text-[var(--textTertiary)]"
        title={
          interview.overriddenBy
            ? `Overridden by ${interview.overriddenBy}. The AI concluded ${interview.interviewResult.toLowerCase()}.`
            : `Overridden. The AI concluded ${interview.interviewResult.toLowerCase()}.`
        }
      >
        overridden
      </span>
    </span>
  );
}

function CompletionCell({ interview }: Readonly<{ interview: InterviewSchedule }>) {
  if (!interview.completionReason) {
    return <span className="text-sm text-[var(--textTertiary)]">--</span>;
  }
  return (
    <Badge variant={interviewCompletionTone(interview.completionReason)} size="sm">
      {interviewCompletionLabel(interview.completionReason)}
    </Badge>
  );
}

function RecommendationCell({ interview }: Readonly<{ interview: InterviewSchedule }>) {
  const recommendation = interview.evaluation?.recommendation;
  if (!recommendation) return <span className="text-sm text-[var(--textTertiary)]">--</span>;
  return (
    <Badge variant={getRecommendationVariant(recommendation)} size="sm">
      {recommendation.replace(/_/g, ' ')}
    </Badge>
  );
}

function InterviewActions({
  interview,
  onViewDetail,
  onChanged,
}: Readonly<{
  interview: InterviewSchedule;
  onViewDetail: (i: InterviewSchedule) => void;
  onChanged: (updated: InterviewSchedule) => void;
}>) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Offered whatever the status. This was gated on COMPLETED, so a row
          that was in progress or never attended had an empty Actions cell and
          no way in — even though the transcript of what had been asked so far
          was sitting there to be read. The detail view already copes with a
          missing evaluation. */}
      <Button
        variant="ghost"
        size="sm"
        className="px-2"
        leftIcon={<Eye size={14} />}
        onClick={() => onViewDetail(interview)}
      >
        {STRINGS.interviewResults.view}
      </Button>
      {/* Was window.open on the stored s3:// reference, which no browser can
          open — the same blank tab the result page had. Both now use the one
          player, so a recording behaves the same from either place. */}
      {interview.recordReferences && (
        <RecordingPlayerButton
          scheduleId={interview.id}
          kind="camera"
          label={STRINGS.interviewResults.recording.camera}
          scheduleStartedAt={interview.startedAt}
          endedAt={interview.endedAt}
        />
      )}
      {interview.screenRecordReferences && (
        <RecordingPlayerButton
          scheduleId={interview.id}
          kind="screen"
          label={STRINGS.interviewResults.recording.screen}
          scheduleStartedAt={interview.startedAt}
          endedAt={interview.endedAt}
        />
      )}
      {interview.mobileRecordReferences && (
        <RecordingPlayerButton
          scheduleId={interview.id}
          kind="mobile"
          label={STRINGS.interviewResults.recording.phone}
          scheduleStartedAt={interview.startedAt}
          endedAt={interview.endedAt}
        />
      )}
      <MoveToStrengthOutButton interview={interview} onMoved={onChanged} />
      {/* Removal is soft and reversible, so both directions live here rather
          than behind separate screens. A removed row is only on this list at
          all because someone turned "Show removed" on. */}
      {interview.deletedAt ? (
        <InterviewResultRestoreButton interview={interview} onRestored={onChanged} />
      ) : (
        <InterviewResultRemoveButton interview={interview} onRemoved={onChanged} />
      )}
    </div>
  );
}

/**
 * When an interview was submitted: the moment it ended, however it ended. Shared by the Submitted column, the
 * date filter and the exports, so they can never disagree about which day a row belongs to.
 */
function submittedAtOf(interview: InterviewSchedule): Date | null {
  if (!interview.endedAt) return null;
  const parsed = parseServerInstant(interview.endedAt);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function describeDateRange(from: string, to: string): string {
  const day = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString();
  if (from && to) return `${day(from)} to ${day(to)}`;
  if (from) return `From ${day(from)}`;
  if (to) return `Up to ${day(to)}`;
  return '';
}

/** The date, with the time underneath, for the Submitted column. */
function SubmittedCell({ interview }: Readonly<{ interview: InterviewSchedule }>) {
  const at = submittedAtOf(interview);
  if (!at) return <span className="text-[var(--textTertiary)]">--</span>;
  return (
    <div className="leading-snug">
      <div className="text-[var(--textSecondary)]">{at.toLocaleDateString()}</div>
      <div className="text-xs text-[var(--textTertiary)]">
        {at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </div>
    </div>
  );
}

function formatDuration(startedAt?: string, endedAt?: string): string {
  if (!startedAt || !endedAt) return '--';
  // Read as the UTC instants they are, then shown to the second.
  const start = parseServerInstant(startedAt).getTime();
  const end = parseServerInstant(endedAt).getTime();
  return formatElapsedSeconds((end - start) / 1000);
}

export function InterviewResultsPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [jobs, setJobs] = useState<JobPostDTO[]>([]);
  const [selectedPrefix, setSelectedPrefix] = usePersistentState('interviewResults:selectedPrefix', '');
  // Deliberately not persisted, unlike the job. A filter that survives a reload
  // hides rows the reviewer never chose to hide on this visit; the job is the
  // thing worth remembering.
  const [roundFilter, setRoundFilter] = useState<RoundFilter>('ALL');
  const [allInterviews, setInterviews] = useState<InterviewSchedule[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [loadingResults, setLoadingResults] = useState(false);
  const [stats, setStats] = useState<InterviewStats | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  /**
   * Whether removed results are listed alongside live ones.
   *
   * Off by default and not persisted: a removed result is removed because
   * somebody wanted it off this screen, and a toggle that survives a reload
   * would quietly undo that for everyone who shares the browser.
   */
  const [showRemoved, setShowRemoved] = useState(false);
  // Submitted between. Each end is optional, so "everything since the 10th" needs only the one field. Not
  // persisted, for the same reason as the round filter.
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  // Each candidate's address as they registered it, by lower-cased address. The interview record can hold a
  // different capitalisation (it is matched and stored in more than one place), so rows are shown from this.
  const [registeredEmails, setRegisteredEmails] = useState<Map<string, string>>(new Map());
  const emailOf = useCallback(
    (row: { email: string }) => registeredEmails.get(row.email.toLowerCase()) ?? row.email,
    [registeredEmails],
  );

  useEffect(() => {
    fetchJobs();
  }, []);

  useEffect(() => {
    if (selectedPrefix) {
      fetchResults();
      fetchStats();
    } else {
      setInterviews([]);
      setStats(null);
    }
  }, [selectedPrefix, roundFilter, showRemoved]);

  async function fetchJobs() {
    setLoadingJobs(true);
    try {
      const res = await jobService.getAllJobs();
      setJobs(res.data ?? []);
    } catch {
      // Error toast auto-handled by interceptor
    } finally {
      setLoadingJobs(false);
    }
  }

  const dateFilterActive = dateFrom !== '' || dateTo !== '';
  const dateRangeInverted = !!dateFrom && !!dateTo && dateFrom > dateTo;
  // The rows the table, the count and both exports describe. Local midnight to local end of day, so a bound of the
  // 14th includes everything submitted on the 14th; an interview with no end time cannot satisfy a date range.
  const interviews = useMemo(() => {
    const from = dateFrom ? new Date(`${dateFrom}T00:00:00`) : null;
    const to = dateTo ? new Date(`${dateTo}T23:59:59.999`) : null;
    const inRange = dateFilterActive
      ? allInterviews.filter((row) => {
          const at = submittedAtOf(row);
          if (!at) return false;
          if (from && at < from) return false;
          if (to && at > to) return false;
          return true;
        })
      : allInterviews;
    // Newest first, in the table and in both exports: when it was submitted, or failing that when it started or was
    // booked, with the id breaking a tie. An interview that was never finished still sits where it happened.
    const stamp = (row: InterviewSchedule) => {
      const raw = row.endedAt ?? row.startedAt ?? row.assignedAt;
      const time = raw ? parseServerInstant(raw).getTime() : NaN;
      return Number.isNaN(time) ? 0 : time;
    };
    return [...inRange].sort((a, b) => stamp(b) - stamp(a) || (b.id ?? 0) - (a.id ?? 0));
  }, [allInterviews, dateFilterActive, dateFrom, dateTo]);

  const roundOrUndefined = roundFilter === 'ALL' ? undefined : roundFilter;
  // With one round selected the column would repeat the same value on every
  // row, so it is dropped and named once in the card header instead.
  const showRound = roundFilter === 'ALL';
  const columnWidths = showRound ? COLUMN_WIDTHS.withRound : COLUMN_WIDTHS.withoutRound;

  async function fetchResults() {
    if (!selectedPrefix) return;
    setLoadingResults(true);
    try {
      const [res, appsRes] = await Promise.all([
        interviewService.getResults(selectedPrefix, roundOrUndefined, { includeDeleted: showRemoved }),
        jobApplicationService.getByPrefix(selectedPrefix).catch(() => null),
      ]);
      setInterviews(res.data ?? []);
      setRegisteredEmails(
        new Map((appsRes?.data ?? []).map((app) => [getAppEmail(app).toLowerCase(), getAppEmail(app)])),
      );
    } catch {
      // Error toast auto-handled by interceptor
    } finally {
      setLoadingResults(false);
    }
  }

  async function fetchStats() {
    if (!selectedPrefix) return;
    try {
      // Same filter as the results call, so the cards describe the rows below.
      const res = await interviewService.getStats(selectedPrefix, roundOrUndefined);
      setStats(res.data);
    } catch {
      // Stats are optional
    }
  }

  /**
   * Open one candidate's rounds as a page.
   *
   * A dialog was the wrong container: a round carries a full transcript, scores
   * across seven areas and its proctoring events, and a reviewer needs to link
   * to that and come back to it.
   */
  /**
   * Open a candidate's interview result.
   *
   * Everything here leads to the same page. The row's View button used to open
   * a dialog instead, so the same result had two presentations — and the dialog
   * could show neither a full transcript nor the per-area scores without
   * scrolling a box inside a box.
   */
  function openCandidateResult(email: string) {
    navigate(ROUTES.ADMIN.interviewResultDetail(selectedPrefix, email));
  }

  /**
   * Fold a just-removed or just-restored row back into the table.
   *
   * <p>Patched in place rather than refetched: the server returns the row it
   * saved, and a refetch would cost a round trip and scroll the table back to
   * the top under whoever just clicked. A row that no longer belongs on the
   * current view — removed while "Show removed" is off — drops out here. The
   * figures above come from the server's own filter, so they are refetched.</p>
   */
  function applyRowChange(updated: InterviewSchedule) {
    setInterviews((rows) =>
      rows
        .map((row) => (row.id === updated.id ? updated : row))
        .filter((row) => showRemoved || !row.deletedAt),
    );
    fetchStats();
  }

  // CSV Export
  const handleExportCSV = useCallback(() => {
    if (interviews.length === 0) return;

    // Round is a column even when the view is filtered to one: an exported file
    // outlives the screen's filter state, and a reader opening it later cannot
    // otherwise tell which interview the numbers came from.
    const headers = STRINGS.interviewResults.csvHeaders;
    const rows = interviews.map((i) => [
      emailOf(i),
      roundLabelOf(i),
      i.attemptStatus,
      i.interviewResult,
      interviewCompletionLabel(i.completionReason),
      i.evaluation?.overallScore?.toFixed(1) ?? '',
      i.warningCount ?? i.proctoringWarnings ?? 0,
      formatDuration(i.startedAt, i.endedAt),
      submittedAtOf(i)?.toLocaleString() ?? '',
      i.assignedAt ? new Date(i.assignedAt).toLocaleDateString() : '',
      i.deadlineTime ? new Date(i.deadlineTime).toLocaleDateString() : '',
    ]);

    const csvContent = [headers, ...rows].map((row) => row.map((v) => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const roundSlug = roundFilter === 'ALL' ? '' : `-${roundFilter.toLowerCase()}`;
    link.download = `interview-results-${selectedPrefix}${roundSlug}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }, [interviews, selectedPrefix, roundFilter, emailOf]);

  /**
   * The same rows the table is showing, as a workbook.
   *
   * <p>Built from `interviews` — the filtered set — with the filter written
   * into the Summary sheet, so a partial export can never be read later as
   * the whole cohort.</p>
   */
  const handleExportExcel = useCallback(async () => {
    if (exportingExcel || interviews.length === 0) return;
    setExportingExcel(true);
    try {
      const input = {
        jobTitle: jobs.find((j) => j.jobPrefix === selectedPrefix)?.jobTitle ?? selectedPrefix,
        jobPrefix: selectedPrefix,
        rows: interviews.map((row) => ({ ...row, email: emailOf(row) })),
        totalCandidates: allInterviews.length,
        filters: {
          round: roundFilter === 'ALL' ? STRINGS.interviewResults.allRounds : INTERVIEW_ROUND_LABELS[roundFilter],
          ...(dateFilterActive ? { submitted: describeDateRange(dateFrom, dateTo) } : {}),
        },
        generatedAt: new Date(),
      };
      downloadBlob(await buildInterviewWorkbook(input), interviewWorkbookFileName(input));
    } catch {
      showToast(STRINGS.interviewResults.exportFailed, 'error');
    } finally {
      setExportingExcel(false);
    }
  }, [exportingExcel, interviews, emailOf, allInterviews.length, jobs, selectedPrefix, roundFilter, dateFilterActive, dateFrom, dateTo, showToast]);

  const jobOptions = [
    { value: '', label: STRINGS.interviewResults.selectJobPlaceholder },
    ...jobs.map((j) => ({ value: j.jobPrefix, label: `${j.jobTitle} (${j.jobPrefix})` })),
  ];

  if (loadingJobs) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 size={36} className="animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-[var(--text)]">{STRINGS.interviewResults.pageTitle}</h1>
        <p className="text-[var(--textSecondary)] mt-1">
          {STRINGS.interviewResults.pageSubtitle}
        </p>
      </div>

      {/* Job Selector */}
      <Card>
        <CardContent>
          {/* One row, like the assessment results: job, round and the submitted-between dates side by side, wrapping
              only when the window is too narrow. Each date end is optional. */}
          <div className="flex flex-wrap items-end gap-4">
            <div className="w-full sm:w-72">
              <Select
                label={STRINGS.interviewResults.selectJob}
                options={jobOptions}
                value={selectedPrefix}
                onChange={(e) => setSelectedPrefix(e.target.value)}
              />
            </div>
            <div className="w-full sm:w-48">
              <Select
                label={STRINGS.interviewResults.round}
                options={ROUND_FILTER_OPTIONS}
                value={roundFilter}
                onChange={(e) => setRoundFilter(e.target.value as RoundFilter)}
                disabled={!selectedPrefix}
              />
            </div>
            <div className="w-full sm:w-44">
              <Input
                type="date"
                label={STRINGS.interviewResults.submittedFrom}
                value={dateFrom}
                max={dateTo || undefined}
                disabled={!selectedPrefix}
                onChange={(e) => setDateFrom(e.target.value)}
              />
            </div>
            <div className="w-full sm:w-44">
              <Input
                type="date"
                label={STRINGS.interviewResults.submittedTo}
                value={dateTo}
                min={dateFrom || undefined}
                disabled={!selectedPrefix}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </div>
            {dateFilterActive && (
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<X size={14} />}
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
              >
                {STRINGS.interviewResults.clear}
              </Button>
            )}
          </div>
          {dateRangeInverted && (
            <p className="mt-3 text-sm text-[var(--error)]">
              {STRINGS.interviewResults.dateRangeInverted}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Stats Row */}
      {stats && selectedPrefix && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <CardContent>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
                  <Users size={20} className="text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-[var(--text)]">{stats.totalInterviews}</p>
                  <p className="text-xs text-[var(--textSecondary)]">{STRINGS.interviewResults.stats.totalInterviews}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center">
                  <TrendingUp size={20} className="text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-[var(--text)]">{stats.passRate}%</p>
                  <p className="text-xs text-[var(--textSecondary)]">{STRINGS.interviewResults.stats.passRate}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center">
                  <Award size={20} className="text-purple-600 dark:text-purple-400" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-[var(--text)]">{scorePercent(Number(stats.avgScore))}</p>
                  <p className="text-xs text-[var(--textSecondary)]">{STRINGS.interviewResults.stats.avgScore}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                  <Clock size={20} className="text-amber-600 dark:text-amber-400" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-[var(--text)]">{stats.avgDurationMinutes}m</p>
                  <p className="text-xs text-[var(--textSecondary)]">{STRINGS.interviewResults.stats.avgDuration}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Results Table */}
      {selectedPrefix && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <Video size={20} className="text-[var(--primary)]" />
                <CardTitle>{STRINGS.interviewResults.resultsTitle(interviews.length)}</CardTitle>
                {/* Named here rather than in a column: with a round selected
                    every row carries the same one, so it belongs to the whole
                    table, not to each line of it. */}
                {roundFilter !== 'ALL' && (
                  <Badge variant={roundFilter === 'L4_MANAGERIAL' ? 'secondary' : 'info'} size="sm">
                    {INTERVIEW_ROUND_LABELS[roundFilter]}
                  </Badge>
                )}
              </div>
              {/* Two formats, offered separately. CSV is what feeds another
                  system; the workbook is what a person reads — typed numbers
                  and dates, the filter recorded, and the same branding as the
                  exam export. Neither substitutes for the other. */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Off by default. Removed results are kept, not deleted, and
                    this is the way back to them — without it a removal would
                    be indistinguishable from an erasure to everyone except
                    whoever read the database. */}
                <Button
                  variant={showRemoved ? 'outline' : 'ghost'}
                  size="sm"
                  leftIcon={<Trash2 size={14} />}
                  onClick={() => setShowRemoved((on) => !on)}
                  title={
                    showRemoved
                      ? STRINGS.interviewResults.hideRemovedHint
                      : STRINGS.interviewResults.showRemovedHint
                  }
                >
                  {showRemoved ? STRINGS.interviewResults.hideRemoved : STRINGS.interviewResults.showRemoved}
                </Button>
              </div>
              {interviews.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={
                      exportingExcel ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <FileSpreadsheet size={14} />
                      )
                    }
                    onClick={handleExportExcel}
                    disabled={exportingExcel}
                  >
                    {STRINGS.interviewResults.exportExcel}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Download size={14} />}
                    onClick={handleExportCSV}
                  >
                    {STRINGS.interviewResults.exportCsv}
                  </Button>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {loadingResults ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 size={24} className="animate-spin text-[var(--primary)]" />
              </div>
            ) : interviews.length === 0 ? (
              <EmptyState
                icon={<Video size={48} />}
                title={STRINGS.interviewResults.empty.title}
                description={
                  dateFilterActive && allInterviews.length > 0
                    ? STRINGS.interviewResults.empty.inDateRange
                    : roundFilter === 'ALL'
                    ? STRINGS.interviewResults.empty.noneForJob
                    : STRINGS.interviewResults.empty.noneForRound(INTERVIEW_ROUND_LABELS[roundFilter])
                }
              />
            ) : (
              <>
                {/* Mobile: one card per interview. Nine columns is far past what
                    a phone can show, and the score and recommendation — the two
                    things this page exists to convey — were the first to be
                    pushed off the right edge. */}
                <div className="xl:hidden space-y-3">
                  {interviews.map((interview) => (
                    <div
                      key={interview.id}
                      className={`rounded-2xl border border-[var(--borderMuted,var(--border))] bg-[var(--cardBg)] p-4 space-y-3 ${
                        interview.deletedAt ? 'opacity-70' : ''
                      }`}
                    >
                      <InterviewRemovalNotice interview={interview} />
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => openCandidateResult(interview.email)}
                          className="min-w-0 break-all text-left font-medium text-[var(--primary)] underline-offset-2 hover:underline"
                        >
                          {emailOf(interview)}
                        </button>
                        <div className="flex-shrink-0">
                          <ScoreCell interview={interview} />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {showRound && <RoundCell interview={interview} />}
                        <Badge variant={isNotAttended(interview) ? 'error' : getStatusVariant(interview.attemptStatus)} size="sm">
                          {attemptStatusLabel(interview)}
                        </Badge>
                        <ResultCell interview={interview} />
                        <CompletionCell interview={interview} />
                        {interview.needsHumanReview && !interview.overriddenResult && (
                          <Badge variant="warning" size="sm">{STRINGS.interviewResults.needsReview}</Badge>
                        )}
                      </div>

                      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
                        <div className="min-w-0">
                          <dt className="text-xs text-[var(--textTertiary)] mb-0.5">{STRINGS.interviewResults.columns.duration}</dt>
                          <dd className="text-sm text-[var(--textSecondary)]">
                            {formatDuration(interview.startedAt, interview.endedAt)}
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-xs text-[var(--textTertiary)] mb-0.5">{STRINGS.interviewResults.columns.submitted}</dt>
                          <dd className="text-sm">
                            <SubmittedCell interview={interview} />
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-xs text-[var(--textTertiary)] mb-0.5">{STRINGS.interviewResults.columns.warnings}</dt>
                          <dd>
                            <WarningsCell interview={interview} />
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-xs text-[var(--textTertiary)] mb-0.5">
                            {STRINGS.interviewResults.columns.recommendation}
                          </dt>
                          <dd>
                            <RecommendationCell interview={interview} />
                          </dd>
                        </div>
                      </dl>

                      <InterviewActions
                        interview={interview}
                        onViewDetail={(row) => openCandidateResult(row.email)}
                        onChanged={applyRowChange}
                      />
                    </div>
                  ))}
                </div>

                {/* Desktop: fixed layout so the email column wraps instead of
                    stretching the table past the card. */}
                <div className="hidden xl:block">
                  {/* min-width so the columns keep their sizes and the card
                      scrolls, instead of squeezing headers until they collide.
                      Table already provides the overflow-x container. */}
                  <Table className="table-fixed" style={{ minWidth: TABLE_MIN_WIDTH }}>
                    <TableHeader>
                      <TableRow>
                        <TableHead style={{ width: columnWidths.candidate }}>{STRINGS.interviewResults.columns.candidate}</TableHead>
                        {showRound && (
                          <TableHead style={{ width: columnWidths.round }}>{STRINGS.interviewResults.columns.round}</TableHead>
                        )}
                        <TableHead style={{ width: columnWidths.status }}>{STRINGS.interviewResults.columns.status}</TableHead>
                        <TableHead style={{ width: columnWidths.result }}>{STRINGS.interviewResults.columns.result}</TableHead>
                        <TableHead style={{ width: columnWidths.score }}>{STRINGS.interviewResults.columns.score}</TableHead>
                        <TableHead style={{ width: columnWidths.duration }}>{STRINGS.interviewResults.columns.duration}</TableHead>
                        <TableHead style={{ width: columnWidths.submitted }}>{STRINGS.interviewResults.columns.submitted}</TableHead>
                        <TableHead style={{ width: columnWidths.warnings }}>{STRINGS.interviewResults.columns.warnings}</TableHead>
                        <TableHead style={{ width: columnWidths.completion }}>{STRINGS.interviewResults.columns.completion}</TableHead>
                        <TableHead style={{ width: columnWidths.recommendation }}>{STRINGS.interviewResults.columns.recommendation}</TableHead>
                        <TableHead style={{ width: columnWidths.actions }}>{STRINGS.interviewResults.columns.actions}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {interviews.map((interview) => (
                        // Dimmed and struck through, so a removed row cannot be
                        // read as a live one at a glance when "Show removed" is
                        // on. The reason sits under the address rather than in
                        // a tooltip: it is why the row is there at all.
                        <TableRow
                          key={interview.id}
                          className={interview.deletedAt ? 'opacity-60' : undefined}
                        >
                          <TableCell className="font-medium align-top break-all">
                            <button
                              type="button"
                              onClick={() => openCandidateResult(interview.email)}
                              className={`text-left text-[var(--primary)] underline-offset-2 hover:underline ${
                                interview.deletedAt ? 'line-through' : ''
                              }`}
                              title={STRINGS.interviewResults.seeRounds}
                            >
                              {emailOf(interview)}
                            </button>
                            {interview.deletedAt && (
                              <p className="mt-1 text-[11px] leading-snug text-red-600 dark:text-red-400">
                                {STRINGS.interviewResults.removedBy(
                                  interview.deletedBy || STRINGS.interviewResults.unknown,
                                  interview.deleteReason || STRINGS.interviewResults.noReason,
                                )}
                              </p>
                            )}
                          </TableCell>
                          {showRound && (
                            <TableCell className="align-top">
                              <RoundCell interview={interview} />
                            </TableCell>
                          )}
                          <TableCell className="align-top">
                            <Badge variant={isNotAttended(interview) ? 'error' : getStatusVariant(interview.attemptStatus)} size="sm">
                              {attemptStatusLabel(interview)}
                            </Badge>
                          </TableCell>
                          <TableCell className="align-top">
                            <Badge variant={getResultVariant(interview.interviewResult)} size="sm">
                              {interview.interviewResult}
                            </Badge>
                          </TableCell>
                          <TableCell className="align-top">
                            <ScoreCell interview={interview} />
                          </TableCell>
                          <TableCell className="align-top text-[var(--textSecondary)]">
                            {formatDuration(interview.startedAt, interview.endedAt)}
                          </TableCell>
                          <TableCell className="align-top">
                            <SubmittedCell interview={interview} />
                          </TableCell>
                          <TableCell className="align-top">
                            <WarningsCell interview={interview} />
                          </TableCell>
                          <TableCell className="align-top">
                            <CompletionCell interview={interview} />
                          </TableCell>
                          <TableCell className="align-top">
                            <RecommendationCell interview={interview} />
                          </TableCell>
                          <TableCell className="align-top">
                            <InterviewActions
                              interview={interview}
                              onViewDetail={(row) => openCandidateResult(row.email)}
                              onChanged={applyRowChange}
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

    </div>
  );
}
