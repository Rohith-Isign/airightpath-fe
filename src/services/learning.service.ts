import api, { extractApiError } from '@/services/api.service';
import { assessmentService } from '@/services/assessment.service';
import { ENDPOINTS } from '@/config/api.endpoints';
import { learningPreviewStore } from '@/services/learning-preview.store';

const seg = (value: string): string => encodeURIComponent(value);

const LEARNING_ROUTES = ENDPOINTS?.LEARNING ?? {
  MY_ACCESS: '/api/learning/access/me',
  CANDIDATE_ACCESS: (jobPrefix: string, email: string) =>
    `/api/learning/access/${seg(jobPrefix)}/${seg(email)}`,
  GRANT_ACCESS: '/api/learning/access/grant',
  PLAN: '/api/learning/plan',
  GENERATE_PLAN: '/api/learning/plan/generate',
  UPDATE_TOPIC_STATUS: (topicId: string) => `/api/learning/topics/${seg(topicId)}/status`,
  CHAT_HISTORY: (topicId: string) => `/api/learning/learn/chat/${seg(topicId)}`,
  CHAT_SEND: '/api/learning/learn/chat',
  NOTE_BY_TOPIC: (topicId: string) => `/api/learning/notes/${seg(topicId)}`,
  PRACTICE_QUESTIONS: (topicId: string) => `/api/learning/practice/${seg(topicId)}`,
  PRACTICE_SUBMIT: '/api/learning/practice/submit',
  GROW_START: '/api/learning/grow/start',
  GROW_RESPOND: '/api/learning/grow/respond',
  GROW_END: '/api/learning/grow/end',
  CAREER_READINESS: '/api/learning/career/readiness',
  CAREER_REASSESSMENT_GENERATE: '/api/learning/career/reassessment/generate',
  CAREER_REASSESSMENT_SUBMIT: '/api/learning/career/reassessment/submit',
};
import type {
  GrantLearningAccessRequest,
  LearnChatMessage,
  LearningPlan,
  ModuleEntitlement,
  PracticeQuestion,
  PracticeSubmissionResult,
  ProfessorSession,
  ReassessmentAttempt,
  ReassessmentQuestion,
  RoleReadinessProfile,
  TopicNote,
  TopicProgressStatus,
} from '@/types/learning.types';

/**
 * Standardized domain exception thrown by `learningService` so UI pages can rely
 * on global error codes (`LEARNING_ACCESS_DENIED`, `LEARNING_AI_UNAVAILABLE`, `RATE_LIMITED`, etc.)
 * without duplicating Axios error parsing in every component.
 */
export class LearningServiceError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = 'LearningServiceError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Global exception translator for all Learning, Grow, and Career API calls.
 *
 * Business Rule:
 * - HTTP 403 maps to `LEARNING_ACCESS_DENIED` unless a more specific backend code is returned,
 *   ensuring locked modules always guide the candidate back to Admin entitlement approval.
 * - HTTP 502/503 from AI tutor / AI Professor endpoints maps to `LEARNING_AI_UNAVAILABLE` or
 *   `LEARNING_GROW_UNAVAILABLE` so candidate study notes and roadmap progress remain undisturbed.
 */
function normalizeLearningError(error: unknown, fallbackCode?: string): LearningServiceError {
  if (error instanceof LearningServiceError) return error;

  const parsed = extractApiError(error);
  if (parsed.status === 403 && parsed.code === 'AUTH_FORBIDDEN') {
    return new LearningServiceError(
      'LEARNING_ACCESS_DENIED',
      'Access to this learning module has not been granted yet. Please contact your administrator.',
      403,
    );
  }
  if ((parsed.status === 502 || parsed.status === 503) && fallbackCode) {
    return new LearningServiceError(
      fallbackCode,
      parsed.message || 'The AI learning service is temporarily unavailable. Please try again shortly.',
      parsed.status,
    );
  }
  return new LearningServiceError(parsed.code || fallbackCode || 'UNKNOWN', parsed.message, parsed.status);
}

/**
 * Helper to execute a live backend request and fall back to `learningPreviewStore` ONLY when
 * the backend `/api/learning/*` endpoint itself is not yet deployed (HTTP 404).
 * Real auth (401/403), rate-limit (429), and server errors (500/502/503) always throw.
 */
let previewFallbackDetected = false;

async function withPreviewFallback<T>(
  requestFn: () => Promise<T>,
  previewFn: () => T,
  fallbackCode?: string,
): Promise<T> {
  if (previewFallbackDetected) {
    return previewFn();
  }
  try {
    const result = await requestFn();
    previewFallbackDetected = false;
    return result;
  } catch (error) {
    const normalized = normalizeLearningError(error, fallbackCode);
    if (normalized.status === 404) {
      previewFallbackDetected = true;
      return previewFn();
    }
    throw normalized;
  }
}

