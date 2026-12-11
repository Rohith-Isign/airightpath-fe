import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, LifeBuoy, Loader2, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { LearningServiceError, learningService } from '@/services/learning.service';
import {
  STAGE_LEVELS,
  SUPPORT_CATEGORY_LABEL,
  type AccessPreview,
  type CareerSupportRequest,
  type JobOption,
  type JobResultVisibility,
  type ModuleEntitlement,
  type ResultVisibility,
  type SupportStatus,
} from '@/types/learning.types';

const STATUSES: SupportStatus[] = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED'];

type LevelKey = keyof ResultVisibility;
const LEVEL_KEYS: LevelKey[] = ['l1', 'l2', 'l3', 'l4'];
const LEVEL_TITLE: Record<LevelKey, string> = {
  l1: `L1 – ${STAGE_LEVELS[0].title}`,
  l2: `L2 – ${STAGE_LEVELS[1].title}`,
  l3: `L3 – ${STAGE_LEVELS[2].title}`,
  l4: `L4 – ${STAGE_LEVELS[3].title}`,
};

type PlanKey = 'learnEnabled' | 'growEnabled' | 'careerEnabled';
const PLANS: { key: PlanKey; label: string; hint: string }[] = [
  { key: 'learnEnabled', label: 'Learn', hint: 'Lessons, AI tutor, practice and topic tests for weak skills.' },
  { key: 'growEnabled', label: 'Grow', hint: 'Structured improvement roadmap with reassessment.' },
  { key: 'careerEnabled', label: 'Career', hint: 'Career guidance, resume help and support requests.' },
];

const NONE: ResultVisibility = { l1: false, l2: false, l3: false, l4: false };
const ALL: ResultVisibility = { l1: true, l2: true, l3: true, l4: true };

interface Draft {
  learnEnabled: boolean;
  growEnabled: boolean;
  careerEnabled: boolean;
  results: ResultVisibility;
  expiresOn: string;
  note: string;
}

function draftFrom(access: ModuleEntitlement): Draft {
  return {
    learnEnabled: access.learnEnabled,
    growEnabled: access.growEnabled,
    careerEnabled: access.careerEnabled,
    results: { ...NONE, ...access.results },
    expiresOn: access.expiresAt ? access.expiresAt.slice(0, 10) : '',
    note: access.adminNote ?? '',
  };
}

interface LearningAccessButtonProps {
  candidateEmail: string;
  candidateName: string;
  className?: string;
}

/**
 * Admin Panel → User Management → Manage Access.
 *
 * Business rules:
 * - Result visibility: each level (L1–L4) is released to the candidate separately.
 *   A job override can show or hide a level for that one job; a level left on
 *   "inherit" follows the candidate setting.
 * - Plans (Learn, Grow, Career) are independent switches; an optional end date
 *   switches every plan off after that day. Result visibility never expires.
 * - The server enforces all of this (a hidden result's score, report and feedback
 *   are never returned to the candidate); this dialog only sets it.
 * - "Preview as candidate" runs the unsaved draft through the same server rules,
 *   so the admin sees exactly what the candidate would see before saving.
 * - The candidate's career support requests are worked from the same dialog.
 */
