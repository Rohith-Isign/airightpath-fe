import { useEffect, useRef } from 'react';
import humanInterviewerAvatar from '@/assets/human-interviewer-avatar.jpg';
import type { PlaybackAudioTelemetry } from '@/hooks/useAudioPlayback';
import {
  INTERVIEWER_STATE_PROFILES,
  type ExpressionAdjustments,
  type GazeBehavior,
  type InterviewerAnimationState,
  type VisualToneMode,
} from '@/hooks/useInterviewerAnimationState';

interface AIAvatarProps {
  isSpeaking: boolean;
  isListening: boolean;
  isThinking: boolean;
  /** 0..1 live audio level (playback while speaking, microphone while listening). */
  amplitude?: number;
  /** Centralized 10-state interviewer lifecycle state. */
  animationState?: InterviewerAnimationState;
  /** Transient warmth boost (0..0.3) when interviewer text expresses appreciation. */
  appreciationBoost?: number;
  /** Question- and answer-driven facial expression adjustments. */
  expressionAdjustments?: ExpressionAdjustments;
  /** High-frequency WebAudio playback telemetry strictly from interviewer speech output. */
  playbackTelemetryRef?: React.RefObject<PlaybackAudioTelemetry>;
  /** 0..100 candidate microphone level (drives listening nods ONLY, never mouth motion). */
  candidateAudioLevel?: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** 'stacked' centres the 16:9 video frame with status below; 'inline' sits it in a row. */
  layout?: 'stacked' | 'inline';
  /** Optional interviewer display name shown in the frame corner and accessibility label. */
  interviewerName?: string;
  /** Optional round label (e.g. "L2 - Technical") shown in the video-call HUD. */
  roundLabel?: string;
  /** Optional question counter label (e.g. "Q: 2") shown in the video-call HUD. */
  questionCountLabel?: string;
  /** Optional override for the primary status label (e.g. "Interview Complete"). */
  statusLabel?: string;
  /** Optional override for the secondary status hint. */
  statusHint?: string;
  className?: string;
}

/** 16:9 widescreen video-call canvas matching `human-interviewer-avatar.jpg` (1376x768). */
const CANVAS_W = 640;
const CANVAS_H = 360;

/**
 * Calibrated normalized facial landmarks measured on `human-interviewer-avatar.jpg` (1376x768).
 */
const FACE = {
  centerX: 0.502,
  leftEye: { x: 0.467, y: 0.301, rx: 0.0175, ry: 0.0115 },
  rightEye: { x: 0.538, y: 0.301, rx: 0.0175, ry: 0.0115 },
  browY: 0.268,
  browHalfW: 0.056,
  mouth: {
    x: 0.503,
    halfWidth: 0.035,
    partingY: 0.436,
    cornerLift: 0.004,
    chinFadeEndY: 0.532,
  },
  /** Feathered mask bounding head & upper torso so the office background stays rock-solid. */
  personMask: {
    cx: 0.502,
    cy: 0.57,
    rx: 0.245,
    ry: 0.49,
  },
} as const;

const SIZES = {
  sm: {
    stage: 'ai-avatar-video-stage--sm',
    frameRound: 'rounded-xl',
    innerRound: 'rounded-[10px]',
    badge: 'text-[11px] px-2 py-0.5',
    hint: 'text-[11px]',
    barWidth: 'w-[2px]',
    barGap: 'gap-[2px]',
  },
  md: {
    stage: 'ai-avatar-video-stage--md',
    frameRound: 'rounded-2xl',
    innerRound: 'rounded-[14px]',
    badge: 'text-xs px-2.5 py-0.5',
    hint: 'text-xs',
    barWidth: 'w-[2.5px]',
    barGap: 'gap-[2.5px]',
  },
  lg: {
    stage: 'ai-avatar-video-stage--lg',
    frameRound: 'rounded-2xl',
    innerRound: 'rounded-[14px]',
    badge: 'text-xs px-3 py-1',
    hint: 'text-xs',
    barWidth: 'w-[3px]',
    barGap: 'gap-[3px]',
  },
  xl: {
    stage: 'ai-avatar-video-stage--xl',
    frameRound: 'rounded-2xl sm:rounded-3xl',
    innerRound: 'rounded-[14px] sm:rounded-[22px]',
    badge: 'text-xs px-3 py-1',
    hint: 'text-xs sm:text-sm',
    barWidth: 'w-[3px]',
    barGap: 'gap-[3px]',
  },
} as const;

const TONE_CLASSES: Record<VisualToneMode, { badgeClass: string; dotClass: string }> = {
  speaking: {
    badgeClass:
      'border-indigo-300/70 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-300',
    dotClass: 'bg-indigo-500',
  },
  listening: {
    badgeClass:
      'border-emerald-300/70 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
  },
  processing: {
    badgeClass:
      'border-amber-300/70 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-300',
    dotClass: 'bg-amber-500',
  },
  idle: {
    badgeClass:
      'border-[var(--border)] bg-[var(--surface1)] text-[var(--textSecondary)]',
    dotClass: 'bg-emerald-500/80',
  },
};

const EQUALIZER_BARS = [0, 1, 2, 3, 4] as const;

