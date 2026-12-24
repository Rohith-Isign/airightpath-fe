export type AttemptStatus = "NOT_ATTEMPTED" | "IN_PROGRESS" | "COMPLETED";
export type InterviewResult = "PENDING" | "PASSED" | "FAILED";

/** A person's decision on a finished interview. */
export interface InterviewReviewDTO {
  reviewerEmail?: string;
  notes?: string;
  /** The result they imposed, or absent where the AI's stands. */
  overriddenResult?: InterviewResult;
  overrideReason?: string;
  reviewedAt?: string;
}

export interface InterviewReviewRequest {
  notes?: string;
  /** Null leaves the AI's result standing. */
  overriddenResult: InterviewResult | null;
  /** Required whenever a result is imposed. */
  overrideReason?: string;
}
/**
 * The five verdicts the grader can return.
 *
 * The "lean" pair was missing and `STRONG_NO_HIRE` was invented — the server
 * has never emitted it. That mattered: `LEAN_HIRE` is a pass on the server
 * (`PASS_RECOMMENDATIONS`) but fell through the badge's colour check to red,
 * so a candidate the AI recommended hiring was shown in the same colour as one
 * it rejected.
 */
export type Recommendation =
  | "STRONG_HIRE"
  | "HIRE"
  | "LEAN_HIRE"
  | "LEAN_NO_HIRE"
  | "NO_HIRE";
export type CompletionReason =
  | "NATURAL_COMPLETION"
  | "EARLY_TERMINATION_POOR_PERFORMANCE"
  | "CANDIDATE_ENDED"
  | "PROCTORING_VIOLATION"
  | "TIMEOUT"
  | "MAX_SKIPS";

export interface EvaluationCategory {
  id?: number;
  jobPrefix: string;
  categoryName: string;
  weight: number;
  description?: string;
}

/** A stored prompt for a job (aptitude/coding/interview stages). */
/** A built-in prompt: what a job uses until it is given one of its own. `promptStage` is null for aptitude and coding. */
export interface DefaultPromptRecord {
  promptType: string;
  promptStage: string | null;
  prompt: string;
}

export interface PromptRecord {
  id: number;
  jobPrefix: string;
  promptType: string;
  promptStage: string;
  prompt: string;
}

export interface EvaluationScore {
  categoryName: string;
  score: number;
  weight: number;
  feedback: string;
}

export interface InterviewEvaluation {
  overallScore: number;
  overallFeedback: string;
  categoryScores: EvaluationScore[];
  recommendation: Recommendation;
}

// export interface BulkInterviewAssignRequest {
//   emails: string[];
//   jobPrefix: string;
//   deadlineTime: string;
//   sendEmail: boolean;
// }

/**
 * Which interview a schedule is for.
 *
 * Distinct from `InterviewPhase`: a round is a separately scheduled event with
 * its own deadline, prompt and result, while a phase is a stretch within one
 * conversation.
 */
export type InterviewRound = 'L2_TECHNICAL' | 'L3_ADVANCED_TECHNICAL' | 'L4_MANAGERIAL';

export const INTERVIEW_ROUND_LABELS: Record<InterviewRound, string> = {
  L2_TECHNICAL: 'L2 — Technical',
  L3_ADVANCED_TECHNICAL: 'L3 — Advanced Technical',
  L4_MANAGERIAL: 'L4 — Managerial',
};

/** The short tag for a round: "L2", "L3", "L4". */
export const INTERVIEW_ROUND_SHORT: Record<InterviewRound, string> = {
  L2_TECHNICAL: 'L2',
  L3_ADVANCED_TECHNICAL: 'L3',
  L4_MANAGERIAL: 'L4',
};

/** How hard a round is pitched before the candidate has answered anything. */
export type InterviewDifficulty = 'FOUNDATIONAL' | 'STANDARD' | 'ADVANCED';

