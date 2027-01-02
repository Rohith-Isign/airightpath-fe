import axios, { type AxiosRequestConfig } from 'axios';
import api, { extractApiError } from '@/services/api.service';
import { ENDPOINTS } from '@/config/api.endpoints';
import { ENV } from '@/config/env';
import type {
  CodeRunResult,
  LessonView,
  McqAnswerResult,
  PlaygroundResult,
  PracticeHub,
  PracticeItemView,
  PracticeRecordRow,
  SubjectView,
  TopicRow,
  SkillLink,
} from '@/types/practice.types';
import { APP_CONFIG } from '@/config/app.config';
import type { CodeSubmissionResponse } from '@/types/compiler.types';
import type {
  AssignCodingTest,
  AssignedCodingTest,
  CodingTestAttempt,
  CodingTestKind,
  CodingTestPaper,
  CodingTestResult,
  CodingTestRun,
  CodingTestSummary,
} from '@/types/coding-test.types';
import type { CommAttempt, CommAttemptSummary, CommSubmit, CommunicationHome } from '@/types/communication.types';
import type {
  AdminCandidateLearningSummary,
  AnswerSheet,
  AnswerSheetView,
  LearningConversation,
  LearningConversationMessage,
  CareerSupportRequest,
  AccessPreview,
  BulkAccessRequest,
  BulkAccessResponse,
  CandidateAccessUpdate,
  CandidateAccessView,
  CandidateJobAccessRow,
  LearnChatMessage,
  LearnerRow,
  LearningAlert,
  LearningDashboard,
  LearningJob,
  LearningJobCatalogItem,
  LearningPlan,
  LearningTier,
  LearningTopic,
  LearningUpdate,
  LearningUpdateCadence,
  LearningUpdatePayload,
  LessonContent,
  ModuleEntitlement,
  PracticeQuestion,
  PracticeSubmissionResult,
  GrowTtsResponse,
  GrowTopicTracker,
  GrowTrackerUpdatePayload,
  GrammarProgressView,
  GrowVoiceLogEntry,
  GrowVoiceLogView,
  ProfessorSession,
  ReassessmentAttempt,
  ReassessmentGenerated,
  RoleReadinessProfile,
  SkillGapReport,
  SpeakProfessorResponse,
  SpeakTranscribeChunkResponse,
  SpeakTurn,
  SupportCategory,
  SupportRequestUpdate,
  TopicNote,
  TopicProgressStatus,
  TopicTest,
  TopicTestKind,
} from '@/types/learning.types';
import type { JobResultVisibility, ResultVisibility } from '@/types/learning.types';

/** Body of the admin preview: the drawer's unsaved settings and the job to preview. */
export interface AccessPreviewRequest {
  results: ResultVisibility;
  jobOverrides: JobResultVisibility[];
  jobPrefix: string;
}

const R = ENDPOINTS.LEARNING;

/**
 * Error thrown by every learning call, so screens can switch on `code` and
 * `status` without parsing Axios errors themselves.
 *
 * `requiredTier` is set when the server refused because the candidate's plan
 * does not include the module (403 LEARNING_ACCESS_DENIED), so the screen can
 * say which plan unlocks it.
 */
export class LearningServiceError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly requiredTier?: LearningTier;

  constructor(code: string, message: string, status?: number, requiredTier?: LearningTier) {
    super(message);
    this.name = 'LearningServiceError';
    this.code = code;
    this.status = status;
    this.requiredTier = requiredTier;
  }

  get isLocked(): boolean {
    return this.code === 'LEARNING_ACCESS_DENIED';
  }

  get isNotFound(): boolean {
    return this.status === 404;
  }
}

const SERVER_WORDED_CODES = new Set(['LEARNING_ACCESS_DENIED', 'LEARNING_DAILY_LIMIT', 'CONFLICT', 'BAD_REQUEST']);

