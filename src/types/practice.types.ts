// Job-ready skills practice (/api/learning/practice-hub), shown in Learn: subjects → topics → MCQs and coding problems.
// Mirrors com.rightpath.dto.learning.PracticeDtos.

export type PracticeKind = 'MCQ' | 'CODING';
export type PracticeStatus = 'NOT_STARTED' | 'ATTEMPTED' | 'SOLVED';
export type PracticeLevel = 'BASIC' | 'INTERMEDIATE' | 'ADVANCED';
export type PracticeDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface PracticeStats {
  questions: number;
  solved: number;
  attempted: number;
  mcqSolved: number;
  codingSolved: number;
  percentSolved: number;
  topicsMastered: number;
}

export interface DayView {
  date: string;
  label: string;
  active: boolean;
  today: boolean;
}

export interface StreakView {
  current: number;
  best: number;
  solvedToday: boolean;
  week: DayView[];
}

export interface Badge {
  key: string;
  title: string;
  description: string;
  /** A lucide icon name chosen by the server (see BADGE_ICON in the UI). */
  icon: string;
  earned: boolean;
  current: number;
  target: number;
}

export interface UpNext {
  subjectKey: string;
  subjectTitle: string;
  topicKey: string;
  topicTitle: string;
  itemId?: string | null;
  itemTitle?: string | null;
  kind?: PracticeKind | null;
}

export interface SubjectCard {
  key: string;
  title: string;
  tagline: string;
  /** Why employers ask for this skill. */
  why: string;
  /** Part of the core most fresher hiring processes test. */
  essential: boolean;
  /** False for concept subjects practised with MCQs only (aptitude, SQL theory, CS fundamentals, web). */
  coding: boolean;
  languages: string[];
  topics: number;
  questions: number;
  solved: number;
  percentSolved: number;
  /** Solved / attempted in practice; null until something is attempted. */
  accuracy?: number | null;
  /** Low practice accuracy, or weak in the candidate's released results. */
  weak: boolean;
  /** Linked to a skill in the candidate's released results. */
  recommended: boolean;
  topicsMastered: number;
  /** Group on the skill map. */
  track: SkillTrack;
}

export type SkillTrack = 'CORE' | 'LANGUAGE' | 'FRONTEND' | 'BACKEND' | 'TOOLS' | 'INTERVIEW';

/** Where the candidate is weakest and should improve first, with its source. */
export interface FocusView {
  source: 'RESULTS' | 'PRACTICE' | 'START';
  headline: string;
  message: string;
  subjectKey?: string | null;
  subjectTitle?: string | null;
  topicKey?: string | null;
  topicTitle?: string | null;
  score?: number | null;
  target?: number | null;
  otherWeakAreas: string[];
}

export interface PracticeHub {
  stats: PracticeStats;
  streak: StreakView;
  badges: Badge[];
  nextBadge?: Badge | null;
  upNext?: UpNext | null;
  focus?: FocusView | null;
  subjects: SubjectCard[];
}

export interface ItemSummary {
  id: string;
  kind: PracticeKind;
  title: string;
  difficulty: PracticeDifficulty;
  status: PracticeStatus;
  position: number;
}

export interface TopicRow {
  key: string;
  title: string;
  level: PracticeLevel;
  focus: string;
  mcqCount: number;
  codingCount: number;
  solved: number;
  pending: number;
  mastered: boolean;
  accuracy?: number | null;
  /** Enough attempts with low accuracy: revise this topic. */
  weak: boolean;
  canGenerateMore: boolean;
  /** Empty until the topic is opened for the first time. */
  items: ItemSummary[];
}

export interface SubjectView {
  key: string;
  title: string;
  tagline: string;
  why: string;
  coding: boolean;
  accuracy?: number | null;
  languages: string[];
  recommended: boolean;
  mcqAnswered: number;
  mcqTotal: number;
  codingSolved: number;
  codingTotal: number;
  topics: TopicRow[];
}

export interface McqView {
  prompt: string;
  options: string[];
  selectedIndex?: number | null;
  correctIndex?: number | null;
  explanation?: string | null;
}

export interface SampleView {
  input: string;
  output: string;
  explanation?: string | null;
}

export interface CodingView {
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  samples: SampleView[];
  /** All sample and verification cases; present on the updated practice API. */
  testCases?: SampleView[];
  hints: string[];
  hiddenTests: number;
  languages: string[];
  starterCode: Record<string, string>;
  lastLanguage?: string | null;
  lastCode?: string | null;
  solutionUnlocked: boolean;
  solutionUnlockAttempts: number;
  solution?: string | null;
  solutionLanguage?: string | null;
}

