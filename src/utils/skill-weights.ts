export type SkillWeights = { categoryName: string; weight: number; description: string }[];
export const emptySkillWeights = (): SkillWeights => [];

export function validateSkillWeights(rows: SkillWeights): string | null {
  if (!rows.length) return null;
  if (rows.some(row => !row.categoryName.trim())) return 'Enter a name for every skill.';
  if (rows.some(row => !Number.isFinite(row.weight) || row.weight < 0 || row.weight > 100))
    return 'Each weight must be between 0 and 100.';
  if (new Set(rows.map(row => row.categoryName.trim().toLowerCase())).size !== rows.length)
    return 'Each skill must be unique.';
  if (Math.abs(rows.reduce((sum, row) => sum + row.weight, 0) - 100) > 0.001)
    return 'Skill weights must total 100%.';
  return null;
}
