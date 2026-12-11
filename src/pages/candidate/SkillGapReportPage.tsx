import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Loader2,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useMyResults } from '@/hooks/useMyResults';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import type { GapTrend, SkillGap, SkillGapAnalysis } from '@/utils/skill-gap.utils';

const TREND: Record<GapTrend, { icon: typeof Minus; label: string; className: string } | null> = {
  NEW: null,
  STEADY: { icon: Minus, label: 'Steady', className: 'text-[var(--textTertiary)]' },
  IMPROVING: { icon: TrendingUp, label: 'Improving', className: 'text-emerald-600' },
  DECLINING: { icon: TrendingDown, label: 'Slipping', className: 'text-red-600' },
};

const PRIORITY_BAR: Record<SkillGap['priority'], string> = {
  HIGH: 'bg-red-500',
  MEDIUM: 'bg-amber-500',
  LOW: 'bg-sky-500',
};

function Strengths({ items }: { items: SkillGapAnalysis['strengths'] }) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 size={16} /> Strong areas
      </p>
      {items.length === 0 ? (
        <p className="text-sm text-[var(--textSecondary)]">No skill has reached its target yet.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {items.map((s) => (
            <Badge key={s.skill} variant="success" size="sm">
              {s.skill} · {s.score}%
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

function Weaknesses({ items }: { items: SkillGap[] }) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-red-700 dark:text-red-400">
        <AlertTriangle size={16} /> Weak areas
      </p>
      {items.length === 0 ? (
        <p className="text-sm text-[var(--textSecondary)]">No weak areas — everything is at or above target.</p>
      ) : (
        <ul className="space-y-4">
          {items.map((g) => {
            const t = TREND[g.trend];
            const TIcon = t?.icon;
            return (
              <li key={g.key}>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-[var(--text)]">{g.skill}</span>
                  <span className="flex items-center gap-3 text-xs text-[var(--textSecondary)]">
                    {t && TIcon && (
                      <span className={`flex items-center gap-1 ${t.className}`}>
                        <TIcon size={12} />
                        {t.label}
                      </span>
                    )}
                    {g.currentScore}% / target {g.targetScore}%
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full rounded-full bg-[var(--surface1)]">
                  <div
                    className={`h-full rounded-full ${PRIORITY_BAR[g.priority]}`}
                    style={{ width: `${g.currentScore}%` }}
                  />
                </div>
                {g.recommendation && <p className="mt-1 text-xs text-[var(--textTertiary)]">{g.recommendation}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function SkillGapReportPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { loading, report } = useMyResults(user?.email);
  const { overall, levels } = report;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-[var(--text)]">Skill Gap Report</h1>
        <Button variant="outline" leftIcon={<ArrowLeft size={16} />} onClick={() => navigate(ROUTES.CANDIDATE.RESULTS)}>
          Back to Results
        </Button>
      </div>

      {!overall ? (
        <p className="py-12 text-center text-[var(--textSecondary)]">
          Complete an assessment or interview and your report will appear here.
        </p>
      ) : (
        <>
          <Card>
            <div className="space-y-4 p-6">
              <h2 className="text-xl font-semibold text-[var(--text)]">Overall</h2>
              <p className="text-xs text-[var(--textTertiary)]">
                Based on {overall.interviewsConsidered} {overall.interviewsConsidered === 1 ? 'interview' : 'interviews'}{' '}
                and {overall.assessmentsConsidered}{' '}
                {overall.assessmentsConsidered === 1 ? 'assessment' : 'assessments'}.
              </p>
              <Strengths items={overall.strengths} />
              <Weaknesses items={overall.gaps} />
            </div>
          </Card>

          {levels.map((l) => (
            <Card key={l.level}>
              <div className="space-y-4 p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-semibold text-[var(--text)]">
                    {l.level} <span className="font-normal text-[var(--textSecondary)]">— {l.title}</span>
                  </h2>
                  <Badge variant={l.attempts ? 'info' : 'warning'} size="sm">
                    {l.attempts ? `${l.attempts} ${l.attempts === 1 ? 'attempt' : 'attempts'}` : 'Not taken'}
                  </Badge>
                </div>
                {l.analysis ? (
                  <>
                    <Strengths items={l.analysis.strengths} />
                    <Weaknesses items={l.analysis.gaps} />
                  </>
                ) : (
                  <p className="text-sm text-[var(--textSecondary)]">
                    Nothing to report yet — this level has no graded result.
                  </p>
                )}
              </div>
            </Card>
          ))}
        </>
      )}

      <div className="flex justify-center pt-2 pb-6">
        <Button size="lg" leftIcon={<BookOpen size={18} />} onClick={() => navigate(ROUTES.CANDIDATE.LEARN)}>
          Learn From Us
        </Button>
      </div>
    </div>
  );
}
