export const APP_CONFIG = {
  HTTP_TIMEOUT_MS: 30000,
  AI_GENERATION_TIMEOUT_MS: 330000,
  ASSIGN_TIMEOUT_MS: 120000,
  /**
   * Derived from the server's own limits, not picked by feel. Backend config:
   *   compiler.total-timeout-seconds = 45   (whole submission, execution only)
   *   compiler.max-parallel-runs     = 4    (concurrent submissions)
   *
   * Execution is bounded at 45s, but a submission arriving when all four slots
   * are busy waits for one — so the worst honest round trip is ~45s queued plus
   * ~45s running. 120s covers that with headroom.
   *
   * The direction of the inequality is what matters: below the server's bound,
   * this client aborts work the server is still validly doing, and the
   * candidate gets a generic "try again" for a perfectly good program because
   * the typed error was never read. Above it, the server's own limit always
   * fires first and every failure arrives with a real reason attached.
   *
   * A client timeout cannot simply be removed — without one a request lost in
   * transit spins forever. But if real responses ever approach 180s, that is
   * backend capacity to fix, not a number to raise here.
   */
  COMPILE_TIMEOUT_MS: 120000,
  TOKEN_EXPIRY_SKEW_SECONDS: 30,
  MAX_FILE_SIZE_MB: 2,
  MAX_FILE_SIZE_BYTES: 2 * 1024 * 1024,
  SUPPORTED_RESUME_TYPES: [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
  SUPPORTED_IMAGE_TYPES: ["image/jpeg", "image/png", "image/gif"],
  COMPILER_LANGUAGES: [
    { value: "java", label: "Java" },
    { value: "python", label: "Python" },
    { value: "c", label: "C" },
    { value: "cpp", label: "C++" },
    { value: "javascript", label: "JavaScript" },
  ],
  // Fallback exam length, used only when the question count is unknown (the
  // paper failed to load, or a legacy assignment carries no timing config).
  // The real duration is per-question — see the three values below.
  EXAM_TIMER_MINUTES: 120,
  // Per-question time. The exam clock is questionCount x these minutes, so the
  // duration follows the paper: add questions and the exam grows to match.
  // Admins can override per assignment on the Assign Assessment screen.
  APTITUDE_MINUTES_PER_QUESTION: 1,
  CODING_MINUTES_PER_QUESTION: 25,
  CODING_EXPERT_MINUTES_PER_QUESTION: 45,
  EXAM_MIN_MINUTES_PER_QUESTION: 1,
  EXAM_MAX_MINUTES_PER_QUESTION: 180,
  INTERVIEW_QUESTION_TIMER_MINUTES: 5,
  FACE_DETECTION_MAX_WARNINGS: 999999,
  PROCTORING_MAX_TOTAL_WARNINGS: 9999999,
  VIDEO_CHUNK_SECONDS: 15,
  /**
   * Cut a recording into separate files this many minutes long. 0, the default,
   * keeps each recording as one file for the whole interview.
   *
   * It used to default to ten, so that a closed tab lost minutes rather than the
   * hour. That is now done a different way — the recording is one file, sent to
   * storage in pieces as it is made, and a closed tab leaves those pieces to be
   * finished — so the reviewer gets one video instead of a playlist with a gap
   * between each part. Kept as a lever only: setting it brings the gaps back.
   */
  RECORDING_SEGMENT_MINUTES: Number(import.meta.env.VITE_RECORDING_SEGMENT_MINUTES ?? 0) || 0,
  /**
   * How long an answer's audio runs before it is cut at the next pause and sent, and the longest it may go.
   *
   * Audio goes over HTTP as a file, so a chunk can be minutes long: it is cut at the first pause after the
   * minimum rather than on a timer, so a word is not split in half, and cut anyway at the maximum. An ordinary
   * answer is one call. At 32 kbit/s, three minutes is under a megabyte.
   */
  AUDIO_CHUNK_SECONDS: Number(import.meta.env.VITE_AUDIO_CHUNK_MIN_SECONDS) || 120,
  AUDIO_CHUNK_MAX_SECONDS: Number(import.meta.env.VITE_AUDIO_CHUNK_MAX_SECONDS) || 180,
  /** While answering, a clip this long is sent just to check the candidate is speaking English. */
  LANGUAGE_PROBE_SECONDS: 12,
  AUDIO_CHUNK_MIME_TYPE: "audio/webm;codecs=opus",
  /**
   * Warnings before the candidate is told their conduct is being noted.
   *
   * A notice, not a limit: nothing in the interview ends on this number. It
   * replaced INTERVIEW_MAX_PROCTORING_WARNINGS, which was a termination
   * threshold set to 999999 to defuse it — leaving the candidate's screen
   * counting towards a ceiling that did not exist while the server still
   * ended the interview at five of its own.
   */
  INTERVIEW_PROCTORING_WARNING_NOTICE: 5,
  INTERVIEW_INACTIVITY_WARNING_SECONDS: 120,
  INTERVIEW_INACTIVITY_TIMEOUT_SECONDS: 180,
  FACE_DETECTION_INTERVAL_MS: 10000,
  FACE_LOOKING_AWAY_THRESHOLD: 9999,
  FACE_LOOKING_DOWN_THRESHOLD: 99999,
  FACE_LOOKING_AWAY_CONSECUTIVE_FRAMES: 2,
  DEVTOOLS_CHECK_INTERVAL_MS: 1000,
  DEBOUNCE_MS: 300,
  TOAST_DURATION_MS: 5000,
  PAGINATION_DEFAULT_SIZE: 10,
  WS_RECONNECT_MAX_ATTEMPTS: 10,
  WS_RECONNECT_BASE_DELAY_MS: 1000,
  WS_RECONNECT_MAX_DELAY_MS: 30000,
  INTERVIEW_PROCESSING_TIMEOUT_MS: 45000,
  INTERVIEW_INSTRUCTION_COUNTDOWN_SECONDS: 30,
  INTERVIEW_QUESTION_TIMEOUT_SECONDS: 120,
  INTERVIEW_CODING_QUESTION_TIMEOUT_SECONDS: 600,
  INTERVIEW_ANSWER_TIMEOUT_SECONDS: 600,
  INTERVIEW_MAX_CONSECUTIVE_SKIPS: 3,
  /** Silence after a question is asked before "Are you still there?" is shown; the question's own timer carries on. */
  INTERVIEW_IDLE_PROMPT_SECONDS: 60,
  /** How long the "Are you still there?" prompt waits for a reply before the interview is closed. */
  INTERVIEW_STILL_THERE_SECONDS: 60,
  /** When a coding question's time is up: how long the "time's up" prompt waits before sending the notepad. */
  INTERVIEW_CODING_TIME_UP_PROMPT_SECONDS: 60,
  /** Extra time one "I need more time" adds to a coding question, and how many times it may be asked for. */
  INTERVIEW_CODING_EXTENSION_SECONDS: 120,
  INTERVIEW_CODING_MAX_EXTENSIONS: 2,
  /** After an answer is recorded: how long its text is shown before it is sent, to catch a mis-transcription. */
  INTERVIEW_REVIEW_SECONDS: 5,
  /** Once the candidate chooses to edit the text: how long they have before it is sent as it stands. */
  INTERVIEW_REVIEW_EDIT_SECONDS: 60,
} as const;
