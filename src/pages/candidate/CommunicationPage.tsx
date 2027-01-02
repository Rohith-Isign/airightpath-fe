import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Flame,
  GraduationCap,
  Headphones,
  Loader2,
  Mic,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { BackBar } from '@/components/learning/BackBar';
import { ExerciseResult, ExerciseRunner } from '@/components/communication/CommExercise';
import { ListeningGamePanel } from '@/components/communication/ListeningGamePanel';
import { SpeakingGamePanel } from '@/components/communication/SpeakingGamePanel';
import { SPEAKING_PROMPTS } from '@/components/communication/speakingGameData';
import { GRAMMAR_TOPICS } from '@/components/communication/grammarData';
import { scoreTone } from '@/utils/comm-score';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import { useCachedLoad } from '@/hooks/useCachedLoad';
import { learningService } from '@/services/learning.service';
import type {
  CommAttempt,
  CommAttemptSummary,
  CommLevel,
  CommSkill,
  CommSubmit,
  CommunicationHome,
} from '@/types/communication.types';
import { COMM_LEVEL_LABEL } from '@/types/communication.types';

type TabKey = 'progress' | 'listening' | 'speaking' | 'assessments' | 'exams';

interface TabDef {
  key: TabKey;
  label: string;
  skill?: CommSkill;
  icon: React.ReactNode;
  /** Accent used for the tab underline, icon tile and hero. */
  accent: string;
  hero: string;
  blurb: string;
}

const TABS: TabDef[] = [
  {
    key: 'progress',
    label: 'Progress',
    icon: <TrendingUp size={18} />,
    accent: 'text-[var(--primary)] border-[var(--primary)]',
    hero: 'from-emerald-500 to-emerald-700',
    blurb: 'Your level in every skill and what to practise next.',
  },
  {
    key: 'speaking',
    label: 'Speaking',
    skill: 'SPEAKING',
    icon: <Mic size={18} />,
    accent: 'text-[var(--primary)] border-[var(--primary)]',
    hero: 'from-emerald-500 to-emerald-700',
    blurb:
      'Read displayed sentences aloud and summarize given topics in your own words with pace, filler, and voice replay feedback.',
  },
  {
    key: 'listening',
    label: 'Listening',
    skill: 'LISTENING',
    icon: <Headphones size={18} />,
    accent: 'text-[var(--primary)] border-[var(--primary)]',
    hero: 'from-emerald-500 to-emerald-700',
    blurb:
      'Listen to fresh, unpredictable 1.5–3 minute audio clips and test comprehension with True/False and MCQ questions.',
  },
  {
    key: 'assessments',
    label: 'Assessments',
    skill: 'ASSESSMENT',
    icon: <ClipboardCheck size={18} />,
    accent: 'text-[var(--primary)] border-[var(--primary)]',
    hero: 'from-emerald-500 to-emerald-700',
    blurb: 'Quick 10-question checks of grammar, vocabulary, error spotting and verbal ability.',
  },
  {
    key: 'exams',
    label: 'Exams',
    skill: 'EXAM',
    icon: <GraduationCap size={18} />,
    accent: 'text-[var(--primary)] border-[var(--primary)]',
    hero: 'from-emerald-500 to-emerald-700',
    blurb: 'A full LSRW exam: listening, reading, grammar, writing and speaking — with a CEFR result.',
  },
];

const HIDDEN_SKILLS: ReadonlySet<CommSkill> = new Set(['READING', 'WRITING']);

const SKILL_TAB: Partial<Record<CommSkill, TabKey>> = {
  LISTENING: 'listening',
  SPEAKING: 'speaking',
  ASSESSMENT: 'assessments',
  EXAM: 'exams',
};

const LEVELS: CommLevel[] = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'];

/** Suggested level from a CEFR band: A1/A2 → beginner, B1/B2 → intermediate, C → advanced. */
function levelFor(cefr: string | null | undefined): CommLevel {
  if (!cefr) return 'BEGINNER';
  if (cefr.startsWith('C')) return 'ADVANCED';
  if (cefr.startsWith('B')) return 'INTERMEDIATE';
  return 'BEGINNER';
}

function errorText(e: unknown) {
  return e instanceof Error ? e.message : 'Something went wrong. Please try again.';
}

/**
 * Learn → Communication skills: a separate module with Progress, Speaking,
 * Listening, Assessments and Exams. Every exercise is freshly
 * written by the AI at the chosen level and graded on the CEFR scale.
 */
