import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Circle,
  CircleDot,
  Clock,
  Flag,
  Lock,
  MapPin,
  MessageCircle,
  Rocket,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { isSoftSkill, orderSkills } from '@/utils/learning-order';
import type { LearningPlan, LearningTopic, SkillGapItem, SkillGapReport } from '@/types/learning.types';
import type { ChapterRef, PracticeLevel, SkillLink } from '@/types/practice.types';

/** The three stages every skill goes through, matching the tutorial's levels. */
const STAGES: {
  stage: NonNullable<LearningTopic['programStage']>;
  level: PracticeLevel;
  title: string;
  hint: string;
}[] = [
  { stage: 'FOUNDATION', level: 'BASIC', title: 'Basics', hint: 'The fundamentals every interviewer expects' },
  { stage: 'INTERMEDIATE', level: 'INTERMEDIATE', title: 'Intermediate', hint: 'Using it to build and solve problems' },
  { stage: 'ADVANCED', level: 'ADVANCED', title: 'Advanced', hint: 'What makes you stand out in technical rounds' },
];

/** Study pace the week estimates assume: about an hour a day. */
const MINUTES_PER_WEEK = 7 * 60;
/** Time for one tutorial chapter (read, run the examples, practise). */
const CHAPTER_MINUTES = 25;
/** Tutorial chapters listed per stage before "more in the tutorial". */
const CHAPTERS_SHOWN = 6;

type StageState = 'done' | 'current' | 'next' | 'empty';

interface Stage {
  meta: (typeof STAGES)[number];
  topics: LearningTopic[];
  chapters: ChapterRef[];
  state: StageState;
  done: number;
  total: number;
  minutes: number;
  weekFrom: number;
  weekTo: number;
}

interface SkillRow {
  name: string;
  soft: boolean;
  gap: SkillGapItem | undefined;
  link: SkillLink | undefined;
  topics: LearningTopic[];
  completed: number;
  stages: Stage[];
}

/**
 * The interview roadmap as an upskilling journey the candidate wants to follow:
 * 1. A hero with job readiness (scores from the released results), how long the
 *    plan takes at an hour a day, and one "next step" button.
 * 2. A snapshot card per skill: where they are, the target, the level to start at.
 * 3. The journey: a timeline of every skill's Basics → Intermediate → Advanced
 *    stages with "You are here", the week each stage falls in, and inside each
 *    stage the interview lessons and the matching tutorial chapters.
 * 4. The finish line: the final test, then job ready.
 * Technical skills come first; soft skills such as communication last. Every state
 * comes from saved progress and released results; only the weeks are an estimate.
 */
