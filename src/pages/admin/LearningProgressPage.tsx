import { useMemo, useState } from 'react';
import { ChevronRight, Download, GraduationCap, Loader2, RefreshCw, Search } from 'lucide-react';
import { CandidateLearningTracker } from '@/components/admin/CandidateLearningTracker';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/Toast';
import { useCachedLoad } from '@/hooks/useCachedLoad';
import { learningService } from '@/services/learning.service';
import type { LearnerRow, LearnerStatus } from '@/types/learning.types';
import { formatDate } from '@/utils/format.utils';
import { LEARNER_STATUS, buildLearnersWorkbook } from '@/utils/learning-overview.utils';
import { downloadBlob } from '@/utils/question-paper.utils';

const STATUSES = Object.keys(LEARNER_STATUS) as LearnerStatus[];
const HINT: Record<LearnerStatus, string> = {
  STUCK: '3 failed tests on one topic',
  INACTIVE: 'Nothing for 7 days',
  ACTIVE: 'Active in the last 7 days',
  NOT_STARTED: 'Has access, not begun',
  COMPLETED: 'All topics completed',
};
const field =
  'h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none';

/** Every learner on one page: who is moving, who is stuck, and who has not begun. A row opens the full record. */
export function LearningProgressPage() {
  const { showToast } = useToast();
  const { data, error, reload } = useCachedLoad('admin:learners', learningService.admin.learners);
  const [status, setStatus] = useState<LearnerStatus | null>(null);
  const [job, setJob] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<LearnerRow | null>(null);
  const [busy, setBusy] = useState<'refresh' | 'export' | null>(null);

  const jobs = useMemo(
    () => [...new Map((data ?? []).filter((r) => r.jobPrefix).map((r) => [r.jobPrefix, r.jobTitle])).entries()],
    [data],
  );
  /** The search and job filters; the status tiles count these. */
  const matching = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data ?? []).filter(
      (r) => (!job || r.jobPrefix === job) && (!q || `${r.name} ${r.email}`.toLowerCase().includes(q)),
    );
  }, [data, job, search]);
  const shown = useMemo(() => {
    const rows = status ? matching.filter((r) => r.status === status) : matching;
    // Those who need the admin come first.
    return [...rows].sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status));
  }, [matching, status]);

  const refresh = async () => {
    setBusy('refresh');
    await reload();
    setBusy(null);
  };
  const exportRows = async () => {
    setBusy('export');
    try {
      const scope = job ? `_${job.replace(/[^\w.-]+/g, '-')}` : '';
      downloadBlob(
        await buildLearnersWorkbook(shown),
        `learning-progress${scope}_${new Date().toISOString().slice(0, 10)}.xlsx`,
      );
    } catch {
      showToast('Could not build the Excel file. Please try again.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">Learning Progress</h1>
          <p className="mt-1 text-sm text-[var(--textSecondary)]">
            Every candidate with Learn access or a roadmap. Open one to see all their answers and results.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            isLoading={busy === 'refresh'}
            leftIcon={<RefreshCw size={14} />}
            onClick={() => void refresh()}
          >
            Refresh
          </Button>
          <Button
            size="sm"
            isLoading={busy === 'export'}
            disabled={shown.length === 0}
            leftIcon={<Download size={14} />}
            onClick={() => void exportRows()}
          >
            Export to Excel
          </Button>
        </div>
      </div>

      {!data ? (
        error ? (
          <EmptyState
            icon={<GraduationCap size={44} />}
            title="Could not load learning progress"
            description={error instanceof Error ? error.message : 'Please try again.'}
            action={{ label: 'Retry', onClick: () => void reload() }}
          />
        ) : (
          <div className="flex justify-center py-16" role="status" aria-label="Loading learning progress">
            <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
          </div>
        )
      ) : (
        <>
          <div
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
            role="group"
            aria-label="Filter by status"
          >
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={status === s}
                onClick={() => setStatus(status === s ? null : s)}
                className={`rounded-xl border p-4 text-left transition ${
                  status === s
                    ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                    : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]'
                }`}
              >
                <span className="block text-2xl font-bold tabular-nums text-[var(--text)]">
                  {matching.filter((r) => r.status === s).length}
                </span>
                <span className="block text-sm font-semibold text-[var(--text)]">{LEARNER_STATUS[s].label}</span>
                <span className="block text-xs text-[var(--textSecondary)]">{HINT[s]}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--textTertiary)]"
              />
              <input
                type="search"
                aria-label="Search by name or email"
                placeholder="Search by name or email"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`${field} pl-9 pr-3`}
              />
            </div>
            <select
              aria-label="Filter by job"
              value={job}
              onChange={(e) => setJob(e.target.value)}
              className={`${field} px-3 sm:w-72`}
            >
              <option value="">All jobs</option>
              {jobs.map(([prefix, title]) => (
                <option key={prefix} value={prefix}>
                  {title ? `${prefix} · ${title}` : prefix}
                </option>
              ))}
            </select>
          </div>

          {shown.length === 0 ? (
            <EmptyState
              icon={<GraduationCap size={44} />}
              title={data.length === 0 ? 'No learners yet' : 'No learners match'}
              description={
                data.length === 0
                  ? 'Turn on Learn for a candidate and they will appear here.'
                  : 'Try another status, job or search.'
              }
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              <p
                className="border-b border-[var(--border)] px-4 py-2.5 text-xs text-[var(--textSecondary)]"
                role="status"
              >
                {shown.length === 1 ? '1 learner' : `${shown.length} learners`}
              </p>
              <ul className="divide-y divide-[var(--border)]">
                {shown.map((r) => (
                  <Learner key={`${r.email}|${r.jobPrefix}`} row={r} onOpen={() => setOpen(r)} />
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {open && (
        <CandidateLearningTracker
          key={open.email}
          email={open.email}
          candidateName={open.name}
          forceFullScreen
          onCloseFullScreen={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function Learner({ row: r, onOpen }: Readonly<{ row: LearnerRow; onOpen: () => void }>) {
  const { label, variant } = LEARNER_STATUS[r.status];
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-4 py-4 text-left transition hover:bg-[var(--surfaceHover)] lg:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1.7fr)_7rem_1.25rem]"
      >
        <span className="min-w-0">
          <span className="block truncate font-semibold text-[var(--text)]">{r.name}</span>
          <span className="block truncate text-xs text-[var(--textSecondary)]">{r.email}</span>
          <span className="block truncate text-xs text-[var(--textSecondary)]">
            {r.jobPrefix ? [r.jobPrefix, r.jobTitle].filter(Boolean).join(' · ') : 'No roadmap yet'}
            {!r.learnOn && ' · Learn is off'}
          </span>
        </span>
        <span className="order-3 col-span-2 min-w-0 lg:order-none lg:col-span-1">
          {r.hasPlan ? (
            <>
              <span className="flex justify-between gap-2 text-xs text-[var(--textSecondary)]">
                <span>
                  {r.topicsCompleted} of {r.topicsTotal} topics
                </span>
                <span className="font-semibold tabular-nums text-[var(--text)]">{r.percentComplete}%</span>
              </span>
              <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-[var(--border)]">
                <span
                  className="block h-full rounded-full bg-[var(--primary)]"
                  style={{ width: `${r.percentComplete}%` }}
                />
              </span>
            </>
          ) : (
            <span className="text-xs text-[var(--textSecondary)]">Roadmap not built</span>
          )}
        </span>
        <span className="order-4 col-span-2 text-xs text-[var(--textSecondary)] lg:order-none lg:col-span-1">
          {r.stuckOn && <span className="block font-semibold text-[var(--error)]">Stuck on {r.stuckOn}</span>}
          <span className="block">
            {r.averageTestScore == null ? 'No topic tests taken' : `Average topic score ${r.averageTestScore}%`}
          </span>
          <span className="block">{r.lastActiveAt ? `Last active ${formatDate(r.lastActiveAt)}` : 'Never active'}</span>
          {(r.waitingTests > 0 || r.missedTests > 0) && (
            <span className="block font-semibold text-[var(--warning)]">
              Coding tests:{' '}
              {[r.waitingTests > 0 && `${r.waitingTests} waiting`, r.missedTests > 0 && `${r.missedTests} missed`]
                .filter(Boolean)
                .join(', ')}
            </span>
          )}
        </span>
        <span className="order-2 justify-self-end lg:order-none lg:justify-self-start">
          <Badge size="sm" variant={variant}>
            {label}
          </Badge>
        </span>
        <ChevronRight size={18} className="hidden text-[var(--textTertiary)] lg:block" aria-hidden />
      </button>
    </li>
  );
}
