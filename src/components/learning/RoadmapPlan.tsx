import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  Circle,
  CircleDot,
  Flame,
  Lock,
  MessageCircle,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { CodingTestCards } from '@/components/learning/CodingTestCards';
import { isSoftSkill, orderSkills } from '@/utils/learning-order';
import { learningService } from '@/services/learning.service';
import type {
  AdminCandidateLearningSummary,
  LearningPlan,
  LearningTopic,
  SkillGapItem,
  SkillGapReport,
} from '@/types/learning.types';
import type { ChapterRef, PracticeLevel, SkillLink } from '@/types/practice.types';
import {
  SkillLearningTrackerDrawer,
  type TrackerSkillSnapshot,
} from '@/components/learning/roadmap/SkillLearningTrackerDrawer';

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
  /** done: attempted and released · none: nothing released · next: the one to aim at · locked: after that. */
  state: 'done' | 'none' | 'next' | 'locked';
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
  // The round to aim at is the one after the latest they have a result for, so a
  // round they skipped or that was never released does not masquerade as "next".
  const lastDone = ROUNDS.reduce((found, key) => (byRound.has(key) ? key : found), null as RoundKey | null);
  const aimAt = lastDone == null ? ROUNDS[0] : ROUNDS[ROUNDS.indexOf(lastDone) + 1];
  let previous: number | null = null;
  return ROUNDS.map((key): Round => {
    const hit = byRound.get(key);
    if (hit && hit.count > 0) {
      const score = Math.round(hit.total / hit.count);
      const delta = previous == null ? null : score - previous;
      previous = score;
      return { key, state: 'done', score, completedAt: hit.at, delta };
    }
    const before = lastDone != null && ROUNDS.indexOf(key) < ROUNDS.indexOf(lastDone);
    const state: Round['state'] = before ? 'none' : key === aimAt ? 'next' : 'locked';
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
  headerRight,
  onOpenTopic,
  onOpenChapter,
  onFinal,
}: {
  plan: LearningPlan;
  report: SkillGapReport | null;
  links: SkillLink[] | undefined;
  /** Sits opposite the title, where the job picker goes. */
  headerRight?: ReactNode;
  onOpenTopic: (topicId: string, tab?: 'lesson' | 'test') => void;
  /** Opens a skill's roadmap view first (Screenshot 3), optionally highlighting a topic before its lesson. */
  onOpenChapter?: (skillName: string, topicKey?: string, highlightTopicId?: string) => void;
  onFinal: () => void;
}) {
  const navigate = useNavigate();
  const here = useLocation();
  // Always route Overview → Skill Roadmap (Basic/Int/Adv + transcript gaps) → Lesson/Exam.
  const openSkillRoadmap = (skillName: string, highlightTopicId?: string) => {
    if (onOpenChapter) return onOpenChapter(skillName, undefined, highlightTopicId);
    const matched = links?.find((l) => l.skillName.toLowerCase() === skillName.toLowerCase());
    const key = matched?.subjectKey ?? skillName.toLowerCase();
    navigate(ROUTES.CANDIDATE.learnSkills(key, undefined, here.pathname + here.search));
  };
  // Tutorial links come back here with the ← button.
  const openTutorial = (subjectKey: string, topicKey?: string) => {
    const matched = links?.find((l) => l.subjectKey === subjectKey)?.skillName;
    const skillName =
      matched ?? plan.topics.find((t) => t.skillName.toLowerCase() === subjectKey.toLowerCase())?.skillName ?? subjectKey;
    if (onOpenChapter) return onOpenChapter(skillName, topicKey);
    navigate(ROUTES.CANDIDATE.learnSkills(subjectKey, topicKey, here.pathname + here.search));
  };

  const rows = useMemo<SkillRow[]>(() => {
    const gaps = report?.gaps ?? [];
    const reqSkills = report?.requiredSkills ?? [];
    const reqSet = new Set(reqSkills.map((s) => s.trim().toLowerCase()));
    const orderedAll = orderSkills(plan.topics, gaps);
    // Keep only skills configured on this Job ID when requiredSkills are present.
    const matchedNames =
      reqSet.size > 0
        ? orderedAll.filter((name) => reqSet.has(name.trim().toLowerCase()))
        : orderedAll;
    const skillList = matchedNames.length > 0 ? matchedNames : orderedAll;

    let currentGiven = false;
    let minutesSoFar = 0;
    return skillList.map((name) => {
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
  const standings = useMemo(() => {
    const all = buildStandings(
      report,
      rows.map((r) => r.name),
    );
    const req = report?.requiredSkills ?? [];
    if (req.length === 0) return all;
    const reqSet = new Set(req.map((s) => s.trim().toLowerCase()));
    const matched = all.filter((st) => reqSet.has(st.name.trim().toLowerCase()));
    return matched.length > 0 ? matched : all;
  }, [report, rows]);
  const advancedTopics = rows
    .filter((row) => !row.soft)
    .flatMap((row) => {
      const stage = row.stages.find((s) => s.meta.stage === 'ADVANCED');
      if (!stage) return [];
      const items = stageItems(row, stage, onOpenTopic, openTutorial);
      return items.length > 0 ? [{ skill: row.name, items }] : [];
    });
  const attempted = rounds.filter((r) => r.state === 'done');
  const nextRound = rounds.find((r) => r.state === 'next') ?? null;

  return (
    <div className="space-y-6">
      <PageTitle plan={plan} attempted={attempted} right={headerRight} />
      <JobSkillsOverview
        requiredSkills={report?.requiredSkills ?? []}
        rows={rows}
        standings={standings}
        plan={plan}
        links={links}
        onOpenSkill={onOpenChapter ? (skill) => openSkillRoadmap(skill) : undefined}
        onOpenTopic={onOpenTopic}
        onOpenTutorial={openTutorial}
      />
      {attempted.length > 0 && <RoundJourney rounds={rounds} advancedTopics={advancedTopics} />}
      <NextStep
        plan={plan}
        rows={rows}
        standings={standings}
        rounds={rounds}
        allDone={allDone}
        totalMinutes={totalMinutes}
        onOpenSkill={openSkillRoadmap}
        onFinal={onFinal}
      />
      <HighFocus
        rows={rows}
        standings={standings}
        attempted={attempted}
        onOpenSkill={openSkillRoadmap}
      />
      {standings.length > 0 && (
        <SkillStanding
          standings={standings}
          rounds={attempted}
          onOpenSkill={openSkillRoadmap}
        />
      )}
      <Journey
        rows={rows}
        nextRound={nextRound}
        standings={standings}
        onOpenTopic={(id) => {
          const t = plan.topics.find((tp) => tp.id === id);
          if (t) openSkillRoadmap(t.skillName, t.id);
          else onOpenTopic(id);
        }}
        onTutorial={openTutorial}
      />
      {attempted.length > 0 && <RoundNotes rounds={attempted} standings={standings} />}
    </div>
  );
}

// ── Executive overview: every admin-entered job skill + live metrics ────────

/**
 * Displays every skill configured by the admin on this Job Post (never guessed
 * from the description) alongside live roadmap progress, gap status, and test scores.
 */
function JobSkillsOverview({
  requiredSkills,
  rows,
  standings,
  plan,
  links,
  onOpenSkill,
  onOpenTopic,
  onOpenTutorial,
}: {
  requiredSkills: string[];
  rows: SkillRow[];
  standings: Standing[];
  plan: LearningPlan;
  links: SkillLink[] | undefined;
  onOpenSkill?: (skillName: string) => void;
  onOpenTopic: (topicId: string, tab?: 'lesson' | 'test') => void;
  onOpenTutorial: (subjectKey: string, topicKey?: string) => void;
}) {
  const [trackerOpen, setTrackerOpen] = useState(false);
  const [trackerInitialTab, setTrackerInitialTab] = useState<'skills' | 'updates'>('skills');
  const [tracking, setTracking] = useState<AdminCandidateLearningSummary | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const syncProgress = useCallback(async () => {
    if (!plan.jobPrefix) return;
    setSyncing(true);
    try {
      const fresh = await learningService.getMyProgress(plan.jobPrefix);
      setTracking(fresh);
      setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } finally {
      setSyncing(false);
    }
  }, [plan.jobPrefix]);

  // Sync automatically on mount & whenever roadmap completion/scores change.
  const scoreSignature = useMemo(
    () => plan.topics.map((t) => `${t.id}:${t.status}:${t.testScore ?? ''}`).join('|'),
    [plan.topics],
  );
  useEffect(() => {
    void syncProgress();
  }, [syncProgress, scoreSignature]);

  const skillsList = requiredSkills.length > 0 ? requiredSkills : rows.map((r) => r.name);

  // Build rich live snapshots dynamically for every skill configured on this job.
  const trackerSkills = useMemo<TrackerSkillSnapshot[]>(() => {
    return skillsList.map((skillName) => {
      const row = rows.find((r) => r.name.toLowerCase() === skillName.toLowerCase());
      const standing = standings.find((s) => s.name.toLowerCase() === skillName.toLowerCase());
      const link = links?.find((l) => l.skillName.toLowerCase() === skillName.toLowerCase()) ?? row?.link;
      const topics = row?.topics ?? plan.topics.filter((t) => t.skillName.toLowerCase() === skillName.toLowerCase());
      const roadmapTotal = topics.length;
      const roadmapDone = topics.filter((t) => t.status === 'COMPLETED').length;
      const roadmapInProgress = topics.filter((t) => t.status === 'IN_PROGRESS').length;
      const chapters = link?.path ?? [];
      const chaptersTotal = chapters.length;
      const chaptersMastered = chapters.filter((c) => c.mastered).length;
      const combinedTotal = roadmapTotal + chaptersTotal;
      const combinedDone = roadmapDone + chaptersMastered;
      const combinedPercent = combinedTotal > 0 ? Math.round((combinedDone * 100) / combinedTotal) : standing?.label === 'Strong' ? 100 : 0;

      const scored = topics.filter((t) => t.testScore != null);
      const bestTestScore = scored.length
        ? Math.max(...scored.map((t) => t.testScore ?? 0))
        : null;
      const trackedSkill = tracking?.skills.find((s) => s.skillName.toLowerCase() === skillName.toLowerCase());
      const avgTestScore =
        trackedSkill?.avgTestScore ??
        (scored.length ? Math.round(scored.reduce((sum, t) => sum + (t.testScore ?? 0), 0) / scored.length) : null);

      const remainingMinutes =
        topics.filter((t) => t.status !== 'COMPLETED').reduce((sum, t) => sum + (t.estimatedMinutes || 30), 0) +
        chapters.filter((c) => !c.mastered).length * CHAPTER_MINUTES;

      const stages = STAGES.map((meta) => {
        const inStage = topics.filter((t) => (t.programStage ?? 'FOUNDATION') === meta.stage);
        const ch = chapters.filter((c) => c.level === meta.level);
        return {
          stage: meta.stage,
          label: meta.title,
          done: inStage.filter((t) => t.status === 'COMPLETED').length + ch.filter((c) => c.mastered).length,
          total: inStage.length + ch.length,
          inProgress: inStage.filter((t) => t.status === 'IN_PROGRESS').length,
        };
      });

      const nextTopic = topics.find((t) => t.status !== 'COMPLETED') ?? null;

      return {
        name: skillName,
        statusLabel: standing?.label ?? (row?.gap?.currentScore == null ? 'Not tested' : row.gap.currentScore >= 70 ? 'Strong' : 'Improve'),
        baselineScore: row?.gap?.currentScore ?? trackedSkill?.baselineScore ?? null,
        topics,
        roadmapDone,
        roadmapTotal,
        roadmapInProgress,
        chaptersMastered,
        chaptersTotal,
        combinedPercent,
        bestTestScore,
        avgTestScore,
        remainingMinutes,
        stages,
        nextTopic,
        subjectKey: link?.subjectKey ?? null,
      };
    });
  }, [skillsList, rows, standings, links, plan.topics, tracking]);

  const combinedTotals = useMemo(() => {
    const totalItems = trackerSkills.reduce((s, k) => s + k.roadmapTotal + k.chaptersTotal, 0);
    const doneItems = trackerSkills.reduce((s, k) => s + k.roadmapDone + k.chaptersMastered, 0);
    const pct = totalItems > 0 ? Math.round((doneItems * 100) / totalItems) : plan.progress.percentComplete;
    const streak = tracking?.currentStreakDays ?? 0;
    const focus = trackerSkills
      .filter((k) => k.roadmapDone < k.roadmapTotal || k.chaptersMastered < k.chaptersTotal)
      .sort((a, b) => a.combinedPercent - b.combinedPercent)[0];
    return { totalItems, doneItems, pct, streak, focus };
  }, [trackerSkills, plan.progress.percentComplete, tracking]);

  const scoredTests = plan.topics.filter((t) => t.testScore != null);
  const avgTestScore = scoredTests.length
    ? Math.round(scoredTests.reduce((sum, t) => sum + (t.testScore ?? 0), 0) / scoredTests.length)
    : null;
  const gapsCount = standings.filter((s) => s.label === 'Fix first' || s.label === 'Improve' || s.label === 'Not tested').length;

  const openOrScrollToSkill = (skillName: string) => {
    if (onOpenSkill) {
      onOpenSkill(skillName);
      return;
    }
    const idx = rows.findIndex((r) => r.name.toLowerCase() === skillName.toLowerCase());
    if (idx >= 0) {
      document.getElementById(`skill-${idx + 1}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const openTracker = (tab: 'skills' | 'updates' = 'skills') => {
    setTrackerInitialTab(tab);
    setTrackerOpen(true);
    void syncProgress();
  };

  const miniR = 19;
  const miniC = 2 * Math.PI * miniR;
  const miniOffset = miniC - (Math.max(0, Math.min(100, combinedTotals.pct)) / 100) * miniC;

  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] border-b border-[var(--border)] bg-gradient-to-r from-emerald-50/60 via-[var(--surface)] to-teal-50/40 dark:from-emerald-950/25 dark:via-[var(--surface)] dark:to-teal-950/15 sm:grid-cols-4 sm:divide-y-0">
        <KpiMetric label="Job Skills" value={`${skillsList.length}`} sub="Configured by admin" />
        <KpiMetric
          label="Roadmap Progress"
          value={`${plan.progress.percentComplete}%`}
          sub={`${plan.progress.topicsCompleted} of ${plan.progress.topicsTotal} topics done`}
          accent
        />
        <KpiMetric
          label="Gaps to Close"
          value={`${gapsCount}`}
          sub="Target score: 70%+"
        />
        <KpiMetric
          label="Avg Test Score"
          value={avgTestScore != null ? `${avgTestScore}%` : '—'}
          sub={scoredTests.length > 0 ? `${scoredTests.length} topic test(s) taken` : 'Pass 70%+ to complete'}
        />
      </div>

      {/* Every Required Skill Card Grid + Live Learning Progress Tracker Box beside it */}
      {skillsList.length > 0 && (
        <div className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--text)]">Required Skills for this Job</h3>
              <p className="mt-0.5 text-xs text-[var(--textSecondary)]">
                Every skill listed by the admin on this job posting — click any skill to learn, or open your live progress tracker beside it.
              </p>
            </div>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              Saved permanently
            </span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {skillsList.map((skill) => {
              const row = rows.find((r) => r.name.toLowerCase() === skill.toLowerCase());
              const standing = standings.find((s) => s.name.toLowerCase() === skill.toLowerCase());
              const snap = trackerSkills.find((s) => s.name.toLowerCase() === skill.toLowerCase());
              const total = row?.topics.length ?? 0;
              const done = row?.completed ?? 0;
              const pct = snap?.combinedPercent ?? (total > 0 ? Math.round((done * 100) / total) : standing?.label === 'Strong' ? 100 : 0);
              const bestTest = snap?.bestTestScore ?? null;
              const score = row?.gap?.currentScore ?? null;
              const statusLabel = standing?.label ?? (score == null ? 'Not tested' : score >= 70 ? 'Strong' : 'Improve');
              const badgeCls =
                statusLabel === 'Strong'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : statusLabel === 'Fix first'
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                    : statusLabel === 'Improve' || statusLabel === 'Almost there'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';

              return (
                <button
                  key={skill}
                  type="button"
                  onClick={() => openOrScrollToSkill(skill)}
                  className="group flex h-full flex-col justify-between gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 text-left transition hover:-translate-y-0.5 hover:border-[var(--primary)] hover:shadow-sm"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold capitalize text-[var(--text)] group-hover:text-[var(--primary)]">
                        {skill}
                      </span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
                        {statusLabel === 'Not tested' ? 'No interview score' : statusLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[var(--textSecondary)]">
                      <span>
                        {score != null ? `Interview: ${score}%` : statusLabel === 'Strong' ? 'Meets target (70%+)' : 'Interview: not scored'}
                      </span>
                      <span className="font-semibold text-[var(--text)] tabular-nums">
                        {bestTest != null ? `Best topic test: ${bestTest}%` : total > 0 ? `${done}/${total} topics` : 'Ready'}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          statusLabel === 'Strong' || pct === 100
                            ? 'bg-emerald-500'
                            : statusLabel === 'Fix first'
                              ? 'bg-rose-500'
                              : 'bg-[var(--primary)]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between border-t border-[var(--border)]/70 pt-2 text-[11px]">
                      <span className="font-medium text-[var(--textSecondary)] tabular-nums">
                        {pct}% complete
                      </span>
                      <span className="inline-flex items-center gap-1 font-bold text-[var(--primary)] transition group-hover:translate-x-0.5">
                        View roadmap <ArrowRight size={12} />
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}

            {plan.jobPrefix && <CodingTestCards jobPrefix={plan.jobPrefix} />}

            {/* Companion interactive Learning Progress Tracker box right beside the skill cards */}
            <div className="group flex flex-col justify-between gap-2.5 rounded-xl border border-emerald-300/90 bg-gradient-to-br from-emerald-50/80 via-[var(--surface)] to-teal-50/50 p-3.5 text-left shadow-sm transition hover:border-emerald-500 hover:shadow-md dark:border-emerald-800/80 dark:from-emerald-950/40 dark:via-[var(--surface)] dark:to-teal-950/25">
              <button
                type="button"
                onClick={() => openTracker('skills')}
                className="flex items-center justify-between gap-3 text-left"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Activity size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="truncate text-sm font-bold text-emerald-950 group-hover:text-emerald-700 dark:text-emerald-200 dark:group-hover:text-emerald-300">
                      Track My Learning
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-[var(--textSecondary)]">
                    {combinedTotals.focus
                      ? `Next: ${combinedTotals.focus.name}`
                      : 'All job skills mastered!'}
                    {combinedTotals.streak > 0 ? ` · ${combinedTotals.streak}d streak` : ''}
                  </p>
                </div>

                {/* Live Mini Progress Ring */}
                <div className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center">
                  <svg width="44" height="44" className="-rotate-90" aria-hidden="true">
                    <circle
                      cx="22"
                      cy="22"
                      r={miniR}
                      fill="none"
                      strokeWidth="4.5"
                      className="stroke-emerald-200/70 dark:stroke-emerald-900/70"
                    />
                    <circle
                      cx="22"
                      cy="22"
                      r={miniR}
                      fill="none"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeDasharray={miniC}
                      strokeDashoffset={miniOffset}
                      className="stroke-emerald-600 transition-all duration-700 dark:stroke-emerald-400"
                    />
                  </svg>
                  <span className="absolute text-[10px] font-extrabold text-emerald-900 tabular-nums dark:text-emerald-200">
                    {combinedTotals.pct}%
                  </span>
                </div>
              </button>

              {/* One-line skill track: where you are · done · remaining */}
              <div className="space-y-1.5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-emerald-200/70 dark:bg-emerald-900/70">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all duration-700 dark:bg-emerald-400"
                    style={{ width: `${combinedTotals.pct}%` }}
                  />
                </div>
                <p className="truncate text-[10.5px] font-semibold text-[var(--textSecondary)] tabular-nums">
                  <span className="text-emerald-700 dark:text-emerald-400">{combinedTotals.doneItems} done</span>
                  {' · '}
                  <span>{Math.max(0, combinedTotals.totalItems - combinedTotals.doneItems)} left</span>
                  {combinedTotals.focus ? ` · At: ${combinedTotals.focus.name}` : ' · Complete'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/60 pt-2 text-[11px] dark:border-emerald-900/50">
                <button
                  type="button"
                  onClick={() => openTracker('updates')}
                  className="rounded-md bg-white/80 px-2 py-0.5 font-bold text-emerald-800 ring-1 ring-emerald-200 transition hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800"
                >
                  + Daily / Weekly Update
                </button>
                <button
                  type="button"
                  onClick={() => openTracker('skills')}
                  className="inline-flex items-center gap-1 font-bold text-emerald-700 transition hover:translate-x-0.5 dark:text-emerald-400"
                >
                  Open tracker <ArrowRight size={12} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <SkillLearningTrackerDrawer
        open={trackerOpen}
        initialTab={trackerInitialTab}
        onClose={() => setTrackerOpen(false)}
        plan={plan}
        skills={trackerSkills}
        tracking={tracking}
        syncing={syncing}
        lastSyncedAt={lastSyncedAt}
        onSync={() => void syncProgress()}
        onOpenSkill={openOrScrollToSkill}
        onOpenTopic={onOpenTopic}
        onOpenTutorial={onOpenTutorial}
      />
    </section>
  );
}

function KpiMetric({
  label,
  value,
  sub,
  accent = false,
}: {
  label: string;
  value: string;
  sub: string;
  accent?: boolean;
}) {
  return (
    <div className="px-5 py-4">
      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">{label}</p>
      <p
        className={`mt-1 text-2xl font-extrabold tabular-nums ${
          accent ? 'text-[var(--primary)]' : 'text-[var(--text)]'
        }`}
      >
        {value}
      </p>
      <p className="mt-0.5 text-[11px] text-[var(--textSecondary)]">{sub}</p>
    </div>
  );
}

// ── Title ───────────────────────────────────────────────────────────────────

/** The page's own title, with the job picker opposite it. */
function PageTitle({ plan, attempted, right }: { plan: LearningPlan; attempted: Round[]; right?: ReactNode }) {
  const from =
    attempted.length === 0
      ? null
      : attempted.length === 1
        ? `built from your ${attempted[0].key} result`
        : `built from your ${attempted
            .slice(0, -1)
            .map((r) => r.key)
            .join(', ')} and ${attempted[attempted.length - 1].key} results`;
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="text-xs text-[var(--textSecondary)]">Learning › My interview roadmap</p>
        <h2 className="mt-1 text-2xl font-extrabold text-[var(--text)] sm:text-3xl">Your upskill roadmap</h2>
        <p className="mt-1 text-sm text-[var(--textSecondary)]">
          {plan.jobTitle ?? 'Your job'}
          {from ? ` · ${from}` : ''}
        </p>
      </div>
      {right}
    </div>
  );
}

// ── High-focus topics ───────────────────────────────────────────────────────

interface FocusPick {
  key: string;
  title: string;
  skill: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  /** "Scored 38 in L2 · target 70", from the candidate's own results. */
  why: string;
  evidence: string | null;
  started: boolean;
  minutes: number;
  open: () => void;
}

const FOCUS_SHOWN = 6;

const PRIORITY_STYLE: Record<FocusPick['priority'], { bar: string; chip: string; label: string }> = {
  HIGH: {
    bar: 'bg-[var(--error)]',
    chip: 'bg-[var(--error)]/10 text-[var(--error)]',
    label: 'High focus',
  },
  MEDIUM: {
    bar: 'bg-[var(--warning)]',
    chip: 'bg-[var(--warning)]/15 text-[var(--warning)]',
    label: 'Focus',
  },
  LOW: {
    bar: 'bg-[var(--primary)]',
    chip: 'bg-[var(--primary)]/10 text-[var(--primary)]',
    label: 'Polish',
  },
};

/** Where the skill scored lowest, in words: "Scored 38 in L2 · target 70". */
function scoreLine(standing: Standing | undefined, baseline: number | null | undefined) {
  if (standing) {
    const seen = ROUNDS.filter((r) => standing.scores[r] != null);
    if (seen.length > 0) {
      const low = seen.reduce((a, b) => ((standing.scores[a] as number) <= (standing.scores[b] as number) ? a : b));
      return `Scored ${standing.scores[low]} in ${low} · target ${standing.target}`;
    }
    if (standing.label === 'Not tested') return 'Not tested yet · the role needs it';
  }
  return baseline != null ? `Scored ${baseline} · target 70` : 'Came up in your results';
}

/**
 * The few topics this candidate must do first, picked from their own results:
 * every unfinished interview lesson ranked by the gap's priority, then the lowest
 * score, then roadmap order. Chapters the results suggested fill the list when
 * there are few lessons. Two candidates with different answers get different picks.
 */
function HighFocus({
  rows,
  standings,
  attempted,
  onOpenSkill,
}: {
  rows: SkillRow[];
  standings: Standing[];
  attempted: Round[];
  onOpenSkill: (skillName: string, highlightTopicId?: string) => void;
}) {
  const picks = useMemo<FocusPick[]>(() => {
    const standingOf = (name: string) => standings.find((s) => s.name.toLowerCase() === name.toLowerCase());
    const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;
    const lessons = rows
      .flatMap((r) => r.topics)
      .filter((t) => t.status !== 'COMPLETED')
      .sort(
        (a, b) =>
          rank[a.priority] - rank[b.priority] ||
          (a.baselineScore ?? 101) - (b.baselineScore ?? 101) ||
          a.position - b.position,
      )
      .map((t): FocusPick => ({
        key: `t:${t.id}`,
        title: t.title,
        skill: t.skillName,
        priority: t.priority,
        why: scoreLine(standingOf(t.skillName), t.baselineScore),
        evidence: t.evidence?.trim() || null,
        started: t.status === 'IN_PROGRESS',
        minutes: t.estimatedMinutes || 30,
        open: () => onOpenSkill(t.skillName, t.id),
      }));
    const chapters = rows.flatMap((r) =>
      r.link
        ? (r.link.path ?? [])
            .filter((c) => c.suggested && !c.mastered)
            .map((c): FocusPick => ({
              key: `c:${r.link!.subjectKey}:${c.topicKey}`,
              title: c.title,
              skill: r.name,
              priority: r.gap?.priority ?? 'MEDIUM',
              why: scoreLine(standingOf(r.name), r.gap?.currentScore),
              evidence: null,
              started: false,
              minutes: CHAPTER_MINUTES,
              open: () => onOpenSkill(r.name),
            }))
        : [],
    );
    return [...lessons, ...chapters].slice(0, FOCUS_SHOWN);
  }, [rows, standings, onOpenSkill]);

  if (picks.length === 0) return null;
  const high = picks.filter((p) => p.priority === 'HIGH').length;
  const from = attempted.length > 0 ? attempted.map((r) => r.key).join(', ') : 'your results';

  return (
    <section
      aria-labelledby="high-focus-title"
      className="rounded-2xl border border-[var(--error)]/25 bg-[color-mix(in_srgb,var(--error)_4%,var(--background))] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id="high-focus-title" className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
            <Flame size={18} className="text-[var(--error)]" />
            Your high-focus topics
          </h3>
          <p className="mt-0.5 text-sm text-[var(--textSecondary)]">
            Picked from your {from} answers — these are where you lost the most marks. Do them before anything else.
          </p>
        </div>
        {high > 0 && (
          <span className="rounded-full bg-[var(--error)]/10 px-3 py-1 text-xs font-bold text-[var(--error)]">
            {high} high priority
          </span>
        )}
      </div>

      <ol className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {picks.map((p, i) => {
          const style = PRIORITY_STYLE[p.priority];
          return (
            <li key={p.key}>
              <button
                type="button"
                onClick={p.open}
                className="group relative flex h-full w-full flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 pl-4 text-left transition hover:-translate-y-0.5 hover:border-[var(--primary)] hover:shadow-md"
              >
                <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${style.bar}`} />
                <span className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${style.chip}`}
                  >
                    #{i + 1} · {style.label}
                  </span>
                  <span className="text-xs text-[var(--textTertiary,var(--textSecondary))]">~{p.minutes} min</span>
                </span>
                <span className="mt-2 line-clamp-2 text-sm font-semibold text-[var(--text)]">{p.title}</span>
                <span className="mt-1 text-xs text-[var(--textSecondary)]">
                  <span className="font-medium text-[var(--text)]">{p.skill}</span> · {p.why}
                </span>
                {p.evidence && (
                  <span className="mt-1.5 line-clamp-2 text-xs italic text-[var(--textSecondary)]">“{p.evidence}”</span>
                )}
                <span className="mt-auto flex items-center gap-1 pt-2 text-xs font-semibold text-[var(--primary)]">
                  View <span className="capitalize">{p.skill}</span> roadmap
                  <ArrowRight size={13} className="transition group-hover:translate-x-0.5" />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ── Your next step ──────────────────────────────────────────────────────────

/**
 * One card, one instruction: the skill to work on now, why it is that skill
 * (its score fell, or it is the lowest), how far along the roadmap is, and the
 * single button that opens the next thing to read.
 */
function NextStep({
  plan,
  rows,
  standings,
  rounds,
  allDone,
  totalMinutes,
  onOpenSkill,
  onFinal,
}: {
  plan: LearningPlan;
  rows: SkillRow[];
  standings: Standing[];
  rounds: Round[];
  allDone: boolean;
  totalMinutes: number;
  onOpenSkill: (skillName: string, highlightTopicId?: string) => void;
  onFinal: () => void;
}) {
  const row = rows.find((r) => r.stages.some((s) => s.state === 'current'));
  const stage = row?.stages.find((s) => s.state === 'current');
  const topic = stage?.topics.find((t) => t.status !== 'COMPLETED');
  const weeks = Math.max(1, Math.ceil(totalMinutes / MINUTES_PER_WEEK));
  const percent = allDone ? 100 : plan.progress.percentComplete;
  const nextRound = rounds.find((r) => r.state === 'next') ?? null;
  const latest = [...rounds].reverse().find((r) => r.state === 'done') ?? null;

  const go = () => {
    if (allDone || !row) onFinal();
    else onOpenSkill(row.name, topic?.id);
  };
  const nextLabel = allDone
    ? 'Take the final test'
    : row
      ? `Open ${row.name} roadmap`
      : 'Continue';

  // Why this skill, in the candidate's own numbers. Each reading makes one whole
  // sentence on its own, so the round it blocks is only added where it reads.
  const standing = row ? standings.find((st) => st.name.toLowerCase() === row.name.toLowerCase()) : undefined;
  const latestScore = latest ? standing?.scores[latest.key] : undefined;
  const blocks = nextRound ? `, and it is blocking ${nextRound.key}` : '';
  const reason =
    standing?.trend != null && standing.trend < 0 && latest
      ? `it dropped to ${latestScore}% in ${latest.key}${blocks}`
      : latestScore != null
        ? `at ${latestScore}% it is your weakest skill${blocks}`
        : 'it is the first step in your plan';
  const verb = standing?.trend != null && standing.trend < 0 ? 'Fix' : latestScore != null ? 'Work on' : 'Start with';

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--primary)]">Your next step</p>
          <h3 className="mt-1.5 text-xl font-bold text-[var(--text)]">
            {allDone || !row ? (
              allDone ? (
                'Every step is done — take the final test'
              ) : (
                'Start your roadmap'
              )
            ) : (
              <>
                {verb} <span className="capitalize">{row.name}</span> first: {reason}
              </>
            )}
          </h3>
          <p className="mt-1.5 text-sm text-[var(--textSecondary)]">
            {row && stage && !allDone ? (
              <>
                You are at{' '}
                <span className="font-semibold capitalize text-[var(--text)]">
                  {row.name} · {stage.meta.title}
                </span>
                . About {weeks} week{weeks === 1 ? '' : 's'} to job-ready at 1 hour a day.
              </>
            ) : (
              `${rows.length} skill${rows.length === 1 ? '' : 's'} in your plan.`
            )}
          </p>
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
      <p className="mt-1.5 text-xs text-[var(--textSecondary)]">
        Roadmap {percent}% done · {plan.progress.topicsCompleted} of {plan.progress.topicsTotal} steps
      </p>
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
function RoundJourney({
  rounds,
  advancedTopics,
}: {
  rounds: Round[];
  advancedTopics: { skill: string; items: StepItem[] }[];
}) {
  const [showAdvancedTopics, setShowAdvancedTopics] = useState(false);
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
          const isNextAdvanced = round.key === 'L3' && round.state === 'next';
          const card = (
            <>
              <span
                className={`block text-xs font-bold uppercase tracking-wide ${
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
                ) : round.state === 'none' ? (
                  'No result'
                ) : (
                  <>
                    <Lock size={11} className="inline" /> Locked
                  </>
                )}
              </span>
              <span className="mt-1 block truncate text-sm font-semibold text-[var(--text)]" title={meta.name}>
                {meta.name}
              </span>
              {done ? (
                <>
                  <span className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold text-[var(--text)]">{round.score}%</span>
                    {round.delta != null && <Delta delta={round.delta} />}
                  </span>
                  <span className="mt-0.5 block text-xs text-[var(--textSecondary)]">
                    {meta.what}
                    {roundDate(round.completedAt) ? ` · ${roundDate(round.completedAt)}` : ''}
                  </span>
                </>
              ) : (
                <span className="mt-2 block text-xs text-[var(--textSecondary)]">
                  {round.state === 'none'
                    ? 'Not attempted, or not released to you yet'
                    : `${meta.what}${round.state === 'next' ? ' · finish the steps below to be ready' : ''}`}
                </span>
              )}
            </>
          );
          return (
            <li
              key={round.key}
              className={`flex h-full flex-col rounded-xl p-4 ${
                isLatest
                  ? 'border-2 border-[var(--primary)] bg-[var(--surface)]'
                  : done
                    ? 'border border-[var(--primary)]/30 bg-[var(--primary)]/5'
                    : round.state === 'next'
                      ? 'border border-dashed border-[var(--border)] bg-[var(--surfaceHover)]/40'
                      : 'border border-dashed border-[var(--border)] bg-[var(--surfaceHover)]/40 opacity-60'
              }`}
            >
              {isNextAdvanced ? (
                <button
                  type="button"
                  aria-expanded={showAdvancedTopics}
                  aria-controls="advanced-technical-topics"
                  onClick={() => setShowAdvancedTopics((shown) => !shown)}
                  className="flex h-full w-full flex-col rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                >
                  {card}
                  <span className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs font-semibold text-[var(--primary)]">
                    {showAdvancedTopics ? 'Hide advanced topics' : 'View advanced topics'}
                    <ChevronDown size={15} className={showAdvancedTopics ? 'rotate-180' : ''} />
                  </span>
                </button>
              ) : (
                card
              )}
            </li>
          );
        })}
      </ol>
      {showAdvancedTopics && (
        <div
          id="advanced-technical-topics"
          className="mt-4 rounded-xl border border-[var(--primary)]/25 bg-[var(--primary)]/5 p-4"
        >
          <h4 className="text-sm font-bold text-[var(--text)]">Advanced technical topics for your next round</h4>
          <p className="mt-1 text-xs text-[var(--textSecondary)]">
            These Advanced-stage lessons are selected from your interview-based roadmap.
          </p>
          {advancedTopics.length > 0 ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {advancedTopics.map((group) => (
                <section key={group.skill} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
                  <h5 className="text-xs font-bold capitalize text-[var(--text)]">{group.skill}</h5>
                  <ul className="mt-2 space-y-1">
                    {group.items.map((item) => (
                      <li key={item.key}>
                        <button
                          type="button"
                          onClick={item.open}
                          className="group flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm hover:bg-[var(--primary)]/5"
                        >
                          {item.done ? (
                            <CheckCircle2 size={14} className="shrink-0 text-[var(--primary)]" />
                          ) : (
                            <Circle size={14} className="shrink-0 text-[var(--textTertiary)]" />
                          )}
                          <span
                            className={`min-w-0 flex-1 ${
                              item.done
                                ? 'text-[var(--textSecondary)] line-through'
                                : 'text-[var(--text)] group-hover:text-[var(--primary)]'
                            }`}
                          >
                            {item.title}
                            {item.focus && !item.done && <FocusTag />}
                          </span>
                          <ArrowRight
                            size={13}
                            className="shrink-0 text-[var(--textTertiary)] opacity-0 transition group-hover:opacity-100"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-[var(--textSecondary)]">
              No Advanced-stage technical topics are available in your current roadmap yet.
            </p>
          )}
        </div>
      )}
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
function SkillStanding({
  standings,
  rounds,
  onOpenSkill,
}: {
  standings: Standing[];
  rounds: Round[];
  onOpenSkill?: (skillName: string) => void;
}) {
  const target = standings[0]?.target ?? 70;
  const columns = rounds.length > 0 ? rounds : [];
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <h3 className="text-base font-bold text-[var(--text)]">Where you stand, skill by skill</h3>
      <p className="mt-1 text-sm text-[var(--textSecondary)]">
        Your score for each skill in {columns.length === 1 ? 'the round you attempted' : 'each round you attempted'}.
        Target for this job: {target}%. Click any skill to open its focused roadmap.
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-sm">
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
              {onOpenSkill && <th className="px-3 py-2 text-right">Action</th>}
            </tr>
          </thead>
          <tbody>
            {standings.map((row) => (
              <tr
                key={row.name}
                onClick={onOpenSkill ? () => onOpenSkill(row.name) : undefined}
                className={`border-t border-[var(--border)] ${
                  onOpenSkill ? 'cursor-pointer transition hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20' : ''
                }`}
              >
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
                {onOpenSkill && (
                  <td className="px-3 py-3 text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenSkill(row.name);
                      }}
                      className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-bold text-[var(--primary)] hover:underline"
                    >
                      View roadmap <ArrowRight size={12} />
                    </button>
                  </td>
                )}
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

/** One thing to do inside a stage: a lesson from the interview or a tutorial chapter. */
interface StepItem {
  key: string;
  title: string;
  done: boolean;
  /** Came up weak in an interview: the candidate's highest-value work. */
  focus: boolean;
  open: () => void;
}

/** A stage's work, focus first, so the most important item is always the first one seen. */
function stageItems(
  row: SkillRow,
  stage: Stage,
  onOpenTopic: (id: string) => void,
  onTutorial: (s: string, t?: string) => void,
): StepItem[] {
  const lessons: StepItem[] = stage.topics.map((t) => ({
    key: `t:${t.id}`,
    title: t.title,
    done: t.status === 'COMPLETED',
    // Every interview lesson exists because the interview found the gap.
    focus: true,
    open: () => onOpenTopic(t.id),
  }));
  const chapters: StepItem[] = row.link
    ? stage.chapters.map((c) => ({
        key: `c:${c.topicKey}`,
        title: c.title,
        done: c.mastered,
        focus: c.suggested,
        open: () => onTutorial(row.link!.subjectKey, c.topicKey),
      }))
    : [];
  const all = [...lessons, ...chapters];
  return [
    ...all.filter((i) => i.focus && !i.done),
    ...all.filter((i) => !i.focus && !i.done),
    ...all.filter((i) => i.done),
  ];
}

/** "Weak in L1, L2 and L3", from the rounds where this skill scored under target. */
function weakIn(standing: Standing | undefined) {
  if (!standing) return null;
  const weak = ROUNDS.filter((r) => standing.scores[r] != null && (standing.scores[r] as number) < standing.target);
  if (weak.length === 0) return standing.label === 'Not tested' ? 'Not tested yet' : null;
  const list = weak.length === 1 ? weak[0] : `${weak.slice(0, -1).join(', ')} and ${weak[weak.length - 1]}`;
  return `Weak in ${list}`;
}

function weekRange(row: SkillRow) {
  const live = row.stages.filter((s) => s.state !== 'empty' && s.state !== 'done');
  if (live.length === 0) return null;
  const from = live[0].weekFrom;
  const to = live[live.length - 1].weekTo;
  return from === to ? `week ${from}` : `weeks ${from}–${to}`;
}

function FocusTag() {
  return (
    <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-md bg-[var(--error)]/10 px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-[var(--error)]">
      <Flame size={10} aria-hidden />
      Focus
    </span>
  );
}

/**
 * The plan, as the design lays it out: the skill the candidate is on is open as a
 * Basics → Intermediate → Advanced ladder, and every other skill is one line that
 * opens the same ladder. Focus topics — the ones an interview found weak — are
 * tagged and listed first in every stage.
 */
function Journey({
  rows,
  nextRound,
  standings,
  onOpenTopic,
  onTutorial,
}: {
  rows: SkillRow[];
  /** The round this plan prepares them for, when one is left. */
  nextRound: Round | null;
  standings: Standing[];
  onOpenTopic: (id: string) => void;
  onTutorial: (subjectKey: string, topicKey?: string) => void;
}) {
  const currentSkill = rows.find((r) => r.stages.some((s) => s.state === 'current'))?.name ?? rows[0]?.name;
  const [openSkills, setOpenSkills] = useState<string[]>(currentSkill ? [currentSkill] : []);
  const toggle = (name: string) =>
    setOpenSkills((o) => (o.includes(name) ? o.filter((n) => n !== name) : [...o, name]));

  return (
    <section className="space-y-3">
      <div className="mb-1">
        <h3 className="text-xl font-bold text-[var(--text)]">
          Your step-by-step plan{nextRound ? ` to clear ${nextRound.key} ${ROUND_META[nextRound.key].name}` : ''}
        </h3>
        <p className="mt-0.5 text-sm text-[var(--textSecondary)]">
          Weakest skill first. Each skill goes Basics → Intermediate → Advanced; topics marked <FocusTag /> came up weak
          in your interviews.
        </p>
      </div>

      <ol className="space-y-3">
        {rows.map((row, i) => {
          const standing = standings.find((s) => s.name.toLowerCase() === row.name.toLowerCase());
          return (
            <li key={row.name} id={`skill-${i + 1}`} className="scroll-mt-24">
              {openSkills.includes(row.name) ? (
                <SkillLadder
                  row={row}
                  index={i + 1}
                  standing={standing}
                  current={row.name === currentSkill}
                  onCollapse={() => toggle(row.name)}
                  onOpenTopic={onOpenTopic}
                  onTutorial={onTutorial}
                />
              ) : (
                <SkillLine
                  row={row}
                  index={i + 1}
                  onOpen={() => toggle(row.name)}
                  onOpenTopic={onOpenTopic}
                  onTutorial={onTutorial}
                />
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ── A skill, open: the three-stage ladder ───────────────────────────────────

function SkillLadder({
  row,
  index,
  standing,
  current,
  onCollapse,
  onOpenTopic,
  onTutorial,
}: {
  row: SkillRow;
  index: number;
  standing: Standing | undefined;
  current: boolean;
  onCollapse: () => void;
  onOpenTopic: (id: string) => void;
  onTutorial: (subjectKey: string, topicKey?: string) => void;
}) {
  const navigate = useNavigate();
  const stages = row.stages.filter((s) => s.state !== 'empty');
  const firstPending = stages.findIndex((s) => s.state !== 'done' && s.state !== 'current');
  const why = [weakIn(standing), weekRange(row)].filter(Boolean).join(' · ');

  return (
    <article
      className={`rounded-2xl bg-[var(--surface)] p-5 ${
        current ? 'border-2 border-[var(--primary)] shadow-sm' : 'border border-[var(--border)]'
      }`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onCollapse}
          className="flex flex-wrap items-baseline gap-2 text-left"
          aria-expanded
        >
          <span className="text-lg font-bold capitalize text-[var(--text)]">
            {index} · {row.name}
          </span>
          {row.gap?.currentScore != null && (
            <span className="text-sm font-semibold text-[var(--error)]">
              {row.gap.currentScore}% → {row.gap.targetScore}%
            </span>
          )}
        </button>
        <span className="flex flex-wrap items-center gap-3">
          {why && <span className="text-sm text-[var(--textSecondary)]">{why}</span>}
          <button
            type="button"
            onClick={() => onTutorial(row.name)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            <BookMarked size={13} /> View all {row.name} topics
          </button>
          {row.soft && (
            <button
              type="button"
              onClick={() => navigate(ROUTES.CANDIDATE.communication('speaking'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--primary)]/40 px-2.5 py-1 text-xs font-semibold text-[var(--primary)] hover:bg-[var(--primary)]/10"
            >
              <MessageCircle size={13} /> Practise speaking
            </button>
          )}
          <button
            type="button"
            onClick={onCollapse}
            aria-label={`Collapse ${row.name}`}
            className="rounded-md p-1 text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)]"
          >
            <ChevronDown size={16} className="rotate-180" />
          </button>
        </span>
      </header>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {stages.map((s, i) => (
          <StageBox
            key={s.meta.stage}
            stage={s}
            label={
              s.state === 'done'
                ? 'Done'
                : s.state === 'current'
                  ? 'You are here'
                  : i === firstPending
                    ? 'Next'
                    : 'Later'
            }
            items={stageItems(row, s, onOpenTopic, onTutorial)}
            moreInTutorial={row.link ? () => onTutorial(row.link!.subjectKey) : undefined}
          />
        ))}
      </div>
    </article>
  );
}

/** How many items a stage box lists before "+N more". */
const BOX_ITEMS = 5;

function StageBox({
  stage,
  label,
  items,
  moreInTutorial,
}: {
  stage: Stage;
  label: string;
  items: StepItem[];
  moreInTutorial?: () => void;
}) {
  const state = stage.state;
  const here = state === 'current';
  const done = state === 'done';
  const box = here
    ? 'border-2 border-[var(--primary)] bg-[var(--surface)]'
    : done
      ? 'border border-transparent bg-[var(--primary)]/5'
      : 'border border-dashed border-[var(--border)] bg-[var(--surfaceHover)]/30';
  const heading = here || done ? 'text-[var(--primary)]' : 'text-[var(--textSecondary)]';
  const shown = items.slice(0, BOX_ITEMS);
  const focusLeft = items.filter((i) => i.focus && !i.done).length;

  return (
    <div className={`flex flex-col rounded-xl p-4 ${box}`}>
      <p className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${heading}`}>
        {done ? <CheckCircle2 size={13} /> : here ? <CircleDot size={13} /> : null}
        {stage.meta.title} · {label}
      </p>
      {!done && focusLeft > 0 && (
        <p className="mt-1 text-[11px] font-semibold text-[var(--warning)]">
          {focusLeft} focus topic{focusLeft === 1 ? '' : 's'}
        </p>
      )}

      {items.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--textSecondary)]">No gap at this level.</p>
      ) : here ? (
        // The stage to work on: every item is its own link.
        <ul className="mt-2 space-y-1">
          {shown.map((it) => (
            <li key={it.key}>
              <button
                type="button"
                onClick={it.open}
                className="group flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-sm transition hover:bg-[var(--primary)]/5"
              >
                {it.done ? (
                  <CheckCircle2 size={14} className="shrink-0 text-[var(--primary)]" />
                ) : (
                  <Circle size={14} className="shrink-0 text-[var(--textTertiary)]" />
                )}
                <span
                  className={`min-w-0 flex-1 ${it.done ? 'text-[var(--textSecondary)] line-through' : 'text-[var(--text)] group-hover:text-[var(--primary)]'}`}
                >
                  {it.title}
                  {it.focus && !it.done && <FocusTag />}
                </span>
                <ArrowRight
                  size={13}
                  className="shrink-0 text-[var(--textTertiary)] opacity-0 transition group-hover:opacity-100"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        // Done and later stages read as a summary line, each name still a link.
        <p className={`mt-2 text-sm leading-relaxed ${done ? 'text-[var(--text)]' : 'text-[var(--textSecondary)]'}`}>
          {shown.map((it, n) => (
            <span key={it.key}>
              {n > 0 && ' · '}
              <button type="button" onClick={it.open} className="hover:text-[var(--primary)] hover:underline">
                {it.title}
              </button>
              {it.focus && !it.done && <FocusTag />}
            </span>
          ))}
        </p>
      )}

      {items.length > BOX_ITEMS && moreInTutorial && (
        <button
          type="button"
          onClick={moreInTutorial}
          className="mt-2 self-start text-xs font-semibold text-[var(--primary)] hover:underline"
        >
          +{items.length - BOX_ITEMS} more in the tutorial
        </button>
      )}
    </div>
  );
}

// ── A skill, shut: one line ─────────────────────────────────────────────────

function SkillLine({
  row,
  index,
  onOpen,
  onOpenTopic,
  onTutorial,
}: {
  row: SkillRow;
  index: number;
  onOpen: () => void;
  onOpenTopic: (id: string) => void;
  onTutorial: (subjectKey: string, topicKey?: string) => void;
}) {
  const done = row.stages.every((s) => s.state === 'done' || s.state === 'empty');
  const score = row.gap?.currentScore;
  const weeks = weekRange(row);
  // Each stage as one word, or its first focus topic when it has one — the
  // whole skill's route in a line: "Basics → REST APIs Focus → Security & JPA".
  const route = row.stages
    .filter((s) => s.state !== 'empty')
    .map((s) => {
      const focus = stageItems(row, s, onOpenTopic, onTutorial).find((i) => i.focus && !i.done);
      return { key: s.meta.stage, text: focus?.title ?? s.meta.title, focus: Boolean(focus) };
    });

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={false}
      className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-4 text-left transition hover:border-[var(--primary)]"
    >
      <span className="flex items-baseline gap-2">
        <span className="text-base font-bold capitalize text-[var(--text)]">
          {done && <CheckCircle2 size={15} className="mr-1 inline text-[var(--primary)]" />}
          {index} · {row.name}
        </span>
        {score != null && (
          <span className={`text-sm font-semibold ${score < 50 ? 'text-[var(--error)]' : 'text-[var(--warning)]'}`}>
            {score}% → {row.gap!.targetScore}%
          </span>
        )}
      </span>
      <span className="flex min-w-0 items-center gap-2 text-sm text-[var(--textSecondary)]">
        <span className="truncate">
          {route.map((r, n) => (
            <span key={r.key}>
              {n > 0 && ' → '}
              {r.focus ? (
                <>
                  {r.text} <b className="font-semibold text-[var(--text)]">Focus</b>
                </>
              ) : (
                r.text
              )}
            </span>
          ))}
          {weeks ? ` · ${weeks}` : done ? ' · completed' : ''}
        </span>
        <ChevronDown size={16} className="shrink-0" />
      </span>
    </button>
  );
}
