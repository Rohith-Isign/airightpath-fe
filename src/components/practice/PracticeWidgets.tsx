import type { ReactNode } from 'react';
import {
  Award,
  CheckCircle2,
  Circle,
  CircleDot,
  Code2,
  Compass,
  Crown,
  Flame,
  Footprints,
  Lock,
  Map as MapIcon,
  Medal,
  Rocket,
  Star,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  STATUS_LABEL,
  type Badge,
  type ItemSummary,
  type PracticeDifficulty,
  type PracticeStatus,
  type StreakView,
} from '@/types/practice.types';

/**
 * Small building blocks shared by the practice hub pages: progress bars,
 * difficulty and status chips, the streak card and the badge shelf.
 */

const BADGE_ICONS: Record<string, ReactNode> = {
  footprints: <Footprints size={18} />,
  flame: <Flame size={18} />,
  code: <Code2 size={18} />,
  zap: <Zap size={18} />,
  medal: <Medal size={18} />,
  target: <Target size={18} />,
  compass: <Compass size={18} />,
  rocket: <Rocket size={18} />,
  trophy: <Trophy size={18} />,
  map: <MapIcon size={18} />,
  crown: <Crown size={18} />,
  star: <Star size={18} />,
};

export function BadgeIcon({ icon, earned }: { icon: string; earned: boolean }) {
  return (
    <span
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
        earned ? 'bg-[var(--primary)] text-white' : 'bg-[var(--surfaceHover)] text-[var(--textTertiary)]'
      }`}
    >
      {earned ? (BADGE_ICONS[icon] ?? <Award size={18} />) : <Lock size={16} />}
    </span>
  );
}

export function Bar({ value, className = '' }: { value: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className={`h-2 overflow-hidden rounded-full bg-[var(--surfaceHover)] ${className}`}>
      <div className="h-full rounded-full bg-[var(--primary)] transition-all duration-500" style={{ width: `${pct}%` }} />
    </div>
  );
}

const DIFFICULTY_STYLE: Record<PracticeDifficulty, string> = {
  EASY: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  MEDIUM: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  HARD: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
};

export function DifficultyChip({ difficulty }: { difficulty: PracticeDifficulty }) {
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${DIFFICULTY_STYLE[difficulty]}`}>
      {difficulty.charAt(0) + difficulty.slice(1).toLowerCase()}
    </span>
  );
}

export function KindChip({ kind }: { kind: 'MCQ' | 'CODING' }) {
  return (
    <span className="rounded-md border border-[var(--border)] px-2 py-0.5 text-xs font-semibold text-[var(--text)]">
      {kind === 'MCQ' ? 'MCQ' : 'Code'}
    </span>
  );
}

export function StatusIcon({ status, size = 16 }: { status: PracticeStatus; size?: number }) {
  if (status === 'SOLVED') return <CheckCircle2 size={size} className="text-[var(--success)]" aria-label="Solved" />;
  if (status === 'ATTEMPTED') return <CircleDot size={size} className="text-[var(--warning)]" aria-label="Attempted" />;
  return <Circle size={size} className="text-[var(--textTertiary)]" aria-label="Not started" />;
}

/** "0 day streak" with the last seven days as dots, like a habit tracker. */
export function StreakCard({ streak }: { streak: StreakView }) {
  return (
    <div className="rounded-3xl border border-[var(--border)] bg-gradient-to-br from-rose-50 to-[var(--surface)] p-6 dark:from-rose-950/30">
      <div className="flex items-center gap-4">
        <span
          className={`flex h-14 w-14 items-center justify-center rounded-2xl ${
            streak.current > 0 ? 'bg-[var(--primary)] text-white' : 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]'
          }`}
        >
          <Flame size={26} />
        </span>
        <p className="text-4xl font-bold text-[var(--text)]">
          {streak.current}
          <span className="ml-2 text-base font-semibold text-[var(--textSecondary)]">day streak</span>
        </p>
      </div>
      <div className="mt-4 flex gap-2" aria-label="Last seven days">
        {streak.week.map((d) => (
          <span
            key={d.date}
            title={d.date}
            className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold ${
              d.active
                ? 'bg-[var(--primary)] text-white'
                : d.today
                  ? 'border-2 border-[var(--primary)] text-[var(--primary)]'
                  : 'border border-dashed border-[var(--border)] text-[var(--textTertiary)]'
            }`}
          >
            {d.label}
          </span>
        ))}
      </div>
      <p className="mt-3 text-sm text-[var(--textSecondary)]">
        {streak.solvedToday
          ? 'You practised today — streak safe. Come back tomorrow to grow it.'
          : 'Solve one practice question today to keep your streak alive.'}{' '}
        Best streak so far: {streak.best} day{streak.best === 1 ? '' : 's'}.
      </p>
    </div>
  );
}

export function BadgeRow({ badge }: { badge: Badge }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
      <BadgeIcon icon={badge.icon} earned={badge.earned} />
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-semibold ${badge.earned ? 'text-[var(--text)]' : 'text-[var(--textSecondary)]'}`}>
          {badge.title}
        </p>
        <p className="truncate text-xs text-[var(--textSecondary)]">{badge.description}</p>
        {!badge.earned && <Bar value={(badge.current * 100) / badge.target} className="mt-1.5 h-1.5" />}
      </div>
      <span className="text-xs text-[var(--textSecondary)]">
        {badge.earned ? 'Earned' : `${badge.current}/${badge.target}`}
      </span>
    </div>
  );
}

/** One practice question in a topic list: number, status, title, kind, difficulty, Start/Retry/Review. */
export function ItemRow({ item, onStart }: { item: ItemSummary; onStart: () => void }) {
  const label = item.status === 'SOLVED' ? 'Review' : item.status === 'ATTEMPTED' ? 'Retry' : 'Start';
  return (
    <li className="flex items-center gap-4 border-b border-[var(--border)] px-5 py-3.5 last:border-b-0">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surfaceHover)] text-xs font-bold text-[var(--textSecondary)]">
        {String(item.position).padStart(2, '0')}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <StatusIcon status={item.status} />
          <span className="font-medium text-[var(--text)]">{item.title}</span>
          <KindChip kind={item.kind} />
        </div>
        <div className="mt-1 flex items-center gap-2 text-xs text-[var(--textSecondary)]">
          {STATUS_LABEL[item.status]} · <DifficultyChip difficulty={item.difficulty} />
        </div>
      </div>
      <Button size="sm" variant={item.status === 'SOLVED' ? 'outline' : 'primary'} onClick={onStart}>
        {label}
      </Button>
    </li>
  );
}
