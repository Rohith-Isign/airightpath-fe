/**
 * One path segment, encoded.
 *
 * <p>Job prefixes and emails go into the path on a dozen endpoints, and they
 * were interpolated raw. A job created with the prefix `DEV-2026/29` produced
 * the code `DEV-2026/29-055`, whose slash split one segment into two: the
 * route stopped matching and every lookup for that job answered 404 with
 * nothing on screen to say why.</p>
 *
 * <p>Encoding is the client's half. A slash specifically also needs the data
 * fixed — Tomcat rejects `%2F` in a path by default — which is why the prefix
 * is now validated at creation. This stops everything else: spaces, `#`, `?`,
 * `+` in an email.</p>
 */
const seg = (value: string): string => encodeURIComponent(value);

export const ENDPOINTS = {
  AUTH: {
    LOGIN: "/api/login",
    REGISTER: "/api/register",
    REFRESH: "/api/refresh",
    LOGOUT: "/api/logout",
    ME: "/api/me",
    GENERATE_OTP: "/api/generate-otp",
    VALIDATE_OTP: "/api/validate-otp",
    UPDATE_PASSWORD: "/api/update-password",
    CHANGE_PASSWORD: "/api/change-password",
  },
  USERS: {
    GET_ALL: "/api/users",
    // Staff accounts — anyone holding ADMIN or SUPER_ADMIN. GET_ALL above
    // deliberately excludes them, so these are the two halves of the roster.
    GET_STAFF: "/api/users/staff",
    // Combined, paginated, filterable roster — what the admin screen reads.
    // GET_ALL and GET_STAFF keep their own meanings for other callers.
    GET_DIRECTORY: "/api/users/directory",
    CREATE_STAFF: "/api/users/staff",
    GET_BY_EMAIL: (email: string) => `/api/profile-details/${email}`,
    UPDATE: (email: string) => `/api/update/${email}`,
    ACTIVATE: "/api/updateActive",
    DEACTIVATE: "/api/updateDeactive",
    PROFILE_IMAGE: (email: string) => `/api/profile-image/${email}`,
  },
  JOBS: {
    GET_ALL: "/api/jobs/getPost",
    CREATE: "/api/jobs/post",
    // Pending backend delivery — see docs/backend-requirements-job-update.md
    // and docs/backend-requirements-job-delete.md.
    UPDATE: (id: number) => `/api/jobs/post/${id}`,
    DELETE: (id: number) => `/api/jobs/post/${id}`,
  },
  QUESTION_BANK: {
    ITEMS: "/api/question-bank/items",
    ASSIGNMENTS: (id: number) => `/api/question-bank/items/${id}/assignments`,
    SYNC: "/api/question-bank/sync",
    SYNC_STATUS: "/api/question-bank/sync-status",
  },
  JOB_APPLICATIONS: {
    APPLY: "/api/job-applications/apply",
    UPDATE: "/api/job-applications/update",
    GET_BY_EMAIL: (email: string) => `/api/job-applications/${seg(email)}`,
    /** Admin: every application, across all jobs. Needs JOB_APPLICATION_READ_ALL. */
    GET_ALL: "/api/job-applications/getAllApplications",
    GET_BY_PREFIX: (prefix: string) =>
      `/api/job-applications/byJobPrefix/${seg(prefix)}`,
    GET_BY_PREFIX_AND_EMAIL: (prefix: string, email: string) =>
      `/api/job-applications/byJobPrefixAndEmail/${seg(prefix)}/${seg(email)}`,
    /** @deprecated Screens the whole job on every GET — use SCREEN instead. */
    FILTER_BY_PREFIX: (prefix: string) =>
      `/api/job-applications/filterByPrefix/${seg(prefix)}`,
    // Screening run: whole job, or only the emails passed in.
    SCREEN: "/api/job-applications/screen",
    SCORE_CHECK: "/api/job-applications/score-check",
    /** Admin: why one application scores what it does. */
    SCORE_BREAKDOWN: (applicationId: number) => `/api/job-applications/${applicationId}/score-breakdown`,
    SEND_ACK_MAIL: "/api/job-applications/send-ack-mail",
    SEND_REJECTION_MAIL: "/api/job-applications/send-rejection-mail",
    SEND_RECONFIRMATION_MAIL: "/api/job-applications/send-reconfirmation-mail",
    SEND_EXAM_LINK: "/api/job-applications/send-exam-link",
    SEND_SUCCESS_MAIL: "/api/job-applications/send-success-mail",
    SEND_FAILURE_MAIL: "/api/job-applications/send-failure-mail",
    // Manually shortlist candidates without running ATS screening.
    SHORTLIST: "/api/job-applications/shortlist",
    // Admin sets a candidate's referral status (query params: jobPrefix, email, referralStatus).
    REFERRAL_STATUS: "/api/job-applications/referral-status",
  },
  ASSESSMENTS: {
    UPLOAD: "/api/upload",
    ASSIGN: "/api/assign",
    ASSIGN_BLOB: "/api/assign-blob",
    GET_CONTENT: (id: number) => `/api/assessment-content/${id}`,
    // Only assessments still to be sat — the backing query filters out
    // expired = true and examAttended = true. Right for the candidate's
    // "what do I have to do" list; useless for reviewing a finished attempt.
    GET_CANDIDATE_ASSESSMENTS: (email: string) =>
      `/api/getCandidateAssessments/${email}`,
    // Every assessment for a candidate, attended ones included. What review
    // screens need, since an attempt worth reviewing is attended by definition.
    GET_ASSESSMENTS: "/api/getAssessments",
    // Every assignment on a job in one response, as slim projections (no
    // question paper, no answer key). GET_ASSESSMENTS filters by candidate
    // only, so reviewing a job used to cost one request per candidate.
    GET_ASSESSMENTS_BY_JOB_PREFIX: "/api/assessments/by-job-prefix",
    SUBMIT: (id: number) => `/api/submit/${id}`,
    MARK_ATTENDED: "/api/markExamAttended",
    SAVE_RESULT: "/api/result",
    GET_RESULTS: "/api/get-results",
    GET_RESULTS_BY_JOB_PREFIX: "/api/get-results-by-job-prefix",
    GENERATE_QUESTIONS: "/api/generate-questions",
    GENERATE_CODING_QUESTIONS: "/api/generate-coding-questions",
    GENERATE_EXPERT_CODING_QUESTIONS: "/api/generate-expert-coding-questions",
    FETCH_QUESTIONS: (id: number) => `/api/fetchAssessment/${id}`,
    // Moves the exam window of a paper the candidate has not sat yet.
    SCHEDULE: (id: number) => `/api/assessments/${id}/schedule`,
  },
  // Pre-exam proctoring captures (identity photo, room scan). Writes are
  // candidate-facing; the reads below require ASSESSMENT_READ.
  EXAM_PROCTORING: {
    IDENTITY_PHOTO: "/api/exam-proctoring/identity-photo",
    ROOM_SCAN: "/api/exam-proctoring/room-scan",
    ASSESSMENT_CAPTURES: (assessmentId: number) =>
      `/api/exam-proctoring/assessments/${assessmentId}/captures`,
    // Interview twins. Separate paths rather than an extra parameter on the two
    // above: assessment ids and interview-schedule ids are independent
    // sequences, so one endpoint taking "an id" could file interview evidence
    // under an assessment and nobody would see the mistake.
    INTERVIEW_IDENTITY_PHOTO: "/api/exam-proctoring/interview/identity-photo",
    INTERVIEW_ROOM_SCAN: "/api/exam-proctoring/interview/room-scan",
    INTERVIEW_CAPTURES: (scheduleId: number) =>
      `/api/exam-proctoring/interviews/${scheduleId}/captures`,
    CANDIDATE_CAPTURES: "/api/exam-proctoring/captures",
    CAPTURE_IMAGE: (captureId: number) =>
      `/api/exam-proctoring/captures/${captureId}/image`,
  },
  INTERVIEWS: {
    ASSIGN: "/api/interview/assign-interview",
    ASSIGN_BULK: "/api/interview/assign-interview-bulk",
    GET_ACTIVE: "/api/interview/active",
    /** The signed-in candidate's own finished interviews, with evaluations — the skill-gap history. */
    MY_HISTORY: "/api/interview/my-history",
    /** Move the window of a booked interview that has not been started. */
    RESCHEDULE: (id: number) => `/api/interview/schedules/${id}/schedule`,
    GET_RESULTS: "/api/interview/results",
    GET_RESULT_DETAIL: (id: number) => `/api/interview/results/${id}`,
    /** Soft-remove a result from the list, with a reason, and put it back. */
    DELETE_RESULT: (id: number) => `/api/interview/results/${id}`,
    RESTORE_RESULT: (id: number) => `/api/interview/results/${id}/restore`,
    /** Grade the interview again and replace the stored evaluation. */
    RE_EVALUATE: (id: number) => `/api/interview/results/${id}/re-evaluate`,
    /** A reviewer's notes and override on one interview. */
    REVIEW: (id: number) => `/api/interview/${id}/review`,
    // A signed, playable link to a stored recording. The schedule holds an
    // `s3://` reference, which no browser can open.
    RECORDING_LINK: (id: number) => `/api/interview/${id}/recording`,
    /**
     * What became of a recording upload, filed over HTTP.
     *
     * Separate from the WebSocket proctoring event that reports the same
     * thing, because the failures most worth auditing are the ones that have
     * already taken the socket down with them.
     */
    RECORDING_OUTCOME: (id: number) => `/api/interview/${id}/recording-outcome`,
    /** Stills from the candidate's paired phone: upload (candidate) and list (reviewer). */
    MOBILE_PAIRING: (id: number) => `/api/interview/${id}/mobile-pairing`,
    MOBILE_PAIRING_STATE: (id: number) => `/api/interview/${id}/mobile-pairing/state`,
    MOBILE_PAIRING_REVOKE: (id: number) => `/api/interview/${id}/mobile-pairing/revoke`,
    MOBILE_CAPTURES: (id: number) => `/api/interview/${id}/mobile-captures`,
    MOBILE_CAPTURE_IMAGE: (captureId: number) => `/api/interview/mobile-captures/${captureId}/image`,
    /** Stateless pre-interview demo script (cached TTS) and practice audio transcription. */
    DEMO_SCRIPT: "/api/interview/demo/script",
    DEMO_TRANSCRIBE: "/api/interview/demo/transcribe",
  },
  AI: {
    START_INTERVIEW: "/api/interview/start",
    ANSWER_QUESTION: "/api/interview/answer",
    VOICE_TO_TEXT: "/api/interview/voice-to-text",
    UPLOAD_VIDEO: (scheduleId: number) => `/api/interview/${scheduleId}/video`,
    UPLOAD_SCREEN_RECORDING: (scheduleId: number) =>
      `/api/interview/${scheduleId}/screen-recording`,
    VOICE_START: "/api/interview/voice/start",
    VOICE_END: (id: number) => `/api/interview/voice/${id}/end`,
    VOICE_STATUS: (id: number) => `/api/interview/voice/${id}/status`,
    VOICE_EVALUATION: (id: number) => `/api/interview/voice/${id}/evaluation`,
    VOICE_RESUME: (id: number) => `/api/interview/voice/${id}/resume`,
  },
  INTERVIEW_ADMIN: {
    STATS: "/api/interview/stats",
    PROCTORING_EVENTS: (id: number) => `/api/interview/${id}/proctoring-events`,
    CONVERSATION: (id: number) => `/api/interview/${id}/conversation`,
  },
  COMPILER: {
    RUN: "/api/compiler/run",
    SAVE_UNATTEMPTED: "/api/compiler/save-unattempted",
    RESULTS_CODE: "/api/compiler/results/code",
    RESULTS_BY_JOB_PREFIX: "/api/compiler/results/by-job-prefix",
  },
  RESUME: {
    UPLOAD: "/api/upload-resume",
    UPDATE: "/api/update-resume",
    VIEW: (email: string) => `/api/view-resume/${encodeURIComponent(email)}`,
    UPLOAD_MULTIPLE: "/api/upload-resumes",
  },
  ATS: {
    SCREEN_SINGLE: "/api/ats/screen",
    SCREEN_BATCH: "/api/upload-multiple-resumes",
  },
  PROMPTS: {
    GET_BY_JOB: (prefix: string) => `/api/prompts/${seg(prefix)}`,
    SAVE: "/api/prompts",
    JOBS_WITH_PROMPTS: "/api/prompts/jobs-with-prompts",
    /** The built-in prompts a job uses until it has one of its own. */
    DEFAULTS: "/api/prompts/defaults",
    COPY: "/api/prompts/copy",
    GET_EVALUATION_CATEGORIES: (prefix: string) =>
      `/api/prompts/evaluation-categories/${seg(prefix)}`,
    SAVE_EVALUATION_CATEGORIES: "/api/prompts/evaluation-categories",
    /** What a round is actually scored on — stored list, or the defaults behind it. */
    GET_EFFECTIVE_EVALUATION_CATEGORIES: (prefix: string) =>
      `/api/prompts/evaluation-categories/${seg(prefix)}/effective`,
    GET_INTERVIEW_TEMPLATE: (prefix: string) => `/api/prompts/interview-template/${seg(prefix)}`,
    SAVE_INTERVIEW_TEMPLATE: "/api/prompts/interview-template",
  },
  COMPILE: "/api/compile",
  /** Learning platform (Learn / Grow / Career). Candidate routes act on the signed-in user only. */
  LEARNING: {
    PRACTICE_HUB_HOME: "/api/learning/practice-hub",
    HUB_SUBJECT: (subjectKey: string) => `/api/learning/practice-hub/subjects/${seg(subjectKey)}`,
    HUB_OPEN_TOPIC: (subjectKey: string, topicKey: string) =>
      `/api/learning/practice-hub/subjects/${seg(subjectKey)}/topics/${seg(topicKey)}/open`,
    HUB_LESSON: (subjectKey: string, topicKey: string) =>
      `/api/learning/practice-hub/subjects/${seg(subjectKey)}/topics/${seg(topicKey)}/lesson`,
    HUB_PLAYGROUND: "/api/learning/practice-hub/playground",
    HUB_SKILL_LINKS: "/api/learning/practice-hub/skill-links",
    COMM_HOME: "/api/learning/communication",
    COMM_ATTEMPTS: "/api/learning/communication/attempts",
    COMM_ATTEMPT: (id: string) => `/api/learning/communication/attempts/${seg(id)}`,
    COMM_AUDIO: (id: string) => `/api/learning/communication/attempts/${seg(id)}/audio`,
    COMM_SUBMIT: (id: string) => `/api/learning/communication/attempts/${seg(id)}/submit`,
    HUB_ITEM: (itemId: string) => `/api/learning/practice-hub/items/${seg(itemId)}`,
    CODING_TESTS: '/api/learning/coding-tests',
    CODING_TEST: (id: string, action: 'begin' | 'run' | 'submit' | 'result' | 'retry') =>
      `/api/learning/coding-tests/${seg(id)}/${action}`,
    HUB_ANSWER: (itemId: string) => `/api/learning/practice-hub/items/${seg(itemId)}/answer`,
    HUB_RUN: (itemId: string) => `/api/learning/practice-hub/items/${seg(itemId)}/run`,
    HUB_SUBMIT: (itemId: string) => `/api/learning/practice-hub/items/${seg(itemId)}/submit`,
    MY_ACCESS: "/api/learning/access/me",
    DASHBOARD: "/api/learning/dashboard",
    JOBS: "/api/learning/jobs",
    JOB_CATALOG: "/api/learning/job-catalog",
    SKILL_GAPS: "/api/learning/skill-gaps",
    PLAN: "/api/learning/plan",
    PROGRESS: "/api/learning/progress",
    GENERATE_PLAN: "/api/learning/plan/generate",
    LESSON: (topicId: string) => `/api/learning/topics/${seg(topicId)}/lesson`,
    UPDATE_TOPIC_STATUS: (topicId: string) => `/api/learning/topics/${seg(topicId)}/status`,
    CHAT_HISTORY: (topicId: string) => `/api/learning/learn/chat/${seg(topicId)}`,
    CHAT_SEND: "/api/learning/learn/chat",
    CHAT_STREAM: "/api/learning/learn/chat/stream",
    ASSISTANT_STREAM: "/api/learning/assistant/stream",
    CHAPTER_CHAT: (subjectKey: string, topicKey: string) =>
      `/api/learning/chapter-chat/${seg(subjectKey)}/${seg(topicKey)}`,
    ASSISTANT: "/api/learning/assistant",
    TOPIC_TESTS: (topicId: string) => `/api/learning/tests/topic/${seg(topicId)}`,
    TOPIC_TEST_START: (topicId: string) => `/api/learning/tests/topic/${seg(topicId)}/start`,
    FINAL_TESTS: "/api/learning/tests/final",
    FINAL_TEST_START: "/api/learning/tests/final/start",
    TEST_SUBMIT: "/api/learning/tests/submit",
    NOTES: "/api/learning/notes",
    NOTE_BY_TOPIC: (topicId: string) => `/api/learning/notes/${seg(topicId)}`,
    UPDATES: "/api/learning/updates",
    UPDATE_BY_ID: (id: string) => `/api/learning/updates/${seg(id)}`,
    PRACTICE_QUESTIONS: (topicId: string) => `/api/learning/practice/${seg(topicId)}`,
    PRACTICE_MORE: (topicId: string) => `/api/learning/practice/${seg(topicId)}/more`,
    PRACTICE_SUBMIT: "/api/learning/practice/submit",
    GROW_START: "/api/learning/grow/start",
    GROW_RESPOND: "/api/learning/grow/respond",
    GROW_END: "/api/learning/grow/end",
    GROW_SESSIONS: "/api/learning/grow/sessions",
    GROW_SESSION: (sessionId: string) => `/api/learning/grow/sessions/${seg(sessionId)}`,
    GROW_SPEAK_VOICE: "/api/learning/grow/speak-professor/voice",
    GROW_SPEAK_TRANSCRIBE_CHUNK: "/api/learning/grow/speak-professor/transcribe-chunk",
    GROW_SPEAK_ASK: "/api/learning/grow/speak-professor/ask",
    GROW_TTS: "/api/learning/grow/tts",
    GROW_TRACKER: "/api/learning/grow/tracker",
    GROW_TRACKER_TOPIC: (topicId: string) => `/api/learning/grow/tracker/${seg(topicId)}`,
    GROW_GRAMMAR_PROGRESS: "/api/learning/grow/grammar-progress",
    GROW_VOICE_LOG: (scopeKey: string) => `/api/learning/grow/voice-log/${seg(scopeKey)}`,
    CAREER_READINESS: "/api/learning/career/readiness",
    CAREER_REASSESSMENT_GENERATE: "/api/learning/career/reassessment/generate",
    CAREER_REASSESSMENT_SUBMIT: "/api/learning/career/reassessment/submit",
    CAREER_SUPPORT: "/api/learning/career/support",
    // Staff (LEARNING_MANAGE), used from User Management.
    ADMIN_ACCESS: "/api/learning/admin/access",
    ADMIN_ACCESS_PREVIEW: "/api/learning/admin/access/preview",
    ADMIN_ACCESS_BY_JOB: "/api/learning/admin/access/by-job",
    ADMIN_ACCESS_BULK: "/api/learning/admin/access/bulk",
    ADMIN_CODING_TESTS: '/api/learning/admin/coding-tests',
    ADMIN_CODING_TEST: (id: string) => `/api/learning/admin/coding-tests/${seg(id)}`,
    ADMIN_PROGRESS: "/api/learning/admin/progress",
    ADMIN_GROW_TRACKER: "/api/learning/admin/grow-tracker",
    ADMIN_GRAMMAR_PROGRESS: "/api/learning/admin/grammar-progress",
    /** What a candidate did, for their profile in User Management; with an id, one entry in full. */
    ADMIN_RECORD: (part: 'practice' | 'interviews' | 'communication' | 'answers' | 'notes' | 'chats', id?: string) =>
      `/api/learning/admin/record/${part}${id ? `/${seg(id)}` : ''}`,
    ADMIN_UPDATES: "/api/learning/admin/updates",
    ADMIN_UPDATE_REVIEW: (id: string) => `/api/learning/admin/updates/${seg(id)}/review`,
    ALERTS: "/api/learning/alerts",
    ALERTS_SEEN: "/api/learning/alerts/seen",
    ADMIN_LEARNERS: "/api/learning/admin/learners",
    ADMIN_SUPPORT: "/api/learning/admin/support",
    ADMIN_SUPPORT_UPDATE: (id: number) => `/api/learning/admin/support/${id}`,
  },
  INTEGRATIONS: {
    MOVE_CANDIDATE_TO_STRENGHTOUT: "/api/integrations/strengthout/move-candidate",
    MOVE_CANDIDATES_TO_STRENGHTOUT: "/api/integrations/strengthout/move-candidates",
  },
  SHOWCASE: {
    ME: "/api/showcase/me",
    MY_VIDEO: "/api/showcase/me/video",
    ADMIN_USER: (email: string) => `/api/showcase/admin/users/${seg(email)}`,
    ADMIN_USER_VIDEO: (email: string) => `/api/showcase/admin/users/${seg(email)}/video`,
    ADMIN_PUBLISH: (email: string) => `/api/showcase/admin/users/${seg(email)}/publish`,
    PUBLIC_LIST: "/api/showcase/public",
    PUBLIC: (slug: string) => `/api/showcase/public/${seg(slug)}`,
    PUBLIC_VIDEO: (slug: string) => `/api/showcase/public/${seg(slug)}/video`,
    PUBLIC_PHOTO: (slug: string) => `/api/showcase/public/${seg(slug)}/photo`,
  },
} as const;
