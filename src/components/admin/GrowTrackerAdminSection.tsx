import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  ListChecks,
  Loader2,
  PauseCircle,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { GRAMMAR_TOPICS } from '@/components/communication/grammarData';
import { learningService } from '@/services/learning.service';
import type {
  AdminTopicProgress,
  GrammarProgressView,
  GrowTopicTracker,
} from '@/types/learning.types';

const STEP_LABELS = ['Core Idea', 'Example', 'Mistakes', 'Quick Check', 'Apply'];

function formatUpdatedAt(value?: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function shortId(id: string): string {
  return id.length > 18 ? `${id.slice(0, 8)}…${id.slice(-6)}` : id;
}

/**
 * Displays persisted Grow Course Tracker progress (5-step walkthrough, checked
 * objectives, personal session tasks, paused/done state) and Grammar Studio
 * mastery from the database for admin reviewers.
 */
export function GrowTrackerAdminSection({
  email,
  topics = [],
}: Readonly<{
  email: string;
  topics?: AdminTopicProgress[];
}>) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trackers, setTrackers] = useState<GrowTopicTracker[]>([]);
  const [grammar, setGrammar] = useState<GrammarProgressView | null>(null);
  const [expandedTopicId, setExpandedTopicId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      learningService.admin.getCandidateGrowTrackers(email),
      learningService.admin.getCandidateGrammarProgress(email),
    ])
      .then(([trackerRows, grammarRow]) => {
        if (cancelled) return;
        setTrackers(Array.isArray(trackerRows) ? trackerRows : []);
        setGrammar(grammarRow ?? null);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Could not load Grow coaching tracker or Grammar Studio progress.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [email]);

  const topicMap = useMemo(() => {
    const map = new Map<string, AdminTopicProgress>();
    for (const t of topics) map.set(t.topicId, t);
    return map;
  }, [topics]);

  const grammarTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of GRAMMAR_TOPICS) map.set(t.id, t.title);
    return map;
  }, []);

  const totalGrammarTopics = GRAMMAR_TOPICS.length;
  const masteredIds = useMemo(() => grammar?.masteredTopicIds ?? [], [grammar]);
  const readIds = useMemo(() => grammar?.readTopicIds ?? [], [grammar]);
  const bestScores = useMemo(() => grammar?.bestScoreByTopic ?? {}, [grammar]);
  const attemptedGrammarIds = useMemo(() => {
    const ids = new Set<string>([...masteredIds, ...readIds, ...Object.keys(bestScores)]);
    return Array.from(ids);
  }, [masteredIds, readIds, bestScores]);

  const hasAnyGrammar =
    (grammar?.points ?? 0) > 0 || (grammar?.streak ?? 0) > 0 || attemptedGrammarIds.length > 0;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Sparkles size={15} className="text-emerald-600" />
            Grow Coaching Tracker &amp; Grammar Studio
          </h3>
          <p className="text-xs text-[var(--textSecondary)]">
            Persisted 5-step AI Professor progress, checked objectives, personal session tasks, paused status, and Grammar mastery.
          </p>
        </div>
        {loading && (
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--textSecondary)]">
            <Loader2 size={13} className="animate-spin" /> Loading…
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          {error}
        </div>
      )}

      {!loading && !error && (
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Grammar Studio Summary */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <BookOpen size={14} className="text-emerald-600" />
                Grammar Studio
              </p>
              {grammar?.updatedAt && (
                <span className="text-[11px] text-slate-400">{formatUpdatedAt(grammar.updatedAt)}</span>
              )}
            </div>

            {!hasAnyGrammar ? (
              <p className="mt-3 text-xs text-[var(--textSecondary)]">
                No Grammar Studio progress synced yet.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-emerald-50/70 px-2.5 py-2 text-center dark:bg-emerald-950/30">
                    <p className="text-base font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {masteredIds.length}/{totalGrammarTopics}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Mastered</p>
                  </div>
                  <div className="rounded-xl bg-amber-50/80 px-2.5 py-2 text-center dark:bg-amber-950/30">
                    <p className="flex items-center justify-center gap-1 text-base font-extrabold tabular-nums text-amber-700 dark:text-amber-300">
                      <Trophy size={13} /> {grammar?.points ?? 0}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Points</p>
                  </div>
                  <div className="rounded-xl bg-orange-50/80 px-2.5 py-2 text-center dark:bg-orange-950/30">
                    <p className="flex items-center justify-center gap-1 text-base font-extrabold tabular-nums text-orange-700 dark:text-orange-300">
                      <Flame size={13} /> {grammar?.streak ?? 0}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Streak</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {attemptedGrammarIds.map((id) => {
                    const isMastered = masteredIds.includes(id);
                    const score = bestScores[id];
                    return (
                      <span
                        key={id}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          isMastered
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {isMastered && <CheckCircle2 size={11} />}
                        <span>{grammarTitleMap.get(id) ?? id}</span>
                        {score != null && <span className="tabular-nums opacity-75">· {score}%</span>}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Per-topic Grow Coaching Trackers */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <ListChecks size={14} className="text-emerald-600" />
                Topic Session Trackers ({trackers.length})
              </p>
            </div>

            {trackers.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--textSecondary)]">
                No AI Professor Grow tracker records saved for this candidate yet.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {trackers.map((tr) => {
                  const meta = topicMap.get(tr.topicId);
                  const stepsDone = tr.completedSteps ?? [];
                  const tasks = tr.personalTasks ?? [];
                  const doneTasks = tasks.filter((t) => t.done).length;
                  const isOpen = expandedTopicId === tr.topicId;

                  return (
                    <div
                      key={tr.topicId}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/50 transition dark:border-slate-800 dark:bg-slate-950/40"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedTopicId(isOpen ? null : tr.topicId)}
                        className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {isOpen ? (
                            <ChevronDown size={14} className="shrink-0 text-slate-400" />
                          ) : (
                            <ChevronRight size={14} className="shrink-0 text-slate-400" />
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                              {meta?.title ?? `Topic ${shortId(tr.topicId)}`}
                            </p>
                            <p className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                              {meta?.skillName && <span className="font-semibold text-emerald-700 dark:text-emerald-300">{meta.skillName}</span>}
                              <span className="inline-flex items-center gap-1">
                                <Clock size={10} /> {formatUpdatedAt(tr.updatedAt)}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700">
                            Steps {stepsDone.length}/5
                          </span>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                            Obj {tr.checkedObjectives.length}
                          </span>
                          {tasks.length > 0 && (
                            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                              Tasks {doneTasks}/{tasks.length}
                            </span>
                          )}
                          {tr.sessionPaused && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              <PauseCircle size={11} /> Paused
                            </span>
                          )}
                          {tr.allTasksDone && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              <CheckCircle2 size={11} /> All done
                            </span>
                          )}
                        </div>
                      </button>

                      {isOpen && (
                        <div className="space-y-3 border-t border-slate-200/70 px-3.5 py-3 dark:border-slate-800">
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              5-Step Walkthrough
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {STEP_LABELS.map((label, idx) => {
                                const stepNum = idx + 1;
                                const done = stepsDone.includes(stepNum);
                                return (
                                  <span
                                    key={label}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                                      done
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                                        : 'border-slate-200 bg-white text-slate-400 dark:border-slate-700 dark:bg-slate-900'
                                    }`}
                                  >
                                    {done ? <CheckCircle2 size={11} /> : <span className="h-2.5 w-2.5 rounded-full border border-current" />}
                                    {stepNum}. {label}
                                  </span>
                                );
                              })}
                            </div>
                          </div>

                          {tasks.length > 0 && (
                            <div>
                              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                Personal Session Tasks
                              </p>
                              <ul className="mt-1.5 space-y-1">
                                {tasks.map((task) => (
                                  <li
                                    key={task.id}
                                    className={`flex items-center gap-2 text-xs ${
                                      task.done ? 'text-slate-400 line-through' : 'text-slate-700 dark:text-slate-200'
                                    }`}
                                  >
                                    <CheckCircle2
                                      size={13}
                                      className={task.done ? 'shrink-0 text-emerald-600' : 'shrink-0 text-slate-300 dark:text-slate-600'}
                                    />
                                    <span>{task.text}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