interface ExpressionParams {
  mouthOpen: number;
  lipSpread: number;
  lipRound: number;
  smileLift: number;
  blink: number;
  gazeX: number;
  gazeY: number;
  eyeWarmth: number;
  browLift: number;
  browFurrow: number;
  headOffsetY: number;
  headOffsetX: number;
  headTiltRad: number;
  scale: number;
}

const expSmooth = (current: number, target: number, dtSec: number, speed: number) =>
  current + (target - current) * (1 - Math.exp(-Math.min(0.1, dtSec) * speed));

/**
 * Renders natural iris/pupil gaze shift, subtle smile lower-lid warmth, and organic eyelid blinking.
 */
function drawEyeWithGazeAndBlink(
  ctx: CanvasRenderingContext2D,
  baseCanvas: HTMLCanvasElement,
  eye: { x: number; y: number; rx: number; ry: number },
  gazeX: number,
  gazeY: number,
  blink: number,
  eyeWarmth: number,
) {
  const cx = eye.x * CANVAS_W;
  const cy = eye.y * CANVAS_H;
  const rx = eye.rx * CANVAS_W;
  const ry = eye.ry * CANVAS_H;

  const hasGaze = Math.abs(gazeX) > 0.08 || Math.abs(gazeY) > 0.06;
  const hasWarmth = eyeWarmth > 0.05;
  const hasBlink = blink > 0.03;
  if (!hasGaze && !hasWarmth && !hasBlink) return;

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 1.06, ry * 1.04, 0, 0, Math.PI * 2);
  ctx.clip();

  // 1. Subtle iris gaze shift inside the natural almond eye opening without dragging eyelid corners
  if (hasGaze) {
    const irisRx = rx * 0.48;
    const irisRy = ry * 0.82;
    const sx = Math.max(0, cx - irisRx);
    const sy = Math.max(0, cy - irisRy);
    const sw = Math.max(2, irisRx * 2);
    const sh = Math.max(2, irisRy * 2);

    // Gently fill the tiny trailing sclera sliver uncovered by the moved iris
    ctx.fillStyle = 'rgba(218, 212, 206, 0.72)';
    ctx.beginPath();
    ctx.ellipse(cx - gazeX * 0.6, cy - gazeY * 0.45, irisRx * 0.82, irisRy * 0.76, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx + gazeX, cy + gazeY, irisRx, irisRy, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(baseCanvas, sx, sy, sw, sh, sx + gazeX, sy + gazeY, sw, sh);
    ctx.restore();
  }

  // 2. Subtle lower-eyelid Duchenne lift during warm smiles (keeps eyes smiling, not frozen)
  if (hasWarmth) {
    const lift = eyeWarmth * 1.45;
    const lowerSampleY = Math.min(CANVAS_H - 4, cy + ry * 0.92);
    const startX = Math.max(0, Math.floor(cx - rx * 0.95));
    const endX = Math.min(CANVAS_W - 1, Math.ceil(cx + rx * 0.95));
    for (let x = startX; x <= endX; x++) {
      const nx = (x - cx) / rx;
      const arch = Math.sqrt(Math.max(0, 1 - nx * nx));
      const h = lift * arch;
      if (h > 0.12) {
        ctx.drawImage(baseCanvas, x, lowerSampleY, 1, 3, x, lowerSampleY - h, 1, 3);
      }
    }
  }

  // 3. Natural eyelid blink + slight upper-lid tracking when gazing downward
  const gazeLidDrop = Math.max(0, gazeY) * 0.22;
  const effectiveBlink = Math.min(1, Math.max(blink, gazeLidDrop));
  if (effectiveBlink > 0.03) {
    const eyeTop = cy - ry * 0.96;
    const eyeHeight = ry * 1.96;
    const lidBottom = eyeTop + eyeHeight * effectiveBlink;
    const sampleY = Math.max(0, eyeTop - ry * 0.85);
    const startX = Math.max(0, Math.floor(cx - rx * 1.15));
    const endX = Math.min(CANVAS_W - 1, Math.ceil(cx + rx * 1.15));

    for (let x = startX; x <= endX; x++) {
      const normX = (x - cx) / (rx * 1.15);
      const curveFactor = Math.sqrt(Math.max(0, 1 - normX * normX));
      const drawH = (lidBottom - eyeTop) * (0.45 + 0.55 * curveFactor);
      if (drawH > 0.4) {
        ctx.drawImage(baseCanvas, x, sampleY, 1, 3, x, eyeTop - 0.5, 1, drawH + 1.5);
      }
    }

    if (blink > 0.05) {
      ctx.strokeStyle = `rgba(38, 24, 18, ${0.42 * blink})`;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.92, eyeTop + (lidBottom - eyeTop) * 0.72);
      ctx.quadraticCurveTo(cx, lidBottom + 0.7, cx + rx * 0.92, eyeTop + (lidBottom - eyeTop) * 0.72);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Renders phoneme-shaped curved lip/jaw articulation and subtle corner smile.
 */
function drawRealisticMouth(
  workCtx: CanvasRenderingContext2D,
  baseCanvas: HTMLCanvasElement,
  mouthOpen: number,
  lipSpread: number,
  lipRound: number,
  smileLift: number,
) {
  const mx = FACE.mouth.x * CANVAS_W;
  const baseHalfW = FACE.mouth.halfWidth * CANVAS_W;
  // Spread widens corners gently on E/I vowels; rounding narrows horizontally for O/U/W
  const widthFactor = 1 + lipSpread * 0.055 - lipRound * 0.085;
  const halfW = baseHalfW * widthFactor;
  const centerSeamY = FACE.mouth.partingY * CANVAS_H;
  const cornerLiftPx = FACE.mouth.cornerLift * CANVAS_H;
  const chinEndY = FACE.mouth.chinFadeEndY * CANVAS_H;

  // Warm corner smile micro-lift modulated dynamically by state/appreciation (never stuck permanently)
  if (smileLift > 0.03) {
    const shift = smileLift * 1.55;
    const cornerSpan = baseHalfW * 0.55;
    for (const side of [-1, 1]) {
      const cx = mx + side * baseHalfW * 0.95;
      const startX = Math.max(0, Math.floor(cx - cornerSpan));
      const endX = Math.min(CANVAS_W - 1, Math.ceil(cx + cornerSpan));
      const stripY = Math.floor(centerSeamY - 5);
      const stripH = 12;
      for (let x = startX; x <= endX; x++) {
        const dist = Math.abs(x - cx) / cornerSpan;
        const w = 0.5 * (1 + Math.cos(Math.PI * Math.min(1, dist)));
        if (w > 0.05) {
          workCtx.drawImage(baseCanvas, x, stripY, 1, stripH, x, stripY - shift * w, 1, stripH);
        }
      }
    }
  }

  if (mouthOpen <= 0.02) return;

  const maxOpenPx = 0.0125 * CANVAS_H;
  const openPx = mouthOpen * maxOpenPx * (1 + lipRound * 0.1);
  const chinHalfSpanX = baseHalfW * 1.42;
  const xStart = Math.max(0, Math.floor(mx - chinHalfSpanX));
  const xEnd = Math.min(CANVAS_W - 1, Math.ceil(mx + chinHalfSpanX));

  const seamAt = (x: number) => {
    const nx = Math.min(1, Math.abs(x - mx) / halfW);
    return centerSeamY - cornerLiftPx * (nx * nx);
  };

  // 1. Shift lower lip + chin downward cleanly at 1px resolution
  for (let x = xStart; x <= xEnd; x++) {
    const nxJaw = Math.min(1, Math.abs(x - mx) / chinHalfSpanX);
    const weightX = 0.5 * (1 + Math.cos(Math.PI * nxJaw));
    if (weightX <= 0.02) continue;

    const seamY = seamAt(x);
    const lowerStart = Math.floor(seamY);
    const vSpan = Math.max(1, chinEndY - lowerStart);
    const localDrop = openPx * 0.9 * weightX;

    for (let y = Math.floor(chinEndY); y >= lowerStart; y--) {
      const tY = (y - lowerStart) / vSpan;
      const weightY = Math.pow(Math.max(0, 1 - tY), 1.45);
      const offsetY = localDrop * weightY;
      if (offsetY > 0.08) {
        workCtx.drawImage(baseCanvas, x, y, 1, 2, x, y + offsetY, 1, 2);
      }
    }
  }

  // 2. Render soft, natural curved lip opening between upper and lower lip
  const lipStart = Math.max(0, Math.ceil(mx - halfW * 0.9));
  const lipEnd = Math.min(CANVAS_W - 1, Math.floor(mx + halfW * 0.9));
  const curvePower = 1.35 + lipRound * 0.45;

  workCtx.save();
  workCtx.beginPath();
  for (let x = lipStart; x <= lipEnd; x++) {
    const yTop = seamAt(x) + 0.35;
    if (x === lipStart) workCtx.moveTo(x, yTop);
    else workCtx.lineTo(x, yTop);
  }
  for (let x = lipEnd; x >= lipStart; x--) {
    const nx = (x - mx) / halfW;
    const taper = Math.pow(Math.max(0, Math.cos((nx * Math.PI) / 2)), curvePower);
    const yBot = seamAt(x) + openPx * 0.88 * taper;
    workCtx.lineTo(x, yBot);
  }
  workCtx.closePath();
  workCtx.clip();

  const cavityGrad = workCtx.createRadialGradient(
    mx,
    centerSeamY + openPx * 0.42,
    Math.max(0.5, openPx * 0.12),
    mx,
    centerSeamY + openPx * 0.42,
    halfW * 0.95,
  );
  cavityGrad.addColorStop(0, `rgba(48, 18, 20, ${Math.min(0.84, 0.35 + mouthOpen * 0.5)})`);
  cavityGrad.addColorStop(0.7, `rgba(68, 28, 30, ${Math.min(0.7, 0.25 + mouthOpen * 0.45)})`);
  cavityGrad.addColorStop(1, 'rgba(96, 46, 48, 0.15)');
  workCtx.fillStyle = cavityGrad;
  workCtx.fillRect(lipStart - 1, centerSeamY - 1, halfW * 2 + 2, openPx + 3);

  if (mouthOpen > 0.22 && lipRound < 0.7) {
    const teethAlpha = Math.min(0.65, (mouthOpen - 0.2) * (1 - lipRound * 0.45));
    const teethGrad = workCtx.createLinearGradient(mx - halfW * 0.55, 0, mx + halfW * 0.55, 0);
    teethGrad.addColorStop(0, 'rgba(220, 208, 198, 0)');
    teethGrad.addColorStop(0.28, `rgba(232, 222, 212, ${teethAlpha})`);
    teethGrad.addColorStop(0.5, `rgba(240, 232, 224, ${teethAlpha})`);
    teethGrad.addColorStop(0.72, `rgba(232, 222, 212, ${teethAlpha})`);
    teethGrad.addColorStop(1, 'rgba(220, 208, 198, 0)');

    workCtx.fillStyle = teethGrad;
    workCtx.fillRect(
      mx - halfW * 0.6,
      centerSeamY + 0.3,
      halfW * 1.2,
      openPx * 0.38,
    );
  }
  workCtx.restore();
}

function drawExpressivePortrait(
  ctx: CanvasRenderingContext2D,
  baseCanvas: HTMLCanvasElement,
  workCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  expr: ExpressionParams,
) {
  const workCtx = workCanvas.getContext('2d');
  const maskCtx = maskCanvas.getContext('2d');
  if (!workCtx || !maskCtx) return;

  workCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  workCtx.drawImage(baseCanvas, 0, 0);

  // 1. Subtle eyebrow expression (emphasis lift + medial thoughtful furrow)
  if (expr.browLift > 0.02 || expr.browFurrow > 0.02) {
    const browCenterX = FACE.centerX * CANVAS_W;
    const browHalf = FACE.browHalfW * CANVAS_W;
    const browTop = (FACE.browY - 0.018) * CANVAS_H;
    const browHeight = 0.036 * CANVAS_H;
    const startX = Math.max(0, Math.floor(browCenterX - browHalf));
    const endX = Math.min(CANVAS_W - 1, Math.ceil(browCenterX + browHalf));

    for (let x = startX; x <= endX; x++) {
      const normX = (x - browCenterX) / browHalf;
      const absNorm = Math.min(1, Math.abs(normX));
      const bell = 0.5 * (1 + Math.cos(Math.PI * absNorm));
      const archBias = 0.55 + 0.45 * Math.sin(Math.PI * absNorm);
      // Medial portion dips softly on thoughtful furrow while arch lifts on engagement
      const medialFocus = Math.max(0, 1 - absNorm * 2.1);
      const liftShift = expr.browLift * 3.1 * bell * archBias;
      const furrowShift = expr.browFurrow * 1.65 * medialFocus;
      const netUp = liftShift - furrowShift;
      if (Math.abs(netUp) > 0.1) {
        workCtx.drawImage(baseCanvas, x, browTop, 1, browHeight, x, browTop - netUp, 1, browHeight);
      }
    }
  }

  // 2. Natural eye gaze, smile warmth, and eyelid blinking
  drawEyeWithGazeAndBlink(
    workCtx,
    baseCanvas,
    FACE.leftEye,
    expr.gazeX,
    expr.gazeY,
    expr.blink,
    expr.eyeWarmth,
  );
  drawEyeWithGazeAndBlink(
    workCtx,
    baseCanvas,
    FACE.rightEye,
    expr.gazeX,
    expr.gazeY,
    expr.blink,
    expr.eyeWarmth,
  );

  // 3. Phoneme-shaped lip/jaw articulation & modulated corner smile
  drawRealisticMouth(
    workCtx,
    baseCanvas,
    expr.mouthOpen,
    expr.lipSpread,
    expr.lipRound,
    expr.smileLift,
  );

  // 4. Composite feathered head & torso over rock-solid office background
  maskCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  maskCtx.save();
  maskCtx.drawImage(workCanvas, 0, 0);
  maskCtx.globalCompositeOperation = 'destination-in';
  const mcx = FACE.personMask.cx * CANVAS_W;
  const mcy = FACE.personMask.cy * CANVAS_H;
  const mrx = FACE.personMask.rx * CANVAS_W;
  const mry = FACE.personMask.ry * CANVAS_H;
  maskCtx.translate(mcx, mcy);
  maskCtx.scale(mrx, mry);
  const feather = maskCtx.createRadialGradient(0, 0, 0.58, 0, 0, 1);
  feather.addColorStop(0, 'rgba(0,0,0,1)');
  feather.addColorStop(0.84, 'rgba(0,0,0,0.92)');
  feather.addColorStop(1, 'rgba(0,0,0,0)');
  maskCtx.fillStyle = feather;
  maskCtx.beginPath();
  maskCtx.arc(0, 0, 1, 0, Math.PI * 2);
  maskCtx.fill();
  maskCtx.restore();

  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.drawImage(baseCanvas, 0, 0);

  ctx.save();
  const pivotX = FACE.centerX * CANVAS_W;
  const pivotY = 0.58 * CANVAS_H;
  ctx.translate(pivotX + expr.headOffsetX, pivotY + expr.headOffsetY);
  ctx.rotate(expr.headTiltRad);
  ctx.scale(expr.scale, expr.scale);
  ctx.translate(-pivotX, -pivotY);
  ctx.drawImage(maskCanvas, 0, 0);
  ctx.restore();
}

function resolveFallbackAnimationState(
  isSpeaking: boolean,
  isListening: boolean,
  isThinking: boolean,
): InterviewerAnimationState {
  if (isListening) return 'LISTENING';
  if (isSpeaking) return 'SPEAKING';
  if (isThinking) return 'THINKING';
  return 'IDLE';
}

function nextGazeOffset(behavior: GazeBehavior): { x: number; y: number; holdMs: number } {
  if (behavior === 'think_glance') {
    const glanceAside = Math.random() < 0.68;
    if (glanceAside) {
      const side = Math.random() < 0.6 ? 1 : -1;
      return {
        x: side * (1.2 + Math.random() * 0.45),
        y: -(0.7 + Math.random() * 0.35),
        holdMs: 950 + Math.random() * 900,
      };
    }
    return {
      x: (Math.random() - 0.5) * 0.4,
      y: (Math.random() - 0.5) * 0.25,
      holdMs: 1200 + Math.random() * 1100,
    };
  }
  if (behavior === 'calm_rest') {
    return { x: 0, y: 0, holdMs: 4000 };
  }
  if (behavior === 'soft_attentive') {
    return {
      x: (Math.random() - 0.5) * 0.95,
      y: (Math.random() - 0.5) * 0.48,
      holdMs: 1700 + Math.random() * 1700,
    };
  }
  // Direct camera-facing eye contact with natural tiny saccade drift
  return {
    x: (Math.random() - 0.5) * 0.68,
    y: (Math.random() - 0.5) * 0.36,
    holdMs: 1300 + Math.random() * 1500,
  };
}

/**
 * Interactive 16:9 Human Video-Call Interviewer Avatar.
 *
 * Driven by the centralized 10-state interviewer lifecycle and live WebAudio playback telemetry:
 * real-time phoneme-shaped lip synchronization, organic eye contact & blinking, nuanced expressions,
 * listening nods triggered by candidate speech, and natural breathing posture.
 */
export function AIAvatar({
  isSpeaking,
  isListening,
  isThinking,
  amplitude = 0,
  animationState,
  appreciationBoost = 0,
  expressionAdjustments,
  playbackTelemetryRef,
  candidateAudioLevel = 0,
  size = 'md',
  layout = 'stacked',
  interviewerName,
  roundLabel,
  questionCountLabel,
  statusLabel,
  statusHint,
  className = '',
}: AIAvatarProps) {
  const s = SIZES[size];
  const resolvedState =
    animationState ?? resolveFallbackAnimationState(isSpeaking, isListening, isThinking);
  const profile = INTERVIEWER_STATE_PROFILES[resolvedState];
  const mode = profile.toneMode;
  const theme = TONE_CLASSES[mode];

  const level = Math.min(1, Math.max(0, amplitude));
  const ampStep = Math.round(level * 10);
  const hasLiveSignal = (mode === 'speaking' || mode === 'listening') && level > 0.03;

  const displayLabel = statusLabel ?? profile.label;
  const displayHint = statusHint ?? profile.hint;
  const rootStateClasses = `ai-avatar ai-avatar--${size} ai-avatar--${mode} ai-amp-${ampStep}`;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const stateRef = useRef(resolvedState);
  stateRef.current = resolvedState;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const levelRef = useRef(level);
  levelRef.current = level;
  const appreciationRef = useRef(appreciationBoost);
  appreciationRef.current = appreciationBoost;
  const adjustmentsRef = useRef(expressionAdjustments);
  adjustmentsRef.current = expressionAdjustments;
  const telemetryPropRef = useRef(playbackTelemetryRef);
  telemetryPropRef.current = playbackTelemetryRef;
  const candidateLevelRef = useRef(candidateAudioLevel);
  candidateLevelRef.current = candidateAudioLevel;

  const mouthOpenRef = useRef(0);
  const lipSpreadRef = useRef(0);
  const lipRoundRef = useRef(0);
  const smileLiftRef = useRef(profile.baseSmile);
  const eyeWarmthRef = useRef(profile.eyeWarmth);
  const browLiftRef = useRef(profile.baseBrowLift);
  const browFurrowRef = useRef(profile.baseBrowFurrow);
  const headOffsetYRef = useRef(0);
  const headOffsetXRef = useRef(0);
  const headTiltRef = useRef(0);
  const scaleRef = useRef(1.006);

  const gazeTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const nextGazeAtRef = useRef(performance.now() + 1400);
  const prevGazeBehaviorRef = useRef<GazeBehavior>(profile.gazeBehavior);
  const gazeXRef = useRef(0);
  const gazeYRef = useRef(0);

  const nextBlinkAtRef = useRef(performance.now() + 2100);
  const blinkStartAtRef = useRef<number | null>(null);
  const doubleBlinkPendingRef = useRef(false);

  // Listening nod state driven organically by candidate voice activity (never a rigid loop)
  const nodImpulseRef = useRef<{ startAt: number; strength: number } | null>(null);
  const nextNodAllowedAtRef = useRef(0);
  const prevCandSpeakingRef = useRef(false);
  const prevAnimStateRef = useRef<InterviewerAnimationState>(resolvedState);
  const prevSpeechActiveRef = useRef(false);
  const lastBlinkEndedAtRef = useRef(0);

  // Load and cache widescreen 16:9 portrait onto offscreen canvases once
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.src = humanInterviewerAvatar;

    const initBase = () => {
      if (cancelled || !img.naturalWidth) return;
      const offscreen = document.createElement('canvas');
      offscreen.width = CANVAS_W;
      offscreen.height = CANVAS_H;
      const offCtx = offscreen.getContext('2d');
      if (!offCtx) return;
      offCtx.drawImage(img, 0, 0, CANVAS_W, CANVAS_H);
      baseCanvasRef.current = offscreen;

      const work = document.createElement('canvas');
      work.width = CANVAS_W;
      work.height = CANVAS_H;
      workCanvasRef.current = work;

      const mask = document.createElement('canvas');
      mask.width = CANVAS_W;
      mask.height = CANVAS_H;
      maskCanvasRef.current = mask;

      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) {
        drawExpressivePortrait(ctx, offscreen, work, mask, {
          mouthOpen: 0,
          lipSpread: 0,
          lipRound: 0,
          smileLift: 0.16,
          blink: 0,
          gazeX: 0,
          gazeY: 0,
          eyeWarmth: 0.14,
          browLift: 0.06,
          browFurrow: 0,
          headOffsetY: 0,
          headOffsetX: 0,
          headTiltRad: 0,
          scale: 1.006,
        });
      }
    };

    if (img.complete && img.naturalWidth > 0) {
      initBase();
    } else {
      img.onload = initBase;
    }

    return () => {
      cancelled = true;
    };
  }, []);

  // Continuous human expression, eye contact, and lip-sync loop
  useEffect(() => {
    let rafId = 0;
    let lastNow = performance.now();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const tick = (now: number) => {
      const dtSec = Math.max(0.001, (now - lastNow) / 1000);
      lastNow = now;
      const t = now / 1000;

      const base = baseCanvasRef.current;
      const work = workCanvasRef.current;
      const mask = maskCanvasRef.current;
      const ctx = canvasRef.current?.getContext('2d');

      const curState = stateRef.current;
      const curProfile = profileRef.current;
      const liveTelemetry = telemetryPropRef.current?.current;
      const fallbackLevel = levelRef.current;
      const isCompleted = curState === 'INTERVIEW_COMPLETED';

      // 1. Organic human eye blinking: triggered on speech pauses, state transitions, and irregular intervals
      let blink = 0;
      const stateChanged = curState !== prevAnimStateRef.current;
      if (stateChanged) prevAnimStateRef.current = curState;

      if (!prefersReducedMotion && !isCompleted) {
        if (stateChanged && blinkStartAtRef.current === null && now - lastBlinkEndedAtRef.current > 900) {
          blinkStartAtRef.current = now;
        } else if (blinkStartAtRef.current === null && now >= nextBlinkAtRef.current) {
          blinkStartAtRef.current = now;
        }
        if (blinkStartAtRef.current !== null) {
          const elapsed = now - blinkStartAtRef.current;
          const blinkDur = 210;
          if (elapsed >= blinkDur) {
            blinkStartAtRef.current = null;
            lastBlinkEndedAtRef.current = now;
            if (!doubleBlinkPendingRef.current && Math.random() < 0.16) {
              doubleBlinkPendingRef.current = true;
              nextBlinkAtRef.current = now + 185;
            } else {
              doubleBlinkPendingRef.current = false;
              const baseGap = curState === 'THINKING' ? 2400 : 2700;
              nextBlinkAtRef.current = now + baseGap + Math.random() * 3100;
            }
          } else {
            const p = elapsed / blinkDur;
            // Fast natural close (0..0.32), brief contact (0.32..0.42), soft smooth open (0.42..1)
            if (p < 0.32) {
              blink = Math.pow(p / 0.32, 0.72);
            } else if (p < 0.42) {
              blink = 1;
            } else {
              blink = Math.pow(1 - (p - 0.42) / 0.58, 1.45);
            }
          }
        }
      }

      // 2. Smooth eye gaze behavior (updates immediately on gazeBehavior change + organic intervals)
      if (curProfile.gazeBehavior !== prevGazeBehaviorRef.current) {
        prevGazeBehaviorRef.current = curProfile.gazeBehavior;
        const next = nextGazeOffset(curProfile.gazeBehavior);
        gazeTargetRef.current = { x: next.x, y: next.y };
        nextGazeAtRef.current = now + next.holdMs;
      } else if (!prefersReducedMotion && !isCompleted && now >= nextGazeAtRef.current) {
        const next = nextGazeOffset(curProfile.gazeBehavior);
        gazeTargetRef.current = { x: next.x, y: next.y };
        nextGazeAtRef.current = now + next.holdMs;
      }

      // 3. Real-time audio-only lip sync (strictly zero when silent, listening, thinking, or completed)
      let targetMouth = 0;
      let targetSpread = 0;
      let targetRound = 0;
      let activeSpeechLevel = 0;

      if (curProfile.allowMouthMotion) {
        if (liveTelemetry) {
          if (liveTelemetry.isPlaying && liveTelemetry.level > 0.02) {
            targetMouth = liveTelemetry.mouthOpen;
            targetSpread = liveTelemetry.lipSpread;
            targetRound = liveTelemetry.lipRound;
            activeSpeechLevel = liveTelemetry.level;
          }
        } else if (fallbackLevel > 0.025) {
          // Fallback only if liveTelemetryRef was not wired; strictly bound to non-zero audio amplitude
          targetMouth = Math.min(1, fallbackLevel * 0.95);
          activeSpeechLevel = fallbackLevel;
        }
      }

      // 4. Natural expressive nodding: listening feedback, acknowledgements, greeting, and speaking emphasis
      let nodOffsetY = 0;
      let nodTiltDeg = 0;
      let nodBrow = 0;
      if (!prefersReducedMotion && !isCompleted) {
        if (curState === 'LISTENING') {
          const candSpeaking = candidateLevelRef.current > 10;
          const speechJustPaused = prevCandSpeakingRef.current && !candSpeaking;
          prevCandSpeakingRef.current = candSpeaking;

          if (
            (stateChanged || speechJustPaused || (candSpeaking && Math.random() < 0.022)) &&
            now >= nextNodAllowedAtRef.current
          ) {
            nodImpulseRef.current = { startAt: now, strength: speechJustPaused ? 1.1 : 0.88 };
            nextNodAllowedAtRef.current = now + 1800 + Math.random() * 1400;
          }
        } else {
          prevCandSpeakingRef.current = false;
        }

        if ((curState === 'ACKNOWLEDGING' || (stateChanged && curState === 'GREETING')) && !nodImpulseRef.current && now >= nextNodAllowedAtRef.current) {
          nodImpulseRef.current = { startAt: now, strength: 1.15 };
          nextNodAllowedAtRef.current = now + 1600;
        }

        if (
          (curState === 'SPEAKING' || curState === 'ASKING_QUESTION') &&
          activeSpeechLevel > 0.42 &&
          !nodImpulseRef.current &&
          now >= nextNodAllowedAtRef.current
        ) {
          nodImpulseRef.current = { startAt: now, strength: 0.72 };
          nextNodAllowedAtRef.current = now + 1900 + Math.random() * 1300;
        }
      }

      if (nodImpulseRef.current) {
        const nodElapsed = now - nodImpulseRef.current.startAt;
        const nodDur = 780;
        if (nodElapsed >= nodDur) {
          nodImpulseRef.current = null;
        } else {
          const p = nodElapsed / nodDur;
          // Double-beat natural human nod (primary dip + soft secondary confirmation)
          const wave = Math.sin(p * Math.PI) * (0.65 + 0.35 * Math.sin(p * Math.PI * 2.1));
          nodOffsetY = wave * 4.4 * nodImpulseRef.current.strength;
          nodTiltDeg = -wave * 0.65 * nodImpulseRef.current.strength;
          nodBrow = Math.sin(p * Math.PI) * 0.24 * nodImpulseRef.current.strength;
        }
      }

      // 5. Layered multi-frequency non-robotic posture, breathing, and facial expressions
      const breath = prefersReducedMotion || isCompleted ? 0 : Math.sin(t * 1.38);
      const swayA = prefersReducedMotion || isCompleted ? 0 : Math.sin(t * 0.47) * 0.6 + Math.sin(t * 0.79 + 1.1) * 0.4;
      const swayB = prefersReducedMotion || isCompleted ? 0 : Math.sin(t * 0.61 + 0.5) * 0.65 + Math.sin(t * 1.07) * 0.35;

      const isSpeakingNow = curProfile.allowMouthMotion && activeSpeechLevel > 0.04;
      if (prevSpeechActiveRef.current && !isSpeakingNow && blinkStartAtRef.current === null && now - lastBlinkEndedAtRef.current > 1600) {
        blinkStartAtRef.current = now;
      }
      prevSpeechActiveRef.current = isSpeakingNow;

      const adj = adjustmentsRef.current;
      const targetSmile = Math.max(0, Math.min(1, curProfile.baseSmile + appreciationRef.current + (adj?.smileDelta ?? 0)));
      const targetEyeWarmth = Math.max(0, Math.min(1, curProfile.eyeWarmth + appreciationRef.current * 0.75 + (adj?.eyeWarmthDelta ?? 0)));
      const targetBrowLift = Math.max(
        0,
        Math.min(
          1,
          curProfile.baseBrowLift +
            nodBrow +
            (adj?.browLiftDelta ?? 0) +
            (isSpeakingNow ? Math.min(0.48, activeSpeechLevel * 0.62) : 0),
        ),
      );
      const targetBrowFurrow = Math.max(0, Math.min(1, curProfile.baseBrowFurrow + (adj?.browFurrowDelta ?? 0)));

      // Expressive body, shoulder & head motion driven by speech energy and natural posture sway
      const speechEmphasisY = isSpeakingNow ? activeSpeechLevel * 3.4 : 0;
      const targetOffsetY = breath * 0.95 + nodOffsetY + speechEmphasisY;
      const targetOffsetX = swayA * (isSpeakingNow ? 3.2 : 1.35);
      const targetTiltDeg =
        curProfile.baseHeadTiltDeg +
        (adj?.headTiltDeltaDeg ?? 0) +
        nodTiltDeg +
        swayB * (curState === 'THINKING' || curState === 'PROCESSING_ANSWER' ? 0.52 : isSpeakingNow ? 1.55 : 0.68);
      const targetScale =
        curProfile.postureScale +
        (adj?.postureScaleDelta ?? 0) +
        breath * 0.0032 +
        (isSpeakingNow ? activeSpeechLevel * 0.011 : 0);

      // 6. Frame-rate-independent smooth interpolation
      mouthOpenRef.current = expSmooth(mouthOpenRef.current, targetMouth, dtSec, targetMouth > 0.01 ? 28 : 34);
      lipSpreadRef.current = expSmooth(lipSpreadRef.current, targetSpread, dtSec, 22);
      lipRoundRef.current = expSmooth(lipRoundRef.current, targetRound, dtSec, 22);
      smileLiftRef.current = expSmooth(smileLiftRef.current, targetSmile, dtSec, 5.5);
      eyeWarmthRef.current = expSmooth(eyeWarmthRef.current, targetEyeWarmth, dtSec, 5.5);
      browLiftRef.current = expSmooth(browLiftRef.current, targetBrowLift, dtSec, 7.5);
      browFurrowRef.current = expSmooth(browFurrowRef.current, targetBrowFurrow, dtSec, 5.5);
      gazeXRef.current = expSmooth(gazeXRef.current, prefersReducedMotion ? 0 : gazeTargetRef.current.x, dtSec, 11);
      gazeYRef.current = expSmooth(gazeYRef.current, prefersReducedMotion ? 0 : gazeTargetRef.current.y, dtSec, 11);
      headOffsetYRef.current = expSmooth(headOffsetYRef.current, targetOffsetY, dtSec, 6.5);
      headOffsetXRef.current = expSmooth(headOffsetXRef.current, targetOffsetX, dtSec, 5.5);
      headTiltRef.current = expSmooth(headTiltRef.current, (targetTiltDeg * Math.PI) / 180, dtSec, 5.5);
      scaleRef.current = expSmooth(scaleRef.current, targetScale, dtSec, 5);

      if (base && work && mask && ctx) {
        drawExpressivePortrait(ctx, base, work, mask, {
          mouthOpen: mouthOpenRef.current,
          lipSpread: lipSpreadRef.current,
          lipRound: lipRoundRef.current,
          smileLift: smileLiftRef.current,
          blink,
          gazeX: gazeXRef.current,
          gazeY: gazeYRef.current,
          eyeWarmth: eyeWarmthRef.current,
          browLift: browLiftRef.current,
          browFurrow: browFurrowRef.current,
          headOffsetY: headOffsetYRef.current,
          headOffsetX: headOffsetXRef.current,
          headTiltRad: headTiltRef.current,
          scale: scaleRef.current,
        });
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const equalizer = (mode === 'speaking' || mode === 'listening') && (
    <span className={`inline-flex items-center ${s.barGap}`} aria-hidden="true">
      {EQUALIZER_BARS.map((barIdx) => {
        const animClass = hasLiveSignal
          ? 'ai-eq-bar--live'
          : mode === 'speaking'
            ? 'bot-bar-speak'
            : 'bot-bar-listen';
        return (
          <span
            key={barIdx}
            className={`${s.barWidth} rounded-full ai-eq-bar ai-eq-bar-${barIdx} ${animClass}`}
          />
        );
      })}
    </span>
  );

  const statusPill = (
    <div
      className={`inline-flex items-center gap-2 rounded-full border font-medium transition-colors ${s.badge} ${theme.badgeClass}`}
    >
      <span
        className={`h-2 w-2 rounded-full ${theme.dotClass} ${
          mode !== 'idle' ? 'animate-pulse' : ''
        }`}
      />
      <span>{displayLabel}</span>
      {equalizer}
    </div>
  );

  const videoCard = (
    <div
      className={`group relative flex flex-shrink-0 items-center justify-center ${s.stage}`}
      role="img"
      aria-label={`${interviewerName ? `${interviewerName} interviewer` : 'Interviewer'}: ${displayLabel}`}
    >
      <div className={`pointer-events-none absolute -inset-1 orb-halo ai-avatar-halo ${s.frameRound}`} />

      <div
        className={`relative h-full w-full ${s.frameRound} p-[2.5px] ai-avatar-shell transition-transform duration-300 ${
          hasLiveSignal ? 'ai-avatar-shell--live' : ''
        }`}
      >
        <div className={`relative h-full w-full overflow-hidden bg-slate-950 ${s.innerRound}`}>
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            className="block h-full w-full select-none object-cover"
          />

          {/* Smooth real-office warm lamp shimmer & subtle webcam vignette */}
          <div className="pointer-events-none absolute inset-0 ai-video-lamp-glow" aria-hidden="true" />
          <div className="pointer-events-none absolute inset-0 ai-video-vignette" aria-hidden="true" />

          {/* Top video-call HUD */}
          {(roundLabel || questionCountLabel) && (
            <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-2">
              {roundLabel ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-md">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {roundLabel}
                </span>
              ) : (
                <span />
              )}
              {questionCountLabel && (
                <span className="rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-semibold text-white/95 backdrop-blur-md">
                  {questionCountLabel}
                </span>
              )}
            </div>
          )}

          {interviewerName && (
            <div className="pointer-events-none absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-lg bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md">
              <span className={`h-2 w-2 rounded-full ${theme.dotClass} ${mode !== 'idle' ? 'animate-pulse' : ''}`} />
              <span>{interviewerName}</span>
            </div>
          )}

          {mode === 'processing' && (
            <div
              className="pointer-events-none absolute inset-0 animate-pulse bg-amber-500/10"
              aria-hidden="true"
            />
          )}
        </div>
      </div>
    </div>
  );

  if (layout === 'inline') {
    return (
      <div className={`flex items-center gap-3 ${rootStateClasses} ${className}`}>
        {videoCard}
        <div className="min-w-0 space-y-1">
          {statusPill}
          {displayHint && (
            <p className={`${s.hint} text-[var(--textSecondary)] truncate`}>{displayHint}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col items-center text-center ${rootStateClasses} ${className}`}>
      {videoCard}
      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
        {statusPill}
        {displayHint && (
          <span className={`${s.hint} text-[var(--textSecondary)]`}>{displayHint}</span>
        )}
      </div>
    </div>
  );
}
