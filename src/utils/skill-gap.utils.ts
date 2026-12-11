/**
 * Skill-gap analysis for the candidate's post-interview screen.
 *
 * Builds a ranked list of skill gaps from everything the candidate has already
 * been graded on — the interview just finished, their earlier interviews and
 * their aptitude assessments — rather than from this one interview alone. A
 * skill that was weak once may be a bad day; one that is weak every time is
 * what to study first, so recurrence raises priority.
 *
 * Pure functions only (no React, no I/O) so the numbers stay testable and the
 * same whichever screen shows them. Every gap traces back to graded evidence:
 * nothing here invents a skill.
 */
import type { VoiceEvaluationResult } from '@/types/interview.types';
import type { AptitudeAnswer } from '@/types/result.types';
import type { SkillGapPriority } from '@/types/learning.types';

/** A score, out of 100, at or above which a skill is not a gap. Used when the evaluation names no pass mark. */
export const DEFAULT_TARGET_SCORE = 70;

export type EvidenceSource = 'INTERVIEW' | 'APTITUDE';

/** One graded observation of one skill, from one interview or assessment. */
export interface SkillObservation {
  skill: string;
  /** 0-100. */
  score: number;
  source: EvidenceSource;
  /** Where it came from, for display: "Technical Round · DEV-001". */
  origin: string;
  /** ISO date, when known; observations with none sort as oldest. */
  date?: string;
  /** What the grader said about it, when it said anything. */
  note?: string;
  /** True when the skill was required by the job and not shown at all. */
  notShown?: boolean;
}

export type GapTrend = 'IMPROVING' | 'DECLINING' | 'STEADY' | 'NEW';

export interface SkillGap {
  /** Normalised key, stable across spellings ("Node.js" and "node js" collide on purpose). */
  key: string;
  skill: string;
  /** The most recent score, 0-100. */
  currentScore: number;
  targetScore: number;
  priority: SkillGapPriority;
  trend: GapTrend;
  /** How many graded observations fell below target. */
  timesBelowTarget: number;
  /** How many graded observations there were in total. */
  observations: number;
  /** Newest first. */
  evidence: SkillObservation[];
  /** What to do about it, from the grader's improvement plan when it gave one. */
  recommendation?: string;
}

export interface SkillGapAnalysis {
  /** Worst first: priority, then lowest score. */
  gaps: SkillGap[];
  /** Skills at or above target in their latest observation — shown so the page is not all bad news. */
  strengths: { skill: string; score: number }[];
  /** How many interviews and assessments the analysis drew on. */
  interviewsConsidered: number;
  assessmentsConsidered: number;
}

export interface InterviewEvidenceInput {
  evaluation?: VoiceEvaluationResult | null;
  jobPrefix?: string;
  roundLabel?: string;
  /** When it took place, ISO. */
  date?: string;
}

export interface AptitudeEvidenceInput {
  jobPrefix?: string;
  answers: AptitudeAnswer[];
  date?: string;
}

// ── Helpers ─────────────────────────────────────────────────────────────

/** "Node.js ", "node js" and "NODE.JS" are one skill. */
export function skillKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, ' ')
    .trim();
}

const toTime = (iso?: string): number => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? 0 : t;
};

/** Interview scores are out of 10; the analysis works out of 100. Clamped, so a stray 11 cannot read as 110%. */
const fromTen = (score: number): number => Math.max(0, Math.min(100, Math.round(score * 10)));

const originOf = (parts: (string | undefined)[]): string => parts.filter(Boolean).join(' · ');

// ── Extraction ──────────────────────────────────────────────────────────

/** Every graded observation of a skill in one interview's evaluation. */
export function observationsFromInterview(input: InterviewEvidenceInput): SkillObservation[] {
  const ev = input.evaluation;
  if (!ev) return [];
  const origin = originOf([input.roundLabel, input.jobPrefix]) || 'Interview';
  const date = input.date;
  const out: SkillObservation[] = [];
  const seen = new Set<string>();

  const push = (obs: SkillObservation) => {
    const key = skillKey(obs.skill);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(obs);
  };

  // The job's own required skills are the most specific evidence, so they go first and win a name clash.
  for (const s of ev.skillScores ?? []) {
    // A skill no question tested is "not assessed", which is not the same as a zero.
    if (s.assessed === false || !s.skill) continue;
    push({
      skill: s.skill,
      score: fromTen(s.score),
      source: 'INTERVIEW',
      origin,
      date,
      note: s.feedback ?? undefined,
    });
  }

  for (const c of ev.categoryScores ?? []) {
    if (!c.category) continue;
    // A category with no questions behind it carries no verdict.
    if (c.questionNumbers && c.questionNumbers.length === 0) continue;
    push({
      skill: c.category,
      score: fromTen(c.score),
      source: 'INTERVIEW',
      origin,
      date,
      note: c.feedback || undefined,
    });
  }

  // Core skills the job needs that the candidate did not show at all.
  for (const skill of ev.missingCoreSkills ?? []) {
    if (!skill) continue;
    push({
      skill,
      score: 0,
      source: 'INTERVIEW',
      origin,
      date,
      note: 'Required for this role but not demonstrated in the interview.',
      notShown: true,
    });
  }

  return out;
}

