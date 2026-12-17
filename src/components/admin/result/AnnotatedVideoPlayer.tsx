import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize, Minimize, Pause, Play, Volume1, Volume2, VolumeX } from 'lucide-react';
import { formatVideoTimestamp, type QuestionTimelineMarker } from '@/utils/transcript-video.utils';

interface AnnotatedVideoPlayerProps {
  src: string;
  videoRef: React.MutableRefObject<HTMLVideoElement | null>;
  autoPlay?: boolean;
  containerClassName?: string;
  videoClassName?: string;
  markers?: QuestionTimelineMarker[];
  activeQuestionId?: number | null;
  onSelectMarker?: (marker: QuestionTimelineMarker) => void;
  onLoadedMetadata?: React.ReactEventHandler<HTMLVideoElement>;
  onDurationChange?: React.ReactEventHandler<HTMLVideoElement>;
  onTimeUpdate?: React.ReactEventHandler<HTMLVideoElement>;
  onProgress?: React.ReactEventHandler<HTMLVideoElement>;
  onSeeked?: React.ReactEventHandler<HTMLVideoElement>;
  onEnded?: React.ReactEventHandler<HTMLVideoElement>;
  onError?: React.ReactEventHandler<HTMLVideoElement>;
}

/**
 * Custom HTML5 video player whose scrubber bar embeds clickable AI-question
 * indication dots directly on the playback/loading track, working identically in
 * modal and fullscreen views.
 */
