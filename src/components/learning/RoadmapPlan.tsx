import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookMarked,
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
  onOpenChapter,
  onFinal,
}: {
  plan: LearningPlan;
  report: SkillGapReport | null;
  links: SkillLink[] | undefined;
  onOpenTopic: (topicId: string) => void;
  /** Opens a skill's tutorial (or one chapter) inside the roadmap instead of leaving it. */
  onOpenChapter?: (skillName: string, topicKey?: string) => void;
  onFinal: () => void;
}) {
  const navigate = useNavigate();
  const here = useLocation();
  // Tutorial links come back here with the ← button.
  const openTutorial = (subjectKey: string, topicKey?: string) => {
    const skill = links?.find((l) => l.subjectKey === subjectKey)?.skillName;
    if (onOpenChapter && skill) return onOpenChapter(skill, topicKey);
    navigate(ROUTES.CANDIDATE.learnSkills(subjectKey, topicKey, here.pathname + here.search));
  };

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
      <Header
        plan={plan}
        rows={rows}
        allDone={allDone}
        totalMinutes={totalMinutes}
        onOpenTopic={onOpenTopic}
        onTutorial={openTutorial}
        onFinal={onFinal}
      />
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

// ── Header ──────────────────────────────────────────────────────────────────

/**
 * A short header: the job, overall progress, the time it takes and one button to the
 * next step. Everything else on the page is the step-by-step plan itself.
 */
function Header({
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
  const row = rows.find((r) => r.stages.some((s) => s.state === 'current'));
  const stage = row?.stages.find((s) => s.state === 'current');
  const topic = stage?.topics.find((t) => t.status !== 'COMPLETED');
  const chapter = stage?.chapters.find((c) => !c.mastered && c.suggested) ?? stage?.chapters.find((c) => !c.mastered);
  const weeks = Math.max(1, Math.ceil(totalMinutes / MINUTES_PER_WEEK));
  const percent = allDone ? 100 : plan.progress.percentComplete;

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
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-[var(--text)]">Your upskill roadmap: {plan.jobTitle ?? 'your job'}</h2>
          <p className="mt-1 text-sm text-[var(--textSecondary)]">
            {rows.length} skill{rows.length === 1 ? '' : 's'} to improve ·{' '}
            {allDone ? 'all steps done' : `about ${weeks} week${weeks === 1 ? '' : 's'} at 1 hour a day`} ·{' '}
            {plan.progress.topicsCompleted}/{plan.progress.topicsTotal} lessons done
          </p>
          {row && stage && !allDone && (
            <p className="mt-1 text-sm text-[var(--text)]">
              <MapPin size={14} className="mr-1 inline text-[var(--primary)]" />
              You are here: <span className="font-semibold capitalize">{row.name}</span> · {stage.meta.title}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={go}
          className="inline-flex max-w-full shrink-0 items-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 lg:max-w-sm"
        >
          <span className="truncate">{nextLabel}</span>
          <ArrowRight size={16} className="shrink-0" />
        </button>
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--primary)]/10">
        <div
          className="h-full rounded-full bg-[var(--primary)] transition-all duration-700"
          style={{ width: `${percent}%` }}
        />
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
        <h3 className="text-xl font-bold text-[var(--text)]">Your step-by-step plan</h3>
        <p className="text-sm text-[var(--textSecondary)]">
          Follow the steps in order, Basics → Intermediate → Advanced. In each step, learn the lessons, practise the
          chapters marked Focus, and pass the topic test.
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
              allDone
                ? 'bg-[var(--primary)] text-white shadow-md'
                : 'bg-[var(--surfaceHover)] text-[var(--textTertiary)]'
            }`}
          >
            <Trophy size={18} />
          </span>
          <div className="flex flex-1 flex-col gap-3 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-emerald-50 p-4 dark:border-emerald-900/50 dark:from-emerald-950/40 dark:to-emerald-950/30 sm:flex-row sm:items-center sm:justify-between">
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
                  ? 'bg-[var(--primary)] text-white hover:opacity-90'
                  : 'border border-[var(--primary)]/40 text-[var(--primary)]'
              }`}
            >
              {allDone ? <Trophy size={16} /> : <Lock size={14} />} Final test
            </button>
          </div>
        </li>

        <li className="relative flex items-center gap-4">
          <span className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-md">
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
  const navigate = useNavigate();
  const done = row.stages.every((s) => s.state === 'done' || s.state === 'empty');
  const priority = row.gap?.priority;
  return (
    <div className="relative flex gap-4">
      <span
        className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-black shadow-md ${
          done ? 'bg-emerald-500 text-white' : 'bg-[var(--primary)]/10 text-[var(--primary)]'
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
                  ? 'bg-[var(--error)]/10 text-[var(--error)] dark:bg-[var(--error)]/10 dark:text-[var(--error)]'
                  : priority === 'MEDIUM'
                    ? 'bg-[var(--warning)]/10 text-[var(--warning)] dark:bg-[var(--warning)]/10 dark:text-[var(--warning)]'
                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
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
        {row.soft && (
          <button
            type="button"
            onClick={() => navigate(ROUTES.CANDIDATE.communication('speaking'))}
            className="ml-2 inline-flex items-center gap-1.5 rounded-full border border-[var(--primary)]/40 px-3 py-1 text-xs font-semibold text-[var(--primary)] hover:bg-[var(--primary)]/10"
          >
            <MessageCircle size={13} /> Practise speaking &amp; listening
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
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--error)] dark:text-[var(--error)]">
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
                            <span className="shrink-0 rounded-full bg-[var(--error)]/10 px-1.5 py-0.5 text-[10px] font-bold text-[var(--error)] dark:bg-[var(--error)]/10 dark:text-[var(--error)]">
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