/** Aptitude accuracy per category — a category is only a skill once there are enough questions to say. */
export function observationsFromAptitude(input: AptitudeEvidenceInput, minQuestions = 3): SkillObservation[] {
  const byCategory = new Map<string, { label: string; right: number; total: number }>();
  for (const a of input.answers) {
    const label = a.category?.trim();
    if (!label || a.isCorrect === undefined) continue;
    const key = skillKey(label);
    const row = byCategory.get(key) ?? { label, right: 0, total: 0 };
    row.total += 1;
    if (a.isCorrect) row.right += 1;
    byCategory.set(key, row);
  }
  const origin = originOf(['Aptitude', input.jobPrefix]);
  return [...byCategory.values()]
    .filter((r) => r.total >= minQuestions)
    .map((r) => ({
      skill: r.label,
      score: Math.round((r.right / r.total) * 100),
      source: 'APTITUDE' as const,
      origin,
      date: input.date,
      note: `${r.right} of ${r.total} questions correct.`,
    }));
}

// ── Analysis ────────────────────────────────────────────────────────────

function trendOf(newestFirst: SkillObservation[]): GapTrend {
  if (newestFirst.length < 2) return 'NEW';
  const delta = newestFirst[0].score - newestFirst[1].score;
  if (delta >= 8) return 'IMPROVING';
  if (delta <= -8) return 'DECLINING';
  return 'STEADY';
}

function priorityOf(current: number, target: number, timesBelow: number, trend: GapTrend): SkillGapPriority {
  const shortfall = target - current;
  // Far below target, or below it repeatedly and not recovering: study this first.
  if (shortfall >= 30 || (timesBelow >= 2 && trend !== 'IMPROVING' && shortfall >= 15)) return 'HIGH';
  if (shortfall >= 15 || timesBelow >= 2) return 'MEDIUM';
  return 'LOW';
}

const PRIORITY_RANK: Record<SkillGapPriority, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

/** The grader's own advice for a skill, looked up by name in the evaluations' improvement plans (newest first). */
function recommendationFor(key: string, evaluations: (VoiceEvaluationResult | null | undefined)[]): string | undefined {
  for (const ev of evaluations) {
    for (const item of ev?.improvementPlan ?? []) {
      if (item.skill && skillKey(item.skill) === key && item.action) return item.action;
    }
  }
  return undefined;
}

/**
 * Turns the candidate's graded history into a ranked list of skill gaps.
 *
 * `interviews` should be newest first, with the interview just finished (if it
 * is not already in the history) at the front. The target for a skill is the
 * pass mark of its most recent interview, or {@link DEFAULT_TARGET_SCORE}.
 */
export function analyzeSkillGaps(
  interviews: InterviewEvidenceInput[],
  aptitude: AptitudeEvidenceInput[] = [],
): SkillGapAnalysis {
  const target = clampTarget(interviews.find((i) => i.evaluation?.passMark != null)?.evaluation?.passMark);

  const all: SkillObservation[] = [
    ...interviews.flatMap(observationsFromInterview),
    ...aptitude.flatMap((a) => observationsFromAptitude(a)),
  ];

  const grouped = new Map<string, SkillObservation[]>();
  for (const obs of all) {
    const key = skillKey(obs.skill);
    const list = grouped.get(key);
    if (list) list.push(obs);
    else grouped.set(key, [obs]);
  }

  const evaluations = interviews.map((i) => i.evaluation);
  const gaps: SkillGap[] = [];
  const strengths: { skill: string; score: number }[] = [];

  for (const [key, list] of grouped) {
    // Newest first; the sort is stable, so equal dates keep the order they were given in (interviews are newest first).
    const evidence = [...list].sort((a, b) => toTime(b.date) - toTime(a.date));
    const latest = evidence[0];
    if (latest.score >= target) {
      strengths.push({ skill: latest.skill, score: latest.score });
      continue;
    }
    const timesBelow = evidence.filter((e) => e.score < target).length;
    const trend = trendOf(evidence);
    gaps.push({
      key,
      skill: latest.skill,
      currentScore: latest.score,
      targetScore: target,
      priority: priorityOf(latest.score, target, timesBelow, trend),
      trend,
      timesBelowTarget: timesBelow,
      observations: evidence.length,
      evidence,
      recommendation: recommendationFor(key, evaluations),
    });
  }

  gaps.sort(
    (a, b) =>
      PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
      a.currentScore - b.currentScore ||
      a.skill.localeCompare(b.skill),
  );
  strengths.sort((a, b) => b.score - a.score);

  return {
    gaps,
    strengths,
    interviewsConsidered: interviews.filter((i) => i.evaluation).length,
    assessmentsConsidered: aptitude.length,
  };
}

