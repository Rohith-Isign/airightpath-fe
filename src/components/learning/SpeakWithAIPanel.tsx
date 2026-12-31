import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Globe,
  Hand,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Power,
  Radio,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AIAvatar } from '@/components/interview/AIAvatar';
import { RichText } from '@/components/learning/RichText';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { APP_CONFIG } from '@/config/app.config';
import { MIC_AUDIO_CONSTRAINTS } from '@/config/audio.config';
import { useAudioPlayback } from '@/hooks/useAudioPlayback';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { SpeakTurn } from '@/types/learning.types';

const GREETING_TEXT =
  "Hi! I'm Prof. Aria. Go ahead and speak naturally — I'll listen, understand, and respond right away.";

const VOICE_LANGUAGES = [
  { code: 'en-IN', label: 'English', backendName: 'English' },
  { code: 'te-IN', label: 'తెలుగు (Telugu)', backendName: 'Telugu' },
  { code: 'hi-IN', label: 'हिन्दी (Hindi)', backendName: 'Hindi' },
  { code: 'ta-IN', label: 'தமிழ் (Tamil)', backendName: 'Tamil' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ (Kannada)', backendName: 'Kannada' },
  { code: 'ml-IN', label: 'മലയാളം (Malayalam)', backendName: 'Malayalam' },
  { code: 'es-ES', label: 'Español (Spanish)', backendName: 'Spanish' },
  { code: 'fr-FR', label: 'Français (French)', backendName: 'French' },
] as const;

const STARTER_PROMPTS = [
  'Practise my self-introduction',
  'Explain REST APIs simply',
  'Ask me 3 quick interview questions',
  'Help me explain my latest project clearly',
] as const;

const MIN_CHUNK_BYTES = 2000;
const SILENCE_FLOOR = 4;
const MIN_SPEECH_READINGS = 6;
const MIN_CHUNK_MS = 1800;
const PAUSE_MS = 700;
const MAX_CHUNK_MS = 5000;
const WHISPER_AUTO_SEND_MS = 2000;
const SPEECH_REC_AUTO_SEND_MS = 1500;
const MAX_VOICE_CLIP_SECONDS = 90;
const WAVE_BARS = 14;

interface ChatMessage extends SpeakTurn {
  id: string;
  createdAt: string;
}

interface SpeechRecognitionAltLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAltLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const getSpeechRecognitionCtor = (): (new () => SpeechRecognitionLike) | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const formatClipDuration = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

const formatTime = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const pickRecorderMimeType = () => {
  if (typeof MediaRecorder === 'undefined') return '';
  if (MediaRecorder.isTypeSupported(APP_CONFIG.AUDIO_CHUNK_MIME_TYPE)) {
    return APP_CONFIG.AUDIO_CHUNK_MIME_TYPE;
  }
  if (MediaRecorder.isTypeSupported('audio/webm')) {
    return 'audio/webm';
  }
  return '';
};

const joinOrderedChunks = (chunks: Map<number, string>) =>
  [...chunks.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, text]) => text.trim())
    .filter(Boolean)
    .join(' ')
    .trim();

/**
 * Real-time two-way AI voice chat studio ("Speak with AI").
 *
 * Uses live browser SpeechRecognition for instant word-by-word voice capture
 * (with automatic fallback to chunked Whisper STT if unsupported), paired with
 * OpenAI chat + OpenAI TTS lip-sync playback and a bulletproof hands-free
 * auto-listen loop so the candidate can talk back and forth continuously.
 */
