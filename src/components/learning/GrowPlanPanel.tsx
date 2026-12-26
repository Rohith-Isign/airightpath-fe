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
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AIAvatar } from '@/components/interview/AIAvatar';
import { ConceptStepGuide } from '@/components/learning/ConceptStepGuide';
import { ProfessorLearningInsights } from '@/components/learning/ProfessorLearningInsights';
import { RichText } from '@/components/learning/RichText';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useToast } from '@/components/ui/Toast';
import { useAudioPlayback } from '@/hooks/useAudioPlayback';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type {
  LearningPlan,
  LearningTopic,
  ProfessorSession,
  SkillGapReport,
  SpeakTurn,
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
const GENERAL_DOUBT_KEY = '__general__';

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

interface TranscriptItem {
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
export function GrowPlanPanel({ plan, report, headerRight, onSwitchToCareer }: GrowPlanPanelProps) {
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
      setDoubtsBySession((prev) => ({
        ...prev,
        [targetKey]: [...(prev[targetKey] ?? []), userEntry],
      }));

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
          setDoubtsBySession((prev) => ({
            ...prev,
            [targetKey]: [...(prev[targetKey] ?? []), profEntry],
          }));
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
      writePausedFlag(session.sessionId, false);
      showToast('Session resumed. Ready to continue!', 'success');
      if (liveVoiceMode && voiceEnabled) {
        startListening('answer');
      }
    } else {
      stopAudioOutput();
      stopListening();
      setIsPaused(true);
      isPausedRef.current = true;
      writePausedFlag(session.sessionId, true);
      showToast('Session paused. You can resume anytime or still ask a doubt.', 'info');
    }
  };

  const handleToggleLiveVoice = () => {
    if (liveVoiceMode) {
      setLiveVoiceMode(false);
      stopListening();
      showToast('Live Voice Mode turned off.', 'info');
    } else {
      setLiveVoiceMode(true);
      setVoiceEnabled(true);
      if (isPaused && session?.status === 'ACTIVE') {
        setIsPaused(false);
        isPausedRef.current = false;
        writePausedFlag(session.sessionId, false);
      }
      showToast(
        'Live Voice Mode ON — speak naturally, pause to send, or interrupt Prof. Aria anytime.',
        'success',
      );
      if (!isSpeaking) {
        startListening(session?.status === 'ACTIVE' ? 'answer' : 'doubt');
      }
    }
  };

  const openPastSession = async (sessionId: string) => {
    stopAudioOutput();
    stopListening();
    try {
      const loaded = await learningService.getGrowSession(sessionId);
      setSession(loaded);
      setSelectedTopicId(loaded.topicId);
      const pausedState = loaded.status === 'ACTIVE' && readPausedFlag(loaded.sessionId);
      setIsPaused(pausedState);
      setComposerMode(loaded.status === 'ACTIVE' && !pausedState ? 'answer' : 'doubt');
    } catch (err) {
      handleError(err, 'Could not open that session.');
    }
  };

  const handleStartSession = async (topicId: string) => {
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
      writePausedFlag(started.sessionId, false);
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
      writePausedFlag(completed.sessionId, false);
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
    if (session?.topicId !== topicId) {
      setSession(null);
      setIsPaused(false);
      stopAudioOutput();
      stopListening();
    }
    scrollToStage();
  };

  const handleAskAboutMistake = (prompt: string) => {
    setComposerMode('doubt');
    scrollToStage();
    void submitDoubtText(prompt);
  };

  const filteredTopics = useMemo(() => {
    const all = plan?.topics ?? [];
    const q = topicSearch.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.skillName.toLowerCase().includes(q) ||
        (t.conceptSummary ?? '').toLowerCase().includes(q),
    );
  }, [plan, topicSearch]);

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
              : 'Select a concept or ask a doubt';

  return (
    <div className="space-y-4">
      {/* Compact Unified Studio Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          {/* Live two-way voice toggle */}
          <Button
            variant={liveVoiceMode ? 'primary' : 'outline'}
            size="sm"
            onClick={handleToggleLiveVoice}
            leftIcon={<Radio className={`h-3.5 w-3.5 ${liveVoiceMode ? 'animate-pulse' : ''}`} />}
          >
            {liveVoiceMode ? 'Live Voice On' : 'Live Voice'}
          </Button>

          {/* Language selector */}
          <label className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs text-[var(--text)] transition hover:border-[var(--primary)]/50">
            <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
            <select
              aria-label="Conversation language"
              value={selectedLangCode}
              onChange={(e) => setSelectedLangCode(e.target.value)}
              className="bg-transparent text-xs font-medium text-[var(--text)] focus:outline-none"
            >
              {PROFESSOR_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </label>

          {/* Adaptive difficulty control */}
          <label className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs text-[var(--text)] transition hover:border-[var(--primary)]/50">
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
            <select
              aria-label="Difficulty level"
              value={difficultyMode}
              onChange={(e) => setDifficultyMode(e.target.value as DifficultyMode)}
              className="bg-transparent text-xs font-medium text-[var(--text)] focus:outline-none"
            >
              {DIFFICULTY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          {/* Voice speed control */}
          <label className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs text-[var(--text)] transition hover:border-[var(--primary)]/50">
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
          {headerRight}
          {onSwitchToCareer && (
            <Button variant="outline" size="sm" onClick={onSwitchToCareer}>
              Career Plan
            </Button>
          )}
        </div>
      </div>

      {/* Main Coaching Workspace — Above the Fold */}
      <div ref={stageRef} className="grid scroll-mt-4 grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Compact Scrollable Concepts List & Session History */}
        <div className="space-y-4 lg:col-span-4">
          <Card className="overflow-hidden">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-sm font-bold">
                  <Sparkles className="h-4 w-4 text-[var(--primary)]" />
                  Concepts
                </CardTitle>
                {plan && (
                  <Badge variant="default" size="sm">
                    {plan.progress.topicsCompleted}/{plan.progress.topicsTotal}
                  </Badge>
                )}
              </div>
              {plan && plan.topics.length > 3 && (
                <input
                  type="text"
                  value={topicSearch}
                  onChange={(e) => setTopicSearch(e.target.value)}
                  placeholder="Filter topics or skills..."
                  aria-label="Filter concepts"
                  className="mt-2.5 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                />
              )}
            </CardHeader>
            <CardContent className="space-y-2 pt-0">
              <div className="max-h-[430px] space-y-2 overflow-y-auto pr-1">
                {plan && plan.topics.length > 0 ? (
                  filteredTopics.length > 0 ? (
                    filteredTopics.map((topic) => {
                      const isSelected = selectedTopic?.id === topic.id;
                      return (
                        <button
                          key={topic.id}
                          type="button"
                          onClick={() => {
                            setSelectedTopicId(topic.id);
                            setSession(null);
                            setIsPaused(false);
                            stopAudioOutput();
                            stopListening();
                          }}
                          className={`w-full rounded-xl border p-3 text-left transition ${
                            isSelected
                              ? 'border-[var(--primary)] bg-[var(--primary)]/5 shadow-sm'
                              : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surfaceHover)]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-[var(--text)]">
                              {topic.title}
                            </span>
                            <Badge variant="info" size="sm">
                              {topic.skillName}
                            </Badge>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--textSecondary)]">
                            <span className="line-clamp-1">
                              {topic.status === 'COMPLETED'
                                ? 'Completed'
                                : topic.status === 'IN_PROGRESS'
                                  ? 'In progress'
                                  : `~${topic.estimatedMinutes} min`}
                            </span>
                            {topic.status === 'COMPLETED' && (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                            )}
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <p className="py-6 text-center text-xs text-[var(--textSecondary)]">
                      No topics match &ldquo;{topicSearch}&rdquo;.
                    </p>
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
                  const pausedRow = h.status === 'ACTIVE' && readPausedFlag(h.sessionId);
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
        <div className="space-y-4 lg:col-span-8">
          <Card className="overflow-hidden">
            {/* Clean Stage Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--background)] px-5 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-sm font-bold text-[var(--text)]">
                    {selectedTopic ? selectedTopic.title : 'AI Professor — Prof. Aria'}
                  </h2>
                  {selectedTopic && (
                    <Badge variant="info" size="sm">
                      {selectedTopic.skillName}
                    </Badge>
                  )}
                </div>
                <p className="text-[11px] text-[var(--textSecondary)]">
                  {effectiveDifficultyLabel} · {selectedLanguage.backendName} · {voiceSpeed}× speed
                </p>
              </div>
              {session?.status === 'ACTIVE' && (
                <div className="flex items-center gap-2">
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

            <CardContent className="space-y-4 p-5">
              {/* Avatar Stage */}
              <div className="flex flex-col items-center gap-3.5 rounded-xl border border-[var(--border)] bg-[var(--surfaceHover)]/60 p-4">
                <AIAvatar
                  size="lg"
                  layout="stacked"
                  interviewerName="Prof. Aria"
                  roundLabel={`AI Professor · ${effectiveDifficultyLabel} · ${selectedLanguage.backendName} · ${voiceSpeed}×`}
                  isSpeaking={isSpeaking}
                  isThinking={isBusy}
                  isListening={isRecording}
                  amplitude={playbackAmplitude}
                  playbackTelemetryRef={playbackTelemetryRef}
                  statusLabel={avatarStatus}
                  statusHint={
                    session
                      ? `Topic: ${session.topicTitle}`
                      : 'Two-way voice coaching · ask doubts anytime'
                  }
                />

                {/* Stage Action Controls */}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {selectedTopic && (!session || session.topicId !== selectedTopic.id) && (
                    <Button
                      size="sm"
                      disabled={startingSession}
                      leftIcon={
                        startingSession ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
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
                    size="sm"
                    leftIcon={<HelpCircle className="h-3.5 w-3.5 text-[var(--primary)]" />}
                    onClick={() => {
                      setComposerMode('doubt');
                      startListening('doubt');
                    }}
                  >
                    Ask Doubt
                  </Button>
                </div>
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
                  }}
                  onNextStepAnswer={(prompt) => {
                    setComposerMode('answer');
                    void submitAnswerText(prompt);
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

      {/* Learning Insights Summary Strip (below the main workspace so Prof. Aria stays above the fold) */}
      <ProfessorLearningInsights
        plan={plan}
        report={report}
        selectedTopicId={selectedTopicId}
        onSelectTopic={handleSelectTopicFromInsights}
        onStartCoaching={(topicId) => {
          setSelectedTopicId(topicId);
          scrollToStage();
          void handleStartSession(topicId);
        }}
        onAskAboutMistake={handleAskAboutMistake}
      />
    </div>
  );
}
