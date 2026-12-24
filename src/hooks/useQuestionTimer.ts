import { useState, useEffect, useRef, useCallback } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import { loadRecoveryState, saveRecoveryState } from '@/utils/interview-recovery.utils';
import type { VoiceInterviewState } from '@/types/interview.types';

interface UseQuestionTimerOptions {
  state: VoiceInterviewState;
  isPlaying: boolean;
  isCodingQuestion: boolean;
  scheduleId?: number | null;
  questionKey?: string | number;
  onTimeout: () => void;
  onMaxSkips: () => void;
}

export function useQuestionTimer({
  state,
  isPlaying,
  isCodingQuestion,
  scheduleId,
  questionKey,
  onTimeout,
  onMaxSkips,
}: UseQuestionTimerOptions) {
  const [secondsLeft, setSecondsLeft] = useState<number>(APP_CONFIG.INTERVIEW_QUESTION_TIMEOUT_SECONDS);
  const [consecutiveSkips, setConsecutiveSkips] = useState(0);
  const [isTimerActive, setIsTimerActive] = useState(false);

  const intervalRef = useRef<number | null>(null);
  /** Wall-clock deadline (epoch ms) so throttled background tabs cannot pause or stretch the question timer. */
  const deadlineMsRef = useRef(0);
  /** Read at the moment the time runs out, so an interviewer who is speaking (or being replayed) is never skipped. */
  const stateRef = useRef(state);
  stateRef.current = state;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;
  const onMaxSkipsRef = useRef(onMaxSkips);
  onMaxSkipsRef.current = onMaxSkips;

  // Track previous state to detect new questions (transition into active+not-playing)
  const prevStateRef = useRef<VoiceInterviewState>(state);
  const prevIsPlayingRef = useRef(isPlaying);

  const clearTimer = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setIsTimerActive(false);
  }, []);

  const isCodingRef = useRef(isCodingQuestion);
  isCodingRef.current = isCodingQuestion;
  const scheduleIdRef = useRef(scheduleId ?? null);
  scheduleIdRef.current = scheduleId ?? null;
  const questionKeyRef = useRef(questionKey);
  questionKeyRef.current = questionKey;
  /** The question this page last started the timer for. */
  const startedKeyRef = useRef<string | null>(null);

  const startTimer = useCallback((seconds?: number) => {
    clearTimer();
    const defaultTimeout = isCodingRef.current
      ? APP_CONFIG.INTERVIEW_CODING_QUESTION_TIMEOUT_SECONDS
      : APP_CONFIG.INTERVIEW_QUESTION_TIMEOUT_SECONDS;
    const keyStr = questionKeyRef.current !== undefined ? String(questionKeyRef.current) : null;
    const activeScheduleId = scheduleIdRef.current;

    let deadlineMs = Date.now() + (seconds ?? defaultTimeout) * 1000;
    // The saved deadline is for a page reloaded mid-question. When this page already ran the question and is back on it
    // (an answer that failed, was sent back, or had to be given again), that deadline has usually passed, and using it
    // skipped the question the moment the candidate was allowed to answer it. They get the question's time afresh.
    const resumedInThisPage = keyStr !== null && startedKeyRef.current === keyStr;
    if (keyStr !== null) startedKeyRef.current = keyStr;
    if (seconds === undefined && activeScheduleId && keyStr !== null && resumedInThisPage) {
      saveRecoveryState(activeScheduleId, { questionTimer: { key: keyStr, deadlineMs } });
    } else if (seconds === undefined && activeScheduleId && keyStr !== null) {
      const saved = loadRecoveryState(activeScheduleId)?.questionTimer;
      if (saved && saved.key === keyStr && saved.deadlineMs > 0) {
        deadlineMs = saved.deadlineMs;
      } else {
        saveRecoveryState(activeScheduleId, { questionTimer: { key: keyStr, deadlineMs } });
      }
    } else if (seconds !== undefined && activeScheduleId && keyStr !== null) {
      saveRecoveryState(activeScheduleId, { questionTimer: { key: keyStr, deadlineMs } });
    }

    const initialRemaining = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
    deadlineMsRef.current = deadlineMs;
    setSecondsLeft(initialRemaining);
    setIsTimerActive(true);

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadlineMsRef.current - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining > 0) return;

      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      setIsTimerActive(false);
      // Only a question that is waiting to be answered can run out of time.
      if (stateRef.current !== 'active' || isPlayingRef.current) return;
      window.setTimeout(() => onTimeoutRef.current(), 0);
    };

    if (initialRemaining === 0) {
      window.setTimeout(tick, 0);
      return;
    }

    intervalRef.current = window.setInterval(tick, 500);
  }, [clearTimer]);

  const resetSkipCounter = useCallback(() => {
    setConsecutiveSkips(0);
  }, []);

  const incrementSkipCounter = useCallback(() => {
    setConsecutiveSkips((prev) => {
      const next = prev + 1;
      if (next >= APP_CONFIG.INTERVIEW_MAX_CONSECUTIVE_SKIPS) {
        // Defer the callback to avoid calling it during state update
        setTimeout(() => onMaxSkipsRef.current(), 0);
      }
      return next;
    });
  }, []);

  // Timer logic: start when active + not playing, stop otherwise
  useEffect(() => {
    const wasPlaying = prevIsPlayingRef.current;
    const prevState = prevStateRef.current;
    prevStateRef.current = state;
    prevIsPlayingRef.current = isPlaying;

    if (state === 'active' && !isPlaying) {
      // Start/restart timer when:
      // 1. Just transitioned to active (from processing/starting/etc)
      // 2. TTS just finished (isPlaying went from true to false while active)
      const justBecameActive = prevState !== 'active';
      const ttsJustFinished = wasPlaying && !isPlaying;

      if (justBecameActive || ttsJustFinished) {
        startTimer();
      }
    } else {
      // Stop timer when candidate starts answering, processing, or TTS is playing
      clearTimer();
    }
  }, [state, isPlaying, startTimer, clearTimer]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, []);

  /** Gives the open question more time: the countdown restarts from the given number of seconds. */
  const extend = useCallback((seconds: number) => startTimer(seconds), [startTimer]);

  return {
    secondsLeft,
    isTimerActive,
    extend,
    consecutiveSkips,
    resetSkipCounter,
    incrementSkipCounter,
  };
}
