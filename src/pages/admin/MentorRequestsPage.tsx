import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  Mail,
  MessageSquareText,
  Phone,
  RefreshCw,
  Save,
  Search,
  UserCheck,
  Users,
  Video,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { useToast } from '@/components/ui/Toast';
import { LearningServiceError, learningService } from '@/services/learning.service';
import {
  SUPPORT_CATEGORY_LABEL,
  type CareerSupportRequest,
  type SupportCategory,
  type SupportStatus,
} from '@/types/learning.types';
import { parseMentorRequestMessage } from '@/utils/mentor-request';

const STATUS_OPTIONS: SupportStatus[] = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED'];

const STATUS_META: Record<SupportStatus, { label: string; variant: 'info' | 'warning' | 'success' }> = {
  OPEN: { label: 'Pending Review', variant: 'info' },
  ASSIGNED: { label: 'Mentor Assigned', variant: 'warning' },
  IN_PROGRESS: { label: 'In Progress', variant: 'warning' },
  RESOLVED: { label: 'Resolved', variant: 'success' },
};

const CATEGORIES = Object.keys(SUPPORT_CATEGORY_LABEL) as SupportCategory[];

function modeIcon(mode?: string) {
  if (!mode) return <MessageSquareText size={13} />;
  const lower = mode.toLowerCase();
  if (lower.includes('video')) return <Video size={13} />;
  if (lower.includes('call')) return <Phone size={13} />;
  return <MessageSquareText size={13} />;
}

/**
 * Admin Mentor Requests Queue (`/admin/mentor-requests`).
 * Uses the existing `/api/learning/admin/support` endpoints so admins can review
 * every candidate request, match based on expertise/availability/language/mode,
 * assign a mentor, update status, and send a reply visible on the candidate page.
 */
export function MentorRequestsPage() {
  const { showToast } = useToast();
  const [requests, setRequests] = useState<CareerSupportRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<SupportStatus | 'ALL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<SupportCategory | 'ALL'>('ALL');
  const [search, setSearch] = useState('');

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await learningService.admin.getSupportRequests();
      setRequests(data);
    } catch (err) {
      setError(
        err instanceof LearningServiceError ? err.message : 'Could not load mentor requests. Please try again.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const counts = useMemo(() => {
    const open = requests.filter((r) => r.status === 'OPEN').length;
    const active = requests.filter((r) => r.status === 'ASSIGNED' || r.status === 'IN_PROGRESS').length;
    const resolved = requests.filter((r) => r.status === 'RESOLVED').length;
    return { total: requests.length, open, active, resolved };
  }, [requests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (!q) return true;
      const haystack = [
        String(r.id),
        r.candidateEmail,
        SUPPORT_CATEGORY_LABEL[r.category] ?? r.category,
        r.assignedTo ?? '',
        r.message,
        r.followUp ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [requests, statusFilter, categoryFilter, search]);

  const handleUpdated = (updated: CareerSupportRequest) => {
    setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    showToast(
      updated.assignedTo
        ? `Request #${updated.id} updated — assigned to ${updated.assignedTo}.`
        : `Request #${updated.id} updated.`,
      'success',
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">Mentor Requests</h1>
          <p className="mt-1 text-sm text-[var(--textSecondary)]">
            Review candidate mentor bookings and assign a suitable mentor based on expertise, availability, language, and preferred mode.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          isLoading={refreshing}
          leftIcon={<RefreshCw size={14} />}
          onClick={() => void load(true)}
        >
          Refresh
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Total Requests" value={counts.total} icon={<Users size={16} />} />
        <StatCard label="Pending Review" value={counts.open} icon={<Clock size={16} />} tone="info" />
        <StatCard label="Assigned / Active" value={counts.active} icon={<UserCheck size={16} />} tone="warning" />
        <StatCard label="Resolved" value={counts.resolved} icon={<CheckCircle2 size={16} />} tone="success" />
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', ...STATUS_OPTIONS] as const).map((st) => {
              const active = statusFilter === st;
              const label = st === 'ALL' ? `All (${counts.total})` : STATUS_META[st].label;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-[var(--primary)] text-white shadow-sm'
                      : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select
              aria-label="Filter by purpose"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as SupportCategory | 'ALL')}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
            >
              <option value="ALL">All purposes</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {SUPPORT_CATEGORY_LABEL[cat]}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--textTertiary)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search email, language, mentor..."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 pl-8 pr-3 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none sm:w-60"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 p-4 text-sm text-[var(--error)]"
        >
          <span>{error}</span>
          <Button size="sm" variant="outline" onClick={() => void load(false)}>
            Retry
          </Button>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading mentor requests">
          <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 p-12 text-center">
            <Users className="h-9 w-9 text-[var(--textTertiary)]" />
            <p className="text-sm font-semibold text-[var(--text)]">No mentor requests match these filters</p>
            <p className="text-xs text-[var(--textSecondary)]">
              {requests.length === 0
                ? 'When candidates submit requests from Career → Connect With Mentor, they will appear here.'
                : 'Try clearing the search or switching status filters.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filtered.map((req) => (
            <MentorRequestCard key={req.id} request={req} onUpdated={handleUpdated} />
          ))}
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  tone?: 'info' | 'warning' | 'success';
}) {
  const valueColor =
    tone === 'success'
      ? 'text-[var(--success)]'
      : tone === 'warning'
        ? 'text-[var(--warning)]'
        : tone === 'info'
          ? 'text-[var(--primary)]'
          : 'text-[var(--text)]';

  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center justify-between text-xs font-medium text-[var(--textSecondary)]">
          <span>{label}</span>
          <span className="text-[var(--textTertiary)]">{icon}</span>
        </div>
        <p className={`mt-1.5 text-2xl font-bold ${valueColor}`}>{value}</p>
      </CardContent>
    </Card>
  );
}

