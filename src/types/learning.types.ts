/**
 * Phase 3 — Learning, Grow & Career Module Types.
 *
 * Business Logic Notes:
 * 1. Entitlements (`ModuleEntitlement`) are separated by module (`LEARN`, `GROW`, `CAREER`)
 *    and billing tier (`FREE_PROMO` now, `PAID` in future) so monetization can be turned on
 *    without changing candidate or admin workflows.
 * 2. Every learning roadmap (`LearningPlan`) is generated strictly from validated
 *    `SkillGapItem` records traced to L1/L2/L3 evaluation evidence (`RP-012`), never
 *    invented skills.
 * 3. Completing learning or reassessment improves skill readiness and never guarantees hiring.
 */

export type LearningModuleKey = 'LEARN' | 'GROW' | 'CAREER';

export type LearningPlanTier = 'FREE_PROMO' | 'PAID';

export type AccessStatus = 'GRANTED' | 'LOCKED' | 'EXPIRED';

export type SkillGapPriority = 'HIGH' | 'MEDIUM' | 'LOW';

export type TopicProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

/**
 * Per-candidate module access record controlled by Admin based on L1/L2/L3 results.
 */
export interface ModuleEntitlement {
  id?: number;
  candidateEmail: string;
  jobPrefix: string;
  learnEnabled: boolean;
  growEnabled: boolean;
  careerEnabled: boolean;
  /** Currently FREE_PROMO for all granted candidates; PAID reserved for Phase 4 billing. */
  planTier: LearningPlanTier;
  status: AccessStatus;
  grantedBy?: string;
  grantedAt?: string;
  expiresAt?: string;
  adminNote?: string;
}

export interface GrantLearningAccessRequest {
  candidateEmail: string;
  jobPrefix: string;
  learnEnabled: boolean;
  growEnabled: boolean;
  careerEnabled: boolean;
  planTier: LearningPlanTier;
  expiresAt?: string;
  adminNote?: string;
}

/**
 * Validated skill gap mapped from exam/interview rubric evidence (RP-012).
 */
export interface SkillGapItem {
  id: string;
  skillName: string;
  currentScore: number;
  targetScore: number;
  priority: SkillGapPriority;
  evidenceSummary: string;
  sourceStage: 'L1_APTITUDE' | 'L1_CODING' | 'L2_TECHNICAL' | 'L3_BEHAVIORAL';
}

/**
 * Actionable topic inside a candidate's personalized Learn roadmap (RP-015).
 */
export interface LearningTopic {
  id: string;
  title: string;
  skillName: string;
  priority: SkillGapPriority;
  estimatedMinutes: number;
  objectives: string[];
  conceptSummary: string;
  lessonExplanation?: string;
  codeExample?: string;
  status: TopicProgressStatus;
  baselineScore?: number;
}

export interface LearningPlan {
  id: number;
  candidateEmail: string;
  jobPrefix: string;
  jobTitle?: string;
  planTier: LearningPlanTier;
  generatedAt: string;
  skillGaps: SkillGapItem[];
  topics: LearningTopic[];
}

export interface LearnChatMessage {
  id: string;
  topicId: string;
  role: 'candidate' | 'assistant';
  content: string;
  createdAt: string;
  groundedSources?: string[];
}

export interface TopicNote {
  topicId: string;
  content: string;
  updatedAt: string;
}

export interface PracticeQuestion {
  id: string;
  topicId: string;
  prompt: string;
  options: string[];
  difficulty: 'FOUNDATIONAL' | 'STANDARD' | 'ADVANCED';
}

export interface PracticeSubmissionResult {
  questionId: string;
  isCorrect: boolean;
  correctOptionIndex: number;
  explanation: string;
}

// ── Module 2: GROW (AI Professor — Interactive Trainer) ──────────────────────

export type UnderstandingLevel = 'NEEDS_REVIEW' | 'DEVELOPING' | 'STRONG';

export interface ProfessorTurn {
  id: string;
  role: 'professor' | 'candidate';
  content: string;
  createdAt: string;
  understandingLevel?: UnderstandingLevel;
  coachingTip?: string;
}

export interface ProfessorSession {
  sessionId: string;
  topicId: string;
  topicTitle: string;
  skillName: string;
  status: 'ACTIVE' | 'COMPLETED';
  turns: ProfessorTurn[];
  masteryScore?: number;
  summary?: string;
}

// ── Module 3: CAREER (Role Readiness, Career Plans & RP-020 Reassessment) ───

export interface CareerRolePath {
  id: string;
  roleTitle: string;
  readinessPercentage: number;
  matchingSkills: string[];
  missingSkills: string[];
  recommendedAction: string;
  isInternalMatch: boolean;
}

export interface ReassessmentAttempt {
  id: string;
  skillName: string;
  baselineScore: number;
  reassessmentScore: number;
  improvementDelta: number;
  attemptedAt: string;
  summary: string;
}

export interface ReassessmentQuestion {
  id: string;
  skillName: string;
  prompt: string;
  options: string[];
  difficulty: 'FOUNDATIONAL' | 'STANDARD' | 'ADVANCED';
}

export interface RoleReadinessProfile {
  jobPrefix: string;
  jobTitle?: string;
  baselineScore: number;
  currentReadinessScore: number;
  deltaScore: number;
  planTier: LearningPlanTier;
  recommendedRoles: CareerRolePath[];
  reassessmentHistory: ReassessmentAttempt[];
}

