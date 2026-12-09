import { STRINGS } from '@/constants/strings';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';
import {
  Clock, Mic, Loader2, Video, AlertTriangle, Maximize, Shield,
  Wifi, WifiOff, Square, LogOut, CheckCircle2, Volume2,
  EyeOff, Users, Timer, Monitor, MonitorUp, Send, Smartphone, BookOpen, VideoOff,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/Toast';
import { useElapsed } from '@/hooks/useElapsed';
import { reviewEditLimit, useVoiceInterview } from '@/hooks/useVoiceInterview';
import { useInterviewerAnimationState } from '@/hooks/useInterviewerAnimationState';
import { useQuestionTimer } from '@/hooks/useQuestionTimer';
import { useMediaRecorder } from '@/hooks/useMediaRecorder';
import { useScreenRecorder, ScreenSurfaceError } from '@/hooks/useScreenRecorder';
import { useFullscreen } from '@/hooks/useFullscreen';
import { useScreenCoverage } from '@/hooks/useScreenCoverage';
import { useFaceDetection } from '@/hooks/useFaceDetection';
import { useDevToolsDetection } from '@/hooks/useDevToolsDetection';
import { usePageVisibility } from '@/hooks/usePageVisibility';
import { useSpeechSynthesis } from '@/hooks/useSpeechSynthesis';
import { extractApiError } from '@/services/api.service';
import { interviewWsService } from '@/services/interview-ws.service';
import { interviewService } from '@/services/interview.service';
import { parseServerInstant } from '@/utils/format.utils';
import { AIAvatar } from '@/components/interview/AIAvatar';
import { CodingEditor } from '@/components/interview/CodingEditor';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { APP_CONFIG } from '@/config/app.config';
import { PROCTORING_CONFIG } from '@/config/proctoring.config';
import { MIC_AUDIO_CONSTRAINTS, describeMicProcessing, micProcessingReport } from '@/config/audio.config';
import { ROUTES } from '@/config/routes';
import { MESSAGES } from '@/config/messages';
import { InterviewPreStartScreen } from '@/components/interview/InterviewPreStartScreen';
import { buildProctoringRules } from '@/components/interview/interview-rules';
import { formatTimer } from '@/utils/format.utils';
import { INTERVIEW_ROUND_LABELS } from '@/types/interview.types';
import type { InterviewSchedule } from '@/types/interview.types';

type PostCompletionStep = 'ending' | 'uploading-screen' | 'done' | null;


/** Seconds as m:ss. */
function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export function InterviewPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [interview, setInterview] = useState<InterviewSchedule | undefined>(
    (location.state as { interview?: InterviewSchedule })?.interview
  );
  const [loadingInterview, setLoadingInterview] = useState(false);

  // Voice interview hook
  const voiceInterview = useVoiceInterview();

  // Mobile companion state
  /**
   * Whether the identity photo and room sweep are both done.
   *
   * Gates the start button, but only while at least one of them is switched on
   * — the pre-start screen reads the same VITE_PROCTORING_* values as the exam
   * and hides the step entirely where both are off.
   */
  const [capturesReady, setCapturesReady] = useState(false);
  /**
   * The candidate has declared they are going ahead without a phone.
   *
   * A deliberate tick rather than an inference from "they pressed Start
   * anyway": where the phone is optional the start button used to be live from
   * the moment the QR appeared, so the second camera was skipped by people who
   * never realised it was on offer. Now the waiver is the thing that opens the
   * button, and it is only ever offered where the config says a phone is
   * optional.
   */
  const [mobileSkipped, setMobileSkipped] = useState(false);
  const [mobileToken, setMobileToken] = useState<string | null>(null);
  const [mobileConnected, setMobileConnected] = useState(false);
  const [mobileVerified, setMobileVerified] = useState(false);
  const [isSetupActive, setIsSetupActive] = useState(false);
  // Question timer
  const questionTimerRef = useRef<{ incrementSkipCounter: () => void } | null>(null);
  /** "Time is up" on a coding question: send the notepad, or take a little more time. */
  const [codingTimeUpOpen, setCodingTimeUpOpen] = useState(false);
  const [codingTimeUpSeconds, setCodingTimeUpSeconds] = useState<number>(
    APP_CONFIG.INTERVIEW_CODING_TIME_UP_PROMPT_SECONDS,
  );
  /** Extra time already given on the question now open; reset when the next question arrives. */
  const extensionsUsedRef = useRef(0);
  const questionTimer = useQuestionTimer({
    state: voiceInterview.state,
    isPlaying: voiceInterview.isPlaying,
    isCodingQuestion: voiceInterview.isCodingQuestion,
    onTimeout: () => {
      // The time for this question has run out with no answer. Move on, as a person interviewing would: whatever is
      // in the editor is submitted as the answer, and with nothing there the question is skipped, and the AI
      // acknowledges it and asks something else. The skip is counted, so a run of them is noticed and recorded.
      // Nothing more is skipped while the "still there?" prompt is waiting on the candidate: that is how the count
      // used to run past the limit (4/3) with the interview carrying on.
      if (stillThereOpenRef.current) {
        if (stillThereCauseRef.current !== 'idle') return;
        // The 60-second prompt is only a nudge: the question's time ran out with it still open, so it closes and
        // the question is skipped and counted below, like any other unanswered one.
        setStillThereOpen(false);
      }
      // A coding question is asked about, not taken away. Someone who has written most of a solution in the
      // notepad lost it mid-line to an automatic submit; now they are asked whether to send it or take a little
      // longer, and only if nobody answers is the notepad sent (or the question skipped when it is empty).
      if (voiceInterview.isCodingQuestion) {
        setCodingTimeUpSeconds(APP_CONFIG.INTERVIEW_CODING_TIME_UP_PROMPT_SECONDS);
        setCodingTimeUpOpen(true);
        return;
      }
      if (voiceInterview.codeContent.trim()) {
        showToast(MESSAGES.interview.answerTimeLimit, 'warning');
        void voiceInterview.submitAnswer();
        return;
      }
      showToast(MESSAGES.interview.questionTimedOut, 'info');
      questionTimerRef.current?.incrementSkipCounter();
      voiceInterview.skipQuestion();
    },
    onMaxSkips: () => {
      // Asked first, ended only if there is no reply. Closing straight away was too harsh — the commonest cause is a
      // microphone that is not working — but doing nothing let the count run past the limit with the interview still
      // going. Now the candidate is asked whether they are still there; if they confirm, the count restarts, and if
      // the prompt goes unanswered the interview is closed. The silence is recorded for the reviewer either way.
      showToast(MESSAGES.interview.consecutiveUnanswered, 'warning');
      openStillThere('no_response_after_skips');
      voiceInterview.sendProctoringEvent(
        'questions_unanswered',
        'Three consecutive questions passed without an answer',
      );
    },
  });

  questionTimerRef.current = questionTimer;

  // Confirmation dialog
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  /**
   * The rules, reachable from inside the interview.
   *
   * They were read once on the instructions screen and then gone. A candidate
   * ten minutes in who cannot remember whether leaving fullscreen costs them a
   * warning had no way to check without leaving fullscreen to find out — so the
   * same list the instructions screen builds is one button away throughout.
   */
  const [showRules, setShowRules] = useState(false);
  /** Why the interview is ending when the page itself decided (time up, ended by the candidate, too many skips). */
  const endCauseRef = useRef<string | null>(null);
  const [postCompletionStep, setPostCompletionStep] = useState<PostCompletionStep>(null);
  const postCompletionStartedRef = useRef(false);

  // Permissions
  const [micPermission, setMicPermission] = useState<'granted' | 'denied' | 'prompt' | 'checking'>('checking');
  const [cameraPermission, setCameraPermission] = useState<'granted' | 'denied' | 'prompt' | 'checking'>('checking');

  // Instruction countdown & audio narration
  // Annotated because APP_CONFIG is `as const`: inferred, these are the literal
  // types 30 and 600, and a countdown that cannot hold 29 is not a countdown.
  const [instructionCountdown, setInstructionCountdown] = useState<number>(
    APP_CONFIG.INTERVIEW_INSTRUCTION_COUNTDOWN_SECONDS,
  );
  const { isSpeaking, speak: speakInstruction, stop: stopInstruction } = useSpeechSynthesis();

  // Answer timer
  const [answerSecondsLeft, setAnswerSecondsLeft] = useState<number>(
    APP_CONFIG.INTERVIEW_ANSWER_TIMEOUT_SECONDS,
  );
  const answerTimerRef = useRef<number | null>(null);

  /** The left column and coding block inside it. */
  const columnRef = useRef<HTMLDivElement>(null);
  const codingSectionRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const screenPreviewRef = useRef<HTMLVideoElement>(null);

  // Inactivity timers
  const inactivityWarningRef = useRef<number | null>(null);
  const inactivityTimeoutRef = useRef<number | null>(null);
  const inactivityWarningShownRef = useRef(false);
  /** "Are you still there?" — a question, never a countdown to ending. */
  const [stillThereOpen, setStillThereOpen] = useState(false);
  const [stillThereSeconds, setStillThereSeconds] = useState<number>(APP_CONFIG.INTERVIEW_STILL_THERE_SECONDS);
  const stillThereOpenRef = useRef(false);
  stillThereOpenRef.current = stillThereOpen;
  const openStillThere = (cause: string) => {
    stillThereCauseRef.current = cause;
    setStillThereSeconds(APP_CONFIG.INTERVIEW_STILL_THERE_SECONDS);
    setStillThereOpen(true);
  };
  const stillThereCauseRef = useRef('no_response');
  const runPostCompletionFlowRef = useRef<(skip: boolean) => void>(() => { });

  // How long the interview has been running. It only counts up: nothing ends the interview because of the time it
  // has taken. It ends when the interviewer has covered what it needs to, or when the candidate ends it.
  const { elapsedSeconds, startAt: startElapsedAt } = useElapsed();

  const segmentMs = APP_CONFIG.RECORDING_SEGMENT_MINUTES > 0
    ? APP_CONFIG.RECORDING_SEGMENT_MINUTES * 60_000
    : undefined;

  // Camera stream for face detection
  const {
    start: startVideoRecording,
    stop: stopVideoRecording,
    stopAndGetBlob: stopVideoAndGetBlob,
    isRecording: isVideoRecording,
    stream: recorderStream,
    cameraState,
    turnOn: turnCameraOn,
  } = useMediaRecorder({
    // Watched so a preview that froze or went black while the camera claims to be on is noticed and reopened.
    previewRef: videoRef,
    timeslice: APP_CONFIG.VIDEO_CHUNK_SECONDS * 1000,
    // Stream-only when the camera recording is switched off: face detection
    // still needs live frames, and taking the camera down to stop the recording
    // would quietly take the face check with it.
    record: PROCTORING_CONFIG.recording.camera.required,
    segmentMs,
    // Chunks are kept in the browser's own store as they are recorded and
    // finished parts upload in the background, so the recording survives a
    // closed tab and the candidate never waits on it. Only where the camera
    // recording is switched on: a stream-only camera has nothing to store.
    persist: PROCTORING_CONFIG.recording.camera.required
      ? { scheduleId: () => voiceInterview.scheduleId }
      : undefined,
    // Put on the interview's record, not just the console: a camera that was
    // taken away mid-interview is why a recording is short or missing, and the
    // reviewer would otherwise see only the gap.
    onProblem: (message) => {
      console.warn('Camera recording:', message);
      voiceInterview.sendProctoringEvent('camera_recording_issue', message);
    },
  });

  // Screen recording
  const [screenPermission, setScreenPermission] = useState<'granted' | 'denied' | 'prompt'>('prompt');
  const { start: startScreenRecording, stop: stopScreenRecording, abort: abortScreenRecording, resume: resumeScreenRecording, stopAndGetSegments: stopScreenAndGetSegments, isRecording: isScreenRecording, stoppedEarly: screenShareStoppedEarly, screenStream } = useScreenRecorder({
    timeslice: APP_CONFIG.VIDEO_CHUNK_SECONDS * 1000,
    segmentMs,
    // Entire screen only: see useScreenRecorder.
    requireEntireScreen: true,
    // The interview's own id, not the server's reply to starting it: the share is
    // now taken *before* the interview is started, when that reply does not exist
    // yet, and a recording with nowhere to be filed would be lost.
    persist: PROCTORING_CONFIG.recording.screen.required
      ? { scheduleId: () => interview?.id ?? voiceInterview.scheduleId }
      : undefined,
    // Read at record time, not now. The playback graph is created on this request if the first question has
    // not been spoken yet, so the recording carries the interviewer's voice from its first second.
    getInterviewerAudio: () => voiceInterview.getInterviewerAudioStream(),
    onScreenStop: () => {
      // Nothing was asked for, so nothing can have been stopped. Without this
      // guard a deployment with screen recording switched off could still fire
      // a "candidate stopped sharing" proctoring event off a stray track end.
      if (!PROCTORING_CONFIG.recording.screen.required) return;
      setScreenPermission('denied');
      showToast(MESSAGES.interview.screenShareStopped, 'warning');
      voiceInterview.sendProctoringEvent('screen_share_stopped', 'Candidate stopped screen sharing');
    },
  });

  /**
   * Pick screen sharing back up after it stopped.
   *
   * <p>There was no way to do this: a candidate who closed the shared window
   * by accident, or hit Chrome's own "Stop sharing" bar, spent the rest of the
   * interview with nothing being captured and a panel that told them it could
   * not be restarted. It can — the footage recorded before the stop is kept
   * and the new share is saved as a second part, so only the gap is lost.</p>
   *
   * <p>Dismissing the browser's picker is not a failure worth logging. It
   * leaves the prompt on screen, which is the whole message.</p>
   */
  const [resharingScreen, setResharingScreen] = useState(false);
  const handleReshareScreen = useCallback(async () => {
    setResharingScreen(true);
    try {
      await resumeScreenRecording();
      setScreenPermission('granted');
      showToast(STRINGS.candidateInterview.toast.screenResumed, 'success');
      voiceInterview.sendProctoringEvent(
        'screen_share_resumed',
        'Candidate resumed screen sharing',
      );
    } catch (err) {
      showToast(
        err instanceof ScreenSurfaceError
          ? STRINGS.candidateInterview.toast.reshareWrongSurface
          : STRINGS.candidateInterview.toast.reshareNothingShared,
        'warning',
      );
    } finally {
      setResharingScreen(false);
    }
    // voiceInterview is a fresh object every render; only the send method is
    // used here and it is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeScreenRecording, showToast]);

  // Fullscreen
  // Leaving fullscreen is only a conduct matter once the interview is running. The screen-share picker itself takes
  // the browser out of fullscreen, so the exits it caused used to be counted as warnings and reported to the
  // reviewer before the interview had even begun.
  const interviewRunningRef = useRef(false);
  /** True while Begin is waiting for the candidate to enter fullscreen, so the box asking for it is shown. */
  const [awaitingFullscreen, setAwaitingFullscreen] = useState(false);
  const { isFullscreen, enterFullscreen, exitFullscreen, fullscreenExitCount } = useFullscreen({
    onExitAttempt: (count) => {
      if (!interviewRunningRef.current) return;
      showToast(MESSAGES.interview.fullscreenExit(count), 'warning');
      voiceInterview.sendProctoringEvent('fullscreen_exit', `Exit count: ${count}`);
    },
  });
  // Leaving the interview page, by any route, leaves fullscreen and releases the keyboard with it.
  useEffect(() => {
    return () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      (navigator as unknown as { keyboard?: { unlock?: () => void } }).keyboard?.unlock?.();
    };
  }, []);
  // A side panel or another window taking part of the screen while the interview is in fullscreen.
  useScreenCoverage({
    active:
      isFullscreen && voiceInterview.state !== 'pre-start' && voiceInterview.state !== 'completed' && !postCompletionStep,
    onReduced: (detail) => {
      if (!interviewRunningRef.current) return;
      showToast(STRINGS.lockdown.screenReduced, 'warning');
      voiceInterview.sendProctoringEvent('screen_reduced', detail);
    },
  });

  /** How many exits had been counted when the interview began, so only the ones after it count. */
  const fullscreenExitsAtStartRef = useRef(0);
  const fullscreenExitsRef = useRef(0);
  fullscreenExitsRef.current = fullscreenExitCount;
  const fullscreenWarnings = Math.max(0, fullscreenExitCount - fullscreenExitsAtStartRef.current);

  // Face detection
  const {
    isLoaded: faceModelsLoaded,
    warningCount: faceWarnings,
    lookingAway,
    multipleFaces,
    loadModels,
    startDetection,
    stopDetection,
  } = useFaceDetection({
    maxWarnings: APP_CONFIG.FACE_DETECTION_MAX_WARNINGS,
    checkIntervalMs: APP_CONFIG.FACE_DETECTION_INTERVAL_MS,
    lookingAwayThreshold: APP_CONFIG.FACE_LOOKING_AWAY_THRESHOLD,
    lookingDownThreshold: APP_CONFIG.FACE_LOOKING_DOWN_THRESHOLD,
    lookingAwayConsecutiveFrames: APP_CONFIG.FACE_LOOKING_AWAY_CONSECUTIVE_FRAMES,
    onNoFace: () => {
      showToast(MESSAGES.interview.faceNotDetected, 'warning');
      voiceInterview.sendProctoringEvent('no_face', 'No face detected');
    },
    onMultipleFaces: (count) => {
      showToast(MESSAGES.interview.multipleFaces(count), 'warning');
      voiceInterview.sendProctoringEvent('multiple_faces', `Detected ${count} faces`);
    },
    onLookingAway: (direction) => {
      showToast(MESSAGES.interview.lookingAway(direction), 'warning');
      voiceInterview.sendProctoringEvent('looking_away', `Looking ${direction}`);
    },
  });


  // Leaving the interview tab or window. Recorded and warned, never ended: the same rule as every other conduct flag
  // here, a reviewer reads them. Counted only once the interview is running, so the screen-share picker and the
  // browser's own permission prompts before it do not count.
  const tabSwitchesRef = useRef(0);
  usePageVisibility({
    // Short: a quick flick to another app (an AI assistant, for a glance at an answer) used to come back inside the
    // 1s window and was never counted. Permission prompts and the screen picker, which the long window was for, all
    // happen before the interview is running and are not counted anyway.
    blurDebounceMs: 300,
    onHidden: () => {
      if (!PROCTORING_CONFIG.tabSwitch.enabled || !interviewRunningRef.current) return;
      tabSwitchesRef.current += 1;
      showToast(MESSAGES.interview.tabSwitch(tabSwitchesRef.current), 'warning');
      voiceInterview.sendProctoringEvent('tab_switch', `Left the interview tab (${tabSwitchesRef.current})`);
    },
  });

  // Alt+Tab. With the keyboard lock on (Chrome/Edge in fullscreen) it reaches the page instead of switching apps:
  // refused, told, and recorded, so an attempt shows in the report even though it did not work. The Windows key and
  // Print Screen are left alone, so screenshots work; switching away with them still counts as leaving the window.
  const reportAppSwitchRef = useRef<(detail: string) => void>(() => undefined);
  reportAppSwitchRef.current = (detail: string) => {
    showToast(STRINGS.lockdown.appSwitchBlocked, 'warning');
    voiceInterview.sendProctoringEvent('app_switch_attempt', detail);
  };
  useEffect(() => {
    let lastReported = 0;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!interviewRunningRef.current) return;
      if (!(e.altKey && e.key === 'Tab')) return;
      e.preventDefault();
      // Holding the key repeats it; one report per few seconds.
      if (Date.now() - lastReported < 3000) return;
      lastReported = Date.now();
      reportAppSwitchRef.current(
        'Pressed Alt+Tab to switch to another application',
      );
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  // DevTools detection
  const { detectionCount: devToolsCount } = useDevToolsDetection();
  const prevDevToolsRef = useRef<number>(0);
  useEffect(() => {
    const prev = prevDevToolsRef.current;
    if (devToolsCount > prev) {
      showToast(MESSAGES.interview.devtoolsDetected, 'warning');
      if (!voiceInterview.isWsConnected) {
        showToast(MESSAGES.interview.devtoolsQueued, 'info');
      }
      voiceInterview.sendProctoringEvent('devtools', 'DevTools detected');
    }
    prevDevToolsRef.current = devToolsCount;
  }, [devToolsCount, showToast, voiceInterview]);

  // Pre-check permissions
  useEffect(() => {
    async function checkPermissions() {
      try {
        const micResult = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        setMicPermission(micResult.state);
        micResult.onchange = () => setMicPermission(micResult.state);
      } catch {
        setMicPermission('prompt');
      }
      try {
        const camResult = await navigator.permissions.query({ name: 'camera' as PermissionName });
        setCameraPermission(camResult.state);
        camResult.onchange = () => setCameraPermission(camResult.state);
      } catch {
        setCameraPermission('prompt');
      }
    }
    checkPermissions();
  }, []);

  // Instruction countdown
  useEffect(() => {
    if (voiceInterview.state !== 'pre-start') return;
    if (instructionCountdown <= 0) return;
    const timerId = window.setInterval(() => {
      setInstructionCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timerId);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timerId);
  }, [voiceInterview.state, instructionCountdown]);

  // Audio narration of instructions
  /** The narration, built from the rules as they are listed on screen. */
  const buildInstructionScript = useCallback(
    () =>
      'Please read the instructions carefully before starting the interview. ' +
      buildProctoringRules().map((rule) => rule.text.trim().replace(/([^.!?])$/, '$1.')).join(' ') +
      ' When you are ready, press Start Interview.',
    [],
  );
  const instructionAudioFiredRef = useRef(false);
  useEffect(() => {
    if (voiceInterview.state !== 'pre-start') return;
    const timerId = window.setTimeout(() => {
      if (instructionAudioFiredRef.current) return;
      instructionAudioFiredRef.current = true;
      // The rules exactly as they are written on screen, so what is heard is
      // what is read. Built from the same list the screen renders, so a rule
      // added or switched off there changes the narration with it.
      speakInstruction(buildInstructionScript(), { rate: 0.95 });
    }, 500);
    return () => {
      clearTimeout(timerId);
      instructionAudioFiredRef.current = false;
      stopInstruction();
    };
  }, [voiceInterview.state, speakInstruction, stopInstruction]);

  /**
   * Stops the narration while it is reading and reads it again from the start when it is not.
   *
   * The button used to flip between On and Muted, so once the narration had finished, pressing it did nothing:
   * a candidate who wanted to hear the rules a second time had no way to.
   */
  const toggleInstructionAudio = useCallback(() => {
    if (isSpeaking) {
      stopInstruction();
    } else {
      speakInstruction(buildInstructionScript(), { rate: 0.95 });
    }
  }, [isSpeaking, stopInstruction, speakInstruction, buildInstructionScript]);

  // WebSocket error callback
  useEffect(() => {
    const cb = (err: string) => {
      showToast(MESSAGES.interview.wsError(String(err)), 'error');
    };
    interviewWsService.setErrorCallback(cb);
    return () => interviewWsService.setErrorCallback(null);
  }, [showToast]);

  // Fallback fetch interview
  useEffect(() => {
    if (!interview && user?.email) {
      setLoadingInterview(true);
      interviewService
        .getActiveInterviews(user.email)
        .then((res) => {
          const active = (res.data ?? []).find(
            (i: InterviewSchedule) =>
              i.attemptStatus === 'NOT_ATTEMPTED' || i.attemptStatus === 'IN_PROGRESS'
          );
          if (active) setInterview(active);
        })
        .catch(() => { })
        .finally(() => setLoadingInterview(false));
    }
  }, [interview, user?.email]);

  const totalWarnings = faceWarnings + fullscreenWarnings + devToolsCount;

  const lastCandidateEntry = (() => {
    for (let i = voiceInterview.conversation.length - 1; i >= 0; i--) {
      if (voiceInterview.conversation[i].role === 'candidate') return voiceInterview.conversation[i];
    }
    return null;
  })();
  const hasActiveSystemNotice = (() => {
    const last = voiceInterview.conversation[voiceInterview.conversation.length - 1];
    return last?.role === 'system';
  })();

  const interviewerAnimation = useInterviewerAnimationState({
    voiceState: voiceInterview.state,
    isAudioPlaying: voiceInterview.isPlaying,
    awaitingInterviewerAudio: voiceInterview.awaitingInterviewerAudio,
    awaitingMoreChunks: voiceInterview.awaitingMoreChunks,
    isCandidateRecording: voiceInterview.isRecording,
    questionsAsked: voiceInterview.questionsAsked,
    lastInterviewerText: voiceInterview.lastQuestionText,
    lastCandidateText: lastCandidateEntry?.content ?? null,
    hasSystemWarning: hasActiveSystemNotice || !!voiceInterview.languageAlert,
    isCodingQuestion: voiceInterview.isCodingQuestion,
    fillerSignalCount: voiceInterview.fillerCount,
    postCompletion: !!postCompletionStep,
  });

  /**
   * Whether the camera is opened at all once the interview starts.
   *
   * Three unrelated things want it — the recording kept as evidence, the frames
   * the face check reads, and the plain rule that it be on — and any one of
   * them is reason enough. Where none of them is switched on the candidate is
   * never prompted for their camera, which is what "skip" has to mean if it is
   * to mean anything.
   */
  const cameraStreamWanted =
    PROCTORING_CONFIG.recording.camera.required ||
    PROCTORING_CONFIG.eyeDetection.enabled ||
    PROCTORING_CONFIG.camera.required;

  // The code answer's send button: shown while a coding question is open, usable once something is written and
  // nothing is already being sent or reviewed.
  const codeSubmitShown =
    voiceInterview.isCodingQuestion && voiceInterview.state !== 'completed' && !postCompletionStep;
  const codeSubmitDisabled =
    voiceInterview.state === 'processing' ||
    voiceInterview.state === 'reviewing' ||
    voiceInterview.isSubmitting ||
    !voiceInterview.codeContent.trim();

  // Post-completion flow
  //
  // The submission is complete the moment the interview ends. Recordings are
  // handed to the background uploader (see recording-sync.service) and the
  // candidate is released at once: what is left to upload does not depend on
  // this page, a closed tab, or the candidate waiting. Anything not yet
  // uploaded is kept in the browser and sent the next time the app opens.
  const runPostCompletionFlow = useCallback(
    async (skipEndCall: boolean) => {
      if (postCompletionStartedRef.current) return;
      postCompletionStartedRef.current = true;
      setShowEndConfirm(false);
      // The interview is over: proctoring stops, and fullscreen and the keyboard lock are released straight away.
      // They used to stay on after the end, so the candidate was held in fullscreen with Escape captured.
      interviewRunningRef.current = false;
      void exitFullscreen();
      try {
        setPostCompletionStep('ending');
        stopDetection();

        // Everything that has to happen on submit, started together instead of
        // one after another. The recorders only wait for themselves to stop —
        // the upload is the background uploader's job — so they cost
        // milliseconds, and there is no reason to queue them behind the call
        // that tells the server the interview is over.
        const closeRecorders = Promise.allSettled([
          PROCTORING_CONFIG.recording.screen.required ? stopScreenAndGetSegments() : Promise.resolve([]),
          // Called either way: it is what releases the camera.
          stopVideoAndGetBlob(),
        ]).then((results) => {
          results.forEach((result) => {
            if (result.status === 'rejected') console.error('A recording could not be finalised:', result.reason);
          });
        });

        // The submission itself. Bounded (the call retries internally, so this
        // allows for that): a slow reply must not hold the candidate on this
        // screen.
        // A request still in flight when they leave carries on regardless.
        if (!skipEndCall) {
          await Promise.race([
            voiceInterview.endInterview(),
            new Promise((resolve) => setTimeout(resolve, 15000)),
          ]);
        }
        await closeRecorders;

        // Straight out. It used to pause here to show a confirmation, which is
        // a candidate watching a screen for no reason once they have pressed
        // submit. The recordings carry on uploading in the background.
        // Stays on screen until the candidate leaves: an interview that ends by itself must say so and say why.
        setPostCompletionStep('done');
      } catch (err) {
        console.error('Post-completion flow error:', err);
        navigate(ROUTES.CANDIDATE.INTERVIEWS);
      }
    },
    [
      voiceInterview,
      stopScreenAndGetSegments,
      stopVideoAndGetBlob,
      stopDetection,
      navigate,
      mobileToken,
      showToast,
      exitFullscreen,
    ]
  );

  useEffect(() => {
    runPostCompletionFlowRef.current = runPostCompletionFlow;
  }, [runPostCompletionFlow]);

  // Inactivity timers
  const clearInactivityTimers = useCallback(() => {
    if (inactivityWarningRef.current) clearTimeout(inactivityWarningRef.current);
    if (inactivityTimeoutRef.current) clearTimeout(inactivityTimeoutRef.current);
    inactivityWarningShownRef.current = false;
  }, []);
  const isCodingRef = useRef(false);
  isCodingRef.current = voiceInterview.isCodingQuestion;
  const startInactivityTimers = useCallback(() => {
    clearInactivityTimers();
    // Measured against the time the question was given, not a fixed figure: the warning comes thirty seconds before
    // the time is up, and the "are you still there?" only after it.
    const given = isCodingRef.current
      ? APP_CONFIG.INTERVIEW_CODING_QUESTION_TIMEOUT_SECONDS
      : APP_CONFIG.INTERVIEW_QUESTION_TIMEOUT_SECONDS;
    inactivityWarningRef.current = window.setTimeout(() => {
      inactivityWarningShownRef.current = true;
      showToast(MESSAGES.interview.inactivityWarning, 'warning');
    }, Math.max(30, given - 30) * 1000);
    inactivityTimeoutRef.current = window.setTimeout(() => {
      // Asks, rather than ends. Silence is not evidence of abandonment — a
      // candidate reading a question or writing code makes no sound at all,
      // and this used to end their interview after three minutes of it. An
      // interview now finishes only on a proctoring violation, on running out
      // of time, or because the candidate said they were done.
      // A spoken question gets the 60-second nudge. A coding question has its own long limit and the candidate
      // is typing, which restarts this timer, so it keeps the longer check.
      if (!stillThereOpenRef.current) openStillThere(isCodingRef.current ? 'inactivity' : 'idle');
    }, (isCodingRef.current
      ? Math.max(APP_CONFIG.INTERVIEW_INACTIVITY_TIMEOUT_SECONDS, given + 120)
      : APP_CONFIG.INTERVIEW_IDLE_PROMPT_SECONDS) * 1000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearInactivityTimers, showToast]);

  // The "time is up" countdown on a coding question. Unanswered, the notepad is sent as the answer; an empty one is
  // a skipped question, counted like any other.
  useEffect(() => {
    if (!codingTimeUpOpen) return;
    const id = window.setInterval(() => {
      setCodingTimeUpSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [codingTimeUpOpen]);

  const submitAfterTimeUp = useCallback(() => {
    setCodingTimeUpOpen(false);
    if (voiceInterview.codeContent.trim()) {
      void voiceInterview.submitAnswer();
      return;
    }
    showToast(MESSAGES.interview.questionTimedOut, 'info');
    questionTimerRef.current?.incrementSkipCounter();
    voiceInterview.skipQuestion();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceInterview.codeContent, voiceInterview.submitAnswer, voiceInterview.skipQuestion, showToast]);

  useEffect(() => {
    if (codingTimeUpOpen && codingTimeUpSeconds === 0) submitAfterTimeUp();
  }, [codingTimeUpOpen, codingTimeUpSeconds, submitAfterTimeUp]);

  // A new question, or the candidate answering by voice, ends the prompt and resets the extra time.
  useEffect(() => {
    extensionsUsedRef.current = 0;
    setCodingTimeUpOpen(false);
  }, [voiceInterview.conversation.length]);
  useEffect(() => {
    if (voiceInterview.state !== 'active') setCodingTimeUpOpen(false);
  }, [voiceInterview.state]);

  // The "still there?" countdown. Unanswered, the interview is closed and submitted with what was said so far.
  useEffect(() => {
    if (!stillThereOpen || stillThereCauseRef.current === 'idle') return;
    const id = window.setInterval(() => {
      setStillThereSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [stillThereOpen]);

  useEffect(() => {
    if (!stillThereOpen || stillThereSeconds > 0 || stillThereCauseRef.current === 'idle') return;
    setStillThereOpen(false);
    endCauseRef.current = stillThereCauseRef.current;
    voiceInterview.sendProctoringEvent(
      'candidate_unresponsive',
      STRINGS.stillThere.closedReason,
    );
    runPostCompletionFlowRef.current(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stillThereOpen, stillThereSeconds]);

  useEffect(() => {
    // Restarted on every keystroke in the editor, because the code length is a
    // dependency: someone typing is plainly still present, and the check exists
    // to notice an empty chair.
    if (voiceInterview.state === 'active' && !voiceInterview.isInterviewerSpeaking) {
      startInactivityTimers();
    } else {
      clearInactivityTimers();
      // The nudge is for a question waiting to be answered; once they start answering, or the next question is
      // being spoken, it has done its job.
      if (stillThereCauseRef.current === 'idle') setStillThereOpen(false);
    }
    return () => clearInactivityTimers();
  }, [
    voiceInterview.state,
    voiceInterview.isInterviewerSpeaking,
    voiceInterview.codeContent.length,
    startInactivityTimers,
    clearInactivityTimers,
  ]);

  // Answer timer
  const submitAnswerRef = useRef(voiceInterview.submitAnswer);
  submitAnswerRef.current = voiceInterview.submitAnswer;
  useEffect(() => {
    if (voiceInterview.state === 'answering') {
      setAnswerSecondsLeft(APP_CONFIG.INTERVIEW_ANSWER_TIMEOUT_SECONDS);
      answerTimerRef.current = window.setInterval(() => {
        setAnswerSecondsLeft((prev) => {
          if (prev <= 1) {
            if (answerTimerRef.current) clearInterval(answerTimerRef.current);
            showToast(MESSAGES.interview.answerTimeLimit, 'warning');
            submitAnswerRef.current();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (answerTimerRef.current) clearInterval(answerTimerRef.current);
    }
    return () => { if (answerTimerRef.current) clearInterval(answerTimerRef.current); };
  }, [voiceInterview.state, showToast]);

  useEffect(() => {
    if (voiceInterview.state === 'answering') {
      questionTimer.resetSkipCounter();
    }
  }, [voiceInterview.state, questionTimer]);

  /**
   * Warnings are told to the candidate once, and never end the interview.
   *
   * <p>This used to call {@code runPostCompletionFlow} and submit the
   * interview. It only looked harmless because the ceiling it compared
   * against was 999999 — while the server was ending the interview at five,
   * marking it FAILED with PROCTORING_VIOLATION. Neither side should be
   * making that call: the warnings are recorded against the interview and a
   * person decides what they are worth.</p>
   *
   * <p>The toast fires once rather than on every warning past the mark; a
   * candidate being told the same thing every few seconds cannot concentrate
   * on the question they are being asked.</p>
   */
  const warnedAboutProctoringRef = useRef(false);
  useEffect(() => {
    if (voiceInterview.state === 'pre-start' || voiceInterview.state === 'completed') return;
    if (totalWarnings < APP_CONFIG.INTERVIEW_PROCTORING_WARNING_NOTICE) return;
    if (warnedAboutProctoringRef.current) return;
    warnedAboutProctoringRef.current = true;
    showToast(MESSAGES.interview.maxWarnings, 'warning');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalWarnings, voiceInterview.state]);

  // The three previews (camera, shared screen, phone) sit in the sidebar, which is only on the page once the
  // interview has left the instructions. Their streams arrive earlier than that: the screen is shared and the
  // phone connects before Begin finishes. An effect keyed on the stream alone ran while the video elements did not
  // exist yet and never ran again, so the panels stayed black or showed a placeholder while everything was in fact
  // being recorded. Keying them on the interview's state as well re-attaches the stream once the panel is there.
  const sidebarShown = voiceInterview.state !== 'pre-start';

  // Warm the face models on mount so face detection starts immediately when the camera goes live.
  useEffect(() => {
    if (PROCTORING_CONFIG.eyeDetection.enabled) void loadModels();
  }, [loadModels]);

  // Attach the live camera stream before starting face detection so detection always reads the active feed.
  useEffect(() => {
    if (!sidebarShown) return;
    const video = videoRef.current;
    if (video && recorderStream) {
      if (video.srcObject !== recorderStream) {
        video.srcObject = recorderStream;
      }
      video.muted = true;
      void video.play().catch(() => {});
    }
  }, [recorderStream, sidebarShown]);

  // The face check reads frames from the preview. Stop detection whenever the camera drops out so no stale
  // warnings fire during reconnects, and restart cleanly once live with a stream attached.
  useEffect(() => {
    if (!PROCTORING_CONFIG.eyeDetection.enabled) return;
    if (cameraState === 'live' && sidebarShown && videoRef.current && recorderStream) {
      startDetection(videoRef.current);
    } else if (cameraState !== 'live' || !sidebarShown) {
      stopDetection();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraState, sidebarShown, recorderStream, faceModelsLoaded]);

  /**
   * Keeps every preview showing its stream, whenever its element turns up.
   *
   * Keyed on the stream or on the interview's state, the connection still missed: the sidebar mounts a render
   * after the state that was being watched changes, so the elements were still absent when the effect ran and the
   * screen, camera and phone panels stayed black until a share was restarted. This checks on every render, which
   * costs a few property reads, and connects whichever element is present but not yet showing its stream.
   */
  useEffect(() => {
    const show = (element: HTMLVideoElement | null, stream: MediaStream | null, clearWhenNone: boolean) => {
      if (!element) return;
      if (stream) {
        if (element.srcObject !== stream) {
          element.srcObject = stream;
          element.muted = true;
          void element.play().catch(() => {});
        } else if (element.paused) {
          element.muted = true;
          void element.play().catch(() => {});
        }
      } else if (clearWhenNone && element.srcObject) {
        element.srcObject = null;
      }
    };
    show(videoRef.current, recorderStream, false);
    show(screenPreviewRef.current, screenStream, true);
  });

  // Screen-share preview. Cleared as well as set: a stopped share otherwise
  // leaves its last frame on screen, which reads as though it were still live.
  useEffect(() => {
    const element = screenPreviewRef.current;
    if (!element) return;
    element.srcObject = screenStream;
    if (screenStream) void element.play().catch(() => {});
  }, [screenStream, sidebarShown]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopVideoRecording();
      stopScreenRecording();
      stopDetection();
      clearInactivityTimers();
      if (answerTimerRef.current) clearInterval(answerTimerRef.current);
      if (videoRef.current?.srcObject) {
        (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop());
      }
    };
  }, []);

  /**
   * Bring the editor into view the moment a coding task opens it.
   */
  useEffect(() => {
    if (!voiceInterview.isCodingQuestion) return;
    const id = window.setTimeout(() => {
      codingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
    return () => window.clearTimeout(id);
    // The conversation length too: a coding question that follows another one (or asks for a fix) keeps the flag
    // on, so keyed on the flag alone the notepad was left below the fold and the candidate asked where it was.
  }, [voiceInterview.isCodingQuestion, voiceInterview.conversation.length]);

  // Natural completion detection
  // The closing reply is the last thing the candidate hears, so the submit screen waits for it: a short pause for
  // the spoken audio to arrive and start, then until it has finished playing (capped, so a stuck player cannot
  // hold the candidate here).
  const [closingGraceOver, setClosingGraceOver] = useState(false);
  const closingAudioPlaying = voiceInterview.isPlaying;
  useEffect(() => {
    if (voiceInterview.state !== 'completed' || postCompletionStartedRef.current) return;
    const grace = window.setTimeout(() => setClosingGraceOver(true), 3000);
    const cap = window.setTimeout(() => runPostCompletionFlowRef.current(true), 30000);
    return () => {
      window.clearTimeout(grace);
      window.clearTimeout(cap);
    };
  }, [voiceInterview.state]);
  useEffect(() => {
    if (voiceInterview.state !== 'completed' || postCompletionStartedRef.current) return;
    if (!closingGraceOver || closingAudioPlaying) return;
    const settle = window.setTimeout(() => runPostCompletionFlowRef.current(true), 1500);
    return () => window.clearTimeout(settle);
  }, [voiceInterview.state, closingAudioPlaying, closingGraceOver]);

  // ---------- Mobile Companion Integration ----------
  // Generate token when interview is ready (before start)
  useEffect(() => {
    if (interview && !mobileToken) {
      setMobileToken(uuidv4());
    }
  }, [interview, mobileToken]);

  // Tell the server which interview this token belongs to.
  //
  // The phone records its own camera and uploads it, and it has no login: all it
  // holds is the token in the QR code. Nothing tied that token to an interview,
  // so a recording or photo from the phone could not be filed against anyone.
  // Registered here, signed in as the candidate, the moment the token exists —
  // retried, because the QR can be scanned a few seconds later and the phone's
  // first upload must find the pairing already there.
  useEffect(() => {
    if (!interview?.id || !mobileToken) return;
    let cancelled = false;
    (async () => {
      for (let attempt = 1; attempt <= 5 && !cancelled; attempt++) {
        try {
          await interviewService.registerMobilePairing(interview.id, mobileToken);
          return;
        } catch (err) {
          // Refused outright (the interview has started, or pairing was closed):
          // trying again cannot change the answer.
          if (extractApiError(err).status === 403) return;
          console.warn(`Could not register the phone pairing (attempt ${attempt} of 5):`, err);
          await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [interview?.id, mobileToken]);

  /**
   * Show the phone step as soon as there is a token to encode.
   *
   * It used to appear only after the candidate pressed Start once, so the first
   * press never started anything — and a candidate who had read the rules,
   * taken their photo and scanned their room met a QR code they had not been
   * told to expect, on a screen that had just refused to begin. The step is now
   * one of the things they work through, and Start means start.
   */
  useEffect(() => {
    if (mobileToken) setIsSetupActive(true);
  }, [mobileToken]);

  /**
   * The phone's verification, read from the server.
   *
   * There is no live connection to the phone any more, so this is the only way the page learns that the phone has
   * been scanned and that its room scan is done: it asks the server every few seconds until both are on record.
   */
  useEffect(() => {
    if (!interview?.id || !mobileToken || mobileVerified || mobileSkipped) return;
    let cancelled = false;
    const check = async () => {
      try {
        const res = await interviewService.getMobilePairingState(interview.id, mobileToken);
        if (cancelled) return;
        // Scanned and on the page, but the room scan is not done yet.
        if (res.data?.connected) setMobileConnected(true);
        if (res.data?.verified) {
          setMobileConnected(true);
          setMobileVerified(true);
          showToast(MESSAGES.interview.mobileVerified, 'success');
        }
      } catch {
        // Not reachable this time; the next tick asks again.
      }
    };
    // Quick at first, when the candidate has just scanned and is waiting; slower after a minute. Skipped
    // while the tab is hidden, so a page left open in the background costs nothing.
    const startedAt = Date.now();
    let timer = 0;
    const schedule = () => {
      const delay = Date.now() - startedAt < 60_000 ? 5000 : 15_000;
      timer = window.setTimeout(async () => {
        if (!document.hidden) await check();
        if (!cancelled) schedule();
      }, delay);
    };
    schedule();
    void check();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interview?.id, mobileToken, mobileVerified, mobileSkipped]);

  /**
   * Once the phone is verified, keep asking whether it is still checking in. A phone swiped out of the recent
   * apps, or a camera taken away, stops checking in; the page then says so, and the server files the same
   * absence for the reviewer (see MobileDisconnectWatcher). The interview carries on either way.
   */
  useEffect(() => {
    if (!interview?.id || !mobileToken || !mobileVerified || mobileSkipped) return;
    let cancelled = false;
    let wasLost = false;
    const check = async () => {
      if (document.hidden) return;
      try {
        const res = await interviewService.getMobilePairingState(interview.id, mobileToken);
        if (cancelled) return;
        const lost = !res.data?.connected;
        setMobileConnected(!lost);
        if (lost && !wasLost) {
          showToast(STRINGS.candidateInterview.toast.phoneDisconnected, 'warning');
        } else if (!lost && wasLost) {
          showToast(STRINGS.candidateInterview.toast.phoneBack, 'success');
        }
        wasLost = lost;
      } catch {
        // Not reachable this time; the next tick asks again.
      }
    };
    const timer = window.setInterval(check, 10_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interview?.id, mobileToken, mobileVerified, mobileSkipped]);

  const getMobileBaseUrl = () => {
    // Use environment variable or fallback to window.location.origin (for desktop)
    const localIp = import.meta.env.VITE_LOCAL_IP;
    if (localIp) {
      return `http://${localIp}:5173`;
    }
    return window.location.origin;
  };

  /**
   * Skipping the phone closes pairing at once, not at Start: until now the code kept working while the
   * box was ticked, so a phone could still be scanned in. A closed token cannot be reopened, so
   * unticking issues a new one (registered by the effect above) and the old code is dead.
   */
  const handleMobileSkippedChange = (skipped: boolean) => {
    setMobileSkipped(skipped);
    if (!interview?.id || !mobileToken) return;
    if (skipped) {
      interviewService.revokeMobilePairing(interview.id, mobileToken).catch((err) => {
        console.warn('Could not close phone pairing:', err);
      });
    } else {
      setMobileConnected(false);
      setMobileToken(uuidv4());
    }
  };

  /**
   * Whether Begin has been pressed and is still being worked through (screen picker, camera, server start).
   *
   * The screen picker is the slow part, and nothing on the page said the press had registered. A candidate who
   * took their time choosing the screen pressed Begin again, which opened a second picker and sent a second
   * start to the server while the first was still waiting. One press runs once, and the button says it is busy.
   */
  const beginningRef = useRef(false);
  const [beginning, setBeginning] = useState(false);

  // Start interview handler
  const handleStartInterview = async () => {
    if (beginningRef.current) return;
    beginningRef.current = true;
    setBeginning(true);
    try {
      await beginInterview();
    } finally {
      beginningRef.current = false;
      setBeginning(false);
    }
  };

  const beginInterview = async () => {
    if (!interview || !user?.email) return;

    if (!mobileVerified) {
      // Where pairing is required, this is a wall rather than a prompt —
      // otherwise the second camera is only ever advisory and an interview can
      // be sat with the step skipped and nothing recording that it was.
      if (PROCTORING_CONFIG.mobileCompanion.required) {
        showToast(MESSAGES.interview.mobileRequired, 'warning');
        return;
      }
      // The waiver has to have been ticked. The pre-start screen keeps the
      // button shut until it is, and this is the same rule stated where the
      // interview actually begins.
      if (!mobileSkipped) {
        showToast(MESSAGES.interview.mobileSkipNotConfirmed, 'warning');
        return;
      }
      // Pairing closes here. Without this the QR code kept working: a phone scanned a
      // minute into the interview recorded and uploaded as a second camera, so an
      // interview that began with one camera finished with two.
      if (mobileToken) {
        try {
          await interviewService.revokeMobilePairing(interview.id, mobileToken);
        } catch (err) {
          console.warn('Could not close phone pairing:', err);
        }
      }
      setMobileVerified(true);
      showToast(MESSAGES.interview.proceedingWithoutRoom, 'info');
    }

    stopInstruction();
    try {
      // The models are a multi-megabyte download; fetching them for a check
      // that is switched off spends the candidate's bandwidth on nothing.
      if (PROCTORING_CONFIG.eyeDetection.enabled) await loadModels();

      // The screen is shared before the interview is started, not after.
      //
      // It used to be requested once the first question was already on its way, so
      // an interview was running — asking questions, with the clock going — before
      // anything was being watched, and a candidate who dismissed the picker simply
      // carried on without it. Now the interview does not begin until the entire
      // screen is being shared.
      let screenSurface: string | undefined;
      if (PROCTORING_CONFIG.recording.screen.required) {
        try {
          const shared = await startScreenRecording();
          screenSurface = shared.getVideoTracks()[0]?.getSettings?.().displaySurface;
          setScreenPermission('granted');
        } catch (err) {
          setScreenPermission('denied');
          showToast(
            err instanceof ScreenSurfaceError
              ? STRINGS.candidateInterview.toast.beginWrongSurface
              : STRINGS.candidateInterview.toast.beginScreenRequired,
            'warning',
          );
          return;
        }
      }

      // Fullscreen comes after the share, and before the interview starts. The screen picker takes the browser out
      // of fullscreen, so entering it first meant the page dropped out as the interview began, the "return to
      // fullscreen" box appeared over an interview that was already running behind it, and the candidate had to do
      // it twice. Now it is entered once, here, and nothing starts until it is on.
      if (PROCTORING_CONFIG.fullscreen.enabled && !document.fullscreenElement) {
        await enterFullscreen();
        // The picker can use up the click that allows this. The notice on screen has a button for it; wait for it.
        const deadline = Date.now() + 5 * 60 * 1000;
        setAwaitingFullscreen(true);
        while (!document.fullscreenElement && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
        setAwaitingFullscreen(false);
        if (!document.fullscreenElement) {
          abortScreenRecording();
          setScreenPermission('prompt');
          showToast(STRINGS.candidateInterview.toast.enterFullscreen, 'warning');
          return;
        }
      }

      const started = await voiceInterview.startInterview({
        email: user.email,
        jobPrefix: interview.jobPrefix,
        // The interview this screen is showing. Without it the server picked
        // the most recently assigned one, so a candidate with a repeat L2 and
        // an L3 outstanding could start the round they had not chosen.
        scheduleId: interview.id,
        mobileToken: mobileToken || undefined,
      });
      if (!started) {
        // The interview did not start. The screen share was taken for it; drop it
        // rather than leave a recording of nothing, and let them try again.
        abortScreenRecording();
        setScreenPermission('prompt');
        return;
      }
      // Said out loud, because the candidate's own read on a reload is that
      // they have lost the interview. The transcript reappearing behind the
      // toast is the proof, but the reassurance should not depend on them
      // noticing it.
      if (started?.resumed) {
        showToast(MESSAGES.interview.resumed, 'info');
      }
      interviewRunningRef.current = true;
      fullscreenExitsAtStartRef.current = fullscreenExitsRef.current;
      // The recording audit, from the first moment. Says what this deployment
      // requires, so a reviewer who finds no recording can tell "it was
      // switched off" from "it was required and did not happen" — the two
      // look identical on the results page otherwise.
      voiceInterview.sendProctoringEvent(
        'recording_policy',
        `Camera recording: ${PROCTORING_CONFIG.recording.camera.required ? 'required' : 'not required (switched off by configuration)'}. ` +
          `Screen recording: ${PROCTORING_CONFIG.recording.screen.required ? 'required' : 'not required (switched off by configuration)'}. ` +
        `Phone recording: ${PROCTORING_CONFIG.recording.mobile.required ? 'required whenever a phone is paired' : 'not required (switched off by configuration)'}.`,
      );

      // The camera is opened when anything wants it: the recording, the face
      // check, or the plain requirement that it be on. Where nothing does, the
      // candidate is not prompted for it at all.
      if (cameraStreamWanted) {
        try {
          // Asked for explicitly rather than left to the browser, which
          // picks up to 720p30 — a resolution nothing here needs and every
          // byte of which has to be uploaded over a candidate's own
          // connection. `ideal` rather than `exact`: a webcam that cannot
          // offer this should still record at whatever it has, not refuse.
          const mediaStream = await startVideoRecording({
            audio: MIC_AUDIO_CONSTRAINTS,
            video: {
              width: { ideal: PROCTORING_CONFIG.recording.camera.width },
              height: { ideal: PROCTORING_CONFIG.recording.camera.height },
              frameRate: { ideal: PROCTORING_CONFIG.recording.camera.frameRate },
            },
          });
          if (videoRef.current && mediaStream) {
            videoRef.current.muted = true;
            videoRef.current.srcObject = mediaStream;
            void videoRef.current.play().catch(() => {});
            if (PROCTORING_CONFIG.eyeDetection.enabled) startDetection(videoRef.current);
          }
          if (PROCTORING_CONFIG.recording.camera.required) {
            voiceInterview.sendProctoringEvent('camera_recording_started', 'Camera recording started');
          }
          // Whether the browser really cleaned the microphone, on the record. A
          // device or browser that cannot suppress noise carries on without saying
          // so, and a reviewer hearing a noisy recording should be able to tell that
          // from an unprocessed one.
          const mic = micProcessingReport(mediaStream);
          voiceInterview.sendProctoringEvent('mic_processing', describeMicProcessing(mic));
          if (mediaStream && mediaStream.getAudioTracks().length > 0 && !mic.suppressed) {
            showToast(
              STRINGS.candidateInterview.toast.noiseReduction,
              'warning',
            );
          }
        } catch (err) {
          showToast(MESSAGES.interview.videoRecordFailed, 'warning');
          if (PROCTORING_CONFIG.recording.camera.required) {
            const why = err instanceof DOMException ? `${err.name}: ${err.message}` : String(err);
            voiceInterview.sendProctoringEvent(
              'camera_recording_not_started',
              `Camera recording is required but could not start (${why})`,
            );
          }
        }
      }
      if (PROCTORING_CONFIG.recording.screen.required) {
        voiceInterview.sendProctoringEvent(
          'screen_recording_started',
          `Screen recording started (${screenSurface ?? 'surface not reported by this browser'})`,
        );
        // A second display is a way to show something the recording never sees.
        // Recorded for the reviewer, not charged: plenty of honest candidates have
        // two monitors.
        if ((window.screen as Screen & { isExtended?: boolean }).isExtended) {
          voiceInterview.sendProctoringEvent(
            'multiple_displays',
            'More than one display is connected. Only the shared screen is recorded.',
          );
        }
      }
      // Started only now that capture is under way. Anchored to the start the server recorded, so reloading the
      // page does not set the clock back to zero.
      const startedAtMs = started?.startedAt ? parseServerInstant(started.startedAt).getTime() : NaN;
      startElapsedAt(Number.isNaN(startedAtMs) ? undefined : startedAtMs);
    } catch (err) {
      console.error(err);
    }
  };

  // Helper functions
  const getWarningColor = () => {
    if (totalWarnings >= 4) return 'text-red-500';
    if (totalWarnings >= 2) return 'text-amber-500';
    return 'text-emerald-500';
  };
  const getStepStatus = (step: 'ending' | 'uploading-screen') => {
    const order: PostCompletionStep[] = ['ending', 'uploading-screen', 'done'];
    const currentIdx = order.indexOf(postCompletionStep);
    const stepIdx = order.indexOf(step);
    if (stepIdx < currentIdx) return 'done';
    if (stepIdx === currentIdx) return 'active';
    return 'pending';
  };
  // What the candidate is told about how the interview ended: a thank-you when the interviewer closed it, and
  // otherwise a plain statement that it was submitted and why.
  const endCause = endCauseRef.current ?? voiceInterview.endReason;
  const endMessage = (() => {
    switch (endCause) {
      case 'ai_closed':
        return STRINGS.interviewEnd.aiClosed;
      case 'question_limit':
        return STRINGS.interviewEnd.questionLimit;
      case 'time_up':
        return STRINGS.interviewEnd.timeUp;
      case 'candidate_ended':
        return STRINGS.interviewEnd.candidateEnded;
      case 'no_response_after_skips':
      case 'inactivity':
        return STRINGS.interviewEnd.noResponse;
      case null:
      case undefined:
        return STRINGS.interviewEnd.unknown;
      default:
        return STRINGS.interviewEnd.other(endCause.replace(/^./, (c) => c.toUpperCase()));
    }
  })();

  if (loadingInterview) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 size={36} className="animate-spin text-[var(--primary)]" />
      </div>
    );
  }
  if (!interview) {
    return (
      <div className="text-center py-16">
        <p className="text-lg text-[var(--textSecondary)]">{STRINGS.candidateInterview.noInterviewData}</p>
        <Button className="mt-4" onClick={() => navigate(ROUTES.CANDIDATE.INTERVIEWS)}>
          {STRINGS.candidateInterview.backToInterviews}
        </Button>
      </div>
    );
  }

  const isCountdownActive = instructionCountdown > 0;
  const canStartInterview = !isCountdownActive && micPermission !== 'denied';

  // The box asking the candidate back into fullscreen. Shown over the running interview, and over the setup screen
  // while Begin is waiting for fullscreen (the interview has not started then, so the main screen is not on show).
  const fullscreenNotice = (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center backdrop-blur-sm p-4">
      <div className="bg-[var(--cardBg)] rounded-2xl p-6 sm:p-8 w-full max-w-md text-center space-y-4 shadow-2xl">
        <div className="w-16 h-16 mx-auto rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
          <Maximize className="w-8 h-8 text-amber-600 dark:text-amber-400" />
        </div>
        <h2 className="text-xl font-bold text-[var(--text)]">{STRINGS.candidateInterview.fullscreenRequired}</h2>
        <p className="text-sm text-[var(--textSecondary)]">{STRINGS.candidateInterview.fullscreenPrompt}</p>
        <Button onClick={enterFullscreen} size="lg">{STRINGS.candidateInterview.returnToFullscreen}</Button>
      </div>
    </div>
  );

  // Pre-start screen with QR code.
  //
  // 'error' belongs here too. It used to fall through to the main interview
  // screen, which then rendered an empty transcript, "Q: 0" and a permanent
  // "Connection lost. Reconnecting..." banner — so a start that failed on the
  // server (a job with no interview questions uploaded, say) looked to the
  // candidate like their internet had dropped. Back on this screen the server's
  // own message is shown and Start can be pressed again.
  if (
    voiceInterview.state === 'pre-start' ||
    voiceInterview.state === 'starting' ||
    voiceInterview.state === 'error'
  ) {
    return (
      <>
      {PROCTORING_CONFIG.fullscreen.enabled && !isFullscreen && awaitingFullscreen && fullscreenNotice}
      <InterviewPreStartScreen
        jobPrefix={interview.jobPrefix}
        isSetupActive={isSetupActive}
        mobileConnected={mobileConnected}
        mobileVerified={mobileVerified}
        mobileConnectUrl={`${getMobileBaseUrl()}/mobile-connect?token=${mobileToken}`}
        isSpeaking={isSpeaking}
        onToggleAudio={toggleInstructionAudio}
        isCountdownActive={isCountdownActive}
        instructionCountdown={instructionCountdown}
        micPermission={micPermission}
        cameraPermission={cameraPermission}
        mobileRequired={PROCTORING_CONFIG.mobileCompanion.required}
        mobileSkipped={mobileSkipped}
        onMobileSkippedChange={handleMobileSkippedChange}
        error={voiceInterview.error ?? undefined}
        starting={voiceInterview.state === 'starting' || beginning}
        canStartInterview={canStartInterview}
        onStart={handleStartInterview}
        scheduleId={interview.id}
        candidateEmail={user?.email ?? ''}
        capturesReady={capturesReady}
        onCapturesReadyChange={setCapturesReady}
        attemptStatus={interview.attemptStatus}
        demoCompleted={Boolean((location.state as { demoCompleted?: boolean } | null)?.demoCompleted)}
        onStartDemo={
          interview.attemptStatus === 'NOT_ATTEMPTED'
            ? () => {
                stopInstruction();
                navigate(ROUTES.CANDIDATE.INTERVIEW_DEMO, {
                  state: { interview, from: 'pre-start' },
                });
              }
            : undefined
        }
      />
      </>
    );
  }


  const isBotSpeaking = voiceInterview.isInterviewerSpeaking;
  const isBotListening = voiceInterview.isRecording || voiceInterview.state === 'answering';
  const isBotProcessing = voiceInterview.state === 'processing';
  const liveBotAmplitude = isBotSpeaking
    ? voiceInterview.amplitude
    : isBotListening
      ? Math.min(1, (voiceInterview.audioLevel ?? 0) / 100)
      : 0;
  const botStatusLabel =
    voiceInterview.state === 'completed'
      ? STRINGS.candidateInterview.chat.complete
      : voiceInterview.state === 'reviewing'
        ? STRINGS.answerReview.title
        : interviewerAnimation.profile.label;
  const botStatusHint =
    voiceInterview.state === 'completed'
      ? STRINGS.candidateInterview.chat.generatingEvaluation
      : voiceInterview.state === 'reviewing'
        ? STRINGS.answerReview.hint
        : interviewerAnimation.profile.hint;
  const showCodingWorkspace =
    voiceInterview.isCodingQuestion && voiceInterview.state !== 'completed' && !postCompletionStep;
  const lastInterviewerIndex = (() => {
    for (let i = voiceInterview.conversation.length - 1; i >= 0; i--) {
      if (voiceInterview.conversation[i].role === 'interviewer') return i;
    }
    return -1;
  })();
  const lastCandidateIndex = (() => {
    for (let i = voiceInterview.conversation.length - 1; i >= 0; i--) {
      if (voiceInterview.conversation[i].role === 'candidate') return i;
    }
    return -1;
  })();
  const activeInterviewerEntry =
    lastInterviewerIndex >= 0 ? voiceInterview.conversation[lastInterviewerIndex] : null;
  const latestSystemNotice = (() => {
    const anchor = Math.max(lastInterviewerIndex, lastCandidateIndex);
    for (let i = voiceInterview.conversation.length - 1; i > anchor; i--) {
      if (voiceInterview.conversation[i].role === 'system') return voiceInterview.conversation[i];
    }
    return null;
  })();

  const interviewRoundLabel =
    interview.roundLabel ??
    (interview.round ? INTERVIEW_ROUND_LABELS[interview.round] : undefined);
  const questionCountLabel = STRINGS.candidateInterview.topBar.questionsShort(
    voiceInterview.questionsAsked,
  );

  const wordTokens = activeInterviewerEntry
    ? (activeInterviewerEntry.content.match(/\S+\s*/g) ?? [])
    : [];
  const isWordGated =
    Boolean(activeInterviewerEntry) &&
    (voiceInterview.isPlaying ||
      voiceInterview.awaitingMoreChunks ||
      voiceInterview.awaitingInterviewerAudio);
  const visibleWordCount = isWordGated
    ? voiceInterview.isPlaying || voiceInterview.awaitingMoreChunks
      ? Math.min(wordTokens.length, Math.max(0, voiceInterview.spokenWordCount))
      : 0
    : wordTokens.length;
  const displayedQuestionText = isWordGated
    ? wordTokens.slice(0, visibleWordCount).join('')
    : (activeInterviewerEntry?.content ?? '');
  const isRevealingWords = isWordGated && visibleWordCount < wordTokens.length;

  const currentQuestionCard = (
    <div className="w-full max-w-2xl mx-auto space-y-2.5">
      {latestSystemNotice && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 px-4 py-2.5 text-sm text-amber-800 dark:text-amber-200"
        >
          {latestSystemNotice.content}
        </div>
      )}

      {voiceInterview.state === 'completed' && !postCompletionStep ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--cardBg)] px-5 py-4 text-center shadow-sm">
          <Badge variant="success" size="lg">{STRINGS.candidateInterview.chat.complete}</Badge>
          <p className="mt-2 text-sm text-[var(--textSecondary)]">
            {STRINGS.candidateInterview.chat.generatingEvaluation}
          </p>
        </div>
      ) : voiceInterview.state === 'processing' && !voiceInterview.streamingText && !isWordGated ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--cardBg)] px-5 py-4 shadow-sm flex items-center justify-center gap-2.5 text-[var(--textSecondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
          <span className="text-sm font-medium">{STRINGS.candidateInterview.chat.processing}</span>
        </div>
      ) : activeInterviewerEntry ? (
        <div
          aria-live="polite"
          className={`rounded-2xl border px-4 py-3.5 sm:px-5 sm:py-4 shadow-sm transition-colors ${
            isBotSpeaking || activeInterviewerEntry.isStreaming || isRevealingWords
              ? 'border-indigo-300/80 bg-indigo-50/70 dark:border-indigo-500/40 dark:bg-indigo-950/35'
              : 'border-[var(--border)] bg-[var(--cardBg)]'
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--textTertiary)]">
              {isBotSpeaking && <Volume2 size={12} className="text-indigo-500 animate-pulse" />}
              <span>{voiceInterview.interviewerName}</span>
            </span>
            <span className="text-[11px] font-medium text-[var(--textTertiary)]">
              {questionCountLabel}
            </span>
          </div>
          {isWordGated && visibleWordCount === 0 ? (
            <div className="flex items-center gap-2 py-1 text-sm text-[var(--textSecondary)]">
              <Volume2 size={14} className="text-indigo-500 animate-pulse" />
              <span>Speaking...</span>
            </div>
          ) : (
            <p className="max-h-36 sm:max-h-44 overflow-y-auto text-sm sm:text-base leading-relaxed text-[var(--text)] whitespace-pre-wrap">
              {displayedQuestionText}
              {isRevealingWords && (
                <span
                  className="inline-block w-1.5 h-4 ml-1 align-middle bg-indigo-500 rounded-full animate-pulse"
                  aria-hidden="true"
                />
              )}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );

  // Main interview screen
  return (
    // Locked to the viewport on a desktop, where the transcript and the sidebar
    // each scroll in their own right. Below that breakpoint the two stack and
    // the page scrolls as one — `h-screen overflow-hidden` there simply cut the
    // sidebar, and with it the camera preview and the warning count, off the
    // bottom of the screen with no way to reach them.
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[var(--background)] flex flex-col">
      {/* Disconnect banner.
          Gated on hasEverConnected: before the socket has connected once there
          is nothing to have lost, and saying otherwise sent candidates chasing
          their wifi over a server-side failure. */}
      {voiceInterview.hasEverConnected && !voiceInterview.isWsConnected
        && voiceInterview.state !== 'completed' && !postCompletionStep && (
        <div className="bg-red-600 text-white text-center py-2 px-4 text-sm font-medium flex items-center justify-center gap-2 z-50">
          <WifiOff size={16} />
          {/* From state, not the service field: that was read during render and
              so never updated as attempts climbed. */}
          <span>Connection lost. Reconnecting... (attempt {voiceInterview.reconnectAttempts})</span>
          <Loader2 size={14} className="animate-spin" />
        </div>
      )}

      {/* Another window took this interview over. Nothing here works any more, and nothing dismisses this but
          leaving, which also stops the camera and screen recording this window started. */}
      <Modal
        isOpen={voiceInterview.sessionReplaced}
        onClose={() => undefined}
        title={STRINGS.sessionReplaced.title}
        size="sm"
        footer={
          <Button onClick={() => navigate(ROUTES.CANDIDATE.INTERVIEWS)}>{STRINGS.sessionReplaced.action}</Button>
        }
      >
        <p className="text-sm text-[var(--textSecondary)]">{STRINGS.sessionReplaced.body}</p>
      </Modal>

      {/* "Time is up" on a coding question: send the notepad now, or take a little longer. Not dismissable, so the
          choice is made by the candidate or, failing that, by the countdown. */}
      <Modal
        isOpen={codingTimeUpOpen}
        onClose={() => undefined}
        title={STRINGS.codingTimeUp.title}
        size="sm"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            {extensionsUsedRef.current < APP_CONFIG.INTERVIEW_CODING_MAX_EXTENSIONS && (
              <Button
                variant="outline"
                onClick={() => {
                  extensionsUsedRef.current += 1;
                  setCodingTimeUpOpen(false);
                  questionTimer.extend(APP_CONFIG.INTERVIEW_CODING_EXTENSION_SECONDS);
                  startInactivityTimers();
                }}
              >
                {STRINGS.codingTimeUp.more(Math.round(APP_CONFIG.INTERVIEW_CODING_EXTENSION_SECONDS / 60))}
              </Button>
            )}
            <Button onClick={submitAfterTimeUp} disabled={!voiceInterview.codeContent.trim()}>
              {STRINGS.codingTimeUp.submit}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-[var(--textSecondary)]">
          {voiceInterview.codeContent.trim()
            ? STRINGS.codingTimeUp.body(codingTimeUpSeconds)
            : STRINGS.codingTimeUp.emptyBody(codingTimeUpSeconds)}
        </p>
        {extensionsUsedRef.current >= APP_CONFIG.INTERVIEW_CODING_MAX_EXTENSIONS && (
          <p className="mt-2 text-xs text-[var(--textTertiary)]">{STRINGS.codingTimeUp.noMore}</p>
        )}
      </Modal>

      {/* "Still there?" — shown after a long silence or a run of skipped questions. Confirming carries on;
          if it goes unanswered the interview is closed when the countdown reaches zero. It cannot be dismissed
          any other way, so silence is never mistaken for an answer. */}
      <Modal
        isOpen={stillThereOpen}
        onClose={() => undefined}
        title={STRINGS.stillThere.title}
        size="sm"
        footer={
          <Button
            onClick={() => {
              setStillThereOpen(false);
              // The 60-second nudge is not an answer, so confirming it must not wipe the unanswered-question count.
              if (stillThereCauseRef.current === 'idle') return;
              questionTimer.resetSkipCounter();
              startInactivityTimers();
            }}
          >
            {STRINGS.stillThere.confirm}
          </Button>
        }
      >
        <p className="text-sm text-[var(--textSecondary)]">
          {stillThereCauseRef.current === 'idle' ? (
            STRINGS.stillThere.idle(APP_CONFIG.INTERVIEW_MAX_CONSECUTIVE_SKIPS)
          ) : (
            <>
              {stillThereCauseRef.current === 'no_response_after_skips'
                ? STRINGS.stillThere.afterSkips
                : STRINGS.stillThere.afterSilence}{' '}
              {STRINGS.stillThere.confirmPrompt} <strong>{stillThereSeconds}s</strong>
              {STRINGS.stillThere.consequence}
            </>
          )}
        </p>
      </Modal>

      {/* The rules, on demand and in the same shape the instructions used.
          contained={false} because the interview runs fullscreen with no app
          chrome to keep clear of — contained would offset it against a sidebar
          that is not there. */}
      <Modal
        isOpen={showRules}
        onClose={() => setShowRules(false)}
        title={STRINGS.candidateInterview.topBar.rulesModalTitle}
        size="lg"
        contained={false}
        footer={<Button onClick={() => setShowRules(false)}>{STRINGS.candidateInterview.topBar.backToInterview}</Button>}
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

      {/* Post-completion overlay */}
      {postCompletionStep && (
        <div className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center backdrop-blur-sm p-4">
          <div className="bg-[var(--cardBg)] rounded-2xl p-6 sm:p-8 max-w-md w-full space-y-5 shadow-2xl">
            {/* The submission, stated first and on its own. It is complete the
                moment the interview ends and does not depend on anything
                below — a candidate watching an upload bar had no way to know
                their answers were already safely in, and a failed upload read
                as a failed interview. */}
            <div className="text-center">
              {getStepStatus('ending') === 'done' ? (
                <>
                  <CheckCircle2 size={36} className="mx-auto mb-2 text-emerald-500" />
                  <h2 className="text-xl font-bold text-[var(--text)]">{STRINGS.interviewEnd.submittedTitle}</h2>
                  <p className="mt-1 text-sm text-[var(--textSecondary)]">
                    {STRINGS.candidateInterview.answersSaved}
                  </p>
                </>
              ) : (
                <>
                  <Loader2 size={36} className="mx-auto mb-2 animate-spin text-blue-500" />
                  <h2 className="text-xl font-bold text-[var(--text)]">{STRINGS.candidateInterview.submitting}</h2>
                </>
              )}
            </div>

            {/* Said once and plainly. The recordings are not the candidate's
                to wait on: they upload in the background and, if the tab is
                closed first, are finished the next time the app is opened. */}
            {getStepStatus('ending') === 'done' && (
              <p className="rounded-xl bg-[var(--surface1)] p-3 text-center text-xs text-[var(--textSecondary)]">
                {STRINGS.candidateInterview.recordingSavingInBackground}
              </p>
            )}

            {getStepStatus('ending') === 'done' && (
              <p className="text-center text-sm text-[var(--text)]">{endMessage}</p>
            )}

            {postCompletionStep === 'done' && (
              <Button className="w-full" onClick={() => navigate(ROUTES.CANDIDATE.INTERVIEWS)}>
                {STRINGS.candidateInterview.backToMyInterviews}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Early end confirmation */}
      <ConfirmDialog
        isOpen={showEndConfirm}
        onClose={() => setShowEndConfirm(false)}
        onConfirm={() => {
          endCauseRef.current = 'candidate_ended';
          runPostCompletionFlow(false);
        }}
        title={STRINGS.candidateInterview.endEarly.title}
        message={STRINGS.candidateInterview.endEarly.message}
        confirmText={STRINGS.candidateInterview.endEarly.confirm}
        cancelText={STRINGS.candidateInterview.endEarly.cancel}
        variant="warning"
      />

      {/* Fullscreen enforcement. Gated on the switch: with fullscreen disabled
          the interview never asks for it, so this overlay sat over the whole
          screen from the first frame with a button that put the candidate into
          a mode the deployment had turned off. */}
      {PROCTORING_CONFIG.fullscreen.enabled && !isFullscreen
        && voiceInterview.state !== 'completed' && !postCompletionStep && fullscreenNotice}


      {/* Top bar */}
      <div className="sticky top-0 z-20 bg-[var(--cardBg)] border-b border-[var(--border)] px-3 sm:px-4 py-2 sm:py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 w-full">
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <Badge variant="info">{STRINGS.candidateInterview.topBar.voiceInterview}</Badge>
            <span className="truncate text-sm text-[var(--textSecondary)]">{interview.jobPrefix}</span>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
            {isScreenRecording && (
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800">
                <Monitor size={12} className="text-red-500" />
                <span className="text-xs text-red-600 dark:text-red-400 font-medium">{STRINGS.candidateInterview.topBar.screenRec}</span>
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
              </div>
            )}
            {screenPermission === 'denied' && (
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                <Monitor size={12} className="text-amber-500" />
                <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">{STRINGS.candidateInterview.topBar.screenOff}</span>
              </div>
            )}
            <div className="flex items-center gap-1">
              {voiceInterview.isWsConnected ? <Wifi size={14} className="text-emerald-500" /> : <WifiOff size={14} className="text-red-500" />}
            </div>
            <span className="text-xs text-[var(--textSecondary)]">{STRINGS.candidateInterview.topBar.questionsShort(voiceInterview.questionsAsked)}</span>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg font-mono text-sm font-semibold bg-[var(--surface1)] text-[var(--text)]">
              {/* Counts up from 0:00, as the L2 and L3 rounds are run. The
                  deadline underneath is still a countdown to the server's
                  expiry — only what is shown is elapsed time, and the red
                  warning still means five minutes remain. */}
              <Clock size={16} /> {formatTimer(elapsedSeconds)}
            </div>
            {/* The warning pill and its breakdown, as the exam shows them —
                and, like the exam's, listing only the checks that are actually
                switched on. A counter for a check that never runs reads as a
                score the candidate cannot affect. */}
            <div className="relative group">
              <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface1)] cursor-default ${getWarningColor()}`}>
                {/* A count, not a countdown. It read "2/999999", which is
                    both meaningless and — while the server still terminated
                    at five — actively misleading. */}
                <Shield size={14} /> <span className="text-xs font-semibold">{totalWarnings}</span>
              </div>
              <div className="absolute right-0 top-full mt-2 w-64 bg-[var(--cardBg)] rounded-lg shadow-lg border border-[var(--border)] p-3 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-30">
                <p className="text-xs font-semibold text-[var(--text)] mb-2">{STRINGS.candidateInterview.topBar.warningBreakdown}</p>
                <div className="space-y-1.5 text-xs text-[var(--textSecondary)]">
                  {PROCTORING_CONFIG.eyeDetection.enabled && (
                    <div className="flex justify-between"><span>{STRINGS.candidateInterview.topBar.faceEye}</span><span className="font-mono">{faceWarnings}</span></div>
                  )}
                  {PROCTORING_CONFIG.fullscreen.enabled && (
                    <div className="flex justify-between"><span>{STRINGS.candidateInterview.topBar.fullscreenExits}</span><span className="font-mono">{fullscreenWarnings}</span></div>
                  )}
                  <div className="flex justify-between"><span>{STRINGS.candidateInterview.topBar.devTools}</span><span className="font-mono">{devToolsCount}</span></div>
                </div>
                <p className="mt-2 text-[11px] text-[var(--textSecondary)] border-t border-[var(--border)] pt-2">
                  {STRINGS.candidateInterview.topBar.warningNote}
                </p>
              </div>
            </div>
            {/* Sending code is always one click away, top right, wherever the notepad has scrolled to: the button
                under the notepad was off-screen and candidates could not find it. */}
            {codeSubmitShown && (
              <button
                type="button"
                onClick={() => voiceInterview.submitAnswer()}
                disabled={codeSubmitDisabled}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
                title={codeSubmitDisabled ? STRINGS.candidateInterview.chat.submitCodeHint : undefined}
              >
                <Send size={14} /> <span className="hidden sm:inline">{STRINGS.candidateInterview.chat.submitCode}</span>
              </button>
            )}
            <button
              onClick={() => setShowRules(true)}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[var(--surface1)] text-[var(--textSecondary)] hover:bg-[var(--surface2)] hover:text-[var(--text)] text-sm font-medium transition-colors"
              title={STRINGS.candidateInterview.topBar.rulesTitle}
            >
              <BookOpen size={14} /> <span className="hidden sm:inline">{STRINGS.candidateInterview.topBar.rules}</span>
            </button>
            {/* Solid red, so it reads as the live, final action it is: the faint tint it had looked disabled. */}
            <button onClick={() => setShowEndConfirm(true)} disabled={!!postCompletionStep} className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-red-600 text-white shadow-sm hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold transition-colors">
              <LogOut size={14} /> {STRINGS.candidateInterview.topBar.end}
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col lg:flex-row w-full min-h-0">
        {/* Left Column. min-w-0 so a long transcript line or a wide code editor
            shrinks the column rather than pushing the sidebar off-screen — a
            flex child defaults to min-width:auto, which is what let the editor
            overlap the sidebar at narrow widths. */}
        {/* The column scrolls as a whole. It used to be a fixed-height flex
            column inside `lg:overflow-hidden`: once the code editor was open,
            the avatar, the editor and the controls together came to more than
            the viewport, and the mic controls were simply clipped off the
            bottom with no way to scroll to them. Now anything that does not
            fit scrolls, and the two things that must always be reachable —
            who is speaking, and the mic — are pinned to the top and bottom. */}
        {/* Left Column: L2/L3 Video-Call Stage showing the interactive AI interviewer
            and ONLY the current question (no full chat history), with sticky bottom controls. */}
        <div ref={columnRef} className="relative flex-1 flex flex-col min-w-0 lg:min-h-0 lg:overflow-hidden">
          {showCodingWorkspace ? (
            <>
              {/* Compact video-call bar while the coding workspace is active */}
              <div className="relative z-10 flex flex-shrink-0 items-center justify-center border-b border-[var(--border)] bg-[var(--background)] px-3 py-2 sm:px-4 sm:py-2.5">
                <AIAvatar
                  isSpeaking={isBotSpeaking}
                  isListening={isBotListening}
                  isThinking={isBotProcessing}
                  amplitude={liveBotAmplitude}
                  animationState={interviewerAnimation.animationState}
                  appreciationBoost={interviewerAnimation.appreciationBoost}
                  expressionAdjustments={interviewerAnimation.expressionAdjustments}
                  playbackTelemetryRef={voiceInterview.playbackTelemetryRef}
                  candidateAudioLevel={voiceInterview.audioLevel ?? 0}
                  size="sm"
                  layout="inline"
                  interviewerName={voiceInterview.interviewerName}
                  roundLabel={interviewRoundLabel}
                  questionCountLabel={questionCountLabel}
                  statusLabel={botStatusLabel}
                  statusHint={botStatusHint}
                />
              </div>

              {/* Current coding question + code editor */}
              <div className="relative flex-1 min-h-[16rem] max-h-[58dvh] lg:max-h-none lg:min-h-0 overflow-y-auto p-3 sm:p-5 space-y-3">
                {currentQuestionCard}
                <div
                  ref={codingSectionRef}
                  className="min-w-0 space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-2 sm:p-3"
                >
                  <CodingEditor
                    code={voiceInterview.codeContent}
                    onCodeChange={voiceInterview.setCodeContent}
                    disabled={voiceInterview.state === 'processing'}
                    onPasteBlocked={() => {
                      showToast(STRINGS.lockdown.pasteBlocked, 'warning');
                      voiceInterview.sendProctoringEvent('paste_blocked', 'Tried to paste text into the coding notepad');
                    }}
                    onSubmit={() => voiceInterview.submitAnswer()}
                    submitDisabled={codeSubmitDisabled}
                    submitLabel={STRINGS.candidateInterview.chat.submitCode}
                  />
                </div>
              </div>
            </>
          ) : (
            /* Full Video-Call Stage for L2 conversational & L3 behavioral rounds */
            <div className="relative flex-1 min-h-[20rem] lg:min-h-0 overflow-y-auto ai-video-stage-backdrop px-3 py-3 sm:px-6 sm:py-4 flex flex-col">
              <div className="my-auto flex w-full flex-col items-center gap-3">
                <AIAvatar
                  isSpeaking={isBotSpeaking}
                  isListening={isBotListening}
                  isThinking={isBotProcessing}
                  amplitude={liveBotAmplitude}
                  animationState={interviewerAnimation.animationState}
                  appreciationBoost={interviewerAnimation.appreciationBoost}
                  expressionAdjustments={interviewerAnimation.expressionAdjustments}
                  playbackTelemetryRef={voiceInterview.playbackTelemetryRef}
                  candidateAudioLevel={voiceInterview.audioLevel ?? 0}
                  size="lg"
                  layout="stacked"
                  interviewerName={voiceInterview.interviewerName}
                  roundLabel={interviewRoundLabel}
                  questionCountLabel={questionCountLabel}
                  statusLabel={botStatusLabel}
                  statusHint={botStatusHint}
                />
                {currentQuestionCard}
              </div>
            </div>
          )}

          {/* Voice controls: sticky at the bottom middle of the interview column */}
          {voiceInterview.state !== 'completed' && !postCompletionStep && (
            <div className="sticky bottom-0 z-10 lg:static flex-shrink-0 border-t border-[var(--border)] bg-[var(--cardBg)] px-3 py-3 sm:px-4 sm:py-3.5">
              {voiceInterview.transcriptionError && (
                <div className="mb-3 p-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 flex items-center gap-2">
                  <AlertTriangle size={14} className="text-amber-500" />
                  <span className="text-xs text-amber-700 dark:text-amber-300">{STRINGS.candidateInterview.controls.speechNotCaptured(voiceInterview.transcriptionError)}</span>
                </div>
              )}
              {/* No live captions. The words were shown as they were heard, and background noise turned into
                  stray words on the screen, which the candidate then took to be part of their answer. The
                  audio is still recorded and converted to text for the interviewer; the candidate sees only
                  that it is being heard, never the text. */}
              {/* English only. Shown while they are speaking when another language is heard, and after an answer
                  that was not in English, in words a nervous candidate will not misread. */}
              {voiceInterview.languageAlert && (
                <div
                  role="alert"
                  className="mb-3 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-100"
                >
                  <AlertTriangle size={18} className="mt-0.5 flex-shrink-0 text-amber-600 dark:text-amber-300" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{STRINGS.englishOnly.title}</p>
                    <p className="text-sm">
                      {voiceInterview.languageAlert.live
                        ? STRINGS.englishOnly.live
                        : STRINGS.englishOnly.after}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={voiceInterview.dismissLanguageAlert}
                    className="flex-shrink-0 rounded-lg px-2 py-1 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-800/40"
                  >
                    {STRINGS.englishOnly.dismiss}
                  </button>
                </div>
              )}
              {voiceInterview.isRecording && (
                <div className="mb-3 flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface1)] p-3">
                  <Mic size={14} className="text-emerald-500" />
                  <p className="text-sm text-[var(--textSecondary)]">
                    {STRINGS.candidateInterview.controls.listening}
                  </p>
                </div>
              )}
              {voiceInterview.isRecording && (
                <div className="mb-3 flex items-center gap-2">
                  <Mic size={14} className="text-red-500" />
                  <progress
                    className="interview-mic-meter flex-1 h-2 rounded-full overflow-hidden"
                    value={voiceInterview.audioLevel ?? 0}
                    max={100}
                    aria-label="Microphone audio level"
                  />
                  <span className="text-xs text-[var(--textTertiary)] w-8 text-right">{voiceInterview.audioLevel ?? 0}%</span>
                </div>
              )}
              {/* Fixed at the microphone, where it can be: a voice this low is what the speech service mishears. */}
              {voiceInterview.isRecording && voiceInterview.lowVoice && (
                <p role="status" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200">
                  {STRINGS.candidateInterview.lowVoice}
                </p>
              )}
              {questionTimer.isTimerActive && voiceInterview.state === 'active' && !voiceInterview.isInterviewerSpeaking && (
                <div className="mb-3 flex items-center justify-center gap-3">
                  <div className={`flex items-center gap-2 px-4 py-2 rounded-xl border ${questionTimer.secondsLeft <= 10 ? 'bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-700' : questionTimer.secondsLeft <= 20 ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-700' : 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-300 dark:border-emerald-700'}`}>
                    <Timer size={16} className={questionTimer.secondsLeft <= 10 ? 'text-red-500 animate-pulse' : questionTimer.secondsLeft <= 20 ? 'text-amber-500' : 'text-emerald-500'} />
                    <span className={`text-lg font-mono font-bold ${questionTimer.secondsLeft <= 10 ? 'text-red-600 dark:text-red-400' : questionTimer.secondsLeft <= 20 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>{questionTimer.secondsLeft}s</span>
                    <span className={`text-xs ${questionTimer.secondsLeft <= 10 ? 'text-red-500' : questionTimer.secondsLeft <= 20 ? 'text-amber-500' : 'text-emerald-500'}`}>{STRINGS.candidateInterview.controls.toAnswer}</span>
                  </div>
                  {questionTimer.consecutiveSkips > 0 && <span className="text-xs text-amber-500 font-medium">{STRINGS.candidateInterview.controls.skipped(questionTimer.consecutiveSkips, APP_CONFIG.INTERVIEW_MAX_CONSECUTIVE_SKIPS)}</span>}
                </div>
              )}
              {/* The control bar.
                  The mic was an unlabelled circle and the replay control a
                  44px grey one beside it, with the only explanation in 12px
                  tertiary text underneath and the rest in a title attribute no
                  touch device shows. A candidate mid-interview should not have
                  to work out which circle talks. Everything here is labelled,
                  big enough to hit, and sits on its own surface so it reads as
                  the place you act rather than more page. */}
              <div className="mx-auto w-full max-w-xl rounded-2xl border border-white/10 bg-slate-900 p-3 shadow-xl sm:p-4 dark:bg-slate-950">
                {voiceInterview.state === 'active' && !voiceInterview.isInterviewerSpeaking && (
                  <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-center">
                    <button
                      onClick={() => { if (!voiceInterview.isWsConnected) showToast(MESSAGES.interview.stillConnecting, 'info'); else voiceInterview.startAnswering(); }}
                      disabled={!voiceInterview.isWsConnected}
                      className="flex flex-1 items-center justify-center gap-3 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-600 px-6 py-4 text-white shadow-lg ring-2 ring-emerald-500/20 transition-all hover:shadow-emerald-500/30 hover:shadow-xl active:scale-[0.98] disabled:cursor-not-allowed disabled:from-gray-400 disabled:to-gray-500 disabled:ring-0"
                    >
                      <Mic size={24} className="shrink-0" />
                      <span className="truncate text-sm font-semibold sm:text-base">
                        {voiceInterview.isWsConnected ? STRINGS.candidateInterview.controls.startAnswering : STRINGS.candidateInterview.controls.connecting}
                      </span>
                    </button>
                    <button
                      onClick={voiceInterview.repeatQuestion}
                      className="flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-4 text-white transition-colors hover:bg-white/20 active:scale-[0.98] sm:px-5"
                    >
                      <Volume2 size={20} className="shrink-0" />
                      <span className="whitespace-nowrap text-sm font-medium">{STRINGS.candidateInterview.controls.hearAgain}</span>
                    </button>
                  </div>
                )}

                {voiceInterview.state === 'active' && voiceInterview.isInterviewerSpeaking && (
                  <div className="flex flex-wrap items-center justify-center gap-3 py-2">
                    <div className="flex items-center gap-3">
                      <span className="flex gap-1">
                        <span className="h-4 w-1 animate-pulse rounded-full bg-emerald-400" />
                        <span className="h-4 w-1 animate-pulse rounded-full bg-emerald-400 [animation-delay:150ms]" />
                        <span className="h-4 w-1 animate-pulse rounded-full bg-emerald-400 [animation-delay:300ms]" />
                      </span>
                      <span className="text-base font-medium text-white">
                        {STRINGS.candidateInterview.controls.interviewerSpeaking}
                      </span>
                    </div>
                    {voiceInterview.isPlaying && voiceInterview.isWsConnected && (
                      <button
                        type="button"
                        onClick={() => voiceInterview.startAnswering(true)}
                        className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 active:scale-[0.98]"
                      >
                        <Mic size={14} className="shrink-0" />
                        <span>Interrupt &amp; answer</span>
                      </button>
                    )}
                  </div>
                )}

                {voiceInterview.state === 'answering' && (
                  <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-center">
                    <button
                      onClick={() => voiceInterview.submitAnswer()}
                      disabled={voiceInterview.isSubmitting}
                      className="flex flex-1 items-center justify-center gap-3 rounded-xl bg-gradient-to-br from-rose-500 to-rose-600 px-6 py-4 text-white shadow-lg ring-2 ring-rose-500/20 transition-all hover:shadow-rose-500/30 hover:shadow-xl active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100"
                    >
                      {voiceInterview.isSubmitting ? (
                        <Loader2 size={22} className="shrink-0 animate-spin" />
                      ) : (
                        <Square size={22} className="shrink-0" />
                      )}
                      <span className="truncate text-sm font-semibold sm:text-base">
                        {voiceInterview.isSubmitting
                          ? STRINGS.candidateInterview.controls.submitting
                          : STRINGS.candidateInterview.controls.stopAndSubmit}
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center justify-center gap-3 px-1">
                      <span className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-400" />
                        <span className="text-sm font-medium text-red-300">{STRINGS.candidateInterview.controls.recording}</span>
                      </span>
                      <span
                        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-mono text-sm font-semibold ${answerSecondsLeft <= 30 ? 'bg-red-500/25 text-red-200' : answerSecondsLeft <= 60 ? 'bg-amber-500/25 text-amber-200' : 'bg-white/10 text-white'}`}
                      >
                        <Timer size={14} className={answerSecondsLeft <= 30 ? 'animate-pulse' : ''} />
                        {formatClock(APP_CONFIG.INTERVIEW_ANSWER_TIMEOUT_SECONDS - answerSecondsLeft)}
                      </span>
                    </div>
                  </div>
                )}

                {/* The answer as heard, for a moment before it is sent: long enough to spot a wrong word, short
                    enough not to stretch the interview. Editing gives longer, and still sends on its own. */}
                {voiceInterview.state === 'reviewing' && voiceInterview.review && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-semibold text-white">{STRINGS.answerReview.title}</span>
                      <span className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 font-mono text-sm font-semibold text-white">
                        <Timer size={14} />
                        {voiceInterview.review.editing
                          ? STRINGS.answerReview.editingFor(voiceInterview.review.secondsLeft)
                          : STRINGS.answerReview.sendingIn(voiceInterview.review.secondsLeft)}
                      </span>
                    </div>
                    {voiceInterview.review.editing ? (
                      <textarea
                        autoFocus
                        value={voiceInterview.review.text}
                        onChange={(e) => voiceInterview.setReviewText(e.target.value)}
                        // Corrections are typed, not pasted in from somewhere else.
                        onPaste={(e) => e.preventDefault()}
                        onDrop={(e) => e.preventDefault()}
                        rows={4}
                        aria-label={STRINGS.answerReview.title}
                        className="block w-full resize-y rounded-xl border border-white/20 bg-white/10 p-3 text-base leading-relaxed text-white outline-none focus:border-white/50"
                      />
                    ) : (
                      <p className="max-h-32 overflow-y-auto rounded-xl bg-white/10 p-3 text-sm leading-relaxed text-white">
                        {voiceInterview.review.text}
                      </p>
                    )}
                    <p className="text-xs text-slate-300">
                      {voiceInterview.review.editing ? STRINGS.answerReview.editHint : STRINGS.answerReview.hint}
                    </p>
                    {voiceInterview.review.editing && (() => {
                      // The room left, so reaching the limit is never a mystery of keys that stop working.
                      const left = reviewEditLimit(voiceInterview.review.original) - voiceInterview.review.text.length;
                      return (
                        <p className={`text-xs font-medium ${left <= 30 ? 'text-amber-300' : 'text-slate-400'}`}>
                          {STRINGS.answerReview.charactersLeft(left)}
                        </p>
                      );
                    })()}
                    {voiceInterview.canRerecord && !voiceInterview.review.editing && (
                      <p className="text-xs text-slate-400">{STRINGS.answerReview.rerecordHint}</p>
                    )}
                    <div className="flex flex-wrap justify-end gap-2">
                      {voiceInterview.canRerecord && (
                        <button
                          type="button"
                          onClick={voiceInterview.rerecordReview}
                          className="rounded-xl border border-white/25 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
                        >
                          {STRINGS.answerReview.rerecord}
                        </button>
                      )}
                      {!voiceInterview.review.editing && (
                        <button
                          type="button"
                          onClick={voiceInterview.editReview}
                          className="rounded-xl border border-white/25 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
                        >
                          {STRINGS.answerReview.edit}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={voiceInterview.sendReviewNow}
                        className="flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-600"
                      >
                        <Send size={14} />
                        {voiceInterview.review.editing ? STRINGS.answerReview.send : STRINGS.answerReview.sendNow}
                      </button>
                    </div>
                  </div>
                )}

                {voiceInterview.state === 'processing' && (
                  <div className="flex items-center justify-center gap-2 py-3 text-slate-300">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span className="text-base">{STRINGS.candidateInterview.controls.interviewerThinking}</span>
                  </div>
                )}

                {/* Readable rather than a 12px aside. This is the instruction
                    that tells a candidate what to do next. */}
                <p className="mt-3 text-center text-xs text-slate-300 sm:text-sm">
                  {voiceInterview.state === 'active' && !voiceInterview.isInterviewerSpeaking &&
                    (voiceInterview.isCodingQuestion
                      ? STRINGS.candidateInterview.controls.hintCodingTapMic
                      : STRINGS.candidateInterview.controls.hintTapMic)}
                  {voiceInterview.state === 'active' && voiceInterview.isInterviewerSpeaking &&
                    STRINGS.candidateInterview.controls.hintListen}
                  {voiceInterview.state === 'answering' &&
                    (voiceInterview.isCodingQuestion
                      ? STRINGS.candidateInterview.controls.hintCodingSpeak
                      : STRINGS.candidateInterview.controls.hintSpeak)}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar. Full width and in the page flow on small screens,
            a fixed rail that scrolls on its own from lg up. */}
        <div className="w-full lg:w-80 flex-shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--border)] bg-[var(--cardBg)] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4 lg:flex lg:flex-col lg:overflow-y-auto">
          {/* Shared screen. First in the sidebar because it is the one feed the
              candidate is responsible for keeping correct — if they share the
              wrong window, nothing else here tells them. Hidden outright where
              screen recording is switched off: the empty panel's caption reads
              "your screen recording stopped", which would be a fault report for
              something that was never started. */}
          {PROCTORING_CONFIG.recording.screen.required && (
          <div className="p-3 rounded-xl bg-[var(--surface1)] border border-[var(--border)]">
            <h3 className="text-xs font-bold text-[var(--textSecondary)] uppercase tracking-wider mb-2 flex items-center justify-between">
              {STRINGS.candidateInterview.sidebar.sharedScreen}
              {isScreenRecording && (
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
              )}
            </h3>
            <div
              className={`aspect-video bg-black rounded-lg overflow-hidden relative shadow-inner ${
                screenStream ? '' : 'border-2 border-dashed border-[var(--border)]'
              }`}
            >
              <video
                ref={screenPreviewRef}
                autoPlay
                muted
                playsInline
                className={`w-full h-full object-contain ${screenStream ? '' : 'hidden'}`}
              />
              {!screenStream && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-2 text-center">
                  <MonitorUp size={18} className="text-[var(--textTertiary)]" />
                  <span className="text-xs text-[var(--textTertiary)]">
                    {STRINGS.candidateInterview.sidebar.screenNotShared}
                  </span>
                </div>
              )}
            </div>
            {/* A stopped share used to be one grey line of text saying it
                could not be restarted. It is the single most consequential
                thing that can go wrong in the sidebar — from that moment on
                nothing is being captured — so it reads as an alert, says why
                it most likely happened, and offers the fix. */}
            {screenStream ? (
              <p className="mt-2 text-xs text-[var(--textTertiary)]">
                {STRINGS.candidateInterview.sidebar.screenBeingRecorded}
              </p>
            ) : (
              <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2 dark:border-amber-700/60 dark:bg-amber-900/25">
                <div className="flex items-start gap-1.5">
                  <AlertTriangle size={12} className="mt-0.5 shrink-0 text-amber-500" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                      {STRINGS.candidateInterview.sidebar.shareStopped}
                    </p>
                    <p className="mt-0.5 text-xs leading-snug text-amber-700 dark:text-amber-300">
                      {screenShareStoppedEarly
                        ? STRINGS.candidateInterview.sidebar.shareStoppedEarly
                        : STRINGS.candidateInterview.sidebar.shareNotRecorded}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleReshareScreen}
                  disabled={resharingScreen}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md bg-amber-500 px-2 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-amber-600 disabled:opacity-60"
                >
                  {resharingScreen ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <MonitorUp size={12} />
                  )}
                  {resharingScreen ? STRINGS.candidateInterview.sidebar.waitingForChoice : STRINGS.candidateInterview.sidebar.shareAgain}
                </button>
                <p className="mt-1 text-[11px] leading-snug text-amber-700/80 dark:text-amber-300/80">
                  {STRINGS.candidateInterview.sidebar.shareAgainNote}
                </p>
              </div>
            )}
          </div>
          )}

          {/* Camera preview. Only where the camera is opened at all — an empty
              black rectangle labelled "Camera" is worse than no panel. */}
          {cameraStreamWanted && (
          <div>
            <div className="relative aspect-video bg-black rounded-lg overflow-hidden mb-2">
              <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
              {/* Never a silent black box: while the camera is being reopened, or is off or blocked, the panel says
                  so and offers to turn it on. */}
              {sidebarShown && cameraState !== 'live' && cameraState !== 'idle' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/85 p-3 text-center">
                  {cameraState === 'reconnecting' ? (
                    <>
                      <Loader2 size={20} className="animate-spin text-white" />
                      <p className="text-xs text-white">{STRINGS.candidateInterview.sidebar.cameraReconnecting}</p>
                    </>
                  ) : (
                    <>
                      <VideoOff size={20} className="text-red-400" />
                      <p className="text-xs font-semibold text-white">
                        {cameraState === 'denied'
                          ? STRINGS.candidateInterview.sidebar.cameraBlocked
                          : STRINGS.candidateInterview.sidebar.cameraOff}
                      </p>
                      <p className="text-[11px] leading-snug text-white/75">
                        {cameraState === 'denied'
                          ? STRINGS.candidateInterview.sidebar.cameraBlockedHint
                          : STRINGS.candidateInterview.sidebar.cameraOffHint}
                      </p>
                      <button
                        type="button"
                        onClick={() => void turnCameraOn()}
                        className="mt-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        {cameraState === 'denied'
                          ? STRINGS.candidateInterview.sidebar.cameraTryAgain
                          : STRINGS.candidateInterview.sidebar.cameraTurnOn}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center gap-1 text-xs text-[var(--textSecondary)]">
              <Video size={12} /> <span>{isVideoRecording ? STRINGS.candidateInterview.sidebar.cameraRecording : STRINGS.candidateInterview.sidebar.camera}</span>
              {isVideoRecording && <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />}
            </div>
          </div>
          )}

          {/* The phone, as a status. There is no live picture: the phone records and uploads on its own, and keeps a
              photo only when a second person, or nobody, is in its view. */}
          <div className="p-3 rounded-xl bg-[var(--surface1)] border border-[var(--border)]">
            <h3 className="text-xs font-bold text-[var(--textSecondary)] uppercase tracking-wider mb-2 flex items-center justify-between">
              {STRINGS.candidateInterview.sidebar.phoneCamera}
              {mobileVerified && <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />}
            </h3>
            <div className="flex items-center gap-2 text-sm">
              <Smartphone
                size={18}
                className={mobileVerified ? 'flex-shrink-0 text-emerald-500' : 'flex-shrink-0 text-[var(--textTertiary)]'}
              />
              <p className={mobileVerified && !mobileSkipped && !mobileConnected ? 'font-medium text-red-600 dark:text-red-400' : mobileVerified ? 'font-medium text-emerald-600 dark:text-emerald-400' : 'text-[var(--textSecondary)]'}>
                {mobileVerified && !mobileSkipped && !mobileConnected
                  ? STRINGS.candidateInterview.sidebar.phoneDisconnected
                  : mobileVerified && !mobileSkipped
                  ? STRINGS.candidateInterview.sidebar.phoneConnectedRecording
                  : mobileSkipped
                    ? STRINGS.candidateInterview.sidebar.phoneSkipped
                    : mobileConnected
                      ? STRINGS.candidateInterview.sidebar.phoneConnected
                      : STRINGS.candidateInterview.sidebar.phoneWaiting}
              </p>
            </div>

          </div>

          {/* The counters that used to live here — face warnings, fullscreen
              exits, DevTools, the running total and the "follow the guidelines"
              note — are gone. Every one of them was already in the top bar's
              warning pill and its breakdown, and a tally repeated twice on the
              same screen reads as two separate accusations rather than one
              count. What is left is only what the top bar cannot say: a live
              nudge while something is actually happening, which the candidate
              can act on in the moment. */}
          {(lookingAway || multipleFaces) && (
            <div className="space-y-2 sm:col-span-2 lg:col-span-1">
              {lookingAway && (
                <div className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                  <EyeOff size={14} className="text-amber-500 flex-shrink-0" />
                  <span className="text-xs text-amber-700 dark:text-amber-300 font-medium">{STRINGS.candidateInterview.sidebar.eyesBack}</span>
                </div>
              )}
              {multipleFaces && (
                <div className="flex items-center gap-2 p-2.5 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800">
                  <Users size={14} className="text-red-500 flex-shrink-0" />
                  <span className="text-xs text-red-600 dark:text-red-400 font-medium">{STRINGS.candidateInterview.sidebar.multiplePeople}</span>
                </div>
              )}
            </div>
          )}

          {voiceInterview.isRecording && (
            <div className="flex items-center gap-2 p-2 rounded-lg bg-red-50 dark:bg-red-900/20"><Mic size={14} className="text-red-500" /><span className="text-xs text-red-600 dark:text-red-400 font-medium">{STRINGS.candidateInterview.sidebar.audioActive}</span></div>
          )}
        </div>
      </div>
    </div>
  );
}