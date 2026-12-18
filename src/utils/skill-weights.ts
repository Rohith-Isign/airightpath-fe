import { INTERVIEW_ROUND_LABELS, type InterviewRound } from '@/types/interview.types';

export const SKILL_ROUNDS: InterviewRound[] = ['L2_TECHNICAL', 'L3_ADVANCED_TECHNICAL', 'L4_MANAGERIAL'];
export type SkillWeights = Record<InterviewRound, { categoryName: string; weight: number; description: string }[]>;
export const emptySkillWeights = (): SkillWeights => ({ L2_TECHNICAL: [], L3_ADVANCED_TECHNICAL: [], L4_MANAGERIAL: [] });
export function validateSkillWeights(value: SkillWeights): string | null {
  for (const round of SKILL_ROUNDS) {
    const rows = value[round];
    if (!rows.length) continue;
    if (rows.some(row => !row.categoryName.trim() || !Number.isFinite(row.weight) || row.weight <= 0 || row.weight > 100))
      return `${INTERVIEW_ROUND_LABELS[round]}: enter a skill and a weight greater than 0 and at most 100.`;
    if (new Set(rows.map(row => row.categoryName.trim().toLowerCase())).size !== rows.length)
      return `${INTERVIEW_ROUND_LABELS[round]}: each skill must be unique.`;
    if (Math.abs(rows.reduce((sum, row) => sum + row.weight, 0) - 100) > 0.001)
      return `${INTERVIEW_ROUND_LABELS[round]}: weights must total 100%.`;
  }
  return null;
}

