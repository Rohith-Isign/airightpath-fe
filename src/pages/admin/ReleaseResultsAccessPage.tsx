import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { useToast } from '@/components/ui/Toast';
import { jobService } from '@/services/job.service';
import { jobApplicationService } from '@/services/job-application.service';
import { LearningServiceError, learningService } from '@/services/learning.service';
import { getAppEmail } from '@/utils/application.utils';
import type { JobApplicationDTO, JobPostDTO } from '@/types/job.types';
import type { BulkAccessRequest, CandidateJobAccessRow } from '@/types/learning.types';

type TriState = 'KEEP' | 'ON' | 'OFF';
type CandidateFilter = 'ALL' | 'HIDDEN' | 'RELEASED' | 'PLANS_ON';
type LevelField = 'showL1' | 'showL2' | 'showL3' | 'showL4';
type PlanField = 'learnEnabled' | 'growEnabled' | 'careerEnabled';

interface CandidateItem {
  email: string;
  name: string;
  access: CandidateJobAccessRow | null;
}

const toBool = (v: TriState): boolean | null => (v === 'KEEP' ? null : v === 'ON');

const LEVEL_META: { key: 'l1' | 'l2' | 'l3' | 'l4'; field: LevelField; short: string; label: string }[] = [
  { key: 'l1', field: 'showL1', short: 'L1', label: 'Assessments' },
  { key: 'l2', field: 'showL2', short: 'L2', label: 'Technical' },
  { key: 'l3', field: 'showL3', short: 'L3', label: 'Advanced' },
  { key: 'l4', field: 'showL4', short: 'L4', label: 'Managerial' },
];

const PLAN_META: { key: 'learn' | 'grow' | 'career'; field: PlanField; label: string }[] = [
  { key: 'learn', field: 'learnEnabled', label: 'Learn' },
  { key: 'grow', field: 'growEnabled', label: 'Grow' },
  { key: 'career', field: 'careerEnabled', label: 'Career' },
];

function extractCandidateName(app: JobApplicationDTO, fallbackEmail: string): string {
  const full = [app.firstName, app.lastName].filter(Boolean).join(' ').trim();
  if (full) return full;
  const userFull = [app.user?.firstName, app.user?.lastName].filter(Boolean).join(' ').trim();
  if (userFull) return userFull;
  return fallbackEmail.split('@')[0] ?? fallbackEmail;
}

function hasAnyResultReleased(row: CandidateJobAccessRow | null): boolean {
  return Boolean(row && (row.showL1 || row.showL2 || row.showL3 || row.showL4));
}

function hasAnyPlanEnabled(row: CandidateJobAccessRow | null): boolean {
  return Boolean(row && (row.learnEnabled || row.growEnabled || row.careerEnabled));
}

/**
 * Clean, self-explanatory Admin screen (`/admin/release-access`):
 * 1. Pick a Job ID from the top bar (inline stats update immediately).
 * 2. See every applicant right away — click any L1–L4 or Learn/Grow/Career chip to toggle directly,
 *    OR select multiple rows with checkboxes to apply bulk changes in one click.
 */
