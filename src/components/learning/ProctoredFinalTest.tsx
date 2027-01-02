import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, ShieldCheck } from 'lucide-react';
import { CameraRequiredOverlay, FullscreenRequiredOverlay } from '@/components/exam/ExamOverlays';
import { TestRunner } from '@/components/learning/TopicTestPanel';
import { useToast } from '@/components/ui/Toast';
import { MESSAGES } from '@/config/messages';
import { useExamProctoring } from '@/hooks/useExamProctoring';
import { learningService } from '@/services/learning.service';
import type { TopicTest } from '@/types/learning.types';

/**
 * The final test's MCQs under the same proctoring as the L1 exams: full screen, webcam, tab and face warnings, and an
 * automatic submit at the limit. Covers the whole page; the questions appear once the camera is on.
 */
export function ProctoredFinalTest({
  test,
  onSubmitted,
  onLeave,
}: Readonly<{ test: TopicTest; onSubmitted: (t: TopicTest) => void; onLeave: () => void }>) {
  const { showToast } = useToast();
  const [prepared, setPrepared] = useState(false);
  const [started, setStarted] = useState(false);
  const [endReason, setEndReason] = useState<string | null>(null);
  const ended = useRef(false);
  const begun = useRef(false);

  const onAutoSubmit = useCallback(
    (reason: string) => {
      if (ended.current) return;
      ended.current = true;
      // The proctoring hook reports this while it is updating its own state, so act just after.
      window.setTimeout(() => {
        showToast(MESSAGES.proctoring.autoSubmitting(reason), 'error');
        setEndReason(reason);
      });
    },
    [showToast],
  );
  const proctor = useExamProctoring({ loading: false, onAutoSubmit });
  const { camera, config, begin, markActive, markInactive, stopDetection, exitFullscreen, totalWarnings } = proctor;

  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    void begin().finally(() => setPrepared(true));
  }, [begin]);

  const cameraReady = !config.camera.required || camera.status === 'active';
  useEffect(() => {
    if (!prepared || !cameraReady || started) return;
    // Counting starts only now, so the permission prompts are not warnings.
    setStarted(true);
    markActive();
  }, [prepared, cameraReady, started, markActive]);

  // However this closes, including the browser's Back button, the page does not stay in full screen.
  const leaveFullscreen = useRef(exitFullscreen);
  leaveFullscreen.current = exitFullscreen;
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      if (begun.current) void leaveFullscreen.current();
    };
  }, []);

  const submit = async (testId: string, answers: Record<string, number>) => {
    markInactive();
    try {
      const result = await learningService.submitTest(testId, answers, { warnings: totalWarnings, endReason });
      stopDetection();
      await exitFullscreen();
      return result;
    } catch (err) {
      markActive();
      throw err;
    }
  };

  const cameraFailed = config.camera.required && ['denied', 'unavailable', 'error'].includes(camera.status);
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Final test"
      className="fixed inset-0 z-[60] overflow-y-auto bg-[var(--background)]"
    >
      {cameraFailed && (
        <CameraRequiredOverlay
          message={camera.message}
          onRetry={proctor.setupCamera}
          onLeave={started ? undefined : onLeave}
        />
      )}
      {config.fullscreen.enabled && started && !proctor.isFullscreen && (
        <FullscreenRequiredOverlay onReturn={proctor.enterFullscreen} />
      )}
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2 shadow-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-[var(--text)]">
            <ShieldCheck size={18} className="shrink-0 text-[var(--primary)]" />
            <span className="truncate">Final test · proctored</span>
          </p>
          <div className="flex items-center gap-3">
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
                totalWarnings === 0
                  ? 'bg-[var(--success)]/10 text-[var(--success)]'
                  : 'bg-[var(--warning)]/15 text-[var(--warning)]'
              }`}
            >
              {totalWarnings === 1 ? '1 warning' : `${totalWarnings} warnings`}
            </span>
            <video
              ref={proctor.videoRef}
              autoPlay
              muted
              playsInline
              aria-label="Your camera"
              className="h-16 w-24 rounded-lg border border-[var(--border)] bg-[var(--surfaceHover)] object-cover"
            />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-4xl p-4 sm:p-6">
        {started ? (
          <TestRunner test={test} onSubmitted={onSubmitted} onSubmit={submit} autoSubmit={endReason != null} />
        ) : (
          <div className="flex flex-col items-center gap-3 py-24 text-center" role="status">
            <Loader2 className="h-8 w-8 animate-spin text-[var(--primary)]" />
            <p className="text-sm text-[var(--textSecondary)]">
              Preparing your test. Allow the camera and microphone when your browser asks.
            </p>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