/**
 * Unified Learning Service covering Phase 3:
 * - Entitlements & Admin Access Control (`FREE_PROMO` now / `PAID` future)
 * - Module 1: `LEARN` (Roadmap, Grounded AI Chatbot, Notes, Practice Questions)
 * - Module 2: `GROW` (AI Professor — interactive voice/video concept trainer)
 * - Module 3: `CAREER` (Role Readiness, `RP-020` Reassessment, Career Paths)
 */
export const learningService = {
  isPreviewMode(): boolean {
    return previewFallbackDetected;
  },

  // ── Entitlements & Admin Access Control ────────────────────────────────────

  async getMyEntitlements(candidateEmail?: string): Promise<ModuleEntitlement[]> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.get<ModuleEntitlement[]>(LEARNING_ROUTES.MY_ACCESS);
        return Array.isArray(data) ? data : [];
      },
      () => learningPreviewStore.getEntitlements(candidateEmail),
    );
  },

  async listAllEntitlements(): Promise<ModuleEntitlement[]> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.get<ModuleEntitlement[]>('/api/learning/access/all');
        return Array.isArray(data) ? data : [];
      },
      () => learningPreviewStore.getAllEntitlements(),
    );
  },

  async getCandidateEntitlements(jobPrefix: string, email: string): Promise<ModuleEntitlement | null> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.get<ModuleEntitlement>(
          LEARNING_ROUTES.CANDIDATE_ACCESS(jobPrefix, email),
        );
        return data ?? null;
      },
      () => learningPreviewStore.getCandidateEntitlement(jobPrefix, email),
    );
  },

  async grantCandidateEntitlements(payload: GrantLearningAccessRequest): Promise<ModuleEntitlement> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.post<ModuleEntitlement>(LEARNING_ROUTES.GRANT_ACCESS, payload);
        return data;
      },
      () => learningPreviewStore.grantEntitlement(payload),
    );
  },

  // ── Module 1: LEARN (Roadmap, AI Chatbot, Notes, Practice) ─────────────────

  async getLearningPlan(jobPrefix?: string): Promise<LearningPlan | null> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.get<LearningPlan>(LEARNING_ROUTES.PLAN, {
          params: jobPrefix ? { jobPrefix } : undefined,
        });
        return data ?? null;
      },
      () => learningPreviewStore.getPlan(jobPrefix),
      'LEARNING_PLAN_NOT_FOUND',
    );
  },

  /**
   * Analyzes a candidate's real attended assessments (`L1_APTITUDE` / `L1_CODING`)
   * when backend `/api/learning/plan` is in preview mode, building a roadmap
   * grounded in their actual weak areas.
   */
  async getAnalyzedLearningPlan(
    jobPrefix?: string,
    candidateEmail?: string,
  ): Promise<LearningPlan | null> {
    const plan = await this.getLearningPlan(jobPrefix);
    if (!previewFallbackDetected || !candidateEmail) return plan;

    try {
      const res = await assessmentService.getCandidateAssessments(candidateEmail, { silent: true });
      const attended = (res.data ?? []).filter((a) => a.examAttended);
      if (attended.length === 0) {
        return learningPreviewStore.buildAnalyzedPlan(jobPrefix ?? 'GLOBAL', candidateEmail, []);
      }

      const assessedItems: Array<{
        assessmentType: string;
        jobPrefix: string;
        scorePercent: number;
      }> = [];

      const uniquePrefixes = Array.from(new Set(attended.map((a) => a.jobPrefix)));
      for (const prefix of uniquePrefixes.slice(0, 3)) {
        const resultRes = await assessmentService
          .getResultsByEmailAndJobPrefix(candidateEmail, prefix)
          .catch(() => null);
        const rows = resultRes?.data ?? [];
        for (const row of rows) {
          const scorePercent =
            typeof row.score === 'number'
              ? row.score <= 1
                ? row.score * 100
                : row.score
              : 60;
          assessedItems.push({
            assessmentType: String(row.assessmentType ?? 'APTITUDE'),
            jobPrefix: prefix,
            scorePercent,
          });
        }
      }

      return learningPreviewStore.buildAnalyzedPlan(
        jobPrefix ?? uniquePrefixes[0] ?? 'GLOBAL',
        candidateEmail,
        assessedItems,
      );
    } catch {
      return plan;
    }
  },

  async generateLearningPlan(jobPrefix: string): Promise<LearningPlan> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.post<LearningPlan>(LEARNING_ROUTES.GENERATE_PLAN, { jobPrefix });
        return data;
      },
      () => learningPreviewStore.getPlan(jobPrefix),
      'LEARNING_PLAN_NOT_FOUND',
    );
  },

  async updateTopicProgress(topicId: string, status: TopicProgressStatus): Promise<void> {
    return withPreviewFallback(
      async () => {
        await api.patch(LEARNING_ROUTES.UPDATE_TOPIC_STATUS(topicId), { status });
      },
      () => learningPreviewStore.updateTopicStatus(topicId, status),
      'LEARNING_TOPIC_NOT_FOUND',
    );
  },

  async getTopicChatHistory(topicId: string): Promise<LearnChatMessage[]> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.get<LearnChatMessage[]>(LEARNING_ROUTES.CHAT_HISTORY(topicId));
        return Array.isArray(data) ? data : [];
      },
      () => learningPreviewStore.getChatHistory(topicId),
    );
  },

  async sendLearnChatMessage(topicId: string, message: string): Promise<LearnChatMessage> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.post<LearnChatMessage>(LEARNING_ROUTES.CHAT_SEND, {
          topicId,
          message: message.trim(),
        });
        return data;
      },
      () => learningPreviewStore.sendChatMessage(topicId, message.trim()),
      'LEARNING_AI_UNAVAILABLE',
    );
  },

  async getTopicNote(topicId: string): Promise<TopicNote | null> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.get<TopicNote>(LEARNING_ROUTES.NOTE_BY_TOPIC(topicId));
        return data ?? null;
      },
      () => learningPreviewStore.getNote(topicId),
    );
  },

  async saveTopicNote(topicId: string, content: string): Promise<TopicNote> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.put<TopicNote>(LEARNING_ROUTES.NOTE_BY_TOPIC(topicId), {
          content,
        });
        return data;
      },
      () => learningPreviewStore.saveNote(topicId, content),
      'LEARNING_NOTE_SAVE_FAILED',
    );
  },

  async getTopicPracticeQuestions(topicId: string): Promise<PracticeQuestion[]> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.get<PracticeQuestion[]>(
          LEARNING_ROUTES.PRACTICE_QUESTIONS(topicId),
        );
        return Array.isArray(data) ? data : [];
      },
      () => learningPreviewStore.getPracticeQuestions(topicId),
    );
  },

  async submitPracticeAnswer(
    topicId: string,
    questionId: string,
    selectedOptionIndex: number,
  ): Promise<PracticeSubmissionResult> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.post<PracticeSubmissionResult>(
          LEARNING_ROUTES.PRACTICE_SUBMIT,
          { topicId, questionId, selectedOptionIndex },
        );
        return data;
      },
      () => learningPreviewStore.submitPracticeAnswer(questionId, selectedOptionIndex),
    );
  },

  // ── Module 2: GROW (AI Professor — Interactive Voice Trainer) ──────────────

  async startGrowSession(topicId: string): Promise<ProfessorSession> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.post<ProfessorSession>(LEARNING_ROUTES.GROW_START, {
          topicId,
        });
        return data;
      },
      () => learningPreviewStore.startGrowSession(topicId),
      'LEARNING_GROW_UNAVAILABLE',
    );
  },

  async respondGrowSession(sessionId: string, answerText: string): Promise<ProfessorSession> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.post<ProfessorSession>(LEARNING_ROUTES.GROW_RESPOND, {
          sessionId,
          answerText: answerText.trim(),
        });
        return data;
      },
      () => learningPreviewStore.respondGrowSession(sessionId, answerText.trim()),
      'LEARNING_GROW_UNAVAILABLE',
    );
  },

  async endGrowSession(sessionId: string): Promise<ProfessorSession> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.post<ProfessorSession>(LEARNING_ROUTES.GROW_END, {
          sessionId,
        });
        return data;
      },
      () => learningPreviewStore.endGrowSession(sessionId),
      'LEARNING_GROW_UNAVAILABLE',
    );
  },

  // ── Module 3: CAREER (Role Readiness, Career Paths & RP-020 Reassessment) ─

  async getCareerReadiness(jobPrefix?: string): Promise<RoleReadinessProfile> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.get<RoleReadinessProfile>(LEARNING_ROUTES.CAREER_READINESS, {
          params: jobPrefix ? { jobPrefix } : undefined,
        });
        return data;
      },
      () => learningPreviewStore.getCareerReadiness(jobPrefix),
    );
  },

  async generateReassessment(jobPrefix?: string): Promise<ReassessmentQuestion[]> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.post<ReassessmentQuestion[]>(
          LEARNING_ROUTES.CAREER_REASSESSMENT_GENERATE,
          { jobPrefix },
        );
        return Array.isArray(data) ? data : [];
      },
      () => learningPreviewStore.generateReassessment(),
      'LEARNING_REASSESSMENT_FAILED',
    );
  },

  async submitReassessment(
    jobPrefix: string | undefined,
    answers: Record<string, number>,
  ): Promise<ReassessmentAttempt> {
    return withPreviewFallback(
      async () => {
        const { data } = await api.post<ReassessmentAttempt>(
          LEARNING_ROUTES.CAREER_REASSESSMENT_SUBMIT,
          { jobPrefix, answers },
        );
        return data;
      },
      () => learningPreviewStore.submitReassessment(answers),
      'LEARNING_REASSESSMENT_FAILED',
    );
  },
};
