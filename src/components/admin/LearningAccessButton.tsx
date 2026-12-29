import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Check,
  ChevronDown,
  Eye,
  GraduationCap,
  LifeBuoy,
  Loader2,
  Plus,
  ShieldCheck,
  Sprout,
  Target,
  Trash2,
} from 'lucide-react';
import { CodingTestAssign } from '@/components/admin/CodingTestAssign';
import { CodingResultView } from '@/components/learning/CodingResultView';
import { QuestionBankPicker } from '@/components/admin/QuestionBankPicker';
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
const LEVEL_NAME: Record<LevelKey, string> = {
  l1: STAGE_LEVELS[0].title,
  l2: STAGE_LEVELS[1].title,
  l3: STAGE_LEVELS[2].title,
  l4: STAGE_LEVELS[3].title,
};

type PlanKey = 'learnEnabled' | 'growEnabled' | 'careerEnabled';
/** What each switch opens, in the words the candidate's screens use. Matches the server's tier checks. */
const PLANS: { key: PlanKey; label: string; hint: string }[] = [
  {
    key: 'learnEnabled',
    label: 'Learn',
    hint: 'My interview roadmap, lessons, topic tests and Job-ready skills.',
  },
  { key: 'growEnabled', label: 'Grow', hint: 'AI professor sessions and communication practice.' },
  { key: 'careerEnabled', label: 'Career', hint: 'Career guidance, resume help and support requests.' },
];

const NONE: ResultVisibility = { l1: false, l2: false, l3: false, l4: false };
const ALL: ResultVisibility = { l1: true, l2: true, l3: true, l4: true };

const SELECT_CLASS =
  'rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none';

interface Draft {
  learnEnabled: boolean;
  growEnabled: boolean;
  careerEnabled: boolean;
  results: ResultVisibility;
  expiresOn: string;
  note: string;
}

const EMPTY_DRAFT: Draft = {
  learnEnabled: false,
  growEnabled: false,
  careerEnabled: false,
  results: NONE,
  expiresOn: '',
  note: '',
};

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

const sameDraft = (a: Draft, b: Draft) =>
  a.learnEnabled === b.learnEnabled &&
  a.growEnabled === b.growEnabled &&
  a.careerEnabled === b.careerEnabled &&
  a.expiresOn === b.expiresOn &&
  a.note.trim() === b.note.trim() &&
  LEVEL_KEYS.every((k) => a.results[k] === b.results[k]);

const levelsShown = (r: ResultVisibility) => LEVEL_KEYS.filter((k) => r[k]).map((k) => k.toUpperCase());

/** "L1–L4 results" / "L1, L2 results" / null. */
function levelsText(r: ResultVisibility) {
  const shown = levelsShown(r);
  if (shown.length === 0) return null;
  if (shown.length === 4) return 'L1–L4 results';
  return `${shown.join(', ')} result${shown.length === 1 ? '' : 's'}`;
}

/** The two ways a candidate can be set up to learn. */
type Mode = 'results' | 'scratch';

function modeOf(d: Draft): Mode | null {
  if (!d.learnEnabled) return null;
  return levelsShown(d.results).length > 0 ? 'results' : 'scratch';
}