export function AnnotatedVideoPlayer({
  src,
  videoRef,
  autoPlay = false,
  containerClassName = 'overflow-hidden rounded-xl bg-black',
  videoClassName = 'max-h-[70vh] w-full',
  markers = [],
  activeQuestionId = null,
  onSelectMarker,
  onLoadedMetadata,
  onDurationChange,
  onTimeUpdate,
  onProgress,
  onSeeked,
  onEnded,
  onError,
}: Readonly<AnnotatedVideoPlayerProps>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [controlsAwake, setControlsAwake] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [dragSec, setDragSec] = useState<number | null>(null);
  const [hoverTime, setHoverTime] = useState<{ sec: number; leftPct: number } | null>(null);
  const [hoveredMarker, setHoveredMarker] = useState<QuestionTimelineMarker | null>(null);

  // Reset UI playback metrics whenever a new recording source/part loads
  useEffect(() => {
    setDuration(null);
    setCurrentTime(0);
    setBufferedEnd(0);
    setIsPlaying(false);
    setDragSec(null);
    setControlsAwake(true);
  }, [src]);

  // Sync fullscreen state with browser fullscreen API on the wrapper element
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const scheduleHideControls = useCallback(() => {
    if (hideTimerRef.current != null) {
      window.clearTimeout(hideTimerRef.current);
    }
    setControlsAwake(true);
    hideTimerRef.current = window.setTimeout(() => {
      setControlsAwake(false);
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current != null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  const readBufferedEnd = useCallback((video: HTMLVideoElement) => {
    if (video.buffered.length > 0) {
      setBufferedEnd(video.buffered.end(video.buffered.length - 1));
    }
  }, []);

  const validDuration = duration != null && Number.isFinite(duration) && duration > 0 ? duration : null;
  const displayTime = dragSec ?? currentTime;
  const playedPct = validDuration ? Math.min(100, Math.max(0, (displayTime / validDuration) * 100)) : 0;
  const bufferedPct = validDuration ? Math.min(100, Math.max(0, (bufferedEnd / validDuration) * 100)) : 0;

  const currentTimeMarker = useMemo(() => {
    let match: QuestionTimelineMarker | null = null;
    for (const m of markers) {
      if (m.offsetSec <= displayTime + 1) {
        match = m;
      } else {
        break;
      }
    }
    return match;
  }, [markers, displayTime]);

  const activeMarker = useMemo(() => {
    if (currentTimeMarker) return currentTimeMarker;
    if (activeQuestionId != null) {
      return markers.find((m) => m.questionId === activeQuestionId) ?? null;
    }
    return markers[0] ?? null;
  }, [currentTimeMarker, activeQuestionId, markers]);

  const markerAtTime = useCallback(
    (sec: number): QuestionTimelineMarker | null => {
      let match: QuestionTimelineMarker | null = null;
      for (const m of markers) {
        if (m.offsetSec <= sec + 0.5) {
          match = m;
        } else {
          break;
        }
      }
      return match;
    },
    [markers],
  );

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    scheduleHideControls();
    if (video.paused || video.ended) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [videoRef, scheduleHideControls]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  }, [videoRef]);

  const handleVolumeChange = useCallback(
    (nextVol: number) => {
      const video = videoRef.current;
      if (!video) return;
      const clamped = Math.min(1, Math.max(0, nextVol));
      video.volume = clamped;
      video.muted = clamped === 0;
      setVolume(clamped);
      setIsMuted(video.muted);
    },
    [videoRef],
  );

  const toggleFullscreen = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    if (document.fullscreenElement === container) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void container.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const seekDirectly = useCallback(
    (seconds: number, playAfter = false) => {
      const video = videoRef.current;
      if (!video) return;
      const end =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.max(0, video.duration - 0.1)
          : Infinity;
      const clamped = Math.min(Math.max(0, seconds), end);
      video.currentTime = clamped;
      setCurrentTime(clamped);
      if (playAfter) {
        void video.play().catch(() => {});
      }
    },
    [videoRef],
  );

  const handleMarkerClick = useCallback(
    (marker: QuestionTimelineMarker) => {
      scheduleHideControls();
      if (onSelectMarker) {
        onSelectMarker(marker);
        return;
      }
      seekDirectly(marker.offsetSec, true);
    },
    [onSelectMarker, seekDirectly, scheduleHideControls],
  );

  const ratioFromClientX = useCallback((clientX: number): number | null => {
    const track = trackRef.current;
    if (!track) return null;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return null;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }, []);

  useEffect(() => {
    if (!isDragging) return;
    const handlePointerMove = (e: PointerEvent) => {
      if (!validDuration) return;
      const ratio = ratioFromClientX(e.clientX);
      if (ratio == null) return;
      const target = ratio * validDuration;
      setDragSec(target);
      setHoverTime({ sec: target, leftPct: ratio * 100 });
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (validDuration) {
        const ratio = ratioFromClientX(e.clientX);
        const target = ratio != null ? ratio * validDuration : dragSec;
        if (target != null) {
          seekDirectly(target, false);
        }
      }
      setIsDragging(false);
      setDragSec(null);
      scheduleHideControls();
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isDragging, validDuration, ratioFromClientX, dragSec, seekDirectly, scheduleHideControls]);

  const showControls = !isPlaying || controlsAwake || isDragging || hoveredMarker != null || hoverTime != null;
  const hoverSegmentMarker = hoverTime ? markerAtTime(hoverTime.sec) : null;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onMouseMove={scheduleHideControls}
      onMouseEnter={scheduleHideControls}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key.toLowerCase() === 'k') {
          e.preventDefault();
          togglePlay();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          seekDirectly(currentTime - 5);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          seekDirectly(currentTime + 5);
        } else if (e.key.toLowerCase() === 'm') {
          e.preventDefault();
          toggleMute();
        } else if (e.key.toLowerCase() === 'f') {
          e.preventDefault();
          toggleFullscreen();
        }
      }}
      className={`group/player relative flex items-center justify-center focus:outline-none ${containerClassName} ${
        isFullscreen ? 'h-screen w-screen rounded-none' : ''
      }`}
    >
      <video
        ref={videoRef}
        src={src}
        autoPlay={autoPlay}
        playsInline
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onPlay={() => {
          setIsPlaying(true);
          scheduleHideControls();
        }}
        onPause={() => {
          setIsPlaying(false);
          setControlsAwake(true);
        }}
        onVolumeChange={(e) => {
          const v = e.currentTarget;
          setVolume(v.volume);
          setIsMuted(v.muted);
        }}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (Number.isFinite(v.duration) && v.duration > 0) setDuration(v.duration);
          readBufferedEnd(v);
          setVolume(v.volume);
          setIsMuted(v.muted);
          onLoadedMetadata?.(e);
        }}
        onDurationChange={(e) => {
          const v = e.currentTarget;
          if (Number.isFinite(v.duration) && v.duration > 0) setDuration(v.duration);
          onDurationChange?.(e);
        }}
        onProgress={(e) => {
          readBufferedEnd(e.currentTarget);
          onProgress?.(e);
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (v.currentTime <= 1e10) setCurrentTime(v.currentTime);
          readBufferedEnd(v);
          onTimeUpdate?.(e);
        }}
        onSeeked={(e) => {
          const v = e.currentTarget;
          if (v.currentTime <= 1e10) setCurrentTime(v.currentTime);
          readBufferedEnd(v);
          onSeeked?.(e);
        }}
        onEnded={(e) => {
          setIsPlaying(false);
          setControlsAwake(true);
          onEnded?.(e);
        }}
        onError={onError}
        className={`cursor-pointer ${isFullscreen ? 'max-h-screen w-full object-contain' : videoClassName}`}
      />

      {/* Bottom video control bar overlay with question indication dots directly on the progress bar */}
      <div
        className={`absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-3 pt-10 pb-2.5 transition-opacity duration-200 ${
          showControls ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        {/* Scrubber bar + Question dots */}
        <div className="relative mb-1.5">
          {/* Hover preview tooltip */}
          {(hoveredMarker || hoverTime) && validDuration && (
            <div
              className="pointer-events-none absolute -top-9 z-40 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-950/95 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg ring-1 ring-white/15"
              style={{
                left: `${Math.min(
                  86,
                  Math.max(
                    14,
                    hoveredMarker
                      ? Math.min(100, Math.max(0, (hoveredMarker.offsetSec / validDuration) * 100))
                      : (hoverTime?.leftPct ?? 0),
                  ),
                )}%`,
              }}
            >
              {hoveredMarker ? (
                <span className="flex items-center gap-1.5">
                  <span
                    className={`rounded px-1 py-0.5 text-[10px] font-bold ${
                      hoveredMarker.isCoding ? 'bg-sky-500 text-white' : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    Q{hoveredMarker.questionNumber}
                  </span>
                  <span className="font-mono text-white/80">{formatVideoTimestamp(hoveredMarker.offsetSec)}</span>
                  <span>
                    {hoveredMarker.label.slice(0, 48)}
                    {hoveredMarker.label.length > 48 ? '…' : ''}
                  </span>
                </span>
              ) : (
                <span>
                  {formatVideoTimestamp(hoverTime?.sec ?? 0)}
                  {hoverSegmentMarker ? ` · Q${hoverSegmentMarker.questionNumber}` : ''}
                </span>
              )}
            </div>
          )}

          <div
            ref={trackRef}
            role="slider"
            tabIndex={0}
            aria-label="Video progress bar with AI question markers"
            aria-valuemin={0}
            aria-valuemax={Math.round(validDuration ?? 0)}
            aria-valuenow={Math.round(displayTime)}
            onPointerDown={(e) => {
              if (!validDuration) return;
              const ratio = ratioFromClientX(e.clientX);
              if (ratio == null) return;
              setIsDragging(true);
              setDragSec(ratio * validDuration);
              scheduleHideControls();
            }}
            onMouseMove={(e) => {
              if (!validDuration) return;
              const ratio = ratioFromClientX(e.clientX);
              if (ratio == null) return;
              setHoverTime({ sec: ratio * validDuration, leftPct: ratio * 100 });
            }}
            onMouseLeave={() => {
              if (!isDragging) setHoverTime(null);
            }}
            className="group/track relative flex h-5 w-full cursor-pointer items-center touch-none"
          >
            {/* Base track */}
            <div className="relative h-1.5 w-full rounded-full bg-white/25 transition-all group-hover/track:h-2">
              {/* Buffered / loaded portion */}
              <div
                className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-white/40 transition-all duration-150"
                style={{ width: `${bufferedPct}%` }}
              />
              {/* Played portion */}
              <div
                className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-white"
                style={{ width: `${playedPct}%` }}
              />
            </div>

            {/* Playhead thumb */}
            {validDuration && (
              <div
                className="pointer-events-none absolute top-1/2 z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-md ring-2 ring-black/40 transition-transform group-hover/track:scale-110"
                style={{ left: `${playedPct}%` }}
              />
            )}

            {/* Question indication dots directly on the progress bar */}
            {validDuration &&
              markers.map((marker) => {
                const pct = Math.min(100, Math.max(0, (marker.offsetSec / validDuration) * 100));
                const isActive = activeMarker?.questionId === marker.questionId;
                return (
                  <button
                    key={marker.questionId}
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleMarkerClick(marker);
                    }}
                    onMouseEnter={() => setHoveredMarker(marker)}
                    onMouseLeave={() => setHoveredMarker(null)}
                    style={{ left: `${pct}%` }}
                    aria-label={`Play Question ${marker.questionNumber} at ${formatVideoTimestamp(marker.offsetSec)}`}
                    className={`before:absolute before:-inset-1 before:content-[''] absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform hover:z-40 hover:scale-150 focus:outline-none ${
                      marker.isCoding ? 'bg-sky-400' : 'bg-amber-400'
                    } ${
                      isActive
                        ? 'z-30 h-2.5 w-2.5 ring-[1.5px] ring-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.65)]'
                        : 'z-20 h-2 w-2 ring-1 ring-black/75 shadow'
                    }`}
                  />
                );
              })}
          </div>
        </div>

        {/* Bottom transport & utility controls */}
        <div className="flex items-center justify-between gap-2 text-white">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="rounded p-1 text-white/95 transition-colors hover:bg-white/15 hover:text-white"
            >
              {isPlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
            </button>

            <span className="shrink-0 font-mono text-xs text-white/90">
              {formatVideoTimestamp(displayTime)} / {validDuration ? formatVideoTimestamp(validDuration) : '--:--'}
            </span>

            {activeMarker && (
              <button
                type="button"
                onClick={() => handleMarkerClick(activeMarker)}
                title={`Q${activeMarker.questionNumber}: ${activeMarker.label}`}
                className="hidden min-w-0 max-w-[240px] items-center gap-1.5 truncate rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white/95 transition-colors hover:bg-white/25 sm:inline-flex"
              >
                <span className={`shrink-0 font-bold ${activeMarker.isCoding ? 'text-sky-300' : 'text-amber-300'}`}>
                  Q{activeMarker.questionNumber}
                </span>
                <span className="truncate">{activeMarker.label}</span>
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <div className="group/vol flex items-center gap-1">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
                className="rounded p-1 text-white/95 transition-colors hover:bg-white/15 hover:text-white"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX size={16} />
                ) : volume < 0.5 ? (
                  <Volume1 size={16} />
                ) : (
                  <Volume2 size={16} />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="Volume"
                className="hidden w-16 accent-white sm:block"
              />
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="rounded p-1 text-white/95 transition-colors hover:bg-white/15 hover:text-white"
            >
              {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