function MentorRequestCard({
  request,
  onUpdated,
}: {
  request: CareerSupportRequest;
  onUpdated: (updated: CareerSupportRequest) => void;
}) {
  const { showToast } = useToast();
  const parsed = useMemo(() => parseMentorRequestMessage(request.message), [request.message]);

  const [status, setStatus] = useState<SupportStatus>(request.status);
  const [assignedTo, setAssignedTo] = useState(request.assignedTo ?? '');
  const [followUp, setFollowUp] = useState(request.followUp ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStatus(request.status);
    setAssignedTo(request.assignedTo ?? '');
    setFollowUp(request.followUp ?? '');
  }, [request]);

  const hasChanges =
    status !== request.status ||
    assignedTo.trim() !== (request.assignedTo ?? '') ||
    followUp.trim() !== (request.followUp ?? '');

  const statusInfo = STATUS_META[request.status] ?? { label: request.status, variant: 'info' as const };
  const mode = parsed.metaMap['Connection mode'];
  const language = parsed.metaMap['Preferred language'];
  const timeSlot = parsed.metaMap['Preferred time'];
  const contact = parsed.metaMap['Contact'];
  const targetRole = parsed.metaMap['Target role'] ?? request.jobPrefix ?? undefined;

  const save = async () => {
    setSaving(true);
    try {
      const updated = await learningService.admin.updateSupportRequest(request.id, {
        status,
        assignedTo: assignedTo.trim(),
        followUp: followUp.trim(),
      });
      onUpdated(updated);
    } catch (err) {
      showToast(
        err instanceof LearningServiceError ? err.message : 'Could not update this mentor request.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardContent className="p-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Request Details */}
          <div className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-[var(--surfaceHover)] px-2 py-0.5 text-xs font-bold text-[var(--text)]">
                  #{request.id}
                </span>
                <span className="text-sm font-semibold text-[var(--text)]">
                  {SUPPORT_CATEGORY_LABEL[request.category] ?? request.category}
                </span>
                <Badge variant={statusInfo.variant} size="sm">
                  {statusInfo.label}
                </Badge>
              </div>
              <span className="text-xs text-[var(--textTertiary)]">
                {new Date(request.createdAt).toLocaleString()}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--textSecondary)]">
              <span className="inline-flex items-center gap-1 font-medium text-[var(--text)]">
                <Mail size={13} className="text-[var(--primary)]" />
                {request.candidateEmail}
              </span>
              {contact && (
                <span className="inline-flex items-center gap-1">
                  <Phone size={13} className="text-[var(--primary)]" />
                  {contact}
                </span>
              )}
              {targetRole && (
                <span className="rounded-md border border-[var(--border)] px-2 py-0.5">
                  Role: <strong className="text-[var(--text)]">{targetRole}</strong>
                </span>
              )}
            </div>

            {(mode || language || timeSlot) && (
              <div className="flex flex-wrap gap-2">
                {mode && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--primary)]/10 px-2.5 py-1 text-xs font-medium text-[var(--primary)]">
                    {modeIcon(mode)}
                    {mode}
                  </span>
                )}
                {language && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surfaceHover)] px-2.5 py-1 text-xs font-medium text-[var(--text)]">
                    <Globe size={13} className="text-[var(--textSecondary)]" />
                    {language}
                  </span>
                )}
                {timeSlot && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surfaceHover)] px-2.5 py-1 text-xs font-medium text-[var(--text)]">
                    <Clock size={13} className="text-[var(--textSecondary)]" />
                    {timeSlot}
                  </span>
                )}
              </div>
            )}

            <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--textTertiary)]">
                Candidate&apos;s Reason &amp; Details
              </p>
              <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text)]">{parsed.details}</p>
            </div>
          </div>

          {/* Right: Assign Mentor & Reply */}
          <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surfaceHover)]/40 p-4 lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
              Assign Mentor &amp; Update
            </p>

            <div className="space-y-1">
              <label htmlFor={`mentor-assign-${request.id}`} className="block text-xs font-medium text-[var(--text)]">
                Assigned Mentor (name / email / expertise)
              </label>
              <input
                id={`mentor-assign-${request.id}`}
                type="text"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                placeholder="e.g. Rahul Sharma (React / Career) · rahul@..."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`mentor-status-${request.id}`} className="block text-xs font-medium text-[var(--text)]">
                Status
              </label>
              <select
                id={`mentor-status-${request.id}`}
                value={status}
                onChange={(e) => setStatus(e.target.value as SupportStatus)}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
              >
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor={`mentor-reply-${request.id}`} className="block text-xs font-medium text-[var(--text)]">
                Message / Schedule note to candidate
              </label>
              <textarea
                id={`mentor-reply-${request.id}`}
                rows={3}
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                placeholder="Share mentor introduction, call/meeting details, or next steps..."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-[var(--textTertiary)]">
                {request.assignedTo ? `Current: ${request.assignedTo}` : 'Not assigned yet'}
              </span>
              <Button
                size="sm"
                isLoading={saving}
                disabled={!hasChanges}
                leftIcon={<Save size={14} />}
                onClick={() => void save()}
              >
                Save Update
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