export const INTERVIEW_DIFFICULTY_LABELS: Record<InterviewDifficulty, string> = {
  FOUNDATIONAL: 'Foundational',
  STANDARD: 'Standard',
  ADVANCED: 'Advanced',
};

export const INTERVIEW_DIFFICULTY_HINTS: Record<InterviewDifficulty, string> = {
  FOUNDATIONAL: 'Core concepts and everyday usage. Assumes little commercial experience.',
  STANDARD: 'Competent working level — what and why, and the common pitfalls.',
  ADVANCED: 'Depth, trade-offs and scale. No time spent on definitions.',
};

/**
 * What a round's interview actually runs on, once the job's template has been
 * laid over the platform defaults.
 */
export interface EffectiveInterviewTemplate {
  minQuestions: number;
  maxQuestions: number;
  baselineDifficulty: InterviewDifficulty;
  adaptiveDifficulty: boolean;
  /** False when none of this was set by the job and it is all platform defaults. */
  configured: boolean;
  /**
   * True while the question limits and difficulty are switched off for this round (a server setting, for analysis).
   * The values above are still the saved ones; they come back into force when the pause is lifted.
   */
  paused?: boolean;
  /** While paused, the turn an interview is stopped at regardless. */
  safetyCap?: number;
}

export interface InterviewTemplateRequest {
  jobPrefix: string;
  round: InterviewRound;
  /** Null clears the override and goes back to the platform default. */
  minQuestions: number | null;
  maxQuestions: number | null;
  baselineDifficulty: InterviewDifficulty;
  adaptiveDifficulty: boolean;
}

export interface BulkInterviewAssignRequest {
  jobPrefix: string;
  emails: string[];
  /** When the interview opens. Omitted means now. */
  assignedAt?: string;
  deadlineTime: string; // ISO datetime string
  sendEmail?: boolean;
  /** Omitted books the technical round, matching the server's default. */
  round?: InterviewRound;
  questionsFromDate?: string; // ISO datetime string or Unix timestamp
  questionsToDate?: string; // ISO datetime string or Unix timestamp
}

export interface AudioChunkResponse {
  text: string;
  chunkIndex: number;
}

export interface InterviewSchedule {
  id: number;
  jobPrefix: string;
  email: string;
  attemptStatus: AttemptStatus;
  interviewResult: InterviewResult;
  recordReferences?: string;
  /** Where the shared screen was stored, when the candidate shared one. */
  screenRecordReferences?: string;
  /** Where the paired phone's recording was stored, one part per line, when a phone was paired. */
  mobileRecordReferences?: string;
  summaryReferences?: string;
  assignedAt: string;
  deadlineTime: string;
  /**
   * The graded result, parsed by the server.
   *
   * Typed as the shape actually stored — `VoiceEvaluationResult`, not
   * `InterviewEvaluation`, which describes the candidate-facing summary and
   * carries fields (`overallFeedback`) that no stored evaluation has.
   */
  evaluation?: VoiceEvaluationResult;
  proctoringWarnings?: number;
  warningCount?: number;
  startedAt?: string;
  endedAt?: string;
  /**
   * The raw stored JSON. Kept for anything that wants the original text;
   * prefer `evaluation`, which is the same thing already parsed.
   */
  evaluationJson?: string;
  completionReason?: CompletionReason;
  /**
   * Which interview this was. Always sent by the server, including for
   * schedules booked before rounds existed — those report the default round
   * rather than null, so the optional marker here is only about older clients.
   */
  round?: InterviewRound;
  /** Server-rendered label for `round`; prefer it over mapping the enum. */
  roundLabel?: string;
  /** Whether the AI's verdict was flagged for a person to look at. */
  needsHumanReview?: boolean;
  /** The result a reviewer imposed, or absent where the AI's stands. */
  overriddenResult?: InterviewResult;
  /** Who overturned it. */
  overriddenBy?: string;
  /**
   * The removal audit, set only on results an admin has taken off the list.
   *
   * Removal is soft: the transcript, proctoring events, recordings and
   * evaluation all survive, and these three say who removed the result, when
   * and why. Absent on every result that still stands.
   */
  deletedAt?: string;
  deletedBy?: string;
  deleteReason?: string;
  movedToStrengthOutAt?: string;
  strengthOutCandidateId?: string;
}

