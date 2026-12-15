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
  Minus,
  Rocket,
  TrendingDown,
  TrendingUp,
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

/** The interview rounds, in the order a candidate attempts them. */
const ROUNDS = ['L1', 'L2', 'L3', 'L4'] as const;
type RoundKey = (typeof ROUNDS)[number];

const ROUND_META: Record<RoundKey, { name: string; what: string }> = {
  L1: { name: 'Online assessment', what: 'Aptitude and coding' },
  L2: { name: 'Technical interview', what: 'Your core skills, one to one' },
  L3: { name: 'Advanced technical', what: 'Depth, design and problem solving' },
  L4: { name: 'Managerial round', what: 'Ownership and communication' },
};

/** The round a gap-report stage belongs to: L1_CODING → L1, L3_ADVANCED_TECHNICAL → L3. */
function roundOf(stage: string | null | undefined): RoundKey | null {
  const key = (stage ?? '').slice(0, 2).toUpperCase();
  return (ROUNDS as readonly string[]).includes(key) ? (key as RoundKey) : null;
}

interface Round {
  key: RoundKey;
  state: 'done' | 'next' | 'locked';
  /** The round's overall score, averaged when it has several results (L1 has two). */
  score: number | null;
  completedAt: string | null;
  /** Points gained or lost against the previous attempted round. */
  delta: number | null;
}

/**
 * The candidate's journey as the roadmap shows it: every round they have attempted
 * and can see the result of, then the one they are working towards, then the rest.
 * Built only from released evidence, so a withheld round never appears as attempted.
 */
function buildRounds(report: SkillGapReport | null): Round[] {
  const byRound = new Map<RoundKey, { total: number; count: number; at: string | null }>();
  for (const src of report?.sources ?? []) {
    const key = roundOf(src.stage);
    if (!key || src.overallScore == null) continue;
    const cur = byRound.get(key) ?? { total: 0, count: 0, at: null };
    cur.total += src.overallScore;
    cur.count += 1;
    if (src.completedAt && (!cur.at || src.completedAt > cur.at)) cur.at = src.completedAt;
    byRound.set(key, cur);
  }
  let nextGiven = false;
  let previous: number | null = null;
  return ROUNDS.map((key): Round => {
    const hit = byRound.get(key);
    if (hit && hit.count > 0) {
      const score = Math.round(hit.total / hit.count);
      const delta = previous == null ? null : score - previous;
      previous = score;
      return { key, state: 'done', score, completedAt: hit.at, delta };
    }
    const state = nextGiven ? 'locked' : 'next';
    nextGiven = true;
    return { key, state, score: null, completedAt: null, delta: null };
  });
}

/** One skill's readings across the rounds, for the standing table. */
interface Standing {
  name: string;
  scores: Partial<Record<RoundKey, number>>;
  target: number;
  /** Change between the two most recent rounds that scored it. */
  trend: number | null;
  label: 'Fix first' | 'Improve' | 'Almost there' | 'Strong' | 'Not tested';
}