export function CommunicationPage({ embedded = false }: { embedded?: boolean }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tabKey = (TABS.find((t) => t.key === params.get('tab'))?.key ?? 'progress') as TabKey;
  const attemptId = params.get('attempt');
  const tab = TABS.find((t) => t.key === tabKey)!;
  const { data: home, error, reload } = useCachedLoad('comm:home', learningService.communication.getHome);

  // Preserve jobPrefix (and section when embedded) across Communication tabs so
  // returning to AI Professor or Career keeps the selected job intact.
  const currentJobPrefix = params.get('jobPrefix');
  const base: Record<string, string> = {};
  if (embedded) base.section = 'communication';
  if (currentJobPrefix) base.jobPrefix = currentJobPrefix;
  const openTab = (key: TabKey) => setParams(key === 'progress' ? base : { ...base, tab: key });
  const openAttempt = (id: string, key: TabKey = tabKey) => setParams({ ...base, tab: key, attempt: id });

  return (
    <div className={embedded ? 'mx-auto w-full max-w-[1360px] space-y-5 pb-24' : 'mx-auto max-w-6xl space-y-6 p-4 pb-24 sm:p-6'}>
      {(!embedded || attemptId || tabKey !== 'progress') && (
        <BackBar
          label={attemptId ? `Back to ${tab.label}` : embedded ? 'Back to Communication' : 'Back to Learning'}
          onBack={() =>
            attemptId ? openTab(tabKey) : embedded ? openTab('progress') : navigate(ROUTES.CANDIDATE.LEARN)
          }
          trail={[
            ...(embedded ? [] : [{ label: 'Learning', onClick: () => navigate(ROUTES.CANDIDATE.LEARN) }]),
            {
              label: 'Communication skills',
              onClick: attemptId || tabKey !== 'progress' ? () => openTab('progress') : undefined,
            },
            ...(tabKey !== 'progress'
              ? [{ label: tab.label, onClick: attemptId ? () => openTab(tabKey) : undefined }]
              : []),
            ...(attemptId ? [{ label: 'Exercise' }] : []),
          ]}
        />
      )}

      <header className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-5">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-[var(--text)]">Communication Skills</h1>
            <p className="mt-0.5 text-sm text-[var(--textSecondary)]">
              Practice Speaking &amp; Listening with AI feedback for interviews and work.
            </p>
          </div>
          {home && (
            <div className="flex flex-wrap items-center gap-2.5 text-sm">
              <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2">
                <Trophy size={15} className="text-amber-500" />
                <div>
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--textTertiary)]">
                    CEFR Level
                  </span>
                  <span className="text-sm font-bold leading-none text-[var(--text)]">
                    {home.overallCefr ?? 'Not rated'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2">
                <Flame size={15} className="text-orange-500" />
                <div>
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--textTertiary)]">
                    Active Days
                  </span>
                  <span className="text-sm font-bold leading-none text-[var(--text)]">
                    {home.practiceDays} / 7 days
                  </span>
                </div>
              </div>
              <div className="flex min-w-[144px] flex-col gap-1 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold uppercase tracking-wide text-[var(--textTertiary)]">Today</span>
                  <span className="font-bold text-[var(--text)]">
                    {home.todayCount}/{home.dailyLimit}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
                  <div
                    className="h-full rounded-full bg-[var(--primary)] transition-all"
                    style={{
                      width: `${Math.min(100, home.dailyLimit ? (home.todayCount / home.dailyLimit) * 100 : 0)}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
        <nav
          className="flex items-center gap-0.5 overflow-x-auto border-t border-[var(--border)] bg-[var(--background)]/40 px-3"
          aria-label="Communication sections"
        >
          {TABS.map((t) => {
            const active = t.key === tabKey;
            const showDivider = t.key === 'assessments';
            return (
              <div key={t.key} className="flex shrink-0 items-center">
                {showDivider && <span className="mx-1.5 h-5 w-px bg-[var(--border)]" aria-hidden />}
                <button
                  type="button"
                  onClick={() => openTab(t.key)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-3 text-sm font-semibold transition ${
                    active
                      ? 'border-[var(--primary)] text-[var(--primary)]'
                      : 'border-transparent text-[var(--textSecondary)] hover:text-[var(--text)]'
                  }`}
                >
                  <span className={active ? 'text-[var(--primary)]' : 'opacity-75'}>{t.icon}</span>
                  <span>{t.label}</span>
                </button>
              </div>
            );
          })}
        </nav>
      </header>

      {!!error && !home && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--error)]/40 bg-[var(--error)]/10 p-4 text-[var(--error)]">
          <AlertTriangle size={18} />
          <span className="flex-1">{errorText(error)}</span>
          <Button variant="outline" size="sm" onClick={() => void reload()}>
            Try again
          </Button>
        </div>
      )}
      {!home && !error && (
        <div className="flex items-center justify-center gap-2 py-16 text-[var(--textSecondary)]">
          <Loader2 className="animate-spin" size={20} /> Loading communication skills…
        </div>
      )}

      {home &&
        (attemptId ? (
          <AttemptView id={attemptId} tab={tab} onAnother={() => openTab(tabKey)} onChanged={() => void reload()} />
        ) : tabKey === 'progress' ? (
          <ProgressTab
            home={home}
            onOpenTab={openTab}
            onOpenGrammar={() =>
              setParams(currentJobPrefix ? { section: 'grammar', jobPrefix: currentJobPrefix } : { section: 'grammar' })
            }
            onOpenAttempt={(a) => openAttempt(a.id, SKILL_TAB[a.skill] ?? 'progress')}
          />
        ) : tabKey === 'speaking' ? (
          <SpeakingGamePanel initialLevel={levelFor(home.skills.find((s) => s.skill === 'SPEAKING')?.cefr)} />
        ) : tabKey === 'listening' ? (
          <ListeningGamePanel
            home={home}
            initialLevel={levelFor(home.skills.find((s) => s.skill === 'LISTENING')?.cefr)}
            onChanged={() => void reload()}
          />
        ) : (
          <SkillTab
            key={tab.key}
            tab={tab}
            home={home}
            onOpenAttempt={(id) => openAttempt(id)}
            onChanged={() => void reload()}
          />
        ))}
    </div>
  );
}

