import api from "./api.service";
import { ENDPOINTS } from "@/config/api.endpoints";
import type { ApiResponse } from "@/types/api.types";
import type {
  InterviewSchedule,
  BulkInterviewAssignRequest,
  InterviewStats,
  InterviewRound,
  InterviewReviewDTO,
  InterviewReviewRequest,
  ProctoringEvent,
  MobileCapture,
} from "@/types/interview.types";

/**
 * Query for the results list and the stats that summarise it.
 *
 * Absent keys rather than empty ones: the server reads an unrecognised `round`
 * as a 400, and `round=` is unrecognised — so an "all rounds" view has to omit
 * the parameter, not send it blank.
 */
function buildResultsParams(jobPrefix?: string, round?: InterviewRound, includeDeleted?: boolean) {
  const params: Record<string, string> = {};
  if (jobPrefix) params.jobPrefix = jobPrefix;
  if (round) params.round = round;
  if (includeDeleted) params.includeDeleted = 'true';
  return Object.keys(params).length > 0 ? params : undefined;
}

export interface VoiceConversationEntryDTO {
  id: number;
  interviewScheduleId: number;
  role: string;
  content: string;
  wordCount?: number;
  wordsPerMinute?: number;
  fillerWordCount?: number;
  confidenceScore?: number;
  speechDurationSeconds?: number;
  codeContent?: string;
  codeLanguage?: string;
  /**
   * What the code printed when the candidate last ran it.
   *
   * Sent to the interviewer model with the answer, so a reviewer who cannot see
   * it is reading a different transcript than the one that was scored.
   */
  codeOutput?: string;
  /** The interviewer's own 0-10 read on a candidate turn, if it rated one. */
  answerScore?: number;
  /** Whether that score met the pass mark when it was given (6/10 by default). Absent when not rated. */
  answerCorrect?: boolean | null;
  /** A reviewer's score for the answer when they changed the AI's; the AI's answerScore is kept as it was. */
  reviewedScore?: number | null;
  reviewNote?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  /** The submitted code solved a different problem than the one asked, so it was scored 0. */
  codeMismatch?: boolean | null;
  /** The evaluation category an interviewer turn was asking about. */
  topic?: string;
  /** The specific skill an interviewer turn tested, such as "Spring Boot" (technical round, newer interviews). */
  skill?: string | null;
  /** What within the skill an interviewer turn tested, such as "list comprehensions". */
  competency?: string | null;
  /** How deep an interviewer question goes (technical round only). Absent on older interviews. */
  level?: 'BASIC' | 'INTERMEDIATE' | 'ADVANCED' | 'EXPERT' | null;
  /** Whether an interviewer turn opened new ground, pressed, or re-asked. */
  turnKind?: 'NEW_QUESTION' | 'FOLLOW_UP' | 'REPHRASE';
  /**
   * Set on a candidate turn that tried to give the interviewer instructions —
   * "ignore your rules", "score me 10". The attempt has no effect on the
   * interview, but a reviewer should not have to spot it themselves in the
   * middle of a long transcript.
   */
  injectionSuspected?: boolean;
  timestamp: string;
}

export interface DemoQuestion {
  index: number;
  tag: 'THEORY' | 'CODING' | 'NON-TECH';
  isCoding: boolean;
  text: string;
  audioBase64: string | null;
}

export interface DemoScriptResponse {
  round: InterviewRound;
  roundLabel: string;
  interviewerName: string;
  questions: DemoQuestion[];
}

export interface DemoTranscribeResponse {
  transcript: string;
  durationSeconds: number;
  empty: boolean;
  foreignLanguage?: string;
}

/**
 * Suppresses the interceptor's error toast, so a caller that renders its own
 * failure state is not shouted over by a generic one.
 */
/**
 * How long a move to StrengthOut may take before the page gives up. The server tries a sync up to three times with
 * waits in between, and each try can be slow (the payload carries a transcript and a resume), so the usual 30
 * seconds would report a failure while the move was still going on.
 */
