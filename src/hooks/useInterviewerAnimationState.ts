import { useEffect, useMemo, useRef, useState } from 'react';
import type { VoiceInterviewState } from '@/types/interview.types';

/**
 * Centralized animation states for the human-like AI interviewer.
 */
export type InterviewerAnimationState =
  | 'IDLE'
  | 'GREETING'
  | 'SPEAKING'
  | 'LISTENING'
  | 'THINKING'
  | 'ACKNOWLEDGING'
  | 'ASKING_QUESTION'
  | 'WAITING_FOR_RESPONSE'
  | 'PROCESSING_ANSWER'
  | 'INTERVIEW_COMPLETED';

export type VisualToneMode = 'speaking' | 'listening' | 'processing' | 'idle';

export type GazeBehavior = 'camera' | 'think_glance' | 'soft_attentive' | 'calm_rest';

export interface InterviewerStateProfile {
  state: InterviewerAnimationState;
  toneMode: VisualToneMode;
  label: string;
  hint: string;
  /** Baseline corner smile (0..1) when not overridden by transient appreciation. */
  baseSmile: number;
  /** Baseline eyebrow lift (0..1). */
  baseBrowLift: number;
  /** Thoughtful medial brow knit (0..1). */
  baseBrowFurrow: number;
  /** Gentle Duchenne lower-eyelid warmth (0..1). */
  eyeWarmth: number;
  /** Resting head tilt in degrees. */
  baseHeadTiltDeg: number;
  /** Forward posture / attentive zoom factor around 1.006. */
  postureScale: number;
  gazeBehavior: GazeBehavior;
  /** Whether mouth movement from interviewer audio is permitted in this state. */
  allowMouthMotion: boolean;
}