export function RoadmapPlan({
  plan,
  report,
  links,
  onOpenTopic,
  onFinal,
}: {
  plan: LearningPlan;
  report: SkillGapReport | null;
  links: SkillLink[] | undefined;
  onOpenTopic: (topicId: string) => void;
  onFinal: () => void;
}) {
  const navigate = useNavigate();
  const here = useLocation();
  // Tutorial links come back here with the ← button.
  const openTutorial = (subjectKey: string, topicKey?: string) =>
    navigate(ROUTES.CANDIDATE.learnSkills(subjectKey, topicKey, here.pathname + here.search));

  const rows = useMemo<SkillRow[]>(() => {
    const gaps = report?.gaps ?? [];
    let currentGiven = false;
    let minutesSoFar = 0;
    return orderSkills(plan.topics, gaps).map((name) => {
      const topics = plan.topics.filter((t) => t.skillName === name);
      const link = links?.find((l) => l.skillName === name);
      const stages = STAGES.map((meta): Stage => {
        // Older plans have no stage: their topics count as Basics.
        const inStage = topics.filter((t) => (t.programStage ?? 'FOUNDATION') === meta.stage);
        const chapters = link?.path?.filter((c) => c.level === meta.level) ?? [];
        const total = inStage.length + chapters.length;
        const done = inStage.filter((t) => t.status === 'COMPLETED').length + chapters.filter((c) => c.mastered).length;
        const lessonsDone = inStage.every((t) => t.status === 'COMPLETED');
        let state: StageState =
          total === 0 ? 'empty' : lessonsDone && (inStage.length > 0 || done === total) ? 'done' : 'next';
        if (state === 'next' && !currentGiven) {
          state = 'current';
          currentGiven = true;
        }
        // Remaining work only: finished lessons and mastered chapters cost no more time.
        const minutes =
          inStage.filter((t) => t.status !== 'COMPLETED').reduce((m, t) => m + (t.estimatedMinutes || 30), 0) +
          chapters.filter((c) => !c.mastered).length * CHAPTER_MINUTES;
        const weekFrom = Math.floor(minutesSoFar / MINUTES_PER_WEEK) + 1;
        minutesSoFar += minutes;
        const weekTo = Math.max(weekFrom, Math.ceil(minutesSoFar / MINUTES_PER_WEEK));
        return { meta, topics: inStage, chapters, state, done, total, minutes, weekFrom, weekTo };
      });
      return {
        name,
        soft: isSoftSkill(name),
        gap: gaps.find((g) => g.skillName.toLowerCase() === name.toLowerCase()),
        link,
        topics,
        completed: topics.filter((t) => t.status === 'COMPLETED').length,
        stages,
      };
    });
  }, [plan.topics, report, links]);

  const allDone = plan.progress.topicsTotal > 0 && plan.progress.topicsCompleted === plan.progress.topicsTotal;
  const totalMinutes = rows.reduce((m, r) => m + r.stages.reduce((n, s) => n + s.minutes, 0), 0);

  return (
    <div className="space-y-8">
      <Hero
        plan={plan}
        rows={rows}
        allDone={allDone}
        totalMinutes={totalMinutes}
        onOpenTopic={onOpenTopic}
        onTutorial={openTutorial}
        onFinal={onFinal}
      />
      <Snapshot rows={rows} />
      <Journey
        rows={rows}
        allDone={allDone}
        plan={plan}
        onOpenTopic={onOpenTopic}
        onTutorial={openTutorial}
        onFinal={onFinal}
      />
    </div>
  );
}

// ── Hero ────────────────────────────────────────────────────────────────────

/** Job readiness today: each assessed skill's score as a share of its target, averaged. */
function readiness(rows: SkillRow[]): number | null {
  const assessed = rows.flatMap((r) => (r.gap && r.gap.currentScore != null ? [r.gap] : []));
  if (assessed.length === 0) return null;
  const share = assessed.map((g) => Math.min(1, (g.currentScore ?? 0) / Math.max(1, g.targetScore)));
  return Math.round((share.reduce((a, b) => a + b, 0) / share.length) * 100);
}

function Ring({ value, label }: { value: number; label: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-36 w-36 shrink-0">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="white"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * Math.max(0, Math.min(100, value))) / 100}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
        <span className="text-3xl font-black">{value}%</span>
        <span className="text-[11px] font-medium uppercase tracking-wider text-white/80">{label}</span>
      </div>
    </div>
  );
}