function buildStandings(report: SkillGapReport | null, order: string[]): Standing[] {
  if (!report) return [];
  const rows = new Map<string, Standing>();
  const touch = (name: string, target: number): Standing => {
    const k = name.toLowerCase();
    let row = rows.get(k);
    if (!row) {
      row = { name, scores: {}, target, trend: null, label: 'Not tested' };
      rows.set(k, row);
    }
    return row;
  };

  for (const gap of report.gaps) {
    const row = touch(gap.skillName, gap.targetScore);
    const score = gap.currentScore;
    row.label =
      gap.status === 'NOT_ASSESSED' || score == null
        ? 'Not tested'
        : gap.priority === 'HIGH' || score < 50
          ? 'Fix first'
          : score >= gap.targetScore - 5
            ? 'Almost there'
            : 'Improve';
  }
  for (const strength of report.strengths) {
    touch(strength.skillName, 70).label = 'Strong';
  }
  for (const rs of report.roundScores ?? []) {
    const key = roundOf(rs.stage);
    if (!key) continue;
    const row = touch(rs.skillName, 70);
    // Several results in one round (L1 aptitude and coding): keep the lower reading,
    // because that is the one the candidate has to lift.
    const seen = row.scores[key];
    row.scores[key] = seen == null ? rs.score : Math.min(seen, rs.score);
  }

  const list = [...rows.values()];
  for (const row of list) {
    const seen = ROUNDS.filter((r) => row.scores[r] != null);
    if (seen.length >= 2) {
      const last = row.scores[seen[seen.length - 1]] as number;
      const before = row.scores[seen[seen.length - 2]] as number;
      row.trend = last - before;
    }
  }
  const rank = (l: Standing['label']) =>
    l === 'Fix first' ? 0 : l === 'Improve' ? 1 : l === 'Almost there' ? 2 : l === 'Not tested' ? 3 : 4;
  const placed = (name: string) => {
    const i = order.findIndex((o) => o.toLowerCase() === name.toLowerCase());
    return i === -1 ? order.length : i;
  };
  return list.sort((a, b) => rank(a.label) - rank(b.label) || placed(a.name) - placed(b.name));
}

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
  const rounds = useMemo(() => buildRounds(report), [report]);
  const standings = useMemo(
    () =>
      buildStandings(
        report,
        rows.map((r) => r.name),
      ),
    [report, rows],
  );
  const attempted = rounds.filter((r) => r.state === 'done');
  const nextRound = rounds.find((r) => r.state === 'next') ?? null;

  return (
    <div className="space-y-8">
      <Header
        plan={plan}
        rows={rows}
        attempted={attempted}
        allDone={allDone}
        totalMinutes={totalMinutes}
        onOpenTopic={onOpenTopic}
        onTutorial={openTutorial}
        onFinal={onFinal}
      />
      {attempted.length > 0 && <RoundJourney rounds={rounds} />}
      {standings.length > 0 && <SkillStanding standings={standings} rounds={attempted} />}
      <Journey
        rows={rows}
        allDone={allDone}
        plan={plan}
        nextRound={nextRound}
        onOpenTopic={onOpenTopic}
        onTutorial={openTutorial}
        onFinal={onFinal}
      />
      {attempted.length > 0 && <RoundNotes rounds={attempted} standings={standings} />}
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
  attempted,
  allDone,
  totalMinutes,
  onOpenTopic,
  onTutorial,
  onFinal,
}: {
  plan: LearningPlan;
  rows: SkillRow[];
  /** The rounds whose results this roadmap was built from. */
  attempted: Round[];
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
          {attempted.length > 0 && (
            <p className="mt-1 text-sm font-medium text-[var(--primary)]">
              Built from your {attempted.map((r) => r.key).join(' and ')} result
              {attempted.length === 1 ? '' : 's'}
            </p>
          )}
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

// ── Your interview journey ──────────────────────────────────────────────────

function roundDate(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** The points a round moved against the one before it. */
function Delta({ delta }: { delta: number }) {
  if (delta === 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-sm font-semibold text-[var(--textSecondary)]">
        <Minus size={14} /> 0
      </span>
    );
  }
  const up = delta > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-sm font-semibold ${
        up ? 'text-[var(--primary)]' : 'text-[var(--warning)]'
      }`}
      title={`${up ? 'Up' : 'Down'} ${Math.abs(delta)} points on the round before`}
    >
      {up ? <TrendingUp size={14} /> : <TrendingDown size={14} />} {Math.abs(delta)}
    </span>
  );
}

/**
 * Which rounds the candidate has attempted, what they scored, and what comes next.
 * Only released results appear, so the strip grows as each level is released: a
 * candidate who has done L1 sees one card filled, one marked next and the rest locked.
 */
function RoundJourney({ rounds }: { rounds: Round[] }) {
  const latest = [...rounds].reverse().find((r) => r.state === 'done');
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <h3 className="text-base font-bold text-[var(--text)]">Your interview journey</h3>
      <p className="mt-1 text-sm text-[var(--textSecondary)]">
        Everything below is built from these results. The roadmap updates each time a new round is released to you.
      </p>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {rounds.map((round) => {
          const meta = ROUND_META[round.key];
          const isLatest = latest?.key === round.key;
          const done = round.state === 'done';
          return (
            <li
              key={round.key}
              className={`rounded-xl p-4 ${
                isLatest
                  ? 'border-2 border-[var(--primary)] bg-[var(--surface)]'
                  : done
                    ? 'border border-[var(--primary)]/30 bg-[var(--primary)]/5'
                    : round.state === 'next'
                      ? 'border border-dashed border-[var(--border)] bg-[var(--surfaceHover)]/40'
                      : 'border border-dashed border-[var(--border)] bg-[var(--surfaceHover)]/40 opacity-60'
              }`}
            >
              <p
                className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${
                  done ? 'text-[var(--primary)]' : 'text-[var(--textSecondary)]'
                }`}
              >
                {round.key} ·{' '}
                {done ? (
                  isLatest ? (
                    'Latest'
                  ) : (
                    'Done'
                  )
                ) : round.state === 'next' ? (
                  'Next'
                ) : (
                  <>
                    <Lock size={11} /> Locked
                  </>
                )}
              </p>
              <p className="mt-1 truncate text-sm font-semibold text-[var(--text)]" title={meta.name}>
                {meta.name}
              </p>
              {done ? (
                <>
                  <p className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold text-[var(--text)]">{round.score}%</span>
                    {round.delta != null && <Delta delta={round.delta} />}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--textSecondary)]">
                    {meta.what}
                    {roundDate(round.completedAt) ? ` · ${roundDate(round.completedAt)}` : ''}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-xs text-[var(--textSecondary)]">
                  {meta.what}
                  {round.state === 'next' ? ' · finish the steps below to be ready' : ''}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ── Where you stand, skill by skill ─────────────────────────────────────────

const STANDING_STYLE: Record<Standing['label'], string> = {
  'Fix first': 'bg-[var(--error)]/10 text-[var(--error)]',
  Improve: 'bg-[var(--warning)]/10 text-[var(--warning)]',
  'Almost there': 'bg-[var(--warning)]/10 text-[var(--warning)]',
  Strong: 'bg-[var(--primary)]/10 text-[var(--primary)]',
  'Not tested': 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]',
};