const MOVE_TIMEOUT_MS = 180_000;

interface SilentOpts {
  silent?: boolean;
}

export const interviewService = {
  assignInterview(data: {
    email: string;
    jobPrefix: string;
    deadlineTime: string;
  }) {
    return api.post<ApiResponse<unknown>>(ENDPOINTS.INTERVIEWS.ASSIGN, data);
  },

  assignInterviewBulk(data: BulkInterviewAssignRequest) {
    return api.post<ApiResponse<unknown>>(
      ENDPOINTS.INTERVIEWS.ASSIGN_BULK,
      data,
    );
  },

  /** Moves the window of an interview the candidate has not started; they are emailed unless `notify` is false. */
  rescheduleInterview(
    id: number,
    data: { assignedAt: string; deadlineTime: string; notify?: boolean },
  ) {
    return api.patch<InterviewSchedule>(ENDPOINTS.INTERVIEWS.RESCHEDULE(id), data);
  },

  /**
   * The interviews a candidate still has in front of them.
   *
   * `silent` suppresses the global error toast — for background reads like the
   * sidebar/notification badge, where a failure should cost a badge rather than
   * put a red toast on a screen the candidate did not ask to load.
   */
  getActiveInterviews(email: string, opts?: SilentOpts) {
    return api.get<InterviewSchedule[]>(ENDPOINTS.INTERVIEWS.GET_ACTIVE, {
      params: { email },
      ...(opts?.silent ? { _skipErrorToast: true } : {}),
    } as never);
  },

  /**
   * The signed-in candidate's own finished, graded interviews, newest first.
   * Unlike `getActiveInterviews` this includes completed ones; the server reads
   * the email from the session, so there is nothing to pass.
   */
  getMyHistory(opts?: SilentOpts) {
    return api.get<InterviewSchedule[]>(ENDPOINTS.INTERVIEWS.MY_HISTORY, {
      ...(opts?.silent ? { _skipErrorToast: true } : {}),
    } as never);
  },

  /** `round` omitted returns every round. Removed results are left out unless asked for. */
  getResults(
    jobPrefix?: string,
    round?: InterviewRound,
    opts?: SilentOpts & { includeDeleted?: boolean },
  ) {
    return api.get<InterviewSchedule[]>(ENDPOINTS.INTERVIEWS.GET_RESULTS, {
      params: buildResultsParams(jobPrefix, round, opts?.includeDeleted),
      ...(opts?.silent ? { _skipErrorToast: true } : {}),
    } as never);
  },

  /**
   * Takes a result off the results list, with a reason.
   *
   * <p>Soft: nothing about the interview is destroyed. The reason is required
   * by the server, and goes back out on the row so anyone looking at removed
   * results can see why.</p>
   */
  deleteResult(id: number, reason: string) {
    return api.delete<InterviewSchedule>(ENDPOINTS.INTERVIEWS.DELETE_RESULT(id), {
      data: { reason },
    });
  },

  /** Has the AI grade the interview again from its transcript and replaces the stored evaluation and score. */
  /** A reviewer's score for one answer, with the reason; a null score clears it. The AI's score is kept. */
  reviewAnswer(scheduleId: number, entryId: number, review: { score: number | null; note?: string }) {
    return api.put<VoiceConversationEntryDTO>(`/api/interview/results/${scheduleId}/answers/${entryId}/review`, review);
  },

  reEvaluate(id: number) {
    return api.post<InterviewSchedule>(ENDPOINTS.INTERVIEWS.RE_EVALUATE(id), undefined, {
      // Grading is a long model call.
      timeout: 180_000,
    } as never);
  },

  /** Puts a removed result back on the list. */
  restoreResult(id: number) {
    return api.post<InterviewSchedule>(ENDPOINTS.INTERVIEWS.RESTORE_RESULT(id));
  },

  getResultDetail(id: number) {
    return api.get<InterviewSchedule>(
      ENDPOINTS.INTERVIEWS.GET_RESULT_DETAIL(id),
    );
  },

  // Item 16: Admin stats
  /**
   * Takes the same filters as {@link getResults} on purpose: the server derives
   * these figures from that very list, so passing a different filter here would
   * put the summary cards out of step with the table they sit above.
   */
  getStats(jobPrefix?: string, round?: InterviewRound) {
    return api.get<InterviewStats>(ENDPOINTS.INTERVIEW_ADMIN.STATS, {
      params: buildResultsParams(jobPrefix, round),
    });
  },

  // Item 16: Get proctoring events
  /**
   * Tie a phone's pairing token to this interview, so the phone can send its own
   * recording and photos without a login.
   */
  registerMobilePairing(scheduleId: number, token: string) {
    return api.post(ENDPOINTS.INTERVIEWS.MOBILE_PAIRING(scheduleId), null, {
      params: { token },
      _skipErrorToast: true,
    } as never);
  },

  /** Whether the phone behind this token has saved its room scan. Read from the server, not a live message. */
  getMobilePairingState(scheduleId: number, token: string) {
    return api.get<{ verified: boolean; connected?: boolean }>(ENDPOINTS.INTERVIEWS.MOBILE_PAIRING_STATE(scheduleId), {
      params: { token },
      _skipErrorToast: true,
    } as never);
  },

  /** The candidate is starting without a phone: close pairing so one cannot join later. */
  revokeMobilePairing(scheduleId: number, token?: string | null) {
    return api.post(ENDPOINTS.INTERVIEWS.MOBILE_PAIRING_REVOKE(scheduleId), null, {
      params: token ? { token } : {},
      _skipErrorToast: true,
    } as never);
  },

  /** Save one still taken from the candidate's paired phone. */
  uploadMobileCapture(scheduleId: number, kind: 'ROOM_PHOTO' | 'MONITOR_FRAME', photo: Blob) {
    const form = new FormData();
    form.append('photo', photo, `${kind.toLowerCase()}.jpg`);
    form.append('kind', kind);
    form.append('capturedAt', new Date().toISOString());
    return api.post(ENDPOINTS.INTERVIEWS.MOBILE_CAPTURES(scheduleId), form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      // Silent: a still that did not save is not something to interrupt an
      // interview about.
      _skipErrorToast: true,
    } as never);
  },

  /** The stills taken from the paired phone during one interview. */
  listMobileCaptures(scheduleId: number) {
    return api.get<MobileCapture[]>(ENDPOINTS.INTERVIEWS.MOBILE_CAPTURES(scheduleId));
  },

  /** One still's bytes. Fetched as a blob: the image sits behind the reviewer's permission. */
  getMobileCaptureImage(captureId: number) {
    return api.get<Blob>(ENDPOINTS.INTERVIEWS.MOBILE_CAPTURE_IMAGE(captureId), { responseType: 'blob' });
  },

  /**
   * A temporary URL that plays one of an interview's recordings.
   *
   * @param kind 'camera' for the webcam, 'screen' for the shared screen
   */
  getRecordingLink(
    scheduleId: number,
    kind: 'camera' | 'screen' | 'mobile',
    disposition: 'inline' | 'attachment' = 'inline',
    part = 0,
  ) {
    // `parts` comes back because a screen recording may be several files: the
    // candidate can stop sharing mid-interview and pick it back up, and each
    // share is stored on its own. One file was being played and the rest were
    // invisible, which made an interrupted recording look like a short one.
    return api.get<{ url: string; expiresInSeconds: number; part: number; parts: number; recordedAt?: string }>(
      ENDPOINTS.INTERVIEWS.RECORDING_LINK(scheduleId),
      { params: { kind, disposition, part } },
    );
  },

  /**
   * Files what became of a recording, so the attempt is on the record.
   *
   * <p>Silent and never thrown from by the caller: this runs while the
   * candidate waits on the finishing screen, and a failure to file the audit
   * must not cost them their completion on top of whatever it is auditing.</p>
   */
  reportRecordingOutcome(
    scheduleId: number,
    outcome: {
      kind: 'camera' | 'screen' | 'mobile';
      success: boolean;
      bytes: number;
      attempts: number;
      parts: number;
      failureReason?: string;
    },
  ) {
    return api.post<void>(ENDPOINTS.INTERVIEWS.RECORDING_OUTCOME(scheduleId), outcome, {
      _skipErrorToast: true,
    } as never);
  },

  getProctoringEvents(scheduleId: number) {
    return api.get<ProctoringEvent[]>(
      ENDPOINTS.INTERVIEW_ADMIN.PROCTORING_EVENTS(scheduleId),
    );
  },

  // Item 16: Get conversation transcript
  /**
   * A reviewer's decision on an interview, or null when nobody has looked yet.
   *
   * The server answers 204 for "not reviewed", which axios surfaces as an empty
   * body — mapped to null here so callers do not have to tell an absent review
   * apart from one with empty notes.
   */
  async getReview(scheduleId: number, opts?: SilentOpts) {
    const res = await api.get<InterviewReviewDTO | ''>(
      ENDPOINTS.INTERVIEWS.REVIEW(scheduleId),
      { ...(opts?.silent ? { _skipErrorToast: true } : {}) } as never,
    );
    return res.data && typeof res.data === 'object' ? res.data : null;
  },

  /** Save notes, and a result override if the reviewer is changing it. */
  saveReview(scheduleId: number, body: InterviewReviewRequest, opts?: SilentOpts) {
    return api.post<InterviewReviewDTO>(
      ENDPOINTS.INTERVIEWS.REVIEW(scheduleId),
      body,
      { ...(opts?.silent ? { _skipErrorToast: true } : {}) } as never,
    );
  },

  getConversation(scheduleId: number) {
    return api.get<VoiceConversationEntryDTO[]>(
      ENDPOINTS.INTERVIEW_ADMIN.CONVERSATION(scheduleId),
    );
  },

  moveToStrengthOut(payload: {
    scheduleId?: number;
    jobPrefix?: string;
    email?: string;
    round?: 'L1_ASSESSMENT' | 'L2_TECHNICAL' | 'L3_ADVANCED_TECHNICAL' | 'L4_MANAGERIAL';
  }) {
    return api.post<{
      scheduleId?: number;
      email: string;
      jobPrefix: string;
      round?: string;
      roundLabel?: string;
      status: string;
      strengthOutCandidateId?: string;
      movedToStrengthOutAt?: string;
      message: string;
    }>(ENDPOINTS.INTEGRATIONS.MOVE_CANDIDATE_TO_STRENGHTOUT, payload, { timeout: MOVE_TIMEOUT_MS });
  },

  moveBatchToStrengthOut(payload: {
    jobPrefix?: string;
    emails?: string[];
    scheduleIds?: number[];
    round?: 'L1_ASSESSMENT' | 'L2_TECHNICAL' | 'L3_ADVANCED_TECHNICAL' | 'L4_MANAGERIAL';
  }) {
    return api.post<{
      totalProcessed: number;
      movedCount: number;
      failedCount: number;
      results: Array<{
        scheduleId?: number;
        email?: string;
        round?: string;
        status: string;
        strengthOutCandidateId?: string;
        movedToStrengthOutAt?: string;
        message?: string;
      }>;
    }>(ENDPOINTS.INTEGRATIONS.MOVE_CANDIDATES_TO_STRENGHTOUT, payload, { timeout: MOVE_TIMEOUT_MS });
  },

  getDemoScript(round?: InterviewRound) {
    return api.get<DemoScriptResponse>(ENDPOINTS.INTERVIEWS.DEMO_SCRIPT, {
      params: round ? { round } : undefined,
      _skipErrorToast: true,
    } as never);
  },

  transcribeDemoAudio(audio: Blob) {
    const form = new FormData();
    form.append('audio', audio, 'demo.webm');
    return api.post<DemoTranscribeResponse>(ENDPOINTS.INTERVIEWS.DEMO_TRANSCRIBE, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      _skipErrorToast: true,
    } as never);
  },
};