function toLearningError(error: unknown): LearningServiceError {
  if (error instanceof LearningServiceError) return error;
  const parsed = extractApiError(error);
  let requiredTier: LearningTier | undefined;
  if (axios.isAxiosError(error)) {
    const details = (error.response?.data as { details?: { requiredTier?: LearningTier } } | undefined)?.details;
    requiredTier = details?.requiredTier;
  }
  // For these the server's own wording is the useful part (which plan unlocks it, the daily
  // limit, "pass the topic test first"); other errors keep the friendly generic text.
  const message = SERVER_WORDED_CODES.has(parsed.code) && parsed.serverMessage ? parsed.serverMessage : parsed.message;
  return new LearningServiceError(parsed.code || 'UNKNOWN', message, parsed.status, requiredTier);
}

/**
 * Learning requests opt out of the global error toast: a locked module or a
 * plan that does not exist yet is a normal state each screen shows in place,
 * not an error to pop up.
 */
const QUIET: AxiosRequestConfig = { _skipErrorToast: true } as AxiosRequestConfig;

/**
 * Sends a chat message and reads the reply as the server writes it (one JSON object per
 * line: {t} pieces, then {done} with the saved message, or {error}). Anything the stream
 * cannot handle (an expired session to refresh, a quota or plan error to word, an old
 * server) goes through the normal request instead, which handles all of that.
 */
async function streamChat(
  path: string,
  body: unknown,
  onToken: (text: string) => void,
  fallback: () => Promise<LearnChatMessage>,
): Promise<LearnChatMessage> {
  let res: Response;
  try {
    res = await fetch(ENV.API_BASE_URL + path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
      body: JSON.stringify(body),
    });
  } catch {
    return fallback();
  }
  if (!res.ok || !res.body || !(res.headers.get('content-type') ?? '').includes('ndjson')) return fallback();

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    let newline: number;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      const event = JSON.parse(line) as { t?: string; done?: LearnChatMessage; error?: string };
      if (event.t) onToken(event.t);
      if (event.done) return event.done;
      if (event.error) throw new LearningServiceError('STREAM_ERROR', event.error);
    }
    if (done) throw new LearningServiceError('STREAM_ERROR', 'The reply stopped early. Please try again.');
  }
}

async function call<T>(request: () => Promise<{ data: T }>): Promise<T> {
  try {
    const { data } = await request();
    return data;
  } catch (error) {
    throw toLearningError(error);
  }
}

