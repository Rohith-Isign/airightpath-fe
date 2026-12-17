import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { STRINGS } from '@/constants/strings';

export interface CoachTarget {
  targetId: string;
  title: string;
  body: string;
  /** Optional accent color for the spotlight ring. */
  accent?: 'primary' | 'indigo' | 'rose';
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface DemoCoachSpotlightProps {
  active: boolean;
  target: CoachTarget | null;
  onHideTips: () => void;
}

const PAD = 8;
const CALLOUT_MAX_W = 420;
const CALLOUT_GAP = 14;

/**
 * Non-blocking spotlight & anchored callout for the live Demo Interview.
 *
 * Highlights the exact control the candidate needs right now (e.g. Start answering,
 * Stop & submit, Answer Review, Coding Notepad, Submit) while keeping the spotlighted
 * control directly clickable underneath.
 */
export function DemoCoachSpotlight({
  active,
  target,
  onHideTips,
}: Readonly<DemoCoachSpotlightProps>) {
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [vp, setVp] = useState(() => ({
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 800 : window.innerHeight,
  }));

  useEffect(() => {
    if (!active || !target?.targetId) {
      setRect(null);
      return;
    }

    const selector = `[data-demo-coach="${target.targetId}"]`;
    const measure = () => {
      setVp({ width: window.innerWidth, height: window.innerHeight });
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) {
        setRect(null);
        return;
      }
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) {
        setRect(null);
        return;
      }
      setRect({
        top: Math.max(4, box.top - PAD),
        left: Math.max(4, box.left - PAD),
        width: Math.min(window.innerWidth - 8, box.width + PAD * 2),
        height: Math.min(window.innerHeight - 8, box.height + PAD * 2),
      });
    };

    const el = document.querySelector<HTMLElement>(selector);
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });

    const raf = requestAnimationFrame(measure);
    const settle = window.setTimeout(measure, 180);
    // Track layout transitions (e.g. coding editor opening, audio bars expanding)
    const poll = window.setInterval(measure, 350);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settle);
      window.clearInterval(poll);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [active, target?.targetId]);

  if (!active || !target || !rect) return null;

  const ringClass =
    target.accent === 'indigo'
      ? 'ring-2 ring-indigo-400'
      : target.accent === 'rose'
        ? 'ring-2 ring-rose-400'
        : 'ring-2 ring-[var(--primary)]';

  // Prefer placing callout above the target if the target sits in the lower half, else below
  const spaceAbove = rect.top;
  const spaceBelow = vp.height - (rect.top + rect.height);
  const placeAbove = spaceAbove >= 170 || spaceAbove > spaceBelow;

  const calloutWidth = Math.min(CALLOUT_MAX_W, vp.width - 24);
  const centerX = rect.left + rect.width / 2;
  const clampedLeft = Math.max(12, Math.min(vp.width - calloutWidth - 12, centerX - calloutWidth / 2));

  // Arrow horizontal offset relative to callout left
  const arrowLeft = Math.max(20, Math.min(calloutWidth - 20, centerX - clampedLeft));

  const calloutStyle: React.CSSProperties = placeAbove
    ? {
        width: calloutWidth,
        left: clampedLeft,
        bottom: Math.max(12, vp.height - rect.top + CALLOUT_GAP),
      }
    : {
        width: calloutWidth,
        left: clampedLeft,
        top: Math.min(vp.height - 160, rect.top + rect.height + CALLOUT_GAP),
      };

  return (
    <div className="fixed inset-0 z-[55] pointer-events-none" aria-live="polite">
      {/* Spotlight cutout: dims surrounding screen gently while leaving the target clickable */}
      <div
        className={`fixed rounded-xl ${ringClass} transition-all duration-200 pointer-events-none`}
        style={{
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
          boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.36)',
        }}
      />

      {/* Anchored explanation callout */}
      <div
        className="fixed pointer-events-auto rounded-2xl border border-[var(--primary)]/40 bg-[var(--cardBg)] p-4 shadow-2xl transition-all duration-200"
        style={calloutStyle}
      >
        {/* Pointer arrow */}
        <span
          className={`absolute h-3 w-3 rotate-45 border-[var(--primary)]/40 bg-[var(--cardBg)] ${
            placeAbove
              ? '-bottom-1.5 border-r border-b'
              : '-top-1.5 border-l border-t'
          }`}
          style={{ left: arrowLeft - 6 }}
        />

        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-[var(--primary)]">
              <Sparkles size={13} />
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]">
              {STRINGS.demoInterview.coach.activeFeatureBadge}
            </span>
          </div>
          <button
            type="button"
            onClick={onHideTips}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-[var(--textTertiary)] hover:bg-[var(--surface1)] hover:text-[var(--text)] transition-colors"
            title={STRINGS.demoInterview.coach.hideTips}
          >
            <span>{STRINGS.demoInterview.coach.hideTips}</span>
            <X size={13} />
          </button>
        </div>

        <h4 className="mt-2 text-sm font-bold text-[var(--text)]">{target.title}</h4>
        <p className="mt-1 text-xs sm:text-sm leading-relaxed text-[var(--textSecondary)]">
          {target.body}
        </p>
      </div>
    </div>
  );
}
