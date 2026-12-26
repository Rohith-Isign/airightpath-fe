import { detectWrittenAnswer } from "@/utils/interview-question.utils";
import { useState, useCallback, useRef, useEffect } from "react";
import { v4 as uuidv4 } from "uuid";
import { interviewWsService } from "@/services/interview-ws.service";
import { extractApiError } from "@/services/api.service";
import { aiService } from "@/services/ai.service";
import { APP_CONFIG } from "@/config/app.config";
import { STRINGS } from "@/constants/strings";
import { useAudioStreaming } from "./useAudioStreaming";
import { useAudioPlayback } from "./useAudioPlayback";
import { examHeartbeat, examTabSessionId, releaseExamSession } from "./useExamSessionLock";
import {
  clearRecoveryState,
  computeServerClockOffsetMs,
  isFatalInterviewError,
  loadRecoveryState,
  saveRecoveryState,
  type PendingAnswerPayload,
} from "@/utils/interview-recovery.utils";
import type {
  ConversationEntry,
  ResumeResponse,
  StartInterviewRequest,
  VoiceInterviewState,
  VoiceEvaluationResult,
  TranscriptionMessage,
  AITokenMessage,
  TTSAudioMessage,
  TTSFallbackMessage,
  FillerMessage,
  ResponseCompleteMessage,
  WordTimestamp,
} from "@/types/interview.types";

function mapServerCompletionReason(completionReason?: string | null, reason?: string | null): string | null {
  const raw = (completionReason ?? reason ?? "").toUpperCase();
  if (!raw) return null;
  if (raw === "TIMEOUT" || raw === "TIME_EXPIRED") return "time_up";
  if (raw === "NATURAL_COMPLETION") return "ai_closed";
  if (raw === "CANDIDATE_ENDED") return "candidate_ended";
  if (raw === "PROCTORING_VIOLATION" || raw === "TERMINATED") return "Proctoring violation";
  if (raw === "MAX_SKIPS" || raw === "ABANDONED") return "no_response_after_skips";
  return completionReason ?? reason ?? null;
}