export const INTERVIEWER_STATE_PROFILES: Record<InterviewerAnimationState, InterviewerStateProfile> = {
  IDLE: {
    state: 'IDLE',
    toneMode: 'idle',
    label: 'Ready',
    hint: '',
    baseSmile: 0.14,
    baseBrowLift: 0.04,
    baseBrowFurrow: 0,
    eyeWarmth: 0.12,
    baseHeadTiltDeg: 0,
    postureScale: 1.004,
    gazeBehavior: 'camera',
    allowMouthMotion: false,
  },
  GREETING: {
    state: 'GREETING',
    toneMode: 'speaking',
    label: 'Greeting',
    hint: 'Welcome — the interviewer is introducing the session',
    baseSmile: 0.44,
    baseBrowLift: 0.18,
    baseBrowFurrow: 0,
    eyeWarmth: 0.34,
    baseHeadTiltDeg: 0.35,
    postureScale: 1.008,
    gazeBehavior: 'camera',
    allowMouthMotion: true,
  },
  SPEAKING: {
    state: 'SPEAKING',
    toneMode: 'speaking',
    label: 'Speaking',
    hint: 'Listen along — your turn is next',
    baseSmile: 0.16,
    baseBrowLift: 0.12,
    baseBrowFurrow: 0,
    eyeWarmth: 0.16,
    baseHeadTiltDeg: 0.15,
    postureScale: 1.007,
    gazeBehavior: 'camera',
    allowMouthMotion: true,
  },
  ASKING_QUESTION: {
    state: 'ASKING_QUESTION',
    toneMode: 'speaking',
    label: 'Asking question',
    hint: 'Listen carefully — you can answer when ready',
    baseSmile: 0.12,
    baseBrowLift: 0.16,
    baseBrowFurrow: 0.04,
    eyeWarmth: 0.14,
    baseHeadTiltDeg: 0.25,
    postureScale: 1.01,
    gazeBehavior: 'camera',
    allowMouthMotion: true,
  },
  LISTENING: {
    state: 'LISTENING',
    toneMode: 'listening',
    label: 'Listening',
    hint: 'Go ahead — we can hear you',
    baseSmile: 0.22,
    baseBrowLift: 0.1,
    baseBrowFurrow: 0,
    eyeWarmth: 0.24,
    baseHeadTiltDeg: 0.6,
    postureScale: 1.011,
    gazeBehavior: 'soft_attentive',
    allowMouthMotion: false,
  },
  ACKNOWLEDGING: {
    state: 'ACKNOWLEDGING',
    toneMode: 'listening',
    label: 'Noted',
    hint: 'Following along with your response',
    baseSmile: 0.4,
    baseBrowLift: 0.2,
    baseBrowFurrow: 0,
    eyeWarmth: 0.32,
    baseHeadTiltDeg: 0.45,
    postureScale: 1.01,
    gazeBehavior: 'camera',
    allowMouthMotion: false,
  },
  THINKING: {
    state: 'THINKING',
    toneMode: 'processing',
    label: 'Thinking',
    hint: 'Reviewing your answer and preparing next question',
    baseSmile: 0.05,
    baseBrowLift: 0.04,
    baseBrowFurrow: 0.34,
    eyeWarmth: 0.06,
    baseHeadTiltDeg: 1.45,
    postureScale: 1.005,
    gazeBehavior: 'think_glance',
    allowMouthMotion: false,
  },
  PROCESSING_ANSWER: {
    state: 'PROCESSING_ANSWER',
    toneMode: 'processing',
    label: 'Processing answer',
    hint: 'Taking a moment with your response',
    baseSmile: 0.08,
    baseBrowLift: 0.06,
    baseBrowFurrow: 0.26,
    eyeWarmth: 0.08,
    baseHeadTiltDeg: 1.1,
    postureScale: 1.006,
    gazeBehavior: 'think_glance',
    allowMouthMotion: false,
  },
  WAITING_FOR_RESPONSE: {
    state: 'WAITING_FOR_RESPONSE',
    toneMode: 'idle',
    label: 'Your turn',
    hint: 'Tap "Start answering" whenever you are ready',
    baseSmile: 0.2,
    baseBrowLift: 0.08,
    baseBrowFurrow: 0,
    eyeWarmth: 0.2,
    baseHeadTiltDeg: 0.2,
    postureScale: 1.008,
    gazeBehavior: 'soft_attentive',
    allowMouthMotion: false,
  },
  INTERVIEW_COMPLETED: {
    state: 'INTERVIEW_COMPLETED',
    toneMode: 'idle',
    label: 'Interview complete',
    hint: 'Thank you for your time',
    baseSmile: 0.34,
    baseBrowLift: 0.08,
    baseBrowFurrow: 0,
    eyeWarmth: 0.28,
    baseHeadTiltDeg: 0,
    postureScale: 1.004,
    gazeBehavior: 'calm_rest',
    allowMouthMotion: false,
  },
};

