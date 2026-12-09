import type { VoiceConversationEntryDTO } from '@/services/interview.service';
import type { InterviewSchedule } from '@/types/interview.types';
import { parseServerInstant } from '@/utils/format.utils';
import { SKIPPED_ANSWER } from '@/utils/interview-questions.utils';

export type RecordingKind = 'camera' | 'screen' | 'mobile';

export interface TranscriptQaSegment {
  /** 1-based question number, matching the interviewer turn order in the transcript. */
  questionNumber: number;
  question: VoiceConversationEntryDTO;
  answers: VoiceConversationEntryDTO[];
  /** Epoch ms when this question was recorded on the server, or null if invalid. */
  startMs: number | null;
  /** Epoch ms when this Q&A ended (next question or answer end + buffer), or null. */
  endMs: number | null;
}

export interface RecordingPartInfo {
  part: number;
  parts: number;
  url: string;
  recordedAt?: string;
}

export interface ResolvedClipSeek {
  partIndex: number;
  startOffsetSec: number;
  endOffsetSec: number | null;
  timestampMatched: boolean;
}

export interface QuestionTimelineMarker {
  questionId: number;
  questionNumber: number;
  offsetSec: number;
  label: string;
  isCoding: boolean;
}

const LEAD_IN_SECONDS = 2;
const LAST_ANSWER_TAIL_MS = 15_000;

/**
 * Recording streams stored for this interview sitting, in preferred playback order
 * (`screen` first so reviewers see the shared screen & coding activity immediately,
 * followed by `camera` and `mobile`).
 */
export function availableRecordingKinds(schedule: InterviewSchedule): RecordingKind[] {
  const kinds: RecordingKind[] = [];
  if (schedule.screenRecordReferences?.trim()) kinds.push('screen');
  if (schedule.recordReferences?.trim()) kinds.push('camera');
  if (schedule.mobileRecordReferences?.trim()) kinds.push('mobile');
  return kinds;
}

