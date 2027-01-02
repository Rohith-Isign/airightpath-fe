import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Flame,
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Sparkles,
  Square,
  Trophy,
  Volume2,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useCachedLoad } from '@/hooks/useCachedLoad';
import { useSpeechSynthesis } from '@/hooks/useSpeechSynthesis';
import { learningService } from '@/services/learning.service';
import { scoreTone } from '@/utils/comm-score';
import {
  COMM_LEVEL_LABEL,
  type CommAttempt,
  type CommLevel,
  type CommQuestion,
  type CommunicationHome,
} from '@/types/communication.types';

const LEVELS: { key: CommLevel; label: string; duration: string; hint: string }[] = [
  { key: 'BEGINNER', label: 'Basic', duration: '~1.5 min', hint: 'Clear everyday voice notes & briefings' },
  { key: 'INTERMEDIATE', label: 'Intermediate', duration: '~2 min', hint: 'Workplace briefings & client voice memos' },
  { key: 'ADVANCED', label: 'Advanced', duration: '~2.5–3 min', hint: 'Case studies, talks & nuanced updates' },
];

const SPEED_OPTIONS = [0.75, 1, 1.25] as const;

function formatClock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function errorText(err: unknown) {
  return err instanceof Error ? err.message : 'Could not prepare the audio clip. Please try again.';
}

function isTrueFalseQuestion(q: CommQuestion): boolean {
  if (q.type === 'TRUE_FALSE') return true;
  if (q.options.length !== 2) return false;
  const lower = q.options.map((o) => o.trim().toLowerCase());
  return lower.includes('true') && lower.includes('false');
}

