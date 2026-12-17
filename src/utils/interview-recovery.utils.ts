import { parseServerInstant } from '@/utils/format.utils';
import type { WordTimestamp } from '@/types/interview.types';

export interface PendingAnswerPayload {
  clientTurnId: string;
  transcript: string;
  wordTimestamps: WordTimestamp[];
  codeContent?: string;
  codeLanguage?: string;
  codeOutput?: string;
  createdAtMs: number;
}

export interface InterviewRecoveryState {
  email?: string;
  scheduleId: number;
  updatedAtMs: number;
  mobileToken?: string;
  mobileVerified?: boolean;
  mobileSkipped?: boolean;
  capturesReady?: boolean;
  codeContent?: string;
  codeLanguage?: string;
  codeOutput?: string;
  pendingAnswer?: PendingAnswerPayload | null;
  startedAtIso?: string;
  expiresAtIso?: string;
  serverClockOffsetMs?: number;
  questionTimer?: { key: string; deadlineMs: number } | null;
  pendingSubmitEnd?: { reason: string; requestedAtMs: number } | null;
}

const RECOVERY_PREFIX = 'rp.interview.recovery.';
const ACTIVE_SCHEDULE_PREFIX = 'rp.interview.activeSchedule.';
const MAX_RECOVERY_AGE_MS = 24 * 60 * 60 * 1000;

function recoveryKey(scheduleId: number): string {
  return `${RECOVERY_PREFIX}${scheduleId}`;
}

function activeScheduleKey(email: string): string {
  return `${ACTIVE_SCHEDULE_PREFIX}${email.trim().toLowerCase()}`;
}

/** Loads persisted interview recovery state for a schedule if present, recent, and matching the email. */
export function loadRecoveryState(
  scheduleId: number | null | undefined,
  email?: string | null,
): InterviewRecoveryState | null {
  if (!scheduleId) return null;
  try {
    const raw = localStorage.getItem(recoveryKey(scheduleId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as InterviewRecoveryState;
    if (!parsed || parsed.scheduleId !== scheduleId) return null;
    if (Date.now() - (parsed.updatedAtMs ?? 0) > MAX_RECOVERY_AGE_MS) {
      localStorage.removeItem(recoveryKey(scheduleId));
      return null;
    }
    if (email && parsed.email && parsed.email.toLowerCase() !== email.trim().toLowerCase()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Merges partial state updates into persisted local recovery storage for the given schedule. */
export function saveRecoveryState(
  scheduleId: number | null | undefined,
  patch: Partial<Omit<InterviewRecoveryState, 'scheduleId' | 'updatedAtMs'>>,
  email?: string | null,
): void {
  if (!scheduleId) return;
  try {
    const existing = loadRecoveryState(scheduleId, email) ?? {
      scheduleId,
      updatedAtMs: Date.now(),
    };
    const next: InterviewRecoveryState = {
      ...existing,
      ...patch,
      email: email ?? existing.email,
      scheduleId,
      updatedAtMs: Date.now(),
    };
    localStorage.setItem(recoveryKey(scheduleId), JSON.stringify(next));
  } catch {
    // Storage quota or private browsing; interview still operates in memory.
  }
}

export function clearRecoveryState(scheduleId: number | null | undefined): void {
  if (!scheduleId) return;
  try {
    localStorage.removeItem(recoveryKey(scheduleId));
  } catch {
    // Ignore storage failures on cleanup.
  }
}

export function setActiveScheduleId(email: string | null | undefined, scheduleId: number | null | undefined): void {
  if (!email || !scheduleId) return;
  try {
    localStorage.setItem(activeScheduleKey(email), String(scheduleId));
  } catch {
    // Ignore storage failures.
  }
}

export function getActiveScheduleId(email: string | null | undefined): number | null {
  if (!email) return null;
  try {
    const raw = localStorage.getItem(activeScheduleKey(email));
    if (!raw) return null;
    const id = Number(raw);
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export function clearActiveScheduleId(email: string | null | undefined, scheduleId?: number | null): void {
  if (!email) return;
  try {
    if (scheduleId != null) {
      const current = getActiveScheduleId(email);
      if (current !== scheduleId) return;
    }
    localStorage.removeItem(activeScheduleKey(email));
  } catch {
    // Ignore storage failures.
  }
}

/** Server UTC clock minus client local clock in ms, used to keep timers resilient to skewed device clocks. */
export function computeServerClockOffsetMs(serverTimeIso?: string | null): number {
  if (!serverTimeIso) return 0;
  const parsed = parseServerInstant(serverTimeIso).getTime();
  if (Number.isNaN(parsed)) return 0;
  return parsed - Date.now();
}

/** Converts a server UTC ISO stamp into local `Date.now()` epoch ms using `clockOffsetMs`. */
export function toClientEpochMs(serverInstantIso?: string | null, clockOffsetMs = 0): number | null {
  if (!serverInstantIso) return null;
  const serverMs = parseServerInstant(serverInstantIso).getTime();
  if (Number.isNaN(serverMs)) return null;
  return serverMs - clockOffsetMs;
}

/** Whether a start/resume failure cannot be recovered on this screen (must exit safely). */
export function isFatalInterviewError(status?: number, message?: string | null): boolean {
  if (status === 404 || status === 410) return true;
  if (status === 409 && message) {
    return /already been submitted|time limit has expired|no longer available|has not opened yet|time allowed for this interview has passed/i.test(
      message,
    );
  }
  return false;
}