/**
 * Every skill's score in every round the candidate has attempted, so a skill that
 * is slipping between rounds is impossible to miss. A skill a round never tested
 * reads "not tested", which is not the same as scoring badly in it.
 */
function SkillStanding({ standings, rounds }: { standings: Standing[]; rounds: Round[] }) {
  const target = standings[0]?.target ?? 70;
  const columns = rounds.length > 0 ? rounds : [];
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <h3 className="text-base font-bold text-[var(--text)]">Where you stand, skill by skill</h3>
      <p className="mt-1 text-sm text-[var(--textSecondary)]">
        Your score for each skill in {columns.length === 1 ? 'the round you attempted' : 'each round you attempted'}.
        Target for this job: {target}%.
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs font-semibold text-[var(--textSecondary)]">
              <th className="px-3 py-2">Skill</th>
              {columns.map((r) => (
                <th key={r.key} className="px-3 py-2">
                  {r.key}
                </th>
              ))}
              {columns.length > 1 && <th className="px-3 py-2">Trend</th>}
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {standings.map((row) => (
              <tr key={row.name} className="border-t border-[var(--border)]">
                <td className="px-3 py-3 font-semibold capitalize text-[var(--text)]">{row.name}</td>
                {columns.map((r) => {
                  const score = row.scores[r.key];
                  return (
                    <td key={r.key} className="px-3 py-3">
                      {score == null ? (
                        <span className="text-xs text-[var(--textSecondary)]">not tested</span>
                      ) : (
                        <span className={score >= row.target ? 'font-semibold text-[var(--primary)]' : ''}>
                          {score}%
                        </span>
                      )}
                    </td>
                  );
                })}
                {columns.length > 1 && (
                  <td className="px-3 py-3">
                    {row.trend == null ? (
                      <span className="text-xs text-[var(--textSecondary)]">—</span>
                    ) : (
                      <Delta delta={row.trend} />
                    )}
                  </td>
                )}
                <td className="px-3 py-3">
                  <span
                    className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${
                      STANDING_STYLE[row.label]
                    }`}
                  >
                    {row.label}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ── What each round told us ─────────────────────────────────────────────────

/**
 * Per round, the skills that round found strong and the ones it found weak. It is
 * the candidate's answer to "why does my plan start here", read straight off the
 * scores, with no interview feedback repeated back at them.
 */
function RoundNotes({ rounds, standings }: { rounds: Round[]; standings: Standing[] }) {
  const notes = rounds.map((round) => {
    const strong: string[] = [];
    const weak: string[] = [];
    for (const row of standings) {
      const score = row.scores[round.key];
      if (score == null) continue;
      (score >= row.target ? strong : weak).push(row.name);
    }
    return { round, strong, weak };
  });
  if (notes.every((n) => n.strong.length === 0 && n.weak.length === 0)) return null;

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <h3 className="text-base font-bold text-[var(--text)]">What each round told us</h3>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {notes.map(({ round, strong, weak }) => (
          <div key={round.key} className="rounded-xl border border-[var(--border)] p-4">
            <p className="text-sm font-bold text-[var(--text)]">
              {round.key} · {ROUND_META[round.key].name} · {round.score}%
            </p>
            {strong.length > 0 && (
              <p className="mt-2 text-sm capitalize text-[var(--primary)]">
                <span className="font-semibold normal-case">Strong:</span> {strong.join(', ')}
              </p>
            )}
            {weak.length > 0 && (
              <p className="mt-1 text-sm capitalize text-[var(--error)]">
                <span className="font-semibold normal-case">Needs work:</span> {weak.join(', ')}
              </p>
            )}
            {strong.length === 0 && weak.length === 0 && (
              <p className="mt-2 text-sm text-[var(--textSecondary)]">No skill was scored in this round.</p>
            )}
          </div>
        ))}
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
  nextRound,
  onOpenTopic,
  onTutorial,
  onFinal,
}: {
  rows: SkillRow[];
  allDone: boolean;
  plan: LearningPlan;
  /** The round this plan prepares them for, when one is left. */
  nextRound: Round | null;
  onOpenTopic: (id: string) => void;
  onTutorial: (subjectKey: string, topicKey?: string) => void;
  onFinal: () => void;
}) {
  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-xl font-bold text-[var(--text)]">
          Your step-by-step plan{nextRound ? ` to clear ${nextRound.key} ${ROUND_META[nextRound.key].name}` : ''}
        </h3>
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
