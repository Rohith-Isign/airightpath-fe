/**
 * Learning platform types — Learn, Grow and Career.
 *
 * Mirrors `com.rightpath.dto.learning.LearningDtos` on the backend; a change to
 * one is a change to the other.
 *
 * Business rules the shapes encode:
 * 1. Plan tiers are cumulative: FREE < LEARN < GROW < CAREER. FREE needs no
 *    grant and covers results, skill gaps and the roadmap. The server enforces
 *    the tier on every call; the UI only mirrors it.
 * 2. Every skill gap comes from the candidate's own results and carries its
 *    evidence. `NOT_ASSESSED` (never tested) is kept apart from a low score, and
 *    has `currentScore: null` rather than 0.
 * 3. Scores are 0-100 everywhere. The target for a skill is 70.
 * 4. Improvement never implies a hiring outcome.
 */

export type LearningTier = 'FREE' | 'LEARN' | 'GROW' | 'CAREER';

export type SkillGapPriority = 'HIGH' | 'MEDIUM' | 'LOW';

export type SkillGapStatus = 'WEAK' | 'PARTIAL' | 'NOT_ASSESSED';

export type TopicProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export type LearningModuleTab = 'learn' | 'grow' | 'career';

// ── Entitlement ─────────────────────────────────────────────────────────────

export interface ModuleEntitlement {
  candidateEmail: string;
  tier: LearningTier;
  learnEnabled: boolean;
  growEnabled: boolean;
  careerEnabled: boolean;
  expiresAt?: string | null;
  /** True when the plan end date has passed; every plan is then off. Result visibility does not expire. */
  expired: boolean;
  adminNote?: string | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
  /** The candidate's default result visibility; a job may override it (the server applies that). */
  results: ResultVisibility;
}

/** Which of L1-L4 a candidate may see. */
export interface ResultVisibility {
  l1: boolean;
  l2: boolean;
  l3: boolean;
  l4: boolean;
}

/** A per-job override; a null level follows the candidate's setting. */
export interface JobResultVisibility {
  jobPrefix: string;
  jobTitle?: string | null;
  l1: boolean | null;
  l2: boolean | null;
  l3: boolean | null;
  l4: boolean | null;
}

export interface JobOption {
  jobPrefix: string;
  jobTitle: string;
}

/** Admin → User Management → Manage Access. */
export interface CandidateAccessView {
  access: ModuleEntitlement;
  jobOverrides: JobResultVisibility[];
  jobs: JobOption[];
}

export interface CandidateAccessUpdate {
  learnEnabled: boolean;
  growEnabled: boolean;
  careerEnabled: boolean;
  expiresAt?: string | null;
  adminNote?: string;
  results: ResultVisibility;
  jobOverrides: JobResultVisibility[];
}

export interface AccessPreview {
  jobPrefix: string;
  jobTitle: string;
  visibleLevels: string[];
  hiddenLevels: string[];
  visibleResults: EvidenceSource[];
  strengths: string[];
  weaknesses: string[];
  skillGaps: string[];
}

