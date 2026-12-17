import type { QuestionRow } from './interview-questions.utils';
import type { InterviewRound, TechnicalLevel, VoiceEvaluationResult } from '../types/interview.types';

export const TECHNICAL_LEVELS = ['BASIC', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'] as const;
export type AssessedLevel = typeof TECHNICAL_LEVELS[number];
export interface LevelStat {
  count: number;
  answered: number;
  correct: number;
  judged: number;
  percent: number | null;
}

export function levelStats(rows: QuestionRow[]): Record<AssessedLevel, LevelStat> {
  return Object.fromEntries(TECHNICAL_LEVELS.map(level => {
    const atLevel = rows.filter(row => row.level === level);
    const rated = atLevel.filter(row => row.skipped || (row.answered && row.score != null));
    const scores = rated.map(row => row.skipped ? 0 : row.score!);
    return [level, {
      count: atLevel.length,
      answered: atLevel.filter(row => row.answered).length,
      correct: rated.filter(row => !row.skipped && (row.correct ?? row.score! >= 6)).length,
      judged: rated.length,
      percent: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length * 10) : null,
    }];
  })) as Record<AssessedLevel, LevelStat>;
}

/** No inferred credit for levels below a demonstrated level, or for untagged questions. */
export function demonstratedLevels(rows: QuestionRow[]): AssessedLevel[] {
  const stats = levelStats(rows);
  const shown: AssessedLevel[] = [];
  for (const level of TECHNICAL_LEVELS) {
    if (!stats[level].judged) continue;
    if (stats[level].correct / stats[level].judged < 0.6) break;
    shown.push(level);
  }
  return shown;
}

export function highestRecordedLevel(rows: QuestionRow[]): TechnicalLevel | null {
  if (!rows.some(row => row.level != null)) return null;
  const levels = demonstratedLevels(rows);
  return levels[levels.length - 1] ?? 'NONE';
}

const skillKey = (skill: string) => skill.toLowerCase().replace(/[^a-z0-9+#]/g, '');

/** Display validation for older stored results too; never manufacture missing transcript metadata. */
export function withRecordedLevelEvidence(
  evaluation: VoiceEvaluationResult, rows: QuestionRow[], round?: InterviewRound,
): VoiceEvaluationResult {
  const skills = evaluation.skillScores?.map(skill => {
    const mine = rows.filter(row => row.skill != null
      ? skillKey(row.skill) === skillKey(skill.skill)
      : (skill.questionNumbers ?? []).includes(row.number));
    return { ...skill, highestLevel: highestRecordedLevel(mine), questionNumbers: mine.map(row => row.number),
      ...(round === 'L3_ADVANCED_TECHNICAL' ? { assessed: mine.some(row =>
        (row.level === 'ADVANCED' || row.level === 'EXPERT') && (row.skipped || (row.answered && row.score != null))) } : {}),
    };
  });
  const categories = evaluation.categoryScores.map(category => ({ ...category,
    highestLevel: highestRecordedLevel(rows.filter(row => (category.questionNumbers ?? []).includes(row.number))),
  }));
  const result = { ...evaluation, skillScores: skills, categoryScores: categories };
  if (round !== 'L3_ADVANCED_TECHNICAL') return result;
  const required = skills?.map(skill => skillKey(skill.skill)) ?? [];
  const rated = rows.filter(row => row.skill && required.includes(skillKey(row.skill)) &&
    (row.level === 'ADVANCED' || row.level === 'EXPERT') &&
    (row.skipped || (row.answered && row.score != null)));
  const complete = required.length > 0 && required.every(skill => rated.some(row => skillKey(row.skill!) === skill)) &&
    rated.some(row => row.level === 'ADVANCED') &&
    (rated.some(row => row.level === 'EXPERT') || evaluation.meetsPassMark === false);
  const averages = required.flatMap(skill => {
    const mine = rated.filter(row => skillKey(row.skill!) === skill);
    return mine.length ? [mine.reduce((sum, row) => sum + (row.skipped ? 0 : row.score!), 0) / mine.length] : [];
  });
  const assessedScore = averages.length ? averages.reduce((sum, score) => sum + score, 0) / averages.length : null;
  const verified = { ...result, assessedScore, coverage: required.length ? averages.length / required.length : 0 };
  // Preserve backend evidence decisions; do not append a second version of its warning.
  if (complete || evaluation.evidenceLevel === 'INSUFFICIENT') return verified;
  const reason = 'L3 suitability is not established: recorded Advanced/Expert answers do not cover the job requirements. Unrecorded or unasked levels receive no achievement credit.';
  return { ...verified, evidenceLevel: 'INSUFFICIENT', meetsPassMark: null, recommendation: null,
    confidence: null, verdict: null, observedSeniority: null, needsHumanReview: true,
    resultReason: reason, reviewReasons: [...new Set([...(result.reviewReasons ?? []), reason])],
  };
}

/** An earned score and a suitability decision are independent. Null means no recorded scoring evidence. */
export function earnedInterviewScore(evaluation: VoiceEvaluationResult): number | null {
  if (evaluation.evidenceLevel === 'INSUFFICIENT' && evaluation.assessedScore == null) return null;
  return Number.isFinite(evaluation.overallScore) ? evaluation.overallScore : null;
}
