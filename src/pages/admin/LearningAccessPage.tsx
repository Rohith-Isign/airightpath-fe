import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  CheckCircle2,
  GraduationCap,
  Loader2,
  Lock,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useToast } from '@/components/ui/Toast';
import { LearningServiceError, learningService } from '@/services/learning.service';
import { userService } from '@/services/user.service';
import type { LearningPlanTier, ModuleEntitlement } from '@/types/learning.types';
import type { UsersDto } from '@/types/user.types';

/**
 * Admin Learning Access Management Page.
 *
 * Business Logic:
 * - Lists every registered candidate (`userService.getAll`) so Admins can directly
 *   **Enable** or **Disable** access to `Learn`, `Grow`, and `Career` plans per
 *   candidate without needing prior exam/interview results.
 * - Supports `FREE_PROMO` (current Beta launch) and `PAID` (future monetization tier).
 * - Candidates only see & open plans that an Admin has enabled for their email.
 */
export function LearningAccessPage() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [candidates, setCandidates] = useState<UsersDto[]>([]);
  const [entitlementsByEmail, setEntitlementsByEmail] = useState<Record<string, ModuleEntitlement>>(
    {},
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [savingEmail, setSavingEmail] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, allAccess] = await Promise.all([
        userService.getAll({ page: 0, size: 100 }).catch(() => null),
        learningService.listAllEntitlements().catch(() => []),
      ]);

      const fetchedUsers = usersRes?.data?.content ?? [];
      setCandidates(fetchedUsers);

      const map: Record<string, ModuleEntitlement> = {};
      for (const item of allAccess) {
        const key = item.candidateEmail.toLowerCase();
        // Prefer GLOBAL or most recently granted record
        if (!map[key] || item.jobPrefix === 'GLOBAL') {
          map[key] = item;
        }
      }
      setEntitlementsByEmail(map);
    } catch (err) {
      const msg =
        err instanceof LearningServiceError ? err.message : 'Failed to load candidate access list.';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const updateAccess = async (
    email: string,
    patch: Partial<{
      learnEnabled: boolean;
      growEnabled: boolean;
      careerEnabled: boolean;
      planTier: LearningPlanTier;
    }>,
  ) => {
    const key = email.toLowerCase();
    const existing = entitlementsByEmail[key];
    const nextLearn = patch.learnEnabled ?? existing?.learnEnabled ?? false;
    const nextGrow = patch.growEnabled ?? existing?.growEnabled ?? false;
    const nextCareer = patch.careerEnabled ?? existing?.careerEnabled ?? false;
    const nextTier = patch.planTier ?? existing?.planTier ?? 'FREE_PROMO';

    setSavingEmail(key);
    try {
      const saved = await learningService.grantCandidateEntitlements({
        candidateEmail: email,
        jobPrefix: existing?.jobPrefix || 'GLOBAL',
        learnEnabled: nextLearn,
        growEnabled: nextGrow,
        careerEnabled: nextCareer,
        planTier: nextTier,
        adminNote: 'Updated by Admin from Learning Access Management.',
      });
      setEntitlementsByEmail((prev) => ({ ...prev, [key]: saved }));
      showToast(`Updated learning permissions for ${email}.`, 'success');
    } catch (err) {
      const msg =
        err instanceof LearningServiceError
          ? err.message
          : 'Could not update candidate learning permissions.';
      showToast(msg, 'error');
    } finally {
      setSavingEmail(null);
    }
  };

  // Merge registered candidates + any email already stored in entitlements
  const mergedCandidates = useMemo(() => {
    const seen = new Set<string>();
    const list: UsersDto[] = [];
    for (const c of candidates) {
      const key = c.email.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(c);
      }
    }
    for (const key of Object.keys(entitlementsByEmail)) {
      if (!seen.has(key)) {
        const ent = entitlementsByEmail[key];
        seen.add(key);
        list.push({
          firstName: ent.candidateEmail.split('@')[0],
          lastName: '',
          email: ent.candidateEmail,
          mobileNumber: '',
          enabled: true,
        });
      }
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) => {
      const fullName = `${c.firstName} ${c.lastName}`.toLowerCase();
      return fullName.includes(q) || c.email.toLowerCase().includes(q);
    });
  }, [candidates, entitlementsByEmail, searchQuery]);

  if (loading) {
    return (
      <div className="flex min-h-[360px] items-center justify-center p-6">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      {/* Header */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--cardBg)] p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[var(--primary)]" />
            <h1 className="text-xl font-bold text-[var(--text)]">
              Learning Program Access Control
            </h1>
            <Badge variant="success" size="sm">
              Free Beta / Paid Ready
            </Badge>
          </div>
          <p className="text-sm text-[var(--textSecondary)]">
            Enable or disable candidate permissions for <strong>Learn</strong>,{' '}
            <strong>Grow</strong>, and <strong>Career</strong> plans. Candidates can access only the
            plans you enable here.
          </p>
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--textTertiary)]" />
          <input
            type="text"
            name="learning-candidate-search"
            autoComplete="off"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search candidate by name or email..."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--cardBg)] py-2.5 pl-9 pr-4 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
          />
        </div>
        {searchQuery && (
          <Button variant="outline" size="sm" onClick={() => setSearchQuery('')}>
            Show All Candidates
          </Button>
        )}
      </div>

      {/* Candidate Access List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserCheck className="h-4 w-4 text-[var(--primary)]" />
            Candidates ({mergedCandidates.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {mergedCandidates.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] p-8 text-center text-sm text-[var(--textSecondary)]">
              No candidates found. Use <strong>Enable by Email</strong> above to grant access to a
              candidate directly.
            </div>
          ) : (
            mergedCandidates.map((candidate) => {
              const key = candidate.email.toLowerCase();
              const ent = entitlementsByEmail[key];
              const learnOn = Boolean(ent?.learnEnabled && ent?.status === 'GRANTED');
              const growOn = Boolean(ent?.growEnabled && ent?.status === 'GRANTED');
              const careerOn = Boolean(ent?.careerEnabled && ent?.status === 'GRANTED');
              const allOn = learnOn && growOn && careerOn;
              const anyOn = learnOn || growOn || careerOn;
              const isSaving = savingEmail === key;

              return (
                <div
                  key={candidate.email}
                  className="flex flex-col gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--text)]">
                        {`${candidate.firstName} ${candidate.lastName}`.trim() || candidate.email}
                      </span>
                      {anyOn ? (
                        <Badge variant="success" size="sm">
                          <CheckCircle2 className="mr-1 h-3 w-3" />
                          Access Enabled
                        </Badge>
                      ) : (
                        <Badge variant="warning" size="sm">
                          <Lock className="mr-1 h-3 w-3" />
                          Disabled
                        </Badge>
                      )}
                      {ent && (
                        <Badge variant="info" size="sm">
                          {ent.planTier === 'PAID' ? 'Paid Tier' : 'Free (Beta)'}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-[var(--textSecondary)]">{candidate.email}</p>
                  </div>

                  {/* Per-plan Enable / Disable Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant={learnOn ? 'primary' : 'outline'}
                      disabled={isSaving}
                      onClick={() => updateAccess(candidate.email, { learnEnabled: !learnOn })}
                    >
                      <BookOpen className="mr-1.5 h-3.5 w-3.5" />
                      Learn: {learnOn ? 'Enabled' : 'Disabled'}
                    </Button>

                    <Button
                      size="sm"
                      variant={growOn ? 'primary' : 'outline'}
                      disabled={isSaving}
                      onClick={() => updateAccess(candidate.email, { growEnabled: !growOn })}
                    >
                      <GraduationCap className="mr-1.5 h-3.5 w-3.5" />
                      Grow: {growOn ? 'Enabled' : 'Disabled'}
                    </Button>

                    <Button
                      size="sm"
                      variant={careerOn ? 'primary' : 'outline'}
                      disabled={isSaving}
                      onClick={() => updateAccess(candidate.email, { careerEnabled: !careerOn })}
                    >
                      <Briefcase className="mr-1.5 h-3.5 w-3.5" />
                      Career: {careerOn ? 'Enabled' : 'Disabled'}
                    </Button>

                    {!allOn ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isSaving}
                        onClick={() =>
                          updateAccess(candidate.email, {
                            learnEnabled: true,
                            growEnabled: true,
                            careerEnabled: true,
                            planTier: 'FREE_PROMO',
                          })
                        }
                      >
                        Enable All
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={isSaving}
                        onClick={() =>
                          updateAccess(candidate.email, {
                            learnEnabled: false,
                            growEnabled: false,
                            careerEnabled: false,
                          })
                        }
                      >
                        Disable All
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