export interface StartInterviewRequest {
  /** This browser tab's session id for the interview, kept across a reload of the tab. */
  sessionId?: string;
  email: string;
  jobPrefix: string;
  resumeSummary?: string;
  mobileToken?: string;
  /**
   * Which booked interview to start.
   *
   * A candidate can have more than one outstanding — a repeat L2 alongside an
   * L3 — and they have already chosen from a list by the time they reach the
   * interview screen. Omitting this let the server fall back to whichever was
   * assigned most recently, which discarded that choice.
   */
  scheduleId?: number;
}

export interface StartInterviewResponse {
  sessionId: string;
  firstQuestion: string;
}

// In interview.types.ts
export interface AnswerQuestionRequest {
  interviewScheduleId: number;
  answer: string; // Changed from conversationHistory
  finalAnswer?: boolean;
  jobPrefix: string;
}

export interface AnswerQuestionResponse {
  nextQuestion: string;
  isComplete: boolean;
  summary?: string;
  evaluation?: InterviewEvaluation;
}

export type ConversationEntry = {
  role: "interviewer" | "candidate" | "filler" | "system";
  content: string;
  timestamp: string;
  isStreaming?: boolean;
  isCodingQuestion?: boolean;
  codeContent?: string;
  codeLanguage?: string;
  /** Stdout/stderr from the candidate's last run; absent if they never ran it. */
  codeOutput?: string;
};

/** A still taken from the candidate's paired phone during an interview. */
export interface MobileCapture {
  id: number;
  interviewScheduleId: number;
  /**
   * ROOM_PHOTO from the room scan; EXTRA_PERSON or NO_CANDIDATE when the phone saw a second person or nobody while the
   * interview ran; MONITOR_FRAME is the older periodic still, no longer taken.
   */
  kind: 'ROOM_PHOTO' | 'MONITOR_FRAME' | 'EXTRA_PERSON' | 'NO_CANDIDATE';
  frameIndex: number;
  capturedAt?: string;
}

// ==================== Voice Interview Types ====================

export type VoiceInterviewState =
  | "pre-start"
  | "starting"
  | "active"
  | "answering"
  | "reviewing"
  | "processing"
  | "completed"
  | "error";

// Voice interview REST types
export interface VoiceStartResponse {
  scheduleId: number;
  /** This window's id for the interview, sent with every message. Opening it in another window replaces it. */
  sessionId?: string;
  /**
   * When this interview runs out, as a server timestamp.
   *
   * The deadline rather than a duration, so the browser's clock cannot
   * disagree with the one the server enforces — and so a reload cannot
   * restart it. Optional only for older servers that do not send it.
   */
  expiresAt?: string;
  /** When the interview began, so a reloaded screen shows the true elapsed time. */
  startedAt?: string;
  /** Server UTC timestamp when this response was generated, for clock-skew adjustment. */
  serverTime?: string;
  firstQuestion: string;
  interviewerName: string;
  firstQuestionAudio: string | null; // base64 mp3
  /**
   * True when the server picked up an interview already under way.
   *
   * The server always resumed correctly — it keeps the transcript and the
   * question count — but the browser could not tell a resume from a fresh
   * start, so it rebuilt the screen empty and the candidate saw an interview
   * that had apparently lost everything they had said.
   */
  resumed?: boolean;
  /** Turns taken so far, so a resumed screen shows the real position. */
  questionsAsked?: number;
}

export interface VoiceSessionStatus {
  scheduleId: number;
  status: string;
  totalQuestionsAsked: number;
  warningCount: number;
  startedAt: string;
  expiresAt?: string;
  serverTime?: string;
  completionReason?: string;
  interviewerName: string;
}

