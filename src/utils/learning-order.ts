import type { LearningTopic, SkillGapItem, SkillGapPriority } from '@/types/learning.types';

/**
 * Soft skills (communication, presentation, HR…) are studied after the technical
 * ones: a fresher is screened out on aptitude and coding first, so those lead the plan.
 */
const SOFT_SKILL =
  /communicat|soft skill|presentation|interpersonal|behavio|leadership|team ?work|attitude|english|managerial|etiquette|negotiat|\bhr\b/i;

export const isSoftSkill = (skillName: string) => SOFT_SKILL.test(skillName);

const PRIORITY_RANK: Record<SkillGapPriority, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

/**
 * The order to study the roadmap's skills in: technical before soft skills, then
 * higher priority first, then the bigger gap to the target first, then the plan's own order.
 */
export function orderSkills(topics: LearningTopic[], gaps: SkillGapItem[] = []): string[] {
  const names = Array.from(new Set(topics.map((t) => t.skillName)));
  const gapOf = (name: string) => gaps.find((g) => g.skillName.toLowerCase() === name.toLowerCase());
  const priorityOf = (name: string) =>
    PRIORITY_RANK[gapOf(name)?.priority ?? topics.find((t) => t.skillName === name)?.priority ?? 'MEDIUM'];
  const shortfall = (name: string) => {
    const g = gapOf(name);
    return g && g.currentScore != null ? g.targetScore - g.currentScore : 0;
  };
  return names
    .map((name, index) => ({ name, index }))
    .sort(
      (a, b) =>
        Number(isSoftSkill(a.name)) - Number(isSoftSkill(b.name)) ||
        priorityOf(a.name) - priorityOf(b.name) ||
        shortfall(b.name) - shortfall(a.name) ||
        a.index - b.index,
    )
    .map((x) => x.name);
}
