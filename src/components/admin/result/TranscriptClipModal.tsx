import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Loader2,
  Monitor,
  Play,
  Rewind,
  RotateCcw,
  Smartphone,
  User,
  Video,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { CodeBlock } from '@/components/interview/CodeBlock';
import { AnnotatedVideoPlayer } from '@/components/admin/result/AnnotatedVideoPlayer';
import { STRINGS } from '@/constants/strings';
import { interviewService } from '@/services/interview.service';
import { extractApiError } from '@/services/api.service';
import { parseServerInstant, scorePercent } from '@/utils/format.utils';
import { missedReason } from '@/utils/score.utils';
import {
  buildMarkersForPart,
  cleanAnswerDisplayText,
  cleanQuestionDisplayText,
  formatVideoTimestamp,
  pickPartAndOffset,
  type RecordingKind,
  type RecordingPartInfo,
  type ResolvedClipSeek,
  type TranscriptQaSegment,
} from '@/utils/transcript-video.utils';

interface TranscriptClipModalProps {
  isOpen: boolean;
  scheduleId: number;
  scheduleStartedAt?: string | null;
  availableKinds: RecordingKind[];
  segments: TranscriptQaSegment[];
  activeQuestionId: number | null;
  notesByQuestion: Map<number, { gotRight: string; missed: string }>;
  onSelectQuestion: (questionId: number) => void;
  onClose: () => void;
}

const KIND_LABELS: Record<RecordingKind, string> = {
  camera: STRINGS.candidateResult.camera,
  screen: STRINGS.candidateResult.sharedScreen,
  mobile: STRINGS.candidateResult.phone,
};

function kindIcon(kind: RecordingKind) {
  if (kind === 'screen') return <Monitor size={14} />;
  if (kind === 'mobile') return <Smartphone size={14} />;
  return <Video size={14} />;
}

function describePlaybackError(video: HTMLVideoElement | null): string {
  const code = video?.error?.code;
  const detail = video?.error?.message;
  const suffix = detail ? ` (${detail})` : '';

  switch (code) {
    case MediaError.MEDIA_ERR_NETWORK:
      return `Playback stopped: the connection to the recording failed part way through.${suffix}`;
    case MediaError.MEDIA_ERR_DECODE:
      return `Playback stopped: the recording is damaged or was only partly uploaded.${suffix}`;
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return `This recording cannot be played here — the file is missing or unsupported.${suffix}`;
    case MediaError.MEDIA_ERR_ABORTED:
      return 'Playback was stopped before it finished loading.';
    default:
      return `Playback stopped for an unknown reason.${suffix}`;
  }
}

/**
 * Plays the interview recording aligned to a specific Question & Answer segment,
 * showing the question and candidate response side by side for admin review.
 */