// Word-level timestamp from Whisper
export interface WordTimestamp {
  word: string;
  start: number;
  end: number;
}

// WebSocket message types
export interface TranscriptionMessage {
  text: string;
  words: WordTimestamp[];
  duration: number;
  chunkIndex: number;
  /** Set when this chunk has been dealt with, even if it held no speech. */
  done?: boolean;
  /** Set on a chunk with no text that was clearly spoken in another language. */
  foreignLanguage?: string;
}

export interface AITokenMessage {
  token: string;
  done: boolean;
  fullText?: string;
}

export interface TTSAudioMessage {
  audio: string; // base64 mp3
  chunkIndex: number;
  isLast: boolean;
  text: string;
}

export interface TTSFallbackMessage {
  text: string;
}

export interface FillerMessage {
  text: string;
  type: "filler";
}

// In interview.types.ts
export interface ResponseCompleteMessage {
  response?: string; // The feedback + next question or summary
  error?: string;
  questionsAsked: number;
  isComplete: boolean;
  terminated: boolean;
  /** Why the interview ended: ai_closed, question_limit, or the server's own reason for forcing it. */
  reason?: string;
  /** Whether this turn is a new question, a follow-up on the last answer, or the same question re-asked. */
  turnKind?: 'NEW_QUESTION' | 'FOLLOW_UP' | 'REPHRASE';
  /** True when the code just submitted solved a different problem than the one asked: it earned no marks. */
  codeMismatch?: boolean;
  /** True when the answer just given was not in English: it was not scored, and the candidate is told so. */
  notEnglish?: boolean;
}

// Voice evaluation types
export interface VoiceEvaluationResult {
  overallScore: number;
  recommendation: Recommendation | null;
  categoryScores: VoiceCategoryScore[];
  speechAnalysis: SpeechAnalysis;
  summary: string;
  strengths: string[];
  areasForImprovement: string[];
  /**
   * How sure the grader was of its own verdict, 0.0 to 1.0.
   *
   * Not `speechAnalysis.confidenceScore`, which is how confident the
   * *candidate* sounded. The two being named alike is a trap: one is evidence
   * about the person, the other is a caveat on the machine's reading of them.
   */
  confidence?: number | null;
  /** Whether a person should look at this before it is acted on. */
  needsHumanReview?: boolean;
  /** Why it was flagged. Empty when it was not. */
  reviewReasons?: string[];
  /** Share of the scoring areas (by weight) that the questions asked about, 0 to 1. The overall counts only those. */
  coverage?: number;
  /** The mean over the assessed areas only. The overall is lower whenever some areas were never reached. */
  assessedScore?: number | null;
  /** How much the score rests on. INSUFFICIENT means too little was asked or answered to give a verdict. */
  evidenceLevel?: 'SUFFICIENT' | 'PARTIAL' | 'INSUFFICIENT';
  /** Everything a complete interview for this role should have tested, each with how the candidate did on it. */
  expectedConcepts?: {
    concept: string;
    area: string;
    status: 'CORRECT' | 'PARTIAL' | 'INCORRECT' | 'NOT_ASKED';
    questionNumbers?: number[] | null;
    /** What in the job it comes from: a required skill, a responsibility, or the depth the experience level needs. */
    requirement?: 'SKILL' | 'RESPONSIBILITY' | 'EXPERIENCE' | null;
    /** The required skill it belongs to. */
    skill?: string | null;
    /** CORE (the role cannot be done without it, counts double) or SUPPORTING. */
    importance?: 'CORE' | 'SUPPORTING' | null;
  }[];
  /** The pass mark: the share of the role's requirements, out of 100, a pass needs. */
  passMark?: number | null;
  /** "JD_SKILLS" when the score is the job's required skills, each as its own questions were rated. */
  scoreBasis?: 'JD_SKILLS' | 'WEIGHTED_CATEGORIES' | null;
  /** Whether the role fit reached the pass mark with every core skill shown. */
  meetsPassMark?: boolean | null;
  /** Why the result is what it is, in a sentence or two. */
  resultReason?: string | null;
  /** Core required skills the candidate did not show at all. */
  missingCoreSkills?: string[] | null;
  /** Where to improve: for each weak or untested area, the gap and what to study and practise, most important first. */
  improvementPlan?: { skill?: string | null; gap?: string | null; action: string; priority?: 'HIGH' | 'MEDIUM' | 'LOW' | null }[] | null;
  /** For each answered question: what the answer got right, and what cost it the missing marks. */
  answerNotes?: { questionNumber: number; gotRight: string; missed: string }[] | null;
  /** The area each interviewer question was about (FRONTEND, BACKEND, DATABASE, COMMUNICATION and so on). */
  questionAreas?: { questionNumber: number; area: string }[];
  /** Score against that full list, 0-100: 1 per concept answered well, a half partly, nothing wrong or not asked. */
  scopeScore?: number | null;
  /** One row per skill the job requires (technical round): score, level reached and the category it counts towards. */
  skillScores?: {
    skill: string;
    weight?: number | null;
    category?: string | null;
    mapped?: boolean | null;
    score: number;
    highestLevel?: TechnicalLevel | null;
    questionNumbers?: number[] | null;
    feedback?: string | null;
    assessed?: boolean;
  }[] | null;
  /** The verdict a senior interviewer would give the hiring manager, in a few sentences. */
  verdict?: string | null;
  /** The level the answers showed, with the level the job asks for. */
  observedSeniority?: string | null;
  /** What the job needs that this interview never tested. */
  notCovered?: string[] | null;
  /** Where answers were right but not deep enough for the role. */
  depthGaps?: string[] | null;
}

