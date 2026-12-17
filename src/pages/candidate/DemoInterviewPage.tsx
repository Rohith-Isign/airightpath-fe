import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  LogOut,
  Mic,
  Monitor,
  MonitorUp,
  RotateCcw,
  Send,
  Shield,
  SkipForward,
  Smartphone,
  Sparkles,
  Square,
  Timer,
  User,
  Video,
  VideoOff,
  Volume2,
  Wifi,
} from 'lucide-react';
import { AIAvatar } from '@/components/interview/AIAvatar';
import { CodingEditor } from '@/components/interview/CodingEditor';
import { DemoCoachSpotlight, type CoachTarget } from '@/components/interview/DemoCoachSpotlight';
import { DemoTourOverlay, type DemoTourStep } from '@/components/interview/DemoTourOverlay';
import { buildProctoringRules } from '@/components/interview/interview-rules';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { APP_CONFIG } from '@/config/app.config';
import { MIC_AUDIO_CONSTRAINTS } from '@/config/audio.config';
import { PROCTORING_CONFIG } from '@/config/proctoring.config';
import { ROUTES } from '@/config/routes';
import { STRINGS } from '@/constants/strings';
import { useAudioPlayback } from '@/hooks/useAudioPlayback';
import { useElapsed } from '@/hooks/useElapsed';
import { reviewEditLimit } from '@/hooks/useVoiceInterview';
import {
  interviewService,
  type DemoQuestion,
  type DemoScriptResponse,
} from '@/services/interview.service';
import type { ConversationEntry, InterviewRound, InterviewSchedule } from '@/types/interview.types';
import { INTERVIEW_ROUND_LABELS } from '@/types/interview.types';
import { formatTimer } from '@/utils/format.utils';

type DemoPhase = 'loading' | 'ready' | 'recording' | 'processing' | 'reviewing' | 'completed';

interface DemoLocationState {
  interview?: InterviewSchedule;
  round?: InterviewRound;
  from?: 'list' | 'pre-start';
}

interface ReviewDraft {
  original: string;
  text: string;
  editing: boolean;
  secondsLeft: number;
  rerecordUsed: boolean;
}

const FALLBACK_SCRIPTS: Record<InterviewRound, DemoScriptResponse> = {
  L2_TECHNICAL: {
    round: 'L2_TECHNICAL',
    roundLabel: INTERVIEW_ROUND_LABELS.L2_TECHNICAL,
    interviewerName: 'Sarah',
    questions: [
      {
        index: 0,
        tag: 'THEORY',
        isCoding: false,
        text:
          'Welcome to the L2 Technical demo interview. Nothing here is scored or recorded. ' +
          "Let's test your speaker and microphone: in two or three sentences, tell me which " +
          'programming language or technology you are most comfortable with and why.',
        audioBase64: null,
      },
      {
        index: 1,
        tag: 'CODING',
        isCoding: true,
        text:
          'Great, your voice came through! In your L2 interview, coding questions open the Coding Notepad ' +
          'below. Try typing a short function or pseudocode to reverse a string, optionally explain your ' +
          'approach out loud, and press Submit.',
        audioBase64: null,
      },
    ],
  },
  L3_ADVANCED_TECHNICAL: {
    round: 'L3_ADVANCED_TECHNICAL',
    roundLabel: INTERVIEW_ROUND_LABELS.L3_ADVANCED_TECHNICAL,
    interviewerName: 'Sarah',
    questions: [
      {
        index: 0,
        tag: 'THEORY',
        isCoding: false,
        text:
          'Welcome to the L3 Advanced Technical demo interview. Nothing here is scored or recorded. ' +
          "Let's test your speaker and microphone: in two or three sentences, describe a technically " +
          'difficult problem you solved and the trade-offs you weighed.',
        audioBase64: null,
      },
      {
        index: 1,
        tag: 'CODING',
        isCoding: true,
        text:
          'Thank you! The L3 round goes deeper than L2, with expert-level and coding questions based on the job. ' +
          'Try typing a short function or pseudocode to detect a cycle in a linked list, optionally explain ' +
          'your approach out loud, and press Submit.',
        audioBase64: null,
      },
    ],
  },
  L4_MANAGERIAL: {
    round: 'L4_MANAGERIAL',
    roundLabel: INTERVIEW_ROUND_LABELS.L4_MANAGERIAL,
    interviewerName: 'Sarah',
    questions: [
      {
        index: 0,
        tag: 'NON-TECH',
        isCoding: false,
        text:
          'Welcome to the L4 Managerial demo interview. Nothing here is scored or recorded. ' +
          "Let's check your speaker and microphone: in two or three sentences, tell me about " +
          'a recent project or achievement you enjoyed working on.',
        audioBase64: null,
      },
      {
        index: 1,
        tag: 'NON-TECH',
        isCoding: false,
        text:
          'Thank you! In the L4 round, questions focus on real situations using the STAR format — ' +
          'Situation, Task, Action, and Result. For practice, briefly share one challenge you faced in ' +
          'a team and how you handled it.',
        audioBase64: null,
      },
    ],
  },
};

