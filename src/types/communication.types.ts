/**
 * Learn → Communication skills: Listening, Speaking, Reading, Writing,
 * Assessments and Exams, with progress on the CEFR scale (A1 … C2).
 */

export type CommSkill = 'LISTENING' | 'SPEAKING' | 'READING' | 'WRITING' | 'ASSESSMENT' | 'EXAM';
export type CommLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';

export const COMM_LEVEL_LABEL: Record<CommLevel, string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
};

export interface CommTaskType {
  key: string;
  skill: CommSkill;
  levels: CommLevel[];
  title: string;
  description: string;
}

export interface CommSkillProgress {
  skill: CommSkill;
  title: string;
  attempts: number;
  averageScore: number | null;
  bestScore: number | null;
  cefr: string | null;
  /** Up to ten scores, oldest → newest. */
  trend: number[];
}

export interface CommAttemptSummary {
  id: string;
  skill: CommSkill;
  level: CommLevel;
  taskType: string;
  title: string;
  status: 'CREATED' | 'SUBMITTED';
  score: number | null;
  cefr: string | null;
  createdAt: string;
}

export interface CommunicationHome {
  overallScore: number | null;
  overallCefr: string | null;
  focusSkill: CommSkill;
  focusMessage: string;
  skills: CommSkillProgress[];
  recent: CommAttemptSummary[];
  catalog: CommTaskType[];
  practiceDays: number;
  todayCount: number;
  dailyLimit: number;
}

export interface CommQuestion {
  type?: 'MCQ' | 'TRUE_FALSE';
  question: string;
  options: string[];
}

/** What the candidate sees; never contains answers. */
export interface CommTask {
  kind: 'LISTENING' | 'READING' | 'MCQ' | 'SPEAKING' | 'WRITING' | 'EXAM';
  script?: string;
  style?: string;
  estimatedSeconds?: number;
  passage?: string;
  wordCount?: number;
  questions?: CommQuestion[];
  prompt?: string;
  points?: string[];
  tips?: string[];
  prepSeconds?: number;
  speakSeconds?: number;
  minWords?: number;
  maxWords?: number;
  sections?: (CommTask & { type: 'LISTENING' | 'READING' | 'GRAMMAR' | 'WRITING' | 'SPEAKING' })[];
}

export interface CommReviewItem {
  question: string;
  options: string[];
  selected: number | null;
  answer: number;
  correct: boolean;
  explanation: string;
}

export interface CommCorrection {
  original: string;
  better: string;
  why: string;
}

/** A graded attempt: questions (review) or speaking/writing feedback, or exam sections. */
export interface CommResult {
  score: number;
  cefr?: string;
  correct?: number;
  total?: number;
  review?: CommReviewItem[];
  readingWpm?: number;
  script?: string;
  scores?: Record<string, number>;
  strengths?: string[];
  improvements?: string[];
  corrections?: CommCorrection[];
  improved?: string;
  transcript?: string;
  text?: string;
  metrics?: {
    words: number;
    wpm?: number;
    seconds?: number;
    fillers?: number;
    fillerWords?: string[];
    minWords?: number;
    maxWords?: number;
  };
  sections?: (CommResult & { type: string })[];
}

export interface CommAttempt {
  id: string;
  skill: CommSkill;
  level: CommLevel;
  taskType: string;
  title: string;
  status: 'CREATED' | 'SUBMITTED';
  task: CommTask;
  result: CommResult | null;
  score: number | null;
  cefr: string | null;
  createdAt: string;
  submittedAt: string | null;
}

export interface CommSubmit {
  answers?: number[];
  text?: string;
  transcript?: string;
  durationSeconds?: number;
  readingSeconds?: number;
}