export interface VoiceCategoryScore {
  category: string;
  score: number;
  weight: number;
  feedback: string;
  /**
   * Numbers of the interviewer's questions this score is based on, in the order they were asked. Absent on a result
   * graded before this was recorded; empty when the area was never asked about.
   */
  questionNumbers?: number[] | null;
  /** False when no question tested this area: it is shown as not assessed and adds nothing to the overall. */
  assessed?: boolean;
  /** Set when this row is a skill rather than a scoring category: the category it counts towards. */
  group?: string;
  /**
   * Highest level of this area the candidate demonstrated (L2 only). Absent on a behavioural round and on a result
   * graded before levels were recorded: show nothing then, not NONE.
   */
  highestLevel?: TechnicalLevel | null;
  /** Whether the resume, projects or introduction showed this area. A claim, not proof of skill. Absent when not stated. */
  mapped?: boolean | null;
}

export type TechnicalLevel = 'NONE' | 'BASIC' | 'INTERMEDIATE' | 'ADVANCED' | 'EXPERT';

export interface SpeechAnalysis {
  averageWordsPerMinute: number;
  totalFillerWords: number;
  confidenceScore: number;
  paceAssessment: string;
  articulationFeedback: string;
}

// Item 4: Resume response
export interface ResumeResponse {
  hasActiveSession: boolean;
  scheduleId?: number;
  currentQuestionIndex?: number;
  warningCount?: number;
  interviewerName?: string;
  reason?: string;
  attemptStatus?: string;
  completionReason?: string;
  startedAt?: string;
  expiresAt?: string;
  serverTime?: string;
  conversationHistory?: Array<{
    role: string;
    content: string;
    timestamp: string;
    codeContent?: string;
    codeLanguage?: string;
    codeOutput?: string;
    turnKind?: string;
  }>;
}

// Item 15: Proctoring event
export interface ProctoringEvent {
  id: number;
  scheduleId: number;
  eventType: string;
  details: string;
  timestamp: string;
}

// Item 16: Interview stats
export interface InterviewStats {
  totalInterviews: number;
  passRate: number;
  avgScore: number;
  avgDurationMinutes: number;
}
