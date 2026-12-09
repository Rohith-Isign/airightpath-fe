import { useEffect, useState } from 'react';
import { BookOpen, Briefcase, GraduationCap, Loader2, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { LearningPlanTier, ModuleEntitlement } from '@/types/learning.types';

interface LearningAccessPanelProps {
  candidateEmail: string;
  jobPrefix: string;
  /** Optional score summary to help the admin decide which modules to unlock. */
  scoreSummary?: string;
}

/**
 * Admin Result-Based Learning Access Control Panel (`RP-024`).
 *
 * Business Logic:
 * - Placed inside Admin Assessment & Interview Result Detail screens so admins can
 *   immediately grant `LEARN`, `GROW`, and `CAREER` access after reviewing a candidate's
 *   L1/L2/L3 performance.
 * - Supports `FREE_PROMO` (current launch phase) and `PAID` (future monetization tier).
 */
export function LearningAccessPanel({
  candidateEmail,
  jobPrefix,
  scoreSummary,
}: LearningAccessPanelProps) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [learnEnabled, setLearnEnabled] = useState(false);
  const [growEnabled, setGrowEnabled] = useState(false);
  const [careerEnabled, setCareerEnabled] = useState(false);
  const [planTier, setPlanTier] = useState<LearningPlanTier>('FREE_PROMO');
  const [adminNote, setAdminNote] = useState('');
  const [existing, setExisting] = useState<ModuleEntitlement | null>(null);

  useEffect(() => {
    if (!candidateEmail || !jobPrefix) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const record = await learningService.getCandidateEntitlements(jobPrefix, candidateEmail);
        if (cancelled) return;
        setExisting(record);
        if (record) {
          setLearnEnabled(record.learnEnabled);
          setGrowEnabled(record.growEnabled);
          setCareerEnabled(record.careerEnabled);
          setPlanTier(record.planTier);
          setAdminNote(record.adminNote ?? '');
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof LearningServiceError ? err.message : 'Could not load learning access status.';
          showToast(msg, 'error');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [candidateEmail, jobPrefix, showToast]);

  const handleSave = async () => {
    if (!candidateEmail || !jobPrefix || saving) return;
    setSaving(true);
    try {
      const updated = await learningService.grantCandidateEntitlements({
        candidateEmail,
        jobPrefix,
        learnEnabled,
        growEnabled,
        careerEnabled,
        planTier,
        adminNote: adminNote.trim() || undefined,
      });
      setExisting(updated);
      showToast('Candidate learning module access updated.', 'success');
    } catch (err) {
      const msg = err instanceof LearningServiceError ? err.message : 'Failed to save learning access.';
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-5 w-5 text-[var(--primary)]" />
            Phase 3 Learning Access Control (Learn · Grow · Career)
          </CardTitle>
          <Badge variant={existing?.status === 'GRANTED' ? 'success' : 'info'} size="sm">
            {existing?.status === 'GRANTED' ? `Granted (${existing.planTier})` : 'Not Granted'}
          </Badge>
        </div>
        {scoreSummary && (
          <p className="text-xs text-[var(--textSecondary)]">{scoreSummary}</p>
        )}
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center gap-2 py-4 text-sm text-[var(--textSecondary)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading module entitlements...</span>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-3">
                <input
                  type="checkbox"
                  checked={learnEnabled}
                  onChange={(e) => setLearnEnabled(e.target.checked)}
                  className="mt-1"
                />
                <div>
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
                    <BookOpen className="h-4 w-4 text-[var(--primary)]" />
                    Learn
                  </span>
                  <p className="text-xs text-[var(--textSecondary)]">
                    Skill-gap roadmap, AI Chatbot, notes &amp; practice
                  </p>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-3">
                <input
                  type="checkbox"
                  checked={growEnabled}
                  onChange={(e) => setGrowEnabled(e.target.checked)}
                  className="mt-1"
                />
                <div>
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
                    <GraduationCap className="h-4 w-4 text-indigo-500" />
                    Grow
                  </span>
                  <p className="text-xs text-[var(--textSecondary)]">
                    AI Professor interactive concept trainer
                  </p>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-3">
                <input
                  type="checkbox"
                  checked={careerEnabled}
                  onChange={(e) => setCareerEnabled(e.target.checked)}
                  className="mt-1"
                />
                <div>
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
                    <Briefcase className="h-4 w-4 text-emerald-500" />
                    Career
                  </span>
                  <p className="text-xs text-[var(--textSecondary)]">
                    Career plans, readiness &amp; Reassessment
                  </p>
                </div>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--textSecondary)]">
                  Program Tier
                </label>
                <select
                  value={planTier}
                  onChange={(e) => setPlanTier(e.target.value as LearningPlanTier)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface1)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--primary)]"
                >
                  <option value="FREE_PROMO">Free Promo (Current Beta Access)</option>
                  <option value="PAID">Paid Plan (Future Tier)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--textSecondary)]">
                  Admin Guidance Note (Optional)
                </label>
                <input
                  type="text"
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                  placeholder="e.g., Focus on Spring Security & STAR examples"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface1)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--primary)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[var(--textTertiary)]">
                Candidate: <strong>{candidateEmail}</strong> ({jobPrefix})
              </span>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? 'Saving Access...' : 'Save Learning Access'}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
