/**
 * Types for the redesigned Developer Roadmaps experience inside Learn → Job-ready skills.
 */

export type RoadmapCategoryId =
  | 'all'
  | 'beginners'
  | 'web'
  | 'frameworks'
  | 'languages'
  | 'ai-ml'
  | 'devops'
  | 'mobile'
  | 'databases'
  | 'cs'
  | 'management'
  | 'game'
  | 'design'
  | 'blockchain'
  | 'cybersecurity'
  | 'best-practices';

export type NodeRecommendation = 'recommended' | 'alternative' | 'optional' | 'none';

export type NodeProgressStatus = 'pending' | 'learning' | 'done' | 'skip';

export interface RoadmapCategory {
  id: RoadmapCategoryId;
  label: string;
  description?: string;
}

export interface RoadmapNodeDef {
  id: string;
  title: string;
  /** Links into skillDetails.ts (falls back to node id/title generator if absent). */
  detailKey?: string;
  recommendation?: NodeRecommendation;
  /** Optional RightPath backend PracticeCatalog subject key (e.g. 'git', 'react', 'web'). */
  subjectKey?: string;
  /** Optional RightPath backend topic key inside that subject (e.g. 'git-intro'). */
  topicKey?: string;
  /** Optional sub-roadmap id to jump into (e.g. 'git-and-github', 'javascript'). */
  linkedRoadmapId?: string;
  /** Short one-line summary for tooltip / quick glance. */
  summary?: string;
}

export interface RoadmapBranchGroup {
  id: string;
  /** Optional label drawn inside/below the bordered group container. */
  label?: string;
  /** Label placement matches roadmap.sh (e.g. 'Component Basics' below, 'Basic Hooks' above). */
  labelPosition?: 'top' | 'bottom';
  /** Optional header node rendered at the top of the group (e.g. 'Functional Components'). */
  headerNode?: RoadmapNodeDef;
  nodes: RoadmapNodeDef[];
  /** Number of columns inside the bordered container (1 or 2). */
  columns?: 1 | 2;
}

export interface RoadmapNoteBox {
  side: 'left' | 'right';
  text: string;
  linkLabel?: string;
  linkedRoadmapId?: string;
}

export interface RoadmapSectionDef {
  id: string;
  /** Yellow central spine milestone node. */
  milestone: RoadmapNodeDef;
  /** Optional prerequisite pill above the milestone (e.g. purple 'JavaScript Roadmap'). */
  prerequisite?: {
    label: string;
    linkedRoadmapId?: string;
    subjectKey?: string;
  };
  leftBranches?: RoadmapBranchGroup[];
  rightBranches?: RoadmapBranchGroup[];
  leftNote?: RoadmapNoteBox;
  rightNote?: RoadmapNoteBox;
}

export interface RoadmapProject {
  id: string;
  title: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  description: string;
  skills: string[];
  requirements: string[];
  estimatedHours: string;
}

export interface RoadmapDefinition {
  id: string;
  title: string;
  subtitle: string;
  categories: RoadmapCategoryId[];
  /** Primary section heading shown in the Developer Roadmaps directory. */
  primaryGroup: RoadmapCategoryId;
  /** Optional year/tag line inside the header. */
  headline?: string;
  /** Intro note cards shown at the top beside the legend box. */
  topNotes?: {
    left?: RoadmapNoteBox;
    right?: RoadmapNoteBox;
  };
  /** Optional prerequisite purple pill on the spine before the first milestone. */
  prerequisite?: {
    label: string;
    linkedRoadmapId?: string;
    subjectKey?: string;
  };
  /** Optional RightPath PracticeCatalog subject key. */
  subjectKey?: string;
  /** Visual spine heading text (e.g. 'React', 'Frontend'). */
  spineTitle?: string;
  /** Extra label shown in the top-left badge if custom/generated. */
  isCustom?: boolean;
  sections: RoadmapSectionDef[];
  projects?: RoadmapProject[];
}

export interface SkillCodeSnippet {
  title: string;
  language: string;
  code: string;
  explanation?: string;
}

export interface SkillResource {
  title: string;
  type: 'Official Docs' | 'Guide' | 'Interactive' | 'Article' | 'Video';
  url: string;
  description?: string;
}

export interface SkillInterviewQa {
  question: string;
  answer: string;
}

export interface SkillDetailContent {
  key: string;
  title: string;
  category: string;
  tagline: string;
  overview: string[];
  coreConcepts: { title: string; description: string }[];
  examples?: SkillCodeSnippet[];
  workflow?: { step: string; detail: string }[];
  bestPractices: string[];
  commonMistakes?: string[];
  interviewQuestions: SkillInterviewQa[];
  resources: SkillResource[];
  subjectKey?: string;
  topicKey?: string;
  linkedRoadmapId?: string;
}

export interface TopicMcqQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface TopicQuizResult {
  score: number;
  total: number;
  percent: number;
  passed: boolean;
  submittedAt: string;
  answers: Record<string, number>;
}

export interface RoadmapUserProgress {
  bookmarks: string[];
  /** roadmapId -> nodeId -> status */
  nodeStatus: Record<string, Record<string, NodeProgressStatus>>;
  /** roadmapId -> nodeId -> latest MCQ test result */
  quizResults: Record<string, Record<string, TopicQuizResult>>;
  /** roadmapId -> nodeId -> personal notes markdown/text */
  notes?: Record<string, Record<string, string>>;
  customRoadmaps: RoadmapDefinition[];
}