export function TranscriptClipModal({
  isOpen,
  scheduleId,
  scheduleStartedAt,
  availableKinds,
  segments,
  activeQuestionId,
  notesByQuestion,
  onSelectQuestion,
  onClose,
}: Readonly<TranscriptClipModalProps>) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const responsePanelRef = useRef<HTMLDivElement | null>(null);
  /** Cache loaded recording parts per (scheduleId, kind) so stepping across questions is instant. */
  const partsCacheRef = useRef<Map<string, RecordingPartInfo[]>>(new Map());
  const pendingSeekRef = useRef<number | null>(null);
  const initialSeekDoneRef = useRef(false);
  const programmaticSeekRef = useRef(false);
  const currentUrlRef = useRef<string | null>(null);

  const [selectedKind, setSelectedKind] = useState<RecordingKind>(availableKinds[0] ?? 'screen');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [partInfos, setPartInfos] = useState<RecordingPartInfo[]>([]);
  const [manualPart, setManualPart] = useState<number | null>(null);
  const [speed, setSpeed] = useState(1);
  const [duration, setDuration] = useState<number | null>(null);
  const [autoPauseAtEnd, setAutoPauseAtEnd] = useState(true);
  const [segmentEnded, setSegmentEnded] = useState(false);

  const segmentIndex = useMemo(
    () => segments.findIndex((s) => s.question.id === activeQuestionId),
    [segments, activeQuestionId],
  );
  const segment = segmentIndex >= 0 ? segments[segmentIndex] : undefined;

  // Always start on the preferred source (Shared screen first, then Camera) when opening
  useEffect(() => {
    if (isOpen && availableKinds.length > 0) {
      setSelectedKind(availableKinds[0]);
    }
  }, [isOpen, availableKinds]);

  // Reset per-question UI toggles and scroll response panel to top when switching questions
  useEffect(() => {
    setManualPart(null);
    setSegmentEnded(false);
    setAutoPauseAtEnd(true);
    responsePanelRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeQuestionId, selectedKind]);

  const stopMedia = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore cleanup errors when element is already unmounting
      }
    }
    currentUrlRef.current = null;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const handleClose = useCallback(() => {
    stopMedia();
    setError(null);
    setLoading(false);
    onClose();
  }, [stopMedia, onClose]);

  const loadPartsForKind = useCallback(
    async (kind: RecordingKind, forceRefresh = false) => {
      const cacheKey = `${scheduleId}:${kind}`;
      if (!forceRefresh) {
        const cached = partsCacheRef.current.get(cacheKey);
        if (cached) {
          setPartInfos(cached);
          setError(null);
          return;
        }
      }

      setLoading(true);
      setError(null);
      try {
        const first = await interviewService.getRecordingLink(scheduleId, kind, 'inline', 0);
        if (!first.data?.url) {
          throw new Error('The server returned no link for this recording.');
        }
        const totalParts = first.data.parts ?? 1;
        const collected: RecordingPartInfo[] = [
          {
            part: first.data.part ?? 0,
            parts: totalParts,
            url: first.data.url,
            recordedAt: first.data.recordedAt,
          },
        ];

        if (totalParts > 1) {
          const rest = await Promise.allSettled(
            Array.from({ length: totalParts - 1 }, (_, i) =>
              interviewService.getRecordingLink(scheduleId, kind, 'inline', i + 1),
            ),
          );
          rest.forEach((result, i) => {
            if (result.status === 'fulfilled' && result.value.data?.url) {
              collected.push({
                part: result.value.data.part ?? i + 1,
                parts: totalParts,
                url: result.value.data.url,
                recordedAt: result.value.data.recordedAt,
              });
            }
          });
        }

        collected.sort((a, b) => a.part - b.part);
        partsCacheRef.current.set(cacheKey, collected);
        setPartInfos(collected);
      } catch (err) {
        const api = extractApiError(err);
        setPartInfos([]);
        setError(api.serverMessage || api.message || 'This recording could not be opened.');
      } finally {
        setLoading(false);
      }
    },
    [scheduleId],
  );

  useEffect(() => {
    if (!isOpen) {
      stopMedia();
      return;
    }
    if (availableKinds.length === 0) return;
    void loadPartsForKind(selectedKind);
  }, [isOpen, selectedKind, availableKinds.length, loadPartsForKind, stopMedia]);

  const resolvedSeek: ResolvedClipSeek = useMemo(() => {
    if (!segment) {
      return { partIndex: 0, startOffsetSec: 0, endOffsetSec: null, timestampMatched: false };
    }
    return pickPartAndOffset(partInfos, segment.startMs, segment.endMs, scheduleStartedAt);
  }, [partInfos, segment, scheduleStartedAt]);

  const activePartIndex = manualPart ?? resolvedSeek.partIndex;
  const activePart = partInfos.find((p) => p.part === activePartIndex) ?? partInfos[0];
  const activeUrl = activePart?.url ?? null;

  const seekVideoTo = useCallback((seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    const clamped =
      Number.isFinite(video.duration) && video.duration > 0
        ? Math.min(Math.max(0, seconds), Math.max(0, video.duration - 0.25))
        : Math.max(0, seconds);
    programmaticSeekRef.current = true;
    initialSeekDoneRef.current = false;
    video.currentTime = clamped;
    setSegmentEnded(false);
    void video.play().catch(() => {});
  }, []);

  // Seek cleanly whenever active question/part changes while modal is open
  useEffect(() => {
    if (!isOpen || !activeUrl || !segment) return;
    const targetSec = manualPart != null && manualPart !== resolvedSeek.partIndex ? 0 : resolvedSeek.startOffsetSec;
    pendingSeekRef.current = targetSec;
    initialSeekDoneRef.current = false;

    const video = videoRef.current;
    // If the same recording file is already loaded and ready, seek directly without reloading
    if (video && currentUrlRef.current === activeUrl && video.readyState >= 1) {
      seekVideoTo(targetSec);
      pendingSeekRef.current = null;
    } else {
      currentUrlRef.current = activeUrl;
      setDuration(null);
    }
  }, [isOpen, activeUrl, segment, manualPart, resolvedSeek.partIndex, resolvedSeek.startOffsetSec, seekVideoTo]);

  const timelineMarkers = useMemo(
    () => buildMarkersForPart(segments, partInfos, activePartIndex, scheduleStartedAt, duration),
    [segments, partInfos, activePartIndex, scheduleStartedAt, duration],
  );

  const skipBy = (deltaSeconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    const end = Number.isFinite(video.duration) ? video.duration : Infinity;
    const next = Math.min(Math.max(0, video.currentTime + deltaSeconds), end);
    video.currentTime = next;
    setSegmentEnded(false);
  };

  const changeSpeed = (next: number) => {
    setSpeed(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  };

  const t = STRINGS.candidateResult.transcriptVideo;
  const hasPrev = segmentIndex > 0;
  const hasNext = segmentIndex >= 0 && segmentIndex < segments.length - 1;
  const totalParts = partInfos[0]?.parts ?? 1;

  const note = segment ? notesByQuestion.get(segment.questionNumber) : undefined;
  const isCodingQuestion = Boolean(segment && /^\s*\[CODING\]/i.test(segment.question.content ?? ''));
  const startLabel = formatVideoTimestamp(
    manualPart != null && manualPart !== resolvedSeek.partIndex ? 0 : resolvedSeek.startOffsetSec,
  );
  const endLabel =
    manualPart == null || manualPart === resolvedSeek.partIndex
      ? resolvedSeek.endOffsetSec != null
        ? formatVideoTimestamp(resolvedSeek.endOffsetSec)
        : null
      : null;

  return (
    <Modal
      isOpen={isOpen && Boolean(segment)}
      onClose={handleClose}
      title={segment ? t.modalTitle(segment.questionNumber) : ''}
      size="xl"
      footer={
        segment ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<ChevronLeft size={14} />}
                disabled={!hasPrev}
                onClick={() => hasPrev && onSelectQuestion(segments[segmentIndex - 1].question.id)}
              >
                {t.prevQuestion}
              </Button>
              <Button
                variant="outline"
                size="sm"
                rightIcon={<ChevronRight size={14} />}
                disabled={!hasNext}
                onClick={() => hasNext && onSelectQuestion(segments[segmentIndex + 1].question.id)}
              >
                {t.nextQuestion}
              </Button>
              <span className="text-xs text-[var(--textTertiary)]">
                Q{segment.questionNumber} / {segments.length}
              </span>
            </div>
            <Button variant="ghost" size="sm" onClick={handleClose}>
              Close
            </Button>
          </div>
        ) : undefined
      }
    >
      {segment && (
        <div className="space-y-4">
          {/* Top bar: source switcher & segment timing */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {availableKinds.length > 1 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {availableKinds.map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setSelectedKind(kind)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      selectedKind === kind
                        ? 'bg-[var(--primary)] text-white shadow-sm'
                        : 'border border-[var(--border)] bg-[var(--surface1)] text-[var(--textSecondary)] hover:text-[var(--text)]'
                    }`}
                  >
                    {kindIcon(kind)}
                    {KIND_LABELS[kind]}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--textSecondary)]">
                {kindIcon(selectedKind)}
                <span>{KIND_LABELS[selectedKind]}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {resolvedSeek.timestampMatched ? (
                <Badge variant="info" size="sm">
                  {t.segmentWindow(startLabel, endLabel)}
                </Badge>
              ) : (
                <span className="text-xs text-[var(--textTertiary)]">{t.timestampUnavailable}</span>
              )}
              {resolvedSeek.endOffsetSec != null && (
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--textSecondary)]">
                  <input
                    type="checkbox"
                    checked={autoPauseAtEnd}
                    onChange={(e) => setAutoPauseAtEnd(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-[var(--border)] text-[var(--primary)] focus:ring-[var(--primary)]"
                  />
                  <span>{t.pauseAtEnd}</span>
                </label>
              )}
            </div>
          </div>

          {totalParts > 1 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 dark:border-amber-700/60 dark:bg-amber-900/20">
              <AlertTriangle size={14} className="shrink-0 text-amber-500" />
              <span className="text-xs font-medium text-amber-900 dark:text-amber-200">
                Recorded in {totalParts} parts (Q{segment.questionNumber} is in Part {resolvedSeek.partIndex + 1})
              </span>
              <div className="ml-auto flex flex-wrap gap-1">
                {partInfos.map((info) => (
                  <button
                    key={info.part}
                    type="button"
                    onClick={() => setManualPart(info.part)}
                    className={`rounded px-2 py-0.5 text-xs font-semibold transition-colors ${
                      info.part === activePartIndex
                        ? 'bg-amber-500 text-white'
                        : 'bg-white text-amber-800 ring-1 ring-amber-300 hover:bg-amber-100 dark:bg-slate-800 dark:text-amber-200'
                    }`}
                  >
                    Part {info.part + 1}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Main 2-column layout: Video + Q&A Response */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
            {/* Video Column */}
            <div className="space-y-2.5 lg:col-span-3">
              {loading ? (
                <div className="flex aspect-video items-center justify-center rounded-xl bg-black">
                  <Loader2 size={28} className="animate-spin text-white" />
                </div>
              ) : error ? (
                <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-6 text-center">
                  <AlertTriangle size={26} className="text-[var(--warning,orange)]" />
                  <p className="text-sm text-[var(--textSecondary)]">{error}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<RotateCcw size={14} />}
                    onClick={() => void loadPartsForKind(selectedKind, true)}
                  >
                    Try again
                  </Button>
                </div>
              ) : (
                <>
                  {activeUrl && (
                    <AnnotatedVideoPlayer
                      src={activeUrl}
                      videoRef={videoRef}
                      containerClassName="overflow-hidden rounded-xl bg-black"
                      videoClassName="max-h-[55vh] w-full"
                      markers={timelineMarkers}
                      activeQuestionId={activeQuestionId}
                      onSelectMarker={(marker) => {
                        if (marker.questionId !== activeQuestionId) {
                          onSelectQuestion(marker.questionId);
                          return;
                        }
                        seekVideoTo(marker.offsetSec);
                      }}
                      onLoadedMetadata={(e) => {
                        const video = e.currentTarget;
                        video.playbackRate = speed;
                        if (Number.isFinite(video.duration) && video.duration > 0) {
                          setDuration(video.duration);
                        }
                        const target = pendingSeekRef.current ?? 0;

                        if (video.duration === Infinity) {
                          const back = () => {
                            video.removeEventListener('timeupdate', back);
                            const safeTarget =
                              Number.isFinite(video.duration) && video.duration > 0
                                ? Math.min(target, Math.max(0, video.duration - 0.25))
                                : target;
                            programmaticSeekRef.current = true;
                            initialSeekDoneRef.current = false;
                            video.currentTime = safeTarget;
                            pendingSeekRef.current = null;
                            void video.play().catch(() => {});
                          };
                          programmaticSeekRef.current = true;
                          video.addEventListener('timeupdate', back);
                          video.currentTime = 1e101;
                        } else {
                          const safeTarget =
                            Number.isFinite(video.duration) && video.duration > 0
                              ? Math.min(target, Math.max(0, video.duration - 0.25))
                              : target;
                          programmaticSeekRef.current = true;
                          initialSeekDoneRef.current = false;
                          video.currentTime = safeTarget;
                          pendingSeekRef.current = null;
                          void video.play().catch(() => {});
                        }
                      }}
                      onDurationChange={(e) => {
                        const length = e.currentTarget.duration;
                        if (Number.isFinite(length) && length > 0) setDuration(length);
                      }}
                      onTimeUpdate={(e) => {
                        const video = e.currentTarget;
                        if (
                          autoPauseAtEnd &&
                          initialSeekDoneRef.current &&
                          !programmaticSeekRef.current &&
                          resolvedSeek.endOffsetSec != null &&
                          (manualPart == null || manualPart === resolvedSeek.partIndex) &&
                          !video.paused &&
                          video.currentTime >= resolvedSeek.endOffsetSec
                        ) {
                          video.pause();
                          setSegmentEnded(true);
                        }
                      }}
                      onSeeked={(e) => {
                        const video = e.currentTarget;
                        if (programmaticSeekRef.current) {
                          // Ignore the intermediate seeked event from the 1e101 WebM duration probe
                          if (video.currentTime > 1e10) return;
                          programmaticSeekRef.current = false;
                          initialSeekDoneRef.current = true;
                          return;
                        }
                        if (
                          autoPauseAtEnd &&
                          initialSeekDoneRef.current &&
                          resolvedSeek.endOffsetSec != null &&
                          video.currentTime > resolvedSeek.endOffsetSec + 1
                        ) {
                          setAutoPauseAtEnd(false);
                          setSegmentEnded(false);
                        }
                      }}
                      onError={() => setError(describePlaybackError(videoRef.current))}
                    />
                  )}

                  {segmentEnded && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
                      <span className="font-medium">{t.reachedEnd(segment.questionNumber)}</span>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<RotateCcw size={12} />}
                          onClick={() => seekVideoTo(resolvedSeek.startOffsetSec)}
                        >
                          {t.replayQuestion(segment.questionNumber)}
                        </Button>
                        <Button
                          size="sm"
                          leftIcon={<Play size={12} />}
                          onClick={() => {
                            setAutoPauseAtEnd(false);
                            setSegmentEnded(false);
                            void videoRef.current?.play().catch(() => {});
                          }}
                        >
                          {t.continueFull}
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Quick playback controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" leftIcon={<Rewind size={13} />} onClick={() => skipBy(-10)}>
                      10s
                    </Button>
                    <Button variant="outline" size="sm" rightIcon={<FastForward size={13} />} onClick={() => skipBy(10)}>
                      10s
                    </Button>
                    {resolvedSeek.timestampMatched && (
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<RotateCcw size={13} />}
                        onClick={() => seekVideoTo(resolvedSeek.startOffsetSec)}
                      >
                        {t.jumpToStart(startLabel)}
                      </Button>
                    )}
                    <label className="ml-auto flex items-center gap-1.5 text-xs text-[var(--textSecondary)]">
                      Speed
                      <select
                        value={speed}
                        onChange={(e) => changeSpeed(Number(e.target.value))}
                        className="rounded border border-[var(--border)] bg-[var(--surface1)] px-2 py-1 text-[var(--text)]"
                      >
                        {[0.5, 1, 1.5, 2].map((v) => (
                          <option key={v} value={v}>
                            {v}x
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </>
              )}
            </div>

            {/* Question & Candidate Response Column */}
            <div ref={responsePanelRef} className="max-h-[58vh] space-y-3 overflow-y-auto pr-1 lg:col-span-2">
              {/* Interviewer Question */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--textSecondary)]">
                    <Bot size={14} className="text-[var(--primary)]" />
                    {t.questionHeading}
                  </span>
                  <span className="text-xs text-[var(--textTertiary)]">
                    {parseServerInstant(segment.question.timestamp).toLocaleTimeString()}
                  </span>
                </div>
                {(isCodingQuestion || segment.question.topic || segment.question.level) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isCodingQuestion && (
                      <Badge variant="info" size="sm">
                        {STRINGS.technicalReport.codingQuestion}
                      </Badge>
                    )}
                    {segment.question.skill && (
                      <Badge variant="default" size="sm">
                        {segment.question.skill}
                      </Badge>
                    )}
                    {segment.question.topic && (
                      <span className="text-[10px] uppercase tracking-wider text-[var(--textTertiary)]">
                        {segment.question.topic}
                      </span>
                    )}
                  </div>
                )}
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text)]">
                  {cleanQuestionDisplayText(segment.question.content)}
                </p>
              </div>

              {/* Candidate Response(s) */}
              <div className="space-y-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--textSecondary)]">
                  <User size={14} className="text-emerald-500" />
                  {t.responseHeading}
                </span>

                {segment.answers.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--border)] p-3 text-xs text-[var(--textTertiary)]">
                    {t.noResponseYet}
                  </p>
                ) : (
                  segment.answers.map((ans) => {
                    const { text, skipped } = cleanAnswerDisplayText(
                      ans,
                      STRINGS.technicalReport.codeOnly,
                    );
                    const effectiveScore = ans.reviewedScore ?? ans.answerScore;
                    return (
                      <div
                        key={ans.id}
                        className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 space-y-2"
                      >
                        {skipped ? (
                          <p className="text-xs italic text-[var(--textTertiary)]">{t.skippedResponse}</p>
                        ) : (
                          <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text)]">
                            {text}
                          </p>
                        )}

                        {ans.codeContent && (
                          <CodeBlock code={ans.codeContent} language={ans.codeLanguage} />
                        )}

                        {ans.codeOutput?.trim() && (
                          <div className="rounded-lg bg-slate-900 p-2 text-xs text-slate-100">
                            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              {STRINGS.candidateResult.turn.runOutput}
                            </p>
                            <pre className="max-h-32 overflow-auto whitespace-pre-wrap">{ans.codeOutput}</pre>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--textTertiary)]">
                          <span>{parseServerInstant(ans.timestamp).toLocaleTimeString()}</span>
                          {ans.wordsPerMinute != null && (
                            <span>· {STRINGS.candidateResult.turn.wpm(Math.round(ans.wordsPerMinute))}</span>
                          )}
                          {ans.confidenceScore != null && (
                            <span>· {STRINGS.candidateResult.turn.confidence(Math.round(ans.confidenceScore))}</span>
                          )}
                          {effectiveScore != null && (
                            <Badge
                              variant={
                                ans.answerCorrect === false
                                  ? 'error'
                                  : effectiveScore >= 6
                                    ? 'success'
                                    : 'warning'
                              }
                              size="sm"
                            >
                              {scorePercent(effectiveScore)}
                            </Badge>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}

                {note && (note.gotRight || note.missed) && (
                  <div className="space-y-1 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-3 text-xs text-[var(--text)]">
                    {note.gotRight && (
                      <p>
                        <span className="font-semibold text-[var(--success)]">✓ What was right: </span>
                        {note.gotRight}
                      </p>
                    )}
                    {missedReason(note.missed) && (
                      <p>
                        <span className="font-semibold text-[var(--error)]">✗ What was wrong or missing: </span>
                        {missedReason(note.missed)}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