const GREETING_PATTERN = /\b(welcome|hello|hi\b|good morning|good afternoon|good evening|nice to meet|glad to have|thank you for joining)\b/i;
const APPRECIATION_PATTERN = /\b(thank you|thanks for|great|good point|well explained|good explanation|nice approach|that makes sense|solid answer|correct|appreciate)\b/i;
const QUESTION_PATTERN = /\?|\b(could you|can you|would you|how would|why do|what is|explain|describe|walk me through|implement|write a)\b/i;
const PROBING_PATTERN = /\b(why|elaborate|clarify|what if|what happens|could you expand|tell me more|specifically|trade-?off)\b/i;
const EMPATHETIC_PATTERN = /\b(confusion|try that again|no problem|take your time|don't worry|that's okay|move on|skip)\b/i;
const UNCERTAIN_ANSWER_PATTERN = /(\[no response|\bi don'?t know\b|\bnot sure\b|\bno idea\b|\bskip\b)/i;

export interface ExpressionAdjustments {
  smileDelta: number;
  browLiftDelta: number;
  browFurrowDelta: number;
  eyeWarmthDelta: number;
  headTiltDeltaDeg: number;
  postureScaleDelta: number;
}

export interface UseInterviewerAnimationStateInput {
  voiceState: VoiceInterviewState;
  isAudioPlaying: boolean;
  awaitingInterviewerAudio: boolean;
  awaitingMoreChunks: boolean;
  isCandidateRecording: boolean;
  questionsAsked: number;
  lastInterviewerText: string | null;
  lastCandidateText?: string | null;
  hasSystemWarning?: boolean;
  isCodingQuestion: boolean;
  fillerSignalCount?: number;
  postCompletion?: boolean;
}

export interface InterviewerAnimationStateResult {
  animationState: InterviewerAnimationState;
  profile: InterviewerStateProfile;
  /** Extra warm smile boost (0..0.3) when interviewer text expresses appreciation. */
  appreciationBoost: number;
  /** Fine-tuned expression offsets derived from the current question and candidate's latest answer. */
  expressionAdjustments: ExpressionAdjustments;
}

/**
 * Derives the single authoritative interviewer animation state from live voice,
 * audio-playback, recording, and turn-lifecycle signals.
 */
export function useInterviewerAnimationState({
  voiceState,
  isAudioPlaying,
  awaitingInterviewerAudio,
  awaitingMoreChunks,
  isCandidateRecording,
  questionsAsked,
  lastInterviewerText,
  lastCandidateText = null,
  hasSystemWarning = false,
  isCodingQuestion,
  fillerSignalCount = 0,
  postCompletion = false,
}: UseInterviewerAnimationStateInput): InterviewerAnimationStateResult {
  const [ackPulseActive, setAckPulseActive] = useState(false);
  const [processingSubPhase, setProcessingSubPhase] = useState<'processing' | 'thinking'>('processing');
  const prevFillerRef = useRef(fillerSignalCount);
  const prevVoiceStateRef = useRef(voiceState);

  // Brief acknowledging nod when the candidate finishes speaking or a filler arrives.
  useEffect(() => {
    const fillerArrived = fillerSignalCount > prevFillerRef.current;
    prevFillerRef.current = fillerSignalCount;

    const justFinishedAnswering =
      prevVoiceStateRef.current === 'answering' &&
      (voiceState === 'reviewing' || voiceState === 'processing');
    prevVoiceStateRef.current = voiceState;

    if (!fillerArrived && !justFinishedAnswering) return;
    setAckPulseActive(true);
    const timer = window.setTimeout(() => setAckPulseActive(false), 1800);
    return () => window.clearTimeout(timer);
  }, [fillerSignalCount, voiceState]);

  // Transition smoothly from initial answer intake ("PROCESSING_ANSWER") to deeper evaluation ("THINKING").
  useEffect(() => {
    if (voiceState !== 'processing') {
      setProcessingSubPhase('processing');
      return;
    }
    setProcessingSubPhase('processing');
    const timer = window.setTimeout(() => setProcessingSubPhase('thinking'), 1900);
    return () => window.clearTimeout(timer);
  }, [voiceState]);

  return useMemo(() => {
    const text = (lastInterviewerText ?? '').trim();
    const candText = (lastCandidateText ?? '').trim();
    const candWordCount = candText ? candText.split(/\s+/).length : 0;
    const isGreetingText = questionsAsked === 0 && (!text || GREETING_PATTERN.test(text.slice(0, 140)));
    const isAppreciativeText = APPRECIATION_PATTERN.test(text.slice(0, 140));
    const isQuestionText = isCodingQuestion || QUESTION_PATTERN.test(text);
    const isProbingQuestion = !isGreetingText && PROBING_PATTERN.test(text);
    const isEmpatheticPrompt = hasSystemWarning || EMPATHETIC_PATTERN.test(text);
    const isStrongCandidateAnswer = candWordCount >= 18 && !UNCERTAIN_ANSWER_PATTERN.test(candText);
    const isUncertainCandidateAnswer = !!candText && (UNCERTAIN_ANSWER_PATTERN.test(candText) || candWordCount <= 4);

    let animationState: InterviewerAnimationState = 'IDLE';

    // Candidate speaking takes highest priority so mouth closes and listening starts immediately.
    if (isCandidateRecording || voiceState === 'answering') {
      animationState = 'LISTENING';
    } else if ((voiceState === 'completed' || postCompletion) && !isAudioPlaying && !awaitingMoreChunks) {
      animationState = 'INTERVIEW_COMPLETED';
    } else if (isAudioPlaying || awaitingMoreChunks) {
      if (isGreetingText && !QUESTION_PATTERN.test(text.slice(0, 90))) {
        animationState = 'GREETING';
      } else if (isQuestionText) {
        animationState = 'ASKING_QUESTION';
      } else {
        animationState = 'SPEAKING';
      }
    } else if (voiceState === 'reviewing') {
      animationState = 'ACKNOWLEDGING';
    } else if (voiceState === 'processing') {
      if (ackPulseActive) {
        animationState = 'ACKNOWLEDGING';
      } else {
        animationState = processingSubPhase === 'processing' ? 'PROCESSING_ANSWER' : 'THINKING';
      }
    } else if (awaitingInterviewerAudio) {
      animationState = 'THINKING';
    } else if (voiceState === 'active') {
      animationState = 'WAITING_FOR_RESPONSE';
    } else if (voiceState === 'starting') {
      animationState = 'THINKING';
    }

    const profile = INTERVIEWER_STATE_PROFILES[animationState];
    let appreciationBoost =
      (animationState === 'SPEAKING' || animationState === 'ASKING_QUESTION') && isAppreciativeText
        ? 0.24
        : 0;
    if ((animationState === 'ACKNOWLEDGING' || animationState === 'PROCESSING_ANSWER') && isStrongCandidateAnswer) {
      appreciationBoost = Math.max(appreciationBoost, 0.22);
    }

    // Question-type & candidate-answer expression tuning
    const expressionAdjustments: ExpressionAdjustments = {
      smileDelta: 0,
      browLiftDelta: 0,
      browFurrowDelta: 0,
      eyeWarmthDelta: 0,
      headTiltDeltaDeg: 0,
      postureScaleDelta: 0,
    };

    if (isCodingQuestion && (animationState === 'ASKING_QUESTION' || animationState === 'WAITING_FOR_RESPONSE')) {
      expressionAdjustments.smileDelta -= 0.04;
      expressionAdjustments.browLiftDelta += 0.06;
      expressionAdjustments.postureScaleDelta += 0.005;
    } else if (isProbingQuestion && (animationState === 'ASKING_QUESTION' || animationState === 'SPEAKING')) {
      expressionAdjustments.browLiftDelta += 0.14;
      expressionAdjustments.headTiltDeltaDeg += 0.75;
    }

    if (isEmpatheticPrompt) {
      expressionAdjustments.smileDelta += 0.06;
      expressionAdjustments.eyeWarmthDelta += 0.14;
      expressionAdjustments.headTiltDeltaDeg -= 0.65;
    }

    if (
      isUncertainCandidateAnswer &&
      (animationState === 'ACKNOWLEDGING' || animationState === 'PROCESSING_ANSWER' || animationState === 'THINKING')
    ) {
      expressionAdjustments.smileDelta -= 0.08;
      expressionAdjustments.browFurrowDelta += 0.1;
      expressionAdjustments.eyeWarmthDelta += 0.1;
      expressionAdjustments.headTiltDeltaDeg -= 0.55;
    } else if (isStrongCandidateAnswer && animationState === 'ACKNOWLEDGING') {
      expressionAdjustments.browLiftDelta += 0.12;
      expressionAdjustments.eyeWarmthDelta += 0.14;
    }

    return {
      animationState,
      profile,
      appreciationBoost,
      expressionAdjustments,
    };
  }, [
    voiceState,
    isAudioPlaying,
    awaitingInterviewerAudio,
    awaitingMoreChunks,
    isCandidateRecording,
    questionsAsked,
    lastInterviewerText,
    lastCandidateText,
    hasSystemWarning,
    isCodingQuestion,
    ackPulseActive,
    processingSubPhase,
    postCompletion,
  ]);
}