/** What the candidate will see with these settings, in their own screen names. */
function candidateGets(d: Draft, hasResults: boolean) {
  const out: string[] = [];
  if (d.learnEnabled && hasResults && levelsShown(d.results).length > 0) out.push('Interview roadmap');
  if (d.learnEnabled && !(hasResults && levelsShown(d.results).length > 0)) out.push('Starter roadmap');
  if (d.learnEnabled) out.push('Job-ready skills');
  if (d.growEnabled) out.push('AI professor & communication');
  if (d.careerEnabled) out.push('Career support');
  const levels = levelsText(d.results);
  if (levels) out.push(levels);
  return out;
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
 * - Two ways to set a candidate up, one click each:
 *   "From their results" releases every level and opens Learn + Grow, so the
 *   roadmap is built from what their interviews found weak; "From scratch" opens
 *   Learn + Grow without releasing results, so they start with Job-ready skills.
 *   The second works for candidates with no results at all.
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
        className={`whitespace-nowrap ${className ?? ''}`}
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
  const [saved, setSaved] = useState<Draft>(EMPTY_DRAFT);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [overrides, setOverrides] = useState<JobResultVisibility[]>([]);
  const [savedOverrides, setSavedOverrides] = useState<JobResultVisibility[]>([]);
  const [jobs, setJobs] = useState<JobOption[]>([]);
  const [requests, setRequests] = useState<CareerSupportRequest[]>([]);
  const [resultId, setResultId] = useState<string | null>(null);
  const [bankPick, setBankPick] = useState<{ jobPrefix: string; onUse: (file: File) => void } | null>(null);

  const fail = useCallback(
    (err: unknown, fallback: string) =>
      showToast(err instanceof LearningServiceError ? err.message : fallback, 'error'),
    [showToast],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Both requests at once; support requests failing must not hide the access settings.
      const [view, support] = await Promise.allSettled([
        learningService.admin.getAccess(candidateEmail),
        learningService.admin.getSupportRequests(candidateEmail),
      ]);
      if (cancelled) return;
      if (view.status === 'fulfilled') {
        const d = draftFrom(view.value.access);
        setCurrent(view.value.access);
        setSaved(d);
        setDraft(d);
        setOverrides(view.value.jobOverrides);
        setSavedOverrides(view.value.jobOverrides);
        setJobs(view.value.jobs);
      } else {
        fail(view.reason, 'Could not load access settings.');
      }
      if (support.status === 'fulfilled') setRequests(support.value);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [candidateEmail, fail]);

  const hasResults = jobs.length > 0;
  const anyPlan = draft.learnEnabled || draft.growEnabled || draft.careerEnabled;
  const mode = modeOf(draft);
  const gets = candidateGets(draft, hasResults);

  /** Drop overrides that change nothing, so "inherit everywhere" is not stored. */
  const effectiveOverrides = useMemo(() => overrides.filter((o) => LEVEL_KEYS.some((k) => o[k] !== null)), [overrides]);
  const dirty =
    !sameDraft(draft, saved) ||
    JSON.stringify(effectiveOverrides) !==
      JSON.stringify(savedOverrides.filter((o) => LEVEL_KEYS.some((k) => o[k] !== null)));

  // Clicking the chosen option again undoes it.
  const choose = (m: Mode) =>
    setDraft((d) =>
      modeOf(d) === m
        ? { ...d, learnEnabled: false, growEnabled: false, results: NONE }
        : { ...d, learnEnabled: true, growEnabled: true, results: m === 'results' ? ALL : NONE },
    );
  const removeAll = () =>
    setDraft((d) => ({ ...d, learnEnabled: false, growEnabled: false, careerEnabled: false, results: NONE }));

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
    <>
      <Modal
        isOpen
        // Escape closes the window open on top, not this dialog with it.
        onClose={() => !bankPick && !resultId && onClose()}
        size="xl"
        title="Manage learning access"
        footer={
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 text-xs text-[var(--textSecondary)]">
              {loading ? (
                'Loading…'
              ) : gets.length > 0 ? (
                <>
                  <span className="font-semibold text-[var(--text)]">
                    {dirty ? 'After saving, candidate gets:' : 'Candidate has:'}
                  </span>{' '}
                  {gets.join(' · ')}
                </>
              ) : (
                <span className="font-semibold text-[var(--error)]">
                  {dirty
                    ? 'After saving, candidate will have no learning access.'
                    : 'Candidate has no learning access.'}
                </span>
              )}
            </p>
            <div className="flex shrink-0 gap-2">
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={save} isLoading={saving} disabled={loading || !dirty}>
                {dirty ? 'Save changes' : 'No changes'}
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
            <CandidateCard
              name={candidateName}
              email={candidateEmail}
              jobs={jobs}
              current={current}
              savedGets={candidateGets(saved, hasResults)}
            />

            <Step n={1} title="Quick setup: one click turns on everything needed">
              <div className="grid gap-3 md:grid-cols-2">
                <ModeCard
                  icon={<Target size={18} />}
                  title="From their interview results"
                  tag={hasResults ? 'Recommended' : undefined}
                  active={mode === 'results'}
                  disabled={!hasResults}
                  disabledText="Needs at least one scored assessment or interview."
                  points={[
                    'Releases L1–L4 results to the candidate',
                    'Opens My interview roadmap: high-focus topics from their weak answers',
                    'Lessons, topic tests and a final test per job',
                  ]}
                  onChoose={() => choose('results')}
                />
                <ModeCard
                  icon={<Sprout size={18} />}
                  title="Learn from scratch"
                  tag={!hasResults ? 'Recommended' : undefined}
                  active={mode === 'scratch'}
                  points={[
                    'For candidates starting out, with or without an interview',
                    'Opens a starter learning roadmap: core skills step by step, Basics → Advanced',
                    'Job-ready skills, practice, chapter tests and the AI professor. No results released',
                  ]}
                  onChoose={() => choose('scratch')}
                />
              </div>
              {mode === null && (
                <p className="text-xs text-[var(--textSecondary)]">
                  Pick one to turn everything on in one click, or switch items on one by one in step 2.
                </p>
              )}
            </Step>

            <Step n={2} title="Or give access one by one">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-[var(--text)]">Results the candidate can see</p>
                    <div className="flex gap-2 text-xs">
                      <button
                        type="button"
                        className="font-medium text-[var(--primary)] hover:underline"
                        onClick={() => setDraft((d) => ({ ...d, results: ALL }))}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        className="font-medium text-[var(--textSecondary)] hover:underline"
                        onClick={() => setDraft((d) => ({ ...d, results: NONE }))}
                      >
                        None
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {LEVEL_KEYS.map((k) => (
                      <Toggle
                        key={k}
                        label={k.toUpperCase()}
                        hint={LEVEL_NAME[k]}
                        checked={draft.results[k]}
                        onChange={(v) => setDraft((d) => ({ ...d, results: { ...d.results, [k]: v } }))}
                      />
                    ))}
                  </div>
                  {!hasResults && (
                    <p className="text-xs text-[var(--textSecondary)]">
                      No scored results yet. Levels switched on here show as soon as a result is scored.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-semibold text-[var(--text)]">Modules</p>
                  {PLANS.map((p) => (
                    <Toggle
                      key={p.key}
                      label={p.label}
                      hint={p.hint}
                      checked={draft[p.key]}
                      onChange={(v) => setDraft((d) => ({ ...d, [p.key]: v }))}
                    />
                  ))}
                </div>
              </div>

              {anyPlan && (
                <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                  <Input
                    type="date"
                    label="Access ends on (optional)"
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
              {(anyPlan || levelsShown(draft.results).length > 0) && (
                <button
                  type="button"
                  onClick={removeAll}
                  className="text-xs font-medium text-[var(--error)] hover:underline"
                >
                  Remove all access
                </button>
              )}
            </Step>

            <Step n={3} title="Assign weekly and final coding tests">
              <CodingTestAssign
                candidateEmail={candidateEmail}
                candidateName={candidateName}
                jobs={jobs}
                learnOn={saved.learnEnabled && !current?.expired}
                onPickFromBank={(jobPrefix, onUse) => setBankPick({ jobPrefix, onUse })}
                onViewResult={setResultId}
              />
            </Step>

            {hasResults && (
              <Advanced count={effectiveOverrides.length}>
                <JobOverrides jobs={jobs} overrides={overrides} onChange={setOverrides} />
                <PreviewPanel
                  candidateEmail={candidateEmail}
                  jobs={jobs}
                  results={draft.results}
                  overrides={effectiveOverrides}
                  onError={fail}
                />
              </Advanced>
            )}

            <SupportRequests
              requests={requests}
              defaultAssignee={user?.email ?? ''}
              onUpdated={(r) => setRequests((prev) => prev.map((x) => (x.id === r.id ? r : x)))}
              onError={fail}
            />
          </div>
        )}
      </Modal>
      {resultId && (
        <Modal isOpen size="xl" title={`Coding result: ${candidateName}`} onClose={() => setResultId(null)}>
          <CodingResultView load={() => learningService.admin.codingTestResult(resultId)} />
        </Modal>
      )}
      {bankPick && (
        <QuestionBankPicker
          isOpen
          type="CODING"
          jobPrefix={bankPick.jobPrefix}
          onUse={bankPick.onUse}
          onClose={() => setBankPick(null)}
        />
      )}
    </>
  );
}

/** Who this is, whether they have results, and what they have today. */
function CandidateCard({
  name,
  email,
  jobs,
  current,
  savedGets,
}: {
  name: string;
  email: string;
  jobs: JobOption[];
  current: ModuleEntitlement | null;
  savedGets: string[];
}) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || '?';
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--primary)_4%,var(--background))] p-4">
      <div className="flex flex-wrap items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-sm font-bold text-white">
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold text-[var(--text)]">{name}</p>
          <p className="truncate text-xs text-[var(--textSecondary)]">{email}</p>
        </div>
        {jobs.length > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success)]/12 px-3 py-1 text-xs font-semibold text-[var(--success)]">
            <BookOpenCheck size={13} /> Has results · {jobs.length} job{jobs.length === 1 ? '' : 's'}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warning)]/15 px-3 py-1 text-xs font-semibold text-[var(--warning)]">
            <GraduationCap size={13} /> No results yet
          </span>
        )}
      </div>

      {jobs.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {jobs.map((j) => (
            <span
              key={j.jobPrefix}
              className="rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-0.5 text-xs text-[var(--text)]"
            >
              {j.jobTitle}
            </span>
          ))}
        </div>
      )}

      <p className="mt-3 text-xs text-[var(--textSecondary)]">
        <span className="font-semibold text-[var(--text)]">Today: </span>
        {savedGets.length > 0 ? savedGets.join(' · ') : 'no learning access'}
        {current?.expiresAt && !current.expired && ` · ends ${current.expiresAt.slice(0, 10)}`}
        {current?.expired && ' · access expired'}
        {current?.updatedBy && ` · last changed by ${current.updatedBy}`}
      </p>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-bold text-white">
          {n}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function ModeCard({
  icon,
  title,
  tag,
  points,
  active,
  disabled,
  disabledText,
  onChoose,
}: {
  icon: React.ReactNode;
  title: string;
  tag?: string;
  points: string[];
  active: boolean;
  disabled?: boolean;
  disabledText?: string;
  onChoose: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onChoose}
      disabled={disabled}
      aria-pressed={active}
      className={`relative flex h-full flex-col rounded-xl border-2 p-4 text-left transition ${
        active
          ? 'border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_7%,var(--background))]'
          : 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]/60'
      } disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-[var(--border)]`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
          <span className="text-[var(--primary)]">{icon}</span>
          {title}
        </span>
        {active ? (
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--primary)] text-white">
            <Check size={13} />
          </span>
        ) : (
          tag && (
            <span className="rounded-full bg-[var(--primary)]/10 px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--primary)]">
              {tag}
            </span>
          )
        )}
      </span>
      <ul className="mt-2 space-y-1">
        {points.map((p) => (
          <li key={p} className="flex gap-1.5 text-xs text-[var(--textSecondary)]">
            <Check size={12} className="mt-0.5 shrink-0 text-[var(--primary)]" />
            {p}
          </li>
        ))}
      </ul>
      {disabled && disabledText && <p className="mt-2 text-xs font-medium text-[var(--warning)]">{disabledText}</p>}
      {active && <p className="mt-2 text-xs font-medium text-[var(--primary)]">Selected · click again to undo</p>}
    </button>
  );
}

