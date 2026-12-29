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
  submittedAt?: string | null;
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
  weeklyDone: boolean;
  lastPractice?: CodingTestAttempt | null;
  lastWeekly?: CodingTestAttempt | null;
  bestFinal?: CodingTestAttempt | null;
  practiceCount: number;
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