function parseMs(raw?: string | null): number | null {
  if (!raw) return null;
  const ms = parseServerInstant(raw).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Groups the transcript into one segment per interviewer question, paired with all
 * candidate turns that answered it and the [startMs, endMs] wall-clock window.
 */
export function buildTranscriptQaSegments(
  transcript: VoiceConversationEntryDTO[],
  endedAt?: string | null,
): {
  segmentsByQuestionId: Map<number, TranscriptQaSegment>;
  orderedSegments: TranscriptQaSegment[];
} {
  const segmentsByQuestionId = new Map<number, TranscriptQaSegment>();
  const orderedSegments: TranscriptQaSegment[] = [];

  for (let i = 0; i < transcript.length; i++) {
    const entry = transcript[i];
    if (entry.role !== 'INTERVIEWER') continue;

    const answers: VoiceConversationEntryDTO[] = [];
    let nextQuestion: VoiceConversationEntryDTO | undefined;
    for (let j = i + 1; j < transcript.length; j++) {
      const following = transcript[j];
      if (following.role === 'INTERVIEWER') {
        nextQuestion = following;
        break;
      }
      if (following.role === 'CANDIDATE') {
        answers.push(following);
      }
    }

    const startMs = parseMs(entry.timestamp);
    let endMs: number | null = null;
    if (nextQuestion) {
      endMs = parseMs(nextQuestion.timestamp);
    } else {
      const lastAnswerMs = answers.length ? parseMs(answers[answers.length - 1].timestamp) : null;
      const scheduleEndMs = parseMs(endedAt);
      if (lastAnswerMs != null && scheduleEndMs != null) {
        endMs = Math.max(lastAnswerMs + LAST_ANSWER_TAIL_MS, scheduleEndMs);
      } else if (lastAnswerMs != null) {
        endMs = lastAnswerMs + LAST_ANSWER_TAIL_MS;
      } else if (scheduleEndMs != null) {
        endMs = scheduleEndMs;
      }
    }

    const segment: TranscriptQaSegment = {
      questionNumber: orderedSegments.length + 1,
      question: entry,
      answers,
      startMs,
      endMs: startMs != null && endMs != null && endMs > startMs ? endMs : null,
    };

    orderedSegments.push(segment);
    segmentsByQuestionId.set(entry.id, segment);
  }

  return { segmentsByQuestionId, orderedSegments };
}

/**
 * Picks which recording part contains `startMs` and computes the seek offsets (in seconds)
 * relative to that part's true recording start time.
 *
 * <p>Part 0 starts when the interview's recorder started ({@code scheduleStartedAt}), whereas
 * {@code part.recordedAt} comes from {@code InterviewRecordingUpload.startedAt} — which is only
 * stamped once the first 5 MB multipart piece uploads (often 1–4 minutes after frame 00:00).
 * Using {@code scheduleStartedAt} for Part 0 keeps the seek offset aligned to the real video
 * timeline; subsequent parts ({@code part > 0}, e.g. resumed screen shares) fall back to their
 * own {@code recordedAt}.</p>
 */
export function pickPartAndOffset(
  partInfos: RecordingPartInfo[],
  startMs: number | null,
  endMs: number | null,
  scheduleStartedAt?: string | null,
): ResolvedClipSeek {
  if (partInfos.length === 0 || startMs == null) {
    return { partIndex: 0, startOffsetSec: 0, endOffsetSec: null, timestampMatched: false };
  }

  const scheduleStartMs = parseMs(scheduleStartedAt);

  const parsedParts = partInfos
    .map((info) => {
      const uploadStartMs = parseMs(info.recordedAt);
      const effectiveStartMs =
        info.part === 0 && scheduleStartMs != null ? scheduleStartMs : uploadStartMs;
      return { info, startMs: effectiveStartMs };
    })
    .sort((a, b) => a.info.part - b.info.part);

  let chosen = parsedParts[0];
  for (const candidate of parsedParts) {
    if (candidate.startMs != null && candidate.startMs <= startMs) {
      chosen = candidate;
    }
  }

  if (chosen.startMs == null) {
    return {
      partIndex: chosen.info.part,
      startOffsetSec: 0,
      endOffsetSec: null,
      timestampMatched: false,
    };
  }

  const rawStartSec = Math.floor((startMs - chosen.startMs) / 1000) - LEAD_IN_SECONDS;
  const startOffsetSec = Math.max(0, rawStartSec);

  let endOffsetSec: number | null = null;
  if (endMs != null && endMs > startMs) {
    const nextPart = parsedParts.find(
      (p) => p.info.part > chosen.info.part && p.startMs != null,
    );
    const effectiveEndMs =
      nextPart?.startMs != null ? Math.min(endMs, nextPart.startMs) : endMs;
    if (effectiveEndMs > chosen.startMs) {
      endOffsetSec = Math.max(
        startOffsetSec + 4,
        Math.ceil((effectiveEndMs - chosen.startMs) / 1000) + 1,
      );
    }
  }

  return {
    partIndex: chosen.info.part,
    startOffsetSec,
    endOffsetSec,
    timestampMatched: true,
  };
}

/**
 * Computes timeline markers for all interviewer questions that belong to {@code activePartIndex},
 * using the same part-matching and Part-0 {@code scheduleStartedAt} anchor as {@link pickPartAndOffset}.
 */
export function buildMarkersForPart(
  segments: TranscriptQaSegment[],
  partInfos: RecordingPartInfo[],
  activePartIndex: number,
  scheduleStartedAt?: string | null,
  durationSec?: number | null,
): QuestionTimelineMarker[] {
  if (segments.length === 0 || partInfos.length === 0) return [];

  const markers: QuestionTimelineMarker[] = [];
  for (const segment of segments) {
    if (segment.startMs == null) continue;
    const resolved = pickPartAndOffset(partInfos, segment.startMs, segment.endMs, scheduleStartedAt);
    if (!resolved.timestampMatched || resolved.partIndex !== activePartIndex) continue;

    const clampedOffset =
      durationSec != null && Number.isFinite(durationSec) && durationSec > 0
        ? Math.min(resolved.startOffsetSec, Math.max(0, Math.floor(durationSec - 0.5)))
        : resolved.startOffsetSec;

    markers.push({
      questionId: segment.question.id,
      questionNumber: segment.questionNumber,
      offsetSec: clampedOffset,
      label: cleanQuestionDisplayText(segment.question.content),
      isCoding: /^\s*\[CODING\]/i.test(segment.question.content ?? ''),
    });
  }
  return markers;
}

/** Formats seconds as `m:ss` or `h:mm:ss`. */
export function formatVideoTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function cleanQuestionDisplayText(raw: string): string {
  return (raw ?? '').replace(/^\s*\[CODING\]\s*/i, '').trim();
}

export function cleanAnswerDisplayText(entry: VoiceConversationEntryDTO, codeFallback: string): {
  text: string;
  skipped: boolean;
} {
  const raw = entry.content?.trim() ?? '';
  if (raw === SKIPPED_ANSWER) {
    return { text: '', skipped: true };
  }
  if (entry.codeContent) {
    const spoken = raw.split(/\n*\[CODE \(/)[0].trim();
    return { text: spoken || codeFallback, skipped: false };
  }
  return { text: raw, skipped: false };
}
