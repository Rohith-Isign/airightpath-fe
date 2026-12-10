import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Briefcase, Loader2, Star, Target } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { BadgeIcon, BadgeRow, Bar, StreakCard } from '@/components/practice/PracticeWidgets';
import { SkillTutorial } from '@/components/learning/SkillTutorial';
import { ROUTES } from '@/config/routes';
import { prefetchCached, useCachedLoad } from '@/hooks/useCachedLoad';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { FocusView, PracticeHub, SkillTrack, SubjectCard } from '@/types/practice.types';

/** Skill map groups after "Core skills", in the order a fresher usually needs them. */
const TRACK_GROUPS: { track: SkillTrack; title: string; subtitle: string }[] = [
  { track: 'LANGUAGE', title: 'Programming languages', subtitle: 'Pick one main language and get strong in it.' },
  {
    track: 'FRONTEND',
    title: 'Frontend development',
    subtitle: 'Build what users see: pages, styling and React apps.',
  },
  { track: 'BACKEND', title: 'Backend & databases', subtitle: 'APIs, servers and storing data.' },
  { track: 'TOOLS', title: 'Tools & deployment', subtitle: 'Git, Linux, Docker and shipping your app.' },
  { track: 'INTERVIEW', title: 'Interview & communication', subtitle: 'Clear the HR and managerial rounds.' },
];

/**
 * The full-stack developer path, in study order. Each step opens the first of its
 * skills; alternatives (Node or Spring, SQL or MongoDB) are shown together.
 */
const FULL_STACK_PATH: { label: string; keys: string[] }[] = [
  { label: 'HTML & CSS', keys: ['web'] },
  { label: 'JavaScript', keys: ['javascript'] },
  { label: 'React', keys: ['react', 'typescript'] },
  { label: 'Node or Spring Boot', keys: ['node', 'spring'] },
  { label: 'SQL & MongoDB', keys: ['sql', 'mongodb'] },
  { label: 'Git', keys: ['git'] },
  { label: 'Deploy', keys: ['devops'] },
];

/**
 * Learn → Job-ready skills: everything a fresher needs to get hired, in one place.
 *
 * Business flow:
 * 1. "Improve this first": the one weakest area, with where it comes from: the
 *    candidate's released results, low accuracy in practice, or (a fresher with
 *    nothing yet) the first core skill to start. Other weak areas are listed.
 * 2. The skill map: every skill fresher hiring tests (aptitude, problem solving,
 *    a programming language, SQL, CS fundamentals, web), core skills first, each
 *    with why employers ask for it, progress, accuracy and a "needs work" flag.
 * 3. A skill opens as a W3Schools-style tutorial (see SkillTutorial): every chapter
 *    from Basic to Advanced, to read with runnable examples, then practise with
 *    the candidate's own MCQs and verified coding problems.
 * 4. Streak, badges and totals keep a weak student coming back daily.
 * The open skill and topic live in the URL (?section=skills&subject=java&ptopic=…).
 */
