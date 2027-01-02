import { useEffect, useState } from 'react';
import {
  BellOff,
  CheckCircle2,
  Eye,
  Headphones,
  Maximize2,
  Mic,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface GrowFocusBriefingModalProps {
  open: boolean;
  /** Topic or session label shown in the header. */
  sessionTitle?: string | null;
  /** When true, acts as a read-only guidelines dialog rather than a start gate. */
  infoOnly?: boolean;
  onClose: () => void;
  /** Called once the candidate confirms they are ready to focus and start the session. */
  onConfirmStart?: () => void;
}

const FOCUS_RULES = [
  {
    icon: Eye,
    title: 'Stay on this screen',
    description:
      'Keep this window open and avoid switching tabs, apps, or browsing while your session is active.',
  },
  {
    icon: Headphones,
    title: 'Quiet environment & headphones',
    description:
      'Sit in a calm space and use headphones if available so Prof. Aria hears you clearly with minimal echo.',
  },
  {
    icon: Mic,
    title: 'Engage actively & speak clearly',
    description:
      'Answer in your own words with real examples. You can interrupt, pause, or ask a doubt anytime.',
  },
  {
    icon: BellOff,
    title: 'Silence distractions',
    description:
      'Mute phone alerts and close unrelated notifications to give the session your complete attention.',
  },
] as const;

/**
 * Pre-session attention & readiness briefing for the Grow module.
 *
 * Instructs candidates to stay attentive before starting a session and offers a
 * one-click Full Screen + Start action (user gesture required by browsers).
 */
export function GrowFocusBriefingModal({
  open,
  sessionTitle,
  infoOnly = false,
  onClose,
  onConfirmStart,
}: Readonly<GrowFocusBriefingModalProps>) {
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    if (!open) setAcknowledged(false);
  }, [open]);

  if (!open) return null;

  const isFullscreen = Boolean(document.fullscreenElement);

  const handleStart = async () => {
    if (!isFullscreen) {
      try {
        await document.documentElement.requestFullscreen();
      } catch {
        // Proceed smoothly even if the browser blocks or doesn't support fullscreen.
      }
    }
    onConfirmStart?.();
  };

  return (
    <div
      className="fixed inset-0 z-modal flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="grow-focus-briefing-title"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl animate-fade-in-up">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] bg-[var(--primary)]/5 px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)]/15 text-[var(--primary)]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="grow-focus-briefing-title"
                className="text-lg font-bold text-[var(--text)]"
              >
                {infoOnly ? 'Session Focus Guidelines' : 'Before You Start — Stay Focused'}
              </h2>
              <p className="mt-0.5 text-sm text-[var(--textSecondary)]">
                {sessionTitle
                  ? `Prepare your full attention for: ${sessionTitle}`
                  : 'Give this coaching session your complete attention for the best results.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guidelines"
            className="rounded-lg p-1.5 text-[var(--textSecondary)] transition hover:bg-[var(--surfaceHover)] hover:text-[var(--text)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 px-6 py-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FOCUS_RULES.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)]/10 text-[var(--primary)]">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[var(--text)]">{title}</h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--textSecondary)]">
                    {description}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--primary)]/25 bg-[var(--primary)]/5 px-4 py-3 text-xs text-[var(--textSecondary)]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
            <span>
              <strong className="text-[var(--text)]">Tip:</strong> You are in full control of your pace.
              You can pause anytime, switch languages, adjust voice speed, or use{' '}
              <strong className="text-[var(--text)]">Ask a Doubt</strong> without affecting your mastery score.
            </span>
          </div>

          {!infoOnly && (
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surfaceHover)]/60 p-3.5 transition hover:border-[var(--primary)]/50">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--border)] text-[var(--primary)] focus:ring-[var(--primary)]"
              />
              <span className="text-sm font-medium text-[var(--text)]">
                I am ready to stay attentive and complete this session without distractions.
              </span>
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--border)] bg-[var(--background)] px-6 py-4">
          {infoOnly ? (
            <Button type="button" size="sm" onClick={onClose}>
              Got it
            </Button>
          ) : (
            <>
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!acknowledged}
                onClick={() => void handleStart()}
                leftIcon={<Maximize2 className="h-3.5 w-3.5" />}
              >
                {isFullscreen ? 'Start Focused Session' : 'Enter Full Screen & Start'}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
