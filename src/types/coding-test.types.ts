import type { RawCodingQuestion } from '@/types/assessment.types';

export type CodingTestKind = 'PRACTICE' | 'WEEKLY' | 'FINAL';

/** One proctored learning coding test. The questions come separately, once its clock starts. */
export interface CodingTestAttempt {
  id: string;
  kind: CodingTestKind;
  jobPrefix: string;
  status: 'STARTED' | 'SUBMITTED';
  questionCount: number;
  durationMinutes: number;
  score?: number | null;
  testsPassed?: number | null;
  testsTotal?: number | null;
  passed?: boolean | null;
  createdAt: string;
  startedAt?: string | null;
  submittedAt?: string | null;
  /** Assigned tests: can be opened from, and must be started by. */
  opensAt?: string | null;
  dueAt?: string | null;
}

export interface CodingTestPaper {
  attempt: CodingTestAttempt;
  questionsJson: string;
  /** Time left on the server's clock, so a reload does not add time. */
  secondsLeft: number;
}

export interface CodingTestSummary {
  jobPrefix: string;
  passMark: number;
  lastPractice?: CodingTestAttempt | null;
  lastWeekly?: CodingTestAttempt | null;
  bestFinal?: CodingTestAttempt | null;
  /** Assigned by the admin and still to be taken, or in progress. */
  openPractice?: CodingTestAttempt | null;
  openWeekly?: CodingTestAttempt | null;
  openFinal?: CodingTestAttempt | null;
  /** Practice questions not given to this candidate yet, and those already done. */
  practiceLeft: number;
  practiceDone: number;
}

export interface CodingQuestionReview {
  questionId: number;
  title: string;
  description: string;
  difficulty?: string;
  language?: string | null;
  /** Null when the question was left unanswered. */
  code?: string | null;
  testsPassed: number;
  testsTotal: number;
}

/** A finished test: the questions, the code written, and the marks. */
export interface CodingTestResult {
  test: CodingTestAttempt;
  warnings?: number | null;
  endReason?: string | null;
  questions: CodingQuestionReview[];
}

/** Admin → Manage Access: one test given to a candidate, or a practice they took. */
export interface AssignedCodingTest {
  test: CodingTestAttempt;
  state: 'SCHEDULED' | 'OPEN' | 'IN_PROGRESS' | 'MISSED' | 'SUBMITTED';
  /** Null for practice. */
  assignedBy?: string | null;
  questionTitles: string[];
  warnings?: number | null;
  endReason?: string | null;
}

export interface AssignCodingTest {
  jobPrefix: string;
  kind: 'WEEKLY' | 'FINAL';
  questions: RawCodingQuestion[];
  minutesPerQuestion: number;
  opensAt: string | null;
  dueAt: string | null;
}

export interface CodingTestRun {
  questionId: number;
  language: string;
  code: string;
  /** Set to run against the candidate's own input instead of the test cases. */
  customInput?: string;
  /** SAVE stores the code without running it; SUBMIT stores it and runs the test cases. */
  mode: 'RUN' | 'SAVE' | 'SUBMIT';
}

/** Router state that puts the L1 instructions and coding exam pages in learning mode. */
export interface LearningExam {
  attempt: CodingTestAttempt;
  /** Where the candidate came from, and goes back to. */
  returnTo: string;
}