export function JobReadySkills() {
  const [params, setParams] = useSearchParams();
  const subjectKey = params.get('subject');
  // Cached: coming back to Learn shows the last map at once and refreshes it quietly.
  const { data: hub, error, reload } = useCachedLoad('practice:hub', learningService.practice.getHub);

  // Opened from the interview roadmap: the ← button returns there. Only in-app paths are accepted.
  const back = params.get('back');
  const backTo = back && back.startsWith('/candidate/') ? back : null;

  const openSubject = (key: string | null, topic?: string | null) => {
    // Progress changes while practising, so the map is refreshed whenever it is shown again.
    if (!key) void reload();
    const p = new URLSearchParams(params);
    p.set('section', 'skills');
    if (key) p.set('subject', key);
    else {
      p.delete('subject');
      p.delete('back');
    }
    if (topic) p.set('ptopic', topic);
    else p.delete('ptopic');
    setParams(p);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!hub && error) {
    return (
      <div className="rounded-lg border border-[var(--error)] p-4 text-sm text-[var(--error)]" role="alert">
        {error instanceof LearningServiceError ? error.message : 'Could not load your skills.'}{' '}
        <button type="button" className="underline" onClick={() => void reload()}>
          Retry
        </button>
      </div>
    );
  }
  if (!hub) {
    return (
      <div className="flex justify-center py-16" role="status" aria-label="Loading skills">
        <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  if (subjectKey) {
    return (
      <SkillTutorial
        subjects={hub.subjects}
        subjectKey={subjectKey}
        topicKey={params.get('ptopic')}
        onNavigate={(k, t) => openSubject(k, t)}
        onSkillMap={() => openSubject(null)}
        backTo={backTo}
      />
    );
  }
  return <SkillMap hub={hub} onOpen={openSubject} />;
}

// ── Skill map (overview) ────────────────────────────────────────────────────

function SkillMap({ hub, onOpen }: { hub: PracticeHub; onOpen: (subject: string, topic?: string | null) => void }) {
  const navigate = useNavigate();
  const [allBadges, setAllBadges] = useState(false);
  const { stats, streak, nextBadge, upNext, focus } = hub;
  const core = hub.subjects.filter((s) => s.essential);
  const more = hub.subjects.filter((s) => !s.essential);
  const coreDone = core.filter((s) => s.topicsMastered >= s.topics).length;

  return (
    <div className="space-y-6">
      <SkillGroup
        title="Core skills for freshers"
        subtitle="Tested by most companies. Finish these first."
        subjects={core}
        onOpen={onOpen}
      />

      {TRACK_GROUPS.map((g) => (
        <SkillGroup
          key={g.track}
          title={g.title}
          subtitle={g.subtitle}
          subjects={more.filter((s) => (s.track ?? 'LANGUAGE') === g.track)}
          onOpen={onOpen}
        />
      ))}

      <FullStackPath subjects={hub.subjects} onOpen={onOpen} />

      {focus && <FocusBanner focus={focus} onOpen={onOpen} />}

      <div>
        <h3 className="text-lg font-bold text-[var(--text)]">Your progress</h3>
        <p className="text-sm text-[var(--textSecondary)]">
          Practise a little every day to keep your streak and earn badges.
        </p>
      </div>
      <section className="flex flex-col gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 md:flex-row md:items-center">
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-[var(--text)]">
              {stats.solved} of {stats.questions} questions solved
            </span>
            <span className="font-bold text-[var(--text)]">{stats.percentSolved}%</span>
          </div>
          <Bar value={stats.percentSolved} className="mt-2 h-2" />
          <p className="mt-1 text-xs text-[var(--textSecondary)]">
            {coreDone}/{core.length} core skills complete
          </p>
        </div>
        {upNext && (
          <button
            type="button"
            onClick={() =>
              upNext.itemId
                ? navigate(ROUTES.CANDIDATE.practiceItem(upNext.itemId))
                : onOpen(upNext.subjectKey, upNext.topicKey)
            }
            className="flex items-center justify-between gap-3 rounded-xl bg-[#04AA6D] px-4 py-3 text-left text-white transition hover:bg-[#059862] md:w-80"
          >
            <span className="min-w-0">
              <span className="block text-xs text-white/80">
                {upNext.itemId ? 'Continue where you left off' : 'Up next'}
              </span>
              <span className="block truncate text-sm font-semibold">{upNext.itemTitle ?? upNext.topicTitle}</span>
            </span>
            <ArrowRight size={18} className="shrink-0" />
          </button>
        )}
      </section>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <StreakCard streak={streak} />
        <div className="space-y-3">
          {nextBadge && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex items-center gap-3">
                <BadgeIcon icon={nextBadge.icon} earned={false} />
                <div>
                  <p className="text-sm font-semibold text-[var(--text)]">Next badge: {nextBadge.title}</p>
                  <p className="text-xs text-[var(--textSecondary)]">
                    {nextBadge.current} of {nextBadge.target}
                  </p>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setAllBadges((v) => !v)}>
                {allBadges ? 'Hide' : 'All badges'}
              </Button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Tile label="MCQs correct" value={stats.mcqSolved} />
            <Tile label="Coding problems solved" value={stats.codingSolved} />
            <Tile label="Topics mastered" value={stats.topicsMastered} />
            <Tile label="Best streak (days)" value={streak.best} />
          </div>
        </div>
      </div>
      {(allBadges || !nextBadge) && (
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {hub.badges.map((b) => (
            <BadgeRow key={b.key} badge={b} />
          ))}
        </section>
      )}
    </div>
  );
}

/** "Improve this first", with where the evidence comes from. */
function FocusBanner({
  focus,
  onOpen,
}: {
  focus: FocusView;
  onOpen: (subject: string, topic?: string | null) => void;
}) {
  const start = focus.source === 'START';
  const tone = start
    ? 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 dark:border-emerald-900/50 dark:from-emerald-950/40 dark:to-teal-950/30'
    : 'border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 dark:border-amber-900/50 dark:from-amber-950/40 dark:to-orange-950/30';
  const source =
    focus.source === 'RESULTS'
      ? 'From your released results'
      : focus.source === 'PRACTICE'
        ? 'From your practice so far'
        : 'Where to begin';
  return (
    <section
      className={`flex flex-col gap-4 rounded-2xl border p-5 shadow-sm sm:flex-row sm:items-center ${tone}`}
      role="status"
    >
      <span
        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
          start
            ? 'bg-white text-emerald-600 shadow-sm dark:bg-emerald-900/50 dark:text-emerald-300'
            : 'bg-white text-amber-600 shadow-sm dark:bg-amber-900/50 dark:text-amber-300'
        }`}
      >
        {focus.source === 'START' ? <Target size={22} /> : <AlertTriangle size={22} />}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={`text-xs font-semibold uppercase tracking-wider ${start ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}
        >
          {source} · Improve this most
        </p>
        <p className="text-lg font-bold text-[var(--text)]">
          {focus.headline}
          {focus.score != null && focus.target != null && (
            <span className="ml-2 text-sm font-semibold text-[var(--error)]">
              {focus.score}% / {focus.target}%
            </span>
          )}
        </p>
        <p className="mt-1 text-sm text-[var(--textSecondary)]">{focus.message}</p>
        {focus.otherWeakAreas.length > 0 && (
          <p className="mt-2 text-xs text-[var(--textSecondary)]">
            <strong className="text-[var(--text)]">Also work on:</strong> {focus.otherWeakAreas.join(' · ')}
          </p>
        )}
      </div>
      {focus.subjectKey && (
        <Button rightIcon={<ArrowRight size={16} />} onClick={() => onOpen(focus.subjectKey!, focus.topicKey)}>
          {focus.source === 'START' ? 'Start now' : 'Improve now'}
        </Button>
      )}
    </section>
  );
}

/** Loads a skill's chapter list in the background (on hover), so opening it is instant. */
const warmSubject = (key: string) =>
  prefetchCached(`practice:subject:${key}`, () => learningService.practice.getSubject(key), 60_000);

/** "Become a full-stack developer": the path across skills, with progress on each step. */
function FullStackPath({ subjects, onOpen }: { subjects: SubjectCard[]; onOpen: (subject: string) => void }) {
  const byKey = new Map(subjects.map((s) => [s.key, s]));
  const steps = FULL_STACK_PATH.map((step) => {
    const list = step.keys.flatMap((k) => (byKey.has(k) ? [byKey.get(k)!] : []));
    const total = list.reduce((n, s) => n + s.topics, 0);
    const mastered = list.reduce((n, s) => n + s.topicsMastered, 0);
    return { ...step, list, percent: total ? Math.round((mastered * 100) / total) : 0 };
  }).filter((s) => s.list.length > 0);
  if (steps.length === 0) return null;
  return (
    <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div>
        <h3 className="text-lg font-bold text-[var(--text)]">Full-stack developer path</h3>
        <p className="text-sm text-[var(--textSecondary)]">
          The order to learn in for a full-stack role. Click a step to open its tutorial.
        </p>
      </div>
      <ol className="flex gap-2 overflow-x-auto pb-1">
        {steps.map((step, i) => (
          <li key={step.label} className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onOpen(step.list[0].key)}
              onMouseEnter={() => warmSubject(step.list[0].key)}
              className="w-36 rounded-xl border border-[var(--border)] p-3 text-left transition hover:border-[#04AA6D] hover:shadow-sm"
            >
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#04AA6D]">Step {i + 1}</span>
              <span className="block text-sm font-semibold text-[var(--text)]">{step.label}</span>
              <Bar value={step.percent} className="mt-2 h-1" />
              <span className="mt-1 block text-[11px] text-[var(--textSecondary)]">{step.percent}% mastered</span>
            </button>
            {i < steps.length - 1 && <ArrowRight size={16} className="shrink-0 text-[var(--textTertiary)]" />}
          </li>
        ))}
      </ol>
    </section>
  );
}

