import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  GraduationCap,
  Headphones,
  Loader2,
  Mic,
  PenLine,
  Target,
  TrendingUp,
} from 'lucide-react';
import { BackBar } from '@/components/learning/BackBar';
import { ExerciseResult, ExerciseRunner } from '@/components/communication/CommExercise';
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
  CommSkillProgress,
  CommSubmit,
  CommunicationHome,
} from '@/types/communication.types';
import { COMM_LEVEL_LABEL } from '@/types/communication.types';

type TabKey = 'progress' | 'listening' | 'speaking' | 'reading' | 'writing' | 'assessments' | 'exams';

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
    key: 'listening',
    label: 'Listening',
    skill: 'LISTENING',
    icon: <Headphones size={18} />,
    accent: 'text-[var(--primary)] border-[var(--primary)]',
    hero: 'from-emerald-500 to-emerald-700',
    blurb: 'Hear real conversations — stand-ups, calls, interviews — and answer questions about them.',
  },
  {
    key: 'speaking',
    label: 'Speaking',
    skill: 'SPEAKING',
    icon: <Mic size={18} />,
    accent: 'text-[var(--primary)] border-[var(--primary)]',
    hero: 'from-emerald-500 to-emerald-700',
    blurb:
      'Answer out loud. Get scored on fluency, grammar, vocabulary and pace, with a better version of your answer.',
  },
  {
    key: 'reading',
    label: 'Reading',
    skill: 'READING',
    icon: <BookOpen size={18} />,
    accent: 'text-[var(--primary)] border-[var(--primary)]',
    hero: 'from-emerald-500 to-emerald-700',
    blurb: 'Read emails, notices and articles; check understanding and your reading speed.',
  },
  {
    key: 'writing',
    label: 'Writing',
    skill: 'WRITING',
    icon: <PenLine size={18} />,
    accent: 'text-[var(--primary)] border-[var(--primary)]',
    hero: 'from-emerald-500 to-emerald-700',
    blurb: 'Write professional emails and answers; get corrections for grammar, tone and structure.',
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

const SKILL_TAB: Record<CommSkill, TabKey> = {
  LISTENING: 'listening',
  SPEAKING: 'speaking',
  READING: 'reading',
  WRITING: 'writing',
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
 * Learn → Communication skills: a separate module with Progress, Listening,
 * Speaking, Reading, Writing, Assessments and Exams. Every exercise is freshly
 * written by the AI at the chosen level and graded on the CEFR scale.
 */
export function CommunicationPage({ embedded = false }: { embedded?: boolean }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tabKey = (TABS.find((t) => t.key === params.get('tab'))?.key ?? 'progress') as TabKey;
  const attemptId = params.get('attempt');
  const tab = TABS.find((t) => t.key === tabKey)!;
  const { data: home, error, reload } = useCachedLoad('comm:home', learningService.communication.getHome);

  // Inside Learn the section stays in the address, so tabs and exercises keep the Communication section open.
  const base: Record<string, string> = embedded ? { section: 'communication' } : {};
  const openTab = (key: TabKey) => setParams(key === 'progress' ? base : { ...base, tab: key });
  const openAttempt = (id: string, key: TabKey = tabKey) => setParams({ ...base, tab: key, attempt: id });

  return (
    <div className={embedded ? 'space-y-6' : 'mx-auto max-w-6xl space-y-6 p-4 sm:p-6'}>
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
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 pt-5">
          <div>
            <h1 className="text-xl font-extrabold tracking-[0.18em] text-[var(--text)]">COMMUNICATION SKILLS</h1>
            <p className="text-sm text-[var(--textSecondary)]">
              Listening · Speaking · Reading · Writing — for interviews and work
            </p>
          </div>
          {home && (
            <div className="flex items-center gap-4 text-sm">
              <div className="text-right">
                <p className="text-[var(--textSecondary)]">Overall level</p>
                <p className="text-lg font-bold text-[var(--text)]">{home.overallCefr ?? '—'}</p>
              </div>
              <div className="text-right">
                <p className="text-[var(--textSecondary)]">Today</p>
                <p className="text-lg font-bold text-[var(--text)]">
                  {home.todayCount}/{home.dailyLimit}
                </p>
              </div>
            </div>
          )}
        </div>
        <nav
          className="mt-4 flex overflow-x-auto border-t border-[var(--border)] px-2"
          aria-label="Communication sections"
        >
          {TABS.map((t) => {
            const active = t.key === tabKey;
            const lsrw = ['listening', 'speaking', 'reading', 'writing'].includes(t.key);
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => openTab(t.key)}
                aria-current={active ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-2 border-b-[3px] px-4 py-3 text-sm font-semibold transition ${
                  active ? t.accent : 'border-transparent text-[var(--textSecondary)] hover:text-[var(--text)]'
                }`}
              >
                {lsrw ? (
                  <span className="text-base">
                    <span className={`text-lg font-black ${active ? '' : 'text-[var(--text)]'}`}>{t.label[0]}</span>
                    {t.label.slice(1)}
                  </span>
                ) : (
                  <>
                    {t.icon}
                    {t.label}
                  </>
                )}
              </button>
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
          <ProgressTab home={home} onOpenTab={openTab} onOpenAttempt={(a) => openAttempt(a.id, SKILL_TAB[a.skill])} />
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

function ProgressTab({
  home,
  onOpenTab,
  onOpenAttempt,
}: {
  home: CommunicationHome;
  onOpenTab: (k: TabKey) => void;
  onOpenAttempt: (a: CommAttemptSummary) => void;
}) {
  const focusTab = TABS.find((t) => t.key === SKILL_TAB[home.focusSkill])!;
  return (
    <div className="space-y-6">
      <section
        className={`rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 via-[var(--surface)] to-[var(--surface)] text-[var(--text)] dark:border-[var(--border)] dark:from-emerald-950/30 p-6 shadow-sm`}
      >
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex h-24 w-24 flex-col items-center justify-center rounded-full bg-[var(--primary)]/10 ring-4 ring-[var(--primary)]/20">
            <span className="text-3xl font-black">{home.overallCefr ?? 'New'}</span>
            <span className="text-[11px] uppercase tracking-wide opacity-80">
              {home.overallScore != null ? `${home.overallScore}/100` : 'start below'}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-medium uppercase tracking-wide opacity-80">
              <Target size={15} /> Your next step
            </p>
            <p className="mt-1 text-lg font-semibold">{home.focusMessage}</p>
            <p className="mt-1 flex items-center gap-1.5 text-sm opacity-80">
              <CalendarCheck size={15} /> Practised on {home.practiceDays} of the last 7 days
            </p>
          </div>
          <Button
            variant="secondary"
            className=""
            rightIcon={<ArrowRight size={16} />}
            onClick={() => onOpenTab(focusTab.key)}
          >
            Practise {focusTab.label}
          </Button>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {home.skills.map((s) => (
          <SkillCard key={s.skill} progress={s} onOpen={() => onOpenTab(SKILL_TAB[s.skill])} />
        ))}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
        <h2 className="mb-3 font-semibold text-[var(--text)]">Recent practice</h2>
        {home.recent.length === 0 ? (
          <p className="text-sm text-[var(--textSecondary)]">
            Nothing yet. Start with a Speaking or Listening exercise — each takes 5–10 minutes.
          </p>
        ) : (
          <AttemptList attempts={home.recent} onOpen={onOpenAttempt} showSkill />
        )}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5 text-sm text-[var(--textSecondary)]">
        <p className="mb-2 font-semibold text-[var(--text)]">What the levels mean (CEFR)</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <p>
            <b className="text-[var(--text)]">A1–A2 · Basic</b> — simple everyday sentences.
          </p>
          <p>
            <b className="text-[var(--text)]">B1–B2 · Independent</b> — clear answers in meetings and interviews. Most
            IT jobs expect B2.
          </p>
          <p>
            <b className="text-[var(--text)]">C1–C2 · Proficient</b> — fluent, precise and persuasive.
          </p>
        </div>
      </section>
    </div>
  );
}

function SkillCard({ progress, onOpen }: { progress: CommSkillProgress; onOpen: () => void }) {
  const tab = TABS.find((t) => t.key === SKILL_TAB[progress.skill])!;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <span
          className={`flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]`}
        >
          {tab.icon}
        </span>
        <span className={`text-2xl font-black ${scoreTone(progress.averageScore)}`}>{progress.cefr ?? '—'}</span>
      </div>
      <p className="mt-3 font-semibold text-[var(--text)]">{progress.title}</p>
      <p className="text-sm text-[var(--textSecondary)]">
        {progress.attempts
          ? `${progress.attempts} done · average ${progress.averageScore} · best ${progress.bestScore}`
          : 'Not started yet'}
      </p>
      <div className={`mt-2 flex items-center justify-between ${scoreTone(progress.averageScore)}`}>
        <Sparkline values={progress.trend} />
        <span className="flex items-center gap-1 text-sm font-medium text-[var(--primary)] opacity-0 transition group-hover:opacity-100">
          Practise <ArrowRight size={14} />
        </span>
      </div>
    </button>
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
                {showSkill && `${TABS.find((t) => t.key === SKILL_TAB[a.skill])?.label} · `}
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

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-[var(--textSecondary)]">Level</span>
        {LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => setLevel(l)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              l === level
                ? 'bg-[var(--primary)] text-white shadow'
                : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--textSecondary)] hover:border-[var(--primary)]'
            }`}
          >
            {COMM_LEVEL_LABEL[l]}
          </button>
        ))}
        {progress?.cefr && (
          <span className="text-xs text-[var(--textTertiary)]">Suggested from your {progress.cefr} level</span>
        )}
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

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tasks.map((t) => (
          <article
            key={t.key}
            className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm"
          >
            <h3 className="font-semibold text-[var(--text)]">{t.title}</h3>
            <p className="mt-1 flex-1 text-sm text-[var(--textSecondary)]">{t.description}</p>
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