function Hero({
  plan,
  rows,
  allDone,
  totalMinutes,
  onOpenTopic,
  onTutorial,
  onFinal,
}: {
  plan: LearningPlan;
  rows: SkillRow[];
  allDone: boolean;
  totalMinutes: number;
  onOpenTopic: (id: string) => void;
  onTutorial: (subjectKey: string, topicKey?: string) => void;
  onFinal: () => void;
}) {
  const ready = readiness(rows);
  const row = rows.find((r) => r.stages.some((s) => s.state === 'current'));
  const stage = row?.stages.find((s) => s.state === 'current');
  const topic = stage?.topics.find((t) => t.status !== 'COMPLETED');
  const chapter = stage?.chapters.find((c) => !c.mastered && c.suggested) ?? stage?.chapters.find((c) => !c.mastered);
  const weeks = Math.max(1, Math.ceil(totalMinutes / MINUTES_PER_WEEK));
  const chapters = rows.reduce((n, r) => n + r.stages.reduce((m, s) => m + s.chapters.length, 0), 0);

  const go = () => {
    if (allDone || !row) onFinal();
    else if (topic) onOpenTopic(topic.id);
    else if (row.link && chapter) onTutorial(row.link.subjectKey, chapter.topicKey);
  };
  const nextLabel = allDone
    ? 'Take the final test'
    : topic
      ? `${topic.status === 'IN_PROGRESS' ? 'Continue' : 'Start'}: ${topic.title}`
      : chapter
        ? `Read: ${chapter.title}`
        : 'Continue';

  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-600 p-6 text-white shadow-lg sm:p-8">
      <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute -bottom-20 right-40 h-48 w-48 rounded-full bg-white/5" />
      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center">
        <Ring
          value={allDone ? 100 : (ready ?? plan.progress.percentComplete)}
          label={ready != null ? 'Job ready' : 'Done'}
        />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.2em] text-emerald-100">
            <Sparkles size={14} /> Your personal upskill roadmap
          </p>
          <h2 className="mt-1 text-2xl font-black sm:text-3xl">Your path to {plan.jobTitle ?? 'the job'}</h2>
          <p className="mt-1 max-w-2xl text-sm text-emerald-50">
            Built from your interview results: exactly what to learn, in what order, from basics to advanced. Follow it
            step by step and pass the tests to raise your score.
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-sm">
            <HeroStat
              icon={<Target size={14} />}
              text={`${rows.length} skill${rows.length === 1 ? '' : 's'} to improve`}
            />
            <HeroStat
              icon={<BookOpen size={14} />}
              text={`${plan.topics.length} lessons · ${chapters} tutorial chapters`}
            />
            <HeroStat
              icon={<CalendarDays size={14} />}
              text={allDone ? 'All steps done' : `About ${weeks} week${weeks === 1 ? '' : 's'} at 1 hour a day`}
            />
            <HeroStat
              icon={<CheckCircle2 size={14} />}
              text={`${plan.progress.topicsCompleted}/${plan.progress.topicsTotal} lessons complete`}
            />
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-2 lg:w-72">
          {row && stage && !allDone && (
            <p className="text-xs text-emerald-100">
              <MapPin size={12} className="mr-1 inline" />
              You are here: <span className="capitalize">{row.name}</span> · {stage.meta.title}
            </p>
          )}
          <button
            type="button"
            onClick={go}
            className="group flex items-center justify-between gap-3 rounded-2xl bg-white px-5 py-4 text-left text-emerald-700 shadow-md transition hover:-translate-y-0.5 hover:shadow-lg"
          >
            <span className="min-w-0">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-emerald-500">
                {allDone ? 'Finish line' : 'Your next step'}
              </span>
              <span className="block truncate font-bold">{nextLabel}</span>
            </span>
            <ArrowRight size={20} className="shrink-0 transition group-hover:translate-x-1" />
          </button>
        </div>
      </div>
    </section>
  );
}

function HeroStat({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-medium">
      {icon} {text}
    </span>
  );
}

// ── Skill snapshot ──────────────────────────────────────────────────────────

