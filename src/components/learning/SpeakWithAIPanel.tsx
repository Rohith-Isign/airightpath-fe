import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Power, Send, Volume2, VolumeX, X } from 'lucide-react';
import { AIAvatar } from '@/components/interview/AIAvatar';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { APP_CONFIG } from '@/config/app.config';
import { MIC_AUDIO_CONSTRAINTS } from '@/config/audio.config';
import { useAudioPlayback } from '@/hooks/useAudioPlayback';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { SpeakTurn } from '@/types/learning.types';

const GREETING_TEXT = "Hi! I'm Prof. Aria. Go ahead and ask me anything — I'm listening.";
const MIN_CHUNK_BYTES = 2000;
const SILENCE_FLOOR = 4;
const MIN_SPEECH_READINGS = 6;
const MIN_CHUNK_MS = 2000;
const PAUSE_MS = 700;
const MAX_CHUNK_MS = 5000;
const MAX_VOICE_CLIP_SECONDS = 90;

const formatClipDuration = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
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

export function SpeakWithAIPanel() {
  const { showToast } = useToast();
  const [isActive, setIsActive] = useState(false);
  const [isActivating, setIsActivating] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [processingLabel, setProcessingLabel] = useState<string | null>(null);
  const [lastReply, setLastReply] = useState<{ text: string; audioBase64?: string | null } | null>(null);

  const historyRef = useRef<SpeakTurn[]>([]);
  const micStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mimeTypeRef = useRef<string>('');
  const chunkTimerRef = useRef<number | null>(null);
  const rotateTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // Chunked Whisper STT tracking: stop-restart MediaRecorder emits self-contained WebM chunks.
  const isStoppingRef = useRef(false);
  const isRotatingRef = useRef(false);
  const turnGenRef = useRef(0);
  const chunkSeqRef = useRef(0);
  const chunkStartedAtRef = useRef(0);
  const quietSinceRef = useRef<number | null>(null);
  const peakSinceChunkRef = useRef(0);
  const loudReadingsRef = useRef(0);
  const levelObservedRef = useRef(false);
  const chunkTranscriptsRef = useRef<Map<number, string>>(new Map());
  const inFlightChunksRef = useRef<Set<Promise<void>>>(new Set());

  const ttsSeqRef = useRef(0);
  const autoListenAfterSpeakRef = useRef(false);
  const wasSpeakingRef = useRef(false);
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const unmountedRef = useRef(false);
  const isThinking = processingLabel !== null;

  const {
    isPlaying: isSpeaking,
    amplitude: playbackAmplitude,
    telemetryRef: playbackTelemetryRef,
    enqueueAudio,
    stopPlayback,
    playBrowserTTS,
  } = useAudioPlayback();

  const stopAudioOutput = useCallback(() => {
    ttsSeqRef.current += 1;
    autoListenAfterSpeakRef.current = false;
    stopPlayback();
  }, [stopPlayback]);

  const stopMicResources = useCallback(() => {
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
    setIsRecording(false);
    setRecordingSeconds(0);
    setMicLevel(0);
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      turnGenRef.current += 1;
      stopAudioOutput();
      stopMicResources();
    };
  }, [stopAudioOutput, stopMicResources]);

  const speakText = useCallback(
    async (text: string, preloadedAudio?: string | null) => {
      const seq = ++ttsSeqRef.current;
      stopPlayback();
      if (!text.trim()) return false;

      if (preloadedAudio) {
        enqueueAudio(preloadedAudio, text, true);
        return true;
      }

      try {
        const res = await learningService.growTts(text);
        if (unmountedRef.current || seq !== ttsSeqRef.current || !isActiveRef.current) return false;
        if (res.audioBase64) {
          enqueueAudio(res.audioBase64, text, true);
          return true;
        }
      } catch {
        // Fallback cleanly to browser speech synthesis if OpenAI TTS is unavailable
      }

      if (!unmountedRef.current && seq === ttsSeqRef.current && isActiveRef.current) {
        void playBrowserTTS(text);
        return true;
      }
      return false;
    },
    [enqueueAudio, playBrowserTTS, stopPlayback],
  );

  const enqueueChunkForTranscription = useCallback(
    (blob: Blob, seq: number, gen: number, peak: number, loudReadings: number, levelObserved: boolean) => {
      if (blob.size < MIN_CHUNK_BYTES) return;
      // Drop chunks that only contain quiet room noise; fail open if analyser produced no readings.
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
        const level = Math.min(100, Math.round((avg / 255) * 100 * 2.2));
        levelObservedRef.current = true;
        peakSinceChunkRef.current = Math.max(peakSinceChunkRef.current, level);
        if (level >= SILENCE_FLOOR) {
          loudReadingsRef.current += 1;
          quietSinceRef.current = null;
        } else if (quietSinceRef.current === null) {
          quietSinceRef.current = performance.now();
        }
        setMicLevel(level);
        animFrameRef.current = requestAnimationFrame(tick);
      };
      animFrameRef.current = requestAnimationFrame(tick);
    } catch {
      // Fail open when AudioContext cannot start
      levelObservedRef.current = false;
    }
  }, []);

  const stopAndSendRef = useRef<() => void>(() => undefined);

  const startRecording = useCallback(async () => {
    if (!isActiveRef.current || isRecording || isThinking) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Microphone capture is not supported in this browser.', 'warning');
      return;
    }

    stopAudioOutput();
    stopMicResources();

    const gen = ++turnGenRef.current;
    isStoppingRef.current = false;
    isRotatingRef.current = false;
    chunkSeqRef.current = 0;
    levelObservedRef.current = false;
    chunkTranscriptsRef.current = new Map();
    inFlightChunksRef.current = new Set();
    setLiveTranscript('');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: MIC_AUDIO_CONSTRAINTS });
      if (unmountedRef.current || !isActiveRef.current || gen !== turnGenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      micStreamRef.current = stream;
      mimeTypeRef.current = pickRecorderMimeType();
      setRecordingSeconds(0);
      setIsRecording(true);
      startMicLevelMonitor(stream);
      startChunkRecorder(stream, gen);

      // Cut chunks cleanly on pauses (>= 700ms quiet after 2s) or every 5s max so Whisper transcribes live.
      rotateTimerRef.current = window.setInterval(() => {
        if (isStoppingRef.current || gen !== turnGenRef.current) return;
        const now = performance.now();
        const elapsedMs = now - chunkStartedAtRef.current;
        const quietMs = quietSinceRef.current !== null ? now - quietSinceRef.current : 0;
        if ((elapsedMs >= MIN_CHUNK_MS && quietMs >= PAUSE_MS) || elapsedMs >= MAX_CHUNK_MS) {
          rotateChunk();
        }
      }, 200);

      chunkTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_VOICE_CLIP_SECONDS) {
            stopAndSendRef.current();
          }
          return next;
        });
      }, 1000);
    } catch {
      stopMicResources();
      showToast('Microphone permission denied or unavailable.', 'warning');
    }
  }, [isRecording, isThinking, rotateChunk, showToast, startChunkRecorder, startMicLevelMonitor, stopAudioOutput, stopMicResources]);

  const cancelRecording = useCallback(() => {
    isStoppingRef.current = true;
    turnGenRef.current += 1;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      try {
        recorder.stop();
      } catch {
        // Already stopped
      }
    }
    chunkTranscriptsRef.current = new Map();
    inFlightChunksRef.current = new Set();
    setLiveTranscript('');
    stopMicResources();
  }, [stopMicResources]);

  const stopAndSend = useCallback(async () => {
    if (isStoppingRef.current) return;
    const gen = turnGenRef.current;
    const recorder = mediaRecorderRef.current;
    isStoppingRef.current = true;

    if (chunkTimerRef.current !== null) {
      window.clearInterval(chunkTimerRef.current);
      chunkTimerRef.current = null;
    }
    if (rotateTimerRef.current !== null) {
      window.clearInterval(rotateTimerRef.current);
      rotateTimerRef.current = null;
    }

    // Flush the active tail chunk so the last spoken words are included before calling OpenAI.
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

    setProcessingLabel('Converting audio chunks...');
    try {
      if (inFlightChunksRef.current.size > 0) {
        await Promise.allSettled([...inFlightChunksRef.current]);
      }
      if (unmountedRef.current || !isActiveRef.current || gen !== turnGenRef.current) return;

      const fullTranscript = joinOrderedChunks(chunkTranscriptsRef.current);
      if (!fullTranscript) {
        showToast('No speech detected. Tap Ask Question and speak clearly.', 'warning');
        return;
      }

      setLiveTranscript(fullTranscript);
      setProcessingLabel('Getting answer...');
      const res = await learningService.speakWithProfessorAsk(fullTranscript, historyRef.current);
      if (unmountedRef.current || !isActiveRef.current || gen !== turnGenRef.current) return;

      historyRef.current = [
        ...historyRef.current.slice(-8),
        { role: 'candidate', content: fullTranscript },
        { role: 'professor', content: res.replyText },
      ];
      setLastReply({ text: res.replyText, audioBase64: res.audioBase64 });
      setLiveTranscript('');
      void speakText(res.replyText, res.audioBase64);
    } catch (err) {
      const msg = err instanceof LearningServiceError ? err.message : 'Could not get an answer right now.';
      showToast(msg, 'error');
    } finally {
      isStoppingRef.current = false;
      setProcessingLabel(null);
    }
  }, [showToast, speakText, stopMicResources]);

  stopAndSendRef.current = () => {
    void stopAndSend();
  };

  // Start listening automatically right after the initial activation greeting finishes.
  useEffect(() => {
    const wasSpeaking = wasSpeakingRef.current;
    wasSpeakingRef.current = isSpeaking;
    if (
      wasSpeaking &&
      !isSpeaking &&
      autoListenAfterSpeakRef.current &&
      isActive &&
      !isRecording &&
      !isThinking
    ) {
      autoListenAfterSpeakRef.current = false;
      void startRecording();
    }
  }, [isActive, isRecording, isSpeaking, isThinking, startRecording]);

  const handleActivate = async () => {
    setIsActivating(true);
    let micGranted = false;
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const probe = await navigator.mediaDevices.getUserMedia({ audio: MIC_AUDIO_CONSTRAINTS });
        probe.getTracks().forEach((t) => t.stop());
        micGranted = true;
      } catch {
        showToast('Allow microphone access to ask questions by voice.', 'warning');
      }
    }

    setIsActive(true);
    isActiveRef.current = true;
    historyRef.current = [];
    setLiveTranscript('');
    setLastReply({ text: GREETING_TEXT });
    autoListenAfterSpeakRef.current = micGranted;
    try {
      const played = await speakText(GREETING_TEXT);
      if (!played && micGranted && isActiveRef.current) {
        autoListenAfterSpeakRef.current = false;
        void startRecording();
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
    setLiveTranscript('');
    setLastReply(null);
    historyRef.current = [];
  };

  return (
    <div className="flex min-h-[60vh] items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-10 shadow-sm sm:px-6">
      <div className="flex w-full max-w-xl flex-col items-center gap-6 rounded-2xl border border-[var(--border)] bg-[var(--surfaceHover)]/50 p-6 sm:p-8">
        <div className="w-full max-w-[440px]">
          <AIAvatar
            size="lg"
            layout="stacked"
            interviewerName="Prof. Aria"
            roundLabel="Speak with AI"
            isSpeaking={isSpeaking}
            isListening={isRecording}
            isThinking={isThinking || isActivating}
            amplitude={playbackAmplitude}
            playbackTelemetryRef={playbackTelemetryRef}
            statusLabel={
              !isActive
                ? 'Ready to activate'
                : isSpeaking
                  ? 'Speaking'
                  : isRecording
                    ? 'Listening...'
                    : isThinking
                      ? processingLabel ?? 'Thinking...'
                      : 'Active'
            }
            statusHint={
              !isActive
                ? 'Click Activate to start speaking with Prof. Aria'
                : isRecording
                  ? 'Voice is transcribed in chunks as you speak'
                  : 'Real-time voice conversation'
            }
          />
        </div>

        {!isActive ? (
          <Button
            size="lg"
            isLoading={isActivating}
            leftIcon={!isActivating ? <Mic className="h-4 w-4" /> : undefined}
            onClick={() => void handleActivate()}
            className="min-w-[180px]"
          >
            Activate
          </Button>
        ) : isRecording ? (
          <div className="flex w-full flex-col items-center gap-3">
            <div className="flex items-center gap-2.5 rounded-full border border-rose-300/70 bg-rose-50 px-3.5 py-1 text-xs font-medium text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
              <span>Listening · {formatClipDuration(recordingSeconds)}</span>
              <span className="h-1.5 w-16 overflow-hidden rounded-full bg-rose-200 dark:bg-rose-900">
                <span
                  className="block h-full rounded-full bg-rose-500 transition-[width] duration-75"
                  style={{ width: `${Math.max(8, micLevel)}%` }}
                />
              </span>
            </div>
            {liveTranscript && (
              <p className="max-w-md rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-center text-xs text-[var(--textSecondary)]">
                “{liveTranscript}”
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Button variant="danger" size="md" leftIcon={<Send className="h-4 w-4" />} onClick={() => void stopAndSend()}>
                Stop &amp; Send
              </Button>
              <Button variant="outline" size="md" leftIcon={<X className="h-4 w-4" />} onClick={cancelRecording}>
                Cancel
              </Button>
            </div>
          </div>
        ) : isThinking ? (
          <div className="flex flex-col items-center gap-2.5">
            {liveTranscript && (
              <p className="max-w-md rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-center text-xs text-[var(--textSecondary)]">
                “{liveTranscript}”
              </p>
            )}
            <Button size="md" disabled leftIcon={<Loader2 className="h-4 w-4 animate-spin" />}>
              {processingLabel}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button size="md" leftIcon={<Mic className="h-4 w-4" />} onClick={() => void startRecording()}>
              {isSpeaking ? 'Stop & Speak' : 'Ask Question'}
            </Button>
            {isSpeaking ? (
              <Button variant="outline" size="md" leftIcon={<VolumeX className="h-4 w-4" />} onClick={stopAudioOutput}>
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
                  Hear Again
                </Button>
              )
            )}
            <Button variant="outline" size="md" leftIcon={<Power className="h-4 w-4" />} onClick={handleDeactivate}>
              Deactivate
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