// ── Progress ────────────────────────────────────────────────────────────

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 120;
  const h = 32;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - (v / 100) * h}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-8 w-28" aria-hidden>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
}

function readLocalCounts() {
  if (typeof window === 'undefined') {
    return { speakingCleared: 0, speakingPoints: 0, speakingStreak: 0, grammarMastered: 0, grammarPoints: 0 };
  }
  try {
    const rawSpeak = window.localStorage.getItem('rightpath:speaking-game:v2');
    const speak = rawSpeak
      ? (JSON.parse(rawSpeak) as { points?: number; streak?: number; completedPromptIds?: string[] })
      : {};
    const rawGram = window.localStorage.getItem('rightpath:grammar-studio:v1');
    const gram = rawGram
      ? (JSON.parse(rawGram) as { points?: number; masteredTopicIds?: string[] })
      : {};
    return {
      speakingCleared: Array.isArray(speak.completedPromptIds) ? speak.completedPromptIds.length : 0,
      speakingPoints: typeof speak.points === 'number' ? speak.points : 0,
      speakingStreak: typeof speak.streak === 'number' ? speak.streak : 0,
      grammarMastered: Array.isArray(gram.masteredTopicIds) ? gram.masteredTopicIds.length : 0,
      grammarPoints: typeof gram.points === 'number' ? gram.points : 0,
    };
  } catch {
    return { speakingCleared: 0, speakingPoints: 0, speakingStreak: 0, grammarMastered: 0, grammarPoints: 0 };
  }
}