function SkillGroup({
  title,
  subtitle,
  subjects,
  onOpen,
}: {
  title: string;
  subtitle: string;
  subjects: SubjectCard[];
  onOpen: (subject: string) => void;
}) {
  if (subjects.length === 0) return null;
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-lg font-bold text-[var(--text)]">{title}</h3>
        <p className="text-sm text-[var(--textSecondary)]">{subtitle}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {subjects.map((s) => (
          <SkillCard key={s.key} subject={s} onOpen={() => onOpen(s.key)} />
        ))}
      </div>
    </section>
  );
}

function SkillCard({ subject: s, onOpen }: { subject: SubjectCard; onOpen: () => void }) {
  const complete = s.topicsMastered >= s.topics;
  return (
    <button
      type="button"
      onClick={onOpen}
      onMouseEnter={() => warmSubject(s.key)}
      onFocus={() => warmSubject(s.key)}
      className={`group flex flex-col gap-3 rounded-2xl border bg-[var(--surface)] p-5 text-left transition hover:-translate-y-0.5 hover:shadow-md ${
        s.weak ? 'border-amber-400' : 'border-[var(--border)] hover:border-[var(--primary)]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-lg font-bold text-[var(--text)]">{s.title}</span>
        <span className="flex flex-wrap justify-end gap-1">
          {s.weak && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
              Needs work
            </span>
          )}
          {s.recommended && !s.weak && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">
              <Star size={11} /> For you
            </span>
          )}
          {complete && (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
              Complete
            </span>
          )}
        </span>
      </div>
      <p className="flex gap-2 text-sm text-[var(--textSecondary)]">
        <Briefcase size={14} className="mt-0.5 shrink-0" /> {s.why}
      </p>
      <p className="text-xs text-[var(--textTertiary)]">
        {s.topicsMastered}/{s.topics} topics mastered · {s.coding ? 'MCQs + coding' : 'MCQs'}
        {s.accuracy != null && ` · ${s.accuracy}% correct`}
      </p>
      <Bar value={(s.topicsMastered * 100) / Math.max(1, s.topics)} className="h-1.5" />
      <span className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-[var(--primary)]">
        {s.questions > 0 ? 'Continue learning' : 'Start learning'}
        <ArrowRight size={14} className="transition group-hover:translate-x-0.5" />
      </span>
    </button>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <p className="text-2xl font-bold text-[var(--text)]">{value}</p>
      <p className="mt-1 text-xs text-[var(--textSecondary)]">{label}</p>
    </div>
  );
}
