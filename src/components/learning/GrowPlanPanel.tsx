import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Gauge,
  Globe,
  Hand,
  HelpCircle,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Pause,
  Play,
  Radio,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ConceptStepGuide } from '@/components/learning/ConceptStepGuide';
import { GrowFocusBriefingModal } from '@/components/learning/GrowFocusBriefingModal';
import { GrowImmersiveStage } from '@/components/learning/GrowImmersiveStage';
import { ProfessorLearningInsights } from '@/components/learning/ProfessorLearningInsights';
import { RichText } from '@/components/learning/RichText';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useToast } from '@/components/ui/Toast';
import { useAudioPlayback } from '@/hooks/useAudioPlayback';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type {
  GrowTopicTracker,
  LearningPlan,
  LearningTopic,
  ProfessorSession,
  SkillGapReport,
  SpeakTurn,
  TopicProgressStatus,
  UnderstandingLevel,
} from '@/types/learning.types';

const UNDERSTANDING_BADGE: Record<
  UnderstandingLevel,
  { label: string; variant: 'success' | 'warning' | 'error' }
> = {
  STRONG: { label: 'Strong Understanding', variant: 'success' },
  DEVELOPING: { label: 'Developing', variant: 'warning' },
  NEEDS_REVIEW: { label: 'Needs Review', variant: 'error' },
};

