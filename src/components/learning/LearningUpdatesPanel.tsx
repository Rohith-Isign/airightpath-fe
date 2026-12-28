import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  MessageSquareText,
  NotebookPen,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type {
  LearningUpdate,
  LearningUpdateCadence,
  LearningUpdatePayload,
} from '@/types/learning.types';

interface LearningUpdatesPanelProps {
  jobPrefix?: string | null;
  /** Optional skill/topic suggestions pulled dynamically from the job roadmap. */
  suggestedTopics?: string[];
  onChanged?: () => void;
}

const CONFIDENCE_LABELS = ['Needs help', 'Getting there', 'Steady', 'Confident', 'Mastered'];

function todayIso(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function formatPeriodLabel(cadence: LearningUpdateCadence, dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  if (cadence === 'DAILY') {
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }
  const end = new Date(d);
  end.setDate(end.getDate() + 6);
  const startTxt = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const endTxt = end.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return `Week of ${startTxt} – ${endTxt}`;
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/**
 * Candidate Daily & Weekly Learning Updates panel:
 * - Submit or edit structured DAILY / WEEKLY updates (topics, challenges, next steps,
 *   optional hours spent & confidence rating 1–5)
 * - Quick 1-click topic suggestion chips from the candidate's active job roadmap
 * - Filterable submission history (All / Daily / Weekly) with mentor/admin feedback
 *   and inline edit/delete controls.
 */
export function LearningUpdatesPanel({
  jobPrefix,
  suggestedTopics = [],
  onChanged,
}: LearningUpdatesPanelProps) {
  const { showToast } = useToast();
  const [items, setItems] = useState<LearningUpdate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | LearningUpdateCadence>('ALL');

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [cadence, setCadence] = useState<LearningUpdateCadence>('DAILY');
  const [periodDate, setPeriodDate] = useState<string>(todayIso);
  const [topicsCovered, setTopicsCovered] = useState('');
  const [challenges, setChallenges] = useState('');
  const [nextSteps, setNextSteps] = useState('');
  const [hoursSpent, setHoursSpent] = useState('');
  const [confidenceLevel, setConfidenceLevel] = useState<number>(3);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await learningService.updates.list(
        jobPrefix ? { jobPrefix } : undefined,
      );
      setItems(list);
    } catch (err) {
      setLoadError(
        err instanceof LearningServiceError
          ? err.message
          : 'Could not load your learning updates. Make sure the backend is updated and running.',
      );
    } finally {
      setLoading(false);
    }
  }, [jobPrefix]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setCadence('DAILY');
    setPeriodDate(todayIso());
    setTopicsCovered('');
    setChallenges('');
    setNextSteps('');
    setHoursSpent('');
    setConfidenceLevel(3);
    setFormError(null);
  };

  const startEdit = (item: LearningUpdate) => {
    setEditingId(item.id);
    setCadence(item.cadence);
    setPeriodDate(item.periodDate);
    setTopicsCovered(item.topicsCovered);
    setChallenges(item.challenges ?? '');
    setNextSteps(item.nextSteps);
    setHoursSpent(item.hoursSpent != null ? String(item.hoursSpent) : '');
    setConfidenceLevel(item.confidenceLevel ?? 3);
    setFormError(null);
  };

  const appendSuggestion = (topic: string) => {
    setTopicsCovered((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return topic;
      if (trimmed.toLowerCase().includes(topic.toLowerCase())) return prev;
      return `${trimmed}, ${topic}`;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!topicsCovered.trim()) {
      setFormError('Please enter the topics you covered.');
      return;
    }
    if (!nextSteps.trim()) {
      setFormError('Please enter your next steps.');
      return;
    }
    let parsedHours: number | null = null;
    if (hoursSpent.trim()) {
      const num = Number(hoursSpent);
      const max = cadence === 'DAILY' ? 24 : 168;
      if (Number.isNaN(num) || num < 0 || num > max) {
        setFormError(`Hours spent must be between 0 and ${max} for a ${cadence.toLowerCase()} update.`);
        return;
      }
      parsedHours = num;
    }

    const payload: LearningUpdatePayload = {
      cadence,
      jobPrefix: jobPrefix ?? null,
      periodDate,
      topicsCovered: topicsCovered.trim(),
      challenges: challenges.trim() || null,
      nextSteps: nextSteps.trim(),
      hoursSpent: parsedHours,
      confidenceLevel,
    };

    setSubmitting(true);
    try {
      if (editingId) {
        await learningService.updates.update(editingId, payload);
        showToast('Learning update saved!', 'success');
      } else {
        await learningService.updates.create(payload);
        showToast(`${cadence === 'DAILY' ? 'Daily' : 'Weekly'} update submitted!`, 'success');
      }
      resetForm();
      await load();
      onChanged?.();
    } catch (err) {
      setFormError(err instanceof LearningServiceError ? err.message : 'Could not save your update.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await learningService.updates.remove(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      if (editingId === id) resetForm();
      setConfirmDeleteId(null);
      showToast('Update removed.', 'success');
      onChanged?.();
    } catch (err) {
      showToast(err instanceof LearningServiceError ? err.message : 'Could not delete update.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const stats = useMemo(() => {
    const daily = items.filter((i) => i.cadence === 'DAILY').length;
    const weekly = items.filter((i) => i.cadence === 'WEEKLY').length;
    const totalHours = items.reduce((sum, i) => sum + (i.hoursSpent ?? 0), 0);
    return {
      total: items.length,
      daily,
      weekly,
      hours: Math.round(totalHours * 10) / 10,
    };
  }, [items]);

  const filtered = useMemo(
    () => (filter === 'ALL' ? items : items.filter((i) => i.cadence === filter)),
    [items, filter],
  );

  return (
    <div className="space-y-6">
      {/* Top KPI Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryTile label="Total Updates" value={`${stats.total}`} sub="Saved in history" />
        <SummaryTile label="Daily Logs" value={`${stats.daily}`} sub="Day-by-day check-ins" />
        <SummaryTile label="Weekly Reviews" value={`${stats.weekly}`} sub="Week summaries" />
        <SummaryTile label="Hours Logged" value={`${stats.hours}h`} sub="Total training time" />
      </div>

      {/* Main Split Grid: Submit Form + Submission History */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[440px_minmax(0,1fr)]">
        {/* Submit / Edit Form */}
        <form
          onSubmit={handleSubmit}
          className="h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white">
                {editingId ? <Edit3 size={17} className="text-emerald-600" /> : <Plus size={18} className="text-emerald-600" />}
                {editingId ? 'Edit Learning Update' : 'Submit Learning Update'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Record what you learned, challenges faced, and what you will tackle next.
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
            )}
          </div>

          {/* Daily / Weekly toggle */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {(['DAILY', 'WEEKLY'] as const).map((c) => {
              const active = cadence === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCadence(c)}
                  className={`rounded-lg py-2 text-xs font-bold transition ${
                    active
                      ? 'bg-[#04AA6D] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {c === 'DAILY' ? 'Daily Update' : 'Weekly Update'}
                </button>
              );
            })}
          </div>

          {/* Date + Hours */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                {cadence === 'DAILY' ? 'Date' : 'Week Starting'}
              </label>
              <input
                type="date"
                max={todayIso()}
                value={periodDate}
                onChange={(e) => setPeriodDate(e.target.value)}
                required
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                Hours Spent <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max={cadence === 'DAILY' ? 24 : 168}
                value={hoursSpent}
                onChange={(e) => setHoursSpent(e.target.value)}
                placeholder={cadence === 'DAILY' ? 'e.g. 2.5' : 'e.g. 12'}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          {/* Topics Covered */}
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Topics Covered <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={3}
              required
              value={topicsCovered}
              onChange={(e) => setTopicsCovered(e.target.value)}
              placeholder="e.g. Java OOP inheritance, method overriding, default methods in interfaces..."
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            {suggestedTopics.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {suggestedTopics.slice(0, 6).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => appendSuggestion(t)}
                    className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                  >
                    + {t}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Challenges */}
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Challenges &amp; Blockers <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              rows={2}
              value={challenges}
              onChange={(e) => setChallenges(e.target.value)}
              placeholder="Any confusing concept, bug, or question where you got stuck..."
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {/* Next Steps */}
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
              Next Steps <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={2}
              required
              value={nextSteps}
              onChange={(e) => setNextSteps(e.target.value)}
              placeholder={
                cadence === 'DAILY'
                  ? 'e.g. Review Collections chapter and pass the topic MCQ test tomorrow.'
                  : 'e.g. Complete Intermediate Java modules and solve 10 coding questions.'
              }
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {/* Confidence Rating */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Confidence Level
              </label>
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                {confidenceLevel}/5 · {CONFIDENCE_LABELS[confidenceLevel - 1]}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setConfidenceLevel(lvl)}
                  className={`rounded-lg border py-1.5 text-xs font-bold transition ${
                    confidenceLevel === lvl
                      ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          {formError && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#04AA6D] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#059862] disabled:opacity-60"
          >
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            {editingId ? 'Save Changes' : `Submit ${cadence === 'DAILY' ? 'Daily' : 'Weekly'} Update`}
          </button>
        </form>

        {/* Submission History */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h3 className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white">
                <NotebookPen size={17} className="text-emerald-600" /> Submission History
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {filtered.length} update{filtered.length === 1 ? '' : 's'} shown
              </p>
            </div>

            <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { id: 'ALL', label: `All (${stats.total})` },
                  { id: 'DAILY', label: `Daily (${stats.daily})` },
                  { id: 'WEEKLY', label: `Weekly (${stats.weekly})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    filter === f.id
                      ? 'bg-white text-emerald-700 shadow-sm dark:bg-slate-700 dark:text-emerald-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              <Loader2 size={16} className="animate-spin text-emerald-600" /> Loading submission history…
            </div>
          ) : loadError ? (
            <div className="rounded-2xl border border-rose-200 bg-white p-6 text-center text-sm text-rose-700 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-300">
              <p>{loadError}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="mt-3 rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-bold hover:bg-rose-50 dark:border-rose-800"
              >
                Retry
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
              <Sparkles size={28} className="mx-auto text-emerald-600" />
              <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                {items.length === 0 ? 'No learning updates submitted yet' : 'No updates match this filter'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Use the form on the left to log your first daily or weekly training update.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((item) => (
                <article
                  key={item.id}
                  className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider ${
                            item.cadence === 'DAILY'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300'
                          }`}
                        >
                          {item.cadence}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-800 dark:text-slate-100">
                          <Calendar size={12} className="text-slate-400" />
                          {formatPeriodLabel(item.cadence, item.periodDate)}
                        </span>
                        {item.hoursSpent != null && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            <Clock size={11} /> {item.hoursSpent}h
                          </span>
                        )}
                        {item.confidenceLevel != null && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            Confidence {item.confidenceLevel}/5
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Submitted {formatTimestamp(item.createdAt)}
                        {item.updatedAt && item.updatedAt !== item.createdAt ? ' · edited' : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        <Edit3 size={12} /> Edit
                      </button>
                      {confirmDeleteId === item.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingId === item.id}
                            onClick={() => void handleDelete(item.id)}
                            className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                          >
                            {deletingId === item.id ? 'Deleting…' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-500"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          aria-label="Delete update"
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 transition hover:border-rose-300 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Structured Body */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/70 sm:col-span-2">
                      <p className="mb-1 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 size={12} /> Topics Covered
                      </p>
                      <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                        {item.topicsCovered}
                      </p>
                    </div>

                    {item.challenges && (
                      <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/25">
                        <p className="mb-1 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                          <AlertTriangle size={12} /> Challenges
                        </p>
                        <p className="whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                          {item.challenges}
                        </p>
                      </div>
                    )}

                    <div
                      className={`rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/25 ${
                        item.challenges ? '' : 'sm:col-span-2'
                      }`}
                    >
                      <p className="mb-1 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                        <ArrowRight size={12} /> Next Steps
                      </p>
                      <p className="whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                        {item.nextSteps}
                      </p>
                    </div>
                  </div>

                  {/* Admin / Mentor Review Note */}
                  {item.reviewerNote && (
                    <div className="rounded-xl border-l-4 border-indigo-500 bg-indigo-50/60 p-3.5 dark:bg-indigo-950/30">
                      <p className="mb-1 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-indigo-800 dark:text-indigo-300">
                        <MessageSquareText size={12} /> Mentor / Admin Feedback
                        {item.reviewedBy ? ` · ${item.reviewedBy}` : ''}
                      </p>
                      <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                        {item.reviewerNote}
                      </p>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function SummaryTile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">
        {value}
      </p>
      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{sub}</p>
    </div>
  );
}