function newClientTurnId(): string {
  try {
    return uuidv4();
  } catch {
    return `turn-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

/**
 * The restored transcript, ending on the question now being asked.
 *
 * The server's history already ends with that question in the ordinary case —
 * the candidate was cut off while thinking — so it is replaced rather than
 * appended to, or the candidate sees it twice. Where the reload landed after an
 * answer but before the reply reached them, the history ends on their answer
 * and the new question genuinely belongs on the end.
 *
 * `currentTurn` is preferred over the stored copy because it carries the coding
 * flag and is the exact text being spoken aloud.
 */
function withCurrentTurn(
  history: ConversationEntry[] | null,
  currentTurn: ConversationEntry,
): ConversationEntry[] {
  if (!history?.length) return [currentTurn];
  const lastWasQuestion = history[history.length - 1].role === "interviewer";
  return lastWasQuestion
    ? [...history.slice(0, -1), currentTurn]
    : [...history, currentTurn];
}

/**
 * How long a reviewed answer may become. It was a quarter more than was heard (or 40 characters), which is no room at
 * all when the speech service caught only the first few words: a candidate finishing their sentence was stopped
 * mid-word with nothing on screen to say why. Now double what was heard, and at least 300 characters more, with the
 * room left shown under the box. Still not room to type a long new answer, and every edit is recorded.
 */
export function reviewEditLimit(original: string): number {
  return Math.max(original.length * 2, original.length + 300);
}

export function useVoiceInterview() {
  // State
  const [state, setState] = useState<VoiceInterviewState>("pre-start");

  /**
   * The interviewer has answered in text but its voice has not started yet.
   *
   * The reply text arrives first and the spoken audio a moment later. In that gap nothing was playing, so the
   * "Start answering" button came back, and a candidate who pressed it talked over the interviewer (and cut its voice
   * off). While this is true the interviewer counts as speaking: the mic stays locked until the voice has played.
   */
  const [awaitingInterviewerAudio, setAwaitingInterviewerAudio] = useState(false);
  const awaitingAudioTimerRef = useRef<number | null>(null);
  /** Whether any voice has arrived for the turn in progress: it can come before the reply text does. */
  const audioArrivedRef = useRef(false);
  const clearAwaitingAudio = useCallback(() => {
    if (awaitingAudioTimerRef.current) {
      window.clearTimeout(awaitingAudioTimerRef.current);
      awaitingAudioTimerRef.current = null;
    }
    setAwaitingInterviewerAudio(false);
  }, []);
  /** Why the interview ended, when the server said: "ai_closed", "question_limit", or the reason text of a forced end. */
  const [endReason, setEndReason] = useState<string | null>(null);
  const [scheduleId, setScheduleId] = useState<number | null>(null);
  /**
   * The same id, readable from a callback that was built before it arrived.
   *
   * Every STOMP destination in this hook embeds the schedule id, and the id
   * only exists after `startInterview` has answered — so a callback memoised on
   * the first render captures `null` and publishes to
   * `/app/interview/null/submit-answer`, which matches no `@MessageMapping`.
   * The message is dropped without a reply, the UI waits in `processing`, and
   * the candidate is told "Response timed out" however many times they try.
   * Reading through a ref keeps the destination correct no matter when the
   * callback was created.
   */
  const scheduleIdRef = useRef<number | null>(null);
  const [interviewerName, setInterviewerName] = useState("Sarah");
  const [conversation, setConversation] = useState<ConversationEntry[]>([]);
  const conversationRef = useRef<ConversationEntry[]>(conversation);
  conversationRef.current = conversation;
  const [questionsAsked, setQuestionsAsked] = useState(0);
  const [streamingText, setStreamingText] = useState("");
  const [isWsConnected, setIsWsConnected] = useState(false);
  /**
   * Whether the interview socket has ever been up.
   *
   * The "Connection lost" banner keys off this. Without it the banner shows
   * from the moment the interview screen renders — including when the real
   * failure was the start call, which has nothing to do with the network.
   */
  const [hasEverConnected, setHasEverConnected] = useState(false);
  const [reconnectAttempts, setReconnectAttempts] = useState(0);
  const [isOnline, setIsOnline] = useState(
    () => (typeof navigator === "undefined" ? true : navigator.onLine !== false),
  );
  const [error, setError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState(false);
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [expiresAtIso, setExpiresAtIso] = useState<string | null>(null);
  const [startedAtIso, setStartedAtIso] = useState<string | null>(null);
  const [pendingAnswer, setPendingAnswer] = useState<PendingAnswerPayload | null>(null);
  const [evaluation, setEvaluation] = useState<VoiceEvaluationResult | null>(
    null,
  );
  const [currentTranscript, setCurrentTranscript] = useState("");
  const [transcriptionError, setTranscriptionError] = useState<string | null>(
    null,
  );

  // Item 14: Store last question for repeat
  const [lastQuestionText, setLastQuestionText] = useState<string | null>(null);
  /** Snapshot of the answer most recently emitted over WS until the server confirms receipt via response-complete/resume. */
  const lastSentPendingRef = useRef<{ snapshot: PendingAnswerPayload; preSendCandidateCount: number } | null>(null);
  /**
   * The spoken question, chunk by chunk, for the replay control.
   *
   * A ref rather than state: it is written on every audio frame and read only
   * when the candidate asks to hear the question again, so re-rendering the
   * interview on each chunk would cost a great deal and change nothing.
   */
  const questionAudioRef = useRef<Map<number, { audio: string; text: string }>>(new Map());

  // Coding question state
  const [isCodingQuestion, setIsCodingQuestion] = useState(false);
  const [codeContent, setCodeContent] = useState("");
  const [codeLanguage, setCodeLanguage] = useState("text");
  /**
   * What the candidate's code printed the last time they ran it.
   *
   * Lives here rather than in the page because it has to travel with the answer:
   * the Compile & Run output used to be page-local state, so the interviewer was
   * sent the source and never learned whether it worked.
   */
  const [codeOutput, setCodeOutput] = useState("");
  /** The code last sent from the notepad, put back when the interviewer asks for it to be fixed. */
  const lastSubmittedCodeRef = useRef("");
  /** Whether the question on screen is a coding task: the last code is brought back only for a follow-up to one. */
  const lastTurnWasCodingRef = useRef(false);
  /** This window's id for the interview; see VoiceStartResponse.sessionId. */
  const sessionIdRef = useRef<string | null>(null);
  /** Another window opened this interview, so this one has been closed. */
  const [sessionReplaced, setSessionReplaced] = useState(false);

  /**
   * The answer's text, shown briefly before it is sent so a speech-to-text mistake can be put right. Sent on its
   * own after a few seconds, or after a longer limit once the candidate chooses to edit, so it never sits idle.
   */
  const [review, setReview] = useState<{
    original: string;
    text: string;
    editing: boolean;
    secondsLeft: number;
  } | null>(null);
  const reviewRef = useRef(review);
  reviewRef.current = review;
  const reviewResolveRef = useRef<((text: string | null) => void) | null>(null);

  /**
   * "Please answer in English", shown prominently: while they are still speaking when the speech check hears
   * another language, and after an answer the interviewer found was not in English. Cleared when the next
   * answer starts, or when the candidate closes it.
   */
  const [languageAlert, setLanguageAlert] = useState<{ language?: string; live: boolean } | null>(null);
  /** Whether the chat already says the last answer was not in English, so it is said once per answer. */
  const languageNoteShownRef = useRef(false);
  /** The other language this answer was heard in, when the server could make no English transcript of it. */
  const unheardLanguageRef = useRef<string | null>(null);
  /** Another language was heard while this answer was being recorded, so it is not to be sent. */
  const foreignHeardRef = useRef(false);
  /** How often the open question's answer was held back for that; limited, in case an accent is mistaken. */
  const englishRetriesRef = useRef(0);
  const [fillerCount, setFillerCount] = useState(0);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // Persist in-progress coding notepad drafts so refreshing/reopening never wipes the candidate's code
  useEffect(() => {
    const id = scheduleIdRef.current;
    if (!id || state === "pre-start" || state === "completed" || state === "error") return;
    saveRecoveryState(id, {
      codeContent,
      codeLanguage,
      codeOutput,
    });
  }, [codeContent, codeLanguage, codeOutput, state]);

  // Audio hooks
  // Takes the id only; the email was being passed and silently discarded.
  // Chunks of an answer that have been dealt with (text came back, or the send failed). Submit waits for them.
  const doneChunksRef = useRef<Set<number>>(new Set());
  const chunkTextsRef = useRef<Map<number, string>>(new Map());
  const failedChunksRef = useRef<Set<number>>(new Set());
  const audioStreaming = useAudioStreaming(scheduleId, (index, ok) => {
    doneChunksRef.current.add(index);
    if (!ok) failedChunksRef.current.add(index);
  });
  const audioPlayback = useAudioPlayback();

  // Stable refs for audio playback functions (avoid recreating callbacks on every render)
  const enqueueAudioRef = useRef(audioPlayback.enqueueAudio);
  enqueueAudioRef.current = audioPlayback.enqueueAudio;
  const playBrowserTTSRef = useRef(audioPlayback.playBrowserTTS);
  playBrowserTTSRef.current = audioPlayback.playBrowserTTS;
  const resetSpokenWordsRef = useRef(audioPlayback.resetSpokenWords);
  resetSpokenWordsRef.current = audioPlayback.resetSpokenWords;

  useEffect(() => {
    if (audioPlayback.isPlaying) {
      clearAwaitingAudio();
    }
  }, [audioPlayback.isPlaying, clearAwaitingAudio]);

  // Refs for accumulated transcription
  const transcriptRef = useRef("");
  const wordTimestampsRef = useRef<WordTimestamp[]>([]);
  const streamingTextRef = useRef("");

  // Processing timeout ref — ensures UI never gets stuck in 'processing' state
  const processingTimeoutRef = useRef<number | null>(null);

  // Explicit writing requests also open the editor when a model omits or mistypes the tag.
  const detectAndCleanCodingTag = detectWrittenAnswer;

  /**
   * Publish to one of this interview's destinations.
   *
   * Deliberately takes only the action, so no caller can assemble a destination
   * with a stale or missing id, and refuses to send at all before the id is
   * known — a dropped message with a warning beats one silently addressed to
   * `null`.
   */
  const sendToInterview = useCallback(
    (action: string, body: Record<string, unknown>) => {
      const id = scheduleIdRef.current;
      if (id === null) {
        console.warn(`Ignoring "${action}" — the interview has not started yet.`);
        return;
      }
      // Every message says which window sent it, so the server can refuse one from a window that another has
      // replaced.
      interviewWsService.send(`/app/interview/${id}/${action}`, sessionIdRef.current
        ? { ...body, sessionId: sessionIdRef.current }
        : body);
    },
    [],
  );

  // Subscribe to WebSocket topics
  const setupSubscriptions = useCallback(
    (id: number) => {
      // Real-time transcription from Whisper
      interviewWsService.subscribe(
        `/topic/interview/${id}/transcription`,
        (msg: TranscriptionMessage) => {
          if (typeof msg.chunkIndex === "number") {
            doneChunksRef.current.add(msg.chunkIndex);
          }
          if (msg.foreignLanguage) {
            unheardLanguageRef.current = msg.foreignLanguage.charAt(0).toUpperCase() + msg.foreignLanguage.slice(1);
          }
          if (!msg.text) return; // A chunk with no speech: it only marks itself done.
          if (typeof msg.chunkIndex === "number") {
            // Joined in the order the audio was spoken, not the order the answers came back.
            chunkTextsRef.current.set(msg.chunkIndex, msg.text);
            transcriptRef.current = [...chunkTextsRef.current.entries()]
              .sort((a, b) => a[0] - b[0])
              .map(([, text]) => text)
              .join(" ");
          } else {
            transcriptRef.current += (transcriptRef.current ? " " : "") + msg.text;
          }
          setCurrentTranscript(transcriptRef.current);
          if (msg.words) {
            wordTimestampsRef.current.push(...msg.words);
          }
        },
      );

      // AI response tokens (streaming)
      interviewWsService.subscribe(
        `/topic/interview/${id}/ai-token`,
        (msg: AITokenMessage) => {
          // Hold word reveal until TTS starts so text never flashes in full and resets when audio arrives.
          if (!audioArrivedRef.current) {
            setAwaitingInterviewerAudio(true);
            if (awaitingAudioTimerRef.current) window.clearTimeout(awaitingAudioTimerRef.current);
            awaitingAudioTimerRef.current = window.setTimeout(() => {
              awaitingAudioTimerRef.current = null;
              setAwaitingInterviewerAudio(false);
            }, 6000);
          }

          if (msg.done) {
            const rawText = msg.fullText || streamingTextRef.current;
            streamingTextRef.current = "";
            setStreamingText("");

            // Detect and strip question type tags
            const { cleanText: fullText, isCoding } =
              detectAndCleanCodingTag(rawText);

            setIsCodingQuestion(isCoding);

            // Always reset editor when question changes
            setCodeContent("");
            setCodeOutput("");

            if (!isCoding) {
              setCodeLanguage("text");
            }

            // Item 14: Store last question for repeat
            setLastQuestionText(fullText);

            setConversation((prev) => {
              const filtered = prev.filter((e) => !e.isStreaming);
              return [
                ...filtered,
                {
                  role: "interviewer" as const,
                  content: fullText,
                  timestamp: new Date().toISOString(),
                  isCodingQuestion: isCoding,
                },
              ];
            });
          } else {
            streamingTextRef.current += msg.token;
            setStreamingText(streamingTextRef.current);

            setConversation((prev) => {
              const filtered = prev.filter((e) => !e.isStreaming);
              return [
                ...filtered,
                {
                  role: "interviewer" as const,
                  content: streamingTextRef.current,
                  timestamp: new Date().toISOString(),
                  isStreaming: true,
                },
              ];
            });
          }
        },
      );

      // TTS audio chunks, kept so the question can be replayed.
      //
      // Every chunk, not one of them. A question is spoken as several sentence
      // batches, and only chunk 0 or the last chunk used to be stored — so
      // "say it again" replayed a fragment of the question rather than the
      // question. Keyed by index because replaying them out of order would be
      // worse than not replaying at all.
      interviewWsService.subscribe(
        `/topic/interview/${id}/tts-audio`,
        (msg: TTSAudioMessage) => {
          if (msg.chunkIndex === 0) {
            questionAudioRef.current.clear();
          }
          if (msg.audio) {
            questionAudioRef.current.set(msg.chunkIndex, {
              audio: msg.audio,
              text: msg.text ?? "",
            });
          }
          audioArrivedRef.current = true;
          clearAwaitingAudio();
          enqueueAudioRef.current(msg.audio, msg.text, msg.isLast);
        },
      );

      // TTS fallback (browser TTS)
      interviewWsService.subscribe(
        `/topic/interview/${id}/tts-fallback`,
        (msg: TTSFallbackMessage) => {
          audioArrivedRef.current = true;
          clearAwaitingAudio();
          playBrowserTTSRef.current(msg.text);
        },
      );

      // Filler messages
      interviewWsService.subscribe(
        `/topic/interview/${id}/filler`,
        (msg: FillerMessage) => {
          setFillerCount((c) => c + 1);
          setConversation((prev) => [
            ...prev,
            {
              role: "filler" as const,
              content: msg.text,
              timestamp: new Date().toISOString(),
            },
          ]);
        },
      );

      // // Response complete
      // interviewWsService.subscribe(
      //   "response-complete",
      //   (msg: ResponseCompleteMessage) => {
      //     // Clear processing timeout — response arrived
      //     if (processingTimeoutRef.current) {
      //       clearTimeout(processingTimeoutRef.current);
      //       processingTimeoutRef.current = null;
      //     }

      //     if (msg.error) {
      //       setState("active");
      //       setError(
      //         "Something went wrong processing your answer. Please try again.",
      //       );
      //       return;
      //     }

      //     setQuestionsAsked(msg.questionsAsked);

      //     if (msg.isComplete || msg.terminated) {
      //       setState("completed");
      //     } else {
      //       setState("active");
      //     }
      //   },
      // );

      // The interview was opened in another window. This one stops at once: the mic, the voice and any answer
      // in flight, and the page shows why. The newer window carries on with the same interview.
      interviewWsService.subscribe(
        `/topic/interview/${id}/session-replaced`,
        (msg: { sessionId?: string }) => {
          if (!msg.sessionId || !sessionIdRef.current || msg.sessionId === sessionIdRef.current) return;
          stopAsReplacedRef.current();
        },
      );

      // The answer just sent was spoken in another language. It is not scored, and the candidate is told so at once
      // rather than finding out from the result.
      interviewWsService.subscribe(
        `/topic/interview/${id}/language-warning`,
        (msg: { language?: string; live?: boolean; source?: string }) => {
          const language = msg.language
            ? msg.language.charAt(0).toUpperCase() + msg.language.slice(1)
            : undefined;
          // A live hint with no language named is the unconfirmed "a word of another language" check, which fires on
          // accented English: it is not shown, or an English answer read correctly on screen came with a warning.
          if (msg.live && !language) return;
          setLanguageAlert({ language, live: !!msg.live });
          // Heard while they are still answering: the banner is enough, and they can switch now. The answer is not
          // held back here; the server decides from the whole answer whether it was really in another language.
          if (msg.live) return;
          languageNoteShownRef.current = true;
          setConversation((prev) => [
            ...prev,
            {
              role: "system",
              content: STRINGS.englishOnly.after,
              timestamp: new Date().toISOString(),
            },
          ]);
        },
      );

      // In useVoiceInterview.ts - response-complete subscription
      interviewWsService.subscribe(
        `/topic/interview/${id}/response-complete`,
        (msg: ResponseCompleteMessage) => {
          if (processingTimeoutRef.current) {
            clearTimeout(processingTimeoutRef.current);
            processingTimeoutRef.current = null;
          }

          if (msg.error) {
            if (lastSentPendingRef.current) {
              const failedTurn = lastSentPendingRef.current.snapshot;
              lastSentPendingRef.current = null;
              setPendingAnswer(failedTurn);
              saveRecoveryState(scheduleIdRef.current, { pendingAnswer: failedTurn });
            }
            setState((prev) => (prev === "completed" ? prev : "active"));
            setError(
              "Something went wrong processing your answer. Your answer is saved — please retry.",
            );
            return;
          }

          // Server confirmed and processed this turn; clear unconfirmed local backup.
          lastSentPendingRef.current = null;
          setPendingAnswer(null);
          saveRecoveryState(scheduleIdRef.current, { pendingAnswer: null });

          if (msg.response) {
            const responseText = msg.response;
            // 1. Handle retry message (language warning)
            if (responseText.startsWith("RETRY:")) {
              const retryMessage = responseText.replace("RETRY:", "").trim();
              setLanguageAlert({ live: false });
              // The answer was not accepted, so its bubble is taken off: it showed an English version of speech that
              // was not English.
              setConversation((prev) => [
                ...(prev[prev.length - 1]?.role === "candidate" ? prev.slice(0, -1) : prev),
                {
                  role: "system",
                  content: retryMessage,
                  timestamp: new Date().toISOString(),
                },
              ]);
              // Stay in active state – same question remains. The answer was not accepted, so the next one gets its
              // "Record again" like any first answer; it stayed off after the one already used on this question.
              rerecordUsedRef.current = false;
              setCanRerecord(true);
              setState("active");
              return;
            }

            englishRetriesRef.current = 0;
            // A new turn from the interviewer: "Record again" is open once more. It stayed off for the rest of the
            // interview after it was used on a question that was then skipped, retried or replaced.
            rerecordUsedRef.current = false;
            setCanRerecord(true);
            // 2. The interviewer's turn.
            //
            // Whether the interview is over is decided by msg.isComplete
            // below, never by the shape of this text. It used to be inferred
            // from the absence of a "FEEDBACK:" prefix, which was true of the
            // old fixed-question protocol and became true of every reply once
            // questions were generated — so the interview "completed" the
            // moment the candidate answered the first question.
            // The code just sent answered a different question. Said on screen as well as by the interviewer, so
            // the candidate does not leave believing it counted.
            if (msg.codeMismatch) {
              setConversation((prev) => [
                ...prev,
                {
                  role: "system",
                  content:
                    "The code you submitted solves a different problem from the question asked, so it did not earn marks for this question.",
                  timestamp: new Date().toISOString(),
                },
              ]);
            }
            // The answer just given was not in English. Carried on the interviewer's reply itself, so the alert
            // shows with it every time rather than depending on a separate message arriving.
            if (msg.notEnglish) {
              setLanguageAlert((prev) => ({ language: prev?.language, live: false }));
              if (!languageNoteShownRef.current) {
                languageNoteShownRef.current = true;
                setConversation((prev) => [
                  ...prev,
                  {
                    role: "system",
                    content:
                      STRINGS.englishOnly.after,
                    timestamp: new Date().toISOString(),
                  },
                ]);
              }
            }
            const { cleanText, isCoding } = detectAndCleanCodingTag(responseText);

            setIsCodingQuestion(isCoding);
            // Cleared for every new question, coding or not. Left in place after a
            // non-coding one, the last problem's code and output were attached
            // to each later spoken answer. The output goes with the editor, or
            // it would be submitted as evidence for the next problem.
            //
            // The exception is the interviewer asking for the same code to be
            // fixed (a follow-up or a re-ask with the notepad): the candidate's
            // last attempt goes back in, as it would on a whiteboard, rather than
            // making them type it all again.
            // Only on the same coding task: the question before was a coding one too, and this is not a new question.
            // Code written for one problem appeared under the next problem when the turn was marked a follow-up.
            const fixingLastCode =
              isCoding &&
              lastTurnWasCodingRef.current &&
              (msg.turnKind === "FOLLOW_UP" || msg.turnKind === "REPHRASE") &&
              !!lastSubmittedCodeRef.current;
            setCodeContent(fixingLastCode ? lastSubmittedCodeRef.current : "");
            if (!fixingLastCode) lastSubmittedCodeRef.current = "";
            lastTurnWasCodingRef.current = isCoding;
            setCodeOutput("");
            setLastQuestionText(cleanText);
            // The previous question's audio must not outlive it: a turn that is
            // never spoken (a code-explanation question skips TTS) would
            // otherwise leave "say it again" replaying the question before it.
            questionAudioRef.current.clear();

            setConversation((prev) => [
              ...prev,
              {
                role: "interviewer",
                content: cleanText,
                timestamp: new Date().toISOString(),
                isCodingQuestion: isCoding,
              },
            ]);
          }

          setQuestionsAsked(msg.questionsAsked);

          // The reply is on screen; its voice follows. Keep the mic locked and hold full-text reveal
          // until audio starts playing, unless audio arrived first or the interview was forcibly terminated.
          if (msg.response && !msg.terminated && !audioArrivedRef.current) {
            setAwaitingInterviewerAudio(true);
            if (awaitingAudioTimerRef.current) window.clearTimeout(awaitingAudioTimerRef.current);
            awaitingAudioTimerRef.current = window.setTimeout(() => {
              awaitingAudioTimerRef.current = null;
              setAwaitingInterviewerAudio(false);
            }, 6000);
          }

          if (msg.isComplete || msg.terminated) {
            setEndReason((prev) => prev ?? (msg.reason ? String(msg.reason) : msg.terminated ? "terminated" : "ai_closed"));
            setState("completed");
          } else {
            setState((prev) => (prev === "completed" ? prev : "active"));
          }
        },
      );

      // Transcription errors
      interviewWsService.subscribe(
        `/topic/interview/${id}/transcription-error`,
        (msg: { error: string }) => {
          console.error("Transcription error:", msg.error);
          // The server refuses an answer to an interview that is already over, and said so only here, so the page
          // sat on "Processing your answer…" for good. That refusal means the interview ended: show it ended.
          if (/not active/i.test(msg.error ?? "")) {
            if (processingTimeoutRef.current) {
              window.clearTimeout(processingTimeoutRef.current);
              processingTimeoutRef.current = null;
            }
            setState("completed");
            return;
          }
          setTranscriptionError(msg.error);
          setTimeout(() => setTranscriptionError(null), 5000);
        },
      );
    },
    [detectAndCleanCodingTag],
  );

  // Start interview
  /**
   * The transcript the server has for this interview, or null if it cannot be
   * read.
   *
   * <p>Null rather than throwing: a resumed interview with no history on screen
   * is a poor experience, but an interview that refuses to restart because a
   * history fetch failed is a lost one. The candidate carries on either way.</p>
   */
  const loadResumeSnapshot = useCallback(
    async (id: number): Promise<{ data: ResumeResponse; entries: ConversationEntry[] } | null> => {
      try {
        const { data } = await aiService.resumeVoiceInterview(id);
        if (!data) return null;
        const entries: ConversationEntry[] = (data.conversationHistory ?? []).map((entry) => {
          const parsed = detectAndCleanCodingTag(entry.content);
          return {
            role:
              entry.role === "candidate"
                ? "candidate"
                : entry.role === "system"
                  ? "system"
                  : "interviewer",
            content: parsed.cleanText,
            timestamp: entry.timestamp,
            isCodingQuestion: parsed.isCoding || Boolean(entry.codeContent),
            codeContent: entry.codeContent,
            codeLanguage: entry.codeLanguage,
            codeOutput: entry.codeOutput,
          };
        });
        return { data, entries };
      } catch (err) {
        console.warn("Could not load the earlier transcript", err);
        return null;
      }
    },
    [detectAndCleanCodingTag],
  );

  const startInterview = useCallback(
    async (request: StartInterviewRequest) => {
      try {
        setState("starting");
        setError(null);
        setFatalError(false);

        // This tab's own session id, kept across a reload of the tab: the server runs the interview in one tab at a
        // time and refuses a start from another while this one holds it.
        const tabSessionId = request.scheduleId != null ? examTabSessionId("interview", request.scheduleId) : undefined;
        const { data: response } = await aiService.startVoiceInterview({ ...request, sessionId: tabSessionId });
        setScheduleId(response.scheduleId);
        scheduleIdRef.current = response.scheduleId;
        sessionIdRef.current = response.sessionId ?? null;
        aiService.setVoiceSessionId(response.sessionId ?? null);
        setInterviewerName(response.interviewerName);

        const clockOffset = computeServerClockOffsetMs(response.serverTime);
        setServerClockOffsetMs(clockOffset);
        setStartedAtIso(response.startedAt ?? null);
        setExpiresAtIso(response.expiresAt ?? null);
        saveRecoveryState(
          response.scheduleId,
          {
            startedAtIso: response.startedAt,
            expiresAtIso: response.expiresAt,
            serverClockOffsetMs: clockOffset,
          },
          request.email,
        );

        // Detect and strip question type tags from first question
        const { cleanText: firstQuestion, isCoding } = detectAndCleanCodingTag(
          response.firstQuestion,
        );
        setIsCodingQuestion(isCoding);

        const saved = loadRecoveryState(response.scheduleId, request.email);
        if (response.resumed && saved) {
          setCodeContent(saved.codeContent ?? "");
          setCodeLanguage(saved.codeLanguage ?? "text");
          setCodeOutput(saved.codeOutput ?? "");
          setPendingAnswer(saved.pendingAnswer ?? null);
        } else {
          setCodeContent("");
          setCodeOutput("");
          setPendingAnswer(null);
          saveRecoveryState(response.scheduleId, { pendingAnswer: null, codeContent: "", codeOutput: "" }, request.email);
        }
        lastSubmittedCodeRef.current = "";
        lastTurnWasCodingRef.current = isCoding;

        // Item 14: Store first question for repeat
        setLastQuestionText(firstQuestion);
        questionAudioRef.current.clear();
        if (response.firstQuestionAudio) {
          questionAudioRef.current.set(0, {
            audio: response.firstQuestionAudio,
            text: firstQuestion,
          });
        }

        const currentTurn: ConversationEntry = {
          role: "interviewer",
          content: firstQuestion,
          timestamp: new Date().toISOString(),
          isCodingQuestion: isCoding,
        };

        if (response.resumed) {
          const snapshot = await loadResumeSnapshot(response.scheduleId);
          if (snapshot && !snapshot.data.hasActiveSession) {
            const mapped = mapServerCompletionReason(snapshot.data.completionReason, snapshot.data.reason);
            if (mapped) setEndReason((prev) => prev ?? mapped);
            setState("completed");
            return {
              resumed: true,
              expiresAt: response.expiresAt,
              startedAt: response.startedAt,
              serverTime: response.serverTime,
              completed: true,
            };
          }
          const history = snapshot?.entries ?? null;
          setConversation(withCurrentTurn(history, currentTurn));
          setQuestionsAsked(response.questionsAsked ?? snapshot?.data.currentQuestionIndex ?? 0);
        } else {
          setConversation([currentTurn]);
          setQuestionsAsked(0);
        }

        interviewWsService.disconnect();
        interviewWsService.connect({
          scheduleId: response.scheduleId,
          email: request.email,
          mobileToken: request.mobileToken || undefined,

          onConnect: () => {
            setIsWsConnected(true);
            setHasEverConnected(true);
            setReconnectAttempts(0);
            setupSubscriptions(response.scheduleId);
          },
          onDisconnect: () => {
            setIsWsConnected(false);
          },
          onReconnectAttempt: setReconnectAttempts,
        });

        // Play first question audio
        resetSpokenWordsRef.current();
        if (response.firstQuestionAudio) {
          audioArrivedRef.current = true;
          setAwaitingInterviewerAudio(true);
          if (awaitingAudioTimerRef.current) window.clearTimeout(awaitingAudioTimerRef.current);
          awaitingAudioTimerRef.current = window.setTimeout(() => {
            awaitingAudioTimerRef.current = null;
            setAwaitingInterviewerAudio(false);
          }, 2000);
          enqueueAudioRef.current(
            response.firstQuestionAudio,
            firstQuestion,
            true,
          );
        } else {
          playBrowserTTSRef.current(firstQuestion);
        }

        setState("active");
        return {
          resumed: !!response.resumed,
          expiresAt: response.expiresAt,
          startedAt: response.startedAt,
          serverTime: response.serverTime,
          completed: false,
        };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } catch (err: any) {
        console.error("Failed to start interview:", err);
        const status = err?.response?.status as number | undefined;
        const message = err?.response?.data?.message || err?.message || "Failed to start interview";
        setFatalError(isFatalInterviewError(status, message));
        setError(message);
        setState("error");
        return null;
      }
    },
    [setupSubscriptions, loadResumeSnapshot, detectAndCleanCodingTag],
  );

  // Start answering (recording) — interrupts any active AI audio immediately so candidate and interviewer never overlap.
  const startAnswering = useCallback(async (allowInterrupt = false) => {
    const wasSpeaking = audioPlayback.isPlaying || awaitingInterviewerAudio || audioPlayback.awaitingMoreChunks;
    if (wasSpeaking && !allowInterrupt) return;
    if (wasSpeaking) {
      audioPlayback.stopPlayback();
      clearAwaitingAudio();
      sendToInterview("interrupt", { reason: "candidate_started_answering" });
    }
    setLanguageAlert(null);
    languageNoteShownRef.current = false;
    unheardLanguageRef.current = null;
    foreignHeardRef.current = false;
    transcriptRef.current = "";
    wordTimestampsRef.current = [];
    doneChunksRef.current = new Set();
    failedChunksRef.current = new Set();
    chunkTextsRef.current = new Map();
    setCurrentTranscript("");

    await audioStreaming.startRecording();
    setState("answering");
  }, [audioStreaming, audioPlayback, awaitingInterviewerAudio, clearAwaitingAudio, sendToInterview]);

  /**
   * Notices an interview that ended without the page being told.
   *
   * The end is announced over the live connection, once. When the AI closed the interview, or the time ran out,
   * and that message was missed, the phone (which asks the server) showed "thank you" while this page stayed on
   * "Processing…" for ever, and pressing submit changed nothing. So while the interview is running the page also
   * asks the server every few seconds whether it is still going.
   */
  useEffect(() => {
    if (state !== "active" && state !== "answering" && state !== "processing") return;
    let cancelled = false;
    const check = async () => {
      const id = scheduleIdRef.current;
      if (id === null) return;
      try {
        const { data } = await aiService.getVoiceStatus(id);
        if (!cancelled && String(data?.status ?? "").toUpperCase() === "COMPLETED") {
          if (processingTimeoutRef.current) {
            window.clearTimeout(processingTimeoutRef.current);
            processingTimeoutRef.current = null;
          }
          const mapped = mapServerCompletionReason(data?.completionReason, null);
          if (mapped) setEndReason((prev) => prev ?? mapped);
          setState("completed");
        }
      } catch {
        // Not reachable this time; the next check asks again.
      }
    };
    const timer = window.setInterval(check, 10_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [state]);

  /**
   * This window no longer runs the interview: it was opened in another window, which now holds it. Everything here
   * stops at once (the mic, the voice and any answer waiting to be sent) and the page says why.
   */
  const stopAsReplacedRef = useRef<() => void>(() => undefined);
  stopAsReplacedRef.current = () => {
    sessionIdRef.current = null;
    aiService.setVoiceSessionId(null);
    if (processingTimeoutRef.current) {
      clearTimeout(processingTimeoutRef.current);
      processingTimeoutRef.current = null;
    }
    void audioStreaming.stopRecording();
    audioPlayback.stopPlayback();
    reviewResolveRef.current?.(null);
    reviewResolveRef.current = null;
    setReview(null);
    setSessionReplaced(true);
  };

  // Keeps this tab's hold on the interview while it runs, so it cannot be opened in a second browser or tab at the
  // same time, and gives it back when the page closes. A refusal means another tab has it: this one stops.
  const lockActive = state !== "pre-start" && state !== "starting" && state !== "completed" && !sessionReplaced;
  useEffect(() => {
    const id = scheduleIdRef.current;
    const sessionId = sessionIdRef.current;
    if (!lockActive || id === null || !sessionId) return;
    let stopped = false;
    const beat = async () => {
      const current = sessionIdRef.current;
      if (!current) return;
      const { result } = await examHeartbeat("interview", id, current);
      if (!stopped && result === "blocked") stopAsReplacedRef.current();
    };
    const timer = window.setInterval(() => void beat(), 15_000);
    const onPageHide = () => releaseExamSession("interview", id, sessionId);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [lockActive]);

  // Given back when the interview ends, so it does not hold for the rest of the lease.
  useEffect(() => {
    if (state !== "completed") return;
    const id = scheduleIdRef.current;
    const sessionId = sessionIdRef.current;
    if (id !== null && sessionId) releaseExamSession("interview", id, sessionId);
  }, [state]);

  /** Waits for the live connection, which reconnects by itself, for up to `ms`. */
  const waitForConnection = useCallback(async (ms: number): Promise<boolean> => {
    const deadline = Date.now() + ms;
    while (!interviewWsService.connected) {
      if (Date.now() >= deadline) return false;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    return true;
  }, []);

  /**
   * The interviewer's reply never arrived. Ask the server what it has before telling the candidate to repeat
   * themselves: the answer may have been received and the reply produced, with only the message lost on the way.
   * If the server has moved on, show where it got to; if not, say so and let them answer again.
   */
  const recoverLostReply = useCallback(async () => {
    const id = scheduleIdRef.current;
    const unconfirmed = lastSentPendingRef.current;
    if (id !== null) {
      try {
        const { data } = await aiService.resumeVoiceInterview(id);
        const history = data?.conversationHistory ?? [];
        const serverEntries: ConversationEntry[] = history.map((entry) => {
          const parsed = detectAndCleanCodingTag(entry.content);
          return {
            role:
              entry.role === "candidate"
                ? "candidate"
                : entry.role === "system"
                  ? "system"
                  : "interviewer",
            content: parsed.cleanText,
            timestamp: entry.timestamp ?? new Date().toISOString(),
            isCodingQuestion: parsed.isCoding || Boolean(entry.codeContent),
            codeContent: entry.codeContent,
            codeLanguage: entry.codeLanguage,
            codeOutput: entry.codeOutput,
          };
        });
        if (data && !data.hasActiveSession) {
          // Nothing running on the server: the interview ended while the reply was on its way.
          lastSentPendingRef.current = null;
          setPendingAnswer(null);
          saveRecoveryState(id, { pendingAnswer: null });
          if (serverEntries.length > 0) setConversation(serverEntries);
          const mapped = mapServerCompletionReason(data.completionReason, data.reason);
          if (mapped) setEndReason((prev) => prev ?? mapped);
          setState("completed");
          return;
        }
        if (data?.hasActiveSession) {
          const serverCandidateCount = serverEntries.filter((e) => e.role === "candidate").length;
          if (unconfirmed && serverCandidateCount <= unconfirmed.preSendCandidateCount) {
            // Server never received this turn: restore exact server history (dropping the unconfirmed local bubble)
            // and keep the answer saved locally so the candidate can retry once connected without duplicates.
            lastSentPendingRef.current = null;
            if (serverEntries.length > 0) setConversation(serverEntries);
            setPendingAnswer(unconfirmed.snapshot);
            saveRecoveryState(id, { pendingAnswer: unconfirmed.snapshot });
            setError("Your answer could not reach the server. Your answer is saved — tap Retry Send to continue.");
            rerecordUsedRef.current = false;
            setCanRerecord(true);
            setState("active");
            return;
          }

          lastSentPendingRef.current = null;
          setPendingAnswer(null);
          saveRecoveryState(id, { pendingAnswer: null });
          if (serverEntries.length > 0) {
            setConversation(serverEntries);
            const lastInterviewer = [...serverEntries].reverse().find((e) => e.role === "interviewer");
            if (lastInterviewer) {
              setIsCodingQuestion(Boolean(lastInterviewer.isCodingQuestion));
              setLastQuestionText(lastInterviewer.content);
            }
          }
          if (typeof data.currentQuestionIndex === "number") {
            setQuestionsAsked(data.currentQuestionIndex);
          }
          questionAudioRef.current.clear();
          setError(null);
          setState("active");
          return;
        }
      } catch (err) {
        console.warn("Could not ask the server what happened to the reply", err);
      }
    }
    if (unconfirmed) {
      lastSentPendingRef.current = null;
      setPendingAnswer(unconfirmed.snapshot);
      saveRecoveryState(id, { pendingAnswer: unconfirmed.snapshot });
      setError("Connection timed out while sending your answer. Your answer is saved — tap Retry Send once connected.");
    } else {
      setError("Response timed out. Please try answering again.");
    }
    // Back to answering the same question: a fresh chance to record again.
    rerecordUsedRef.current = false;
    setCanRerecord(true);
    setState("active");
  }, [detectAndCleanCodingTag]);

  /**
   * An answer is being submitted: from the first press until it has been sent, or has failed and the candidate is
   * back to answering.
   *
   * <p>The state only becomes "processing" after the last audio is flushed and transcribed, which can take many
   * seconds, and until then the submit button was still live. Each extra press ran the whole submission again and
   * sent the same answer more than once, so a candidate who felt nothing had happened and pressed again got
   * duplicates. The ref blocks a second call at once; the state lets the page disable the buttons.</p>
   */
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  /** Shows the answer's text for review, and resolves with the text to send, or null if it was abandoned. */
  const reviewAnswer = useCallback((text: string) => {
    return new Promise<string | null>((resolve) => {
      reviewResolveRef.current = resolve;
      setReview({ original: text, text, editing: false, secondsLeft: APP_CONFIG.INTERVIEW_REVIEW_SECONDS });
      setState("reviewing");
    });
  }, []);

  /** Ends the review and sends. An emptied text falls back to what was heard: an answer is never sent blank. */
  const finishReview = useCallback(() => {
    const current = reviewRef.current;
    const resolve = reviewResolveRef.current;
    if (!current || !resolve) return;
    reviewResolveRef.current = null;
    setReview(null);
    resolve(current.text.trim() ? current.text : current.original);
  }, []);

  /**
   * Whether this question's answer has already been recorded again once. A transcript that is plainly not what the
   * candidate said (the microphone caught someone else, or the speech service misheard all of it) cannot be fixed by
   * editing, so they may discard it and answer again, once per question. Reset when an answer is sent.
   */
  const rerecordUsedRef = useRef(false);
  const rerecordRequestedRef = useRef(false);
  const [canRerecord, setCanRerecord] = useState(true);

  /** Discards the answer under review and goes back to answering, once per question. */
  const rerecordReview = useCallback(() => {
    const resolve = reviewResolveRef.current;
    if (!resolve || rerecordUsedRef.current) return;
    rerecordUsedRef.current = true;
    rerecordRequestedRef.current = true;
    setCanRerecord(false);
    reviewResolveRef.current = null;
    setReview(null);
    resolve(null);
  }, []);

  /** Opens the text for editing: the short countdown stops and the editing limit starts. */
  const editReview = useCallback(() => {
    setReview((prev) =>
      prev && !prev.editing
        ? { ...prev, editing: true, secondsLeft: APP_CONFIG.INTERVIEW_REVIEW_EDIT_SECONDS }
        : prev,
    );
  }, []);

  /**
   * Changes the text, up to {@link reviewEditLimit}: room to fix words and finish a sentence the speech service cut
   * off, not to type a whole new answer in place of the spoken one. Every edit is recorded for the reviewer.
   */
  const setReviewText = useCallback((text: string) => {
    setReview((prev) => {
      if (!prev) return prev;
      return { ...prev, text: text.slice(0, reviewEditLimit(prev.original)) };
    });
  }, []);

  // The countdown, for both the short look and the editing limit. It always ends in a send.
  const reviewActive = review !== null;
  useEffect(() => {
    if (!reviewActive) return;
    const id = window.setInterval(() => {
      setReview((prev) => (prev ? { ...prev, secondsLeft: Math.max(0, prev.secondsLeft - 1) } : prev));
    }, 1000);
    return () => window.clearInterval(id);
  }, [reviewActive]);
  useEffect(() => {
    if (review && review.secondsLeft === 0) finishReview();
  }, [review, finishReview]);

  // Leaving the page with an answer under review abandons it rather than leaving a promise waiting.
  useEffect(() => {
    return () => {
      reviewResolveRef.current?.(null);
      reviewResolveRef.current = null;
    };
  }, []);

  // Submit answer — stops recording, waits for final transcription, then sends
  const performSubmit = useCallback(
    async (manualTranscript?: string, pendingOverride?: PendingAnswerPayload) => {
      if (!pendingOverride) {
        await audioStreaming.stopRecording();
      }

      if (!manualTranscript && !pendingOverride) {
        const sent = audioStreaming.getSentChunkCount();
        await new Promise<void>((resolve) => {
          let elapsed = 0;
          const interval = setInterval(() => {
            elapsed += 200;
            if (doneChunksRef.current.size >= sent || elapsed >= 45_000) {
              clearInterval(interval);
              resolve();
            }
          }, 200);
        });
      }

      let transcript = pendingOverride ? pendingOverride.transcript : (manualTranscript || transcriptRef.current);
      const activeCodeContent = pendingOverride ? (pendingOverride.codeContent ?? "") : codeContent;
      const activeCodeLanguage = pendingOverride ? (pendingOverride.codeLanguage ?? codeLanguage) : codeLanguage;
      const activeCodeOutput = pendingOverride ? (pendingOverride.codeOutput ?? "") : codeOutput;
      const activeWordTimestamps = pendingOverride ? pendingOverride.wordTimestamps : wordTimestampsRef.current;

      if (!manualTranscript && !pendingOverride && foreignHeardRef.current && englishRetriesRef.current < 2) {
        englishRetriesRef.current += 1;
        foreignHeardRef.current = false;
        transcriptRef.current = "";
        wordTimestampsRef.current = [];
        chunkTextsRef.current = new Map();
        setCurrentTranscript("");
        setLanguageAlert({ live: false });
        setConversation((prev) => [
          ...prev,
          { role: "system", content: STRINGS.englishOnly.notSent, timestamp: new Date().toISOString() },
        ]);
        setState("active");
        return;
      }

      if (!transcript.trim() && !activeCodeContent.trim() && failedChunksRef.current.size > 0) {
        setConversation((prev) => [
          ...prev,
          {
            role: "system",
            content:
              "Your answer was recorded but could not be sent to the server. Check your connection, then press the mic and answer again.",
            timestamp: new Date().toISOString(),
          },
        ]);
        setError("Your answer could not be sent. Please try again.");
        setState("active");
        return;
      }
      if (!transcript.trim() && !activeCodeContent.trim() && unheardLanguageRef.current) {
        const language = unheardLanguageRef.current;
        setLanguageAlert({ language, live: false });
        setConversation((prev) => [
          ...prev,
          { role: "system", content: STRINGS.englishOnly.notSent, timestamp: new Date().toISOString() },
        ]);
        setState("active");
        return;
      }
      if (!transcript.trim() && !activeCodeContent.trim()) {
        setConversation((prev) => [
          ...prev,
          {
            role: "system",
            content:
              "Sorry, we could not hear your answer. Please check your microphone, then press the mic and answer again.",
            timestamp: new Date().toISOString(),
          },
        ]);
        setError("Your answer was not recorded. Please try again.");
        setState("active");
        return;
      }

      if (transcript.trim() && !manualTranscript && !pendingOverride) {
        const reviewed = await reviewAnswer(transcript);
        if (reviewed === null) {
          if (rerecordRequestedRef.current) {
            rerecordRequestedRef.current = false;
            sendToInterview("proctoring-event", {
              type: "answer_rerecorded",
              details: `Answer discarded and recorded again. Heard: "${transcript.trim().slice(0, 400)}"`,
            });
            transcriptRef.current = "";
            wordTimestampsRef.current = [];
            chunkTextsRef.current = new Map();
            setCurrentTranscript("");
            setConversation((prev) => [
              ...prev,
              {
                role: "system",
                content: "No problem, that answer was not sent. Please press the mic and answer the question again.",
                timestamp: new Date().toISOString(),
              },
            ]);
            setState("active");
          }
          return;
        }
        if (reviewed.trim() !== transcript.trim()) {
          sendToInterview("proctoring-event", {
            type: "transcript_edited",
            details: `Answer text edited before sending. Heard: "${transcript.trim().slice(0, 400)}" Sent: "${reviewed
              .trim()
              .slice(0, 400)}"`,
          });
        }
        transcript = reviewed;
        setState("processing");
      }

      const submittedCode = pendingOverride ? (pendingOverride.codeContent ?? "") : isCodingQuestion ? activeCodeContent : "";
      const submittedLanguage = activeCodeLanguage;
      const submittedOutput = pendingOverride ? (pendingOverride.codeOutput ?? "") : isCodingQuestion ? activeCodeOutput : "";
      const clientTurnId = pendingOverride?.clientTurnId ?? newClientTurnId();

      const pendingSnapshot: PendingAnswerPayload = {
        clientTurnId,
        transcript,
        wordTimestamps: activeWordTimestamps,
        codeContent: submittedCode || undefined,
        codeLanguage: submittedCode ? submittedLanguage : undefined,
        codeOutput: submittedCode && submittedOutput.trim() ? submittedOutput : undefined,
        createdAtMs: pendingOverride?.createdAtMs ?? Date.now(),
      };

      // Persist before checking WS connection so a network drop never discards the captured answer
      if (!(await waitForConnection(12_000))) {
        setPendingAnswer(pendingSnapshot);
        saveRecoveryState(scheduleIdRef.current, { pendingAnswer: pendingSnapshot });
        setError("Connection lost before your answer could be sent. Your answer is saved — tap Retry Send once connected.");
        setState("active");
        return;
      }

      if (submittedCode.trim()) lastSubmittedCodeRef.current = submittedCode;

      const preSendCandidateCount = conversationRef.current.filter((entry) => entry.role === "candidate").length;
      saveRecoveryState(scheduleIdRef.current, { pendingAnswer: pendingSnapshot });
      lastSentPendingRef.current = { snapshot: pendingSnapshot, preSendCandidateCount };

      setConversation((prev) => [
        ...prev,
        {
          role: "candidate",
          content: transcript.trim() || "(Submitted code without a spoken explanation)",
          timestamp: new Date().toISOString(),
          codeContent: submittedCode || undefined,
          codeLanguage: submittedCode ? submittedLanguage : undefined,
          codeOutput: submittedCode ? submittedOutput || undefined : undefined,
        },
      ]);

      // Send via WebSocket — include clientTurnId for server idempotency and code if present
      const payload: Record<string, unknown> = {
        transcript,
        wordTimestamps: activeWordTimestamps,
        clientTurnId,
      };
      if (submittedCode) {
        payload.codeContent = submittedCode;
        payload.codeLanguage = submittedLanguage;
        if (submittedOutput.trim()) {
          payload.codeOutput = submittedOutput;
        }
      }
      sendToInterview("submit-answer", payload);

      // Hide pending banner while processing; localStorage keeps the snapshot until response-complete confirms delivery.
      setPendingAnswer(null);
      rerecordUsedRef.current = false;
      setCanRerecord(true);

      transcriptRef.current = "";
      wordTimestampsRef.current = [];
      chunkTextsRef.current = new Map();
      doneChunksRef.current = new Set();
      failedChunksRef.current = new Set();
      audioStreaming.resetChunkCounters();
      setCurrentTranscript("");

      audioArrivedRef.current = false;
      clearAwaitingAudio();
      resetSpokenWordsRef.current();
      setError(null);
      setState("processing");

      // Start safety timeout — if response-complete never arrives, recover the UI
      processingTimeoutRef.current = window.setTimeout(() => {
        console.error("Processing timeout — no response-complete received");
        processingTimeoutRef.current = null;
        void recoverLostReply();
      }, APP_CONFIG.INTERVIEW_PROCESSING_TIMEOUT_MS);
    },
    [audioStreaming, codeContent, codeLanguage, codeOutput, isCodingQuestion, sendToInterview, waitForConnection, recoverLostReply, reviewAnswer, clearAwaitingAudio],
  );

  // Read inside submitAnswer without making it change on every audio frame.
  const stateRef = useRef(state);
  stateRef.current = state;
  const interviewerSpeakingRef = useRef(false);
  interviewerSpeakingRef.current =
    audioPlayback.isPlaying || audioPlayback.awaitingMoreChunks || awaitingInterviewerAudio;

  const submitAnswer = useCallback(
    async (manualTranscript?: string, pendingOverride?: PendingAnswerPayload) => {
      if (submittingRef.current) return;
      // Nothing is sent while the interviewer is still asking: sending cut its question off and started the next
      // reply. A resend of an answer already given (pendingOverride) is not an answer to the question in progress.
      if (!pendingOverride && !manualTranscript && stateRef.current !== "answering" && interviewerSpeakingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);
      try {
        await performSubmit(manualTranscript, pendingOverride);
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [performSubmit],
  );

  const retryPendingAnswer = useCallback(async () => {
    const saved = pendingAnswer ?? loadRecoveryState(scheduleIdRef.current)?.pendingAnswer ?? null;
    if (!saved) return;
    await submitAnswer(undefined, saved);
  }, [pendingAnswer, submitAnswer]);

  const clearPendingAnswer = useCallback(() => {
    lastSentPendingRef.current = null;
    setPendingAnswer(null);
    saveRecoveryState(scheduleIdRef.current, { pendingAnswer: null });
  }, []);

  // Skip question — sends a skipped answer bypassing the empty-transcript guard
  const skipQuestion = useCallback(() => {
    setIsCodingQuestion(false);
    setCodeContent("");
    setCodeOutput("");
    lastSentPendingRef.current = null;
    setPendingAnswer(null);
    saveRecoveryState(scheduleIdRef.current, { pendingAnswer: null });

    setConversation((prev) => [
      ...prev,
      {
        role: "candidate",
        content: "[No response - skipped]",
        timestamp: new Date().toISOString(),
      },
    ]);

    // Send only the answer (empty) with skip flag and clientTurnId for dedup
    sendToInterview("submit-answer", {
      transcript: "",
      wordTimestamps: [],
      skipped: true,
      clientTurnId: newClientTurnId(),
    });

    rerecordUsedRef.current = false;
    setCanRerecord(true);
    audioArrivedRef.current = false;
    clearAwaitingAudio();
    resetSpokenWordsRef.current();
    setState("processing");

    // Start safety timeout
    processingTimeoutRef.current = window.setTimeout(() => {
      console.error("Processing timeout — no response-complete received");
      processingTimeoutRef.current = null;
      void recoverLostReply();
    }, APP_CONFIG.INTERVIEW_PROCESSING_TIMEOUT_MS);
  }, [sendToInterview, recoverLostReply, clearAwaitingAudio]);

  // Send proctoring event
  //
  // Queued until it can actually go. The socket's `send` drops a message
  // silently when the connection is not up yet, and the events fired in the
  // first moments of an interview — what recording the deployment requires,
  // that the camera started — are exactly the ones that run before it is. They
  // never reached the reviewer's log, which is how a recording audit came to
  // have a screen line and no camera line.
  const pendingEventsRef = useRef<{ type: string; details: string }[]>([]);
  const eventRetryRef = useRef<number | null>(null);

  const flushProctoringEvents = useCallback(() => {
    if (scheduleIdRef.current === null || !interviewWsService.connected) return false;
    while (pendingEventsRef.current.length > 0) {
      const next = pendingEventsRef.current.shift()!;
      sendToInterview("proctoring-event", next);
    }
    return true;
  }, [sendToInterview]);

  const sendProctoringEvent = useCallback(
    (type: string, details: string) => {
      pendingEventsRef.current.push({ type, details });
      if (flushProctoringEvents()) return;
      if (eventRetryRef.current !== null) return;
      let attempts = 0;
      eventRetryRef.current = window.setInterval(() => {
        attempts += 1;
        if (flushProctoringEvents() || attempts >= 60) {
          window.clearInterval(eventRetryRef.current!);
          eventRetryRef.current = null;
        }
      }, 1000);
    },
    [flushProctoringEvents],
  );

  // End interview — returns structured outcome so offline failures can be safely retried without corrupting state
  const endInterview = useCallback(
    async (
      reason: "CANDIDATE_ENDED" | "TIMEOUT" | "MAX_SKIPS" = "CANDIDATE_ENDED",
    ): Promise<{ ok: boolean; error?: string; fatal?: boolean }> => {
      const targetId = scheduleIdRef.current ?? scheduleId;
      await Promise.race([
        audioStreaming.stopRecording(),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
      audioPlayback.stopPlayback();

      if (targetId !== null) {
        let lastErr: unknown = null;
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            await aiService.endVoiceInterview(targetId, reason);
            clearRecoveryState(targetId);
            setState("completed");
            return { ok: true };
          } catch (err) {
            lastErr = err;
            const parsed = extractApiError(err);
            // Session already replaced / closed on another tab or already finalized server-side
            if (parsed.status === 404 || parsed.status === 409 || parsed.status === 410) {
              clearRecoveryState(targetId);
              setState("completed");
              return { ok: true };
            }
            console.error(`Error ending interview (attempt ${attempt} of 3):`, err);
            if (attempt < 3) {
              await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
            }
          }
        }
        const parsed = extractApiError(lastErr);
        return {
          ok: false,
          error: parsed.message || "Unable to reach server to finalize your submission. Check your internet connection and retry.",
          fatal: false,
        };
      }

      setState("completed");
      return { ok: true };
    },
    [scheduleId, audioStreaming, audioPlayback],
  );

  // Item 14: Repeat last question
  /**
   * Say the current question again, on demand.
   *
   * Prefers the interviewer's own recorded voice, replayed in chunk order so
   * the candidate hears the whole question. Falls back to the browser's speech
   * synthesis reading the question text, which covers the case where TTS was
   * unavailable and the question only ever existed as text — better a
   * synthetic voice than a control that does nothing.
   */
  const repeatQuestion = useCallback(() => {
    audioPlayback.stopPlayback();

    const chunks = [...questionAudioRef.current.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, entry]) => entry);

    if (chunks.length > 0) {
      chunks.forEach(({ audio, text }, index) =>
        enqueueAudioRef.current(
          audio,
          text || (index === 0 ? lastQuestionText || "" : ""),
          index === chunks.length - 1,
        ),
      );
      return;
    }

    if (lastQuestionText) {
      playBrowserTTSRef.current(lastQuestionText);
    }
  }, [audioPlayback, lastQuestionText]);

  // Fetch evaluation with polling (async generation may not be ready immediately)
  const fetchEvaluation = useCallback(async () => {
    if (scheduleId === null) return null;

    const MAX_RETRIES = 10;
    const INITIAL_DELAY = 3000;
    const MAX_DELAY = 15000;
    const BACKOFF_FACTOR = 1.5;
    let delay = INITIAL_DELAY;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        const { data: result } = await aiService.getVoiceEvaluation(scheduleId);
        if (
          result &&
          result.overallScore !== undefined &&
          result.overallScore > 0
        ) {
          setEvaluation(result);
          return result;
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } catch (err: any) {
        // The admin has not released this level's result: the interview is done, but
        // there is nothing to show, so stop polling instead of reporting a timeout.
        if (extractApiError(err).code === "RESULT_NOT_RELEASED") return null;
        if (err.response?.status !== 404) {
          console.error(
            "Error fetching evaluation (attempt " + (attempt + 1) + "):",
            err,
          );
        }
      }

      if (attempt < MAX_RETRIES - 1) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        delay = Math.min(delay * BACKOFF_FACTOR, MAX_DELAY);
      }
    }

    setError("Evaluation generation timed out. Please check results later.");
    return null;
  }, [scheduleId]);

  // Cleanup on unmount. Held in refs so the cleanup runs once, on unmount, and not each time the hooks'
  // returned objects change.
  const audioStreamingRef = useRef(audioStreaming);
  audioStreamingRef.current = audioStreaming;
  const audioPlaybackRef = useRef(audioPlayback);
  audioPlaybackRef.current = audioPlayback;
  useEffect(() => {
    return () => {
      if (processingTimeoutRef.current) {
        clearTimeout(processingTimeoutRef.current);
      }
      interviewWsService.disconnect();
      audioStreamingRef.current.stopRecording();
      audioPlaybackRef.current.stopPlayback();
    };
  }, []);

  return {
    languageAlert,
    dismissLanguageAlert: () => setLanguageAlert(null),
    review,
    editReview,
    rerecordReview,
    canRerecord,
    setReviewText,
    sendReviewNow: finishReview,
    sessionReplaced,
    // State
    state,
    endReason,
    scheduleId,
    interviewerName,
    conversation,
    questionsAsked,
    lastQuestionText,
    streamingText,
    isWsConnected,
    hasEverConnected,
    reconnectAttempts,
    isOnline,
    error,
    fatalError,
    serverClockOffsetMs,
    expiresAtIso,
    startedAtIso,
    pendingAnswer,
    evaluation,
    currentTranscript,
    transcriptionError,

    // Coding question state
    isCodingQuestion,
    codeContent,
    codeLanguage,
    codeOutput,
    setCodeOutput,
    setCodeContent,
    setCodeLanguage,

    // Audio state
    isRecording: audioStreaming.isRecording,
    isPlaying: audioPlayback.isPlaying,
    awaitingInterviewerAudio,
    awaitingMoreChunks: audioPlayback.awaitingMoreChunks,
    spokenWordCount: audioPlayback.spokenWordCount,
    /** The interviewer is speaking, or is about to: its text is shown and its voice has not played yet. */
    isInterviewerSpeaking:
      audioPlayback.isPlaying || audioPlayback.awaitingMoreChunks || awaitingInterviewerAudio,
    amplitude: audioPlayback.amplitude,
    playbackTelemetryRef: audioPlayback.telemetryRef,
    audioLevel: audioStreaming.audioLevel,
    lowVoice: audioStreaming.lowVoice,
    micSilent: audioStreaming.micSilent,
    fillerCount,
    /**
     * The interviewer's spoken voice, for mixing into the screen recording so
     * a reviewer hears both halves of the conversation rather than a
     * candidate answering silence.
     */
    getInterviewerAudioStream: audioPlayback.getInterviewerAudioStream,
    /**
     * Record the next answer from this stream rather than the device
     * microphone. Pass null to go back to the device. Takes effect on the next
     * answer, never mid-recording.
     */
    setExternalAudioSource: audioStreaming.setExternalAudioSource,

    // Actions
    startInterview,
    startAnswering,
    submitAnswer,
    retryPendingAnswer,
    clearPendingAnswer,
    isSubmitting,
    skipQuestion,
    endInterview,
    sendProctoringEvent,
    fetchEvaluation,
    repeatQuestion,
  };
}