function levelOf(gap: SkillGapItem | undefined): { label: string; className: string } {
  if (!gap || gap.currentScore == null)
    return { label: 'Not tested', className: 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]' };
  if (gap.currentScore >= gap.targetScore)
    return {
      label: 'On target',
      className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
    };
  if (gap.currentScore < 40)
    return { label: 'Beginner', className: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300' };
  return { label: 'Developing', className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' };
}

function Snapshot({ rows }: { rows: SkillRow[] }) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-xl font-bold text-[var(--text)]">Where you are now</h3>
        <p className="text-sm text-[var(--textSecondary)]">
          Your score in each skill from your results, and the score the job needs. Click a skill to jump to its steps.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {rows.map((r, i) => {
          const level = levelOf(r.gap);
          const score = r.gap?.currentScore ?? null;
          const target = r.gap?.targetScore ?? null;
          const start = r.stages.find((s) => s.state === 'current' || s.state === 'next');
          const pct = r.topics.length ? Math.round((r.completed * 100) / r.topics.length) : 0;
          return (
            <a
              key={r.name}
              href={`#skill-${i + 1}`}
              className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 transition hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5 font-bold capitalize text-[var(--text)]">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">
                    {i + 1}
                  </span>
                  <span className="truncate">{r.name}</span>
                  {r.soft && (
                    <MessageCircle size={13} className="shrink-0 text-[var(--textTertiary)]" aria-label="Soft skill" />
                  )}
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${level.className}`}>
                  {level.label}
                </span>
              </div>
              <div className="mt-3 flex items-end gap-1">
                <span className="text-2xl font-black text-[var(--text)]">{score != null ? `${score}%` : '—'}</span>
                {target != null && <span className="pb-1 text-xs text-[var(--textSecondary)]">/ target {target}%</span>}
              </div>
              <div className="relative mt-2 h-2 rounded-full bg-[var(--surfaceHover)]">
                {score != null && (
                  <div
                    className={`h-2 rounded-full ${
                      score >= (target ?? 100) ? 'bg-emerald-500' : score < 40 ? 'bg-rose-500' : 'bg-amber-500'
                    }`}
                    style={{ width: `${Math.max(3, Math.min(100, score))}%` }}
                  />
                )}
                {target != null && (
                  <span
                    className="absolute -top-1 w-0.5 rounded bg-[var(--text)]"
                    style={{ left: `${Math.min(100, target)}%`, height: '16px' }}
                    title={`Target ${target}%`}
                  />
                )}
              </div>
              <p className="mt-3 flex items-center justify-between text-xs text-[var(--textSecondary)]">
                <span>{start ? `Start at ${start.meta.title}` : 'All stages done'}</span>
                <span>{pct}% of lessons done</span>
              </p>
            </a>
          );
        })}
      </div>
    </section>
  );
}

// ── Journey ─────────────────────────────────────────────────────────────────

function weekLabel(s: Stage) {
  return s.weekFrom === s.weekTo ? `Week ${s.weekFrom}` : `Weeks ${s.weekFrom}–${s.weekTo}`;
}

function Journey({
  rows,
  allDone,
  plan,
  onOpenTopic,
  onTutorial,
  onFinal,
}: {
  rows: SkillRow[];
  allDone: boolean;
  plan: LearningPlan;
  onOpenTopic: (id: string) => void;
  onTutorial: (subjectKey: string, topicKey?: string) => void;
  onFinal: () => void;
}) {
  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-xl font-bold text-[var(--text)]">Your learning journey</h3>
        <p className="text-sm text-[var(--textSecondary)]">
          Go stage by stage. In each stage, learn the lessons from your interview, practise the tutorial chapters, and
          pass the topic tests.
        </p>
      </div>

      <ol className="relative space-y-6 before:absolute before:bottom-6 before:left-[19px] before:top-6 before:w-0.5 before:bg-[var(--border)]">
        {rows.map((row, i) => (
          <li key={row.name} id={`skill-${i + 1}`} className="relative scroll-mt-24 space-y-3">
            <SkillHeader row={row} index={i + 1} onTutorial={onTutorial} />
            <ol className="space-y-3">
              {row.stages
                .filter((s) => s.state !== 'empty')
                .map((s) => (
                  <StageNode key={s.meta.stage} row={row} stage={s} onOpenTopic={onOpenTopic} onTutorial={onTutorial} />
                ))}
            </ol>
          </li>
        ))}

        <li className="relative flex gap-4">
          <span
            className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
              allDone ? 'bg-amber-400 text-white shadow-md' : 'bg-[var(--surfaceHover)] text-[var(--textTertiary)]'
            }`}
          >
            <Trophy size={18} />
          </span>
          <div className="flex flex-1 flex-col gap-3 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-4 dark:border-amber-900/50 dark:from-amber-950/40 dark:to-orange-950/30 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-bold text-[var(--text)]">Final test</p>
              <p className="text-sm text-[var(--textSecondary)]">
                {allDone
                  ? 'Every lesson is complete. Show how much you have improved.'
                  : `Unlocks when all ${plan.progress.topicsTotal} lessons are complete (${plan.progress.topicsCompleted} done).`}
              </p>
            </div>
            <button
              type="button"
              onClick={onFinal}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold ${
                allDone
                  ? 'bg-amber-500 text-white hover:bg-amber-600'
                  : 'border border-amber-300 text-amber-800 dark:text-amber-300'
              }`}
            >
              {allDone ? <Trophy size={16} /> : <Lock size={14} />} Final test
            </button>
          </div>
        </li>

        <li className="relative flex items-center gap-4">
          <span className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md">
            <Rocket size={18} />
          </span>
          <p className="font-bold text-[var(--text)]">
            Job ready{' '}
            <span className="font-normal text-[var(--textSecondary)]">
              — walk into your next interview with confidence.
            </span>
          </p>
        </li>
      </ol>
    </section>
  );
}

function SkillHeader({
  row,
  index,
  onTutorial,
}: {
  row: SkillRow;
  index: number;
  onTutorial: (subjectKey: string, topicKey?: string) => void;
}) {
  const done = row.stages.every((s) => s.state === 'done' || s.state === 'empty');
  const priority = row.gap?.priority;
  return (
    <div className="relative flex gap-4">
      <span
        className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-black shadow-md ${
          done ? 'bg-emerald-500 text-white' : 'bg-[var(--text)] text-[var(--surface)]'
        }`}
      >
        {done ? <CheckCircle2 size={18} /> : index}
      </span>
      <div className="flex flex-1 flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-lg font-black capitalize text-[var(--text)]">{row.name}</h4>
          {priority && (
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                priority === 'HIGH'
                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                  : priority === 'MEDIUM'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                    : 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300'
              }`}
            >
              {priority.toLowerCase()} priority
            </span>
          )}
          {row.gap?.currentScore != null && (
            <span className="text-sm text-[var(--textSecondary)]">
              {row.gap.currentScore}% → {row.gap.targetScore}%
            </span>
          )}
        </div>
        {row.link && (
          <button
            type="button"
            onClick={() => onTutorial(row.link!.subjectKey)}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 px-3 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
          >
            <BookMarked size={13} /> {row.link.subjectTitle} tutorial
          </button>
        )}
      </div>
    </div>
  );
}

const NODE: Record<Exclude<StageState, 'empty'>, string> = {
  done: 'bg-emerald-500 text-white',
  current: 'bg-white text-emerald-600 ring-4 ring-emerald-400 dark:bg-[var(--surface)]',
  next: 'border-2 border-[var(--border)] bg-[var(--surface)] text-[var(--textTertiary)]',
};

function StageNode({
  row,
  stage,
  onOpenTopic,
  onTutorial,
}: {
  row: SkillRow;
  stage: Stage;
  onOpenTopic: (id: string) => void;
  onTutorial: (subjectKey: string, topicKey?: string) => void;
}) {
  // The stage the candidate is on starts open; the others open on click.
  const [open, setOpen] = useState(stage.state === 'current');
  const state = stage.state as Exclude<StageState, 'empty'>;
  const pct = stage.total ? Math.round((stage.done * 100) / stage.total) : 0;
  const hours = Math.round((stage.minutes / 60) * 2) / 2;

  return (
    <li className="relative flex gap-4">
      <span className="relative z-10 flex w-10 shrink-0 justify-center pt-4">
        <span className={`flex h-7 w-7 items-center justify-center rounded-full ${NODE[state]}`}>
          {state === 'done' ? (
            <CheckCircle2 size={16} />
          ) : state === 'current' ? (
            <MapPin size={14} />
          ) : (
            <Circle size={10} />
          )}
        </span>
      </span>
      <div
        className={`min-w-0 flex-1 overflow-hidden rounded-2xl border transition ${
          state === 'current'
            ? 'border-emerald-300 bg-gradient-to-br from-emerald-50 to-[var(--surface)] shadow-md dark:border-emerald-800 dark:from-emerald-950/40'
            : 'border-[var(--border)] bg-[var(--surface)]'
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[var(--text)]">{stage.meta.title}</span>
              {state === 'current' && (
                <span className="animate-pulse rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
                  You are here
                </span>
              )}
              {state === 'done' && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                  Completed
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--textSecondary)]">{stage.meta.hint}</p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[var(--textSecondary)]">
            {state !== 'done' && (
              <span className="hidden items-center gap-1 sm:inline-flex">
                <CalendarDays size={13} /> {weekLabel(stage)}
              </span>
            )}
            {state !== 'done' && hours > 0 && (
              <span className="hidden items-center gap-1 sm:inline-flex">
                <Clock size={13} /> ~{hours} h
              </span>
            )}
            <span className="flex w-24 items-center gap-2">
              <span className="h-1.5 flex-1 rounded-full bg-[var(--surfaceHover)]">
                <span className="block h-1.5 rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
              </span>
              {pct}%
            </span>
            <ChevronDown size={16} className={`transition ${open ? 'rotate-180' : ''}`} />
          </div>
        </button>

        {open && (
          <div className="grid grid-cols-1 gap-4 border-t border-[var(--border)] p-4 md:grid-cols-2">
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                <Flag size={12} /> Lessons from your interview
              </p>
              {stage.topics.length === 0 ? (
                <p className="text-xs text-[var(--textTertiary)]">No gaps at this level. Use the chapters to revise.</p>
              ) : (
                <ul className="space-y-1.5">
                  {stage.topics.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => onOpenTopic(t.id)}
                        className="group flex w-full items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left text-sm transition hover:border-emerald-400 hover:shadow-sm"
                      >
                        {t.status === 'COMPLETED' ? (
                          <CheckCircle2 size={16} className="shrink-0 text-emerald-500" />
                        ) : t.status === 'IN_PROGRESS' ? (
                          <CircleDot size={16} className="shrink-0 text-emerald-600" />
                        ) : (
                          <Circle size={16} className="shrink-0 text-[var(--textTertiary)]" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-[var(--text)] group-hover:text-emerald-700 dark:group-hover:text-emerald-300">
                            {t.title}
                          </span>
                          <span className="block text-[11px] text-[var(--textSecondary)]">
                            {t.testScore != null
                              ? `Test: ${t.testScore}%`
                              : `~${t.estimatedMinutes || 30} min · lesson + test`}
                          </span>
                        </span>
                        <ArrowRight
                          size={14}
                          className="shrink-0 text-[var(--textTertiary)] group-hover:text-emerald-600"
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                <BookMarked size={12} /> Tutorial chapters to practise
              </p>
              {!row.link || stage.chapters.length === 0 ? (
                <p className="text-xs text-[var(--textTertiary)]">
                  {row.link ? 'No chapters at this level.' : 'Practise this skill with the lessons on the left.'}
                </p>
              ) : (
                <>
                  <ul className="space-y-0.5">
                    {stage.chapters.slice(0, CHAPTERS_SHOWN).map((c) => (
                      <li key={c.topicKey}>
                        <button
                          type="button"
                          onClick={() => onTutorial(row.link!.subjectKey, c.topicKey)}
                          className="group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-[var(--surfaceHover)]"
                        >
                          {c.mastered ? (
                            <CheckCircle2 size={14} className="shrink-0 text-emerald-500" />
                          ) : c.started ? (
                            <CircleDot size={14} className="shrink-0 text-emerald-600" />
                          ) : (
                            <Circle size={14} className="shrink-0 text-[var(--textTertiary)]" />
                          )}
                          <span className="flex-1 text-[var(--text)] group-hover:text-emerald-700 dark:group-hover:text-emerald-300">
                            {c.title}
                          </span>
                          {c.suggested && !c.mastered && (
                            <span className="shrink-0 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">
                              Focus
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                  {stage.chapters.length > CHAPTERS_SHOWN && (
                    <button
                      type="button"
                      onClick={() => onTutorial(row.link!.subjectKey)}
                      className="mt-1 px-2 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                    >
                      +{stage.chapters.length - CHAPTERS_SHOWN} more in the tutorial
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </li>
  );
}