export function SpeakWithAIPanel() {
  const { showToast } = useToast();
  const [isActive, setIsActive] = useState(false);
  const [isActivating, setIsActivating] = useState(false);
  const [handsFree, setHandsFree] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [selectedLangCode, setSelectedLangCode] = useState<string>(VOICE_LANGUAGES[0].code);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [typedInput, setTypedInput] = useState('');
  const [processingLabel, setProcessingLabel] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [showTranscript, setShowTranscript] = useState(true);
  const [lastReply, setLastReply] = useState<{ text: string; audioBase64?: string | null } | null>(null);
  const [captureMode, setCaptureMode] = useState<'live' | 'whisper'>('live');

  const selectedLanguage =
    VOICE_LANGUAGES.find((l) => l.code === selectedLangCode) ?? VOICE_LANGUAGES[0];

  const historyRef = useRef<SpeakTurn[]>([]);
  const micStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const speechRecFinalRef = useRef('');
  const speechRecInterimRef = useRef('');
  const speechRecSilenceTimerRef = useRef<number | null>(null);
  const mimeTypeRef = useRef<string>('');
  const chunkTimerRef = useRef<number | null>(null);
  const rotateTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const autoListenTimerRef = useRef<number | null>(null);

  // Whisper chunk fallback refs
  const isStoppingRef = useRef(false);
  const isRotatingRef = useRef(false);
  const turnGenRef = useRef(0);
  const chunkSeqRef = useRef(0);
  const chunkStartedAtRef = useRef(0);
  const quietSinceRef = useRef<number | null>(null);
  const speechDetectedInTurnRef = useRef(false);
  const peakSinceChunkRef = useRef(0);
  const loudReadingsRef = useRef(0);
  const levelObservedRef = useRef(false);
  const chunkTranscriptsRef = useRef<Map<number, string>>(new Map());
  const inFlightChunksRef = useRef<Set<Promise<void>>>(new Set());

  // Bulletproof state-machine refs for continuous hands-free turn-taking
  const ttsSeqRef = useRef(0);
  const pendingAutoListenRef = useRef(false);
  const wasSpeakingRef = useRef(false);
  const manualMutePauseRef = useRef(false);
  const sendingRef = useRef(false);
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;
  const voiceEnabledRef = useRef(voiceEnabled);
  voiceEnabledRef.current = voiceEnabled;
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;
  const isThinkingRef = useRef(false);
  const langCodeRef = useRef(selectedLangCode);
  langCodeRef.current = selectedLangCode;
  const langBackendRef = useRef<string>(selectedLanguage.backendName);
  langBackendRef.current = selectedLanguage.backendName;
  const unmountedRef = useRef(false);

  const isThinking = processingLabel !== null;
  isThinkingRef.current = isThinking;

  const {
    isPlaying: isSpeaking,
    amplitude: playbackAmplitude,
    telemetryRef: playbackTelemetryRef,
    enqueueAudio,
    stopPlayback,
    playBrowserTTS,
    setPreferredLang,
  } = useAudioPlayback();

  useEffect(() => {
    setPreferredLang(selectedLangCode);
  }, [selectedLangCode, setPreferredLang]);

  // Hydrate persisted Speak with AI voice conversation from the database.
  useEffect(() => {
    let cancelled = false;
    learningService
      .getGrowVoiceLog('speak')
      .then((log) => {
        if (cancelled || !log.messages?.length) return;
        const hydrated: ChatMessage[] = log.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          createdAt: m.createdAt ?? new Date().toISOString(),
        }));
        setMessages(hydrated);
        historyRef.current = hydrated.slice(-10).map((m) => ({ role: m.role, content: m.content }));
        const lastProf = [...hydrated].reverse().find((m) => m.role === 'professor');
        if (lastProf) setLastReply({ text: lastProf.content });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const persistMessages = useCallback((next: ChatMessage[]) => {
    void learningService
      .saveGrowVoiceLog(
        'speak',
        next.slice(-120).map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          createdAt: m.createdAt,
        })),
      )
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (showTranscript) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, liveTranscript, isThinking, showTranscript]);

  const clearAutoListenTimer = useCallback(() => {
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
  }, []);

  const stopAudioOutput = useCallback(() => {
    ttsSeqRef.current += 1;
    pendingAutoListenRef.current = false;
    clearAutoListenTimer();
    stopPlayback();
  }, [clearAutoListenTimer, stopPlayback]);

  const stopMicResources = useCallback(() => {
    if (speechRecSilenceTimerRef.current !== null) {
      window.clearTimeout(speechRecSilenceTimerRef.current);
      speechRecSilenceTimerRef.current = null;
    }
    if (speechRecRef.current) {
      const rec = speechRecRef.current;
      speechRecRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // already stopped
      }
    }
    if (chunkTimerRef.current !== null) {
      window.clearInterval(chunkTimerRef.current);
      chunkTimerRef.current = null;
    }
    if (rotateTimerRef.current !== null) {
      window.clearInterval(rotateTimerRef.current);
      rotateTimerRef.current = null;
    }
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    analyserRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => undefined);
    }
    audioCtxRef.current = null;
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    isRotatingRef.current = false;
    isRecordingRef.current = false;
    setIsRecording(false);
    setRecordingSeconds(0);
    setMicLevel(0);
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      turnGenRef.current += 1;
      clearAutoListenTimer();
      stopAudioOutput();
      stopMicResources();
    };
  }, [clearAutoListenTimer, stopAudioOutput, stopMicResources]);

  const speakText = useCallback(
    async (text: string, preloadedAudio?: string | null) => {
      if (!voiceEnabledRef.current) return false;
      const seq = ++ttsSeqRef.current;
      stopPlayback();
      if (!text.trim()) return false;

      const isEnglish = langCodeRef.current.startsWith('en');
      if (preloadedAudio && isEnglish) {
        enqueueAudio(preloadedAudio, text, true);
        return true;
      }

      if (isEnglish) {
        try {
          const res = await learningService.growTts(text);
          if (
            unmountedRef.current ||
            seq !== ttsSeqRef.current ||
            !isActiveRef.current ||
            !voiceEnabledRef.current
          ) {
            return false;
          }
          if (res.audioBase64) {
            enqueueAudio(res.audioBase64, text, true);
            return true;
          }
        } catch {
          // Fall back cleanly to browser speech synthesis
        }
      }

      if (!unmountedRef.current && seq === ttsSeqRef.current && isActiveRef.current && voiceEnabledRef.current) {
        void playBrowserTTS(text);
        return true;
      }
      return false;
    },
    [enqueueAudio, playBrowserTTS, stopPlayback],
  );

  const startMicLevelMonitor = useCallback((stream: MediaStream) => {
    try {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        const level = Math.min(100, Math.round((avg / 255) * 100 * 2.5));
        levelObservedRef.current = true;
        peakSinceChunkRef.current = Math.max(peakSinceChunkRef.current, level);
        if (level >= SILENCE_FLOOR) {
          loudReadingsRef.current += 1;
          if (loudReadingsRef.current >= MIN_SPEECH_READINGS) {
            speechDetectedInTurnRef.current = true;
          }
          quietSinceRef.current = null;
        } else if (quietSinceRef.current === null) {
          quietSinceRef.current = performance.now();
        }
        setMicLevel(level);
        animFrameRef.current = requestAnimationFrame(tick);
      };
      animFrameRef.current = requestAnimationFrame(tick);
    } catch {
      levelObservedRef.current = false;
    }
  }, []);

  const startRecordingRef = useRef<() => Promise<void>>(async () => undefined);
  const stopAndSendRef = useRef<() => void>(() => undefined);

  const enqueueChunkForTranscription = useCallback(
    (blob: Blob, seq: number, gen: number, peak: number, loudReadings: number, levelObserved: boolean) => {
      if (blob.size < MIN_CHUNK_BYTES) return;
      if (levelObserved && (peak < SILENCE_FLOOR || loudReadings < MIN_SPEECH_READINGS)) {
        return;
      }

      const task = learningService
        .transcribeSpeakChunk(blob)
        .then((res) => {
          if (unmountedRef.current || gen !== turnGenRef.current) return;
          if (!res.empty && res.transcript.trim()) {
            chunkTranscriptsRef.current.set(seq, res.transcript.trim());
            setLiveTranscript(joinOrderedChunks(chunkTranscriptsRef.current));
          }
        })
        .catch(() => {
          // A single failed chunk should not abort the rest of the spoken question.
        })
        .finally(() => {
          inFlightChunksRef.current.delete(task);
        });

      inFlightChunksRef.current.add(task);
    },
    [],
  );

  const startChunkRecorder = useCallback(
    (stream: MediaStream, gen: number, onChunkStop?: () => void) => {
      const mimeType = mimeTypeRef.current;
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 })
        : new MediaRecorder(stream);

      const parts: Blob[] = [];
      const seq = chunkSeqRef.current++;
      peakSinceChunkRef.current = 0;
      loudReadingsRef.current = 0;
      chunkStartedAtRef.current = performance.now();
      quietSinceRef.current = null;

      recorder.ondataavailable = (e: BlobEvent) => {
        if (e.data && e.data.size > 0) parts.push(e.data);
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(parts, { type: mime });
        const peak = peakSinceChunkRef.current;
        const loudReadings = loudReadingsRef.current;
        const levelObserved = levelObservedRef.current;
        peakSinceChunkRef.current = 0;
        loudReadingsRef.current = 0;

        if (gen === turnGenRef.current) {
          enqueueChunkForTranscription(blob, seq, gen, peak, loudReadings, levelObserved);
        }

        if (onChunkStop) {
          onChunkStop();
        } else if (!isStoppingRef.current && gen === turnGenRef.current && micStreamRef.current === stream) {
          isRotatingRef.current = false;
          startChunkRecorder(stream, gen);
        } else {
          isRotatingRef.current = false;
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
    },
    [enqueueChunkForTranscription],
  );

  const rotateChunk = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== 'recording' || isStoppingRef.current || isRotatingRef.current) {
      return;
    }
    isRotatingRef.current = true;
    recorder.stop();
  }, []);

  const scheduleAutoListen = useCallback(
    (delayMs = 300) => {
      clearAutoListenTimer();
      if (!handsFreeRef.current || !isActiveRef.current || manualMutePauseRef.current) return;
      pendingAutoListenRef.current = false;
      autoListenTimerRef.current = window.setTimeout(() => {
        autoListenTimerRef.current = null;
        if (
          !unmountedRef.current &&
          isActiveRef.current &&
          handsFreeRef.current &&
          !manualMutePauseRef.current &&
          !isRecordingRef.current &&
          !isThinkingRef.current &&
          !sendingRef.current
        ) {
          void startRecordingRef.current();
        }
      }, delayMs);
    },
    [clearAutoListenTimer],
  );

  const askAiWithText = useCallback(
    async (question: string) => {
      const clean = question.trim();
      if (!clean || sendingRef.current) return;
      sendingRef.current = true;
      manualMutePauseRef.current = false;
      clearAutoListenTimer();

      const nowIso = new Date().toISOString();
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'candidate',
        content: clean,
        createdAt: nowIso,
      };
      setMessages((prev) => {
        const next = [...prev, userMsg];
        persistMessages(next);
        return next;
      });
      setProcessingLabel('Thinking...');
      isThinkingRef.current = true;

      try {
        const res = await learningService.speakWithProfessorAsk(
          clean,
          historyRef.current,
          langBackendRef.current,
        );
        if (unmountedRef.current || !isActiveRef.current) return;

        const reply = res.replyText?.trim() || "I'm here — could you say that once more?";
        historyRef.current = [
          ...historyRef.current.slice(-10),
          { role: 'candidate', content: clean },
          { role: 'professor', content: reply },
        ];
        const aiMsg: ChatMessage = {
          id: `p-${Date.now()}`,
          role: 'professor',
          content: reply,
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => {
          const next = [...prev, aiMsg];
          persistMessages(next);
          return next;
        });
        setLastReply({ text: reply, audioBase64: res.audioBase64 });

        // CRITICAL: Clear thinking state BEFORE starting voice playback so the UI
        // shows "Speaking" immediately and hands-free auto-listen is never blocked!
        isThinkingRef.current = false;
        setProcessingLabel(null);
        sendingRef.current = false;

        if (voiceEnabledRef.current) {
          pendingAutoListenRef.current = handsFreeRef.current;
          const played = await speakText(reply, res.audioBase64);
          if (!played && handsFreeRef.current && isActiveRef.current) {
            scheduleAutoListen(350);
          }
        } else if (handsFreeRef.current) {
          scheduleAutoListen(450);
        }
      } catch (err) {
        isThinkingRef.current = false;
        setProcessingLabel(null);
        sendingRef.current = false;
        const msg = err instanceof LearningServiceError ? err.message : 'Could not get an answer right now.';
        showToast(msg, 'error');
        if (handsFreeRef.current && isActiveRef.current) {
          scheduleAutoListen(900);
        }
      }
    },
    [clearAutoListenTimer, persistMessages, scheduleAutoListen, showToast, speakText],
  );

  const startWhisperFallbackRecording = useCallback(
    async (gen: number) => {
      setCaptureMode('whisper');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: MIC_AUDIO_CONSTRAINTS });
      if (unmountedRef.current || !isActiveRef.current || gen !== turnGenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      micStreamRef.current = stream;
      mimeTypeRef.current = pickRecorderMimeType();
      setRecordingSeconds(0);
      isRecordingRef.current = true;
      setIsRecording(true);
      startMicLevelMonitor(stream);
      startChunkRecorder(stream, gen);

      rotateTimerRef.current = window.setInterval(() => {
        if (isStoppingRef.current || gen !== turnGenRef.current) return;
        const now = performance.now();
        const elapsedMs = now - chunkStartedAtRef.current;
        const quietMs = quietSinceRef.current !== null ? now - quietSinceRef.current : 0;

        if (
          handsFreeRef.current &&
          speechDetectedInTurnRef.current &&
          quietMs >= WHISPER_AUTO_SEND_MS &&
          elapsedMs >= MIN_CHUNK_MS
        ) {
          stopAndSendRef.current();
          return;
        }
        if ((elapsedMs >= MIN_CHUNK_MS && quietMs >= PAUSE_MS) || elapsedMs >= MAX_CHUNK_MS) {
          rotateChunk();
        }
      }, 200);

      chunkTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_VOICE_CLIP_SECONDS) stopAndSendRef.current();
          return next;
        });
      }, 1000);
    },
    [rotateChunk, startChunkRecorder, startMicLevelMonitor],
  );

  const startRecording = useCallback(async () => {
    if (!isActiveRef.current || isRecordingRef.current || isThinkingRef.current || sendingRef.current) {
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Microphone capture is not supported in this browser.', 'warning');
      return;
    }

    clearAutoListenTimer();
    stopAudioOutput();
    stopMicResources();
    manualMutePauseRef.current = false;

    const gen = ++turnGenRef.current;
    isStoppingRef.current = false;
    isRotatingRef.current = false;
    chunkSeqRef.current = 0;
    levelObservedRef.current = false;
    speechDetectedInTurnRef.current = false;
    chunkTranscriptsRef.current = new Map();
    inFlightChunksRef.current = new Set();
    speechRecFinalRef.current = '';
    speechRecInterimRef.current = '';
    setLiveTranscript('');

    // Prefer real-time browser SpeechRecognition for instant word-by-word ChatGPT-Voice feel!
    const SpeechRec = getSpeechRecognitionCtor();
    if (SpeechRec) {
      try {
        setCaptureMode('live');
        // Open audio stream solely for the reactive mic waveform bars (zero upload overhead)
        navigator.mediaDevices
          .getUserMedia({ audio: MIC_AUDIO_CONSTRAINTS })
          .then((stream) => {
            if (unmountedRef.current || !isActiveRef.current || gen !== turnGenRef.current) {
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            micStreamRef.current = stream;
            startMicLevelMonitor(stream);
          })
          .catch(() => undefined);

        const rec = new SpeechRec();
        rec.lang = langCodeRef.current;
        rec.interimResults = true;
        rec.continuous = true;

        rec.onresult = (event) => {
          if (unmountedRef.current || gen !== turnGenRef.current) return;
          let finalChunk = '';
          let interimChunk = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i];
            const text = result[0]?.transcript ?? '';
            if (result.isFinal) finalChunk += `${text} `;
            else interimChunk += text;
          }
          if (finalChunk.trim()) {
            speechRecFinalRef.current = `${speechRecFinalRef.current} ${finalChunk}`.trim();
          }
          speechRecInterimRef.current = interimChunk.trim();
          const assembled = `${speechRecFinalRef.current} ${speechRecInterimRef.current}`.trim();
          setLiveTranscript(assembled);

          // Natural turn detection: once user stops talking for 1.5s, send immediately to AI!
          if (speechRecSilenceTimerRef.current !== null) {
            window.clearTimeout(speechRecSilenceTimerRef.current);
            speechRecSilenceTimerRef.current = null;
          }
          if (handsFreeRef.current && assembled.length >= 2 && !sendingRef.current) {
            speechRecSilenceTimerRef.current = window.setTimeout(() => {
              if (gen === turnGenRef.current && !isStoppingRef.current) {
                stopAndSendRef.current();
              }
            }, SPEECH_REC_AUTO_SEND_MS);
          }
        };

        rec.onerror = (event) => {
          const code = event?.error;
          if (code === 'no-speech' && handsFreeRef.current && isActiveRef.current) {
            return;
          }
          if (code === 'aborted') return;
          if (code === 'not-allowed') {
            stopMicResources();
            manualMutePauseRef.current = true;
            showToast('Microphone access was blocked. Allow microphone permission to speak.', 'error');
            return;
          }
          // Fall back automatically to Whisper chunk recording on unexpected speech API errors
          if (gen === turnGenRef.current && !isStoppingRef.current) {
            stopMicResources();
            void startWhisperFallbackRecording(gen).catch(() => {
              stopMicResources();
            });
          }
        };

        rec.onend = () => {
          if (gen !== turnGenRef.current || isStoppingRef.current || unmountedRef.current) return;
          const assembled = `${speechRecFinalRef.current} ${speechRecInterimRef.current}`.trim();
          if (assembled && handsFreeRef.current && !sendingRef.current) {
            stopAndSendRef.current();
          } else if (handsFreeRef.current && isActiveRef.current && !manualMutePauseRef.current) {
            // Browser ended recognition on silence — restart seamlessly so listening never dies!
            stopMicResources();
            scheduleAutoListen(250);
          } else {
            stopMicResources();
          }
        };

        speechRecRef.current = rec;
        setRecordingSeconds(0);
        isRecordingRef.current = true;
        setIsRecording(true);
        chunkTimerRef.current = window.setInterval(() => {
          setRecordingSeconds((prev) => {
            const next = prev + 1;
            if (next >= MAX_VOICE_CLIP_SECONDS) stopAndSendRef.current();
            return next;
          });
        }, 1000);
        rec.start();
        return;
      } catch {
        stopMicResources();
        // Fall through cleanly to Whisper chunked capture
      }
    }

    try {
      await startWhisperFallbackRecording(gen);
    } catch {
      stopMicResources();
      manualMutePauseRef.current = true;
      showToast('Microphone permission denied or unavailable.', 'warning');
    }
  }, [
    clearAutoListenTimer,
    scheduleAutoListen,
    showToast,
    startMicLevelMonitor,
    startWhisperFallbackRecording,
    stopAudioOutput,
    stopMicResources,
  ]);

  startRecordingRef.current = startRecording;

  const cancelRecording = useCallback(() => {
    manualMutePauseRef.current = true;
    isStoppingRef.current = true;
    pendingAutoListenRef.current = false;
    clearAutoListenTimer();
    turnGenRef.current += 1;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      try {
        recorder.stop();
      } catch {
        // already stopped
      }
    }
    chunkTranscriptsRef.current = new Map();
    inFlightChunksRef.current = new Set();
    speechRecFinalRef.current = '';
    speechRecInterimRef.current = '';
    setLiveTranscript('');
    stopMicResources();
  }, [clearAutoListenTimer, stopMicResources]);

  const stopAndSend = useCallback(async () => {
    if (isStoppingRef.current) return;
    const gen = turnGenRef.current;
    isStoppingRef.current = true;

    // Fast path: live SpeechRecognition already transcribed every word!
    if (speechRecRef.current) {
      const assembled = `${speechRecFinalRef.current} ${speechRecInterimRef.current}`.trim();
      speechRecFinalRef.current = '';
      speechRecInterimRef.current = '';
      stopMicResources();
      setLiveTranscript('');
      isStoppingRef.current = false;

      if (!assembled) {
        if (handsFreeRef.current && isActiveRef.current) {
          scheduleAutoListen(250);
        } else {
          showToast('No speech detected. Tap Speak Now and talk clearly.', 'warning');
        }
        return;
      }

      await askAiWithText(assembled);
      return;
    }

    // Whisper chunked fallback path
    const recorder = mediaRecorderRef.current;
    if (chunkTimerRef.current !== null) {
      window.clearInterval(chunkTimerRef.current);
      chunkTimerRef.current = null;
    }
    if (rotateTimerRef.current !== null) {
      window.clearInterval(rotateTimerRef.current);
      rotateTimerRef.current = null;
    }
    if (recorder && recorder.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        const previousOnStop = recorder.onstop;
        recorder.onstop = (ev) => {
          if (previousOnStop) previousOnStop.call(recorder, ev);
          resolve();
        };
        try {
          recorder.stop();
        } catch {
          resolve();
        }
      });
    }

    stopMicResources();
    setProcessingLabel('Transcribing your voice...');
    isThinkingRef.current = true;
    try {
      if (inFlightChunksRef.current.size > 0) {
        await Promise.allSettled([...inFlightChunksRef.current]);
      }
      if (unmountedRef.current || !isActiveRef.current || gen !== turnGenRef.current) return;

      const fullTranscript = joinOrderedChunks(chunkTranscriptsRef.current);
      setLiveTranscript('');
      isThinkingRef.current = false;
      setProcessingLabel(null);
      isStoppingRef.current = false;

      if (!fullTranscript) {
        if (handsFreeRef.current && isActiveRef.current) {
          scheduleAutoListen(250);
        } else {
          showToast('No speech detected. Tap Speak Now and talk clearly.', 'warning');
        }
        return;
      }

      await askAiWithText(fullTranscript);
    } finally {
      isStoppingRef.current = false;
      if (sendingRef.current === false) {
        isThinkingRef.current = false;
        setProcessingLabel(null);
      }
    }
  }, [askAiWithText, scheduleAutoListen, showToast, stopMicResources]);

  stopAndSendRef.current = () => {
    void stopAndSend();
  };

  // Bulletproof continuous hands-free turn-taking:
  // As soon as Prof. Aria finishes speaking (isSpeaking transitions true → false),
  // automatically re-open the microphone so the candidate just keeps talking!
  useEffect(() => {
    const wasSpeaking = wasSpeakingRef.current;
    wasSpeakingRef.current = isSpeaking;
    if (
      wasSpeaking &&
      !isSpeaking &&
      pendingAutoListenRef.current &&
      isActive &&
      handsFree &&
      !manualMutePauseRef.current
    ) {
      scheduleAutoListen(280);
    }
  }, [isSpeaking, isActive, handsFree, scheduleAutoListen]);

  const handleToggleHandsFree = () => {
    setHandsFree((prev) => {
      const next = !prev;
      handsFreeRef.current = next;
      if (next && isActiveRef.current && !isSpeaking && !isRecordingRef.current && !isThinkingRef.current) {
        manualMutePauseRef.current = false;
        scheduleAutoListen(200);
      }
      return next;
    });
  };

  const handleActivate = async (starterPrompt?: string) => {
    setIsActivating(true);
    manualMutePauseRef.current = false;
    let micGranted = false;
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const probe = await navigator.mediaDevices.getUserMedia({ audio: MIC_AUDIO_CONSTRAINTS });
        probe.getTracks().forEach((t) => t.stop());
        micGranted = true;
      } catch {
        showToast('Microphone unavailable — you can still type to chat with AI.', 'info');
      }
    }

    setIsActive(true);
    isActiveRef.current = true;
    historyRef.current = [];
    setLiveTranscript('');

    try {
      if (starterPrompt) {
        setMessages([]);
        await askAiWithText(starterPrompt);
      } else {
        const greetingMsg: ChatMessage = {
          id: `p-greet-${Date.now()}`,
          role: 'professor',
          content: GREETING_TEXT,
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => {
          const next = [...prev, greetingMsg];
          persistMessages(next);
          return next;
        });
        setLastReply({ text: GREETING_TEXT });
        pendingAutoListenRef.current = micGranted && handsFreeRef.current;
        const played = await speakText(GREETING_TEXT);
        if (!played && micGranted && handsFreeRef.current && isActiveRef.current) {
          scheduleAutoListen(250);
        }
      }
    } finally {
      setIsActivating(false);
    }
  };

  const handleDeactivate = () => {
    cancelRecording();
    stopAudioOutput();
    setIsActive(false);
    isActiveRef.current = false;
    setProcessingLabel(null);
    isThinkingRef.current = false;
    sendingRef.current = false;
    setLiveTranscript('');
    setTypedInput('');
  };

  const handleClearTranscript = () => {
    setMessages([]);
    setLastReply(null);
    historyRef.current = [];
    void learningService.saveGrowVoiceLog('speak', []).catch(() => undefined);
  };

  const handleSendTyped = async () => {
    const text = typedInput.trim();
    if (!text || isThinking) return;
    setTypedInput('');
    if (isRecording) cancelRecording();
    stopAudioOutput();
    if (!isActive) {
      setIsActive(true);
      isActiveRef.current = true;
    }
    await askAiWithText(text);
  };

  const activeLevel = isRecording
    ? micLevel
    : isSpeaking
      ? Math.min(100, Math.round(playbackAmplitude * 130))
      : 0;

  return (
    <div className="mx-auto w-full max-w-[1360px] space-y-3 pb-24">
      {/* Compact Voice Studio Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 px-4 py-2 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--primary)]/10 px-2.5 py-1 text-xs font-semibold text-[var(--primary)]">
            <span
              className={`h-2 w-2 rounded-full ${
                isSpeaking
                  ? 'animate-pulse bg-[var(--primary)]'
                  : isRecording
                    ? 'animate-pulse bg-rose-500'
                    : isActive
                      ? 'bg-emerald-500'
                      : 'bg-[var(--textTertiary)]'
              }`}
            />
            {!isActive
              ? 'Voice Chat Idle'
              : isSpeaking
                ? 'Prof. Aria Speaking'
                : isRecording
                  ? 'Listening to you...'
                  : isThinking
                    ? 'Thinking...'
                    : 'Ready'}
          </span>

          <label className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 text-xs text-[var(--text)]">
            <Globe className="h-3.5 w-3.5 text-[var(--primary)]" />
            <select
              aria-label="Voice chat language"
              value={selectedLangCode}
              onChange={(e) => setSelectedLangCode(e.target.value)}
              className="max-w-[116px] truncate bg-transparent text-xs font-medium text-[var(--text)] focus:outline-none"
            >
              {VOICE_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </label>

          <Button
            type="button"
            variant={handsFree ? 'primary' : 'outline'}
            size="sm"
            onClick={handleToggleHandsFree}
            title="Hands-free mode automatically listens after each reply and sends when you pause"
            leftIcon={<Radio className={`h-3.5 w-3.5 ${handsFree && isActive ? 'animate-pulse' : ''}`} />}
          >
            {handsFree ? 'Hands-Free On' : 'Push to Talk'}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              if (voiceEnabled && isSpeaking) stopAudioOutput();
              setVoiceEnabled((prev) => !prev);
            }}
            leftIcon={voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          >
            {voiceEnabled ? 'Voice On' : 'Muted'}
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={showTranscript ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setShowTranscript((prev) => !prev)}
            leftIcon={<MessageSquare className="h-3.5 w-3.5" />}
          >
            Transcript{messages.length > 0 ? ` (${messages.length})` : ''}
          </Button>
          {isActive && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDeactivate}
              className="text-[var(--textSecondary)] hover:border-red-300 hover:bg-red-50 hover:text-[var(--error)]"
              leftIcon={<Power className="h-3.5 w-3.5" />}
            >
              End Chat
            </Button>
          )}
        </div>
      </div>

      {/* Main Split: Live Two-Way Voice Stage + Conversation Transcript */}
      <div className={`grid gap-4 ${showTranscript ? 'lg:grid-cols-12' : 'grid-cols-1'}`}>
        <section
          className={`flex flex-col items-center justify-between gap-3 rounded-3xl border border-[var(--primary)]/20 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.09),transparent_62%)] p-4 shadow-sm sm:p-5 ${
            showTranscript ? 'lg:col-span-7' : ''
          }`}
        >
          <div className="flex w-full max-w-[360px] flex-col items-center">
            <AIAvatar
              size="md"
              layout="stacked"
              interviewerName="Prof. Aria"
              roundLabel={`Speak with AI · ${selectedLanguage.backendName}`}
              isSpeaking={isSpeaking}
              isListening={isRecording}
              isThinking={isThinking || isActivating}
              amplitude={playbackAmplitude}
              playbackTelemetryRef={playbackTelemetryRef}
              statusLabel={
                !isActive
                  ? 'Ready to talk'
                  : isSpeaking
                    ? 'Speaking — interrupt anytime'
                    : isRecording
                      ? handsFree
                        ? 'Listening — speak naturally'
                        : `Listening · ${formatClipDuration(recordingSeconds)}`
                      : isThinking
                        ? processingLabel ?? 'Thinking...'
                        : handsFree
                          ? 'Auto-listening shortly...'
                          : 'Tap Speak Now to talk'
              }
              statusHint={
                !isActive
                  ? 'Natural real-time two-way AI voice chat'
                  : captureMode === 'live'
                    ? 'Live speech recognition active'
                    : 'Chunked Whisper transcription active'
              }
            />
          </div>

          {/* Live Reactive Audio Waveform */}
          <div className="flex h-8 items-center justify-center gap-1" aria-hidden="true">
            {Array.from({ length: WAVE_BARS }).map((_, idx) => {
              const centerDist = Math.abs(idx - (WAVE_BARS - 1) / 2) / ((WAVE_BARS - 1) / 2);
              const envelope = 1 - centerDist * 0.55;
              const base = isActive ? (isSpeaking || isRecording ? 14 : 9) : 6;
              const dynamic = activeLevel * envelope * (0.6 + ((idx * 17) % 10) / 25);
              const height = Math.min(32, Math.max(5, Math.round(base + dynamic * 0.24)));
              return (
                <span
                  key={idx}
                  className={`w-1.5 rounded-full transition-all duration-100 ${
                    isRecording
                      ? 'bg-rose-500'
                      : isSpeaking
                        ? 'bg-[var(--primary)]'
                        : isThinking
                          ? 'animate-pulse bg-amber-400'
                          : 'bg-[var(--border)]'
                  }`}
                  style={{ height: `${height}px` }}
                />
              );
            })}
          </div>

          {/* Instant word-by-word live transcript bubble while speaking */}
          {liveTranscript && (
            <div className="w-full max-w-lg rounded-xl border border-rose-300/60 bg-rose-50/70 px-4 py-2 text-center text-xs font-medium text-rose-800 shadow-xs dark:border-rose-700/50 dark:bg-rose-950/40 dark:text-rose-200">
              &ldquo;{liveTranscript}&rdquo;
            </div>
          )}

          {/* Primary Voice Controls */}
          {!isActive ? (
            <div className="flex w-full max-w-lg flex-col items-center gap-3">
              <Button
                size="lg"
                isLoading={isActivating}
                leftIcon={!isActivating ? <Mic className="h-4 w-4" /> : undefined}
                onClick={() => void handleActivate()}
                className="min-w-[230px] shadow-md"
              >
                Start Voice Conversation
              </Button>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isActivating}
                    onClick={() => void handleActivate(prompt)}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--textSecondary)] transition hover:border-[var(--primary)]/50 hover:bg-[var(--primary)]/8 hover:text-[var(--primary)]"
                  >
                    <Sparkles className="mr-1 inline h-3 w-3 text-[var(--primary)]" />
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : isRecording ? (
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Button variant="danger" size="md" leftIcon={<Send className="h-4 w-4" />} onClick={() => void stopAndSend()}>
                Send Now · {formatClipDuration(recordingSeconds)}
              </Button>
              <Button variant="outline" size="md" leftIcon={<X className="h-4 w-4" />} onClick={cancelRecording}>
                Pause Mic
              </Button>
            </div>
          ) : isThinking ? (
            <Button size="md" disabled leftIcon={<Loader2 className="h-4 w-4 animate-spin" />}>
              {processingLabel}
            </Button>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Button
                size="md"
                leftIcon={isSpeaking ? <Hand className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                onClick={() => void startRecording()}
              >
                {isSpeaking ? 'Interrupt & Speak' : 'Speak Now'}
              </Button>
              {isSpeaking ? (
                <Button variant="outline" size="md" leftIcon={<MicOff className="h-4 w-4" />} onClick={stopAudioOutput}>
                  Stop Voice
                </Button>
              ) : (
                lastReply && (
                  <Button
                    variant="outline"
                    size="md"
                    leftIcon={<Volume2 className="h-4 w-4" />}
                    onClick={() => void speakText(lastReply.text, lastReply.audioBase64)}
                  >
                    Replay
                  </Button>
                )
              )}
            </div>
          )}

          {/* Optional Seamless Text Input */}
          <div className="w-full max-w-lg">
            <div className="flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-sm focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--primary)]/15">
              <input
                type="text"
                value={typedInput}
                onChange={(e) => setTypedInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSendTyped();
                  }
                }}
                placeholder={`Prefer typing? Ask anything in ${selectedLanguage.backendName}...`}
                className="min-w-0 flex-1 bg-transparent px-2.5 py-1 text-sm text-[var(--text)] placeholder:text-[var(--textTertiary)] focus:outline-none"
              />
              <Button
                type="button"
                size="sm"
                disabled={isThinking || !typedInput.trim()}
                onClick={() => void handleSendTyped()}
                leftIcon={<Send className="h-3.5 w-3.5" />}
              >
                Send
              </Button>
            </div>
          </div>
        </section>

        {/* Live Two-Way Conversation Transcript */}
        {showTranscript && (
          <aside className="flex h-[min(520px,calc(100vh-220px))] min-h-[380px] flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-sm lg:col-span-5">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--background)]/70 px-5 py-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[var(--primary)]" />
                <h3 className="text-sm font-bold text-[var(--text)]">Live Conversation</h3>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-[var(--textSecondary)]">
                  {messages.length} {messages.length === 1 ? 'message' : 'messages'}
                </span>
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearTranscript}
                    className="rounded-md border border-[var(--border)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--textSecondary)] transition hover:border-red-300 hover:text-[var(--error)]"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="scrollbar-thin flex-1 space-y-3 overflow-y-auto p-4">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 py-12 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)]">
                    <Mic className="h-5 w-5" />
                  </span>
                  <p className="text-sm font-semibold text-[var(--text)]">Ready to chat</p>
                  <p className="max-w-xs text-xs text-[var(--textSecondary)]">
                    Click <strong>Start Voice Conversation</strong>, tap a starter prompt, or type below to start talking with Prof. Aria.
                  </p>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'candidate' ? 'items-end' : 'items-start'}`}
                  >
                    <div className="mb-1 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--textTertiary)]">
                      <span>{msg.role === 'professor' ? 'Prof. Aria' : 'You'}</span>
                      {msg.createdAt && <span className="font-normal">{formatTime(msg.createdAt)}</span>}
                    </div>
                    <div
                      className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                        msg.role === 'candidate'
                          ? 'rounded-tr-sm bg-[var(--primary)] text-white shadow-xs'
                          : 'rounded-tl-sm border border-[var(--border)] bg-[var(--background)] text-[var(--text)]'
                      }`}
                    >
                      {msg.role === 'professor' ? (
                        <RichText text={msg.content} />
                      ) : (
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      )}
                    </div>
                  </div>
                ))
              )}

              {liveTranscript && (
                <div className="flex flex-col items-end">
                  <span className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wide text-rose-500">
                    You · Speaking...
                  </span>
                  <div className="max-w-[92%] rounded-2xl rounded-tr-sm border border-dashed border-rose-300 bg-rose-50/70 px-3.5 py-2 text-sm italic text-rose-800 dark:border-rose-700/60 dark:bg-rose-950/35 dark:text-rose-200">
                    {liveTranscript}
                  </div>
                </div>
              )}

              {isThinking && (
                <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm border border-dashed border-[var(--primary)]/40 bg-[var(--primary)]/5 px-3.5 py-2.5 text-xs text-[var(--primary)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{processingLabel}</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