export function ReleaseResultsAccessPage() {
  const { showToast } = useToast();

  const [jobs, setJobs] = useState<JobPostDTO[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [selectedJobPrefix, setSelectedJobPrefix] = useState('');

  const [candidates, setCandidates] = useState<CandidateItem[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [busyChipKey, setBusyChipKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CandidateFilter>('ALL');
  const [selectedEmails, setSelectedEmails] = useState<Set<string>>(new Set());

  // Bulk action controls (shown when candidates are selected)
  const [levels, setLevels] = useState<Record<'l1' | 'l2' | 'l3' | 'l4', TriState>>({
    l1: 'KEEP',
    l2: 'KEEP',
    l3: 'KEEP',
    l4: 'KEEP',
  });
  const [plans, setPlans] = useState<Record<'learn' | 'grow' | 'career', TriState>>({
    learn: 'KEEP',
    grow: 'KEEP',
    career: 'KEEP',
  });
  const [saving, setSaving] = useState(false);

  const selectedCandidates = useMemo(
    () => candidates.filter((c) => selectedEmails.has(c.email)),
    [candidates, selectedEmails],
  );

  // Current active counts across the selected candidates so admins can immediately
  // distinguish what is already active vs. what is off / ready to enable.
  const currentActiveCounts = useMemo(() => {
    const countField = (field: LevelField | PlanField) =>
      selectedCandidates.filter((c) => Boolean(c.access?.[field])).length;
    return {
      total: selectedCandidates.length,
      showL1: countField('showL1'),
      showL2: countField('showL2'),
      showL3: countField('showL3'),
      showL4: countField('showL4'),
      learnEnabled: countField('learnEnabled'),
      growEnabled: countField('growEnabled'),
      careerEnabled: countField('careerEnabled'),
    };
  }, [selectedCandidates]);

  useEffect(() => {
    setLoadingJobs(true);
    jobService
      .getAllJobs()
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        setJobs(list);
        if (list.length > 0 && !selectedJobPrefix) {
          setSelectedJobPrefix(list[0].jobPrefix);
        }
      })
      .catch(() => setError('Could not load jobs list.'))
      .finally(() => setLoadingJobs(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadCandidatesForJob = useCallback(async (jobPrefix: string) => {
    if (!jobPrefix) {
      setCandidates([]);
      return;
    }
    setLoadingCandidates(true);
    setError(null);
    setSelectedEmails(new Set());
    try {
      const appRes = await jobApplicationService.getByPrefix(jobPrefix);
      const rawApps = Array.isArray(appRes.data) ? appRes.data : [];

      const byEmail = new Map<string, CandidateItem>();
      for (const app of rawApps) {
        const rawEmail = getAppEmail(app);
        if (!rawEmail) continue;
        const email = rawEmail.trim().toLowerCase();
        if (byEmail.has(email)) continue;
        byEmail.set(email, {
          email,
          name: extractCandidateName(app, email),
          access: null,
        });
      }

      const emails = Array.from(byEmail.keys());
      if (emails.length > 0) {
        const rows = await learningService.admin.getAccessByJob(jobPrefix, emails);
        for (const r of rows) {
          const item = byEmail.get(r.candidateEmail.toLowerCase());
          if (item) item.access = r;
        }
      }

      setCandidates(
        Array.from(byEmail.values()).sort((a, b) => a.name.localeCompare(b.name)),
      );
    } catch (err) {
      setError(
        err instanceof LearningServiceError
          ? err.message
          : 'Could not load candidates or access settings for this job.',
      );
      setCandidates([]);
    } finally {
      setLoadingCandidates(false);
    }
  }, []);

  useEffect(() => {
    if (selectedJobPrefix) {
      void loadCandidatesForJob(selectedJobPrefix);
    }
  }, [selectedJobPrefix, loadCandidatesForJob]);

  const counts = useMemo(() => {
    const released = candidates.filter((c) => hasAnyResultReleased(c.access)).length;
    const hidden = candidates.length - released;
    const plansOn = candidates.filter((c) => hasAnyPlanEnabled(c.access)).length;
    return { total: candidates.length, released, hidden, plansOn };
  }, [candidates]);

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return candidates.filter((c) => {
      if (filter === 'RELEASED' && !hasAnyResultReleased(c.access)) return false;
      if (filter === 'HIDDEN' && hasAnyResultReleased(c.access)) return false;
      if (filter === 'PLANS_ON' && !hasAnyPlanEnabled(c.access)) return false;
      if (!q) return true;
      return c.email.includes(q) || c.name.toLowerCase().includes(q);
    });
  }, [candidates, search, filter]);

  const allFilteredSelected =
    filteredCandidates.length > 0 &&
    filteredCandidates.every((c) => selectedEmails.has(c.email));

  const toggleSelectAllFiltered = () => {
    setSelectedEmails((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredCandidates.forEach((c) => next.delete(c.email));
      } else {
        filteredCandidates.forEach((c) => next.add(c.email));
      }
      return next;
    });
  };

  const toggleEmail = (email: string) => {
    setSelectedEmails((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  };

  // One-click single-candidate toggle directly from a table chip
  const handleQuickToggle = async (
    candidate: CandidateItem,
    field: LevelField | PlanField,
    label: string,
    nextValue: boolean,
  ) => {
    if (!selectedJobPrefix) return;
    const chipKey = `${candidate.email}:${field}`;
    setBusyChipKey(chipKey);
    try {
      const payload: BulkAccessRequest = {
        jobPrefix: selectedJobPrefix,
        candidateEmails: [candidate.email],
        [field]: nextValue,
      };
      const res = await learningService.admin.bulkUpdateAccess(payload);
      const updated = res.rows[0];
      if (updated) {
        setCandidates((prev) =>
          prev.map((c) => (c.email === candidate.email ? { ...c, access: updated } : c)),
        );
      }
      const isLevel = field.startsWith('show');
      showToast(
        isLevel
          ? `${label} ${nextValue ? 'released' : 'hidden'} for ${candidate.name} (${selectedJobPrefix}).`
          : `${label} plan ${nextValue ? 'enabled' : 'disabled'} for ${candidate.name}.`,
        'success',
      );
    } catch (err) {
      showToast(
        err instanceof LearningServiceError ? err.message : `Could not update ${label}.`,
        'error',
      );
    } finally {
      setBusyChipKey(null);
    }
  };

  const hasAnyPendingChange =
    Object.values(levels).some((v) => v !== 'KEEP') ||
    Object.values(plans).some((v) => v !== 'KEEP');

  const resetActions = () => {
    setLevels({ l1: 'KEEP', l2: 'KEEP', l3: 'KEEP', l4: 'KEEP' });
    setPlans({ learn: 'KEEP', grow: 'KEEP', career: 'KEEP' });
  };

  // Plain-English summary of pending bulk edits
  const changeSummary = useMemo(() => {
    const parts: string[] = [];
    const rel = LEVEL_META.filter((l) => levels[l.key] === 'ON').map((l) => l.short);
    const hide = LEVEL_META.filter((l) => levels[l.key] === 'OFF').map((l) => l.short);
    const en = PLAN_META.filter((p) => plans[p.key] === 'ON').map((p) => p.label);
    const dis = PLAN_META.filter((p) => plans[p.key] === 'OFF').map((p) => p.label);

    if (rel.length) parts.push(`Release ${rel.join(', ')}`);
    if (hide.length) parts.push(`Hide ${hide.join(', ')}`);
    if (en.length) parts.push(`Enable ${en.join(', ')}`);
    if (dis.length) parts.push(`Disable ${dis.join(', ')}`);
    return parts.join(' · ');
  }, [levels, plans]);

  const handleBulkApply = async () => {
    if (!selectedJobPrefix || selectedEmails.size === 0 || !hasAnyPendingChange) return;
    setSaving(true);
    setError(null);
    try {
      const res = await learningService.admin.bulkUpdateAccess({
        jobPrefix: selectedJobPrefix,
        candidateEmails: Array.from(selectedEmails),
        showL1: toBool(levels.l1),
        showL2: toBool(levels.l2),
        showL3: toBool(levels.l3),
        showL4: toBool(levels.l4),
        learnEnabled: toBool(plans.learn),
        growEnabled: toBool(plans.grow),
        careerEnabled: toBool(plans.career),
      });

      const updatedMap = new Map(res.rows.map((r) => [r.candidateEmail.toLowerCase(), r]));
      setCandidates((prev) =>
        prev.map((c) => (updatedMap.has(c.email) ? { ...c, access: updatedMap.get(c.email)! } : c)),
      );
      resetActions();
      setSelectedEmails(new Set());
      showToast(
        `Updated ${res.updatedCount} candidate${res.updatedCount === 1 ? '' : 's'} for ${res.jobPrefix}.`,
        'success',
      );
    } catch (err) {
      const msg = err instanceof LearningServiceError ? err.message : 'Failed to apply updates.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">Release Results &amp; Plans</h1>
          <p className="mt-0.5 text-sm text-[var(--textSecondary)]">
            Hidden by default. Click any badge below to toggle immediately, or select candidates for bulk updates.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          isLoading={loadingCandidates}
          leftIcon={<RefreshCw size={14} />}
          onClick={() => void loadCandidatesForJob(selectedJobPrefix)}
          disabled={!selectedJobPrefix}
        >
          Refresh
        </Button>
      </div>

      {/* Unified Job Picker + Slim Live Stats Strip */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]">
              <Briefcase size={17} />
            </span>
            <div className="min-w-0 flex-1">
              {loadingJobs ? (
                <div className="flex items-center gap-2 text-xs text-[var(--textSecondary)]">
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--primary)]" /> Loading jobs...
                </div>
              ) : (
                <select
                  aria-label="Select Job ID"
                  value={selectedJobPrefix}
                  onChange={(e) => setSelectedJobPrefix(e.target.value)}
                  className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-sm font-semibold text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                >
                  {jobs.length === 0 && <option value="">No jobs found</option>}
                  {jobs.map((j) => (
                    <option key={j.jobPrefix} value={j.jobPrefix}>
                      {j.jobPrefix} — {j.jobTitle}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <StatChip icon={<Users size={13} />} label="Applicants" value={counts.total} />
            <StatChip icon={<EyeOff size={13} />} label="Hidden" value={counts.hidden} tone="warning" />
            <StatChip icon={<Eye size={13} />} label="Released" value={counts.released} tone="success" />
            <StatChip icon={<Sparkles size={13} />} label="Plans On" value={counts.plansOn} tone="primary" />
          </div>
        </CardContent>
      </Card>

      {error && (
        <div role="alert" className="rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 p-3 text-sm text-[var(--error)]">
          {error}
        </div>
      )}

      {/* Main Candidates Table — Visible Immediately Above the Fold */}
      <Card className="overflow-hidden">
        {/* Table Toolbar: Filter Pills + Search */}
        <div className="flex flex-col gap-3 border-b border-[var(--border)] bg-[var(--background)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { key: 'ALL', label: `All (${counts.total})` },
              { key: 'HIDDEN', label: `Hidden (${counts.hidden})` },
              { key: 'RELEASED', label: `Released (${counts.released})` },
              { key: 'PLANS_ON', label: `Plans On (${counts.plansOn})` },
            ] as const).map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  filter === f.key
                    ? 'bg-[var(--primary)] text-white shadow-sm'
                    : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--textTertiary)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search candidate..."
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none sm:w-56"
            />
          </div>
        </div>

        {/* Table Body */}
        {loadingCandidates ? (
          <div className="flex justify-center py-14" role="status" aria-label="Loading candidates">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
          </div>
        ) : filteredCandidates.length === 0 ? (
          <div className="py-14 text-center">
            <Users className="mx-auto h-8 w-8 text-[var(--textTertiary)]" />
            <p className="mt-2 text-sm font-semibold text-[var(--text)]">No candidates found</p>
            <p className="mt-0.5 text-xs text-[var(--textSecondary)]">
              Try picking another job or clearing the search filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-[11px] font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                  <th className="w-10 px-4 py-2.5">
                    <input
                      type="checkbox"
                      aria-label="Select all visible candidates"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAllFiltered}
                      className="h-4 w-4 rounded border-[var(--border)] accent-[var(--primary)]"
                    />
                  </th>
                  <th className="px-4 py-2.5">Candidate</th>
                  <th className="px-4 py-2.5">
                    Results <span className="font-normal normal-case text-[var(--textTertiary)]">· click to release/hide</span>
                  </th>
                  <th className="px-4 py-2.5">
                    Plans <span className="font-normal normal-case text-[var(--textTertiary)]">· click to turn on/off</span>
                  </th>
                  <th className="px-4 py-2.5 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filteredCandidates.map((c) => {
                  const checked = selectedEmails.has(c.email);
                  const acc = c.access;
                  return (
                    <tr
                      key={c.email}
                      className={`transition ${checked ? 'bg-[var(--primary)]/5' : 'hover:bg-[var(--surfaceHover)]/50'}`}
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${c.email}`}
                          checked={checked}
                          onChange={() => toggleEmail(c.email)}
                          className="h-4 w-4 rounded border-[var(--border)] accent-[var(--primary)]"
                        />
                      </td>
                      <td
                        className="cursor-pointer px-4 py-3"
                        onClick={() => toggleEmail(c.email)}
                      >
                        <div className="font-semibold text-[var(--text)]">{c.name}</div>
                        <div className="text-xs text-[var(--textSecondary)]">{c.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {LEVEL_META.map((lv) => {
                            const active = Boolean(acc?.[lv.field]);
                            const busy = busyChipKey === `${c.email}:${lv.field}`;
                            return (
                              <ToggleChip
                                key={lv.key}
                                label={lv.short}
                                title={`${active ? 'Hide' : 'Release'} ${lv.short} (${lv.label}) for ${selectedJobPrefix}`}
                                active={active}
                                busy={busy}
                                onClick={() => void handleQuickToggle(c, lv.field, lv.short, !active)}
                              />
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {PLAN_META.map((pl) => {
                            const active = Boolean(acc?.[pl.field]);
                            const busy = busyChipKey === `${c.email}:${pl.field}`;
                            return (
                              <ToggleChip
                                key={pl.key}
                                label={pl.label}
                                title={`${active ? 'Disable' : 'Enable'} ${pl.label} plan`}
                                active={active}
                                busy={busy}
                                onClick={() => void handleQuickToggle(c, pl.field, pl.label, !active)}
                              />
                            );
                          })}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-xs text-[var(--textTertiary)]">
                        {acc?.updatedAt ? new Date(acc.updatedAt).toLocaleDateString() : 'Default'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Legend Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-[11px] text-[var(--textSecondary)]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text)]">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white">
                <Check size={10} strokeWidth={3} />
              </span>
              Currently Active (Visible / Enabled)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-4 w-4 rounded-full border border-dashed border-[var(--border)] bg-[var(--surface)]" />
              Hidden / Not Enabled (Click to turn on)
            </span>
          </div>
          <span>
            Changes to L1–L4 apply <strong>only</strong> to <strong>{selectedJobPrefix || 'this job'}</strong>.
          </span>
        </div>
      </Card>

      {/* Bulk Action Panel — Appears Cleanly When Candidates Are Checked */}
      {selectedEmails.size > 0 && (
        <Card className="border-[var(--primary)]/40 bg-[var(--surface)] shadow-md">
          <CardContent className="space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--primary)] px-2.5 py-0.5 text-xs font-bold text-white">
                  {selectedEmails.size} selected
                </span>
                <span className="text-sm font-semibold text-[var(--text)]">
                  Manage Active &amp; Upcoming Access — {selectedJobPrefix}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedEmails(new Set());
                  resetActions();
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--textSecondary)] hover:text-[var(--text)]"
              >
                <X size={13} /> Clear selection
              </button>
            </div>

            {/* Live At-a-Glance Summary of Currently Active vs Not Yet Enabled */}
            <div className="flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[var(--textSecondary)]">Active now:</span>
                {[
                  ...LEVEL_META.filter((lv) => currentActiveCounts[lv.field] > 0).map((lv) => ({
                    id: lv.key,
                    text:
                      currentActiveCounts.total > 1
                        ? `${lv.short} (${currentActiveCounts[lv.field]}/${currentActiveCounts.total})`
                        : `${lv.short} · ${lv.label}`,
                  })),
                  ...PLAN_META.filter((pl) => currentActiveCounts[pl.field] > 0).map((pl) => ({
                    id: pl.key,
                    text:
                      currentActiveCounts.total > 1
                        ? `${pl.label} (${currentActiveCounts[pl.field]}/${currentActiveCounts.total})`
                        : `${pl.label} Plan`,
                  })),
                ].map((item) => (
                  <span
                    key={item.id}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white"
                  >
                    <Check size={10} strokeWidth={3} />
                    {item.text}
                  </span>
                ))}
                {LEVEL_META.every((lv) => currentActiveCounts[lv.field] === 0) &&
                  PLAN_META.every((pl) => currentActiveCounts[pl.field] === 0) && (
                    <span className="text-[var(--textTertiary)]">None active yet</span>
                  )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[var(--textSecondary)]">Not enabled:</span>
                {[
                  ...LEVEL_META.filter((lv) => currentActiveCounts[lv.field] < currentActiveCounts.total).map(
                    (lv) => ({ id: lv.key, text: lv.short }),
                  ),
                  ...PLAN_META.filter((pl) => currentActiveCounts[pl.field] < currentActiveCounts.total).map(
                    (pl) => ({ id: pl.key, text: pl.label }),
                  ),
                ].map((item) => (
                  <span
                    key={item.id}
                    className="inline-flex items-center rounded-full border border-dashed border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--textSecondary)]"
                  >
                    {item.text}
                  </span>
                ))}
                {LEVEL_META.every((lv) => currentActiveCounts[lv.field] === currentActiveCounts.total) &&
                  PLAN_META.every((pl) => currentActiveCounts[pl.field] === currentActiveCounts.total) && (
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">All active</span>
                  )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Bulk Result Levels */}
              <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--text)]">Results ({selectedJobPrefix})</span>
                  <div className="flex gap-2.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setLevels({ l1: 'ON', l2: 'ON', l3: 'ON', l4: 'ON' })}
                      className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      Release all
                    </button>
                    <button
                      type="button"
                      onClick={() => setLevels({ l1: 'OFF', l2: 'OFF', l3: 'OFF', l4: 'OFF' })}
                      className="font-semibold text-[var(--error)] hover:underline"
                    >
                      Hide all
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {LEVEL_META.map((lv) => (
                    <BulkPillControl
                      key={lv.key}
                      label={`${lv.short} · ${lv.label}`}
                      activeCount={currentActiveCounts[lv.field]}
                      totalCount={currentActiveCounts.total}
                      value={levels[lv.key]}
                      activeWord="Active"
                      offWord="Hidden"
                      onLabel="Release"
                      offLabel="Hide"
                      onChange={(next) => setLevels((prev) => ({ ...prev, [lv.key]: next }))}
                    />
                  ))}
                </div>
              </div>

              {/* Bulk Plans */}
              <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--text)]">Learning Plans</span>
                  <div className="flex gap-2.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPlans({ learn: 'ON', grow: 'ON', career: 'ON' })}
                      className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      Enable all
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlans({ learn: 'OFF', grow: 'OFF', career: 'OFF' })}
                      className="font-semibold text-[var(--error)] hover:underline"
                    >
                      Disable all
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {PLAN_META.map((pl) => (
                    <BulkPillControl
                      key={pl.key}
                      label={pl.label}
                      activeCount={currentActiveCounts[pl.field]}
                      totalCount={currentActiveCounts.total}
                      value={plans[pl.key]}
                      activeWord="Enabled"
                      offWord="Off"
                      onLabel="Enable"
                      offLabel="Disable"
                      onChange={(next) => setPlans((prev) => ({ ...prev, [pl.key]: next }))}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
              <p className="text-xs text-[var(--textSecondary)]">
                {changeSummary ? (
                  <>
                    Will apply: <strong className="text-[var(--text)]">{changeSummary}</strong>
                  </>
                ) : (
                  'Click any card above to toggle between enabling upcoming items and hiding active ones.'
                )}
              </p>
              <Button
                size="sm"
                isLoading={saving}
                disabled={!hasAnyPendingChange}
                leftIcon={<Send size={14} />}
                onClick={() => void handleBulkApply()}
              >
                Save &amp; Apply ({selectedEmails.size})
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ToggleChip({
  label,
  title,
  active,
  busy,
  onClick,
}: {
  label: string;
  title: string;
  active: boolean;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={busy}
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-60 ${
        active
          ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm hover:bg-emerald-700'
          : 'border-dashed border-[var(--border)] bg-[var(--background)] text-[var(--textSecondary)] hover:border-[var(--primary)] hover:bg-[var(--primary)]/5 hover:text-[var(--primary)]'
      }`}
    >
      {busy ? (
        <Loader2 size={11} className="animate-spin" />
      ) : active ? (
        <Check size={11} strokeWidth={3} />
      ) : null}
      {label}
    </button>
  );
}

function BulkPillControl({
  label,
  activeCount,
  totalCount,
  value,
  activeWord,
  offWord,
  onLabel,
  offLabel,
  onChange,
}: {
  label: string;
  activeCount: number;
  totalCount: number;
  value: TriState;
  activeWord: string;
  offWord: string;
  onLabel: string;
  offLabel: string;
  onChange: (next: TriState) => void;
}) {
  const allOn = totalCount > 0 && activeCount === totalCount;
  const allOff = activeCount === 0;

  // Smart first click: Off -> Enable/Release, Active -> Hide/Disable, then cycle back to Keep
  const cycle = () => {
    if (allOn) {
      onChange(value === 'KEEP' ? 'OFF' : value === 'OFF' ? 'ON' : 'KEEP');
    } else {
      onChange(value === 'KEEP' ? 'ON' : value === 'ON' ? 'OFF' : 'KEEP');
    }
  };

  const stateBadge = allOn ? (
    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
      <Check size={9} strokeWidth={3} />
      {totalCount > 1 ? `${activeCount}/${totalCount}` : activeWord}
    </span>
  ) : allOff ? (
    <span className="shrink-0 rounded-full border border-dashed border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--textTertiary)]">
      {offWord}
    </span>
  ) : (
    <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
      {activeCount}/{totalCount} active
    </span>
  );

  const subText =
    value === 'ON'
      ? `→ Will ${onLabel}`
      : value === 'OFF'
        ? `→ Will ${offLabel}`
        : allOn
          ? `Currently ${activeWord.toLowerCase()} · click to ${offLabel.toLowerCase()}`
          : allOff
            ? `Not enabled · click to ${onLabel.toLowerCase()}`
            : 'Mixed · keep each as is';

  const cardStyle =
    value === 'ON'
      ? 'border-emerald-600 bg-emerald-50 text-emerald-900 shadow-sm dark:bg-emerald-950/40 dark:text-emerald-200'
      : value === 'OFF'
        ? 'border-[var(--error)] bg-[var(--error)]/10 text-[var(--error)] shadow-sm'
        : allOn
          ? 'border-emerald-500/50 bg-emerald-500/5 text-[var(--text)] hover:border-emerald-600'
          : 'border-dashed border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--primary)]/60 hover:bg-[var(--surfaceHover)]';

  return (
    <button
      type="button"
      onClick={cycle}
      className={`flex flex-col gap-1.5 rounded-xl border px-3 py-2.5 text-left transition ${cardStyle}`}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span className="truncate text-xs font-semibold">{label}</span>
        {stateBadge}
      </div>
      <span
        className={`text-[11px] font-medium ${
          value === 'ON'
            ? 'text-emerald-700 dark:text-emerald-300'
            : value === 'OFF'
              ? 'text-[var(--error)]'
              : 'text-[var(--textSecondary)]'
        }`}
      >
        {subText}
      </span>
    </button>
  );
}

function StatChip({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone?: 'warning' | 'success' | 'primary';
}) {
  const color =
    tone === 'success'
      ? 'text-[var(--success)]'
      : tone === 'warning'
        ? 'text-[var(--warning)]'
        : tone === 'primary'
          ? 'text-[var(--primary)]'
          : 'text-[var(--text)]';
  return (
    <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5">
      <span className="text-[var(--textTertiary)]">{icon}</span>
      <span className="text-[var(--textSecondary)]">{label}</span>
      <strong className={`text-xs ${color}`}>{value}</strong>
    </div>
  );
}