export interface CandidateJobAccessRow {
  candidateEmail: string;
  learnEnabled: boolean;
  growEnabled: boolean;
  careerEnabled: boolean;
  showL1: boolean;
  showL2: boolean;
  showL3: boolean;
  showL4: boolean;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface BulkAccessRequest {
  jobPrefix: string;
  candidateEmails: string[];
  showL1?: boolean | null;
  showL2?: boolean | null;
  showL3?: boolean | null;
  showL4?: boolean | null;
  learnEnabled?: boolean | null;
  growEnabled?: boolean | null;
  careerEnabled?: boolean | null;
}

export interface BulkAccessResponse {
  jobPrefix: string;
  updatedCount: number;
  skippedCount: number;
  rows: CandidateJobAccessRow[];
}

// ── Skill gaps (evidence) ───────────────────────────────────────────────────

export interface SkillGapItem {
  id: string;
  skillName: string;
  /** 0-100; null when the skill was never assessed. */
  currentScore: number | null;
  targetScore: number;
  priority: SkillGapPriority;
  status: SkillGapStatus;
  /** e.g. L1_APTITUDE, L1_CODING, L2_TECHNICAL, L3_ADVANCED_TECHNICAL, L4_MANAGERIAL */
  sourceStage: string;
  evidence: string[];
  questionNumbers: number[];
  recommendedAction?: string | null;
}

export interface SkillStrength {
  skillName: string;
  score: number;
  sourceStage: string;
  evidence: string;
}

export interface EvidenceSource {
  stage: string;
  label: string;
  completedAt?: string | null;
  overallScore?: number | null;
  unansweredCount: number;
  unansweredTopics: string[];
  needsHumanReview: boolean;
  humanReviewed: boolean;
}

/** One skill's score in one released round, so the roadmap can show its trend. */
export interface SkillRoundScore {
  skillName: string;
  /** e.g. L1_CODING, L2_TECHNICAL, L3_ADVANCED_TECHNICAL. */
  stage: string;
  score: number;
}

export interface SkillGapReport {
  jobPrefix: string;
  jobTitle: string;
  evidenceAsOf?: string | null;
  gaps: SkillGapItem[];
  strengths: SkillStrength[];
  sources: EvidenceSource[];
  /** Levels released to the candidate for this job (e.g. ["L1","L2"]); only these are shown. */
  visibleLevels: string[];
  /** Every assessed (skill, round, score). Absent on reports from an older server. */
  roundScores?: SkillRoundScore[];
  /** Exact skills entered by admin on the Job Post (never inferred from description). */
  requiredSkills?: string[];
  disclaimer: string;
}

export interface LearningJob {
  jobPrefix: string;
  jobTitle: string;
  evidenceAsOf?: string | null;
  hasPlan: boolean;
  /** Newer results exist than the plan was built from. */
  planOutdated: boolean;
}

/** Every active job created by an admin, with safe status flags for the candidate Job ID dropdown. */
export interface LearningJobCatalogItem {
  jobPrefix: string;
  jobTitle: string;
  keySkills: string[];
  attempted: boolean;
  resultsReleased: boolean;
  hasPlan: boolean;
}

// ── Plan, topics, lessons ───────────────────────────────────────────────────

export interface LearningTopic {
  id: string;
  position: number;
  title: string;
  skillName: string;
  priority: SkillGapPriority;
  estimatedMinutes: number;
  objectives: string[];
  conceptSummary: string;
  evidence?: string | null;
  baselineScore?: number | null;
  status: TopicProgressStatus;
  lessonReady: boolean;
  /** Best topic-test score, 0-100; null until a test is submitted. Passing it completes the topic. */
  testScore?: number | null;
  /** Latest re-test score on the completed topic. */
  retestScore?: number | null;
  /** Where the topic sits in its skill's upskill program; null on older plans. */
  programStage?: 'FOUNDATION' | 'INTERMEDIATE' | 'ADVANCED' | null;
}

export interface PlanProgress {
  topicsTotal: number;
  topicsCompleted: number;
  topicsInProgress: number;
  percentComplete: number;
}

export interface LearningPlan {
  id: number;
  jobPrefix: string;
  jobTitle?: string;
  generatedAt: string;
  evidenceAsOf?: string | null;
  outdated: boolean;
  skillGaps: SkillGapItem[];
  topics: LearningTopic[];
  progress: PlanProgress;
}

export interface CodeExample {
  language: string;
  snippet: string;
  explanation?: string | null;
}

export interface LessonSection {
  heading: string;
  body: string;
  example?: CodeExample | null;
  tip?: string | null;
}

export interface LessonExercise {
  prompt: string;
  hint?: string | null;
  solution?: string | null;
}

export interface LessonContent {
  topicId: string;
  title: string;
  skillName: string;
  introduction: string;
  sections: LessonSection[];
  keyPoints: string[];
  commonMistakes: string[];
  /** Where this is used at work; empty on older lessons. */
  useCases?: string[];
  exercises: LessonExercise[];
  previousTopicId?: string | null;
  nextTopicId?: string | null;
}

// ── Tutor chat, notes, practice ─────────────────────────────────────────────

export interface LearnChatMessage {
  id: string;
  topicId: string;
  role: 'candidate' | 'assistant';
  content: string;
  createdAt: string;
}

export interface TopicNote {
  topicId: string;
  topicTitle: string;
  content: string;
  updatedAt?: string | null;
}

/** Before it is answered, `correctOptionIndex` and `explanation` are null. */
export interface PracticeQuestion {
  id: string;
  topicId: string;
  prompt: string;
  options: string[];
  difficulty: 'FOUNDATIONAL' | 'STANDARD' | 'ADVANCED';
  selectedIndex?: number | null;
  correct?: boolean | null;
  correctOptionIndex?: number | null;
  explanation?: string | null;
}

export interface PracticeSubmissionResult {
  questionId: string;
  correct: boolean;
  correctOptionIndex: number;
  explanation?: string | null;
}

// ── Dashboard ───────────────────────────────────────────────────────────────

export interface LearningDashboard {
  access: ModuleEntitlement;
  jobs: LearningJob[];
  /**
   * Jobs with scored results the administrator has not released to the candidate yet.
   * A count only; absent on an older server.
   */
  jobsAwaitingRelease?: number;
  topicsTotal: number;
  topicsCompleted: number;
  topicsInProgress: number;
  practiceAnswered: number;
  practiceCorrect: number;
  notesCount: number;
  professorSessions: number;
  averageMastery?: number | null;
  latestReassessment?: ReassessmentAttempt | null;
  recentNotes: TopicNote[];
}

// ── Grow: AI Professor ──────────────────────────────────────────────────────

export type UnderstandingLevel = 'NEEDS_REVIEW' | 'DEVELOPING' | 'STRONG';

export interface ProfessorTurn {
  id: string;
  role: 'professor' | 'candidate';
  content: string;
  createdAt: string;
  understandingLevel?: UnderstandingLevel | null;
  coachingTip?: string | null;
}

export interface ProfessorSession {
  sessionId: string;
  topicId: string;
  topicTitle: string;
  skillName: string;
  status: 'ACTIVE' | 'COMPLETED';
  /** Empty in the history list; full when a single session is loaded. */
  turns: ProfessorTurn[];
  masteryScore?: number | null;
  summary?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
}

export interface SpeakTurn {
  role: 'candidate' | 'professor';
  content: string;
}

export interface SpeakTranscribeChunkResponse {
  empty: boolean;
  transcript: string;
}

export interface SpeakProfessorResponse {
  empty: boolean;
  transcript: string;
  replyText: string;
  audioBase64?: string | null;
}

export interface GrowTtsResponse {
  audioBase64?: string | null;
}

export interface GrowTaskItem {
  id: string;
  text: string;
  done: boolean;
}

export interface GrowTopicTracker {
  topicId: string;
  planId?: number | null;
  checkedObjectives: number[];
  completedSteps?: number[];
  personalTasks: GrowTaskItem[];
  allTasksDone: boolean;
  sessionPaused: boolean;
  updatedAt?: string | null;
}

export interface GrowTrackerUpdatePayload {
  checkedObjectives?: number[];
  completedSteps?: number[];
  personalTasks?: GrowTaskItem[];
  allTasksDone?: boolean;
  sessionPaused?: boolean;
}

export interface GrammarProgressView {
  points: number;
  streak: number;
  readTopicIds: string[];
  masteredTopicIds: string[];
  bestScoreByTopic: Record<string, number>;
  updatedAt?: string | null;
}

export interface GrowVoiceLogEntry {
  id: string;
  role: 'candidate' | 'professor';
  content: string;
  createdAt?: string | null;
}

export interface GrowVoiceLogView {
  scopeKey: string;
  messages: GrowVoiceLogEntry[];
  updatedAt?: string | null;
}

// ── Career ──────────────────────────────────────────────────────────────────

export interface SkillProgress {
  skillName: string;
  baselineScore?: number | null;
  currentScore?: number | null;
  delta?: number | null;
}

export interface CareerRolePath {
  id: string;
  roleTitle: string;
  readinessPercentage: number;
  matchingSkills: string[];
  missingSkills: string[];
  recommendedAction: string;
  internalMatch: boolean;
}

export interface ReassessmentAttempt {
  id: string;
  jobPrefix: string;
  submittedAt?: string | null;
  baselineScore?: number | null;
  score?: number | null;
  delta?: number | null;
  skills: SkillProgress[];
  summary: string;
}

export interface RoleReadinessProfile {
  jobPrefix: string;
  jobTitle?: string;
  baselineScore?: number | null;
  currentReadinessScore?: number | null;
  deltaScore?: number | null;
  tier: LearningTier;
  skills: SkillProgress[];
  recommendedRoles: CareerRolePath[];
  reassessmentHistory: ReassessmentAttempt[];
  disclaimer: string;
}

export interface ReassessmentQuestion {
  id: string;
  skillName: string;
  prompt: string;
  options: string[];
  difficulty: string;
}

export interface ReassessmentGenerated {
  attemptId: string;
  jobPrefix: string;
  questions: ReassessmentQuestion[];
}

export type SupportCategory = 'RESUME_REVIEW' | 'MOCK_INTERVIEW' | 'CAREER_GUIDANCE' | 'JOB_REFERRAL' | 'OTHER';

export type SupportStatus = 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'RESOLVED';

export interface CareerSupportRequest {
  id: number;
  candidateEmail: string;
  jobPrefix?: string | null;
  category: SupportCategory;
  message: string;
  status: SupportStatus;
  assignedTo?: string | null;
  followUp?: string | null;
  createdAt: string;
  updatedAt?: string | null;
  resolvedAt?: string | null;
}

export interface SupportRequestUpdate {
  status?: SupportStatus;
  assignedTo?: string;
  followUp?: string;
}

// ── Admin: candidate learning progress & daily assessment tracking ──────────

export interface AdminSkillProgress {
  skillName: string;
  baselineScore?: number | null;
  topicsTotal: number;
  topicsCompleted: number;
  topicsInProgress: number;
  percentComplete: number;
  avgTestScore?: number | null;
  latestRetestScore?: number | null;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
}

export interface AdminDailyActivity {
  date: string;
  topicsStarted: number;
  topicsCompleted: number;
  testsTaken: number;
  testsPassed: number;
  avgTestScore?: number | null;
  practiceAttempted: number;
  practiceSolved: number;
}

export type LearningExamKind =
  | TopicTestKind
  | 'PRACTICE_MCQ'
  | 'PRACTICE_CODING'
  | 'CODING_TEST'
  | 'REASSESSMENT'
  | 'COMMUNICATION';

export interface AdminTestAttempt {
  testId: string;
  kind: LearningExamKind;
  topicTitle: string;
  skillName: string;
  score?: number | null;
  correctCount?: number | null;
  totalQuestions: number;
  passed?: boolean | null;
  submittedAt?: string | null;
}

export interface AdminTopicProgress {
  topicId: string;
  skillName: string;
  stage: 'FOUNDATION' | 'INTERMEDIATE' | 'ADVANCED';
  title: string;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  baselineScore?: number | null;
  bestTestScore?: number | null;
  latestRetestScore?: number | null;
  attemptsCount: number;
  startedAt?: string | null;
  completedAt?: string | null;
}

export interface AdminCandidateLearningSummary {
  candidateEmail: string;
  jobPrefix: string;
  jobTitle: string;
  hasPlan: boolean;
  generatedAt?: string | null;
  topicsTotal: number;
  topicsCompleted: number;
  topicsInProgress: number;
  percentComplete: number;
  testsTaken: number;
  testsPassed: number;
  avgTestScore?: number | null;
  practiceAnswered: number;
  practiceCorrect: number;
  currentStreakDays: number;
  requiredSkills: string[];
  skills: AdminSkillProgress[];
  topics?: AdminTopicProgress[];
  dailyActivity: AdminDailyActivity[];
  recentTests: AdminTestAttempt[];
}

// ── Daily and Weekly Learning Updates ───────────────────────────────────────

export type LearningUpdateCadence = 'DAILY' | 'WEEKLY';

export interface LearningUpdate {
  id: string;
  candidateEmail: string;
  jobPrefix?: string | null;
  cadence: LearningUpdateCadence;
  periodDate: string;
  topicsCovered: string;
  challenges?: string | null;
  nextSteps: string;
  hoursSpent?: number | null;
  confidenceLevel?: number | null;
  reviewerNote?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LearningUpdatePayload {
  cadence: LearningUpdateCadence;
  jobPrefix?: string | null;
  periodDate: string;
  topicsCovered: string;
  challenges?: string | null;
  nextSteps: string;
  hoursSpent?: number | null;
  confidenceLevel?: number | null;
}

/** Display helpers shared by Learn, Grow, Career and the admin dialog. */
export const TIER_LABEL: Record<LearningTier, string> = {
  FREE: 'Free',
  LEARN: 'Learn',
  GROW: 'Grow',
  CAREER: 'Career',
};

export const TIER_DESCRIPTION: Record<LearningTier, string> = {
  FREE: 'Your released results and skill analysis',
  LEARN: 'Tutorials, skill-gap topics, topic tests and the upskill program',
  GROW: 'AI Professor sessions, assignments and mastery',
  CAREER: 'Job roles, career roadmap, mentors and job readiness',
};

export const SUPPORT_CATEGORY_LABEL: Record<SupportCategory, string> = {
  RESUME_REVIEW: 'Resume review',
  MOCK_INTERVIEW: 'Mock interview',
  CAREER_GUIDANCE: 'Career guidance',
  JOB_REFERRAL: 'Job referral',
  OTHER: 'Other',
};

// ── Topic tests, re-tests and the final plan test ─────────────────────────

/** TOPIC completes the topic when passed; RETEST checks a completed topic; FINAL covers the whole plan. */
export type TopicTestKind = 'TOPIC' | 'RETEST' | 'FINAL';

/** Before submission, `correctOptionIndex`, `correct` and `explanation` are null: answers stay on the server. */
export interface TestQuestion {
  id: string;
  topicId: string;
  topicTitle: string;
  prompt: string;
  options: string[];
  difficulty: string;
  selectedOptionIndex?: number | null;
  correctOptionIndex?: number | null;
  correct?: boolean | null;
  explanation?: string | null;
}

/** Admin → candidate profile: a finished test, or the quick questions answered inside one topic. */
export interface AnswerSheet {
  id: string;
  kind: 'TOPIC' | 'RETEST' | 'FINAL' | 'REASSESSMENT' | 'QUICK';
  title: string;
  jobPrefix?: string | null;
  score?: number | null;
  correct: number;
  total: number;
  /** Null for quick questions, which have no pass mark. */
  passed?: boolean | null;
  answeredAt?: string | null;
}

/** One row of the candidate's learning alerts. TEST stays until it is taken; the others until seen. */
export interface LearningAlert {
  id: string;
  type: 'TEST' | 'FEEDBACK' | 'MENTOR' | 'ACCESS';
  title: string;
  detail?: string | null;
  jobPrefix?: string | null;
  at: string;
  /** TEST only: the last date to start it. */
  dueAt?: string | null;
}

export type LearnerStatus = 'STUCK' | 'INACTIVE' | 'ACTIVE' | 'NOT_STARTED' | 'COMPLETED';

/** One candidate on one job, for the admin. `jobPrefix` is empty when they have Learn but no roadmap. */
export interface LearnerRow {
  email: string;
  name: string;
  jobPrefix: string;
  jobTitle?: string | null;
  learnOn: boolean;
  hasPlan: boolean;
  topicsTotal: number;
  topicsCompleted: number;
  percentComplete: number;
  averageTestScore?: number | null;
  lastWeeklyScore?: number | null;
  bestFinalCodingScore?: number | null;
  bestFinalTestScore?: number | null;
  waitingTests: number;
  missedTests: number;
  lastActiveAt?: string | null;
  status: LearnerStatus;
  stuckOn?: string | null;
  skills: { name: string; topicsCompleted: number; topicsTotal: number; averageScore?: number | null }[];
}

export interface AnswerSheetView {
  sheet: AnswerSheet;
  /** False when only the score was saved, so what they chose is unknown. */
  answersKept: boolean;
  questions: {
    topic?: string | null;
    prompt: string;
    options: string[];
    selectedIndex?: number | null;
    correctIndex: number;
    explanation?: string | null;
  }[];
  /** The coding part of a final test; each opens as a practice question. */
  coding: { itemId: string; title: string }[];
  /** Proctored tests only. */
  warnings?: number | null;
  /** Why a proctored test ended itself; null when the candidate submitted it. */
  endReason?: string | null;
}

/** One conversation with the AI tutor or assistant; `topic` and `ref` together identify it. */
export interface LearningConversation {
  topic: string;
  ref: string;
  title: string;
  questions: number;
  lastAt: string;
}

export interface LearningConversationMessage {
  role: 'candidate' | 'assistant';
  content: string;
  at: string;
}

export interface TopicTestScore {
  topicId: string;
  topicTitle: string;
  correct: number;
  total: number;
  score: number;
  passed: boolean;
}

export interface TopicTest {
  id: string;
  kind: TopicTestKind;
  jobPrefix: string;
  topicId?: string | null;
  title: string;
  status: 'GENERATED' | 'SUBMITTED';
  passMark: number;
  questions: TestQuestion[];
  score?: number | null;
  correctCount?: number | null;
  totalQuestions: number;
  passed?: boolean | null;
  /** On a re-test: the topic test score it is compared with. */
  previousScore?: number | null;
  /** Per-topic breakdown; one row on a topic test, one per topic on a final test. */
  topicScores: TopicTestScore[];
  createdAt: string;
  submittedAt?: string | null;
  /** Final test only: the coding part, solved in the practice editor against hidden tests. */
  coding?: FinalCodingTask[];
  /** Final test only: coding problems that must be solved to pass. */
  codingToPass?: number;
}

export interface FinalCodingTask {
  itemId: string;
  title: string;
  skill: string;
  subjectTitle: string;
  difficulty: string;
  status: 'NOT_STARTED' | 'ATTEMPTED' | 'SOLVED';
}

/** Interview round / assessment labels for the results journey: L1 assessment, then the L2-L4 interviews. */
export const STAGE_LEVELS = [
  { level: 'L1', title: 'Aptitude & Coding Assessment', stages: ['L1_APTITUDE', 'L1_CODING'] },
  { level: 'L2', title: 'Technical AI Interview', stages: ['L2_TECHNICAL'] },
  { level: 'L3', title: 'Advanced Technical Interview', stages: ['L3_ADVANCED_TECHNICAL'] },
  // The fourth round is stored as L4_MANAGERIAL by the interview module.
  { level: 'L4', title: 'Final / Practical Round', stages: ['L4_MANAGERIAL'] },
] as const;
