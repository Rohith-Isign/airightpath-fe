import { ArrowLeft, ChevronRight } from 'lucide-react';

export interface Crumb {
  label: string;
  /** Omit for the current page (shown in bold, not clickable). */
  onClick?: () => void;
}

/**
 * The learning module's "way back": a ← button to the previous level and a
 * breadcrumb of where the student is (e.g. Skills › Java › Exception handling).
 * Every screen below the top level shows one, so nobody is stuck in a chapter.
 */
export function BackBar({ label, onBack, trail = [] }: { label: string; onBack: () => void; trail?: Crumb[] }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-medium text-[var(--text)] shadow-sm transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
      >
        <ArrowLeft size={16} /> {label}
      </button>
      {trail.length > 0 && (
        <nav aria-label="Breadcrumb" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
          {trail.map((c, i) => (
            <span key={`${c.label}-${i}`} className="inline-flex items-center gap-1">
              {i > 0 && <ChevronRight size={14} className="text-[var(--textTertiary)]" />}
              {c.onClick ? (
                <button
                  type="button"
                  onClick={c.onClick}
                  className="text-[var(--textSecondary)] hover:text-[var(--primary)] hover:underline"
                >
                  {c.label}
                </button>
              ) : (
                <span className="font-semibold text-[var(--text)]" aria-current="page">
                  {c.label}
                </span>
              )}
            </span>
          ))}
        </nav>
      )}
    </div>
  );
}
