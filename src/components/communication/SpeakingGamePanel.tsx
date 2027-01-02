import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  CheckCircle2,
  Clock,
  Flame,
  Gauge,
  Lightbulb,
  Mic,
  RotateCcw,
  Shuffle,
  Sparkles,
  Square,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { MIC_AUDIO_CONSTRAINTS } from '@/config/audio.config';
import { useSpeechSynthesis } from '@/hooks/useSpeechSynthesis';
import type { CommLevel } from '@/types/communication.types';
import {
  FILLER_WORDS,
  LEVELS,
  SPEAKING_PROMPTS,
  SPEAKING_TASKS,
  classifyPace,
  countFillers,
  normalizeWord,
  pickRandomPrompt,
  scoreExactReading,
  scoreSummary,
  type SpeakingPrompt,
  type SpeakingTaskDef,
  type SummaryEvaluation,
  type WordMatchResult,
} from '@/components/communication/speakingGameData';

interface GameProgress {
  points: number;
  streak: number;
  completedPromptIds: string[];
  seenPromptIds: string[];
  bestScoreByTask: Record<string, number>;
}

type EvalOutcome =
  | {
      mode: 'read';
      data: WordMatchResult;
      passed: boolean;
      threshold: number;
      wpm: number | null;
      fillerCount: number;
      durationSec: number;
      wordCount: number;
    }
  | {
      mode: 'summary';
      data: SummaryEvaluation;
      passed: boolean;
      minWords: number;
      durationSec: number;
    };

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const STORAGE_KEY_V2 = 'rightpath:speaking-game:v2';
const LEGACY_STORAGE_KEY_V1 = 'rightpath:speaking-game:v1';
const SPEED_OPTIONS = [0.75, 0.9, 1] as const;

const EMPTY_PROGRESS: GameProgress = {
  points: 0,
  streak: 0,
  completedPromptIds: [],
  seenPromptIds: [],
  bestScoreByTask: {},
};

function loadProgress(): GameProgress {
  if (typeof window === 'undefined') return EMPTY_PROGRESS;
  try {
    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<GameProgress>;
      return {
        points: typeof parsed.points === 'number' ? parsed.points : 0,
        streak: typeof parsed.streak === 'number' ? parsed.streak : 0,
        completedPromptIds: Array.isArray(parsed.completedPromptIds) ? parsed.completedPromptIds : [],
        seenPromptIds: Array.isArray(parsed.seenPromptIds) ? parsed.seenPromptIds : [],
        bestScoreByTask:
          parsed.bestScoreByTask && typeof parsed.bestScoreByTask === 'object' ? parsed.bestScoreByTask : {},
      };
    }

    const rawV1 = window.localStorage.getItem(LEGACY_STORAGE_KEY_V1);
    if (rawV1) {
      const v1 = JSON.parse(rawV1) as { points?: number; streak?: number };
      return {
        ...EMPTY_PROGRESS,
        points: typeof v1.points === 'number' ? v1.points : 0,
        streak: typeof v1.streak === 'number' ? v1.streak : 0,
      };
    }
  } catch {
    // Ignore malformed localStorage entries
  }
  return EMPTY_PROGRESS;
}