function ProgressTab({
  home,
  onOpenTab,
  onOpenGrammar,
  onOpenAttempt,
}: {
  home: CommunicationHome;
  onOpenTab: (k: TabKey) => void;
  onOpenGrammar: () => void;
  onOpenAttempt: (a: CommAttemptSummary) => void;
}) {
  const localBase = readLocalCounts();
  const [dbGrammar, setDbGrammar] = useState<{ mastered: number; points: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    learningService
      .getGrammarProgress()
      .then((g) => {
        if (!cancelled) {
          setDbGrammar({
            mastered: g.masteredTopicIds?.length ?? 0,
            points: g.points ?? 0,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const local = {
    ...localBase,
    grammarMastered: dbGrammar ? dbGrammar.mastered : localBase.grammarMastered,
    grammarPoints: dbGrammar ? dbGrammar.points : localBase.grammarPoints,
  };
  const focusTab =
    TABS.find((t) => t.key === SKILL_TAB[home.focusSkill]) ?? TABS.find((t) => t.key === 'speaking')!;
  const focusIsHidden = HIDDEN_SKILLS.has(home.focusSkill);
  const speakingTotal = SPEAKING_PROMPTS.length;
  const grammarTotal = GRAMMAR_TOPICS.length;
  const speakingProgress = home.skills.find((s) => s.skill === 'SPEAKING');
  const listeningProgress = home.skills.find((s) => s.skill === 'LISTENING');
  const visibleRecent = home.recent.filter((a) => !HIDDEN_SKILLS.has(a.skill) && Boolean(SKILL_TAB[a.skill]));
  const checkTabs = TABS.filter((t) => t.key === 'assessments' || t.key === 'exams');
  const taskCountFor = (skill?: CommSkill) =>
    skill ? home.catalog.filter((c) => c.skill === skill).length : 0;

  const speakingPct = speakingTotal ? Math.round((local.speakingCleared / speakingTotal) * 100) : 0;
  const grammarPct = grammarTotal ? Math.round((local.grammarMastered / grammarTotal) * 100) : 0;
  const listeningPct =
    listeningProgress?.averageScore != null ? Math.min(100, Math.max(0, listeningProgress.averageScore)) : 0;

  const cefrBandKey = home.overallCefr
    ? home.overallCefr.startsWith('C')
      ? 'C'
      : home.overallCefr.startsWith('B')
        ? 'B'
        : 'A'
    : null;

  return (
    <div className="space-y-6">
      {/* Recommended Next Step Hero */}
      <section className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50 via-[var(--surface)] to-[var(--surface)] p-5 text-[var(--text)] shadow-sm dark:border-[var(--border)] dark:from-emerald-950/30 sm:p-6">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl bg-[var(--primary)]/10 ring-4 ring-[var(--primary)]/15">
            <span className="text-2xl font-black text-[var(--primary)]">{home.overallCefr ?? 'Start'}</span>
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
              {home.overallScore != null ? `${home.overallScore}/100` : 'Level 1'}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
              <Target size={14} /> Recommended Next Step
            </p>
            <p className="mt-1 text-lg font-bold leading-snug text-[var(--text)]">
              {focusIsHidden ? focusTab.blurb : home.focusMessage}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[var(--textSecondary)]">
              <span className="inline-flex items-center gap-1.5">
                <CalendarCheck size={14} className="text-[var(--primary)]" />
                Active {home.practiceDays} of last 7 days
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Trophy size={14} className="text-amber-500" />
                {local.speakingPoints + local.grammarPoints} studio points earned
              </span>
            </div>
          </div>
          <Button size="md" rightIcon={<ArrowRight size={16} />} onClick={() => onOpenTab(focusTab.key)}>
            Start {focusTab.label}
          </Button>
        </div>
      </section>

      {/* At-a-glance 3-pillar summary strip */}
      <section className="grid gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onOpenTab('speaking')}
          className="flex items-center gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left shadow-sm transition hover:border-[var(--primary)]/50 hover:shadow-md"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Mic size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--textTertiary)]">Speaking</p>
            <p className="text-lg font-black text-[var(--text)]">
              {local.speakingCleared} <span className="text-xs font-medium text-[var(--textSecondary)]">/ {speakingTotal} prompts</span>
            </p>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]/70">
              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${speakingPct}%` }} />
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenTab('listening')}
          className="flex items-center gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left shadow-sm transition hover:border-[var(--primary)]/50 hover:shadow-md"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Headphones size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--textTertiary)]">Listening</p>
            <p className="text-lg font-black text-[var(--text)]">
              {listeningProgress?.attempts ?? 0}{' '}
              <span className="text-xs font-medium text-[var(--textSecondary)]">
                clips{listeningProgress?.cefr ? ` · ${listeningProgress.cefr}` : ' done'}
              </span>
            </p>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]/70">
              <div className="h-full rounded-full bg-sky-500 transition-all" style={{ width: `${listeningPct}%` }} />
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenGrammar}
          className="flex items-center gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left shadow-sm transition hover:border-[var(--primary)]/50 hover:shadow-md"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
            <BookOpen size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--textTertiary)]">Grammar</p>
            <p className="text-lg font-black text-[var(--text)]">
              {local.grammarMastered}{' '}
              <span className="text-xs font-medium text-[var(--textSecondary)]">/ {grammarTotal} mastered</span>
            </p>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]/70">
              <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${grammarPct}%` }} />
            </div>
          </div>
        </button>
      </section>

      {/* Core Skills Practice Cards */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
            Core Skills Practice
          </h2>
          <span className="text-xs text-[var(--textTertiary)]">Interactive studios with instant feedback</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {/* Speaking Studio Card */}
          <button
            type="button"
            onClick={() => onOpenTab('speaking')}
            className={`group flex h-full flex-col rounded-2xl border bg-[var(--surface)] p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
              home.focusSkill === 'SPEAKING'
                ? 'border-[var(--primary)]/70 ring-1 ring-[var(--primary)]/15'
                : 'border-[var(--border)] hover:border-[var(--primary)]/40'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]">
                  <Mic size={20} />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-base font-bold text-[var(--text)]">Speaking Studio</p>
                    {home.focusSkill === 'SPEAKING' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--primary)]/10 px-2 py-0.5 text-[11px] font-semibold text-[var(--primary)]">
                        <Sparkles size={11} /> Next
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--textTertiary)]">
                    {local.speakingCleared > 0
                      ? `${local.speakingCleared}/${speakingTotal} cleared · ${local.speakingPoints} pts · ${local.speakingStreak} streak`
                      : `${speakingTotal} prompts across Basic, Intermediate & Advanced`}
                  </p>
                </div>
              </div>
              <span className={`text-xl font-black ${scoreTone(speakingProgress?.averageScore ?? null)}`}>
                {speakingProgress?.cefr ?? `${speakingPct}%`}
              </span>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[var(--textSecondary)]">
              Read sentences aloud for clarity and summarize given topics in your own words — with pace, filler word, and voice replay coaching.
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {['Read Aloud', 'Summarize Topic', 'Pace & Fillers', 'Voice Replay'].map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--textSecondary)]"
                >
                  {tag}
                </span>
              ))}
            </div>

            <div className="mt-auto space-y-2.5 pt-4">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]/70">
                <div
                  className="h-full rounded-full bg-[var(--primary)] transition-all"
                  style={{ width: `${speakingPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--textTertiary)]">+1 pt per cleared prompt</span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
                  {local.speakingCleared > 0 ? 'Continue Speaking' : 'Start Speaking'}
                  <ArrowRight size={13} className="transition group-hover:translate-x-0.5" />
                </span>
              </div>
            </div>
          </button>

          {/* Listening Audio Studio Card */}
          <button
            type="button"
            onClick={() => onOpenTab('listening')}
            className={`group flex h-full flex-col rounded-2xl border bg-[var(--surface)] p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
              home.focusSkill === 'LISTENING'
                ? 'border-[var(--primary)]/70 ring-1 ring-[var(--primary)]/15'
                : 'border-[var(--border)] hover:border-[var(--primary)]/40'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]">
                  <Headphones size={20} />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-base font-bold text-[var(--text)]">Listening Audio Studio</p>
                    {home.focusSkill === 'LISTENING' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--primary)]/10 px-2 py-0.5 text-[11px] font-semibold text-[var(--primary)]">
                        <Sparkles size={11} /> Next
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--textTertiary)]">
                    {listeningProgress && listeningProgress.attempts > 0
                      ? `${listeningProgress.attempts} done · avg ${listeningProgress.averageScore}% · best ${listeningProgress.bestScore}%`
                      : 'Fresh unpredictable AI audio clips every session'}
                  </p>
                </div>
              </div>
              <span className={`text-xl font-black ${scoreTone(listeningProgress?.averageScore ?? null)}`}>
                {listeningProgress?.cefr ?? '—'}
              </span>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[var(--textSecondary)]">
              Listen to fresh 1.5–3 minute single-speaker audio clips covering real scenarios, then answer mixed True/False and MCQ questions.
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {['1.5–3 min Audio', 'Fresh Every Time', 'True / False', 'MCQs'].map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--textSecondary)]"
                >
                  {tag}
                </span>
              ))}
            </div>

            <div className="mt-auto space-y-2.5 pt-4">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]/70">
                <div
                  className="h-full rounded-full bg-[var(--primary)] transition-all"
                  style={{ width: `${listeningPct}%` }}
                />
              </div>
              <div className={`flex items-center justify-between ${scoreTone(listeningProgress?.averageScore ?? null)}`}>
                {listeningProgress && listeningProgress.trend.length >= 2 ? (
                  <Sparkline values={listeningProgress.trend} />
                ) : (
                  <span className="text-xs font-medium text-[var(--textTertiary)]">AI-graded on CEFR scale</span>
                )}
                <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
                  {listeningProgress && listeningProgress.attempts > 0 ? 'Continue Listening' : 'Start Listening'}
                  <ArrowRight size={13} className="transition group-hover:translate-x-0.5" />
                </span>
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Grammar + Assessments & Full Exams strip */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
          Learn Rules &amp; Test Your Progress
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={onOpenGrammar}
            className="group flex items-start gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[var(--primary)]/50 hover:shadow-md"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <BookOpen size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text)]">Grammar Studio</span>
                <span className="rounded-full bg-[var(--background)] px-2 py-0.5 text-[11px] font-medium text-[var(--textSecondary)]">
                  {local.grammarMastered}/{grammarTotal}
                </span>
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-[var(--textSecondary)]">
                Learn essential rules, mistakes to avoid, and take a 5-question topic test.
              </span>
              <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
                Open Grammar <ArrowRight size={13} className="transition group-hover:translate-x-0.5" />
              </span>
            </span>
          </button>

          {checkTabs.map((t) => {
            const count = taskCountFor(t.skill);
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => onOpenTab(t.key)}
                className="group flex items-start gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[var(--primary)]/50 hover:shadow-md"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]">
                  {t.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text)]">{t.label}</span>
                    {count > 0 && (
                      <span className="rounded-full bg-[var(--background)] px-2 py-0.5 text-[11px] font-medium text-[var(--textSecondary)]">
                        {count} {count === 1 ? 'format' : 'formats'}
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-[var(--textSecondary)]">{t.blurb}</span>
                  <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
                    Open {t.label} <ArrowRight size={13} className="transition group-hover:translate-x-0.5" />
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent practice + CEFR guide side by side */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm lg:col-span-7">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-semibold text-[var(--text)]">Recent Activity</h2>
            {visibleRecent.length > 0 && (
              <span className="text-xs text-[var(--textTertiary)]">{visibleRecent.length} latest</span>
            )}
          </div>
          {visibleRecent.length === 0 ? (
            <div className="space-y-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)]/50 p-5 text-center sm:text-left">
              <p className="text-sm text-[var(--textSecondary)]">
                No graded listening clips, assessments, or exams yet. Start your first quick session:
              </p>
              <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
                {(['speaking', 'listening'] as TabKey[]).map((key) => {
                  const t = TABS.find((x) => x.key === key)!;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onOpenTab(key)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                    >
                      {t.icon}
                      {t.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={onOpenGrammar}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                >
                  <BookOpen size={15} />
                  Grammar
                </button>
              </div>
            </div>
          ) : (
            <AttemptList attempts={visibleRecent} onOpen={onOpenAttempt} showSkill />
          )}
        </section>

        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm lg:col-span-5">
          <h2 className="mb-3 font-semibold text-[var(--text)]">Your CEFR Roadmap</h2>
          <div className="space-y-2.5 text-sm text-[var(--textSecondary)]">
            <div
              className={`flex items-start gap-3 rounded-xl border p-3 transition ${
                cefrBandKey === 'A'
                  ? 'border-amber-400/70 bg-amber-50 dark:bg-amber-950/30'
                  : 'border-transparent bg-[var(--background)]'
              }`}
            >
              <span className="shrink-0 rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                A1–A2
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-[var(--text)]">Basic Foundation</p>
                <p className="text-xs">Clear everyday sentences and familiar topics.</p>
              </div>
              {cefrBandKey === 'A' && <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-amber-600" />}
            </div>

            <div
              className={`flex items-start gap-3 rounded-xl border p-3 transition ${
                cefrBandKey === 'B'
                  ? 'border-emerald-400/70 bg-emerald-50 dark:bg-emerald-950/30'
                  : 'border-emerald-200/70 bg-emerald-50/40 dark:border-emerald-500/20 dark:bg-emerald-950/15'
              }`}
            >
              <span className="shrink-0 rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                B1–B2
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 font-semibold text-[var(--text)]">
                  Independent
                  <span className="rounded bg-[var(--primary)]/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--primary)]">
                    Interview Goal
                  </span>
                </p>
                <p className="text-xs">Confident answers in meetings &amp; interviews. Most IT roles target B2.</p>
              </div>
              {cefrBandKey === 'B' && <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" />}
            </div>

            <div
              className={`flex items-start gap-3 rounded-xl border p-3 transition ${
                cefrBandKey === 'C'
                  ? 'border-indigo-400/70 bg-indigo-50 dark:bg-indigo-950/30'
                  : 'border-transparent bg-[var(--background)]'
              }`}
            >
              <span className="shrink-0 rounded-md bg-indigo-500/15 px-2 py-0.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                C1–C2
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-[var(--text)]">Proficient &amp; Executive</p>
                <p className="text-xs">Fluent, structured, and persuasive communication.</p>
              </div>
              {cefrBandKey === 'C' && <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-indigo-600" />}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function AttemptList({
  attempts,
  onOpen,
  showSkill,
}: {
  attempts: CommAttemptSummary[];
  onOpen: (a: CommAttemptSummary) => void;
  showSkill?: boolean;
}) {
  return (
    <ul className="divide-y divide-[var(--border)]">
      {attempts.map((a) => (
        <li key={a.id}>
          <button
            type="button"
            onClick={() => onOpen(a)}
            className="flex w-full items-center gap-3 py-3 text-left hover:bg-[var(--background)]"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-[var(--text)]">{a.title}</span>
              <span className="text-xs text-[var(--textSecondary)]">
                {showSkill && `${TABS.find((t) => t.key === SKILL_TAB[a.skill])?.label ?? a.skill} · `}
                {COMM_LEVEL_LABEL[a.level]} · {new Date(a.createdAt).toLocaleDateString()}
              </span>
            </span>
            {a.status === 'SUBMITTED' ? (
              <span className={`text-sm font-bold ${scoreTone(a.score)}`}>
                {a.score} · {a.cefr}
              </span>
            ) : (
              <span className="rounded-full bg-[var(--warning)]/10 px-2 py-0.5 text-xs font-medium text-[var(--warning)]">
                Continue
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

// ── One skill ───────────────────────────────────────────────────────────

function SkillTab({
  tab,
  home,
  onOpenAttempt,
  onChanged,
}: {
  tab: TabDef;
  home: CommunicationHome;
  onOpenAttempt: (id: string) => void;
  onChanged: () => void;
}) {
  const skill = tab.skill!;
  const progress = home.skills.find((s) => s.skill === skill);
  const [level, setLevel] = useState<CommLevel>(() => levelFor(progress?.cefr));
  const [starting, setStarting] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const { data: history } = useCachedLoad(`comm:history:${skill}`, () => learningService.communication.history(skill));

  const tasks = home.catalog.filter((t) => t.skill === skill && t.levels.includes(level));
  const limitReached = home.todayCount >= home.dailyLimit;

  const start = async (taskType: string) => {
    setStarting(taskType);
    setStartError(null);
    try {
      const attempt = await learningService.communication.start(skill, level, taskType);
      onChanged();
      onOpenAttempt(attempt.id);
    } catch (e) {
      setStartError(errorText(e));
    } finally {
      setStarting(null);
    }
  };

  return (
    <div className="space-y-6">
      <section
        className={`rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 via-[var(--surface)] to-[var(--surface)] text-[var(--text)] dark:border-[var(--border)] dark:from-emerald-950/30 p-6 shadow-sm`}
      >
        <div className="flex flex-wrap items-center gap-5">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--primary)]/10">
            {tab.icon}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-bold">{tab.label}</h2>
            <p className="opacity-90">{tab.blurb}</p>
          </div>
          {progress && progress.attempts > 0 && (
            <div className="rounded-xl bg-[var(--primary)]/10 px-4 py-2 text-center">
              <p className="text-2xl font-black">{progress.cefr}</p>
              <p className="text-xs opacity-80">avg {progress.averageScore}</p>
            </div>
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
            Difficulty
          </span>
          <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--background)] p-1">
            {LEVELS.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLevel(l)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  l === level
                    ? 'bg-[var(--primary)] text-white shadow-sm'
                    : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                }`}
              >
                {COMM_LEVEL_LABEL[l]}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs text-[var(--textTertiary)]">
          {progress?.cefr && <span>Suggested from your {progress.cefr} level</span>}
          <span className="rounded-full bg-[var(--background)] px-2.5 py-1 font-medium text-[var(--textSecondary)]">
            {tasks.length} {tasks.length === 1 ? 'exercise' : 'exercises'}
          </span>
        </div>
      </div>

      {startError && (
        <p className="flex items-center gap-2 rounded-xl bg-[var(--error)]/10 p-3 text-sm text-[var(--error)]">
          <AlertTriangle size={16} /> {startError}
        </p>
      )}
      {limitReached && (
        <p className="rounded-xl bg-[var(--warning)]/10 p-3 text-sm text-[var(--warning)]">
          You have reached today’s limit of {home.dailyLimit} exercises. Review your past answers below — new exercises
          open tomorrow.
        </p>
      )}

      <section
        className={`grid gap-4 sm:grid-cols-2 ${
          tasks.length >= 3 && tasks.length !== 4 ? 'lg:grid-cols-3' : ''
        }`}
      >
        {tasks.map((t) => (
          <article
            key={t.key}
            className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm transition hover:border-[var(--primary)]/40 hover:shadow-md"
          >
            <h3 className="font-semibold text-[var(--text)]">{t.title}</h3>
            <p className="mt-1.5 flex-1 text-sm leading-relaxed text-[var(--textSecondary)]">{t.description}</p>
            <Button
              className="mt-4"
              onClick={() => void start(t.key)}
              disabled={!!starting || limitReached}
              isLoading={starting === t.key}
              rightIcon={starting === t.key ? undefined : <ArrowRight size={16} />}
            >
              {starting === t.key ? 'Preparing…' : 'Start'}
            </Button>
          </article>
        ))}
        {tasks.length === 0 && (
          <p className="text-sm text-[var(--textSecondary)]">No exercises at this level yet — try another level.</p>
        )}
      </section>
      {starting && (
        <p className="flex items-center gap-2 text-sm text-[var(--textSecondary)]">
          <Loader2 size={16} className="animate-spin" /> Writing a fresh exercise at your level — this can take up to a
          minute.
        </p>
      )}

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
        <h2 className="mb-3 font-semibold text-[var(--text)]">Your {tab.label.toLowerCase()} history</h2>
        {!history ? (
          <p className="text-sm text-[var(--textSecondary)]">Loading…</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-[var(--textSecondary)]">No attempts yet. Pick an exercise above to begin.</p>
        ) : (
          <AttemptList attempts={history} onOpen={(a) => onOpenAttempt(a.id)} />
        )}
      </section>
    </div>
  );
}

// ── One exercise ────────────────────────────────────────────────────────

function AttemptView({
  id,
  tab,
  onAnother,
  onChanged,
}: {
  id: string;
  tab: TabDef;
  onAnother: () => void;
  onChanged: () => void;
}) {
  const {
    data: attempt,
    error,
    reload,
    setData,
  } = useCachedLoad<CommAttempt>(`comm:attempt:${id}`, () => learningService.communication.getAttempt(id));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const submit = async (body: CommSubmit) => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const graded = await learningService.communication.submit(id, body);
      setData(graded);
      onChanged();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setSubmitError(errorText(e));
    } finally {
      setSubmitting(false);
    }
  };

  if (!attempt) {
    return error ? (
      <div className="flex items-center gap-3 rounded-2xl bg-[var(--error)]/10 p-4 text-[var(--error)]">
        <AlertTriangle size={18} /> <span className="flex-1">{errorText(error)}</span>
        <Button size="sm" variant="outline" onClick={() => void reload()}>
          Try again
        </Button>
      </div>
    ) : (
      <div className="flex items-center justify-center gap-2 py-16 text-[var(--textSecondary)]">
        <Loader2 className="animate-spin" size={20} /> Opening exercise…
      </div>
    );
  }

  const done = attempt.status === 'SUBMITTED';
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-[var(--textSecondary)]">
            {tab.label} · {COMM_LEVEL_LABEL[attempt.level]}
          </p>
          <h2 className="text-2xl font-bold text-[var(--text)]">{attempt.title}</h2>
        </div>
        {done && (
          <Button onClick={onAnother} rightIcon={<ArrowRight size={16} />}>
            Try another exercise
          </Button>
        )}
      </div>
      {submitError && (
        <p className="flex items-center gap-2 rounded-xl bg-[var(--error)]/10 p-3 text-sm text-[var(--error)]">
          <AlertTriangle size={16} /> {submitError}
        </p>
      )}
      {done ? (
        <ExerciseResult attempt={attempt} />
      ) : (
        <ExerciseRunner key={attempt.id} attempt={attempt} submitting={submitting} onSubmit={(b) => void submit(b)} />
      )}
    </div>
  );
}