/** A pass mark outside 1-100 is a data error, not a target. */
function clampTarget(passMark?: number | null): number {
  return passMark != null && passMark >= 1 && passMark <= 100 ? Math.round(passMark) : DEFAULT_TARGET_SCORE;
}

// ── Per-level report (L1 – L4) ──────────────────────────────────────────

export type LevelKey = 'L1' | 'L2' | 'L3' | 'L4';

export interface LevelReport {
  level: LevelKey;
  title: string;
  /** How many graded attempts the level has. 0 means the candidate has not reached it. */
  attempts: number;
  analysis: SkillGapAnalysis | null;
}

export interface LevelInterviewInput extends InterviewEvidenceInput {
  /** The round the interview belonged to; schedules from before rounds existed are L2. */
  round?: string;
}

export interface CodingEvidenceInput {
  jobPrefix?: string;
  /** 0-100. */
  percentage: number;
  date?: string;
}

const ROUND_TO_LEVEL: Record<string, LevelKey> = {
  L2_TECHNICAL: 'L2',
  L3_ADVANCED_TECHNICAL: 'L3',
  L4_MANAGERIAL: 'L4',
};

const LEVEL_TITLES: Record<LevelKey, string> = {
  L1: 'Assessments (Aptitude & Coding)',
  L2: 'Technical Interview',
  L3: 'Advanced Technical Interview',
  L4: 'Managerial Interview',
};

/**
 * Coding results carry one score, not a per-skill breakdown, so "Coding" is a
 * single skill whose latest score decides whether it is a strength or a gap.
 */
function addCoding(base: SkillGapAnalysis | null, coding: CodingEvidenceInput[]): SkillGapAnalysis | null {
  if (coding.length === 0) return base;
  const analysis: SkillGapAnalysis = base
    ? { ...base, gaps: [...base.gaps], strengths: [...base.strengths] }
    : { gaps: [], strengths: [], interviewsConsidered: 0, assessmentsConsidered: 0 };
  const evidence: SkillObservation[] = [...coding]
    .sort((a, b) => toTime(b.date) - toTime(a.date))
    .map((c) => ({
      skill: 'Coding',
      score: Math.round(c.percentage),
      source: 'APTITUDE' as const,
      origin: originOf(['Coding', c.jobPrefix]),
      date: c.date,
    }));
  const latest = evidence[0];
  analysis.assessmentsConsidered += coding.length;
  if (latest.score >= DEFAULT_TARGET_SCORE) {
    analysis.strengths.push({ skill: 'Coding', score: latest.score });
    analysis.strengths.sort((a, b) => b.score - a.score);
  } else {
    const timesBelow = evidence.filter((e) => e.score < DEFAULT_TARGET_SCORE).length;
    const trend = trendOf(evidence);
    analysis.gaps.push({
      key: 'coding',
      skill: 'Coding',
      currentScore: latest.score,
      targetScore: DEFAULT_TARGET_SCORE,
      priority: priorityOf(latest.score, DEFAULT_TARGET_SCORE, timesBelow, trend),
      trend,
      timesBelowTarget: timesBelow,
      observations: evidence.length,
      evidence,
    });
    analysis.gaps.sort(
      (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.currentScore - b.currentScore,
    );
  }
  return analysis;
}

/**
 * One report per level — L1 (aptitude and coding), then each interview round —
 * and an overall report across all of them. Every number is a graded result;
 * a level with no attempts has a null analysis rather than invented content.
 */
export function buildLevelReports(input: {
  interviews: LevelInterviewInput[];
  aptitude: AptitudeEvidenceInput[];
  coding: CodingEvidenceInput[];
}): { overall: SkillGapAnalysis | null; levels: LevelReport[] } {
  const { interviews, aptitude, coding } = input;
  const graded = interviews.filter((i) => i.evaluation);

  const l1 = addCoding(aptitude.length ? analyzeSkillGaps([], aptitude) : null, coding);
  const levels: LevelReport[] = [
    { level: 'L1', title: LEVEL_TITLES.L1, attempts: aptitude.length + coding.length, analysis: l1 },
  ];

  for (const level of ['L2', 'L3', 'L4'] as const) {
    const rows = graded.filter((i) => (ROUND_TO_LEVEL[i.round ?? 'L2_TECHNICAL'] ?? 'L2') === level);
    levels.push({
      level,
      title: LEVEL_TITLES[level],
      attempts: rows.length,
      analysis: rows.length ? analyzeSkillGaps(rows) : null,
    });
  }

  const hasAny = graded.length > 0 || aptitude.length > 0 || coding.length > 0;
  const overall = hasAny
    ? addCoding(analyzeSkillGaps(graded, aptitude), coding)
    : null;
  return { overall, levels };
}