const PROFESSOR_LANGUAGES = [
  { code: 'en-IN', label: 'English', backendName: 'English' },
  { code: 'te-IN', label: 'తెలుగు (Telugu)', backendName: 'Telugu' },
  { code: 'hi-IN', label: 'हिन्दी (Hindi)', backendName: 'Hindi' },
  { code: 'ta-IN', label: 'தமிழ் (Tamil)', backendName: 'Tamil' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ (Kannada)', backendName: 'Kannada' },
  { code: 'ml-IN', label: 'മലയാളം (Malayalam)', backendName: 'Malayalam' },
  { code: 'es-ES', label: 'Español (Spanish)', backendName: 'Spanish' },
  { code: 'fr-FR', label: 'Français (French)', backendName: 'French' },
] as const;

const VOICE_SPEEDS = [0.75, 1, 1.25, 1.5, 1.75] as const;

type DifficultyMode = 'ADAPTIVE' | 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';

const DIFFICULTY_OPTIONS: { value: DifficultyMode; label: string }[] = [
  { value: 'ADAPTIVE', label: 'Adaptive (Auto)' },
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
];

const SILENCE_AUTO_SEND_MS = 1800;
const PAUSED_STORAGE_PREFIX = 'rightpath:grow-paused:v1:';
const COMPLETED_STORAGE_PREFIX = 'rightpath:grow-completed:v1:';
const GENERAL_DOUBT_KEY = '__general__';

function normalizeSearchText(value: string): string {
  return value.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function matchesTopicQuery(
  topic: LearningTopic,
  syllabusNumber: number,
  query: string,
  isDone: boolean,
  isCurrent: boolean,
): boolean {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return true;

  const statusLabel = isDone
    ? 'completed done'
    : isCurrent
      ? 'active session in progress'
      : topic.status === 'IN_PROGRESS'
        ? 'in progress'
        : 'not started pending';

  const haystack = normalizeSearchText(
    [
      topic.title ?? '',
      topic.skillName ?? '',
      topic.conceptSummary ?? '',
      topic.programStage ?? '',
      ...(Array.isArray(topic.objectives) ? topic.objectives : []),
      statusLabel,
    ].join(' '),
  );

  const titleAndSkill = normalizeSearchText(`${topic.title ?? ''} ${topic.skillName ?? ''}`);
  const terms = normalizedQuery.split(' ').filter(Boolean);

  return terms.every((term) => {
    const cleanNum = term.startsWith('#') ? term.slice(1) : term;
    if (/^\d+$/.test(cleanNum)) {
      return (
        String(syllabusNumber) === cleanNum ||
        String(topic.position ?? '') === cleanNum ||
        titleAndSkill.includes(cleanNum)
      );
    }
    return haystack.includes(term);
  });
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface DoubtEntry {
  id: string;
  role: 'candidate' | 'professor';
  content: string;
  createdAt: string;
}

export interface TranscriptItem {
  id: string;
  kind: 'coaching' | 'doubt';
  role: 'candidate' | 'professor';
  content: string;
  createdAt: string;
  understandingLevel?: UnderstandingLevel | null;
  coachingTip?: string | null;
}

interface GrowPlanPanelProps {
  plan: LearningPlan | null;
  report?: SkillGapReport | null;
  headerRight?: React.ReactNode;
  onSwitchToCareer?: () => void;
  /** Enables the full-width Grow focus briefing modal & gentle attention reminder. */
  focusMode?: boolean;
  /** Propagates topic status/test-score updates (e.g. passing a Topic Test in Full Screen). */
  onTopicStatusChange?: (id: string, status: TopicProgressStatus, testScore?: number) => void;
}

const readPausedFlag = (sessionId: string | null): boolean => {
  if (!sessionId) return false;
  try {
    return window.localStorage.getItem(`${PAUSED_STORAGE_PREFIX}${sessionId}`) === '1';
  } catch {
    return false;
  }
};

const writePausedFlag = (sessionId: string | null, paused: boolean) => {
  if (!sessionId) return;
  try {
    if (paused) {
      window.localStorage.setItem(`${PAUSED_STORAGE_PREFIX}${sessionId}`, '1');
    } else {
      window.localStorage.removeItem(`${PAUSED_STORAGE_PREFIX}${sessionId}`);
    }
  } catch {
    // ignore storage errors
  }
};

const formatTime = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

/**
 * Grow & Career — one-to-one coaching with Prof. Aria (AI Professor).
 *
 * Voice-based interaction features:
 * - Real-time two-way voice conversation (Live Voice hands-free mode + manual Push-to-Talk).
 * - Interrupt AI Professor while speaking (dedicated Interrupt button & automatic barge-in on Speak / Ask Doubt).
 * - Ask doubts anytime (unscored side Q&A via `/grow/speak-professor/ask` that preserves mastery & turn limit).
 * - Multilingual support (recognition, TTS voice/lang, and backend reply language).
 * - Voice speed control (0.75× – 1.75×, applied immediately to WebAudio & browser TTS).
 * - Live conversation transcript (real-time interim captions, unified coaching + doubt log, copy & download).
 * - Pause and resume sessions (freezes audio, mic, and Live Voice loop; persisted per session).
 */
export function GrowPlanPanel({
  plan,
  report,
  headerRight,
  onSwitchToCareer,
  focusMode = false,
  onTopicStatusChange,
}: GrowPlanPanelProps) {
  const { showToast } = useToast();
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(
    () => plan?.topics[0]?.id ?? null,
  );
  const [session, setSession] = useState<ProfessorSession | null>(null);
  const [startingSession, setStartingSession] = useState(false);
  const [submittingTurn, setSubmittingTurn] = useState(false);
  const [askingDoubt, setAskingDoubt] = useState(false);
  const [endingSession, setEndingSession] = useState(false);
  const [answerInput, setAnswerInput] = useState('');
  const [composerMode, setComposerMode] = useState<'answer' | 'doubt'>('answer');

  // Voice & session controls
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [liveVoiceMode, setLiveVoiceMode] = useState(false);
  const [selectedLangCode, setSelectedLangCode] = useState<string>(PROFESSOR_LANGUAGES[0].code);
  const [difficultyMode, setDifficultyMode] = useState<DifficultyMode>('ADAPTIVE');
  const [voiceSpeed, setVoiceSpeed] = useState<number>(1);
  const [isPaused, setIsPaused] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [wasInterrupted, setWasInterrupted] = useState(false);
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [lastSpokenText, setLastSpokenText] = useState<string | null>(null);

  // Unscored side doubts keyed by sessionId (or GENERAL_DOUBT_KEY before a session starts)
  const [doubtsBySession, setDoubtsBySession] = useState<Record<string, DoubtEntry[]>>({});

  /** Past and open sessions, newest first: the coaching history the candidate can reopen. */
  const [history, setHistory] = useState<ProfessorSession[]>([]);

  const {
    isPlaying: isSpeaking,
    amplitude: playbackAmplitude,
    telemetryRef: playbackTelemetryRef,
    enqueueAudio,
    stopPlayback,
    playBrowserTTS,
    setPlaybackRate,
    setPreferredLang,
  } = useAudioPlayback();

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const capturedFinalRef = useRef('');
  const capturedInterimRef = useRef('');
  const manualStopRef = useRef(false);
  const ttsSeqRef = useRef(0);
  const unmountedRef = useRef(false);
  const wasSpeakingRef = useRef(false);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [topicSearch, setTopicSearch] = useState('');
  const [conceptFilter, setConceptFilter] = useState<'all' | 'remaining' | 'done'>('all');

  // Clear stale search filter when switching to a different job plan.
  useEffect(() => {
    setTopicSearch('');
    setConceptFilter('all');
  }, [plan?.id]);
  const [workspaceView, setWorkspaceView] = useState<'coach' | 'insights'>('coach');
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [briefingInfoOnly, setBriefingInfoOnly] = useState(false);
  const [focusReminder, setFocusReminder] = useState<string | null>(null);
  const [pendingStartAction, setPendingStartAction] = useState<{
    title: string;
    run: () => void;
  } | null>(null);
  const [browserFullscreen, setBrowserFullscreen] = useState(() => Boolean(document.fullscreenElement));
  const [manualImmersive, setManualImmersive] = useState(false);

  // Keep immersive avatar + right tracker synced with browser Full Screen (including Esc exit).
  useEffect(() => {
    if (!focusMode) return undefined;
    const sync = () => {
      const active = Boolean(document.fullscreenElement);
      setBrowserFullscreen(active);
      if (!active) setManualImmersive(false);
    };
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, [focusMode]);

  const [manualCompletedIds, setManualCompletedIds] = useState<string[]>([]);
  const [trackersByTopic, setTrackersByTopic] = useState<Record<string, GrowTopicTracker>>({});
  const [trackersLoaded, setTrackersLoaded] = useState(false);

  // Hydrate Grow tracker progress (objectives, tasks, pause state, subtask completion)
  // from the database, falling back gracefully to localStorage if offline.
  useEffect(() => {
    const key = `${COMPLETED_STORAGE_PREFIX}${plan?.id ?? 'default'}`;
    let localIds: string[] = [];
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      localIds = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      localIds = [];
    }
    setManualCompletedIds(localIds);

    let cancelled = false;
    setTrackersLoaded(false);
    learningService
      .getGrowTrackers(plan?.id)
      .then((rows) => {
        if (cancelled) return;
        const map: Record<string, GrowTopicTracker> = {};
        const dbDone: string[] = [];
        for (const row of rows) {
          map[row.topicId] = row;
          if (row.allTasksDone) dbDone.push(row.topicId);
        }
        setTrackersByTopic(map);
        setManualCompletedIds(dbDone);
        try {
          window.localStorage.setItem(key, JSON.stringify(dbDone));
        } catch {
          // ignore storage errors
        }
      })
      .catch(() => {
        // Keep localStorage fallback when API is unreachable
      })
      .finally(() => {
        if (!cancelled) setTrackersLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [plan?.id]);

  const handleTrackerSaved = useCallback((saved: GrowTopicTracker) => {
    setTrackersByTopic((prev) => ({ ...prev, [saved.topicId]: saved }));
  }, []);

  const persistPaused = useCallback(
    (sess: ProfessorSession, paused: boolean) => {
      writePausedFlag(sess.sessionId, paused);
      setTrackersByTopic((prev) => {
        const current = prev[sess.topicId];
        return {
          ...prev,
          [sess.topicId]: {
            topicId: sess.topicId,
            planId: current?.planId ?? plan?.id ?? null,
            checkedObjectives: current?.checkedObjectives ?? [],
            completedSteps: current?.completedSteps ?? [],
            personalTasks: current?.personalTasks ?? [],
            allTasksDone: current?.allTasksDone ?? false,
            sessionPaused: paused,
            updatedAt: new Date().toISOString(),
          },
        };
      });
      void learningService
        .saveGrowTracker(sess.topicId, { sessionPaused: paused })
        .then((saved) => handleTrackerSaved(saved))
        .catch(() => undefined);
    },
    [plan?.id, handleTrackerSaved],
  );

  const syncTopicCompleted = useCallback(
    (topicId: string, done: boolean) => {
      const key = `${COMPLETED_STORAGE_PREFIX}${plan?.id ?? 'default'}`;
      setManualCompletedIds((prev) => {
        const exists = prev.includes(topicId);
        if (done === exists) return prev;
        const next = done ? [...prev, topicId] : prev.filter((id) => id !== topicId);
        try {
          window.localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
      void learningService
        .saveGrowTracker(topicId, { allTasksDone: done })
        .then((saved) => handleTrackerSaved(saved))
        .catch(() => undefined);
    },
    [plan?.id, handleTrackerSaved],
  );

  // Strict completion rule across Grow Concepts list and Full Screen tracker:
  // Done ONLY when Learn topic test passed OR every related step & task was completed.
  const isGrowTopicCompleted = useCallback(
    (topic: LearningTopic) =>
      topic.status === 'COMPLETED' || manualCompletedIds.includes(topic.id),
    [manualCompletedIds],
  );

  const growCompletedCount = useMemo(
    () => (plan?.topics ?? []).filter((t) => isGrowTopicCompleted(t)).length,
    [plan?.topics, isGrowTopicCompleted],
  );
  const growPercentComplete = useMemo(() => {
    const total = plan?.topics.length ?? 0;
    return total > 0 ? Math.round((growCompletedCount * 100) / total) : 0;
  }, [plan?.topics, growCompletedCount]);

  const immersiveActive = focusMode && (browserFullscreen || manualImmersive);

  const handleExitImmersive = async () => {
    setManualImmersive(false);
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore exit errors cleanly.
      }
    }
  };

  // Latest refs for callbacks triggered inside async speech events
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const liveVoiceRef = useRef(liveVoiceMode);
  liveVoiceRef.current = liveVoiceMode;
  const voiceEnabledRef = useRef(voiceEnabled);
  voiceEnabledRef.current = voiceEnabled;
  const submittingRef = useRef(submittingTurn || askingDoubt || startingSession);
  submittingRef.current = submittingTurn || askingDoubt || startingSession;
  const composerModeRef = useRef(composerMode);
  composerModeRef.current = composerMode;

  const selectedLanguage = useMemo(
    () => PROFESSOR_LANGUAGES.find((l) => l.code === selectedLangCode) ?? PROFESSOR_LANGUAGES[0],
    [selectedLangCode],
  );

  // Keep audio playback hook synced with selected speed & language
  useEffect(() => {
    setPlaybackRate(voiceSpeed);
  }, [voiceSpeed, setPlaybackRate]);

  useEffect(() => {
    setPreferredLang(selectedLangCode);
  }, [selectedLangCode, setPreferredLang]);

  const activeDoubtKey = session?.sessionId ?? GENERAL_DOUBT_KEY;
  const activeDoubts = useMemo(
    () => doubtsBySession[activeDoubtKey] ?? [],
    [doubtsBySession, activeDoubtKey],
  );

  // Hydrate persisted unscored side doubts for the active coaching session (or pre-session).
  useEffect(() => {
    let cancelled = false;
    learningService
      .getGrowVoiceLog(activeDoubtKey)
      .then((log) => {
        if (cancelled || !log.messages?.length) return;
        const hydrated: DoubtEntry[] = log.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          createdAt: m.createdAt ?? new Date().toISOString(),
        }));
        setDoubtsBySession((prev) =>
          (prev[activeDoubtKey]?.length ?? 0) > hydrated.length
            ? prev
            : { ...prev, [activeDoubtKey]: hydrated },
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeDoubtKey]);

  // Unified chronological live transcript (coaching turns + unscored side doubts)
  const transcriptItems = useMemo<TranscriptItem[]>(() => {
    const coaching: TranscriptItem[] = (session?.turns ?? []).map((t) => ({
      id: t.id,
      kind: 'coaching',
      role: t.role,
      content: t.content,
      createdAt: t.createdAt,
      understandingLevel: t.understandingLevel,
      coachingTip: t.coachingTip,
    }));
    const doubts: TranscriptItem[] = activeDoubts.map((d) => ({
      id: d.id,
      kind: 'doubt',
      role: d.role,
      content: d.content,
      createdAt: d.createdAt,
    }));
    return [...coaching, ...doubts].sort((a, b) => {
      const ta = Date.parse(a.createdAt) || 0;
      const tb = Date.parse(b.createdAt) || 0;
      return ta - tb;
    });
  }, [session, activeDoubts]);

  // Auto-scroll live transcript when new messages or interim captions arrive
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [transcriptItems.length, interimTranscript]);

  // Automatically switch to doubt mode if there is no active session to answer
  useEffect(() => {
    if (!session || session.status !== 'ACTIVE') {
      setComposerMode('doubt');
    } else if (isPaused) {
      setComposerMode('doubt');
    }
  }, [session, isPaused]);

  const refreshHistory = useCallback(() => {
    learningService
      .getGrowSessions()
      .then(setHistory)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshHistory();
  }, [refreshHistory]);

  useEffect(() => {
    if (plan?.topics.length && !selectedTopicId) {
      setSelectedTopicId(plan.topics[0].id);
    }
  }, [plan, selectedTopicId]);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stopAudioOutput = useCallback(() => {
    ttsSeqRef.current += 1;
    stopPlayback();
  }, [stopPlayback]);

  const stopListening = useCallback(() => {
    manualStopRef.current = true;
    clearSilenceTimer();
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // already stopped
      }
    }
    setIsRecording(false);
    setInterimTranscript('');
    capturedInterimRef.current = '';
  }, [clearSilenceTimer]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stopAudioOutput();
      stopListening();
    };
  }, [stopAudioOutput, stopListening]);

  const selectedTopic: LearningTopic | null = useMemo(() => {
    if (!plan || !selectedTopicId) return null;
    return plan.topics.find((t) => t.id === selectedTopicId) ?? null;
  }, [plan, selectedTopicId]);

  const handleError = useCallback(
    (err: unknown, fallback: string) => {
      const msg = err instanceof LearningServiceError ? err.message : fallback;
      showToast(msg, 'error');
    },
    [showToast],
  );

  const speakProfessorText = useCallback(
    async (text: string, preloadedAudio?: string | null) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setLastSpokenText(trimmed);
      if (!voiceEnabledRef.current || isPausedRef.current) return;

      const seq = ++ttsSeqRef.current;
      stopPlayback();
      setWasInterrupted(false);

      if (preloadedAudio) {
        enqueueAudio(preloadedAudio, trimmed, true);
        return;
      }

      // Use OpenAI TTS for English (natural voice + lip-sync); browser TTS fallback for any language
      const isEnglish = selectedLanguage.code.startsWith('en');
      if (isEnglish) {
        try {
          const res = await learningService.growTts(trimmed);
          if (unmountedRef.current || seq !== ttsSeqRef.current || !voiceEnabledRef.current || isPausedRef.current) {
            return;
          }
          if (res.audioBase64) {
            enqueueAudio(res.audioBase64, trimmed, true);
            return;
          }
        } catch {
          // Fall through cleanly to browser TTS
        }
      }

      if (!unmountedRef.current && seq === ttsSeqRef.current && voiceEnabledRef.current && !isPausedRef.current) {
        void playBrowserTTS(trimmed);
      }
    },
    [enqueueAudio, playBrowserTTS, selectedLanguage.code, stopPlayback],
  );

  const submitAnswerText = useCallback(
    async (rawText: string) => {
      const currentSession = sessionRef.current;
      const text = rawText.trim();
      if (!currentSession || currentSession.status !== 'ACTIVE' || !text || submittingRef.current) return;
      if (isPausedRef.current) {
        showToast('Session is paused. Resume the session to submit an explanation.', 'warning');
        return;
      }

      stopListening();
      stopAudioOutput();
      setSubmittingTurn(true);
      setAnswerInput('');
      capturedFinalRef.current = '';
      try {
        const updated = await learningService.respondGrowSession(
          currentSession.sessionId,
          text,
          selectedLanguage.backendName,
          difficultyMode,
        );
        setSession(updated);
        const lastProfTurn = [...updated.turns].reverse().find((t) => t.role === 'professor');
        if (lastProfTurn) void speakProfessorText(lastProfTurn.content);
      } catch (err) {
        setAnswerInput(text);
        handleError(err, 'Could not submit explanation to AI Professor.');
      } finally {
        setSubmittingTurn(false);
      }
    },
    [difficultyMode, handleError, selectedLanguage.backendName, showToast, speakProfessorText, stopAudioOutput, stopListening],
  );

  const submitDoubtText = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || submittingRef.current) return;

      stopListening();
      stopAudioOutput();
      setAskingDoubt(true);
      setAnswerInput('');
      capturedFinalRef.current = '';

      const targetKey = sessionRef.current?.sessionId ?? GENERAL_DOUBT_KEY;
      const userEntry: DoubtEntry = {
        id: `doubt-u-${Date.now()}`,
        role: 'candidate',
        content: text,
        createdAt: new Date().toISOString(),
      };
      setDoubtsBySession((prev) => {
        const nextList = [...(prev[targetKey] ?? []), userEntry];
        void learningService
          .saveGrowVoiceLog(
            targetKey,
            nextList.slice(-120).map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              createdAt: m.createdAt,
            })),
          )
          .catch(() => undefined);
        return { ...prev, [targetKey]: nextList };
      });

      // Provide recent conversation context so Prof. Aria answers the doubt in context
      const historyContext: SpeakTurn[] = [
        ...(sessionRef.current?.turns ?? []).slice(-6).map((t) => ({
          role: t.role,
          content: t.content,
        })),
        ...(doubtsBySession[targetKey] ?? []).slice(-4).map((d) => ({
          role: d.role,
          content: d.content,
        })),
      ];

      try {
        const res = await learningService.speakWithProfessorAsk(
          text,
          historyContext,
          selectedLanguage.backendName,
        );
        const replyText = res.replyText?.trim();
        if (replyText) {
          const profEntry: DoubtEntry = {
            id: `doubt-p-${Date.now()}`,
            role: 'professor',
            content: replyText,
            createdAt: new Date().toISOString(),
          };
          setDoubtsBySession((prev) => {
            const nextList = [...(prev[targetKey] ?? []), profEntry];
            void learningService
              .saveGrowVoiceLog(
                targetKey,
                nextList.slice(-120).map((m) => ({
                  id: m.id,
                  role: m.role,
                  content: m.content,
                  createdAt: m.createdAt,
                })),
              )
              .catch(() => undefined);
            return { ...prev, [targetKey]: nextList };
          });
          // Preloaded OpenAI MP3 works cleanly when English is chosen; otherwise use matching browser TTS lang
          const preloaded = selectedLanguage.code.startsWith('en') ? res.audioBase64 : null;
          void speakProfessorText(replyText, preloaded);
        }
      } catch (err) {
        setAnswerInput(text);
        handleError(err, 'Could not answer your doubt right now.');
      } finally {
        setAskingDoubt(false);
      }
    },
    [
      doubtsBySession,
      handleError,
      selectedLanguage.backendName,
      selectedLanguage.code,
      speakProfessorText,
      stopAudioOutput,
      stopListening,
    ],
  );

  const handleSubmitCurrent = useCallback(() => {
    const combined = answerInput.trim() || `${capturedFinalRef.current} ${capturedInterimRef.current}`.trim();
    if (!combined) return;
    if (composerMode === 'doubt' || !session || session.status !== 'ACTIVE') {
      void submitDoubtText(combined);
    } else {
      void submitAnswerText(combined);
    }
  }, [answerInput, composerMode, session, submitAnswerText, submitDoubtText]);

  const startListening = useCallback(
    (forceMode?: 'answer' | 'doubt') => {
      if (forceMode) setComposerMode(forceMode);
      if (isPausedRef.current && forceMode !== 'doubt' && composerModeRef.current !== 'doubt') {
        showToast('Session is paused. Resume to continue answering, or switch to Ask Doubt.', 'warning');
        return;
      }

      // Automatic barge-in: speaking always interrupts Prof. Aria cleanly
      if (isSpeaking) {
        stopAudioOutput();
        setWasInterrupted(true);
      } else {
        stopAudioOutput();
      }

      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      };
      const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;
      if (!SpeechRec) {
        showToast('Browser voice input is unavailable; please type your message below.', 'warning');
        return;
      }

      stopListening();
      manualStopRef.current = false;
      capturedFinalRef.current = '';
      capturedInterimRef.current = '';

      const recognition = new SpeechRec();
      recognition.lang = selectedLanguage.code;
      recognition.interimResults = true;
      recognition.continuous = true;

      recognition.onresult = (event) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalChunk += `${text} `;
          } else {
            interimChunk += text;
          }
        }
        if (finalChunk.trim()) {
          capturedFinalRef.current = `${capturedFinalRef.current} ${finalChunk}`.trim();
          setAnswerInput((prev) => {
            const base = prev.trim();
            return base ? `${base} ${finalChunk.trim()}` : finalChunk.trim();
          });
        }
        capturedInterimRef.current = interimChunk.trim();
        setInterimTranscript(interimChunk.trim());

        // In Live Voice Mode, auto-send once the speaker pauses naturally
        clearSilenceTimer();
        if (liveVoiceRef.current && !isPausedRef.current) {
          silenceTimerRef.current = window.setTimeout(() => {
            const assembled = `${capturedFinalRef.current} ${capturedInterimRef.current}`.trim();
            if (assembled.length >= 2 && !submittingRef.current) {
              const activeMode = forceMode ?? composerModeRef.current;
              const current = sessionRef.current;
              if (activeMode === 'doubt' || !current || current.status !== 'ACTIVE') {
                void submitDoubtText(assembled);
              } else {
                void submitAnswerText(assembled);
              }
            }
          }, SILENCE_AUTO_SEND_MS);
        }
      };

      recognition.onerror = (event) => {
        const code = event?.error;
        if (code === 'no-speech' && liveVoiceRef.current && !manualStopRef.current) {
          return;
        }
        stopListening();
        if (code === 'not-allowed') {
          showToast('Microphone access was blocked. Allow microphone permission to use voice.', 'error');
        } else if (code && code !== 'aborted') {
          showToast('Voice capture stopped. You can speak again or type below.', 'warning');
        }
      };

      recognition.onend = () => {
        clearSilenceTimer();
        recognitionRef.current = null;
        setIsRecording(false);
        setInterimTranscript('');
        capturedInterimRef.current = '';
      };

      recognitionRef.current = recognition;
      setIsRecording(true);
      try {
        recognition.start();
      } catch {
        stopListening();
        showToast('Could not start microphone. Please try again.', 'warning');
      }
    },
    [
      clearSilenceTimer,
      isSpeaking,
      selectedLanguage.code,
      showToast,
      stopAudioOutput,
      stopListening,
      submitAnswerText,
      submitDoubtText,
    ],
  );

  // Real-time two-way loop: when Prof. Aria finishes speaking in Live Voice Mode, auto-listen
  useEffect(() => {
    const justFinishedSpeaking = wasSpeakingRef.current && !isSpeaking;
    wasSpeakingRef.current = isSpeaking;

    if (
      justFinishedSpeaking &&
      liveVoiceMode &&
      voiceEnabled &&
      !isPaused &&
      !wasInterrupted &&
      !submittingTurn &&
      !askingDoubt &&
      !startingSession &&
      session?.status === 'ACTIVE'
    ) {
      const timer = window.setTimeout(() => {
        if (liveVoiceRef.current && !isPausedRef.current && !submittingRef.current && !recognitionRef.current) {
          startListening();
        }
      }, 350);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [
    isSpeaking,
    liveVoiceMode,
    voiceEnabled,
    isPaused,
    wasInterrupted,
    submittingTurn,
    askingDoubt,
    startingSession,
    session,
    startListening,
  ]);

  const handleInterrupt = () => {
    stopAudioOutput();
    setWasInterrupted(true);
    if (!isPaused) {
      startListening();
    } else {
      showToast('Prof. Aria stopped speaking.', 'info');
    }
  };

  const handleTogglePause = () => {
    if (!session || session.status !== 'ACTIVE') return;
    if (isPaused) {
      setIsPaused(false);
      isPausedRef.current = false;
      persistPaused(session, false);
      showToast('Session resumed. Ready to continue!', 'success');
      if (liveVoiceMode && voiceEnabled) {
        startListening('answer');
      }
    } else {
      stopAudioOutput();
      stopListening();
      setIsPaused(true);
      isPausedRef.current = true;
      persistPaused(session, true);
      showToast('Session paused. You can resume anytime or still ask a doubt.', 'info');
    }
  };

  const handleToggleLiveVoice = () => {
    if (liveVoiceMode) {
      setLiveVoiceMode(false);
      stopListening();
      showToast('Live Voice Mode turned off.', 'info');
    } else {
      const enableLive = () => {
        setLiveVoiceMode(true);
        setVoiceEnabled(true);
        if (isPaused && session?.status === 'ACTIVE') {
          setIsPaused(false);
          isPausedRef.current = false;
          persistPaused(session, false);
        }
        showToast(
          'Live Voice Mode ON — speak naturally, pause to send, or interrupt Prof. Aria anytime.',
          'success',
        );
        if (!isSpeaking) {
          startListening(session?.status === 'ACTIVE' ? 'answer' : 'doubt');
        }
      };
      if (focusMode && (!session || session.status !== 'ACTIVE')) {
        setBriefingInfoOnly(false);
        setPendingStartAction({
          title: selectedTopic ? `${selectedTopic.title} (Live Voice)` : 'Live Voice Coaching',
          run: enableLive,
        });
        setBriefingOpen(true);
        return;
      }
      enableLive();
    }
  };

  const openPastSession = async (sessionId: string) => {
    stopAudioOutput();
    stopListening();
    try {
      const loaded = await learningService.getGrowSession(sessionId);
      setSession(loaded);
      setSelectedTopicId(loaded.topicId);
      const dbPaused = trackersByTopic[loaded.topicId]?.sessionPaused;
      const pausedState =
        loaded.status === 'ACTIVE' && (dbPaused ?? readPausedFlag(loaded.sessionId));
      setIsPaused(pausedState);
      setComposerMode(loaded.status === 'ACTIVE' && !pausedState ? 'answer' : 'doubt');
    } catch (err) {
      handleError(err, 'Could not open that session.');
    }
  };

  const executeStartSession = async (topicId: string) => {
    setStartingSession(true);
    try {
      stopAudioOutput();
      stopListening();
      const started = await learningService.startGrowSession(
        topicId,
        selectedLanguage.backendName,
        difficultyMode,
      );
      setSession(started);
      setIsPaused(false);
      persistPaused(started, false);
      setComposerMode('answer');
      refreshHistory();
      const lastProfTurn = [...started.turns].reverse().find((t) => t.role === 'professor');
      if (lastProfTurn) void speakProfessorText(lastProfTurn.content);
    } catch (err) {
      handleError(err, 'Could not start AI Professor session.');
    } finally {
      setStartingSession(false);
    }
  };

  const handleStartSession = (topicId: string) => {
    if (focusMode && (!session || session.topicId !== topicId)) {
      const targetTitle = plan?.topics.find((t) => t.id === topicId)?.title ?? 'AI Professor Session';
      setBriefingInfoOnly(false);
      setPendingStartAction({
        title: targetTitle,
        run: () => void executeStartSession(topicId),
      });
      setBriefingOpen(true);
      return;
    }
    void executeStartSession(topicId);
  };

  // Gentle non-blocking inline reminder inside the stage (never covers top controls or Course Tracker).
  useEffect(() => {
    if (!focusMode || session?.status !== 'ACTIVE' || isPaused) return undefined;
    let timer: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (immersiveActive) {
          setFocusReminder('Welcome back — stay focused on your session.');
          if (timer !== null) window.clearTimeout(timer);
          timer = window.setTimeout(() => setFocusReminder(null), 5000);
        } else {
          showToast('Stay focused — your Grow coaching session is active.', 'info');
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [focusMode, immersiveActive, session?.status, isPaused, showToast]);

  const handleEndSession = async () => {
    if (!session || endingSession) return;
    setEndingSession(true);
    stopAudioOutput();
    stopListening();
    setLiveVoiceMode(false);
    try {
      const completed = await learningService.endGrowSession(session.sessionId);
      setSession(completed);
      setIsPaused(false);
      persistPaused(completed, false);
      refreshHistory();
      showToast('Session complete. Your mastery score and summary are saved.', 'success');
    } catch (err) {
      handleError(err, 'Could not complete AI Professor session.');
    } finally {
      setEndingSession(false);
    }
  };

  const toggleVoiceInput = () => {
    if (isRecording) {
      stopListening();
      return;
    }
    startListening();
  };

  const buildPlainTranscript = () => {
    const header = session
      ? `AI Professor Session — ${session.topicTitle} (${session.skillName})\nLanguage: ${selectedLanguage.label}\n${'='.repeat(50)}\n\n`
      : `AI Professor Voice Q&A\nLanguage: ${selectedLanguage.label}\n${'='.repeat(50)}\n\n`;
    const body = transcriptItems
      .map((item) => {
        const speaker =
          item.kind === 'doubt'
            ? item.role === 'professor'
              ? 'Prof. Aria (Doubt Reply)'
              : 'You (Doubt)'
            : item.role === 'professor'
              ? 'Prof. Aria'
              : 'You';
        const time = formatTime(item.createdAt);
        const tag = item.understandingLevel ? ` [${UNDERSTANDING_BADGE[item.understandingLevel].label}]` : '';
        const tip = item.coachingTip ? `\n  Coaching Tip: ${item.coachingTip}` : '';
        return `[${time || '--:--'}] ${speaker}${tag}:\n${item.content}${tip}`;
      })
      .join('\n\n');
    return header + body;
  };

  const handleCopyTranscript = async () => {
    if (!transcriptItems.length) return;
    try {
      await navigator.clipboard.writeText(buildPlainTranscript());
      setCopiedTranscript(true);
      window.setTimeout(() => setCopiedTranscript(false), 1800);
      showToast('Transcript copied to clipboard.', 'success');
    } catch {
      showToast('Could not copy transcript.', 'warning');
    }
  };

  const handleDownloadTranscript = () => {
    if (!transcriptItems.length) return;
    const blob = new Blob([buildPlainTranscript()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = (session?.topicTitle ?? 'ai-professor-chat').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.download = `${slug}-transcript.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const latestProfessorMessage = useMemo(() => {
    if (lastSpokenText) return lastSpokenText;
    const reversed = [...transcriptItems].reverse();
    return reversed.find((t) => t.role === 'professor')?.content ?? null;
  }, [lastSpokenText, transcriptItems]);

  // Live adaptive difficulty readout derived from the candidate's recent understanding level
  const effectiveDifficultyLabel = useMemo(() => {
    if (difficultyMode !== 'ADAPTIVE') {
      return DIFFICULTY_OPTIONS.find((d) => d.value === difficultyMode)?.label ?? difficultyMode;
    }
    const lastLevel = [...(session?.turns ?? [])]
      .reverse()
      .find((t) => t.role === 'candidate' && t.understandingLevel)?.understandingLevel;
    if (lastLevel === 'STRONG') return 'Adaptive → Advanced';
    if (lastLevel === 'NEEDS_REVIEW') return 'Adaptive → Beginner';
    return 'Adaptive → Intermediate';
  }, [difficultyMode, session]);

  const scrollToStage = () => {
    stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectTopicFromInsights = (topicId: string) => {
    setSelectedTopicId(topicId);
    setWorkspaceView('coach');
    if (session?.topicId !== topicId) {
      setSession(null);
      setLastSpokenText(null);
      setIsPaused(false);
      stopAudioOutput();
      stopListening();
    }
    scrollToStage();
  };

  const handleAskAboutMistake = (prompt: string) => {
    setComposerMode('doubt');
    setWorkspaceView('coach');
    scrollToStage();
    void submitDoubtText(prompt);
  };

  const topicNumberById = useMemo(() => {
    const map = new Map<string, number>();
    (plan?.topics ?? []).forEach((t, idx) => {
      map.set(t.id, idx + 1);
    });
    return map;
  }, [plan]);

  const allSearchMatches = useMemo(() => {
    const all = plan?.topics ?? [];
    if (!topicSearch.trim()) return all;
    return all.filter((t, idx) =>
      matchesTopicQuery(
        t,
        idx + 1,
        topicSearch,
        isGrowTopicCompleted(t),
        session?.topicId === t.id && session.status === 'ACTIVE',
      ),
    );
  }, [plan, topicSearch, isGrowTopicCompleted, session?.topicId, session?.status]);

  const filteredTopics = useMemo(() => {
    if (conceptFilter === 'remaining') {
      return allSearchMatches.filter((t) => !isGrowTopicCompleted(t));
    }
    if (conceptFilter === 'done') {
      return allSearchMatches.filter((t) => isGrowTopicCompleted(t));
    }
    return allSearchMatches;
  }, [allSearchMatches, conceptFilter, isGrowTopicCompleted]);

  const searchTabCounts = useMemo(() => {
    const all = allSearchMatches.length;
    const done = allSearchMatches.filter((t) => isGrowTopicCompleted(t)).length;
    return { all, remaining: all - done, done };
  }, [allSearchMatches, isGrowTopicCompleted]);

  const isBusy = submittingTurn || askingDoubt || startingSession;

  const avatarStatus = isPaused
    ? 'Session paused'
    : isSpeaking
      ? 'Speaking — click Interrupt anytime'
      : isRecording
        ? liveVoiceMode
          ? 'Listening (Live Voice)...'
          : 'Listening to you...'
        : askingDoubt
          ? 'Answering your doubt...'
          : submittingTurn
            ? 'Reviewing your explanation...'
            : session
              ? 'Ready for your answer or doubt'
              : selectedTopic
                ? 'Ready to start coaching'
                : 'Select a concept or ask a doubt';

  const growStats = useMemo(() => {
    const scored = history.filter((h) => h.masteryScore != null);
    const avgMastery =
      scored.length > 0
        ? Math.round(scored.reduce((sum, h) => sum + (h.masteryScore ?? 0), 0) / scored.length)
        : null;
    const total = plan?.topics.length ?? 0;
    const remaining = Math.max(0, total - growCompletedCount);
    return { total, remaining, sessionsCount: history.length, avgMastery };
  }, [history, plan?.topics.length, growCompletedCount]);

  const briefingModal = focusMode ? (
    <GrowFocusBriefingModal
      open={briefingOpen}
      infoOnly={briefingInfoOnly}
      sessionTitle={pendingStartAction?.title ?? selectedTopic?.title ?? null}
      onClose={() => {
        setBriefingOpen(false);
        setPendingStartAction(null);
      }}
      onConfirmStart={() => {
        const action = pendingStartAction?.run;
        setBriefingOpen(false);
        setPendingStartAction(null);
        setManualImmersive(true);
        action?.();
      }}
    />
  ) : null;

  if (immersiveActive) {
    return (
      <>
        <GrowImmersiveStage
          plan={plan}
          selectedTopic={selectedTopic}
          session={session}
          history={history}
          effectiveDifficultyLabel={effectiveDifficultyLabel}
          languageCode={selectedLangCode}
          languageName={selectedLanguage.backendName}
          languages={PROFESSOR_LANGUAGES}
          voiceSpeed={voiceSpeed}
          voiceSpeeds={VOICE_SPEEDS}
          voiceEnabled={voiceEnabled}
          liveVoiceMode={liveVoiceMode}
          isSpeaking={isSpeaking}
          isRecording={isRecording}
          isBusy={isBusy}
          isPaused={isPaused}
          startingSession={startingSession}
          endingSession={endingSession}
          playbackAmplitude={playbackAmplitude}
          playbackTelemetryRef={playbackTelemetryRef}
          avatarStatus={avatarStatus}
          interimTranscript={interimTranscript}
          latestCaption={latestProfessorMessage}
          onChangeLanguage={setSelectedLangCode}
          onChangeSpeed={setVoiceSpeed}
          onToggleVoice={() => {
            if (voiceEnabled && isSpeaking) stopAudioOutput();
            setVoiceEnabled((prev) => !prev);
          }}
          onToggleLiveVoice={handleToggleLiveVoice}
          onToggleMic={toggleVoiceInput}
          onInterrupt={handleInterrupt}
          onHearAgain={() => {
            if (latestProfessorMessage) void speakProfessorText(latestProfessorMessage);
          }}
          onTogglePause={handleTogglePause}
          onStartSession={(id) => void executeStartSession(id)}
          onEndSession={() => void handleEndSession()}
          onSelectTopic={(id) => {
            setSelectedTopicId(id);
            if (session?.topicId !== id) {
              setSession(null);
              setLastSpokenText(null);
              setIsPaused(false);
              stopAudioOutput();
              stopListening();
            }
          }}
          onComposerModeChange={setComposerMode}
          onSubmitDoubt={(text) => {
            setComposerMode('doubt');
            void submitDoubtText(text);
          }}
          onSubmitAnswer={(text) => {
            setComposerMode('answer');
            void submitAnswerText(text);
          }}
          onExitFullScreen={() => void handleExitImmersive()}
          manualCompletedIds={manualCompletedIds}
          onSyncTopicCompleted={syncTopicCompleted}
          trackersByTopic={trackersByTopic}
          trackersLoaded={trackersLoaded}
          onTrackerSaved={handleTrackerSaved}
          onTopicStatusChange={onTopicStatusChange}
          transcriptItems={transcriptItems}
          copiedTranscript={copiedTranscript}
          onCopyTranscript={() => void handleCopyTranscript()}
          onDownloadTranscript={handleDownloadTranscript}
          focusReminder={focusReminder}
          onDismissFocusReminder={() => setFocusReminder(null)}
        />
        {briefingModal}
      </>
    );
  }

  return (
    <div className={`mx-auto w-full max-w-[1440px] pb-20 ${focusMode ? 'space-y-3' : 'space-y-4'}`}>
      {/* AI Professor Dashboard KPI Strip */}
      {plan && (
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 shadow-sm">
            <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
              Roadmap Progress
            </p>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <p className="text-lg font-bold text-[var(--text)]">
                {growCompletedCount}/{growStats.total}
              </p>
              <span className="text-xs font-bold text-[var(--primary)]">{growPercentComplete}%</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--background)]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[var(--primary)] to-emerald-400 transition-[width] duration-300"
                style={{ width: `${growPercentComplete}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setConceptFilter('remaining');
              setWorkspaceView('coach');
              scrollToStage();
            }}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-left shadow-sm transition hover:border-[var(--primary)]/50 hover:shadow-md"
          >
            <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
              Remaining Topics
            </p>
            <p className="mt-0.5 text-lg font-bold text-[var(--text)]">{growStats.remaining}</p>
            <p className="mt-0.5 text-[11px] text-[var(--primary)]">View remaining &rarr;</p>
          </button>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 shadow-sm">
            <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
              Coaching Sessions
            </p>
            <p className="mt-0.5 text-lg font-bold text-[var(--text)]">{growStats.sessionsCount}</p>
            <p className="mt-0.5 text-[11px] text-[var(--textSecondary)]">
              {history.filter((h) => h.status === 'ACTIVE').length} active now
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 shadow-sm">
            <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
              Avg Mastery
            </p>
            <p className="mt-0.5 text-lg font-bold text-[var(--text)]">
              {growStats.avgMastery != null ? `${growStats.avgMastery}%` : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--textSecondary)]">
              {growStats.avgMastery != null ? 'Across finished sessions' : 'Finish a session to score'}
            </p>
          </div>
        </div>
      )}

      {/* Clean Single-Row View Switcher (eliminates duplicate topic lists on screen) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-sm"
          role="tablist"
          aria-label="AI Professor workspace view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={workspaceView === 'coach'}
            onClick={() => setWorkspaceView('coach')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              workspaceView === 'coach'
                ? 'bg-[var(--primary)] text-white shadow-sm'
                : 'text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)] hover:text-[var(--text)]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Coaching Studio
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspaceView === 'insights'}
            onClick={() => setWorkspaceView('insights')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              workspaceView === 'insights'
                ? 'bg-[var(--primary)] text-white shadow-sm'
                : 'text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)] hover:text-[var(--text)]'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Roadmap &amp; Insights
            {plan && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  workspaceView === 'insights'
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--background)] text-[var(--textSecondary)]'
                }`}
              >
                {plan.topics.length}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {headerRight}
          {onSwitchToCareer && (
            <Button variant="outline" size="sm" onClick={onSwitchToCareer}>
              Career Plan
            </Button>
          )}
        </div>
      </div>

      {workspaceView === 'insights' ? (
        <ProfessorLearningInsights
          plan={plan}
          report={report}
          selectedTopicId={selectedTopicId}
          defaultExpanded
          defaultTab="roadmap"
          onSelectTopic={handleSelectTopicFromInsights}
          onStartCoaching={(topicId) => {
            setSelectedTopicId(topicId);
            setWorkspaceView('coach');
            void handleStartSession(topicId);
          }}
          onAskAboutMistake={handleAskAboutMistake}
        />
      ) : (
        <>
      {/* Unified Studio Toolbar — clean, grouped controls with clear tooltips */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 px-3 py-2 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Live two-way voice toggle */}
          <Button
            variant={liveVoiceMode ? 'primary' : 'outline'}
            size="sm"
            onClick={handleToggleLiveVoice}
            title="Hands-free two-way conversation — pause speaking to auto-send"
            leftIcon={<Radio className={`h-3.5 w-3.5 ${liveVoiceMode ? 'animate-pulse' : ''}`} />}
          >
            {liveVoiceMode ? 'Live Voice On' : 'Live Voice'}
          </Button>

          <span className="hidden h-5 w-px bg-[var(--border)] sm:inline-block" aria-hidden="true" />

          {/* Language selector */}
          <label
            title="Choose the language Prof. Aria speaks and listens in"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs text-[var(--text)] transition hover:border-[var(--primary)]/50"
          >
            <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
            <select
              aria-label="Conversation language"
              value={selectedLangCode}
              onChange={(e) => setSelectedLangCode(e.target.value)}
              className="max-w-[116px] truncate bg-transparent text-xs font-medium text-[var(--text)] focus:outline-none"
            >
              {PROFESSOR_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </label>

          {/* Adaptive difficulty control */}
          <label
            title="Choose adaptive auto-difficulty or lock a level"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs text-[var(--text)] transition hover:border-[var(--primary)]/50"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
            <select
              aria-label="Difficulty level"
              value={difficultyMode}
              onChange={(e) => setDifficultyMode(e.target.value as DifficultyMode)}
              className="max-w-[132px] truncate bg-transparent text-xs font-medium text-[var(--text)] focus:outline-none"
            >
              {DIFFICULTY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          {/* Voice speed control */}
          <label
            title="Adjust Prof. Aria's speaking speed"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs text-[var(--text)] transition hover:border-[var(--primary)]/50"
          >
            <Gauge className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
            <select
              aria-label="Voice speed"
              value={voiceSpeed}
              onChange={(e) => setVoiceSpeed(Number(e.target.value))}
              className="bg-transparent text-xs font-medium text-[var(--text)] focus:outline-none"
            >
              {VOICE_SPEEDS.map((spd) => (
                <option key={spd} value={spd}>
                  {spd}×
                </option>
              ))}
            </select>
          </label>

          {/* Voice output mute toggle */}
          <Button
            variant="outline"
            size="sm"
            title={voiceEnabled ? 'Mute Prof. Aria voice output' : 'Unmute Prof. Aria voice output'}
            leftIcon={voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            onClick={() => {
              if (voiceEnabled && isSpeaking) stopAudioOutput();
              setVoiceEnabled((prev) => !prev);
            }}
          >
            {voiceEnabled ? 'Voice On' : 'Muted'}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {focusMode && (
            <button
              type="button"
              onClick={() => {
                setBriefingInfoOnly(true);
                setPendingStartAction(null);
                setBriefingOpen(true);
              }}
              title="Stay focused: quiet space, avoid switching tabs, and keep your full attention on the session."
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Focus Guidelines</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Coaching Workspace */}
      {focusMode ? (
        <div ref={stageRef} className="grid scroll-mt-4 grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Primary Syllabus Column — Clean, direct Start per concept (zero redundant preview card) */}
          <Card className="overflow-hidden lg:col-span-8">
            <CardHeader className="space-y-3 border-b border-[var(--border)] bg-[var(--background)]/50 pb-4 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <div>
                    <CardTitle className="text-base font-bold">Concepts &amp; Coaching Syllabus</CardTitle>
                    <p className="text-xs text-[var(--textSecondary)]">
                      Click <strong>Start</strong> on any topic to launch your focused Full-Screen session with Prof. Aria
                    </p>
                  </div>
                </div>
                {plan && (
                  <Badge variant={growPercentComplete === 100 ? 'success' : 'info'} size="sm">
                    {growCompletedCount}/{plan.topics.length} done · {growPercentComplete}%
                  </Badge>
                )}
              </div>

              {plan && plan.topics.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="relative flex-1">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--textTertiary)]"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        role="searchbox"
                        value={topicSearch}
                        onChange={(e) => setTopicSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape' && topicSearch) {
                            e.preventDefault();
                            setTopicSearch('');
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                          }
                        }}
                        placeholder="Search topics, skills, or #number..."
                        aria-label="Search topics or skills"
                        autoComplete="off"
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-8 text-xs text-[var(--text)] placeholder:text-[var(--textTertiary)] focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15"
                      />
                      {topicSearch && (
                        <button
                          type="button"
                          onClick={() => setTopicSearch('')}
                          aria-label="Clear search"
                          className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-[var(--textTertiary)] transition hover:bg-[var(--background)] hover:text-[var(--text)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
                      {(
                        [
                          {
                            key: 'all',
                            label: `All (${topicSearch.trim() ? searchTabCounts.all : plan.topics.length})`,
                          },
                          {
                            key: 'remaining',
                            label: `Left (${topicSearch.trim() ? searchTabCounts.remaining : plan.topics.length - growCompletedCount})`,
                          },
                          {
                            key: 'done',
                            label: `Done (${topicSearch.trim() ? searchTabCounts.done : growCompletedCount})`,
                          },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setConceptFilter(tab.key)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                            conceptFilter === tab.key
                              ? 'bg-[var(--primary)] text-white shadow-sm'
                              : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {topicSearch.trim() && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[var(--textSecondary)]">
                      <span>
                        Showing <strong className="text-[var(--text)]">{filteredTopics.length}</strong> of{' '}
                        {plan.topics.length} topics for “{topicSearch.trim()}”
                      </span>
                      <button
                        type="button"
                        onClick={() => setTopicSearch('')}
                        className="font-semibold text-[var(--primary)] hover:underline"
                      >
                        Clear search
                      </button>
                    </div>
                  )}
                </div>
              )}
            </CardHeader>

            <CardContent className="p-3">
              <div className="scrollbar-thin max-h-[540px] space-y-2 overflow-y-auto pr-1">
                {plan && plan.topics.length > 0 ? (
                  filteredTopics.length > 0 ? (
                    filteredTopics.map((topic, index) => {
                      const isDone = isGrowTopicCompleted(topic);
                      const isCurrent = session?.topicId === topic.id && session.status === 'ACTIVE';
                      return (
                        <div
                          key={topic.id}
                          className={`group flex flex-col gap-3 rounded-2xl border p-4 transition sm:flex-row sm:items-center sm:justify-between ${
                            isDone
                              ? 'border-emerald-200 bg-emerald-50/40 hover:border-[var(--success)] dark:border-emerald-900 dark:bg-emerald-950/20'
                              : isCurrent
                                ? 'border-[var(--primary)] bg-emerald-50/50 shadow-sm dark:bg-emerald-950/25'
                                : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]/45 hover:shadow-sm'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <span
                              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                                isDone
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                                  : isCurrent
                                    ? 'bg-[var(--primary)] text-white'
                                    : 'bg-[var(--background)] text-[var(--textSecondary)]'
                              }`}
                            >
                              {isDone ? (
                                <CheckCircle2 className="h-4 w-4" />
                              ) : (
                                topicNumberById.get(topic.id) ?? index + 1
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="truncate text-sm font-bold text-[var(--text)]">
                                  {topic.title}
                                </h3>
                                <Badge variant="info" size="sm" className="shrink-0 whitespace-nowrap">
                                  {topic.skillName}
                                </Badge>
                              </div>
                              {topic.conceptSummary && (
                                <p className="mt-0.5 line-clamp-1 text-xs text-[var(--textSecondary)]">
                                  {topic.conceptSummary}
                                </p>
                              )}
                              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-[var(--textTertiary)]">
                                <span
                                  className={`inline-flex items-center gap-1 font-medium ${
                                    isDone
                                      ? 'text-[var(--success)]'
                                      : isCurrent || topic.status === 'IN_PROGRESS'
                                        ? 'text-[var(--primary)]'
                                        : ''
                                  }`}
                                >
                                  {isDone
                                    ? 'Completed'
                                    : isCurrent
                                      ? 'Active session'
                                      : topic.status === 'IN_PROGRESS'
                                        ? 'In progress'
                                        : 'Not started'}
                                </span>
                                {topic.estimatedMinutes > 0 && <span>~{topic.estimatedMinutes} min</span>}
                                {topic.testScore != null && (
                                  <span className="font-semibold text-[var(--success)]">
                                    Test {topic.testScore}%
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <Button
                            size="sm"
                            variant={isDone ? 'outline' : 'primary'}
                            disabled={startingSession}
                            leftIcon={
                              startingSession && selectedTopicId === topic.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )
                            }
                            onClick={() => {
                              setSelectedTopicId(topic.id);
                              handleStartSession(topic.id);
                            }}
                            className="w-full shrink-0 sm:w-auto"
                          >
                            {isDone ? 'Review' : isCurrent ? 'Resume' : 'Start'}
                          </Button>
                        </div>
                      );
                    })
                  ) : (
                    <div className="space-y-2.5 py-10 text-center text-xs text-[var(--textSecondary)]">
                      <p>
                        {topicSearch.trim()
                          ? conceptFilter !== 'all' && allSearchMatches.length > 0
                            ? `No matching topics in this tab — ${allSearchMatches.length} match${allSearchMatches.length === 1 ? '' : 'es'} found in All.`
                            : `No topics match “${topicSearch.trim()}”.`
                          : 'No topics in this filter yet.'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {conceptFilter !== 'all' && allSearchMatches.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setConceptFilter('all')}
                            className="rounded-lg bg-[var(--primary)] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:opacity-90"
                          >
                            Show {allSearchMatches.length} in All
                          </button>
                        )}
                        {topicSearch.trim() && (
                          <button
                            type="button"
                            onClick={() => setTopicSearch('')}
                            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text)] transition hover:border-[var(--primary)]/50"
                          >
                            Clear search
                          </button>
                        )}
                      </div>
                    </div>
                  )
                ) : (
                  <p className="py-10 text-center text-sm text-[var(--textSecondary)]">
                    Generate your roadmap in the Learn plan first to practice topics here.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Right Summary Rail — Recent Sessions & How It Works */}
          <div className="space-y-4 lg:col-span-4">
            <Card className="overflow-hidden">
              <CardHeader className="border-b border-[var(--border)] bg-[var(--background)]/50 pb-3 pt-4">
                <CardTitle className="flex items-center justify-between text-sm font-bold">
                  <span>Recent Sessions</span>
                  {history.length > 0 && (
                    <Badge variant="default" size="sm">
                      {history.length}
                    </Badge>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="scrollbar-thin max-h-[380px] space-y-2 overflow-y-auto p-3">
                {history.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[var(--textSecondary)]">
                    No coaching sessions yet. Click <strong>Start</strong> on any topic to begin.
                  </p>
                ) : (
                  history.slice(0, 10).map((h) => {
                    const pausedRow =
                      h.status === 'ACTIVE' &&
                      (trackersByTopic[h.topicId]?.sessionPaused ?? readPausedFlag(h.sessionId));
                    return (
                      <button
                        key={h.sessionId}
                        type="button"
                        onClick={() => {
                          void openPastSession(h.sessionId);
                          setManualImmersive(true);
                        }}
                        className={`w-full rounded-xl border p-3 text-left transition hover:border-[var(--primary)]/45 hover:bg-[var(--surfaceHover)] ${
                          session?.sessionId === h.sessionId
                            ? 'border-[var(--primary)] bg-emerald-50/50 dark:bg-emerald-950/25'
                            : 'border-[var(--border)] bg-[var(--surface)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-[var(--text)]">
                            {h.topicTitle}
                          </span>
                          <Badge
                            variant={
                              h.status === 'ACTIVE'
                                ? pausedRow
                                  ? 'info'
                                  : 'warning'
                                : 'success'
                            }
                            size="sm"
                          >
                            {h.status === 'ACTIVE'
                              ? pausedRow
                                ? 'Paused'
                                : 'Open'
                              : h.masteryScore != null
                                ? `${h.masteryScore}%`
                                : 'Done'}
                          </Badge>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] text-[var(--textTertiary)]">
                          <span className="truncate">{h.skillName}</span>
                          {h.startedAt && (
                            <span className="shrink-0">{new Date(h.startedAt).toLocaleDateString()}</span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card className="border-[var(--primary)]/20 bg-gradient-to-br from-emerald-50/60 via-[var(--surface)] to-[var(--surface)] dark:from-emerald-950/25">
              <CardContent className="space-y-2.5 p-4">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--primary)]">
                  Inside Each Session
                </h3>
                <ul className="space-y-1.5 text-xs text-[var(--textSecondary)]">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                    Live two-way voice coaching with Prof. Aria
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                    5-step guided explanation &amp; quick doubts
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                    Lesson, practice quiz, topic test &amp; live notes
                  </li>
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : (
      <div ref={stageRef} className="grid scroll-mt-4 grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Compact Scrollable Concepts List & Session History */}
        <div className={focusMode ? 'space-y-3 lg:col-span-3' : 'space-y-4 lg:col-span-4'}>
          <Card className="overflow-hidden">
            <CardHeader className="pb-2.5 pt-4">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-sm font-bold">
                  <Sparkles className="h-4 w-4 text-[var(--primary)]" />
                  Concepts
                </CardTitle>
                {plan && (
                  <Badge variant={growPercentComplete === 100 ? 'success' : 'default'} size="sm">
                    {growCompletedCount}/{plan.topics.length} done
                  </Badge>
                )}
              </div>
              {plan && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--background)]">
                  <div
                    className="h-full rounded-full bg-[var(--primary)] transition-[width] duration-300"
                    style={{ width: `${growPercentComplete}%` }}
                  />
                </div>
              )}
              {plan && plan.topics.length > 3 && (
                <div className="relative mt-2.5">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--textTertiary)]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    role="searchbox"
                    value={topicSearch}
                    onChange={(e) => setTopicSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && topicSearch) {
                        e.preventDefault();
                        setTopicSearch('');
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                      }
                    }}
                    placeholder="Filter topics, skills, or #number..."
                    aria-label="Filter concepts"
                    autoComplete="off"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-1.5 pl-8 pr-7 text-xs text-[var(--text)] placeholder:text-[var(--textTertiary)] focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15"
                  />
                  {topicSearch && (
                    <button
                      type="button"
                      onClick={() => setTopicSearch('')}
                      aria-label="Clear filter"
                      className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-[var(--textTertiary)] transition hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
              {plan && plan.topics.length > 0 && (
                <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-[var(--background)] p-1">
                  {(
                    [
                      {
                        key: 'all',
                        label: `All (${topicSearch.trim() ? searchTabCounts.all : plan.topics.length})`,
                      },
                      {
                        key: 'remaining',
                        label: `Left (${topicSearch.trim() ? searchTabCounts.remaining : plan.topics.length - growCompletedCount})`,
                      },
                      {
                        key: 'done',
                        label: `Done (${topicSearch.trim() ? searchTabCounts.done : growCompletedCount})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setConceptFilter(tab.key)}
                      className={`rounded-lg px-1.5 py-1 text-[11px] font-semibold transition ${
                        conceptFilter === tab.key
                          ? 'bg-[var(--primary)] text-white shadow-sm'
                          : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
            </CardHeader>
            <CardContent className="space-y-2 pt-0">
              <div className="scrollbar-thin max-h-[390px] space-y-1.5 overflow-y-auto pr-1">
                {plan && plan.topics.length > 0 ? (
                  filteredTopics.length > 0 ? (
                    filteredTopics.map((topic, index) => {
                      const isSelected = selectedTopic?.id === topic.id;
                      const isDone = isGrowTopicCompleted(topic);
                      return (
                        <button
                          key={topic.id}
                          type="button"
                          onClick={() => {
                            setSelectedTopicId(topic.id);
                            setSession(null);
                            setLastSpokenText(null);
                            setIsPaused(false);
                            stopAudioOutput();
                            stopListening();
                          }}
                          className={`group relative w-full rounded-xl border p-3 text-left transition ${
                            isDone
                              ? isSelected
                                ? 'border-[var(--success)] bg-emerald-50/90 shadow-sm dark:bg-emerald-950/40'
                                : 'border-emerald-200 bg-emerald-50/40 hover:border-[var(--success)] dark:border-emerald-900 dark:bg-emerald-950/20'
                              : isSelected
                                ? 'border-[var(--primary)] bg-emerald-50/60 shadow-sm dark:bg-emerald-950/25'
                                : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]/35 hover:bg-[var(--surfaceHover)]'
                          }`}
                        >
                          {isSelected && (
                            <span
                              aria-hidden="true"
                              className={`absolute bottom-2.5 left-0 top-2.5 w-1 rounded-r-full ${
                                isDone ? 'bg-[var(--success)]' : 'bg-[var(--primary)]'
                              }`}
                            />
                          )}
                          <div className="flex items-start justify-between gap-2">
                            <span className="min-w-0 line-clamp-2 text-[13px] font-semibold leading-snug text-[var(--text)]">
                              <span className="mr-1 text-[11px] font-medium tabular-nums text-[var(--textTertiary)]">
                                {topicNumberById.get(topic.id) ?? index + 1}.
                              </span>
                              {topic.title}
                            </span>
                            <Badge variant="info" size="sm" className="shrink-0 whitespace-nowrap">
                              {topic.skillName}
                            </Badge>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--textSecondary)]">
                            <span
                              className={`inline-flex items-center gap-1.5 ${
                                isDone ? 'font-semibold text-[var(--success)]' : ''
                              }`}
                            >
                              {isDone ? (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                              ) : (
                                <span
                                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                    topic.status === 'IN_PROGRESS' ? 'bg-[var(--primary)]' : 'bg-[var(--textTertiary)]/60'
                                  }`}
                                  aria-hidden="true"
                                />
                              )}
                              {isDone
                                ? 'Completed'
                                : topic.status === 'IN_PROGRESS'
                                  ? 'In progress'
                                  : 'Not started'}
                            </span>
                            {topic.estimatedMinutes > 0 && (
                              <span className="shrink-0 text-[10px] text-[var(--textTertiary)]">
                                ~{topic.estimatedMinutes} min
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <div className="space-y-2 py-6 text-center text-xs text-[var(--textSecondary)]">
                      <p>
                        {topicSearch.trim()
                          ? conceptFilter !== 'all' && allSearchMatches.length > 0
                            ? `${allSearchMatches.length} match${allSearchMatches.length === 1 ? '' : 'es'} in All.`
                            : `No topics match “${topicSearch.trim()}”.`
                          : 'No topics in this filter yet.'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        {conceptFilter !== 'all' && allSearchMatches.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setConceptFilter('all')}
                            className="rounded-lg bg-[var(--primary)] px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            Show in All
                          </button>
                        )}
                        {topicSearch.trim() && (
                          <button
                            type="button"
                            onClick={() => setTopicSearch('')}
                            className="rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text)]"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  )
                ) : (
                  <p className="text-sm text-[var(--textSecondary)]">
                    Generate your roadmap in the Learn plan first to practice topics here.
                  </p>
                )}
              </div>

              {selectedTopic && (
                <div className="border-t border-[var(--border)] pt-3">
                  <Button
                    className="w-full"
                    size="sm"
                    disabled={startingSession}
                    leftIcon={
                      startingSession ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Play className="h-4 w-4" />
                      )
                    }
                    onClick={() => handleStartSession(selectedTopic.id)}
                  >
                    {startingSession
                      ? 'Connecting...'
                      : session && session.topicId === selectedTopic.id
                        ? 'Continue Session'
                        : 'Start / Resume Session'}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {history.length > 0 && (
            <Card>
              <CardHeader className="pb-2.5">
                <CardTitle className="text-sm font-bold">Recent Sessions</CardTitle>
              </CardHeader>
              <CardContent className="max-h-56 space-y-1.5 overflow-y-auto pt-0">
                {history.slice(0, 8).map((h) => {
                  const pausedRow =
                    h.status === 'ACTIVE' &&
                    (trackersByTopic[h.topicId]?.sessionPaused ?? readPausedFlag(h.sessionId));
                  return (
                    <button
                      key={h.sessionId}
                      type="button"
                      onClick={() => openPastSession(h.sessionId)}
                      className={`w-full rounded-lg border p-2.5 text-left transition hover:bg-[var(--surfaceHover)] ${
                        session?.sessionId === h.sessionId
                          ? 'border-[var(--primary)] bg-[var(--primary)]/5'
                          : 'border-[var(--border)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-[var(--text)]">{h.topicTitle}</span>
                        <Badge
                          variant={
                            h.status === 'ACTIVE'
                              ? pausedRow
                                ? 'info'
                                : 'warning'
                              : 'success'
                          }
                          size="sm"
                        >
                          {h.status === 'ACTIVE'
                            ? pausedRow
                              ? 'Paused'
                              : 'Open'
                            : h.masteryScore != null
                              ? `${h.masteryScore}%`
                              : 'Done'}
                        </Badge>
                      </div>
                      {h.startedAt && (
                        <p className="mt-0.5 text-[10px] text-[var(--textTertiary)]">
                          {new Date(h.startedAt).toLocaleString()}
                        </p>
                      )}
                    </button>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right: AI Professor Stage + Step-by-Step Guide + Live Transcript + Composer */}
        <div className={focusMode ? 'space-y-4 lg:col-span-9' : 'space-y-4 lg:col-span-8'}>
          <Card className="overflow-hidden">
            {/* Clean Stage Header with short concept summary */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] bg-gradient-to-r from-emerald-50/60 via-[var(--background)] to-[var(--background)] px-5 py-3.5 dark:from-emerald-950/25">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-base font-bold text-[var(--text)]">
                    {selectedTopic ? selectedTopic.title : 'AI Professor — Prof. Aria'}
                  </h2>
                  {selectedTopic && (
                    <Badge variant="info" size="sm" className="shrink-0 whitespace-nowrap">
                      {selectedTopic.skillName}
                    </Badge>
                  )}
                  {selectedTopic && (
                    <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--textSecondary)] ring-1 ring-[var(--border)]">
                      {isGrowTopicCompleted(selectedTopic)
                        ? 'Completed'
                        : selectedTopic.status === 'IN_PROGRESS'
                          ? 'In progress'
                          : 'Ready'}
                      {selectedTopic.estimatedMinutes > 0 ? ` · ~${selectedTopic.estimatedMinutes} min` : ''}
                    </span>
                  )}
                </div>
                <p className="mt-1 line-clamp-1 text-xs text-[var(--textSecondary)]">
                  {selectedTopic?.conceptSummary
                    ? selectedTopic.conceptSummary
                    : 'Choose a concept on the left to start your guided voice coaching session.'}
                </p>
              </div>
              {session?.status === 'ACTIVE' && (
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    onClick={handleTogglePause}
                  >
                    {isPaused ? 'Resume' : 'Pause'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={endingSession}
                    leftIcon={<Square className="h-3.5 w-3.5" />}
                    onClick={handleEndSession}
                  >
                    {endingSession ? 'Completing...' : 'Finish'}
                  </Button>
                </div>
              )}
            </div>

            <CardContent className="space-y-3.5 p-4">
              {/* Compact Coaching Action Card (Prof. Aria video opens inside Full Screen) */}
              <div className="flex flex-col items-center gap-3.5 rounded-2xl border border-[var(--primary)]/15 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.08),transparent_68%)] px-5 py-6">
                <div className="flex flex-wrap items-center justify-center gap-2 text-center">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--primary)]/25 bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--text)] shadow-xs">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isPaused
                          ? 'bg-amber-500'
                          : isSpeaking
                            ? 'animate-pulse bg-[var(--primary)]'
                            : isRecording
                              ? 'animate-pulse bg-[var(--error)]'
                              : isBusy
                                ? 'animate-pulse bg-amber-500'
                                : 'bg-emerald-500'
                      }`}
                      aria-hidden="true"
                    />
                    {avatarStatus}
                  </span>
                  <span className="text-xs text-[var(--textSecondary)]">
                    {session
                      ? `Topic: ${session.topicTitle}`
                      : selectedTopic
                        ? `Up next: ${selectedTopic.title}`
                        : 'Two-way voice coaching · ask doubts anytime'}
                  </span>
                </div>

                <p className="text-[11px] font-medium text-[var(--textTertiary)]">
                  Prof. Aria · {effectiveDifficultyLabel} · {selectedLanguage.backendName} · {voiceSpeed}×
                </p>

                {/* Stage Action Controls */}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {selectedTopic && (!session || session.topicId !== selectedTopic.id) && (
                    <Button
                      size="md"
                      disabled={startingSession}
                      leftIcon={
                        startingSession ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Play className="h-4 w-4" />
                        )
                      }
                      onClick={() => void handleStartSession(selectedTopic.id)}
                    >
                      {startingSession ? 'Connecting...' : 'Start Step-by-Step Session'}
                    </Button>
                  )}

                  {isSpeaking && (
                    <Button
                      variant="danger"
                      size="sm"
                      leftIcon={<Hand className="h-3.5 w-3.5" />}
                      onClick={handleInterrupt}
                    >
                      Interrupt
                    </Button>
                  )}

                  {latestProfessorMessage && !isPaused && (
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Volume2 className="h-3.5 w-3.5" />}
                      onClick={() => void speakProfessorText(latestProfessorMessage)}
                    >
                      Hear Again
                    </Button>
                  )}

                  <Button
                    variant="outline"
                    size={selectedTopic && (!session || session.topicId !== selectedTopic.id) ? 'md' : 'sm'}
                    leftIcon={<HelpCircle className="h-4 w-4 text-[var(--primary)]" />}
                    onClick={() => {
                      setComposerMode('doubt');
                      startListening('doubt');
                    }}
                  >
                    Ask Doubt
                  </Button>
                </div>

                {/* Friendly 3-step micro-guide before a session starts */}
                {(!session || session.topicId !== selectedTopic?.id) && (
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-t border-[var(--border)]/60 pt-3 text-[11.5px] text-[var(--textSecondary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--primary)]/15 text-[10px] font-bold text-[var(--primary)]">
                        1
                      </span>
                      Click <strong className="text-[var(--text)]">Start Session</strong>
                    </span>
                    <span className="hidden text-[var(--textTertiary)] sm:inline">&rarr;</span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--primary)]/15 text-[10px] font-bold text-[var(--primary)]">
                        2
                      </span>
                      Listen, speak &amp; ask doubts
                    </span>
                    <span className="hidden text-[var(--textTertiary)] sm:inline">&rarr;</span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--primary)]/15 text-[10px] font-bold text-[var(--primary)]">
                        3
                      </span>
                      Track steps, quiz &amp; notes
                    </span>
                  </div>
                )}
              </div>

              {/* Interactive Step-by-Step Concept Guide */}
              {selectedTopic && (
                <ConceptStepGuide
                  topic={selectedTopic}
                  session={session}
                  busy={isBusy}
                  isPaused={isPaused}
                  onAskStepPrompt={(prompt) => {
                    setComposerMode('doubt');
                    void submitDoubtText(prompt);
                    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
                  }}
                  onNextStepAnswer={(prompt) => {
                    setComposerMode('answer');
                    void submitAnswerText(prompt);
                    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
                  }}
                />
              )}

              {/* Paused banner */}
              {session?.status === 'ACTIVE' && isPaused && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-4 py-3 text-sm">
                  <div className="flex items-center gap-2 text-[var(--text)]">
                    <Pause className="h-4 w-4 text-[var(--warning)]" />
                    <span>
                      <strong>Session Paused.</strong> Audio and auto-listening are stopped. Resume anytime or ask a quick doubt below.
                    </span>
                  </div>
                  <Button size="sm" leftIcon={<Play size={14} />} onClick={handleTogglePause}>
                    Resume Session
                  </Button>
                </div>
              )}

              {/* Mastery Summary */}
              {session?.status === 'COMPLETED' && (
                <div className="rounded-xl border border-[var(--success)] bg-[var(--surface)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Award className="h-5 w-5 text-[var(--success)]" />
                      <h3 className="text-sm font-semibold text-[var(--text)]">
                        Session Mastery Summary
                      </h3>
                    </div>
                    <Badge variant="success" size="sm">
                      Mastery: {session.masteryScore != null ? `${session.masteryScore}%` : '—'}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-[var(--textSecondary)]">{session.summary}</p>
                </div>
              )}

              {/* Live Conversation Transcript */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-4 w-4 text-[var(--primary)]" />
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                      Live Conversation Transcript
                    </h3>
                    {isSpeaking && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--primary)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--primary)]">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--primary)]" />
                        Speaking
                      </span>
                    )}
                    {isRecording && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--error)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--error)]">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--error)]" />
                        Listening
                      </span>
                    )}
                  </div>
                  {transcriptItems.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyTranscript()}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2 py-1 text-[11px] font-medium text-[var(--textSecondary)] transition hover:bg-[var(--surfaceHover)] hover:text-[var(--text)]"
                      >
                        {copiedTranscript ? <Check size={12} /> : <Copy size={12} />}
                        {copiedTranscript ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadTranscript}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2 py-1 text-[11px] font-medium text-[var(--textSecondary)] transition hover:bg-[var(--surfaceHover)] hover:text-[var(--text)]"
                      >
                        <Download size={12} />
                        .txt
                      </button>
                    </div>
                  )}
                </div>

                <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
                  {transcriptItems.length === 0 && !interimTranscript ? (
                    <div className="rounded-lg border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--textSecondary)]">
                      Choose a topic on the left and click{' '}
                      <span className="font-semibold text-[var(--text)]">
                        Start or Resume Session
                      </span>{' '}
                      for guided coaching, or click{' '}
                      <span className="font-semibold text-[var(--text)]">Ask Doubt</span> to talk to Prof. Aria immediately.
                    </div>
                  ) : (
                    transcriptItems.map((turn) => (
                      <div
                        key={turn.id}
                        className={`rounded-xl border p-3.5 ${
                          turn.kind === 'doubt'
                            ? turn.role === 'professor'
                              ? 'border-[var(--info,var(--primary))]/40 bg-[var(--primary)]/5'
                              : 'ml-6 border-[var(--warning)]/40 bg-[var(--warning)]/5'
                            : turn.role === 'professor'
                              ? 'border-[var(--border)] bg-[var(--surface)]'
                              : 'ml-6 border-[var(--primary)] bg-[var(--surfaceHover)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                              {turn.role === 'professor'
                                ? 'Prof. Aria (AI Professor)'
                                : turn.kind === 'doubt'
                                  ? 'Your Doubt'
                                  : 'Your Explanation'}
                            </span>
                            {turn.kind === 'doubt' && (
                              <Badge variant="info" size="sm">
                                Doubt · Unscored
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {turn.understandingLevel && (
                              <Badge
                                variant={UNDERSTANDING_BADGE[turn.understandingLevel].variant}
                                size="sm"
                              >
                                {UNDERSTANDING_BADGE[turn.understandingLevel].label}
                              </Badge>
                            )}
                            {turn.createdAt && (
                              <span className="text-[10px] text-[var(--textTertiary)]">
                                {formatTime(turn.createdAt)}
                              </span>
                            )}
                          </div>
                        </div>
                        <RichText text={turn.content} className="mt-1.5" />
                        {turn.coachingTip && (
                          <div className="mt-2 flex items-start gap-2 rounded-lg bg-[var(--surfaceHover)] p-2.5 text-xs text-[var(--textSecondary)]">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[var(--primary)]" />
                            <span>
                              <strong className="text-[var(--text)]">Coaching Tip:</strong>{' '}
                              {turn.coachingTip}
                            </span>
                          </div>
                        )}
                      </div>
                    ))
                  )}

                  {/* Real-time interim speech caption */}
                  {interimTranscript && (
                    <div className="ml-6 rounded-xl border border-dashed border-[var(--primary)]/60 bg-[var(--primary)]/5 p-3 text-xs italic text-[var(--textSecondary)]">
                      <span className="mr-1.5 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--primary)]" />
                      {interimTranscript}
                    </div>
                  )}
                  <div ref={transcriptEndRef} />
                </div>
              </div>

              {/* Composer (Answer Question OR Ask a Doubt Anytime) */}
              <div className="space-y-2.5 border-t border-[var(--border)] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5">
                    <button
                      type="button"
                      disabled={!session || session.status !== 'ACTIVE' || isPaused}
                      onClick={() => setComposerMode('answer')}
                      className={`rounded-md px-3 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                        composerMode === 'answer'
                          ? 'bg-[var(--primary)] text-white'
                          : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                      }`}
                    >
                      Answer Question
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposerMode('doubt')}
                      className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-semibold transition ${
                        composerMode === 'doubt'
                          ? 'bg-[var(--primary)] text-white'
                          : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                      }`}
                    >
                      <HelpCircle size={12} />
                      Ask a Doubt
                    </button>
                  </div>
                  <span className="text-[11px] text-[var(--textTertiary)]">
                    {composerMode === 'doubt'
                      ? 'Unscored quick doubt — does not affect mastery'
                      : `Scored coaching answer (${selectedLanguage.backendName})`}
                  </span>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <textarea
                    rows={2}
                    value={answerInput}
                    onChange={(e) => setAnswerInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSubmitCurrent();
                      }
                    }}
                    placeholder={
                      composerMode === 'doubt'
                        ? `Ask any doubt in ${selectedLanguage.backendName} (speak or type)...`
                        : 'Explain the concept in your own words with an example or trade-off...'
                    }
                    className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                  />
                  <div className="flex gap-2 sm:flex-col">
                    <Button
                      type="button"
                      variant={isRecording ? 'danger' : 'outline'}
                      size="sm"
                      leftIcon={isRecording ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                      onClick={toggleVoiceInput}
                    >
                      {isRecording ? 'Stop Mic' : 'Speak'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy || (!answerInput.trim() && !interimTranscript.trim())}
                      leftIcon={isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                      onClick={handleSubmitCurrent}
                    >
                      {composerMode === 'doubt' ? 'Ask' : 'Submit'}
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
      )}
        </>
      )}

      {briefingModal}
    </div>
  );
}