/** The learning platform API: Learn, Grow, Career, and the staff controls in User Management. */
export const learningService = {
  // ── Access & dashboard (Free) ──────────────────────────────────────────
  getMyAccess: () => call(() => api.get<ModuleEntitlement>(R.MY_ACCESS, QUIET)),

  getDashboard: () => call(() => api.get<LearningDashboard>(R.DASHBOARD, QUIET)),

  getJobs: () => call(() => api.get<LearningJob[]>(R.JOBS, QUIET)),

  /** All active admin-created Job IDs (safe metadata + status flags) for the roadmap dropdown. */
  async getJobCatalog(): Promise<LearningJobCatalogItem[]> {
    try {
      return await call(() => api.get<LearningJobCatalogItem[]>(R.JOB_CATALOG, QUIET));
    } catch {
      return [];
    }
  },

  getSkillGaps: (jobPrefix: string) =>
    call(() => api.get<SkillGapReport>(R.SKILL_GAPS, { ...QUIET, params: { jobPrefix } })),

  /** The plan for a job, or null when none has been generated yet. */
  async getPlan(jobPrefix: string): Promise<LearningPlan | null> {
    try {
      return await call(() => api.get<LearningPlan>(R.PLAN, { ...QUIET, params: { jobPrefix } }));
    } catch (err) {
      if (err instanceof LearningServiceError && err.isNotFound) return null;
      throw err;
    }
  },

  /** Live per-skill learning tracker, 30-day daily activity, streak, and test history for the signed-in candidate. */
  async getMyProgress(jobPrefix: string): Promise<AdminCandidateLearningSummary | null> {
    try {
      const data = await call(() =>
        api.get<AdminCandidateLearningSummary | '' | null>(R.PROGRESS, { ...QUIET, params: { jobPrefix } }),
      );
      return data && typeof data === 'object' ? data : null;
    } catch {
      return null;
    }
  },

  /** Candidate Daily & Weekly Learning Updates (LEARN tier). */
  updates: {
    list: (params?: { jobPrefix?: string; cadence?: LearningUpdateCadence }) =>
      call(() => api.get<LearningUpdate[]>(R.UPDATES, { ...QUIET, params })),

    create: (payload: LearningUpdatePayload) =>
      call(() => api.post<LearningUpdate>(R.UPDATES, payload, QUIET)),

    update: (id: string, payload: LearningUpdatePayload) =>
      call(() => api.put<LearningUpdate>(R.UPDATE_BY_ID(id), payload, QUIET)),

    remove: (id: string) =>
      call(() => api.delete<void>(R.UPDATE_BY_ID(id), QUIET)),
  },

  generatePlan: (jobPrefix: string, regenerate = false) =>
    call(() => api.post<LearningPlan>(R.GENERATE_PLAN, { jobPrefix, regenerate }, QUIET)),

  // ── Learn (LEARN tier) ─────────────────────────────────────────────────
  getLesson: (topicId: string) => call(() => api.get<LessonContent>(R.LESSON(topicId), QUIET)),

  updateTopicStatus: (topicId: string, status: TopicProgressStatus) =>
    call(() => api.patch<LearningTopic>(R.UPDATE_TOPIC_STATUS(topicId), { status }, QUIET)),

  getChatHistory: (topicId: string) => call(() => api.get<LearnChatMessage[]>(R.CHAT_HISTORY(topicId), QUIET)),

  sendChatMessage: (topicId: string, message: string) =>
    call(() => api.post<LearnChatMessage>(R.CHAT_SEND, { topicId, message: message.trim() }, QUIET)),

  // ── Learning assistant (Free, daily allowance) ─────────────────────────
  getAssistantHistory: (jobPrefix: string) =>
    call(() => api.get<LearnChatMessage[]>(R.ASSISTANT, { ...QUIET, params: { jobPrefix } })),

  sendAssistantMessage: (jobPrefix: string, message: string) =>
    call(() => api.post<LearnChatMessage>(R.ASSISTANT, { jobPrefix, message: message.trim() }, QUIET)),
  /** The conversation with the tutor beside a Job-ready skills chapter. */
  getChapterChat: (subjectKey: string, topicKey: string) =>
    call(() => api.get<LearnChatMessage[]>(R.CHAPTER_CHAT(subjectKey, topicKey), QUIET)),
  /** Asks the chapter tutor; the reply streams piece by piece to onToken. */
  streamChapterMessage: (subjectKey: string, topicKey: string, message: string, onToken: (text: string) => void) =>
    streamChat(`${R.CHAPTER_CHAT(subjectKey, topicKey)}/stream`, { message: message.trim() }, onToken, () =>
      Promise.reject(new LearningServiceError('STREAM_ERROR', 'The tutor could not answer. Please try again.')),
    ),
  /** The tutor's reply streamed piece by piece to onToken; resolves with the saved message. */
  streamChatMessage: (topicId: string, message: string, onToken: (text: string) => void) =>
    streamChat(R.CHAT_STREAM, { topicId, message: message.trim() }, onToken, () =>
      learningService.sendChatMessage(topicId, message),
    ),
  /** The assistant's reply streamed piece by piece to onToken; resolves with the saved message. */
  streamAssistantMessage: (jobPrefix: string, message: string, onToken: (text: string) => void) =>
    streamChat(R.ASSISTANT_STREAM, { jobPrefix, message: message.trim() }, onToken, () =>
      learningService.sendAssistantMessage(jobPrefix, message),
    ),

  // ── Tests (LEARN tier) ─────────────────────────────────────────────────
  /** A topic's tests and re-tests, newest first. */
  getTopicTests: (topicId: string) => call(() => api.get<TopicTest[]>(R.TOPIC_TESTS(topicId), QUIET)),

  /** Starts a test, or returns the one already open (the server never rerolls an open test). */
  startTopicTest: (topicId: string, kind: TopicTestKind) =>
    call(() => api.post<TopicTest>(R.TOPIC_TEST_START(topicId), { kind }, QUIET)),

  getFinalTests: (jobPrefix: string) =>
    call(() => api.get<TopicTest[]>(R.FINAL_TESTS, { ...QUIET, params: { jobPrefix } })),

  startFinalTest: (jobPrefix: string) => call(() => api.post<TopicTest>(R.FINAL_TEST_START, { jobPrefix }, QUIET)),

  /** Unanswered questions may be left out; they count as wrong. */
  /** `proctoring` only for the final test, which is taken on the proctored screen. */
  submitTest: (
    testId: string,
    answers: Record<string, number>,
    proctoring?: { warnings: number; endReason: string | null },
  ) => call(() => api.post<TopicTest>(R.TEST_SUBMIT, { testId, answers, ...proctoring }, QUIET)),

  getAllNotes: () => call(() => api.get<TopicNote[]>(R.NOTES, QUIET)),

  getNote: (topicId: string) => call(() => api.get<TopicNote>(R.NOTE_BY_TOPIC(topicId), QUIET)),

  saveNote: (topicId: string, content: string) =>
    call(() => api.put<TopicNote>(R.NOTE_BY_TOPIC(topicId), { content }, QUIET)),

  getPractice: (topicId: string) => call(() => api.get<PracticeQuestion[]>(R.PRACTICE_QUESTIONS(topicId), QUIET)),

  morePractice: (topicId: string) => call(() => api.post<PracticeQuestion[]>(R.PRACTICE_MORE(topicId), null, QUIET)),

  submitPractice: (questionId: string, selectedOptionIndex: number) =>
    call(() => api.post<PracticeSubmissionResult>(R.PRACTICE_SUBMIT, { questionId, selectedOptionIndex }, QUIET)),

  // ── Grow: AI Professor (GROW tier) ─────────────────────────────────────
  startGrowSession: (topicId: string, language?: string, difficulty?: string) =>
    call(() =>
      api.post<ProfessorSession>(
        R.GROW_START,
        {
          topicId,
          ...(language ? { language } : {}),
          ...(difficulty ? { difficulty } : {}),
        },
        QUIET,
      ),
    ),

  respondGrowSession: (sessionId: string, answerText: string, language?: string, difficulty?: string) =>
    call(() =>
      api.post<ProfessorSession>(
        R.GROW_RESPOND,
        {
          sessionId,
          answerText: answerText.trim(),
          ...(language ? { language } : {}),
          ...(difficulty ? { difficulty } : {}),
        },
        QUIET,
      ),
    ),

  endGrowSession: (sessionId: string) => call(() => api.post<ProfessorSession>(R.GROW_END, { sessionId }, QUIET)),

  getGrowSessions: () => call(() => api.get<ProfessorSession[]>(R.GROW_SESSIONS, QUIET)),

  getGrowSession: (sessionId: string) => call(() => api.get<ProfessorSession>(R.GROW_SESSION(sessionId), QUIET)),

  speakWithProfessorVoice: (audioBlob: Blob, history?: SpeakTurn[]) => {
    const form = new FormData();
    const ext = audioBlob.type.includes('mp4')
      ? 'mp4'
      : audioBlob.type.includes('ogg')
        ? 'ogg'
        : 'webm';
    form.append('audio', audioBlob, `speak-with-ai.${ext}`);
    if (history?.length) {
      form.append('historyJson', JSON.stringify(history.slice(-10)));
    }
    return call(() =>
      api.post<SpeakProfessorResponse>(R.GROW_SPEAK_VOICE, form, {
        ...QUIET,
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120_000,
      }),
    );
  },

  transcribeSpeakChunk: (audioBlob: Blob) => {
    const form = new FormData();
    const ext = audioBlob.type.includes('mp4')
      ? 'mp4'
      : audioBlob.type.includes('ogg')
        ? 'ogg'
        : 'webm';
    form.append('audio', audioBlob, `speak-chunk.${ext}`);
    return call(() =>
      api.post<SpeakTranscribeChunkResponse>(R.GROW_SPEAK_TRANSCRIBE_CHUNK, form, {
        ...QUIET,
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60_000,
      }),
    );
  },

  speakWithProfessorAsk: (question: string, history?: SpeakTurn[], language?: string) =>
    call(() =>
      api.post<SpeakProfessorResponse>(
        R.GROW_SPEAK_ASK,
        {
          question: question.trim(),
          history: history?.slice(-10),
          ...(language ? { language } : {}),
        },
        { ...QUIET, timeout: 120_000 },
      ),
    ),

  growTts: (text: string) =>
    call(() => api.post<GrowTtsResponse>(R.GROW_TTS, { text }, { ...QUIET, timeout: 60_000 })),

  getGrowTrackers: (planId?: number) =>
    call(() =>
      api.get<GrowTopicTracker[]>(R.GROW_TRACKER, {
        ...QUIET,
        ...(planId != null ? { params: { planId } } : {}),
      }),
    ),

  getGrowTracker: (topicId: string) =>
    call(() => api.get<GrowTopicTracker>(R.GROW_TRACKER_TOPIC(topicId), QUIET)),

  saveGrowTracker: (topicId: string, payload: GrowTrackerUpdatePayload) =>
    call(() => api.put<GrowTopicTracker>(R.GROW_TRACKER_TOPIC(topicId), payload, QUIET)),

  getGrammarProgress: () =>
    call(() => api.get<GrammarProgressView>(R.GROW_GRAMMAR_PROGRESS, QUIET)),

  saveGrammarProgress: (payload: Omit<GrammarProgressView, 'updatedAt'>) =>
    call(() => api.put<GrammarProgressView>(R.GROW_GRAMMAR_PROGRESS, payload, QUIET)),

  getGrowVoiceLog: (scopeKey: string) =>
    call(() => api.get<GrowVoiceLogView>(R.GROW_VOICE_LOG(scopeKey), QUIET)),

  saveGrowVoiceLog: (scopeKey: string, messages: GrowVoiceLogEntry[]) =>
    call(() => api.put<GrowVoiceLogView>(R.GROW_VOICE_LOG(scopeKey), { messages }, QUIET)),

  // ── Career (CAREER tier) ───────────────────────────────────────────────
  getCareerReadiness: (jobPrefix: string) =>
    call(() => api.get<RoleReadinessProfile>(R.CAREER_READINESS, { ...QUIET, params: { jobPrefix } })),

  generateReassessment: (jobPrefix: string) =>
    call(() => api.post<ReassessmentGenerated>(R.CAREER_REASSESSMENT_GENERATE, { jobPrefix }, QUIET)),

  submitReassessment: (attemptId: string, answers: Record<string, number>) =>
    call(() => api.post<ReassessmentAttempt>(R.CAREER_REASSESSMENT_SUBMIT, { attemptId, answers }, QUIET)),

  getMySupportRequests: () => call(() => api.get<CareerSupportRequest[]>(R.CAREER_SUPPORT, QUIET)),

  createSupportRequest: (category: SupportCategory, message: string, jobPrefix?: string) =>
    call(() =>
      api.post<CareerSupportRequest>(R.CAREER_SUPPORT, { category, message: message.trim(), jobPrefix }, QUIET),
    ),

  // ── Staff (LEARNING_MANAGE), from User Management ──────────────────────
  /** Practice hub: subjects → topics → MCQs and coding problems, streaks and badges (Learn plan). */
  // ── Communication skills (LEARN plan) ───────────────────────────────
  communication: {
    getHome: () => call(() => api.get<CommunicationHome>(R.COMM_HOME, QUIET)),
    history: (skill?: string) =>
      call(() => api.get<CommAttemptSummary[]>(R.COMM_ATTEMPTS, { ...QUIET, params: { skill } })),
    /** Writes a fresh exercise with the AI; can take up to a minute. */
    start: (skill: string, level: string, taskType: string) =>
      call(() => api.post<CommAttempt>(R.COMM_ATTEMPTS, { skill, level, taskType }, { ...QUIET, timeout: 240_000 })),
    getAttempt: (id: string) => call(() => api.get<CommAttempt>(R.COMM_ATTEMPT(id), QUIET)),
    /** Fetches synthesized MP3 audio for a Listening clip; returns null when server TTS is unavailable. */
    getAudioBlob: async (id: string): Promise<Blob | null> => {
      try {
        const res = await api.get<Blob>(R.COMM_AUDIO(id), {
          ...QUIET,
          responseType: 'blob',
          timeout: 120_000,
        });
        if (res.status === 204 || !res.data || res.data.size === 0) return null;
        return res.data;
      } catch {
        return null;
      }
    },
    /** Grades the attempt; speaking and writing are evaluated by the AI. */
    submit: (id: string, body: CommSubmit) =>
      call(() => api.post<CommAttempt>(R.COMM_SUBMIT(id), body, { ...QUIET, timeout: 240_000 })),
  },

  /** Proctored coding tests, sat in the L1 exam screen. */
  codingTests: {
    summary: (jobPrefix: string) =>
      call(() => api.get<CodingTestSummary>(R.CODING_TESTS, { ...QUIET, params: { jobPrefix } })),

    /** Picks a paper, or hands back the unfinished one. Practice may first write new questions, which takes minutes. */
    start: (jobPrefix: string, kind: CodingTestKind, topic?: string | null) =>
      call(() =>
        api.post<CodingTestAttempt>(
          `${R.CODING_TESTS}/start`,
          { jobPrefix, kind, topic: topic ?? null },
          { ...QUIET, timeout: 420_000 },
        ),
      ),

    /** Practice only: the same questions again, starting from the last code. */
    retry: (id: string) => call(() => api.post<CodingTestAttempt>(R.CODING_TEST(id, 'retry'), null, QUIET)),

    /** Finished tests on every job, newest first. */
    results: () => call(() => api.get<CodingTestAttempt[]>(`${R.CODING_TESTS}/results`, QUIET)),

    /** One finished test, with the code written and the marks. */
    result: (id: string) => call(() => api.get<CodingTestResult>(R.CODING_TEST(id, 'result'), QUIET)),

    /** Starts the clock and returns the questions. */
    begin: (id: string) => call(() => api.post<CodingTestPaper>(R.CODING_TEST(id, 'begin'), null, QUIET)),

    /** Unwrapped, like compilerService.runCode: the exam page reads the axios error to say what went wrong. */
    run: (id: string, body: CodingTestRun, config?: Record<string, unknown>) =>
      api.post<CodeSubmissionResponse>(R.CODING_TEST(id, 'run'), body, {
        timeout: APP_CONFIG.COMPILE_TIMEOUT_MS,
        ...config,
      } as never),

    /** Grades the whole paper on the server, so it can take a while. */
    submit: (
      id: string,
      body: {
        answers: { questionId: number; language: string; code: string }[];
        endReason?: string;
        warnings: number;
      },
    ) => call(() => api.post<CodingTestAttempt>(R.CODING_TEST(id, 'submit'), body, { timeout: 240_000 })),
  },

  practice: {
    getHub: () => call(() => api.get<PracticeHub>(R.PRACTICE_HUB_HOME, QUIET)),

    getSubject: (subjectKey: string) => call(() => api.get<SubjectView>(R.HUB_SUBJECT(subjectKey), QUIET)),

    /** Opens a topic; its first set of questions is written on first open, so this can take a while. */
    openTopic: (subjectKey: string, topicKey: string, more = false) =>
      call(() =>
        api.post<TopicRow>(R.HUB_OPEN_TOPIC(subjectKey, topicKey), null, {
          ...QUIET,
          params: { more },
          timeout: 240_000,
        }),
      ),

    /** The topic's tutorial chapter; the first reader of a topic waits while it is written. */
    getLesson: (subjectKey: string, topicKey: string) =>
      call(() => api.get<LessonView>(R.HUB_LESSON(subjectKey, topicKey), { ...QUIET, timeout: 240_000 })),

    /** For the interview roadmap: each weak skill's tutorial and the chapters to cover most. */
    skillLinks: (skills: { skillName: string; topics: string[] }[]) =>
      call(() => api.post<SkillLink[]>(R.HUB_SKILL_LINKS, { skills }, QUIET)),

    /** "Try it yourself": runs a snippet once. */
    playground: (language: string, code: string, input?: string) =>
      call(() =>
        api.post<PlaygroundResult>(R.HUB_PLAYGROUND, { language, code, input }, { ...QUIET, timeout: 90_000 }),
      ),


    getItem: (itemId: string) => call(() => api.get<PracticeItemView>(R.HUB_ITEM(itemId), QUIET)),

    answer: (itemId: string, selectedIndex: number) =>
      call(() => api.post<McqAnswerResult>(R.HUB_ANSWER(itemId), { selectedIndex }, QUIET)),

    run: (itemId: string, language: string, code: string, customInput?: string) =>
      call(() =>
        api.post<CodeRunResult>(R.HUB_RUN(itemId), { language, code, customInput }, { ...QUIET, timeout: 90_000 }),
      ),

    submit: (itemId: string, language: string, code: string) =>
      call(() => api.post<CodeRunResult>(R.HUB_SUBMIT(itemId), { language, code }, { ...QUIET, timeout: 120_000 })),
  },

  alerts: {
    list: () => call(() => api.get<LearningAlert[]>(R.ALERTS, QUIET)),
    seen: () => call(() => api.post<void>(R.ALERTS_SEEN, null, QUIET)),
  },

  admin: {
    /** Every learner and their progress on each job. */
    learners: () => call(() => api.get<LearnerRow[]>(R.ADMIN_LEARNERS, QUIET)),

    /** Coding tests assigned to a candidate and the practice they took, with results, newest first. */
    codingTests: (email: string) =>
      call(() => api.get<AssignedCodingTest[]>(R.ADMIN_CODING_TESTS, { ...QUIET, params: { email } })),

    assignCodingTest: (email: string, request: AssignCodingTest) =>
      call(() =>
        api.post<{ assigned: AssignedCodingTest; emailed: boolean }>(R.ADMIN_CODING_TESTS, request, {
          ...QUIET,
          params: { email },
          timeout: 60_000,
        }),
      ),

    /** The same questions again, as a new test. */
    reassignCodingTest: (id: string) =>
      call(() =>
        api.post<{ assigned: AssignedCodingTest; emailed: boolean }>(`${R.ADMIN_CODING_TEST(id)}/assign-again`, null, {
          ...QUIET,
          timeout: 60_000,
        }),
      ),

    codingTestResult: (id: string) =>
      call(() => api.get<CodingTestResult>(`${R.ADMIN_CODING_TEST(id)}/result`, QUIET)),

    /** Only a test the candidate has not opened. */
    removeCodingTest: (id: string) => call(() => api.delete<void>(R.ADMIN_CODING_TEST(id), QUIET)),

    /** The Manage Access drawer: L1-L4 visibility, per-job overrides, Learn / Grow / Career. */
    getAccess: (email: string) =>
      call(() => api.get<CandidateAccessView>(R.ADMIN_ACCESS, { ...QUIET, params: { email } })),

    updateAccess: (email: string, request: CandidateAccessUpdate) =>
      call(() => api.put<CandidateAccessView>(R.ADMIN_ACCESS, request, { ...QUIET, params: { email } })),

    /** What the candidate would see for one job with these (unsaved) settings. */
    previewAccess: (email: string, request: AccessPreviewRequest) =>
      call(() => api.post<AccessPreview>(R.ADMIN_ACCESS_PREVIEW, request, { ...QUIET, params: { email } })),

    getAccessByJob: (jobPrefix: string, candidateEmails: string[]) =>
      call(() =>
        api.post<CandidateJobAccessRow[]>(R.ADMIN_ACCESS_BY_JOB, { jobPrefix, candidateEmails }, QUIET),
      ),

    bulkUpdateAccess: (request: BulkAccessRequest) =>
      call(() => api.post<BulkAccessResponse>(R.ADMIN_ACCESS_BULK, request, QUIET)),

    /** How much a candidate has learned, per-skill progress & scores, and daily assessment activity. */
    getCandidateProgress: (email: string, jobPrefix?: string) =>
      call(() =>
        api.get<AdminCandidateLearningSummary[]>(R.ADMIN_PROGRESS, {
          ...QUIET,
          params: jobPrefix ? { email, jobPrefix } : { email },
        }),
      ),

    getCandidateGrowTrackers: (email: string, planId?: number) =>
      call(() =>
        api.get<GrowTopicTracker[]>(R.ADMIN_GROW_TRACKER, {
          ...QUIET,
          params: planId != null ? { email, planId } : { email },
        }),
      ),

    getCandidateGrammarProgress: (email: string) =>
      call(() =>
        api.get<GrammarProgressView>(R.ADMIN_GRAMMAR_PROGRESS, {
          ...QUIET,
          params: { email },
        }),
      ),

    /** The candidate's own work, for their profile: lists first, one entry in full by id. */
    record: {
      answers: (email: string) =>
        call(() => api.get<AnswerSheet[]>(R.ADMIN_RECORD('answers'), { ...QUIET, params: { email } })),
      answerSheet: (email: string, { id, kind }: Pick<AnswerSheet, 'id' | 'kind'>) =>
        call(() => api.get<AnswerSheetView>(R.ADMIN_RECORD('answers', id), { ...QUIET, params: { email, kind } })),
      notes: (email: string) =>
        call(() => api.get<TopicNote[]>(R.ADMIN_RECORD('notes'), { ...QUIET, params: { email } })),
      chats: (email: string) =>
        call(() => api.get<LearningConversation[]>(R.ADMIN_RECORD('chats'), { ...QUIET, params: { email } })),
      chat: (email: string, { topic, ref }: Pick<LearningConversation, 'topic' | 'ref'>) =>
        call(() =>
          api.get<LearningConversationMessage[]>(R.ADMIN_RECORD('chats', 'messages'), {
            ...QUIET,
            params: { email, topic, ref },
          }),
        ),
      practice: (email: string) =>
        call(() => api.get<PracticeRecordRow[]>(R.ADMIN_RECORD('practice'), { ...QUIET, params: { email } })),
      practiceItem: (email: string, id: string) =>
        call(() => api.get<PracticeItemView>(R.ADMIN_RECORD('practice', id), { ...QUIET, params: { email } })),
      interviews: (email: string) =>
        call(() => api.get<ProfessorSession[]>(R.ADMIN_RECORD('interviews'), { ...QUIET, params: { email } })),
      interview: (email: string, id: string) =>
        call(() => api.get<ProfessorSession>(R.ADMIN_RECORD('interviews', id), { ...QUIET, params: { email } })),
      communication: (email: string) =>
        call(() => api.get<CommAttemptSummary[]>(R.ADMIN_RECORD('communication'), { ...QUIET, params: { email } })),
      communicationAttempt: (email: string, id: string) =>
        call(() => api.get<CommAttempt>(R.ADMIN_RECORD('communication', id), { ...QUIET, params: { email } })),
    },

    getCandidateUpdates: (email: string, jobPrefix?: string) =>
      call(() =>
        api.get<LearningUpdate[]>(R.ADMIN_UPDATES, {
          ...QUIET,
          params: jobPrefix ? { email, jobPrefix } : { email },
        }),
      ),

    reviewUpdate: (id: string, reviewerNote: string) =>
      call(() => api.patch<LearningUpdate>(R.ADMIN_UPDATE_REVIEW(id), { reviewerNote }, QUIET)),

    getSupportRequests: (email?: string) =>
      call(() => api.get<CareerSupportRequest[]>(R.ADMIN_SUPPORT, { ...QUIET, params: email ? { email } : undefined })),

    updateSupportRequest: (id: number, update: SupportRequestUpdate) =>
      call(() => api.patch<CareerSupportRequest>(R.ADMIN_SUPPORT_UPDATE(id), update, QUIET)),
  },
};