export function ListeningGamePanel({
  home,
  initialLevel = 'BEGINNER',
  onChanged,
}: {
  home?: CommunicationHome;
  initialLevel?: CommLevel;
  onChanged?: () => void;
}) {
  const [level, setLevel] = useState<CommLevel>(initialLevel);
  const [activeTaskKey, setActiveTaskKey] = useState<string>('');
  const [attempt, setAttempt] = useState<CommAttempt | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  // Real MP3 audio state (with browser TTS fallback when server TTS is unavailable).
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioLoading, setAudioLoading] = useState(false);
  const [usingFallbackVoice, setUsingFallbackVoice] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState<number>(1);
  const [plays, setPlays] = useState(0);
  const [audioCompleted, setAudioCompleted] = useState(false);

  // Questions & submission state
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showScript, setShowScript] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const { isSpeaking: fallbackSpeaking, speak: speakFallback, stop: stopFallback } = useSpeechSynthesis();

  const { data: history, reload: reloadHistory } = useCachedLoad('comm:history:LISTENING', () =>
    learningService.communication.history('LISTENING'),
  );

  const levelTasks = useMemo(() => {
    if (!home) return [];
    return home.catalog.filter((t) => t.skill === 'LISTENING' && t.levels.includes(level));
  }, [home, level]);

  const effectiveTaskKey = useMemo(() => {
    if (levelTasks.some((t) => t.key === activeTaskKey)) return activeTaskKey;
    return levelTasks[0]?.key ?? '';
  }, [activeTaskKey, levelTasks]);

  const limitReached = home ? home.todayCount >= home.dailyLimit : false;
  const listeningStats = home?.skills.find((s) => s.skill === 'LISTENING');
  const submitted = attempt?.status === 'SUBMITTED' && Boolean(attempt.result);
  const questions = attempt?.task.questions ?? [];
  const totalEstimated = duration || attempt?.task.estimatedSeconds || 0;
  const progressPct = totalEstimated > 0 ? Math.min(100, (currentTime / totalEstimated) * 100) : 0;
  const allAnswered = questions.length > 0 && questions.every((_, idx) => answers[idx] !== undefined);
  const playingNow = usingFallbackVoice ? fallbackSpeaking : isPlaying;

  const cleanupAudio = useCallback(() => {
    stopFallback();
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setAudioUrl(null);
    setUsingFallbackVoice(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setPlays(0);
  }, [stopFallback]);

  useEffect(() => cleanupAudio, [cleanupAudio]);

  // Keep HTML5 audio playback rate in sync with speed selector.
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [speed]);

  const loadAudioForAttempt = useCallback(async (nextAttempt: CommAttempt) => {
    setAudioLoading(true);
    setUsingFallbackVoice(false);
    try {
      const blob = await learningService.communication.getAudioBlob(nextAttempt.id);
      if (blob && blob.size > 0) {
        if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        setAudioUrl(url);
      } else {
        // Fallback to browser voice only if server TTS is not configured/available.
        setUsingFallbackVoice(true);
      }
    } finally {
      setAudioLoading(false);
    }
  }, []);

  const openExistingAttempt = useCallback(
    async (id: string) => {
      cleanupAudio();
      setGenError(null);
      setSubmitError(null);
      setAnswers({});
      setShowScript(false);
      setGenerating(true);
      try {
        const loaded = await learningService.communication.getAttempt(id);
        setAttempt(loaded);
        setAudioCompleted(loaded.status === 'SUBMITTED');
        setShowScript(loaded.status === 'SUBMITTED');
        if (loaded.status !== 'SUBMITTED') {
          await loadAudioForAttempt(loaded);
        } else {
          void loadAudioForAttempt(loaded);
        }
      } catch (err) {
        setGenError(errorText(err));
      } finally {
        setGenerating(false);
      }
    },
    [cleanupAudio, loadAudioForAttempt],
  );

  const generateNewClip = useCallback(
    async (taskKeyOverride?: string) => {
      const targetKey = taskKeyOverride || effectiveTaskKey;
      if (!targetKey || limitReached) return;
      cleanupAudio();
      setGenError(null);
      setSubmitError(null);
      setAnswers({});
      setAudioCompleted(false);
      setShowScript(false);
      setGenerating(true);
      try {
        const created = await learningService.communication.start('LISTENING', level, targetKey);
        setAttempt(created);
        onChanged?.();
        void reloadHistory();
        await loadAudioForAttempt(created);
      } catch (err) {
        setGenError(errorText(err));
      } finally {
        setGenerating(false);
      }
    },
    [cleanupAudio, effectiveTaskKey, level, limitReached, loadAudioForAttempt, onChanged, reloadHistory],
  );

  const handleTogglePlay = async () => {
    if (!attempt) return;
    if (usingFallbackVoice) {
      if (fallbackSpeaking) {
        stopFallback();
        setIsPlaying(false);
      } else {
        const text = attempt.task.script || attempt.result?.script || '';
        if (!text) return;
        setPlays((p) => p + 1);
        setIsPlaying(true);
        speakFallback(text, { rate: speed, lang: 'en-IN' });
      }
      return;
    }

    const el = audioRef.current;
    if (!el || !audioUrl) return;
    if (el.paused) {
      if (el.ended || el.currentTime === 0) {
        setPlays((p) => p + 1);
      }
      el.playbackRate = speed;
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setGenError('Audio playback was blocked by the browser. Click Play again.');
      }
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  // Detect when browser TTS fallback finishes speaking.
  const prevFallbackRef = useRef(false);
  useEffect(() => {
    if (usingFallbackVoice && prevFallbackRef.current && !fallbackSpeaking) {
      setIsPlaying(false);
      setAudioCompleted(true);
    }
    prevFallbackRef.current = fallbackSpeaking;
  }, [fallbackSpeaking, usingFallbackVoice]);

  const handleStopAudio = () => {
    if (usingFallbackVoice) {
      stopFallback();
    } else if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    if (audioRef.current && Number.isFinite(val)) {
      audioRef.current.currentTime = val;
      setCurrentTime(val);
    }
  };

  const handleSubmit = async () => {
    if (!attempt || !allAnswered || submitting) return;
    handleStopAudio();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const ordered = questions.map((_, idx) => answers[idx] ?? -1);
      const graded = await learningService.communication.submit(attempt.id, { answers: ordered });
      setAttempt(graded);
      setShowScript(true);
      onChanged?.();
      void reloadHistory();
    } catch (err) {
      setSubmitError(errorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectLevel = (nextLevel: CommLevel) => {
    if (nextLevel === level) return;
    cleanupAudio();
    setLevel(nextLevel);
    setActiveTaskKey('');
    setAttempt(null);
    setAnswers({});
    setAudioCompleted(false);
    setShowScript(false);
    setGenError(null);
  };

  const reviewByIdx = attempt?.result?.review ?? [];
  const levelMeta = LEVELS.find((l) => l.key === level)!;

  return (
    <div className="space-y-5">
      {/* Hidden HTML5 audio element for real MP3 narration */}
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="auto"
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setAudioCompleted(true);
          }}
        />
      )}

      {/* Studio Header */}
      <section className="rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50 via-[var(--surface)] to-[var(--surface)] p-5 shadow-sm dark:border-[var(--border)] dark:from-emerald-950/30">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)]">
              <Headphones size={22} />
            </span>
            <div>
              <h2 className="text-xl font-bold text-[var(--text)]">Listening Audio Studio</h2>
              <p className="text-sm text-[var(--textSecondary)]">
                Fresh, unpredictable 1.5–3 min audio clips generated every time — then True/False &amp; MCQ questions
                based on what you heard.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 shadow-sm">
              <Trophy size={16} className="text-amber-500" />
              <span className="text-xs font-medium text-[var(--textSecondary)]">CEFR</span>
              <span className="text-base font-black text-[var(--text)]">{listeningStats?.cefr ?? '—'}</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 shadow-sm">
              <Flame size={16} className="text-orange-500" />
              <span className="text-xs font-medium text-[var(--textSecondary)]">Completed</span>
              <span className="text-base font-black text-[var(--text)]">{listeningStats?.attempts ?? 0}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Level Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">Level</span>
          <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--background)] p-1">
            {LEVELS.map((l) => (
              <button
                key={l.key}
                type="button"
                onClick={() => handleSelectLevel(l.key)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  l.key === level
                    ? 'bg-[var(--primary)] text-white shadow-sm'
                    : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
          <span className="hidden text-xs text-[var(--textTertiary)] sm:inline">{levelMeta.hint}</span>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--background)] px-3 py-1 text-xs font-semibold text-[var(--textSecondary)]">
          <Clock size={12} className="text-[var(--primary)]" />
          Clip length: {levelMeta.duration}
        </span>
      </div>

      {/* Audio Format Cards */}
      <section className="grid gap-4 sm:grid-cols-2">
        {levelTasks.map((task) => {
          const selected = task.key === effectiveTaskKey;
          return (
            <button
              key={task.key}
              type="button"
              onClick={() => {
                setActiveTaskKey(task.key);
                void generateNewClip(task.key);
              }}
              disabled={generating || limitReached}
              className={`flex flex-col rounded-2xl border p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60 ${
                selected
                  ? 'border-[var(--primary)] bg-[var(--surfaceHover)]/60 ring-1 ring-[var(--primary)]/20'
                  : 'border-[var(--border)] bg-[var(--surface)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--primary)]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--primary)]">
                  <Volume2 size={12} /> Fresh Audio
                </span>
                <span className="text-xs font-semibold text-[var(--textSecondary)]">{levelMeta.duration}</span>
              </div>
              <p className="mt-2.5 text-base font-bold text-[var(--text)]">{task.title}</p>
              <p className="mt-1 flex-1 text-xs leading-relaxed text-[var(--textSecondary)]">{task.description}</p>
              <div className="mt-3 flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--textTertiary)]">MCQs + True / False</span>
                <span className="font-semibold text-[var(--primary)]">Generate clip →</span>
              </div>
            </button>
          );
        })}
      </section>

      {limitReached && (
        <p className="rounded-xl bg-[var(--warning)]/10 p-3 text-sm text-[var(--warning)]">
          You have reached today’s limit of {home?.dailyLimit} communication exercises. Revisit your history below —
          fresh audio clips open tomorrow.
        </p>
      )}

      {genError && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 p-3.5 text-sm text-[var(--error)]">
          <AlertTriangle size={16} />
          <span className="flex-1">{genError}</span>
          <Button size="sm" variant="outline" onClick={() => void generateNewClip()}>
            Try again
          </Button>
        </div>
      )}

      {/* Active Listening Stage */}
      {generating ? (
        <section className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-12 text-center shadow-sm">
          <Loader2 size={28} className="animate-spin text-[var(--primary)]" />
          <div>
            <p className="text-base font-bold text-[var(--text)]">Creating a fresh, unpredictable audio clip…</p>
            <p className="mt-1 text-sm text-[var(--textSecondary)]">
              Writing a brand-new {levelMeta.duration} narration and mixed True/False &amp; MCQ questions. This may take
              up to a minute.
            </p>
          </div>
        </section>
      ) : !attempt ? (
        <section className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-10 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)]">
            <Headphones size={26} />
          </span>
          <div className="max-w-lg">
            <h3 className="text-lg font-bold text-[var(--text)]">Ready for a new listening clip?</h3>
            <p className="mt-1 text-sm text-[var(--textSecondary)]">
              Every clip is freshly generated — never the same recording twice. Listen carefully to the full{' '}
              {levelMeta.duration} audio, then answer True/False and multiple-choice questions.
            </p>
          </div>
          <Button
            size="md"
            leftIcon={<Shuffle size={16} />}
            disabled={limitReached || !effectiveTaskKey}
            onClick={() => void generateNewClip()}
          >
            Generate New Audio Clip
          </Button>
        </section>
      ) : (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--primary)]/10 px-2.5 py-0.5 text-xs font-bold text-[var(--primary)]">
                  {COMM_LEVEL_LABEL[attempt.level]}
                </span>
                {attempt.task.style && (
                  <span className="rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-0.5 text-xs font-medium capitalize text-[var(--textSecondary)]">
                    {attempt.task.style}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--textTertiary)]">
                  <Clock size={12} />
                  {totalEstimated > 0 ? `~${formatClock(totalEstimated)}` : levelMeta.duration}
                </span>
              </div>
              <h3 className="mt-2 text-lg font-bold text-[var(--text)]">{attempt.title}</h3>
            </div>

            <Button
              variant="outline"
              size="sm"
              leftIcon={<Shuffle size={14} />}
              disabled={generating || limitReached}
              onClick={() => void generateNewClip()}
            >
              New Audio Clip
            </Button>
          </div>

          {/* Audio Player */}
          <div className="mt-4 space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surfaceHover)]/60 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={audioLoading}
                onClick={() => void handleTogglePlay()}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-white shadow transition hover:opacity-90 disabled:opacity-50"
                aria-label={playingNow ? 'Pause audio' : 'Play audio'}
              >
                {audioLoading ? (
                  <Loader2 size={20} className="animate-spin" />
                ) : playingNow ? (
                  <Pause size={20} />
                ) : (
                  <Play size={20} className="ml-0.5" />
                )}
              </button>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--text)]">
                    {audioLoading
                      ? 'Generating studio audio…'
                      : playingNow
                        ? 'Playing audio clip…'
                        : audioCompleted
                          ? 'Audio complete — answer below'
                          : 'Click Play to listen'}
                  </span>
                  <span className="tabular-nums text-[var(--textSecondary)]">
                    {usingFallbackVoice
                      ? `~${formatClock(totalEstimated)}`
                      : `${formatClock(currentTime)} / ${formatClock(totalEstimated)}`}
                  </span>
                </div>

                {!usingFallbackVoice ? (
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, duration || attempt.task.estimatedSeconds || 1)}
                    step={0.5}
                    value={Math.min(currentTime, duration || attempt.task.estimatedSeconds || 1)}
                    onChange={handleSeek}
                    disabled={!audioUrl || audioLoading}
                    aria-label="Audio progress"
                    className="h-1.5 w-full cursor-pointer accent-[var(--primary)]"
                  />
                ) : (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
                    <div
                      className={`h-full rounded-full bg-[var(--primary)] transition-all ${
                        playingNow ? 'w-2/3 animate-pulse' : audioCompleted ? 'w-full' : 'w-0'
                      }`}
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px] font-semibold">
                {SPEED_OPTIONS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setSpeed(spd)}
                    className={`rounded-md px-2 py-1 transition ${
                      speed === spd
                        ? 'bg-[var(--primary)] text-white'
                        : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>

              {playingNow && (
                <Button variant="ghost" size="sm" leftIcon={<Square size={13} />} onClick={handleStopAudio}>
                  Stop
                </Button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--textSecondary)]">
              <span>
                Played {plays} time{plays === 1 ? '' : 's'}
                {progressPct >= 99 ? ' · Finished' : ''}
                {usingFallbackVoice ? ' · Browser voice fallback' : ''}
              </span>

              <div className="flex items-center gap-2">
                {!audioCompleted && !submitted && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      handleStopAudio();
                      setAudioCompleted(true);
                    }}
                  >
                    Unlock Questions
                  </Button>
                )}
                {submitted && (
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={showScript ? <EyeOff size={14} /> : <Eye size={14} />}
                    onClick={() => setShowScript((v) => !v)}
                  >
                    {showScript ? 'Hide Script' : 'Show Script'}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Score banner after submit */}
          {submitted && attempt.result && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-200">
              <div className="flex items-start gap-2.5">
                <Sparkles size={18} className="mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-bold">
                    {attempt.result.correct} of {attempt.result.total} correct · CEFR{' '}
                    {attempt.result.cefr ?? attempt.cefr}
                  </p>
                  <p className="mt-0.5 text-xs opacity-85">
                    Review every answer and explanation below, or open the audio script to double-check key details.
                  </p>
                </div>
              </div>
              <span className="text-2xl font-black">{attempt.result.score}%</span>
            </div>
          )}

          {/* Post-submit Script */}
          {submitted && showScript && (attempt.result?.script || attempt.task.script) && (
            <div className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--textTertiary)]">
                Audio Script
              </p>
              <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text)]">
                {attempt.result?.script || attempt.task.script}
              </p>
            </div>
          )}

          {/* Questions */}
          <div className="mt-5">
            {!audioCompleted && !submitted ? (
              <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)]/50 p-6 text-center text-sm text-[var(--textSecondary)]">
                Press <strong className="text-[var(--text)]">Play</strong> above and listen closely. Your{' '}
                <strong className="text-[var(--text)]">{questions.length}</strong> mixed{' '}
                <strong className="text-[var(--text)]">True / False &amp; MCQ</strong> questions will unlock once the
                audio finishes.
              </div>
            ) : (
              <div className="space-y-4">
                {questions.map((q, qIdx) => {
                  const tf = isTrueFalseQuestion(q);
                  const rev = reviewByIdx[qIdx];
                  const picked = rev ? rev.selected : answers[qIdx];
                  return (
                    <div key={qIdx} className="rounded-xl border border-[var(--border)] bg-[var(--background)]/40 p-4">
                      <div className="mb-2.5 flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                            tf
                              ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {tf ? 'True / False' : 'MCQ'}
                        </span>
                        <p className="text-sm font-semibold text-[var(--text)]">
                          {qIdx + 1}. {q.question}
                        </p>
                      </div>

                      <div className={`grid gap-2 ${tf ? 'grid-cols-2 max-w-md' : 'sm:grid-cols-2'}`}>
                        {q.options.map((opt, oIdx) => {
                          const isPicked = picked === oIdx;
                          const isCorrect = rev ? oIdx === rev.answer : false;
                          let style =
                            'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--primary)]/60';
                          if (submitted && rev) {
                            if (isCorrect) {
                              style =
                                'border-emerald-500 bg-emerald-50 font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200';
                            } else if (isPicked) {
                              style =
                                'border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200';
                            }
                          } else if (isPicked) {
                            style = 'border-[var(--primary)] bg-[var(--primary)]/10 font-semibold text-[var(--primary)]';
                          }
                          return (
                            <button
                              key={oIdx}
                              type="button"
                              disabled={submitted}
                              onClick={() => setAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${style}`}
                            >
                              <span>
                                {!tf && <strong className="mr-2">{String.fromCharCode(65 + oIdx)}.</strong>}
                                {opt}
                              </span>
                              {submitted && rev && isCorrect && (
                                <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
                              )}
                              {submitted && rev && isPicked && !isCorrect && (
                                <XCircle size={15} className="shrink-0 text-rose-600" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {submitted && rev?.explanation && (
                        <p className="mt-2.5 text-xs leading-relaxed text-[var(--textSecondary)]">
                          <strong className="text-[var(--text)]">Explanation:</strong> {rev.explanation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {submitError && (
            <p className="mt-4 flex items-center gap-2 rounded-xl bg-[var(--error)]/10 p-3 text-sm text-[var(--error)]">
              <AlertTriangle size={16} /> {submitError}
            </p>
          )}

          {/* Action Buttons */}
          {(audioCompleted || submitted) && (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {!submitted ? (
                <Button size="md" disabled={!allAnswered || submitting} isLoading={submitting} onClick={() => void handleSubmit()}>
                  Submit Answers
                </Button>
              ) : (
                <>
                  <Button
                    variant="outline"
                    size="md"
                    leftIcon={<RotateCcw size={15} />}
                    onClick={() => {
                      handleStopAudio();
                      setCurrentTime(0);
                      void handleTogglePlay();
                    }}
                  >
                    Replay Audio
                  </Button>
                  <Button
                    size="md"
                    rightIcon={<ArrowRight size={15} />}
                    disabled={limitReached || generating}
                    onClick={() => void generateNewClip()}
                  >
                    Next Unpredictable Clip
                  </Button>
                </>
              )}
            </div>
          )}
        </section>
      )}

      {/* History */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
        <h3 className="mb-3 font-semibold text-[var(--text)]">Your listening history</h3>
        {!history ? (
          <p className="text-sm text-[var(--textSecondary)]">Loading…</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-[var(--textSecondary)]">
            No audio clips completed yet. Pick a format above to generate your first clip.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {history.slice(0, 10).map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => void openExistingAttempt(item.id)}
                  className="flex w-full items-center gap-3 py-3 text-left transition hover:bg-[var(--background)]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-[var(--text)]">{item.title}</span>
                    <span className="text-xs text-[var(--textSecondary)]">
                      {COMM_LEVEL_LABEL[item.level]} · {new Date(item.createdAt).toLocaleDateString()}
                    </span>
                  </span>
                  {item.status === 'SUBMITTED' ? (
                    <span className={`text-sm font-bold ${scoreTone(item.score)}`}>
                      {item.score}% · {item.cefr}
                    </span>
                  ) : (
                    <span className="rounded-full bg-[var(--warning)]/10 px-2 py-0.5 text-xs font-medium text-[var(--warning)]">
                      Continue
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