/** A switch row: the whole row toggles, on and off, and the state shows without reading the text. */
function Toggle({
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
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
        checked
          ? 'border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_6%,var(--background))]'
          : 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]/50'
      }`}
    >
      <span
        aria-hidden
        className={`relative h-5 w-9 shrink-0 rounded-full transition ${checked ? 'bg-[var(--primary)]' : 'bg-[var(--border)]'}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`}
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-[var(--text)]">{label}</span>
        {hint && <span className="block text-xs text-[var(--textSecondary)]">{hint}</span>}
      </span>
      <span
        className={`shrink-0 text-[10px] font-bold uppercase ${checked ? 'text-[var(--primary)]' : 'text-[var(--textSecondary)]'}`}
      >
        {checked ? 'On' : 'Off'}
      </span>
    </button>
  );
}

/** Per-job overrides and the preview: needed rarely, so folded away. */
function Advanced({ count, children }: { count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(count > 0);
  return (
    <section className="rounded-xl border border-[var(--border)]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
      >
        <span className="text-sm font-semibold text-[var(--text)]">
          Advanced: per-job visibility and preview
          {count > 0 && (
            <span className="ml-2 text-xs font-medium text-[var(--primary)]">
              {count} override{count === 1 ? '' : 's'}
            </span>
          )}
        </span>
        <ChevronDown size={16} className={`text-[var(--textSecondary)] transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="space-y-6 border-t border-[var(--border)] p-4">{children}</div>}
    </section>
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
    onChange([
      ...overrides,
      { jobPrefix: job.jobPrefix, jobTitle: job.jobTitle, l1: null, l2: null, l3: null, l4: null },
    ]);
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
                  onChange={(e) => set(o.jobPrefix, k, e.target.value === 'inherit' ? null : e.target.value === 'show')}
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-sm text-[var(--text)]"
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
            className={`flex-1 ${SELECT_CLASS}`}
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
      setPreview(
        await learningService.admin.previewAccess(candidateEmail, { results, jobOverrides: overrides, jobPrefix }),
      );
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
          className={`flex-1 ${SELECT_CLASS}`}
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
          className={SELECT_CLASS}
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
          className={SELECT_CLASS}
        />
      </div>
      <textarea
        aria-label="Reply to candidate"
        rows={2}
        value={followUp}
        onChange={(e) => setFollowUp(e.target.value)}
        placeholder="Follow-up shown to the candidate"
        className={`w-full ${SELECT_CLASS}`}
      />
      <div className="flex justify-end">
        <Button size="sm" variant="outline" isLoading={saving} onClick={save}>
          Update request
        </Button>
      </div>
    </div>
  );
}
