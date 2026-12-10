import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Briefcase,
  Code2,
  Flame,
  Loader2,
  Play,
  Star,
  Target,
  TrendingUp,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { BadgeIcon, BadgeRow, Bar, StreakCard } from '@/components/practice/PracticeWidgets';
import { SkillTutorial } from '@/components/learning/SkillTutorial';
import { ROUTES } from '@/config/routes';
import { prefetchCached, useCachedLoad } from '@/hooks/useCachedLoad';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { FocusView, PracticeHub, SubjectCard } from '@/types/practice.types';

/** What Learn offers, shown on the skill map so every feature is obvious at a glance. */
const FEATURES = [
  { icon: <BookOpen size={18} />, title: 'Read the chapter', text: 'Short lessons from Basic to Advanced.' },
  { icon: <Play size={18} />, title: 'Run the code', text: 'Every example runs. Edit it and try it yourself.' },
  { icon: <Code2 size={18} />, title: 'Practise', text: 'MCQs and real coding problems after each chapter.' },
  { icon: <TrendingUp size={18} />, title: 'See where to improve', text: 'Your weakest area, streaks and badges.' },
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
      <section className="overflow-hidden rounded-3xl bg-[#282A35] text-white">
        <div className="grid grid-cols-1 gap-6 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#04AA6D]">Learn with RightPath</p>
            <h2 className="mt-2 text-2xl font-bold sm:text-3xl">Get job-ready, one skill at a time</h2>
            <p className="mt-2 max-w-2xl text-sm text-white/70">
              Companies hire freshers through an aptitude test, a coding round, technical interviews and an HR round.
              Learn each skill they test here, the way you would on a tutorial site, then prove it with practice.
            </p>
            <ol className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {FEATURES.map((f, i) => (
                <li key={f.title} className="rounded-2xl bg-white/[0.07] p-3">
                  <span className="flex items-center gap-2 text-[#04AA6D]">
                    {f.icon}
                    <span className="text-xs font-semibold text-white/60">Step {i + 1}</span>
                  </span>
                  <p className="mt-2 text-sm font-semibold">{f.title}</p>
                  <p className="mt-0.5 text-xs text-white/60">{f.text}</p>
                </li>
              ))}
            </ol>
          </div>
          <div className="flex flex-col gap-3 rounded-2xl bg-white/[0.07] p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
                <Flame size={22} />
              </span>
              <div>
                <p className="text-xl font-bold">
                  {streak.current} day{streak.current === 1 ? '' : 's'}
                </p>
                <p className="text-xs text-white/60">{streak.current > 0 ? 'Learning streak' : 'Solve one question to start a streak'}</p>
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs text-white/70">
                <span>
                  {stats.solved}/{stats.questions} questions solved
                </span>
                <span>{stats.percentSolved}%</span>
              </div>
              <Bar value={stats.percentSolved} className="mt-1 h-1.5" />
              <p className="mt-1 text-xs text-white/60">
                {coreDone}/{core.length} core skills complete
              </p>
            </div>
            {upNext && (
              <button
                type="button"
                onClick={() =>
                  upNext.itemId ? navigate(ROUTES.CANDIDATE.practiceItem(upNext.itemId)) : onOpen(upNext.subjectKey, upNext.topicKey)
                }
                className="mt-auto flex items-center justify-between gap-2 rounded-xl bg-[#04AA6D] px-4 py-3 text-left transition hover:bg-[#059862]"
              >
                <span className="min-w-0">
                  <span className="block text-xs text-white/80">{upNext.itemId ? 'Continue where you left off' : 'Up next'}</span>
                  <span className="block truncate text-sm font-semibold">{upNext.itemTitle ?? upNext.topicTitle}</span>
                </span>
                <ArrowRight size={18} className="shrink-0" />
              </button>
            )}
          </div>
        </div>
      </section>

      {focus && <FocusBanner focus={focus} onOpen={onOpen} />}

      <SkillGroup
        title="Core skills for freshers"
        subtitle="Tested by most companies. Finish these first."
        subjects={core}
        onOpen={onOpen}
      />
      <SkillGroup
        title="Role-specific skills"
        subtitle="Pick the ones your target role asks for."
        subjects={more}
        onOpen={onOpen}
      />

      <div>
        <h3 className="text-lg font-bold text-[var(--text)]">Your progress</h3>
        <p className="text-sm text-[var(--textSecondary)]">Practise a little every day to keep your streak and earn badges.</p>
      </div>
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
function FocusBanner({ focus, onOpen }: { focus: FocusView; onOpen: (subject: string, topic?: string | null) => void }) {
  const tone =
    focus.source === 'START'
      ? 'border-[var(--primary)] bg-[var(--surface)]'
      : 'border-amber-400 bg-amber-50 dark:bg-amber-950/30';
  const source =
    focus.source === 'RESULTS'
      ? 'From your released results'
      : focus.source === 'PRACTICE'
        ? 'From your practice so far'
        : 'Where to begin';
  return (
    <section className={`flex flex-col gap-4 rounded-2xl border-l-4 p-5 sm:flex-row sm:items-center ${tone}`} role="status">
      <span
        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
          focus.source === 'START' ? 'bg-[var(--primary)] text-white' : 'bg-amber-400 text-white'
        }`}
      >
        {focus.source === 'START' ? <Target size={22} /> : <AlertTriangle size={22} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--textSecondary)]">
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