const DEMO_REVIEW_SECONDS = 15;

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export function DemoInterviewPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();

  const navState = (location.state as DemoLocationState | null) ?? null;
  const interview = navState?.interview;
  const roundParam = searchParams.get('round');
  const effectiveRound: InterviewRound =
    interview?.round ??
    navState?.round ??
    (roundParam === 'L3_ADVANCED_TECHNICAL' || roundParam === 'L4_MANAGERIAL' ? roundParam : 'L2_TECHNICAL');
  // Both technical rounds run the coding notepad; only the managerial round does not.
  const isL2 = effectiveRound !== 'L4_MANAGERIAL';

  // Script & conversation state
  const [script, setScript] = useState<DemoScriptResponse | null>(null);
  const [phase, setPhase] = useState<DemoPhase>('loading');
  const [questionIndex, setQuestionIndex] = useState(0);
  const [conversation, setConversation] = useState<ConversationEntry[]>([]);
  const [codeContent, setCodeContent] = useState('');
  const [showRules, setShowRules] = useState(false);

  // Walkthrough tour (optional on-demand via "UI Guide" button) + live contextual tips
  const [tourOpen, setTourOpen] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);
  const [showCoachTips, setShowCoachTips] = useState(true);
  const hasPlayedInitialRef = useRef(false);

  // Diagnostics shown on completion
  const [audioPlayed, setAudioPlayed] = useState(false);
  const [usedFallbackTts, setUsedFallbackTts] = useState(false);
  const [transcribedWords, setTranscribedWords] = useState(0);
  const [sawLowVoice, setSawLowVoice] = useState(false);
  const [sawEmptyTranscript, setSawEmptyTranscript] = useState(false);
  const [foreignLangDetected, setForeignLangDetected] = useState<string | null>(null);
  const [codingTested, setCodingTested] = useState(false);

  // Playback & elapsed timer
  const {
    isPlaying: isAudioPlaying,
    amplitude: audioAmplitude,
    enqueueAudio,
    stopPlayback,
    playBrowserTTS,
  } = useAudioPlayback();
  const { elapsedSeconds, startAt: startElapsedAt } = useElapsed();

  // Mic recording & audio meter (isolated from useAudioStreaming so zero WS/scheduleId needed)
  const [audioLevel, setAudioLevel] = useState(0);
  const [lowVoice, setLowVoice] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [review, setReview] = useState<ReviewDraft | null>(null);
  const [rerecordUsedForQuestion, setRerecordUsedForQuestion] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const micStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lowVoiceStateRef = useRef({ startedAt: 0, peak: 0, lowRuns: 0 });
  const recordTimerRef = useRef<number | null>(null);

  // Local-only camera preview (never recorded or uploaded)
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraDenied, setCameraDenied] = useState(false);

  const chatContainerRef = useRef<HTMLDivElement>(null);
  const codingSectionRef = useRef<HTMLDivElement>(null);

  const currentQuestion: DemoQuestion | undefined = script?.questions[questionIndex];
  const isCodingStep = Boolean(currentQuestion?.isCoding);

  const tourSteps = useMemo<DemoTourStep[]>(() => {
    const t = STRINGS.demoInterview.tour.steps;
    const steps: DemoTourStep[] = [
      { id: 'welcome', title: t.welcomeTitle, body: t.welcomeBody },
      { id: 'top-bar', targetId: 'top-bar', title: t.topBarTitle, body: t.topBarBody },
      { id: 'avatar', targetId: 'avatar', title: t.avatarTitle, body: t.avatarBody },
      { id: 'chat', targetId: 'chat', title: t.chatTitle, body: t.chatBody },
      { id: 'controls', targetId: 'controls', title: t.controlsTitle, body: t.controlsBody },
      { id: 'review', targetId: 'controls', title: t.reviewTitle, body: t.reviewBody },
      isL2
        ? { id: 'coding', targetId: 'coding', title: t.codingTitle, body: t.codingBody }
        : { id: 'behavioral', targetId: 'chat', title: t.behavioralTitle, body: t.behavioralBody },
      { id: 'sidebar', targetId: 'sidebar', title: t.sidebarTitle, body: t.sidebarBody },
    ];
    return steps;
  }, [isL2]);

  const activeTourStep = tourOpen ? tourSteps[tourIndex] : undefined;
  const showCodingEditor =
    (isCodingStep && phase !== 'completed') || (isL2 && activeTourStep?.id === 'coding');

  const coachTarget = useMemo<CoachTarget | null>(() => {
    const c = STRINGS.demoInterview.coach;
    if (phase === 'ready' && isAudioPlaying) {
      return {
        targetId: 'avatar',
        title: c.listeningTitle,
        body: c.listeningBody,
        accent: 'indigo',
      };
    }
    if (phase === 'ready' && !isAudioPlaying) {
      if (isCodingStep) {
        return codeContent.trim()
          ? {
              targetId: 'coding-submit',
              title: c.readyCodingSubmitTitle,
              body: c.readyCodingSubmitBody,
              accent: 'primary',
            }
          : {
              targetId: 'coding-editor',
              title: c.readyCodingTitle,
              body: c.readyCodingBody,
              accent: 'primary',
            };
      }
      return {
        targetId: 'start-btn',
        title: c.readyVoiceTitle,
        body: c.readyVoiceBody,
        accent: 'primary',
      };
    }
    if (phase === 'recording') {
      return {
        targetId: 'recording-area',
        title: c.recordingTitle,
        body: c.recordingBody,
        accent: 'rose',
      };
    }
    if (phase === 'processing') {
      return {
        targetId: 'processing-box',
        title: c.processingTitle,
        body: c.processingBody,
        accent: 'primary',
      };
    }
    if (phase === 'reviewing') {
      if (review?.editing) {
        return {
          targetId: 'review-box',
          title: c.reviewEditTitle,
          body: c.reviewEditBody,
          accent: 'primary',
        };
      }
      return {
        targetId: 'review-box',
        title: c.reviewTitle,
        body: c.reviewBody,
        accent: 'primary',
      };
    }
    return null;
  }, [phase, isAudioPlaying, isCodingStep, codeContent, review?.editing]);

  const playQuestionAudio = useCallback(
    (q: DemoQuestion) => {
      stopPlayback();
      setAudioPlayed(true);
      if (q.audioBase64) {
        enqueueAudio(q.audioBase64, q.text, true);
      } else {
        setUsedFallbackTts(true);
        void playBrowserTTS(q.text);
      }
    },
    [stopPlayback, enqueueAudio, playBrowserTTS],
  );

  // Fetch demo script
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let resolved: DemoScriptResponse = FALLBACK_SCRIPTS[effectiveRound];
      try {
        const res = await interviewService.getDemoScript(effectiveRound);
        if (!cancelled && res.data?.questions?.length) {
          resolved = res.data;
        }
      } catch {
        if (!cancelled) {
          showToast(STRINGS.demoInterview.fallbackLoadNotice, 'info');
        }
      }
      if (cancelled) return;
      setScript(resolved);
      const firstQ = resolved.questions[0];
      if (firstQ) {
        setConversation([
          {
            role: 'interviewer',
            content: firstQ.text,
            timestamp: new Date().toISOString(),
            isCodingQuestion: firstQ.isCoding,
          },
        ]);
      }
      setPhase('ready');
      startElapsedAt(Date.now());
    })();

    return () => {
      cancelled = true;
    };
  }, [effectiveRound, showToast, startElapsedAt]);

  // Open local-only camera preview if enabled/allowed (never uploaded)
  useEffect(() => {
    let cancelled = false;
    const cameraWanted =
      PROCTORING_CONFIG.camera.required ||
      PROCTORING_CONFIG.recording.camera.required ||
      PROCTORING_CONFIG.eyeDetection.enabled;
    if (!cameraWanted) return;

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: PROCTORING_CONFIG.recording.camera.width },
            height: { ideal: PROCTORING_CONFIG.recording.camera.height },
            frameRate: { ideal: PROCTORING_CONFIG.recording.camera.frameRate },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        cameraStreamRef.current = stream;
        setCameraReady(true);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      } catch {
        if (!cancelled) setCameraDenied(true);
      }
    })();

    return () => {
      cancelled = true;
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    };
  }, []);

  // Re-attach video preview stream when ref mounts
  useEffect(() => {
    if (videoRef.current && cameraStreamRef.current && videoRef.current.srcObject !== cameraStreamRef.current) {
      videoRef.current.srcObject = cameraStreamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  });

  // Play Question 1 TTS automatically once the tour finishes for the first time
  useEffect(() => {
    if (!tourOpen && !hasPlayedInitialRef.current && phase === 'ready' && currentQuestion) {
      hasPlayedInitialRef.current = true;
      playQuestionAudio(currentQuestion);
    }
  }, [tourOpen, phase, currentQuestion, playQuestionAudio]);

  // Scroll chat to newest entry
  useEffect(() => {
    const chat = chatContainerRef.current;
    if (chat) chat.scrollTop = chat.scrollHeight;
  }, [conversation, phase]);

  // Bring coding editor into view when it appears
  useEffect(() => {
    if (!showCodingEditor) return;
    const id = window.setTimeout(() => {
      const chat = chatContainerRef.current;
      const coding = codingSectionRef.current;
      if (chat && coding) {
        chat.scrollTo({ top: Math.max(0, coding.offsetTop - 160), behavior: 'smooth' });
      }
    }, 150);
    return () => window.clearTimeout(id);
  }, [showCodingEditor, questionIndex]);

  // Cleanup all mic/audio resources
  const stopMicAndMeter = useCallback(() => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    mediaRecorderRef.current = null;
    setAudioLevel(0);
    setLowVoice(false);
    lowVoiceStateRef.current = { startedAt: 0, peak: 0, lowRuns: 0 };
  }, []);

  useEffect(() => {
    return () => {
      stopMicAndMeter();
      stopPlayback();
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    };
  }, [stopMicAndMeter, stopPlayback]);

  const startMicLevelMonitoring = useCallback((stream: MediaStream) => {
    try {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
        const normalized = Math.min(100, Math.round((avg / 255) * 100 * 2));
        setAudioLevel(normalized);

        const binHz = ctx.sampleRate / analyser.fftSize;
        const lo = Math.max(1, Math.floor(300 / binHz));
        const hi = Math.min(dataArray.length - 1, Math.ceil(3400 / binHz));
        let band = 0;
        for (let i = lo; i <= hi; i++) band += dataArray[i];
        const speechLevel = Math.min(100, Math.round((band / (hi - lo + 1) / 255) * 100 * 2));

        const win = lowVoiceStateRef.current;
        const now = performance.now();
        if (win.startedAt === 0) win.startedAt = now;
        win.peak = Math.max(win.peak, speechLevel);
        if (now - win.startedAt >= 2500) {
          if (win.peak >= 12) {
            win.lowRuns = 0;
            setLowVoice(false);
          } else if (win.peak >= 2) {
            win.lowRuns += 1;
            if (win.lowRuns >= 2) {
              setLowVoice(true);
              setSawLowVoice(true);
            }
          }
          win.startedAt = now;
          win.peak = 0;
        }
        animFrameRef.current = requestAnimationFrame(tick);
      };
      animFrameRef.current = requestAnimationFrame(tick);
    } catch {
      // Best-effort meter
    }
  }, []);

  const handleStartAnswering = async (bypassPhaseCheck = false) => {
    if ((!bypassPhaseCheck && phase !== 'ready') || isAudioPlaying) return;
    setMicError(null);
    stopMicAndMeter();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: MIC_AUDIO_CONSTRAINTS });
      micStreamRef.current = stream;
      recordedChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported(APP_CONFIG.AUDIO_CHUNK_MIME_TYPE)
        ? APP_CONFIG.AUDIO_CHUNK_MIME_TYPE
        : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
      recorder.ondataavailable = (e: BlobEvent) => {
        if (e.data && e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      recorder.start(500);
      mediaRecorderRef.current = recorder;
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
      }, 1000);
      startMicLevelMonitoring(stream);
      setPhase('recording');
    } catch {
      setMicError(STRINGS.preStart.blockers.micBlocked);
      showToast(STRINGS.preStart.blockers.micBlocked, 'warning');
    }
  };

  const commitAnswerAndAdvance = useCallback(
    (spokenText: string, submittedCode?: string) => {
      const cleanedSpoken = spokenText.trim();
      const cleanedCode = submittedCode?.trim() ?? '';
      if (!cleanedSpoken && !cleanedCode) return;

      if (cleanedSpoken) {
        const words = cleanedSpoken.split(/\s+/).filter(Boolean).length;
        setTranscribedWords((prev) => prev + words);
      }
      if (cleanedCode) {
        setCodingTested(true);
      }

      setConversation((prev) => [
        ...prev,
        {
          role: 'candidate',
          content:
            cleanedSpoken ||
            (cleanedCode ? '(Submitted solution from the Coding Notepad)' : ''),
          timestamp: new Date().toISOString(),
          codeContent: cleanedCode || undefined,
        },
      ]);

      setReview(null);
      setRerecordUsedForQuestion(false);
      setCodeContent('');

      const nextIndex = questionIndex + 1;
      const nextQuestion = script?.questions[nextIndex];
      if (!nextQuestion) {
        setPhase('completed');
        return;
      }

      setQuestionIndex(nextIndex);
      setPhase('ready');
      setConversation((prev) => [
        ...prev,
        {
          role: 'interviewer',
          content: nextQuestion.text,
          timestamp: new Date().toISOString(),
          isCodingQuestion: nextQuestion.isCoding,
        },
      ]);
      playQuestionAudio(nextQuestion);
    },
    [questionIndex, script, playQuestionAudio],
  );

  const handleStopAndSubmit = async () => {
    const recorder = mediaRecorderRef.current;
    const codeSnapshot = isCodingStep ? codeContent : '';

    if (phase !== 'recording' || !recorder) {
      if (isCodingStep && codeSnapshot.trim()) {
        commitAnswerAndAdvance('', codeSnapshot);
      }
      return;
    }

    setPhase('processing');
    const audioBlob = await new Promise<Blob>((resolve) => {
      const finish = () => {
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        stopMicAndMeter();
        resolve(blob);
      };
      if (recorder.state !== 'inactive') {
        recorder.onstop = finish;
        recorder.stop();
      } else {
        finish();
      }
    });

    try {
      const res = await interviewService.transcribeDemoAudio(audioBlob);
      const data = res.data;
      if (data.foreignLanguage) {
        setForeignLangDetected(data.foreignLanguage);
      }
      if (data.empty || !data.transcript.trim()) {
        setSawEmptyTranscript(true);
        if (isCodingStep && codeSnapshot.trim()) {
          commitAnswerAndAdvance('', codeSnapshot);
          return;
        }
        setReview({
          original: '',
          text: '',
          editing: true,
          secondsLeft: APP_CONFIG.INTERVIEW_REVIEW_EDIT_SECONDS,
          rerecordUsed: rerecordUsedForQuestion,
        });
        setPhase('reviewing');
        return;
      }

      setReview({
        original: data.transcript,
        text: data.transcript,
        editing: false,
        secondsLeft: DEMO_REVIEW_SECONDS,
        rerecordUsed: rerecordUsedForQuestion,
      });
      setPhase('reviewing');
    } catch {
      // Fallback gracefully if transcription service is offline so demo never gets stuck
      const fallbackText = isCodingStep && codeSnapshot.trim()
        ? ''
        : '(Practice voice clip recorded — speech transcription preview unavailable offline)';
      if (isCodingStep && codeSnapshot.trim()) {
        commitAnswerAndAdvance('', codeSnapshot);
        return;
      }
      setReview({
        original: fallbackText,
        text: fallbackText,
        editing: false,
        secondsLeft: DEMO_REVIEW_SECONDS,
        rerecordUsed: rerecordUsedForQuestion,
      });
      setPhase('reviewing');
    }
  };

  // Auto-send countdown during the 5-second Answer Review bar
  const isReviewing = phase === 'reviewing' && review !== null;
  useEffect(() => {
    if (!isReviewing) return;
    const id = window.setInterval(() => {
      setReview((prev) => {
        if (!prev) return null;
        if (prev.secondsLeft <= 1) {
          return { ...prev, secondsLeft: 0 };
        }
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isReviewing]);

  useEffect(() => {
    if (phase === 'reviewing' && review && review.secondsLeft === 0) {
      const textToSend = review.text.trim()
        ? review.text
        : review.original.trim() || '(No speech captured during demo recording)';
      commitAnswerAndAdvance(textToSend, isCodingStep ? codeContent : undefined);
    }
  }, [phase, review, commitAnswerAndAdvance, isCodingStep, codeContent]);

  const handleSkipDemoTurn = () => {
    stopPlayback();
    stopMicAndMeter();
    setReview(null);
    setRerecordUsedForQuestion(false);
    const nextIndex = questionIndex + 1;
    const nextQuestion = script?.questions[nextIndex];
    if (!nextQuestion) {
      setPhase('completed');
      return;
    }
    setQuestionIndex(nextIndex);
    setCodeContent('');
    setPhase('ready');
    setConversation((prev) => [
      ...prev,
      {
        role: 'interviewer',
        content: nextQuestion.text,
        timestamp: new Date().toISOString(),
        isCodingQuestion: nextQuestion.isCoding,
      },
    ]);
    playQuestionAudio(nextQuestion);
  };

  const handleRestartDemo = () => {
    stopPlayback();
    stopMicAndMeter();
    setReview(null);
    setRerecordUsedForQuestion(false);
    setCodeContent('');
    setQuestionIndex(0);
    setAudioPlayed(false);
    setUsedFallbackTts(false);
    setTranscribedWords(0);
    setSawLowVoice(false);
    setSawEmptyTranscript(false);
    setForeignLangDetected(null);
    setCodingTested(false);
    const firstQ = script?.questions[0];
    if (firstQ) {
      setConversation([
        {
          role: 'interviewer',
          content: firstQ.text,
          timestamp: new Date().toISOString(),
          isCodingQuestion: firstQ.isCoding,
        },
      ]);
      setPhase('ready');
      playQuestionAudio(firstQ);
    }
  };

  const handleExitDemo = () => {
    stopMicAndMeter();
    stopPlayback();
    if (navState?.from === 'pre-start' && interview) {
      navigate(ROUTES.CANDIDATE.INTERVIEW, { state: { interview, demoCompleted: phase === 'completed' } });
    } else {
      navigate(ROUTES.CANDIDATE.INTERVIEWS);
    }
  };

  const handleProceedToReal = () => {
    stopMicAndMeter();
    stopPlayback();
    if (interview) {
      navigate(ROUTES.CANDIDATE.INTERVIEW, { state: { interview, demoCompleted: true } });
    } else {
      navigate(ROUTES.CANDIDATE.INTERVIEWS);
    }
  };

  const totalQuestions = script?.questions.length ?? 2;
  const codingSubmitShown = showCodingEditor && phase !== 'completed';
  const codingSubmitDisabled = phase === 'processing' || phase === 'reviewing' || !codeContent.trim();

  if (phase === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--background)]">
        <Loader2 size={36} className="animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[var(--background)] flex flex-col">
      {/* Action-driven live spotlight & anchored explanation */}
      <DemoCoachSpotlight
        active={showCoachTips && !tourOpen && !showRules && phase !== 'completed'}
        target={coachTarget}
        onHideTips={() => setShowCoachTips(false)}
      />

      {/* Guided UI Walkthrough Overlay */}
      <DemoTourOverlay
        isOpen={tourOpen}
        steps={tourSteps}
        currentIndex={tourIndex}
        onNext={() => setTourIndex((i) => Math.min(tourSteps.length - 1, i + 1))}
        onPrev={() => setTourIndex((i) => Math.max(0, i - 1))}
        onClose={() => setTourOpen(false)}
      />

      {/* Rules Modal — identical to InterviewPage */}
      <Modal
        isOpen={showRules}
        onClose={() => setShowRules(false)}
        title={STRINGS.candidateInterview.topBar.rulesModalTitle}
        size="lg"
        contained={false}
        footer={
          <Button onClick={() => setShowRules(false)}>
            {STRINGS.candidateInterview.topBar.backToInterview}
          </Button>
        }
      >
        <ul className="space-y-3">
          {buildProctoringRules().map((rule) => (
            <li key={rule.text} className="flex items-start gap-3">
              <span className="mt-0.5 flex-shrink-0 text-[var(--primary)]">{rule.icon}</span>
              <span className="text-sm text-[var(--text)]">{rule.text}</span>
            </li>
          ))}
        </ul>
      </Modal>

      {/* Completion & Diagnostics Modal */}
      {phase === 'completed' && (
        <div className="fixed inset-0 z-[60] backdrop-blur-overlay flex items-center justify-center p-4">
          <div className="bg-[var(--cardBg)] border border-[var(--border)] rounded-2xl p-6 sm:p-8 max-w-md w-full space-y-5 shadow-2xl">
            <div className="text-center">
              <CheckCircle2 size={40} className="mx-auto mb-2 text-emerald-500" />
              <h2 className="text-xl font-bold text-[var(--text)]">{STRINGS.demoInterview.summary.title}</h2>
              <p className="mt-1 text-sm text-[var(--textSecondary)]">
                {STRINGS.demoInterview.summary.subtitle}
              </p>
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-3 flex items-start gap-2.5">
                <Volume2 size={16} className="mt-0.5 flex-shrink-0 text-emerald-500" />
                <div>
                  <p className="font-semibold text-[var(--text)]">{STRINGS.demoInterview.summary.audioCheckLabel}</p>
                  <p className="text-xs text-[var(--textSecondary)]">
                    {usedFallbackTts || !audioPlayed
                      ? STRINGS.demoInterview.summary.audioFallbackOk
                      : STRINGS.demoInterview.summary.audioPlayedOk}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-3 flex items-start gap-2.5">
                <Mic
                  size={16}
                  className={`mt-0.5 flex-shrink-0 ${
                    sawEmptyTranscript || sawLowVoice || foreignLangDetected
                      ? 'text-amber-500'
                      : transcribedWords > 0
                        ? 'text-emerald-500'
                        : 'text-[var(--textTertiary)]'
                  }`}
                />
                <div>
                  <p className="font-semibold text-[var(--text)]">{STRINGS.demoInterview.summary.micCheckLabel}</p>
                  <p className="text-xs text-[var(--textSecondary)]">
                    {foreignLangDetected
                      ? STRINGS.demoInterview.summary.micForeign(foreignLangDetected)
                      : sawLowVoice
                        ? STRINGS.demoInterview.summary.micLowVoice
                        : sawEmptyTranscript && transcribedWords === 0
                          ? STRINGS.demoInterview.summary.micEmpty
                          : transcribedWords > 0
                            ? STRINGS.demoInterview.summary.micGood(transcribedWords)
                            : STRINGS.demoInterview.summary.micSkipped}
                  </p>
                </div>
              </div>

              {isL2 && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-3 flex items-start gap-2.5">
                  <CheckCircle2
                    size={16}
                    className={`mt-0.5 flex-shrink-0 ${codingTested ? 'text-emerald-500' : 'text-[var(--textTertiary)]'}`}
                  />
                  <div>
                    <p className="font-semibold text-[var(--text)]">{STRINGS.demoInterview.summary.codingCheckLabel}</p>
                    <p className="text-xs text-[var(--textSecondary)]">
                      {codingTested
                        ? STRINGS.demoInterview.summary.codingTested
                        : STRINGS.demoInterview.summary.codingNotTested}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              {interview ? (
                <Button className="w-full" size="lg" onClick={handleProceedToReal}>
                  {navState?.from === 'pre-start'
                    ? STRINGS.demoInterview.backToPreStart
                    : STRINGS.demoInterview.proceedReal}
                </Button>
              ) : (
                <Button className="w-full" size="lg" onClick={() => navigate(ROUTES.CANDIDATE.INTERVIEWS)}>
                  {STRINGS.demoInterview.backToInterviews}
                </Button>
              )}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={handleRestartDemo}
                  leftIcon={<RotateCcw size={14} />}
                >
                  {STRINGS.demoInterview.practiceAgain}
                </Button>
                <Button variant="ghost" className="flex-1" onClick={() => navigate(ROUTES.CANDIDATE.INTERVIEWS)}>
                  {STRINGS.demoInterview.backToInterviews}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Top Bar — mirrors InterviewPage.tsx */}
      <div
        data-demo-tour="top-bar"
        className="sticky top-0 z-20 bg-[var(--cardBg)] border-b border-[var(--border)] px-3 sm:px-4 py-2 sm:py-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 w-full">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Badge variant="warning">{STRINGS.demoInterview.badge}</Badge>
            <Badge variant="secondary" size="sm">
              {STRINGS.demoInterview.notScoredBadge}
            </Badge>
            <span className="truncate text-sm text-[var(--textSecondary)]">
              {STRINGS.demoInterview.roundSubtitle(
                script?.roundLabel ?? INTERVIEW_ROUND_LABELS[effectiveRound],
                interview?.jobPrefix,
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
            <div className="hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-full bg-[var(--surface1)] border border-[var(--border)]">
              <Monitor size={12} className="text-[var(--textTertiary)]" />
              <span className="text-xs text-[var(--textSecondary)] font-medium">
                {STRINGS.demoInterview.questionProgress(questionIndex + 1, totalQuestions)}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Wifi size={14} className="text-emerald-500" />
            </div>
            <span className="text-xs text-[var(--textSecondary)]">
              {STRINGS.candidateInterview.topBar.questionsShort(questionIndex + 1)}
            </span>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg font-mono text-sm font-semibold bg-[var(--surface1)] text-[var(--text)]">
              <Clock size={16} /> {formatTimer(elapsedSeconds)}
            </div>

            {/* Warning pill preview */}
            <div className="relative group">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface1)] cursor-default text-emerald-500">
                <Shield size={14} /> <span className="text-xs font-semibold">0</span>
              </div>
              <div className="absolute right-0 top-full mt-2 w-64 bg-[var(--cardBg)] rounded-lg shadow-lg border border-[var(--border)] p-3 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-30">
                <p className="text-xs font-semibold text-[var(--text)] mb-2">
                  {STRINGS.candidateInterview.topBar.warningBreakdown}
                </p>
                <div className="space-y-1.5 text-xs text-[var(--textSecondary)]">
                  <div className="flex justify-between">
                    <span>{STRINGS.candidateInterview.topBar.faceEye}</span>
                    <span className="font-mono">0</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{STRINGS.candidateInterview.topBar.fullscreenExits}</span>
                    <span className="font-mono">0</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{STRINGS.candidateInterview.topBar.devTools}</span>
                    <span className="font-mono">0</span>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-[var(--textSecondary)] border-t border-[var(--border)] pt-2">
                  {STRINGS.candidateInterview.topBar.warningNote}
                </p>
              </div>
            </div>

            {codingSubmitShown && (
              <button
                type="button"
                data-demo-coach="coding-submit"
                onClick={() => void handleStopAndSubmit()}
                disabled={codingSubmitDisabled}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
                title={codingSubmitDisabled ? STRINGS.candidateInterview.chat.submitCodeHint : undefined}
              >
                <Send size={14} />{' '}
                <span className="hidden sm:inline">{STRINGS.candidateInterview.chat.submitCode}</span>
              </button>
            )}

            {!showCoachTips && phase !== 'completed' && (
              <button
                type="button"
                onClick={() => setShowCoachTips(true)}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface1)] text-[var(--primary)] hover:bg-[var(--surface2)] text-sm font-medium transition-colors"
              >
                <Sparkles size={14} />
                <span className="hidden sm:inline">{STRINGS.demoInterview.coach.showTips}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setTourIndex(0);
                setTourOpen(true);
              }}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-emerald-500/10 text-[var(--primary)] hover:bg-emerald-500/20 text-sm font-medium transition-colors"
            >
              <HelpCircle size={14} />
              <span className="hidden sm:inline">{STRINGS.demoInterview.uiTourButton}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowRules(true)}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[var(--surface1)] text-[var(--textSecondary)] hover:bg-[var(--surface2)] hover:text-[var(--text)] text-sm font-medium transition-colors"
              title={STRINGS.candidateInterview.topBar.rulesTitle}
            >
              <BookOpen size={14} />
              <span className="hidden sm:inline">{STRINGS.candidateInterview.topBar.rules}</span>
            </button>

            <button
              type="button"
              onClick={handleExitDemo}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-red-600 text-white shadow-sm hover:bg-red-700 text-sm font-semibold transition-colors"
            >
              <LogOut size={14} /> {STRINGS.demoInterview.exitDemo}
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Body */}
      <div className="flex-1 flex flex-col lg:flex-row w-full min-h-0">
        {/* Left Column */}
        <div className="relative flex-1 flex flex-col min-h-0 min-w-0 overflow-y-auto">
          {/* Presence Strip */}
          <div
            data-demo-tour="avatar"
            data-demo-coach="avatar"
            className="sticky top-0 z-10 flex flex-shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--background)]/90 px-4 py-2.5 backdrop-blur-md"
          >
            <AIAvatar
              isSpeaking={isAudioPlaying}
              isListening={phase === 'recording'}
              isThinking={phase === 'processing'}
              amplitude={audioAmplitude}
              size="sm"
              layout="inline"
            />
            <div className="min-w-0 text-right">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--textTertiary)]">
                {STRINGS.candidateInterview.chat.interviewer}
              </p>
              <p className="truncate text-sm font-semibold text-[var(--text)]">
                {(script?.interviewerName ?? 'Sarah') + STRINGS.demoInterview.demoInterviewerSuffix}
              </p>
            </div>
          </div>

          {/* Conversation Area */}
          <div
            ref={chatContainerRef}
            data-demo-tour="chat"
            className="relative flex-1 min-h-[12rem] overflow-y-auto p-4 sm:p-6 space-y-4"
          >
            {conversation.map((entry, idx) => (
              <div
                key={idx}
                className={`flex items-start gap-3 ${entry.role === 'candidate' ? 'flex-row-reverse' : ''}`}
              >
                <div
                  className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${
                    entry.role === 'interviewer'
                      ? 'bg-blue-100 dark:bg-blue-900/30'
                      : 'bg-green-100 dark:bg-green-900/30'
                  }`}
                >
                  {entry.role === 'interviewer' ? (
                    <Bot className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  ) : (
                    <User className="w-4 h-4 text-green-600 dark:text-green-400" />
                  )}
                </div>
                <div
                  className={`max-w-[85%] sm:max-w-[70%] min-w-0 break-words p-3 sm:p-4 rounded-lg ${
                    entry.role === 'interviewer'
                      ? 'bg-[var(--surface1)] text-[var(--text)]'
                      : 'bg-[var(--primary)] text-white'
                  }`}
                >
                  <p className="text-base leading-relaxed whitespace-pre-wrap">{entry.content}</p>
                  {entry.role === 'candidate' && entry.codeContent?.trim() && (
                    <div className="mt-2 overflow-hidden rounded-lg border border-white/20 bg-[#1e1e1e]">
                      <div className="border-b border-[#3c3c3c] bg-[#252526] px-3 py-1 text-xs font-medium text-gray-300">
                        Submitted from notepad
                      </div>
                      <pre className="max-h-64 overflow-auto p-3 font-mono text-sm leading-relaxed text-gray-200 whitespace-pre-wrap break-words">
                        {entry.codeContent}
                      </pre>
                    </div>
                  )}
                  <p
                    className={`text-xs mt-2 ${
                      entry.role === 'interviewer' ? 'text-[var(--textTertiary)]' : 'text-white/70'
                    }`}
                  >
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </p>
                </div>
              </div>
            ))}

            {phase === 'processing' && (
              <div className="flex items-center gap-2 text-[var(--textSecondary)]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">{STRINGS.candidateInterview.chat.processing}</span>
              </div>
            )}

            {showCodingEditor && (
              <div
                ref={codingSectionRef}
                data-demo-tour="coding"
                data-demo-coach="coding-editor"
                className="min-w-0 space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-2 sm:p-3"
              >
                <CodingEditor
                  code={codeContent}
                  onCodeChange={setCodeContent}
                  disabled={phase === 'processing' || tourOpen}
                  onPasteBlocked={() => showToast(STRINGS.demoInterview.pasteBlockedInfo, 'info')}
                  onSubmit={() => void handleStopAndSubmit()}
                  submitDisabled={codingSubmitDisabled}
                  submitLabel={STRINGS.candidateInterview.chat.submitCode}
                />
              </div>
            )}
          </div>

          {/* Voice Controls Bar */}
          {phase !== 'completed' && (
            <div
              data-demo-tour="controls"
              className="sticky bottom-0 z-10 mt-auto flex-shrink-0 border-t border-[var(--border)] bg-[var(--cardBg)]/95 p-3 sm:p-4 backdrop-blur-md"
            >
              {micError && (
                <div className="mb-3 p-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 flex items-center gap-2">
                  <AlertTriangle size={14} className="text-amber-500" />
                  <span className="text-xs text-amber-700 dark:text-amber-300">{micError}</span>
                </div>
              )}

              <div
                data-demo-coach={
                  phase === 'recording'
                    ? 'recording-area'
                    : phase === 'reviewing'
                      ? 'review-box'
                      : phase === 'processing'
                        ? 'processing-box'
                        : undefined
                }
              >
                {phase === 'recording' && (
                  <>
                    <div className="mb-3 flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface1)] p-3">
                      <Mic size={14} className="text-emerald-500" />
                      <p className="text-sm text-[var(--textSecondary)]">
                        {STRINGS.candidateInterview.controls.listening}
                      </p>
                    </div>
                    <div className="mb-3 flex items-center gap-2">
                      <Mic size={14} className="text-red-500" />
                      <div className="flex-1 h-2 bg-[var(--surface1)] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all duration-75"
                          style={{ width: `${audioLevel}%` }}
                        />
                      </div>
                      <span className="text-xs text-[var(--textTertiary)] w-8 text-right">{audioLevel}%</span>
                    </div>
                    {lowVoice && (
                      <p
                        role="status"
                        className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200"
                      >
                        {STRINGS.candidateInterview.lowVoice}
                      </p>
                    )}
                  </>
                )}

                <div className="mx-auto w-full max-w-xl rounded-2xl border border-white/10 bg-slate-900 p-3 shadow-xl sm:p-4 dark:bg-slate-950">
                  {phase === 'ready' && !isAudioPlaying && (
                    <div className="space-y-2.5">
                      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-center">
                        <button
                          type="button"
                          data-demo-coach="start-btn"
                          onClick={() => void handleStartAnswering()}
                          className="flex flex-1 items-center justify-center gap-3 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-600 px-6 py-4 text-white shadow-lg ring-2 ring-emerald-500/20 transition-all hover:shadow-emerald-500/30 hover:shadow-xl active:scale-[0.98]"
                        >
                        <Mic size={24} className="shrink-0" />
                        <span className="truncate text-sm font-semibold sm:text-base">
                          {STRINGS.candidateInterview.controls.startAnswering}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => currentQuestion && playQuestionAudio(currentQuestion)}
                        className="flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-4 text-white transition-colors hover:bg-white/20 active:scale-[0.98] sm:px-5"
                      >
                        <Volume2 size={20} className="shrink-0" />
                        <span className="whitespace-nowrap text-sm font-medium">
                          {STRINGS.candidateInterview.controls.hearAgain}
                        </span>
                      </button>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleSkipDemoTurn}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
                      >
                        <SkipForward size={13} />
                        {questionIndex + 1 >= totalQuestions
                          ? STRINGS.demoInterview.finishDemo
                          : STRINGS.demoInterview.skipQuestion}
                      </button>
                    </div>
                  </div>
                )}

                {phase === 'ready' && isAudioPlaying && (
                  <div className="flex items-center justify-center gap-3 py-3">
                    <span className="flex gap-1">
                      <span className="h-4 w-1 animate-pulse rounded-full bg-emerald-400" />
                      <span className="h-4 w-1 animate-pulse rounded-full bg-emerald-400 [animation-delay:150ms]" />
                      <span className="h-4 w-1 animate-pulse rounded-full bg-emerald-400 [animation-delay:300ms]" />
                    </span>
                    <span className="text-base font-medium text-white">
                      {STRINGS.candidateInterview.controls.interviewerSpeaking}
                    </span>
                  </div>
                )}

                {phase === 'recording' && (
                  <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-center">
                    <button
                      type="button"
                      onClick={() => void handleStopAndSubmit()}
                      className="flex flex-1 items-center justify-center gap-3 rounded-xl bg-gradient-to-br from-rose-500 to-rose-600 px-6 py-4 text-white shadow-lg ring-2 ring-rose-500/20 transition-all hover:shadow-rose-500/30 hover:shadow-xl active:scale-[0.98]"
                    >
                      <Square size={22} className="shrink-0" />
                      <span className="truncate text-sm font-semibold sm:text-base">
                        {STRINGS.candidateInterview.controls.stopAndSubmit}
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center justify-center gap-3 px-1">
                      <span className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-400" />
                        <span className="text-sm font-medium text-red-300">
                          {STRINGS.candidateInterview.controls.recording}
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 font-mono text-sm font-semibold text-white">
                        <Timer size={14} />
                        {formatClock(recordSeconds)}
                      </span>
                    </div>
                  </div>
                )}

                {phase === 'reviewing' && review && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-semibold text-white">{STRINGS.answerReview.title}</span>
                      <span className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 font-mono text-sm font-semibold text-white">
                        <Timer size={14} />
                        {review.editing
                          ? STRINGS.answerReview.editingFor(review.secondsLeft)
                          : STRINGS.answerReview.sendingIn(review.secondsLeft)}
                      </span>
                    </div>
                    {review.editing ? (
                      <textarea
                        autoFocus
                        value={review.text}
                        onChange={(e) => {
                          const limit = reviewEditLimit(review.original);
                          const val = e.target.value.slice(0, limit);
                          setReview((prev) => (prev ? { ...prev, text: val } : null));
                        }}
                        onPaste={(e) => e.preventDefault()}
                        onDrop={(e) => e.preventDefault()}
                        rows={3}
                        aria-label={STRINGS.answerReview.title}
                        className="block w-full resize-y rounded-xl border border-white/20 bg-white/10 p-3 text-base leading-relaxed text-white outline-none focus:border-white/50"
                      />
                    ) : (
                      <p className="max-h-32 overflow-y-auto rounded-xl bg-white/10 p-3 text-sm leading-relaxed text-white">
                        {review.text}
                      </p>
                    )}
                    <p className="text-xs text-slate-300">
                      {review.editing ? STRINGS.answerReview.editHint : STRINGS.answerReview.hint}
                    </p>
                    {review.editing && (() => {
                      const left = reviewEditLimit(review.original) - review.text.length;
                      return (
                        <p className={`text-xs font-medium ${left <= 30 ? 'text-amber-300' : 'text-slate-400'}`}>
                          {STRINGS.answerReview.charactersLeft(left)}
                        </p>
                      );
                    })()}
                    {!review.rerecordUsed && !review.editing && (
                      <p className="text-xs text-slate-400">{STRINGS.answerReview.rerecordHint}</p>
                    )}
                    <div className="flex flex-wrap justify-end gap-2">
                      {!review.rerecordUsed && (
                        <button
                          type="button"
                          onClick={() => {
                            setRerecordUsedForQuestion(true);
                            setReview(null);
                            setPhase('ready');
                            void handleStartAnswering(true);
                          }}
                          className="rounded-xl border border-white/25 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
                        >
                          {STRINGS.answerReview.rerecord}
                        </button>
                      )}
                      {!review.editing && (
                        <button
                          type="button"
                          onClick={() =>
                            setReview((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    editing: true,
                                    secondsLeft: APP_CONFIG.INTERVIEW_REVIEW_EDIT_SECONDS,
                                  }
                                : null,
                            )
                          }
                          className="rounded-xl border border-white/25 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
                        >
                          {STRINGS.answerReview.edit}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const textToSend = review.text.trim()
                            ? review.text
                            : review.original.trim() || '(No speech captured during demo recording)';
                          commitAnswerAndAdvance(textToSend, isCodingStep ? codeContent : undefined);
                        }}
                        className="flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-600"
                      >
                        <Send size={14} />
                        {review.editing ? STRINGS.answerReview.send : STRINGS.answerReview.sendNow}
                      </button>
                    </div>
                  </div>
                )}

                {phase === 'processing' && (
                  <div className="flex items-center justify-center gap-2 py-3 text-slate-300">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span className="text-base">{STRINGS.candidateInterview.controls.interviewerThinking}</span>
                  </div>
                )}

                <p className="mt-3 text-center text-xs text-slate-300 sm:text-sm">
                  {phase === 'ready' && !isAudioPlaying &&
                    (isCodingStep
                      ? STRINGS.candidateInterview.controls.hintCodingTapMic
                      : STRINGS.candidateInterview.controls.hintTapMic)}
                  {phase === 'ready' && isAudioPlaying &&
                    STRINGS.candidateInterview.controls.hintListen}
                  {phase === 'recording' &&
                    (isCodingStep
                      ? STRINGS.candidateInterview.controls.hintCodingSpeak
                      : STRINGS.candidateInterview.controls.hintSpeak)}
                </p>
              </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar — matches InterviewPage.tsx */}
        <div
          data-demo-tour="sidebar"
          className="w-full lg:w-80 flex-shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--border)] bg-[var(--cardBg)] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4 lg:flex lg:flex-col lg:overflow-y-auto"
        >
          <p className="text-xs font-medium text-[var(--primary)] bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-2 sm:col-span-2 lg:col-span-1">
            {STRINGS.demoInterview.sidebar.previewNote}
          </p>

          {/* Shared Screen preview card */}
          <div className="p-3 rounded-xl bg-[var(--surface1)] border border-[var(--border)]">
            <h3 className="text-xs font-bold text-[var(--textSecondary)] uppercase tracking-wider mb-2">
              {STRINGS.candidateInterview.sidebar.sharedScreen}
            </h3>
            <div className="aspect-video bg-black/85 rounded-lg border-2 border-dashed border-[var(--border)] flex flex-col items-center justify-center gap-1.5 px-3 text-center">
              <MonitorUp size={20} className="text-[var(--textTertiary)]" />
              <span className="text-xs text-[var(--textTertiary)]">
                {STRINGS.demoInterview.sidebar.sharedScreenPlaceholder}
              </span>
            </div>
          </div>

          {/* Local Camera Preview (not recorded) */}
          <div>
            <div className="relative aspect-video bg-black rounded-lg overflow-hidden mb-2">
              <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
              {!cameraReady && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/85 p-3 text-center">
                  <VideoOff size={20} className="text-[var(--textTertiary)]" />
                  <p className="text-xs text-white/80">
                    {cameraDenied
                      ? STRINGS.demoInterview.sidebar.cameraUnavailable
                      : STRINGS.candidateInterview.sidebar.cameraReconnecting}
                  </p>
                </div>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-[var(--textSecondary)]">
              <Video size={12} />
              <span>
                {cameraReady
                  ? STRINGS.demoInterview.sidebar.cameraActive
                  : STRINGS.candidateInterview.sidebar.camera}
              </span>
            </div>
          </div>

          {/* Phone Camera status preview */}
          <div className="p-3 rounded-xl bg-[var(--surface1)] border border-[var(--border)]">
            <h3 className="text-xs font-bold text-[var(--textSecondary)] uppercase tracking-wider mb-2">
              {STRINGS.candidateInterview.sidebar.phoneCamera}
            </h3>
            <div className="flex items-start gap-2 text-xs text-[var(--textSecondary)]">
              <Smartphone size={16} className="mt-0.5 flex-shrink-0 text-[var(--textTertiary)]" />
              <span>{STRINGS.demoInterview.sidebar.phonePlaceholder}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