function saveProgress(next: GameProgress) {
  try {
    window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function HighlightedTranscript({ text }: { text: string }) {
  const parts = text.split(/(\s+)/);
  return (
    <>
      {parts.map((part, idx) => {
        if (/^\s+$/.test(part)) return part;
        const isFiller = FILLER_WORDS.has(normalizeWord(part));
        if (!isFiller) return <span key={idx}>{part}</span>;
        return (
          <mark
            key={idx}
            className="rounded bg-amber-300/60 px-1 text-amber-950 dark:bg-amber-500/30 dark:text-amber-200"
            title="Filler word — try pausing silently instead"
          >
            {part}
          </mark>
        );
      })}
    </>
  );
}

export function SpeakingGamePanel({ initialLevel = 'BEGINNER' }: { initialLevel?: CommLevel }) {
  const { showToast } = useToast();
  const [level, setLevel] = useState<CommLevel>(initialLevel);
  const [progress, setProgress] = useState<GameProgress>(loadProgress);
  const [speechRate, setSpeechRate] = useState<number>(0.9);

  const levelTasks = useMemo(() => SPEAKING_TASKS.filter((t) => t.level === level), [level]);
  const [activeTaskId, setActiveTaskId] = useState<string>(() => {
    const first = SPEAKING_TASKS.find((t) => t.level === initialLevel) ?? SPEAKING_TASKS[0];
    return first.id;
  });

  const activeTask: SpeakingTaskDef = useMemo(
    () => levelTasks.find((t) => t.id === activeTaskId) ?? levelTasks[0],
    [activeTaskId, levelTasks],
  );

  const [activePrompt, setActivePrompt] = useState<SpeakingPrompt>(() => {
    const initial = loadProgress();
    const firstTask = SPEAKING_TASKS.find((t) => t.level === initialLevel) ?? SPEAKING_TASKS[0];
    return pickRandomPrompt(firstTask.id, initial.seenPromptIds);
  });

  const [isListening, setIsListening] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [spokenText, setSpokenText] = useState('');
  const [outcome, setOutcome] = useState<EvalOutcome | null>(null);
  const [justEarnedPoint, setJustEarnedPoint] = useState(false);
  const [pointToastKey, setPointToastKey] = useState(0);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [showReference, setShowReference] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const audioUrlRef = useRef<string | null>(null);
  const spokenRef = useRef('');
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const { isSpeaking, speak, stop: stopSpeech } = useSpeechSynthesis();

  const isReadAloud = activeTask.kind === 'READ_ALOUD';

  const revokeAudioUrl = useCallback(() => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setRecordedAudioUrl(null);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopLocalRecorder = useCallback((keepBlob: boolean) => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      if (!keepBlob) rec.onstop = null;
      try {
        rec.stop();
      } catch {
        // Already stopped
      }
    }
    if (!keepBlob) {
      recordedChunksRef.current = [];
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
      }
      mediaRecorderRef.current = null;
    }
  }, []);

  const resetAttempt = useCallback(() => {
    stopSpeech();
    stopTimer();
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      try {
        recognitionRef.current.stop();
      } catch {
        // Already stopped
      }
      recognitionRef.current = null;
    }
    stopLocalRecorder(false);
    revokeAudioUrl();
    setIsListening(false);
    setElapsedSeconds(0);
    setSpokenText('');
    spokenRef.current = '';
    setOutcome(null);
    setJustEarnedPoint(false);
    setShowReference(false);
  }, [revokeAudioUrl, stopLocalRecorder, stopSpeech, stopTimer]);

  useEffect(() => resetAttempt, [resetAttempt]);

  const markPromptSeen = useCallback((promptId: string, taskId: string) => {
    setProgress((prev) => {
      const taskPromptIds = SPEAKING_PROMPTS.filter((p) => p.taskId === taskId).map((p) => p.id);
      const otherSeen = prev.seenPromptIds.filter((id) => !taskPromptIds.includes(id));
      const taskSeen = prev.seenPromptIds.filter((id) => taskPromptIds.includes(id));
      const nextTaskSeen =
        taskSeen.length >= taskPromptIds.length ? [promptId] : [...new Set([...taskSeen, promptId])];
      const next: GameProgress = { ...prev, seenPromptIds: [...otherSeen, ...nextTaskSeen] };
      saveProgress(next);
      return next;
    });
  }, []);

  const selectTaskAndRandomPrompt = useCallback(
    (taskId: string, currentPromptId?: string) => {
      resetAttempt();
      setActiveTaskId(taskId);
      const picked = pickRandomPrompt(taskId, progress.seenPromptIds, currentPromptId);
      setActivePrompt(picked);
      markPromptSeen(picked.id, taskId);
    },
    [markPromptSeen, progress.seenPromptIds, resetAttempt],
  );

  const handleSelectLevel = (nextLevel: CommLevel) => {
    if (nextLevel === level) return;
    setLevel(nextLevel);
    const nextTasks = SPEAKING_TASKS.filter((t) => t.level === nextLevel);
    const targetKind = activeTask.kind;
    const matchTask = nextTasks.find((t) => t.kind === targetKind) ?? nextTasks[0];
    if (matchTask) {
      selectTaskAndRandomPrompt(matchTask.id);
    }
  };

  const handleShufflePrompt = () => {
    selectTaskAndRandomPrompt(activeTask.id, activePrompt.id);
  };

  const handleSwitchTask = () => {
    const idx = levelTasks.findIndex((t) => t.id === activeTask.id);
    const nextTask = levelTasks[(idx + 1) % levelTasks.length];
    selectTaskAndRandomPrompt(nextTask.id);
  };

  const evaluateTranscript = useCallback(
    (transcript: string, durationSec: number) => {
      const cleaned = transcript.trim();
      if (!cleaned) {
        showToast('No speech detected. Click Start Speaking and speak clearly into your mic.', 'warning');
        return;
      }

      const rawWordCount = cleaned.split(/\s+/).filter(Boolean).length;
      const wpm = durationSec >= 3 ? Math.round((rawWordCount / durationSec) * 60) : null;
      const fillers = countFillers(cleaned);

      let nextOutcome: EvalOutcome;
      let scorePercent: number;

      if (isReadAloud) {
        const match = scoreExactReading(activePrompt.prompt, cleaned);
        const passed = match.accuracy >= activeTask.targetThreshold;
        nextOutcome = {
          mode: 'read',
          data: match,
          passed,
          threshold: activeTask.targetThreshold,
          wpm,
          fillerCount: fillers,
          durationSec,
          wordCount: rawWordCount,
        };
        scorePercent = match.accuracy;
      } else {
        const summaryEval = scoreSummary(activePrompt, cleaned, activeTask.targetThreshold, durationSec);
        nextOutcome = {
          mode: 'summary',
          data: summaryEval,
          passed: summaryEval.passed,
          minWords: activeTask.targetThreshold,
          durationSec,
        };
        scorePercent = summaryEval.score;
      }

      setSpokenText(cleaned);
      setOutcome(nextOutcome);

      setProgress((prev) => {
        const alreadyDone = prev.completedPromptIds.includes(activePrompt.id);
        const earnedNewPoint = nextOutcome.passed && !alreadyDone;
        const prevBest = prev.bestScoreByTask[activeTask.id] ?? 0;
        const next: GameProgress = {
          points: earnedNewPoint ? prev.points + 1 : prev.points,
          streak: nextOutcome.passed ? prev.streak + 1 : 0,
          completedPromptIds: earnedNewPoint ? [...prev.completedPromptIds, activePrompt.id] : prev.completedPromptIds,
          seenPromptIds: prev.seenPromptIds.includes(activePrompt.id)
            ? prev.seenPromptIds
            : [...prev.seenPromptIds, activePrompt.id],
          bestScoreByTask: {
            ...prev.bestScoreByTask,
            [activeTask.id]: Math.max(prevBest, scorePercent),
          },
        };
        saveProgress(next);
        if (earnedNewPoint) {
          setJustEarnedPoint(true);
          setPointToastKey((k) => k + 1);
        } else {
          setJustEarnedPoint(false);
        }
        return next;
      });
    },
    [activePrompt, activeTask, isReadAloud, showToast],
  );

  const handleStopAndScore = useCallback(() => {
    const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    stopTimer();
    const rec = recognitionRef.current;
    if (rec) {
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Already stopped
      }
      recognitionRef.current = null;
    }
    stopLocalRecorder(true);
    setIsListening(false);
    evaluateTranscript(spokenRef.current, durationSec);
  }, [evaluateTranscript, stopLocalRecorder, stopTimer]);

  const startLocalReplayRecorder = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: MIC_AUDIO_CONSTRAINTS });
      micStreamRef.current = stream;
      recordedChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e: BlobEvent) => {
        if (e.data && e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        recordedChunksRef.current = [];
        stream.getTracks().forEach((t) => t.stop());
        if (micStreamRef.current === stream) micStreamRef.current = null;
        mediaRecorderRef.current = null;
        if (blob.size > 0) {
          if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
          const url = URL.createObjectURL(blob);
          audioUrlRef.current = url;
          setRecordedAudioUrl(url);
        }
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
    } catch {
      // Self-replay is optional; live speech recognition can continue without it
    }
  };

  const handleStartSpeaking = () => {
    if (isListening) return;
    resetAttempt();

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;

    if (!SpeechRec) {
      showToast('Speech recognition is unavailable in this browser. Please use Chrome or Edge.', 'warning');
      return;
    }

    const recognition = new SpeechRec();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i++) {
        combined += `${event.results[i][0].transcript} `;
      }
      const cleaned = combined.trim();
      spokenRef.current = cleaned;
      setSpokenText(cleaned);
    };
    recognition.onerror = () => {
      stopTimer();
      stopLocalRecorder(false);
      setIsListening(false);
      showToast('Microphone stopped. Check permissions and try again.', 'warning');
    };
    recognition.onend = () => {
      stopTimer();
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      startedAtRef.current = Date.now();
      setElapsedSeconds(0);
      setIsListening(true);
      void startLocalReplayRecorder();
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      showToast('Could not start speech recognition. Please try again.', 'warning');
    }
  };

  const liveReadPreview = useMemo(() => {
    if (!isReadAloud) return null;
    if (outcome?.mode === 'read') return outcome.data;
    return spokenText.trim() ? scoreExactReading(activePrompt.prompt, spokenText) : null;
  }, [activePrompt.prompt, isReadAloud, outcome, spokenText]);

  const levelPromptIds = useMemo(() => {
    const taskIds = new Set(levelTasks.map((t) => t.id));
    return SPEAKING_PROMPTS.filter((p) => taskIds.has(p.taskId)).map((p) => p.id);
  }, [levelTasks]);

  const levelClearedCount = useMemo(
    () => levelPromptIds.filter((id) => progress.completedPromptIds.includes(id)).length,
    [levelPromptIds, progress.completedPromptIds],
  );
  const levelPct = levelPromptIds.length ? Math.round((levelClearedCount / levelPromptIds.length) * 100) : 0;
  const promptAlreadyCleared = progress.completedPromptIds.includes(activePrompt.id);
  const spokenWordCount = spokenText.trim() ? spokenText.trim().split(/\s+/).length : 0;
  const topicInstruction = activePrompt.topicPrompt ?? `Summarize "${activePrompt.label}" aloud in your own words.`;
  const spokenAudioText = isReadAloud ? activePrompt.prompt : `${activePrompt.label}. ${topicInstruction}`;
  const suggestedSeconds = activeTask.targetThreshold >= 20 ? '30–60 sec' : activeTask.targetThreshold >= 15 ? '20–45 sec' : '15–30 sec';
  const outcomeScore = outcome ? (outcome.mode === 'read' ? outcome.data.accuracy : outcome.data.score) : 0;
  const outcomeWpm = outcome ? (outcome.mode === 'read' ? outcome.wpm : outcome.data.wpm) : null;
  const outcomeFillers = outcome ? (outcome.mode === 'read' ? outcome.fillerCount : outcome.data.fillerCount) : 0;
  const outcomeWords = outcome ? (outcome.mode === 'read' ? outcome.wordCount : outcome.data.wordCount) : 0;
  const paceMeta = classifyPace(outcomeWpm);

  return (
    <div className="space-y-5">
      {/* Header + Game Stats */}
      <section className="rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50 via-[var(--surface)] to-[var(--surface)] p-5 shadow-sm dark:border-[var(--border)] dark:from-emerald-950/30">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)]">
              <Mic size={22} />
            </span>
            <div>
              <h2 className="text-xl font-bold text-[var(--text)]">Speaking Practice Studio</h2>
              <p className="text-sm text-[var(--textSecondary)]">
                Read displayed sentences aloud and speak your own summary on given topics — earn{' '}
                <b className="text-[var(--primary)]">+1 pt</b> per cleared prompt.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 shadow-sm">
              <Trophy size={16} className="text-amber-500" />
              <span className="text-xs font-medium text-[var(--textSecondary)]">Points</span>
              <span className="text-base font-black text-[var(--text)]">{progress.points}</span>
              {justEarnedPoint && (
                <span
                  key={pointToastKey}
                  className="pointer-events-none absolute -right-2 -top-3 animate-bounce rounded-full bg-[var(--primary)] px-2 py-0.5 text-xs font-bold text-white shadow"
                >
                  +1
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 shadow-sm">
              <Flame size={16} className="text-orange-500" />
              <span className="text-xs font-medium text-[var(--textSecondary)]">Streak</span>
              <span className="text-base font-black text-[var(--text)]">{progress.streak}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Level Switcher + Progress */}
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
          <span className="hidden text-xs text-[var(--textTertiary)] sm:inline">
            {LEVELS.find((l) => l.key === level)?.hint}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-[var(--textSecondary)]">
            {levelClearedCount} / {levelPromptIds.length} cleared
          </span>
          <div className="h-2 w-24 overflow-hidden rounded-full bg-[var(--border)]">
            <div className="h-full rounded-full bg-[var(--primary)] transition-all" style={{ width: `${levelPct}%` }} />
          </div>
        </div>
      </div>

      {/* Balanced 2-Card Exercise Selector: Read Aloud + Summarize the Topic */}
      <section className="grid gap-4 sm:grid-cols-2">
        {levelTasks.map((task) => {
          const selected = task.id === activeTask.id;
          const prompts = SPEAKING_PROMPTS.filter((p) => p.taskId === task.id);
          const doneCount = prompts.filter((p) => progress.completedPromptIds.includes(p.id)).length;
          const best = progress.bestScoreByTask[task.id];
          return (
            <button
              key={task.id}
              type="button"
              onClick={() => selectTaskAndRandomPrompt(task.id)}
              className={`flex flex-col rounded-2xl border p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
                selected
                  ? 'border-[var(--primary)] bg-[var(--surfaceHover)]/60 ring-1 ring-[var(--primary)]/20'
                  : 'border-[var(--border)] bg-[var(--surface)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--primary)]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--primary)]">
                  {task.kind === 'READ_ALOUD' ? <Mic size={12} /> : <BookOpenText size={12} />}
                  {task.badge}
                </span>
                <span className="text-xs font-semibold text-[var(--textSecondary)]">
                  {doneCount} / {prompts.length} cleared
                </span>
              </div>
              <p className="mt-2.5 text-base font-bold text-[var(--text)]">{task.title}</p>
              <p className="mt-1 flex-1 text-xs leading-relaxed text-[var(--textSecondary)]">{task.description}</p>
              <div className="mt-3 flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--textTertiary)]">
                  {best != null ? `Best: ${best}%` : `${prompts.length} random prompts`}
                </span>
                <span className="font-semibold text-[var(--primary)]">{selected ? 'Active' : 'Practice →'}</span>
              </div>
            </button>
          );
        })}
      </section>

      {/* Active Practice Stage */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[var(--primary)]/10 px-2.5 py-0.5 text-xs font-bold text-[var(--primary)]">
              {activeTask.title}
            </span>
            <h3 className="text-lg font-bold text-[var(--text)]">{activePrompt.label}</h3>
            {promptAlreadyCleared && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 size={12} /> +1 Earned
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-[11px] font-semibold">
              {SPEED_OPTIONS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setSpeechRate(spd)}
                  className={`rounded-md px-2 py-1 transition ${
                    speechRate === spd
                      ? 'bg-[var(--primary)] text-white'
                      : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>

            <Button
              variant="outline"
              size="sm"
              leftIcon={isSpeaking ? <VolumeX size={15} /> : <Volume2 size={15} />}
              onClick={() => (isSpeaking ? stopSpeech() : speak(spokenAudioText, { rate: speechRate }))}
            >
              {isSpeaking ? 'Stop Audio' : isReadAloud ? 'Hear Sentences' : 'Hear Topic'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Shuffle size={14} />}
              disabled={isListening}
              onClick={handleShufflePrompt}
            >
              New Prompt
            </Button>
          </div>
        </div>

        <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-[var(--textTertiary)]">
          {isReadAloud
            ? 'Read the displayed sentences aloud clearly:'
            : `Your topic — speak for ${suggestedSeconds} (${activeTask.targetThreshold}+ words) in your own words:`}
        </p>

        {isReadAloud ? (
          <div className="mt-2.5 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5 text-lg font-medium leading-relaxed text-[var(--text)] sm:text-xl">
            {liveReadPreview
              ? liveReadPreview.tokens.map((tok, i) => (
                  <span
                    key={`${activePrompt.id}-${i}`}
                    className={`mr-1 inline-block rounded px-1 transition-colors ${
                      tok.matched
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : outcome
                          ? 'bg-rose-500/15 text-rose-700 underline decoration-wavy dark:text-rose-300'
                          : 'text-[var(--text)]'
                    }`}
                  >
                    {tok.raw}
                  </span>
                ))
              : activePrompt.prompt}
          </div>
        ) : (
          <div className="mt-2.5 space-y-3 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-[var(--background)] to-[var(--background)] p-5 dark:border-[var(--border)] dark:from-emerald-950/25">
            <div className="space-y-1.5">
              <p className="text-xl font-bold tracking-tight text-[var(--text)] sm:text-2xl">{activePrompt.label}</p>
              <p className="text-sm leading-relaxed text-[var(--textSecondary)] sm:text-base">{topicInstruction}</p>
            </div>

            {activePrompt.cues && activePrompt.cues.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs font-semibold text-[var(--textTertiary)]">Suggested talking points:</span>
                {activePrompt.cues.map((cue) => (
                  <span
                    key={cue}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--textSecondary)]"
                  >
                    {cue}
                  </span>
                ))}
              </div>
            )}

            <div className="border-t border-[var(--border)]/70 pt-2.5">
              <button
                type="button"
                onClick={() => setShowReference((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)] hover:underline"
              >
                <BookOpenText size={13} />
                {showReference ? 'Hide background notes' : 'Need ideas? View background notes'}
              </button>
              {showReference && (
                <p className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm leading-relaxed text-[var(--textSecondary)]">
                  {activePrompt.prompt}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Live Transcript & Timer */}
        {(isListening || spokenText) && (
          <div className="mt-4 rounded-xl border border-dashed border-[var(--border)] bg-[var(--surfaceHover)]/50 px-4 py-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                {isListening
                  ? isReadAloud
                    ? 'Listening — live transcript:'
                    : 'Listening — your summary:'
                  : isReadAloud
                    ? 'What you read (fillers highlighted):'
                    : 'Your spoken summary (fillers highlighted):'}
              </p>
              <div className="flex items-center gap-3 text-xs text-[var(--textTertiary)]">
                <span>{spokenWordCount} words</span>
                {isListening && (
                  <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                    <Clock size={12} />
                    {formatDuration(elapsedSeconds)}
                  </span>
                )}
              </div>
            </div>
            <p className="mt-1 leading-relaxed text-[var(--text)]">
              {spokenText ? (
                <HighlightedTranscript text={spokenText} />
              ) : (
                <span className="italic text-[var(--textTertiary)]">Start speaking clearly…</span>
              )}
            </p>
          </div>
        )}

        {/* Action Controls */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {isListening ? (
            <Button variant="danger" size="md" leftIcon={<Square size={15} />} onClick={handleStopAndScore}>
              Stop &amp; Check (+1 pt)
            </Button>
          ) : (
            <Button size="md" leftIcon={<Mic size={16} />} onClick={handleStartSpeaking}>
              {outcome
                ? 'Speak Again'
                : isReadAloud
                  ? 'Start Reading Aloud'
                  : 'Speak Your Summary'}
            </Button>
          )}

          {outcome && !isListening && (
            <>
              <Button variant="outline" size="md" leftIcon={<RotateCcw size={15} />} onClick={resetAttempt}>
                Retry
              </Button>
              <Button variant="outline" size="md" leftIcon={<Shuffle size={15} />} onClick={handleShufflePrompt}>
                Next Random Prompt
              </Button>
              <Button variant="secondary" size="md" rightIcon={<ArrowRight size={15} />} onClick={handleSwitchTask}>
                Switch to {isReadAloud ? 'Summarize' : 'Read Aloud'}
              </Button>
            </>
          )}
        </div>

        {/* Result Scorecard, Self-Replay & Model Answer */}
        {outcome && !isListening && (
          <div className="mt-5 space-y-4">
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
                outcome.passed
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-200'
                  : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {outcome.passed ? (
                  <Sparkles size={18} className="mt-0.5 shrink-0" />
                ) : (
                  <Volume2 size={18} className="mt-0.5 shrink-0" />
                )}
                <div>
                  <p className="text-sm font-bold">
                    {justEarnedPoint
                      ? `Great job! +1 point earned (${outcomeScore}%)`
                      : outcome.passed
                        ? `Well done! ${outcomeScore}% (point already earned)`
                        : outcome.mode === 'read'
                          ? `${outcomeScore}% match — reach ${outcome.threshold}% to earn +1 point`
                          : `${outcomeScore}/100 — refine your summary to earn +1 point`}
                  </p>
                  <p className="mt-0.5 text-xs opacity-85">
                    {outcome.mode === 'read'
                      ? `${outcome.data.matchedCount} of ${outcome.data.totalCount} words matched clearly.`
                      : outcome.data.feedback}
                  </p>
                </div>
              </div>
              <span className="text-2xl font-black">{outcomeScore}%</span>
            </div>

            {/* 4-Metric Speaking Analytics */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--textTertiary)]">
                  {outcome.mode === 'read' ? 'Word Match' : 'Summary Score'}
                </p>
                <p className="mt-1 text-lg font-bold text-[var(--text)]">{outcomeScore}%</p>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-[var(--textTertiary)]">
                  <Gauge size={12} /> Pace
                </p>
                <p className="mt-1 text-lg font-bold text-[var(--text)]">
                  {outcomeWpm != null ? `${outcomeWpm} WPM` : '—'}
                </p>
                <p
                  className={`text-[11px] font-medium ${
                    paceMeta.tone === 'good'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : paceMeta.tone === 'warn'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-[var(--textTertiary)]'
                  }`}
                >
                  {paceMeta.tone === 'good' ? 'Ideal (95–165)' : paceMeta.label}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--textTertiary)]">Fillers</p>
                <p
                  className={`mt-1 text-lg font-bold ${
                    outcomeFillers === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {outcomeFillers}
                </p>
                <p className="text-[11px] text-[var(--textTertiary)]">
                  {outcomeFillers === 0 ? 'Clean delivery' : 'Pause instead'}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--textTertiary)]">Length</p>
                <p className="mt-1 text-lg font-bold text-[var(--text)]">{outcomeWords} words</p>
                <p className="text-[11px] text-[var(--textTertiary)]">
                  {outcome.mode === 'summary'
                    ? `goal: ${outcome.minWords}+ words`
                    : formatDuration(outcome.durationSec)}
                </p>
              </div>
            </div>

            {/* Missed Words (Read Aloud) or Matched Key Terms (Summarize) */}
            {outcome.mode === 'read' && outcome.data.missedWords.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3">
                <span className="text-xs font-semibold text-[var(--textSecondary)]">Tap to hear missed words:</span>
                {outcome.data.missedWords.map((word) => (
                  <button
                    key={word}
                    type="button"
                    onClick={() => speak(word, { rate: 0.78 })}
                    className="inline-flex items-center gap-1 rounded-full border border-rose-300/70 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    <Volume2 size={11} /> {word}
                  </button>
                ))}
              </div>
            )}

            {outcome.mode === 'summary' && outcome.data.matchedKeywords.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3">
                <span className="text-xs font-semibold text-[var(--textSecondary)]">Key ideas covered:</span>
                {outcome.data.matchedKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    <CheckCircle2 size={11} /> {kw}
                  </span>
                ))}
              </div>
            )}

            {/* Replay candidate's own recording */}
            {recordedAudioUrl && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3">
                <span className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                  Your Recording
                </span>
                <audio controls src={recordedAudioUrl} className="h-9 max-w-full flex-1" />
              </div>
            )}

            {/* Model Answer + Tip */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--primary)]">
                    {isReadAloud ? 'Target Passage' : 'Model Summary'}
                  </p>
                  <button
                    type="button"
                    onClick={() => speak(activePrompt.modelAnswer, { rate: speechRate })}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-[var(--primary)] hover:bg-[var(--primary)]/10"
                  >
                    <Volume2 size={12} /> Listen
                  </button>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text)]">{activePrompt.modelAnswer}</p>
              </div>
              <div className="rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/10 p-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--warning)]">
                  <Lightbulb size={13} /> Communication Tip
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text)]">{activePrompt.tip}</p>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
