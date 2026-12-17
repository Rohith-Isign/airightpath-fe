import { Lock } from 'lucide-react';
import { TIER_DESCRIPTION, TIER_LABEL, type LearningTier } from '@/types/learning.types';

/**
 * Shown in place of a plan the admin has not enabled for this candidate.
 *
 * Plans (Learn, Grow, Career) are independent switches set in Admin → User
 * Management → Manage Access, so this names the one plan that is off and says
 * who can enable it. The server refuses the plan anyway; this is the
 * explanation, not the control.
 */
export function LockedModule({
  requiredTier,
  compact = false,
}: {
  requiredTier: Exclude<LearningTier, 'FREE'>;
  compact?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] text-center ${
        compact ? 'gap-2 p-5' : 'gap-3 p-10'
      }`}
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surfaceHover)]">
        <Lock className="h-5 w-5 text-[var(--textSecondary)]" />
      </span>
      <h3 className="text-base font-semibold text-[var(--text)]">The {TIER_LABEL[requiredTier]} plan is not enabled for you</h3>
      <p className="max-w-md text-sm text-[var(--textSecondary)]">
        {TIER_DESCRIPTION[requiredTier]}. Your released results stay available on My Results. Ask the iSignTech team to
        enable this plan.
      </p>
    </div>
  );
}
