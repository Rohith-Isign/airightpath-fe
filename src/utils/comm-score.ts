/** Text colour for a 0–100 communication score. */
export function scoreTone(score: number | null | undefined) {
  if (score == null) return 'text-[var(--textSecondary)]';
  if (score >= 75) return 'text-emerald-600';
  if (score >= 50) return 'text-[var(--warning)]';
  return 'text-[var(--error)]';
}
