import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { STRINGS } from '@/constants/strings';

export interface DemoTourStep {
  id: string;
  /** Matches `data-demo-tour="<targetId>"` on the target region to spotlight. */
  targetId?: string;
  title: string;
  body: string;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface DemoTourOverlayProps {
  isOpen: boolean;
  steps: readonly DemoTourStep[];
  currentIndex: number;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
}

const PAD = 8;

/**
 * Guided spotlight walkthrough over the live Demo Interview screen.
 * Highlights each real control (top bar, AI orb, chat, voice bar, review/notepad, sidebar)
 * with Next / Back / Skip Guide buttons so candidates learn every control before practicing.
 */
export function DemoTourOverlay({
  isOpen,
  steps,
  currentIndex,
  onNext,
  onPrev,
  onClose,
}: Readonly<DemoTourOverlayProps>) {
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const step = steps[currentIndex];

  useEffect(() => {
    if (!isOpen || !step?.targetId) {
      setRect(null);
      return;
    }

    const selector = `[data-demo-tour="${step.targetId}"]`;
    const measure = () => {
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

    const target = document.querySelector<HTMLElement>(selector);
    target?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });

    const raf = requestAnimationFrame(measure);
    const settleTimer = window.setTimeout(measure, 220);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settleTimer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [isOpen, step?.targetId, currentIndex]);

  if (!isOpen || !step) return null;

  const isFirst = currentIndex === 0;
  const isLast = currentIndex === steps.length - 1;

  return (
    <div className="fixed inset-0 z-[70] pointer-events-none" role="dialog" aria-modal="true" aria-label={step.title}>
      {/* Dimmed backdrop with spotlight cutout */}
      {rect ? (
        <div
          className="fixed rounded-xl ring-2 ring-[var(--primary)] transition-all duration-200 pointer-events-none"
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.62)',
          }}
        />
      ) : (
        <div className="fixed inset-0 backdrop-blur-overlay pointer-events-auto" />
      )}

      {/* Walkthrough card — pinned cleanly at bottom-center or top-center so it never obscures the spotlight */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-lg pointer-events-auto rounded-2xl border border-[var(--border)] bg-[var(--cardBg)] p-5 shadow-2xl transition-all duration-200 ${
          rect && rect.top > window.innerHeight * 0.48
            ? 'top-5 sm:top-6'
            : 'bottom-5 sm:bottom-6'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-[var(--primary)]">
              <Sparkles size={15} />
            </span>
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
              {STRINGS.demoInterview.tour.stepOf(currentIndex + 1, steps.length)}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--textTertiary)] hover:bg-[var(--surface1)] hover:text-[var(--text)] transition-colors"
            aria-label={STRINGS.demoInterview.tour.skipTour}
            title={STRINGS.demoInterview.tour.skipTour}
          >
            <X size={16} />
          </button>
        </div>

        <h3 className="mt-3 text-base sm:text-lg font-bold text-[var(--text)]">{step.title}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-[var(--textSecondary)]">{step.body}</p>

        {/* Step dots */}
        <div className="mt-4 flex items-center gap-1.5">
          {steps.map((s, idx) => (
            <span
              key={s.id}
              className={`h-1.5 rounded-full transition-all ${
                idx === currentIndex
                  ? 'w-5 bg-[var(--primary)]'
                  : idx < currentIndex
                    ? 'w-2 bg-emerald-500/50'
                    : 'w-2 bg-[var(--border)]'
              }`}
            />
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border)]">
          <Button variant="ghost" size="sm" onClick={onClose}>
            {STRINGS.demoInterview.tour.skipTour}
          </Button>
          <div className="flex items-center gap-2">
            {!isFirst && (
              <Button variant="outline" size="sm" onClick={onPrev} leftIcon={<ChevronLeft size={14} />}>
                {STRINGS.demoInterview.tour.back}
              </Button>
            )}
            <Button
              size="sm"
              onClick={isLast ? onClose : onNext}
              rightIcon={!isLast ? <ChevronRight size={14} /> : undefined}
            >
              {isLast ? STRINGS.demoInterview.tour.startPractice : STRINGS.demoInterview.tour.next}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