export function LearningAccessButton({ candidateEmail, candidateName, className }: LearningAccessButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className={className}
        leftIcon={<ShieldCheck size={14} />}
        onClick={() => setOpen(true)}
      >
        Manage Access
      </Button>
      {open && (
        <ManageAccessDialog
          candidateEmail={candidateEmail}
          candidateName={candidateName}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function ManageAccessDialog({
  candidateEmail,
  candidateName,
  onClose,
}: {
  candidateEmail: string;
  candidateName: string;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [current, setCurrent] = useState<ModuleEntitlement | null>(null);
  const [draft, setDraft] = useState<Draft>({
    learnEnabled: false,
    growEnabled: false,
    careerEnabled: false,
    results: NONE,
    expiresOn: '',
    note: '',
  });
  const [overrides, setOverrides] = useState<JobResultVisibility[]>([]);
  const [jobs, setJobs] = useState<JobOption[]>([]);
  const [requests, setRequests] = useState<CareerSupportRequest[]>([]);

  const fail = useCallback(
    (err: unknown, fallback: string) =>
      showToast(err instanceof LearningServiceError ? err.message : fallback, 'error'),
    [showToast],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [view, support] = await Promise.all([
          learningService.admin.getAccess(candidateEmail),
          learningService.admin.getSupportRequests(candidateEmail),
        ]);
        if (cancelled) return;
        setCurrent(view.access);
        setDraft(draftFrom(view.access));
        setOverrides(view.jobOverrides);
        setJobs(view.jobs);
        setRequests(support);
      } catch (err) {
        if (!cancelled) fail(err, 'Could not load access settings.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [candidateEmail, fail]);

  const anyPlan = draft.learnEnabled || draft.growEnabled || draft.careerEnabled;
  const setAll = (on: boolean) =>
    setDraft((d) => ({
      ...d,
      learnEnabled: on,
      growEnabled: on,
      careerEnabled: on,
      results: on ? ALL : NONE,
    }));

  /** Drop overrides that change nothing, so "inherit everywhere" is not stored. */
  const effectiveOverrides = useMemo(
    () => overrides.filter((o) => LEVEL_KEYS.some((k) => o[k] !== null)),
    [overrides],
  );

  const save = async () => {
    setSaving(true);
    try {
      const view = await learningService.admin.updateAccess(candidateEmail, {
        learnEnabled: draft.learnEnabled,
        growEnabled: draft.growEnabled,
        careerEnabled: draft.careerEnabled,
        // End of the chosen day, so "until 31 May" includes 31 May.
        expiresAt: anyPlan && draft.expiresOn ? `${draft.expiresOn}T23:59:59` : null,
        adminNote: draft.note.trim() || undefined,
        results: draft.results,
        jobOverrides: effectiveOverrides,
      });
      setCurrent(view.access);
      setOverrides(view.jobOverrides);
      showToast(`Access for ${candidateName} saved.`, 'success');
      onClose();
    } catch (err) {
      fail(err, 'Could not save access settings.');
    } finally {
      setSaving(false);
    }
  };

  const today = new Date().toISOString().slice(0, 10);

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="xl"
      title={`Manage Access — ${candidateName}`}
      footer={
        <div className="flex flex-wrap justify-between gap-2">
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setAll(true)} disabled={loading}>
              Enable All
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setAll(false)} disabled={loading}>
              Disable All
            </Button>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={save} isLoading={saving} disabled={loading}>
              Save Changes
            </Button>
          </div>
        </div>
      }
    >
      {loading ? (
        <div className="flex justify-center py-10" role="status" aria-label="Loading access settings">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
        </div>
      ) : (
        <div className="space-y-6">
          <p className="text-sm text-[var(--textSecondary)]">
            {candidateEmail}
            {current?.expired && ' · previous plan access expired'}
            {current?.updatedBy && ` · last changed by ${current.updatedBy}`}
          </p>

          <Section title="Assessment Result Visibility" hint="Levels the candidate can see on their Results page.">
            {LEVEL_KEYS.map((k) => (
              <CheckRow
                key={k}
                label={LEVEL_TITLE[k]}
                checked={draft.results[k]}
                onChange={(v) => setDraft((d) => ({ ...d, results: { ...d.results, [k]: v } }))}
              />
            ))}
          </Section>

          <Section title="Learning Plan Access" hint="Each plan is switched on separately.">
            {PLANS.map((p) => (
              <CheckRow
                key={p.key}
                label={p.label}
                hint={p.hint}
                checked={draft[p.key]}
                onChange={(v) => setDraft((d) => ({ ...d, [p.key]: v }))}
              />
            ))}
            {anyPlan && (
              <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                <Input
                  type="date"
                  label="Plan access ends on (optional)"
                  min={today}
                  value={draft.expiresOn}
                  onChange={(e) => setDraft((d) => ({ ...d, expiresOn: e.target.value }))}
                  helperText="Leave empty for no end date."
                />
                <Textarea
                  label="Note (optional)"
                  rows={2}
                  maxLength={2000}
                  value={draft.note}
                  onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
                  placeholder="e.g. Granted after L2 review"
                />
              </div>
            )}
          </Section>

          <JobOverrides jobs={jobs} overrides={overrides} onChange={setOverrides} />

          <PreviewPanel
            candidateEmail={candidateEmail}
            jobs={jobs}
            results={draft.results}
            overrides={effectiveOverrides}
            onError={fail}
          />

          <SupportRequests
            requests={requests}
            defaultAssignee={user?.email ?? ''}
            onUpdated={(r) => setRequests((prev) => prev.map((x) => (x.id === r.id ? r : x)))}
            onError={fail}
          />
        </div>
      )}
    </Modal>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-[var(--text)]">{title}</legend>
      {hint && <p className="text-xs text-[var(--textSecondary)]">{hint}</p>}
      <div className="space-y-2 pt-1">{children}</div>
    </fieldset>
  );
}

function CheckRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
        checked ? 'border-[var(--primary)] bg-[var(--surfaceHover)]' : 'border-[var(--border)] hover:bg-[var(--surfaceHover)]'
      }`}
    >
      <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm font-medium text-[var(--text)]">{label}</span>
        {hint && <span className="block text-xs text-[var(--textSecondary)]">{hint}</span>}
      </span>
    </label>
  );
}

/** Per-job overrides: each level is inherit / show / hide for that job only. */
function JobOverrides({
  jobs,
  overrides,
  onChange,
}: {
  jobs: JobOption[];
  overrides: JobResultVisibility[];
  onChange: (next: JobResultVisibility[]) => void;
}) {
  const [pick, setPick] = useState('');
  const used = new Set(overrides.map((o) => o.jobPrefix));
  const available = jobs.filter((j) => !used.has(j.jobPrefix));
  const titleOf = (o: JobResultVisibility) =>
    o.jobTitle || jobs.find((j) => j.jobPrefix === o.jobPrefix)?.jobTitle || o.jobPrefix;

  const add = () => {
    const job = jobs.find((j) => j.jobPrefix === pick);
    if (!job) return;
    onChange([...overrides, { jobPrefix: job.jobPrefix, jobTitle: job.jobTitle, l1: null, l2: null, l3: null, l4: null }]);
    setPick('');
  };
  const set = (prefix: string, k: LevelKey, v: boolean | null) =>
    onChange(overrides.map((o) => (o.jobPrefix === prefix ? { ...o, [k]: v } : o)));

  return (
    <Section title="Per-job visibility (optional)" hint="Override the levels above for one job.">
      {overrides.map((o) => (
        <div key={o.jobPrefix} className="space-y-2 rounded-xl border border-[var(--border)] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-[var(--text)]">{titleOf(o)}</span>
            <button
              type="button"
              aria-label={`Remove override for ${titleOf(o)}`}
              onClick={() => onChange(overrides.filter((x) => x.jobPrefix !== o.jobPrefix))}
              className="rounded p-1 text-[var(--textSecondary)] hover:text-[var(--error)]"
            >
              <Trash2 size={14} />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {LEVEL_KEYS.map((k) => (
              <label key={k} className="text-xs text-[var(--textSecondary)]">
                {k.toUpperCase()}
                <select
                  value={o[k] === null ? 'inherit' : o[k] ? 'show' : 'hide'}
                  onChange={(e) =>
                    set(o.jobPrefix, k, e.target.value === 'inherit' ? null : e.target.value === 'show')
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-sm text-[var(--text)]"
                >
                  <option value="inherit">Inherit</option>
                  <option value="show">Show</option>
                  <option value="hide">Hide</option>
                </select>
              </label>
            ))}
          </div>
        </div>
      ))}
      {available.length > 0 ? (
        <div className="flex gap-2">
          <select
            aria-label="Job to override"
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
          >
            <option value="">Select a job…</option>
            {available.map((j) => (
              <option key={j.jobPrefix} value={j.jobPrefix}>
                {j.jobTitle}
              </option>
            ))}
          </select>
          <Button size="sm" variant="outline" leftIcon={<Plus size={14} />} onClick={add} disabled={!pick}>
            Add
          </Button>
        </div>
      ) : (
        overrides.length === 0 && (
          <p className="text-xs text-[var(--textSecondary)]">This candidate has no job assessments yet.</p>
        )
      )}
    </Section>
  );
}

/** Runs the unsaved draft through the server's visibility rules for one job. */
function PreviewPanel({
  candidateEmail,
  jobs,
  results,
  overrides,
  onError,
}: {
  candidateEmail: string;
  jobs: JobOption[];
  results: ResultVisibility;
  overrides: JobResultVisibility[];
  onError: (err: unknown, fallback: string) => void;
}) {
  const [jobPrefix, setJobPrefix] = useState(jobs[0]?.jobPrefix ?? '');
  const [preview, setPreview] = useState<AccessPreview | null>(null);
  const [busy, setBusy] = useState(false);

  // A stale preview would mislead once the draft changes.
  useEffect(() => setPreview(null), [results, overrides, jobPrefix]);

  if (jobs.length === 0) return null;

  const run = async () => {
    setBusy(true);
    try {
      setPreview(await learningService.admin.previewAccess(candidateEmail, { results, jobOverrides: overrides, jobPrefix }));
    } catch (err) {
      onError(err, 'Could not build the preview.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Preview as candidate" hint="Uses the unsaved settings above.">
      <div className="flex gap-2">
        <select
          aria-label="Job to preview"
          value={jobPrefix}
          onChange={(e) => setJobPrefix(e.target.value)}
          className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
        >
          {jobs.map((j) => (
            <option key={j.jobPrefix} value={j.jobPrefix}>
              {j.jobTitle}
            </option>
          ))}
        </select>
        <Button size="sm" variant="outline" leftIcon={<Eye size={14} />} onClick={run} isLoading={busy}>
          Preview
        </Button>
      </div>
      {preview && (
        <div className="space-y-3 rounded-xl border border-dashed border-[var(--border)] p-3 text-sm">
          <div className="flex flex-wrap gap-1">
            {preview.visibleLevels.map((l) => (
              <Badge key={l} variant="success" size="sm">
                {l} visible
              </Badge>
            ))}
            {preview.hiddenLevels.map((l) => (
              <Badge key={l} variant="default" size="sm">
                {l} hidden
              </Badge>
            ))}
          </div>
          {preview.visibleResults.length > 0 ? (
            <ul className="space-y-1">
              {preview.visibleResults.map((r) => (
                <li key={r.stage} className="flex justify-between gap-2 text-[var(--text)]">
                  <span>{r.label}</span>
                  <span className="text-[var(--textSecondary)]">
                    {r.overallScore != null ? `${Math.round(r.overallScore)}%` : '—'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[var(--textSecondary)]">No results would be shown for this job.</p>
          )}
          <PreviewList title="Strengths" items={preview.strengths} />
          <PreviewList title="Weaknesses" items={preview.weaknesses} />
          <PreviewList title="Skill gaps" items={preview.skillGaps} />
        </div>
      )}
    </Section>
  );
}

function PreviewList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <p className="text-[var(--textSecondary)]">
      <span className="font-medium text-[var(--text)]">{title}:</span> {items.join(', ')}
    </p>
  );
}

/** The candidate's career support requests, worked from here: assign, move on, reply. */
function SupportRequests({
  requests,
  defaultAssignee,
  onUpdated,
  onError,
}: {
  requests: CareerSupportRequest[];
  defaultAssignee: string;
  onUpdated: (r: CareerSupportRequest) => void;
  onError: (err: unknown, fallback: string) => void;
}) {
  if (requests.length === 0) return null;
  return (
    <section className="space-y-3 border-t border-[var(--border)] pt-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
        <LifeBuoy size={16} className="text-[var(--primary)]" />
        Career support requests ({requests.length})
      </h3>
      {requests.map((r) => (
        <SupportRequestRow
          key={r.id}
          request={r}
          defaultAssignee={defaultAssignee}
          onUpdated={onUpdated}
          onError={onError}
        />
      ))}
    </section>
  );
}

function SupportRequestRow({
  request,
  defaultAssignee,
  onUpdated,
  onError,
}: {
  request: CareerSupportRequest;
  defaultAssignee: string;
  onUpdated: (r: CareerSupportRequest) => void;
  onError: (err: unknown, fallback: string) => void;
}) {
  const [status, setStatus] = useState<SupportStatus>(request.status);
  const [assignee, setAssignee] = useState(request.assignedTo ?? defaultAssignee);
  const [followUp, setFollowUp] = useState(request.followUp ?? '');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      onUpdated(
        await learningService.admin.updateSupportRequest(request.id, {
          status,
          assignedTo: assignee,
          followUp,
        }),
      );
    } catch (err) {
      onError(err, 'Could not update the request.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-[var(--border)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-[var(--text)]">{SUPPORT_CATEGORY_LABEL[request.category]}</span>
        <Badge variant={request.status === 'RESOLVED' ? 'success' : 'warning'} size="sm">
          {request.status.replace('_', ' ')}
        </Badge>
      </div>
      <p className="whitespace-pre-line text-sm text-[var(--textSecondary)]">{request.message}</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <select
          aria-label="Request status"
          value={status}
          onChange={(e) => setStatus(e.target.value as SupportStatus)}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.replace('_', ' ')}
            </option>
          ))}
        </select>
        <input
          aria-label="Assigned to"
          value={assignee}
          onChange={(e) => setAssignee(e.target.value)}
          placeholder="Assigned to (email)"
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
        />
      </div>
      <textarea
        aria-label="Reply to candidate"
        rows={2}
        value={followUp}
        onChange={(e) => setFollowUp(e.target.value)}
        placeholder="Follow-up shown to the candidate"
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
      />
      <div className="flex justify-end">
        <Button size="sm" variant="outline" isLoading={saving} onClick={save}>
          Update request
        </Button>
      </div>
    </div>
  );
}