export interface PracticeItemView {
  id: string;
  subjectKey: string;
  subjectTitle: string;
  topicKey: string;
  topicTitle: string;
  level: PracticeLevel | '';
  kind: PracticeKind;
  title: string;
  difficulty: PracticeDifficulty;
  status: PracticeStatus;
  attempts: number;
  mcq?: McqView | null;
  coding?: CodingView | null;
  previousId?: string | null;
  nextId?: string | null;
}

/** Admin → candidate profile: one practice question the candidate has answered or tried. */
export interface PracticeRecordRow {
  id: string;
  subjectKey: string;
  subjectTitle: string;
  topicTitle: string;
  kind: PracticeKind;
  title: string;
  difficulty: PracticeDifficulty;
  status: PracticeStatus;
  attempts: number;
  solvedAt?: string | null;
}

/** One MCQ answered wrong, for the revision list. */
export interface MistakeItem {
  itemId: string;
  title: string;
  subjectKey: string;
  subjectTitle: string;
  topicKey: string;
  topicTitle: string;
}

export interface McqAnswerResult {
  correct: boolean;
  correctIndex: number;
  explanation: string;
  item: ItemSummary;
  newBadges: Badge[];
}

export interface CaseResult {
  index: number;
  hidden: boolean;
  input?: string | null;
  expectedOutput?: string | null;
  actualOutput?: string | null;
  status: string;
  passed: boolean;
  errorMessage?: string | null;
  hint?: string | null;
  durationMs: number;
}

export interface CodeRunResult {
  submission: boolean;
  status: string;
  compileError?: string | null;
  passed: number;
  total: number;
  cases: CaseResult[];
  solved: boolean;
  item?: ItemSummary | null;
  newBadges: Badge[];
  solution?: string | null;
}

export const LEVEL_LABEL: Record<PracticeLevel, string> = {
  BASIC: 'Basic',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
};

export const LANGUAGE_LABEL: Record<string, string> = {
  java: 'Java',
  python: 'Python 3',
  javascript: 'JavaScript',
  cpp: 'C++',
  c: 'C',
};

/** Monaco language ids for the engine's language keys. */
export const MONACO_LANGUAGE: Record<string, string> = {
  java: 'java',
  python: 'python',
  javascript: 'javascript',
  cpp: 'cpp',
  c: 'c',
};

export const STATUS_LABEL: Record<PracticeStatus, string> = {
  NOT_STARTED: 'Not started',
  ATTEMPTED: 'Attempted',
  SOLVED: 'Solved',
};

// ── Tutorial chapter (W3Schools style) ─────────────────────────────────────

export interface LessonExample {
  code: string;
  language: string;
  explanation?: string | null;
  /** Real output from running the example on the platform; null when not runnable. */
  output?: string | null;
}

export interface LessonSection {
  heading: string;
  body: string;
  example?: LessonExample | null;
}

export interface InterviewQa {
  question: string;
  answer: string;
}

export interface LessonView {
  subjectKey: string;
  subjectTitle: string;
  topicKey: string;
  title: string;
  level: PracticeLevel;
  /** Examples can be run with "Try it yourself". */
  runnable: boolean;
  language?: string | null;
  intro: string;
  sections: LessonSection[];
  keyPoints: string[];
  commonMistakes: string[];
  interviewQuestions: InterviewQa[];
  previousTopicKey?: string | null;
  previousTitle?: string | null;
  nextTopicKey?: string | null;
  nextTitle?: string | null;
}

export interface PlaygroundResult {
  status: string;
  output: string;
  error?: string | null;
  durationMs: number;
}

// ── Interview roadmap → tutorial ────────────────────────────────────────────

/** Why a chapter is suggested: a gap from the interview, low practice accuracy, or simply next. */
export type ChapterTipSource = 'INTERVIEW' | 'PRACTICE' | 'NEXT';

export interface ChapterTip {
  topicKey: string;
  title: string;
  level: PracticeLevel;
  source: ChapterTipSource;
  reason: string;
  accuracy: number | null;
  mastered: boolean;
}

/** Where a roadmap skill is taught in Job-ready skills, and the chapters to cover most. */
export interface SkillLink {
  skillName: string;
  subjectKey: string;
  subjectTitle: string;
  chaptersMastered: number;
  chaptersTotal: number;
  chapters: ChapterTip[];
  /** Every chapter of the tutorial, Basic → Advanced, with progress. */
  path: ChapterRef[];
}

export interface ChapterRef {
  topicKey: string;
  title: string;
  level: PracticeLevel;
  started: boolean;
  mastered: boolean;
  accuracy: number | null;
  /** One of the chapters to cover most (from the interview or weak practice). */
  suggested: boolean;
}
