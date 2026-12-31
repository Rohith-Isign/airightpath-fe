import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  ClipboardCheck,
  Code2,
  Copy,
  Download,
  Gauge,
  Globe,
  Hand,
  HelpCircle,
  Lightbulb,
  ListChecks,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  NotebookPen,
  Pause,
  Play,
  Plus,
  Radio,
  Save,
  Send,
  Sparkles,
  Square,
  Target,
  Trash2,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AIAvatar } from '@/components/interview/AIAvatar';
import type { TranscriptItem } from '@/components/learning/GrowPlanPanel';
import { LessonViewer } from '@/components/learning/LessonViewer';
import { NotesPanel } from '@/components/learning/NotesPanel';
import { PracticePanel } from '@/components/learning/PracticePanel';
import { RichText } from '@/components/learning/RichText';
import { TopicTestPanel } from '@/components/learning/TopicTestPanel';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { PlaybackAudioTelemetry } from '@/hooks/useAudioPlayback';
import { learningService } from '@/services/learning.service';
import type {
  GrowTaskItem,
  GrowTopicTracker,
  GrowTrackerUpdatePayload,
  LearningPlan,
  LearningTopic,
  PracticeQuestion,
  ProfessorSession,
  TopicProgressStatus,
  UnderstandingLevel,
} from '@/types/learning.types';

type PanelView = 'steps' | 'notes' | 'modules';
type TrackerFilter = 'remaining' | 'all' | 'completed';
type StageDrawer = null | 'lesson' | 'practice' | 'test' | 'transcript';
type LessonDrawerTab = 'lesson' | 'notes';

const UNDERSTANDING_LABELS: Record<
  UnderstandingLevel,
  { label: string; variant: 'success' | 'warning' | 'error' }
> = {
  STRONG: { label: 'Strong Understanding', variant: 'success' },
  DEVELOPING: { label: 'Developing', variant: 'warning' },
  NEEDS_REVIEW: { label: 'Needs Review', variant: 'error' },
};

const formatCaptionTime = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const TRACKER_STEPS = [
  {
    number: 1,
    title: 'Core Idea & Intuition',
    icon: Lightbulb,
    prompt: (t: LearningTopic) =>
      `Walk me through Step 1 (Core Idea) for "${t.title}" (${t.skillName}). Explain what it is, why it matters, and give one simple analogy.`,
  },
  {
    number: 2,
    title: 'Real-World / Code Example',
    icon: Code2,
    prompt: (t: LearningTopic) =>
      `Walk me through Step 2 (Real-World Example) for "${t.title}" (${t.skillName}). Give one clear practical example broken down step by step.`,
  },
  {
    number: 3,
    title: 'Common Mistakes & Traps',
    icon: AlertTriangle,
    prompt: (t: LearningTopic) =>
      `Walk me through Step 3 (Common Mistakes) for "${t.title}" (${t.skillName}). Show the top 2 mistakes candidates make and the right approach.`,
  },
  {
    number: 4,
    title: 'Quick Understanding Check',
    icon: HelpCircle,
    prompt: (t: LearningTopic) =>
      `Give me Step 4 (Quick Understanding Check) for "${t.title}" (${t.skillName}). Ask me ONE short conceptual question to check my understanding.`,
  },
  {
    number: 5,
    title: 'Interview Scenario Practice',
    icon: Target,
    prompt: (t: LearningTopic) =>
      `Walk me through Step 5 (Interview Scenario) for "${t.title}" (${t.skillName}). Ask me one realistic interview question and evaluate my answer.`,
  },
] as const;

const OBJECTIVES_PREFIX = 'rightpath:grow-objectives:v1:';
const STEPS_PREFIX = 'rightpath:grow-steps:v1:';
const TASKS_PREFIX = 'rightpath:grow-tasks:v1:';

const readJson = <T,>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

const writeJson = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
};

interface GrowImmersiveStageProps {
  plan: LearningPlan | null;
  selectedTopic: LearningTopic | null;
  session: ProfessorSession | null;
  history?: ProfessorSession[];
  effectiveDifficultyLabel: string;
  languageCode: string;
  languageName: string;
  languages: ReadonlyArray<{ code: string; label: string; backendName: string }>;
  voiceSpeed: number;
  voiceSpeeds: readonly number[];
  voiceEnabled: boolean;
  liveVoiceMode: boolean;
  isSpeaking: boolean;
  isRecording: boolean;
  isBusy: boolean;
  isPaused: boolean;
  startingSession: boolean;
  endingSession: boolean;
  playbackAmplitude: number;
  playbackTelemetryRef: React.RefObject<PlaybackAudioTelemetry>;
  avatarStatus: string;
  interimTranscript: string;
  latestCaption: string | null;
  onChangeLanguage: (code: string) => void;
  onChangeSpeed: (speed: number) => void;
  onToggleVoice: () => void;
  onToggleLiveVoice: () => void;
  onToggleMic: () => void;
  onInterrupt: () => void;
  onHearAgain: () => void;
  onTogglePause: () => void;
  onStartSession: (topicId: string) => void;
  onEndSession: () => void;
  onSelectTopic: (topicId: string) => void;
  onSubmitDoubt: (text: string) => void;
  /** Submits a scored coaching answer during an active session (optional fallback to doubt). */
  onSubmitAnswer?: (text: string) => void;
  /** Keeps parent voice/Live Voice composer mode synced with the Full Screen Answer/Doubt toggle. */
  onComposerModeChange?: (mode: 'answer' | 'doubt') => void;
  onExitFullScreen: () => void;
  /** IDs of modules whose related steps & tasks are all completed in Grow. */
  manualCompletedIds?: string[];
  /** Called automatically when a topic's subtasks become all done (or incomplete again). */
  onSyncTopicCompleted?: (topicId: string, done: boolean) => void;
  /** Database-persisted Grow tracker records keyed by topic ID. */
  trackersByTopic?: Record<string, GrowTopicTracker>;
  /** True once the initial DB tracker fetch has settled (prevents premature overwrites). */
  trackersLoaded?: boolean;
  /** Notifies parent when a topic tracker row is saved to the DB. */
  onTrackerSaved?: (saved: GrowTopicTracker) => void;
  /** Propagates Learn topic status / test score updates (e.g. passing a Topic Test in drawer). */
  onTopicStatusChange?: (id: string, status: TopicProgressStatus, testScore?: number) => void;
  /** Full chronological transcript (coaching turns + unscored side doubts). */
  transcriptItems?: TranscriptItem[];
  copiedTranscript?: boolean;
  onCopyTranscript?: () => void;
  onDownloadTranscript?: () => void;
  /** Gentle inline reminder shown inside the stage (never covers top controls or Course Tracker). */
  focusReminder?: string | null;
  onDismissFocusReminder?: () => void;
}

/**
 * Immersive full-screen AI Professor stage for Grow Focus Mode.
 *
 * Left / main area: only Prof. Aria's avatar (with live voice, lip-sync, caption
 * bar, and compact floating voice controls).
 * Right panel: unified step-by-step tracker covering:
 * - Current Module Steps (1–5 interactive walkthrough, real objectives, practice
 *   questions, lesson/test status, AI Professor status, and personal tasks)
 * - Modules Overview (remaining vs completed roadmap modules with progress bar)
 */
export function GrowImmersiveStage({
  plan,
  selectedTopic,
  session,
  history = [],
  effectiveDifficultyLabel,
  languageCode,
  languageName,
  languages,
  voiceSpeed,
  voiceSpeeds,
  voiceEnabled,
  liveVoiceMode,
  isSpeaking,
  isRecording,
  isBusy,
  isPaused,
  startingSession,
  endingSession,
  playbackAmplitude,
  playbackTelemetryRef,
  avatarStatus,
  interimTranscript,
  latestCaption,
  onChangeLanguage,
  onChangeSpeed,
  onToggleVoice,
  onToggleLiveVoice,
  onToggleMic,
  onInterrupt,
  onHearAgain,
  onTogglePause,
  onStartSession,
  onEndSession,
  onSelectTopic,
  onSubmitDoubt,
  onSubmitAnswer,
  onComposerModeChange,
  onExitFullScreen,
  manualCompletedIds = [],
  onSyncTopicCompleted,
  trackersByTopic = {},
  trackersLoaded = true,
  onTrackerSaved,
  onTopicStatusChange,
  transcriptItems = [],
  copiedTranscript = false,
  onCopyTranscript,
  onDownloadTranscript,
  focusReminder = null,
  onDismissFocusReminder,
}: Readonly<GrowImmersiveStageProps>) {
  const [panelView, setPanelView] = useState<PanelView>('steps');
  const [filter, setFilter] = useState<TrackerFilter>('remaining');
  const [composerMode, setComposerMode] = useState<'answer' | 'doubt'>('answer');
  const [composerOpen, setComposerOpen] = useState(true);
  const [doubtText, setDoubtText] = useState('');
  const [activeDrawer, setActiveDrawer] = useState<StageDrawer>(null);
  const [lessonTab, setLessonTab] = useState<LessonDrawerTab>('lesson');
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [syncState, setSyncState] = useState<'idle' | 'saving' | 'saved' | 'offline'>('idle');
  const drawerBodyRef = useRef<HTMLDivElement | null>(null);
  const transcriptDrawerEndRef = useRef<HTMLDivElement | null>(null);
  const conversationEndRef = useRef<HTMLDivElement | null>(null);

  // Real practice question stats for the selected topic
  const [practiceQuestions, setPracticeQuestions] = useState<PracticeQuestion[]>([]);
  const [loadingPractice, setLoadingPractice] = useState(false);

  // Per-topic checked objectives, completed steps (1-5), & personal tasks (synced to DB with localStorage fallback)
  const [checkedObjectives, setCheckedObjectives] = useState<number[]>([]);
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);
  const [personalTasks, setPersonalTasks] = useState<GrowTaskItem[]>([]);
  const [newTaskText, setNewTaskText] = useState('');
  const [hydratedTopicId, setHydratedTopicId] = useState<string | null>(null);

  const loadPractice = useCallback((topicId: string) => {
    setLoadingPractice(true);
    return learningService
      .getPractice(topicId)
      .then((items) => {
        setPracticeQuestions(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        setPracticeQuestions([]);
      })
      .finally(() => {
        setLoadingPractice(false);
      });
  }, []);

  const persistTracker = useCallback(
    (topicId: string, payload: GrowTrackerUpdatePayload) => {
      setSyncState('saving');
      void learningService
        .saveGrowTracker(topicId, payload)
        .then((saved) => {
          onTrackerSaved?.(saved);
          setSyncState('saved');
        })
        .catch(() => {
          setSyncState('offline');
        });
    },
    [onTrackerSaved],
  );

  // Hydrate objectives, completed steps, & tasks from DB tracker row (with localStorage fallback)
  useEffect(() => {
    const id = selectedTopic?.id;
    if (!id) {
      setPracticeQuestions([]);
      setCheckedObjectives([]);
      setCompletedSteps([]);
      setPersonalTasks([]);
      setHydratedTopicId(null);
      return;
    }

    const dbRow = trackersByTopic[id];
    if (dbRow) {
      setCheckedObjectives(dbRow.checkedObjectives ?? []);
      setCompletedSteps(dbRow.completedSteps ?? []);
      setPersonalTasks(dbRow.personalTasks ?? []);
      writeJson(`${OBJECTIVES_PREFIX}${id}`, dbRow.checkedObjectives ?? []);
      writeJson(`${STEPS_PREFIX}${id}`, dbRow.completedSteps ?? []);
      writeJson(`${TASKS_PREFIX}${id}`, dbRow.personalTasks ?? []);
    } else {
      setCheckedObjectives(readJson<number[]>(`${OBJECTIVES_PREFIX}${id}`, []));
      setCompletedSteps(readJson<number[]>(`${STEPS_PREFIX}${id}`, []));
      setPersonalTasks(readJson<GrowTaskItem[]>(`${TASKS_PREFIX}${id}`, []));
    }

    if (trackersLoaded) {
      setHydratedTopicId(id);
    }
  }, [selectedTopic?.id, trackersByTopic, trackersLoaded]);

  // Fetch practice questions whenever topic changes
  useEffect(() => {
    const id = selectedTopic?.id;
    if (!id) return;
    let cancelled = false;
    setLoadingPractice(true);
    learningService
      .getPractice(id)
      .then((items) => {
        if (!cancelled) setPracticeQuestions(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        if (!cancelled) setPracticeQuestions([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingPractice(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedTopic?.id]);

  // Close drawer on Escape
  useEffect(() => {
    if (!activeDrawer) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeDrawer === 'practice' && selectedTopic) {
          void loadPractice(selectedTopic.id);
        }
        setActiveDrawer(null);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [activeDrawer, selectedTopic, loadPractice]);

  // Auto-scroll transcript drawer when opened or new turns arrive
  useEffect(() => {
    if (activeDrawer === 'transcript') {
      transcriptDrawerEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeDrawer, transcriptItems.length, interimTranscript]);

  const closeDrawer = useCallback(() => {
    if (activeDrawer === 'practice' && selectedTopic) {
      void loadPractice(selectedTopic.id);
    }
    setActiveDrawer(null);
  }, [activeDrawer, selectedTopic, loadPractice]);

  const toggleObjective = (index: number) => {
    if (!selectedTopic) return;
    setCheckedObjectives((prev) => {
      const next = prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index];
      writeJson(`${OBJECTIVES_PREFIX}${selectedTopic.id}`, next);
      persistTracker(selectedTopic.id, { checkedObjectives: next });
      return next;
    });
  };

  const addPersonalTask = () => {
    const trimmed = newTaskText.trim();
    if (!selectedTopic || !trimmed) return;
    const item: GrowTaskItem = { id: `${Date.now()}`, text: trimmed, done: false };
    setPersonalTasks((prev) => {
      const next = [...prev, item];
      writeJson(`${TASKS_PREFIX}${selectedTopic.id}`, next);
      persistTracker(selectedTopic.id, { personalTasks: next });
      return next;
    });
    setNewTaskText('');
  };

  const togglePersonalTask = (taskId: string) => {
    if (!selectedTopic) return;
    setPersonalTasks((prev) => {
      const next = prev.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t));
      writeJson(`${TASKS_PREFIX}${selectedTopic.id}`, next);
      persistTracker(selectedTopic.id, { personalTasks: next });
      return next;
    });
  };

  const removePersonalTask = (taskId: string) => {
    if (!selectedTopic) return;
    setPersonalTasks((prev) => {
      const next = prev.filter((t) => t.id !== taskId);
      writeJson(`${TASKS_PREFIX}${selectedTopic.id}`, next);
      persistTracker(selectedTopic.id, { personalTasks: next });
      return next;
    });
  };

  const allTopics = useMemo(() => plan?.topics ?? [], [plan]);

  // Only subtasks belonging to the SAME concept (skillName) appear in the second tab.
  const activeConceptName = selectedTopic?.skillName ?? null;
  const conceptTopics = useMemo(() => {
    if (!selectedTopic) return allTopics;
    const wanted = selectedTopic.skillName.trim().toLowerCase();
    return allTopics.filter((t) => t.skillName.trim().toLowerCase() === wanted);
  }, [allTopics, selectedTopic]);

  const completedSessionByTopic = useMemo(() => {
    const map = new Map<string, ProfessorSession>();
    for (const h of history) {
      if (h.status === 'COMPLETED' && !map.has(h.topicId)) {
        map.set(h.topicId, h);
      }
    }
    if (session?.status === 'COMPLETED') {
      map.set(session.topicId, session);
    }
    return map;
  }, [history, session]);

  const allTasksDoneSet = useMemo(() => new Set(manualCompletedIds), [manualCompletedIds]);

  // Strict completion rule: a module/subtask is Done ONLY when:
  // 1. Learn topic test passed (topic.status === 'COMPLETED'), OR
  // 2. Every step & task belonging to it has been completed (never just because a chat ended).
  const isTopicCompleted = useMemo(
    () => (t: LearningTopic) => t.status === 'COMPLETED' || allTasksDoneSet.has(t.id),
    [allTasksDoneSet],
  );

  // Step progress for the selected module from the active or past coaching session
  const sessionOnSelected = Boolean(selectedTopic && session && session.topicId === selectedTopic.id);
  const latestTopicSession = useMemo(() => {
    if (sessionOnSelected && session) return session;
    if (!selectedTopic) return null;
    return history.find((h) => h.topicId === selectedTopic.id) ?? null;
  }, [sessionOnSelected, session, history, selectedTopic]);

  const markStepCompleted = useCallback(
    (stepNumber: number) => {
      if (!selectedTopic) return;
      setCompletedSteps((prev) => {
        if (prev.includes(stepNumber)) return prev;
        const next = [...prev, stepNumber].sort((a, b) => a - b);
        writeJson(`${STEPS_PREFIX}${selectedTopic.id}`, next);
        persistTracker(selectedTopic.id, { completedSteps: next });
        return next;
      });
    },
    [selectedTopic, persistTracker],
  );

  const toggleStepCompleted = useCallback(
    (stepNumber: number) => {
      if (!selectedTopic) return;
      setCompletedSteps((prev) => {
        const next = prev.includes(stepNumber)
          ? prev.filter((n) => n !== stepNumber)
          : [...prev, stepNumber].sort((a, b) => a - b);
        writeJson(`${STEPS_PREFIX}${selectedTopic.id}`, next);
        persistTracker(selectedTopic.id, { completedSteps: next });
        return next;
      });
    },
    [selectedTopic, persistTracker],
  );

  const sessionStepsDone = useMemo(() => {
    if (!latestTopicSession) return 0;
    if (latestTopicSession.status === 'COMPLETED') return TRACKER_STEPS.length;
    const progressed = latestTopicSession.turns.filter(
      (t) =>
        t.role === 'candidate' &&
        (t.understandingLevel === 'STRONG' || t.understandingLevel === 'DEVELOPING'),
    ).length;
    return Math.min(TRACKER_STEPS.length, progressed);
  }, [latestTopicSession]);

  const completedStepSet = useMemo(() => {
    const set = new Set<number>(completedSteps);
    for (let i = 1; i <= sessionStepsDone; i += 1) {
      set.add(i);
    }
    return set;
  }, [completedSteps, sessionStepsDone]);

  const completedStepsCount = useMemo(
    () => TRACKER_STEPS.filter((s) => completedStepSet.has(s.number)).length,
    [completedStepSet],
  );

  const nextPendingStep = useMemo(
    () => TRACKER_STEPS.find((s) => !completedStepSet.has(s.number)) ?? null,
    [completedStepSet],
  );

  const lastCompletedStep = useMemo(() => {
    for (let i = TRACKER_STEPS.length - 1; i >= 0; i -= 1) {
      if (completedStepSet.has(TRACKER_STEPS[i].number)) return TRACKER_STEPS[i];
    }
    return null;
  }, [completedStepSet]);

  const practiceStats = useMemo(() => {
    const total = practiceQuestions.length;
    const answered = practiceQuestions.filter((q) => q.selectedIndex != null).length;
    const correct = practiceQuestions.filter((q) => q.correct === true).length;
    return { total, answered, correct };
  }, [practiceQuestions]);

  // Overall step-by-step completion percentage for the selected topic (checklist summary)
  const checklistSummary = useMemo(() => {
    if (!selectedTopic) return { done: 0, total: 0, pct: 0, allDone: false };
    const objectivesCount = selectedTopic.objectives?.length ?? 0;
    const objectivesDone = checkedObjectives.filter((i) => i < objectivesCount).length;
    const tasksDone = personalTasks.filter((t) => t.done).length;
    const milestonesTotal = 2 + (practiceStats.total > 0 ? 1 : 0) + (selectedTopic.lessonReady ? 1 : 0);
    const milestonesDone =
      (latestTopicSession?.status === 'COMPLETED' ? 1 : 0) +
      (selectedTopic.testScore != null && selectedTopic.testScore >= 70 ? 1 : 0) +
      (practiceStats.total > 0 && practiceStats.answered >= practiceStats.total ? 1 : 0) +
      (selectedTopic.lessonReady && selectedTopic.status !== 'NOT_STARTED' ? 1 : 0);
    const total = TRACKER_STEPS.length + objectivesCount + personalTasks.length + milestonesTotal;
    const done = completedStepsCount + objectivesDone + tasksDone + milestonesDone;
    const allDone =
      selectedTopic.status === 'COMPLETED' || (total > 0 && !loadingPractice && done >= total);
    return { done, total, pct: total > 0 ? Math.round((done * 100) / total) : 0, allDone };
  }, [
    selectedTopic,
    checkedObjectives,
    personalTasks,
    practiceStats,
    latestTopicSession,
    completedStepsCount,
    loadingPractice,
  ]);

  // Auto-mark selected subtask Done ONLY once every related step & task is finished
  // (or move it back to Remaining if a task is added/unchecked). Wait until DB tracker
  // state has hydrated so we never overwrite saved progress on initial mount.
  useEffect(() => {
    if (!selectedTopic || loadingPractice || !trackersLoaded || hydratedTopicId !== selectedTopic.id || !onSyncTopicCompleted) return;
    if (selectedTopic.status === 'COMPLETED') return;
    const currentlyStored = allTasksDoneSet.has(selectedTopic.id);
    if (checklistSummary.allDone !== currentlyStored) {
      onSyncTopicCompleted(selectedTopic.id, checklistSummary.allDone);
    }
  }, [
    selectedTopic,
    loadingPractice,
    trackersLoaded,
    hydratedTopicId,
    checklistSummary.allDone,
    allTasksDoneSet,
    onSyncTopicCompleted,
  ]);

  // Counts strictly within the active concept's subtasks
  const completedCount = useMemo(
    () => conceptTopics.filter((t) => isTopicCompleted(t)).length,
    [conceptTopics, isTopicCompleted],
  );
  const remainingCount = Math.max(0, conceptTopics.length - completedCount);
  const percentComplete =
    conceptTopics.length > 0 ? Math.round((completedCount * 100) / conceptTopics.length) : 0;

  const visibleTopics = useMemo(() => {
    if (filter === 'remaining') return conceptTopics.filter((t) => !isTopicCompleted(t));
    if (filter === 'completed') return conceptTopics.filter((t) => isTopicCompleted(t));
    return conceptTopics;
  }, [conceptTopics, filter, isTopicCompleted]);

  const sessionActiveUnpaused = Boolean(session?.status === 'ACTIVE' && !isPaused && onSubmitAnswer);
  const effectiveComposerMode: 'answer' | 'doubt' = sessionActiveUnpaused ? composerMode : 'doubt';

  const switchComposerMode = useCallback(
    (mode: 'answer' | 'doubt') => {
      setComposerMode(mode);
      onComposerModeChange?.(mode);
    },
    [onComposerModeChange],
  );

  // Recent interactive Q&A messages shown directly inside the stage conversation card
  const recentConversation = useMemo(() => {
    const limit = captionExpanded ? 8 : 3;
    return transcriptItems.slice(-limit);
  }, [transcriptItems, captionExpanded]);

  // Auto-scroll live conversation card whenever a new question, reply, or thinking state appears
  useEffect(() => {
    conversationEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [recentConversation.length, isBusy]);

  const sendComposerMessage = () => {
    const trimmed = doubtText.trim();
    if (!trimmed) return;
    if (effectiveComposerMode === 'answer' && onSubmitAnswer) {
      onSubmitAnswer(trimmed);
    } else {
      onSubmitDoubt(trimmed);
    }
    setDoubtText('');
  };

  const quickDoubtChips = useMemo(() => {
    if (!selectedTopic) return [];
    return [
      {
        label: 'Simpler example',
        prompt: `Can you explain "${selectedTopic.title}" (${selectedTopic.skillName}) with an even simpler everyday example?`,
      },
      {
        label: 'Code example',
        prompt: `Show me one short, practical code example for "${selectedTopic.title}" (${selectedTopic.skillName}) and explain each line.`,
      },
      {
        label: 'Why it matters',
        prompt: `In real projects and interviews, why is "${selectedTopic.title}" (${selectedTopic.skillName}) important?`,
      },
      {
        label: 'Common mistakes',
        prompt: `What are the most common mistakes beginners make with "${selectedTopic.title}" (${selectedTopic.skillName})?`,
      },
      {
        label: 'Quiz me',
        prompt: `Ask me one quick interactive question about "${selectedTopic.title}" (${selectedTopic.skillName}) to test my understanding.`,
      },
    ];
  }, [selectedTopic]);

  const cleanCaption = useMemo(() => {
    if (!latestCaption) return null;
    return latestCaption.replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
  }, [latestCaption]);

  const stageContent = (
    <div
      className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-[var(--background)]"
      role="region"
      aria-label="Grow Full Screen AI Professor Session"
    >
      {/* Slim immersive top bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 backdrop-blur sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${isPaused
              ? 'bg-[var(--warning)]'
              : isSpeaking
                ? 'animate-pulse bg-[var(--primary)]'
                : isRecording
                  ? 'animate-pulse bg-[var(--error)]'
                  : 'bg-emerald-500'
              }`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-sm font-bold text-[var(--text)]">
                {selectedTopic ? selectedTopic.title : 'AI Professor — Prof. Aria'}
              </h2>
              {selectedTopic && (
                <Badge variant="info" size="sm" className="shrink-0 whitespace-nowrap">
                  {selectedTopic.skillName}
                </Badge>
              )}
            </div>
            <p className="truncate text-[11px] text-[var(--textSecondary)]">
              {effectiveDifficultyLabel} · {languageName} · {voiceSpeed}× speed
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <label className="hidden h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 text-xs text-[var(--text)] sm:inline-flex">
            <Globe className="h-3.5 w-3.5 text-[var(--primary)]" />
            <select
              aria-label="Conversation language"
              value={languageCode}
              onChange={(e) => onChangeLanguage(e.target.value)}
              className="max-w-[110px] truncate bg-transparent text-xs font-medium text-[var(--text)] focus:outline-none"
            >
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </label>

          <label className="hidden h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 text-xs text-[var(--text)] md:inline-flex">
            <Gauge className="h-3.5 w-3.5 text-[var(--primary)]" />
            <select
              aria-label="Voice speed"
              value={voiceSpeed}
              onChange={(e) => onChangeSpeed(Number(e.target.value))}
              className="bg-transparent text-xs font-medium text-[var(--text)] focus:outline-none"
            >
              {voiceSpeeds.map((spd) => (
                <option key={spd} value={spd}>
                  {spd}×
                </option>
              ))}
            </select>
          </label>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onToggleVoice}
            leftIcon={voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          >
            <span className="hidden sm:inline">{voiceEnabled ? 'Voice On' : 'Muted'}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onExitFullScreen}
            leftIcon={<Minimize2 className="h-3.5 w-3.5" />}
          >
            <span className="hidden sm:inline">Exit Full Screen</span>
            <span className="sm:hidden">Exit</span>
          </Button>
        </div>
      </header>

      {/* Main split: 3-Zone Studio Coaching Stage (Left) + Polished Course Tracker (Right) */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left: Guaranteed non-clipping 3-zone vertical studio layout */}
        <section className="grow-immersive-avatar relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.08),transparent_58%)]">
          {/* Zone 1: Avatar Stage (flexes smoothly to available viewport height — never clips header or card) */}
          <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center px-4 pb-2 pt-3 sm:px-8">
            {/* Gentle inline focus reminder tucked bottom-left — never covers header or Course Tracker */}
            {focusReminder && (
              <div
                role="status"
                className="absolute bottom-3 left-4 z-10 flex max-w-xs items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/95 px-3 py-1.5 text-[11px] font-medium text-amber-900 shadow-sm backdrop-blur dark:border-amber-800/70 dark:bg-amber-950/85 dark:text-amber-200"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
                <span className="min-w-0 flex-1">{focusReminder}</span>
                {onDismissFocusReminder && (
                  <button
                    type="button"
                    onClick={onDismissFocusReminder}
                    aria-label="Dismiss reminder"
                    className="shrink-0 rounded p-0.5 text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/50"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}

            {/* Picture-in-picture square camera self-view (preview only — never records or uploads) */}
            <CandidateCameraPreview />

            <div className="flex w-full max-w-[760px] flex-col items-center">
              <AIAvatar
                size="xl"
                layout="stacked"
                interviewerName="Prof. Aria"
                roundLabel={`AI Professor · ${effectiveDifficultyLabel} · ${languageName} · ${voiceSpeed}×`}
                isSpeaking={isSpeaking}
                isThinking={isBusy}
                isListening={isRecording}
                amplitude={playbackAmplitude}
                playbackTelemetryRef={playbackTelemetryRef}
                statusLabel={avatarStatus}
                statusHint={
                  isPaused
                    ? 'Resume anytime or ask a quick doubt below'
                    : sessionOnSelected && session
                      ? `${session.topicTitle}`
                      : selectedTopic
                        ? `Ready: ${selectedTopic.title}`
                        : 'Choose a module on the right'
                }
              />
            </div>

            {/* Dedicated live voice listening pill */}
            {interimTranscript.trim() && (
              <div className="mt-2 flex w-full max-w-2xl items-center gap-2.5 rounded-full border border-[var(--primary)]/40 bg-[var(--surface)]/95 px-4 py-1.5 text-xs text-[var(--primary)] shadow-sm backdrop-blur">
                <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[var(--primary)]" />
                <span className="min-w-0 flex-1 truncate font-medium italic">
                  Listening: &ldquo;{interimTranscript.trim()}&rdquo;
                </span>
              </div>
            )}
          </div>

          {/* Zone 2: Live Two-Way Conversation Card (pinned header + sleek scrollable messages) */}
          <div className="w-full max-w-3xl shrink-0 self-center px-4 pb-2.5 sm:px-6">
            <div className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 shadow-sm backdrop-blur">
              {/* Pinned Card Header — NEVER scrolls away */}
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)]/60 bg-[var(--background)]/75 px-4 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${isPaused
                      ? 'bg-amber-500'
                      : isSpeaking
                        ? 'animate-pulse bg-[var(--primary)]'
                        : isBusy
                          ? 'animate-pulse bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                    aria-hidden="true"
                  />
                  <span className="truncate text-[11px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">
                    Live Conversation
                  </span>
                  {isSpeaking && (
                    <span className="rounded-full bg-[var(--primary)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--primary)]">
                      Speaking
                    </span>
                  )}
                  {isBusy && !isSpeaking && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                      Thinking...
                    </span>
                  )}
                  {isPaused && !isBusy && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                      Paused
                    </span>
                  )}
                </div>

                {(latestCaption || transcriptItems.length > 0) && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCaptionExpanded((prev) => !prev)}
                      className="inline-flex h-6 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[10.5px] font-semibold text-[var(--textSecondary)] transition hover:border-[var(--primary)]/50 hover:text-[var(--primary)]"
                      title={captionExpanded ? 'Show compact view' : 'Expand recent conversation & code blocks'}
                    >
                      {captionExpanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
                      <span>{captionExpanded ? 'Compact' : 'Expand'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPanelView('notes')}
                      className={`inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[10.5px] font-semibold transition ${panelView === 'notes'
                        ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--textSecondary)] hover:border-[var(--primary)]/50 hover:text-[var(--primary)]'
                        }`}
                      title="Open live revision notes side-by-side while listening"
                    >
                      <NotebookPen className="h-3 w-3" />
                      <span className="hidden sm:inline">Notes</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveDrawer('transcript')}
                      className="inline-flex h-6 items-center gap-1 rounded-md border border-[var(--primary)]/30 bg-[var(--primary)]/10 px-2 text-[10.5px] font-semibold text-[var(--primary)] transition hover:bg-[var(--primary)]/15"
                      title="Open full transcript drawer with code formatting"
                    >
                      <MessageSquare className="h-3 w-3" />
                      <span>
                        Transcript{transcriptItems.length > 0 ? ` (${transcriptItems.length})` : ''}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Scrollable Message Pane */}
              <div
                className={`scrollbar-thin space-y-2.5 overflow-y-auto px-4 py-2.5 text-left transition-[max-height] duration-200 ${captionExpanded ? 'max-h-[240px]' : 'max-h-[132px]'
                  }`}
              >
                {recentConversation.length > 0 ? (
                  <>
                    {recentConversation.map((turn, idx) => {
                      const isLatestProf = turn.role === 'professor' && idx === recentConversation.length - 1;
                      return (
                        <div
                          key={turn.id}
                          className={`flex flex-col ${turn.role === 'candidate' ? 'items-end' : 'items-start'}`}
                        >
                          <div className="mb-0.5 flex items-center gap-1.5 px-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--textTertiary)]">
                              {turn.role === 'professor'
                                ? 'Prof. Aria'
                                : turn.kind === 'doubt'
                                  ? 'Your Doubt'
                                  : 'Your Answer'}
                            </span>
                            {turn.kind === 'doubt' && turn.role === 'candidate' && (
                              <span className="rounded-full bg-[var(--primary)]/10 px-1.5 py-px text-[9px] font-semibold text-[var(--primary)]">
                                Unscored
                              </span>
                            )}
                            {turn.understandingLevel && (
                              <Badge
                                variant={UNDERSTANDING_LABELS[turn.understandingLevel].variant}
                                size="sm"
                              >
                                {UNDERSTANDING_LABELS[turn.understandingLevel].label}
                              </Badge>
                            )}
                            {turn.createdAt && (
                              <span className="text-[10px] text-[var(--textTertiary)]">
                                {formatCaptionTime(turn.createdAt)}
                              </span>
                            )}
                          </div>
                          <div
                            className={`max-w-[92%] rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed ${turn.role === 'candidate'
                              ? turn.kind === 'doubt'
                                ? 'rounded-tr-sm border border-[var(--primary)]/25 bg-[var(--primary)]/10 text-[var(--text)]'
                                : 'rounded-tr-sm bg-[var(--primary)] text-white shadow-sm'
                              : 'rounded-tl-sm border border-[var(--border)]/80 bg-[var(--background)] text-[var(--text)]'
                              }`}
                          >
                            {turn.role === 'professor' ? (
                              captionExpanded || isLatestProf ? (
                                <div className={captionExpanded ? 'text-[13px]' : 'line-clamp-3 text-[13px]'}>
                                  <RichText text={turn.content} />
                                </div>
                              ) : (
                                <p className="line-clamp-2">{turn.content.replace(/[*_`#>]+/g, '').trim()}</p>
                              )
                            ) : (
                              <p className="whitespace-pre-wrap">{turn.content}</p>
                            )}
                          </div>
                          {turn.coachingTip && captionExpanded && (
                            <p className="mt-1 max-w-[90%] px-1 text-[11px] text-[var(--textSecondary)]">
                              <strong className="text-[var(--text)]">Tip:</strong> {turn.coachingTip}
                            </p>
                          )}
                        </div>
                      );
                    })}
                    {isBusy && (
                      <div className="flex items-start gap-2 rounded-2xl rounded-tl-sm border border-dashed border-[var(--primary)]/40 bg-[var(--primary)]/5 px-3.5 py-2 text-xs text-[var(--primary)]">
                        <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin" />
                        <span>
                          {effectiveComposerMode === 'doubt'
                            ? 'Prof. Aria is answering your doubt...'
                            : 'Prof. Aria is reviewing your answer and replying...'}
                        </span>
                      </div>
                    )}
                    <div ref={conversationEndRef} />
                  </>
                ) : latestCaption ? (
                  captionExpanded ? (
                    <div className="text-[13px] leading-relaxed">
                      <RichText text={latestCaption} />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setCaptionExpanded(true)}
                      className="line-clamp-3 w-full text-left text-[13.5px] leading-relaxed text-[var(--text)] transition hover:text-[var(--primary)]"
                      title="Click to expand full reply & code blocks"
                    >
                      {cleanCaption}
                    </button>
                  )
                ) : (
                  <p className="py-1.5 text-center text-xs text-[var(--textSecondary)]">
                    {selectedTopic
                      ? 'Ask any doubt below, tap a quick question chip, or click Start Session to begin.'
                      : 'Select a module from the tracker on the right to begin.'}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Zone 3: Anchored Studio Bottom Dock (Controls + Quick Chips + Composer) */}
          <div className="shrink-0 border-t border-[var(--border)]/70 bg-[var(--surface)]/85 px-4 pb-3 pt-2.5 backdrop-blur-md sm:px-6">
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
              {/* Quick-Doubt Chips Row */}
              {composerOpen && quickDoubtChips.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {quickDoubtChips.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        switchComposerMode('doubt');
                        onSubmitDoubt(chip.prompt);
                      }}
                      className="rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--textSecondary)] transition hover:border-[var(--primary)]/50 hover:bg-[var(--primary)]/10 hover:text-[var(--primary)] disabled:opacity-45"
                    >
                      + {chip.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Unified Response Composer */}
              {composerOpen && (
                <div className="flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-1.5 shadow-inner transition focus-within:border-[var(--primary)] focus-within:bg-[var(--surface)] focus-within:ring-2 focus-within:ring-[var(--primary)]/15">
                  {sessionActiveUnpaused && (
                    <div className="inline-flex shrink-0 items-center rounded-xl bg-[var(--surface)] p-0.5 shadow-xs">
                      <button
                        type="button"
                        onClick={() => switchComposerMode('answer')}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${effectiveComposerMode === 'answer'
                          ? 'bg-[var(--primary)] text-white shadow-sm'
                          : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                          }`}
                      >
                        Answer
                      </button>
                      <button
                        type="button"
                        onClick={() => switchComposerMode('doubt')}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${effectiveComposerMode === 'doubt'
                          ? 'bg-[var(--primary)] text-white shadow-sm'
                          : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                          }`}
                      >
                        Doubt
                      </button>
                    </div>
                  )}

                  <input
                    type="text"
                    value={doubtText}
                    onChange={(e) => setDoubtText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        sendComposerMessage();
                      }
                    }}
                    placeholder={
                      effectiveComposerMode === 'answer'
                        ? `Type your answer to Prof. Aria in ${languageName}...`
                        : `Ask any quick doubt in ${languageName} (unscored)...`
                    }
                    className="min-w-0 flex-1 bg-transparent px-2.5 py-1 text-sm text-[var(--text)] placeholder:text-[var(--textTertiary)] focus:outline-none"
                  />

                  <Button
                    type="button"
                    size="sm"
                    disabled={isBusy || !doubtText.trim()}
                    onClick={sendComposerMessage}
                    leftIcon={
                      isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )
                    }
                  >
                    {effectiveComposerMode === 'answer' ? 'Send' : 'Ask'}
                  </Button>
                </div>
              )}

              {/* Grouped Live Call Action Bar */}
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {selectedTopic && !sessionOnSelected ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={startingSession}
                    leftIcon={
                      startingSession ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )
                    }
                    onClick={() => onStartSession(selectedTopic.id)}
                  >
                    {startingSession ? 'Connecting...' : 'Start Session'}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant={isRecording ? 'danger' : 'primary'}
                    size="sm"
                    onClick={onToggleMic}
                    leftIcon={isRecording ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  >
                    {isRecording ? 'Stop Mic' : 'Speak'}
                  </Button>
                )}

                <Button
                  type="button"
                  variant={liveVoiceMode ? 'primary' : 'outline'}
                  size="sm"
                  onClick={onToggleLiveVoice}
                  leftIcon={<Radio className={`h-3.5 w-3.5 ${liveVoiceMode ? 'animate-pulse' : ''}`} />}
                >
                  {liveVoiceMode ? 'Live On' : 'Live Voice'}
                </Button>

                {selectedTopic && !sessionOnSelected && (
                  <Button
                    type="button"
                    variant={isRecording ? 'danger' : 'outline'}
                    size="sm"
                    onClick={onToggleMic}
                    leftIcon={isRecording ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  >
                    {isRecording ? 'Stop Mic' : 'Speak'}
                  </Button>
                )}

                <span className="mx-1 hidden h-4 w-px bg-[var(--border)] sm:inline-block" aria-hidden="true" />

                {isSpeaking && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={onInterrupt}
                    leftIcon={<Hand className="h-3.5 w-3.5" />}
                  >
                    Interrupt
                  </Button>
                )}

                {latestCaption && !isPaused && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onHearAgain}
                    leftIcon={<Volume2 className="h-3.5 w-3.5 text-[var(--primary)]" />}
                  >
                    Replay
                  </Button>
                )}

                <Button
                  type="button"
                  variant={composerOpen ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => {
                    if (composerOpen && effectiveComposerMode === 'doubt') {
                      setComposerOpen(false);
                    } else {
                      switchComposerMode('doubt');
                      setComposerOpen(true);
                    }
                  }}
                  leftIcon={<HelpCircle className="h-3.5 w-3.5 text-[var(--primary)]" />}
                >
                  Ask Doubt
                </Button>

                {session?.status === 'ACTIVE' && (
                  <>
                    <span className="mx-1 hidden h-4 w-px bg-[var(--border)] sm:inline-block" aria-hidden="true" />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={onTogglePause}
                      leftIcon={isPaused ? <Play className="h-3.5 w-3.5 text-[var(--primary)]" /> : <Pause className="h-3.5 w-3.5" />}
                    >
                      {isPaused ? 'Resume' : 'Pause'}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={endingSession}
                      onClick={onEndSession}
                      className="text-[var(--textSecondary)] hover:bg-red-50 hover:text-[var(--error)] dark:hover:bg-red-950/40"
                      leftIcon={<Square className="h-3.5 w-3.5" />}
                    >
                      {endingSession ? 'Finishing...' : 'Finish'}
                    </Button>
                  </>
                )}

                <span className="ml-auto hidden text-[10.5px] text-[var(--textTertiary)] md:inline">
                  {effectiveComposerMode === 'answer'
                    ? 'Enter to reply'
                    : 'Unscored doubt mode'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Step-by-Step Module & Task Tracker */}
        <aside
          className="flex max-h-[42vh] w-full shrink-0 flex-col border-t border-[var(--border)] bg-[var(--surface)] lg:max-h-none lg:w-[376px] lg:border-l lg:border-t-0 xl:w-[412px]"
          aria-label="Step-by-step module and task tracker"
        >
          {/* Slim Tracker Header & Mode Switch */}
          <div className="space-y-2.5 border-b border-[var(--border)] px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                <ListChecks className="h-4 w-4 text-[var(--primary)]" />
                Course Tracker
              </h3>
              <Badge variant={remainingCount === 0 ? 'success' : 'warning'} size="sm">
                {remainingCount === 0 ? 'All Done' : `${remainingCount} left`}
              </Badge>
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--background)] p-1">
              <button
                type="button"
                onClick={() => setPanelView('steps')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-xs font-semibold transition ${panelView === 'steps'
                  ? 'bg-[var(--primary)] text-white shadow-sm'
                  : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                  }`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>Steps</span>
              </button>
              <button
                type="button"
                onClick={() => setPanelView('notes')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-xs font-semibold transition ${panelView === 'notes'
                  ? 'bg-[var(--primary)] text-white shadow-sm'
                  : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                  }`}
              >
                <NotebookPen className="h-3.5 w-3.5 shrink-0" />
                <span>Notes</span>
              </button>
              <button
                type="button"
                onClick={() => setPanelView('modules')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-xs font-semibold transition ${panelView === 'modules'
                  ? 'bg-[var(--primary)] text-white shadow-sm'
                  : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                  }`}
              >
                <ListChecks className="h-3.5 w-3.5 shrink-0" />
                <span>Subtasks</span>
                <span
                  className={`rounded-full px-1.5 py-px text-[10px] font-bold leading-none ${panelView === 'modules'
                    ? 'bg-white/25 text-white'
                    : 'bg-[var(--surface)] text-[var(--textSecondary)]'
                    }`}
                >
                  {remainingCount}
                </span>
              </button>
            </div>

            {panelView === 'modules' && (
              <div className="space-y-2 pt-0.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--textSecondary)]">
                    <span className="truncate">
                      {activeConceptName ? (
                        <>
                          <strong className="text-[var(--text)]">{activeConceptName}</strong>: {completedCount}/
                          {conceptTopics.length} done
                        </>
                      ) : (
                        <>
                          <strong className="text-[var(--text)]">{completedCount}</strong> of {conceptTopics.length} done
                        </>
                      )}
                    </span>
                    <span className="shrink-0 font-semibold text-[var(--primary)]">{percentComplete}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--background)]">
                    <div
                      className="h-full rounded-full bg-[var(--primary)] transition-[width] duration-300"
                      style={{ width: `${percentComplete}%` }}
                    />
                  </div>
                </div>
                {conceptTopics.length > 0 && remainingCount === 0 && (
                  <div className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    {activeConceptName ? `${activeConceptName} concept completed` : 'All subtasks completed'}
                  </div>
                )}
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--background)] p-1">
                  {(
                    [
                      { key: 'remaining', label: `Remaining (${remainingCount})` },
                      { key: 'all', label: `All (${conceptTopics.length})` },
                      { key: 'completed', label: `Done (${completedCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setFilter(tab.key)}
                      className={`rounded-md px-1 py-1 text-[11px] font-semibold transition ${filter === tab.key
                        ? 'bg-[var(--primary)] text-white shadow-sm'
                        : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                        }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Scrollable Tracker Content */}
          <div className={`scrollbar-thin min-h-0 flex-1 overflow-y-auto p-3 ${panelView === 'notes' ? 'flex flex-col' : 'space-y-2.5'}`}>
            {panelView === 'notes' ? (
              selectedTopic ? (
                <LiveRevisionNotesPane
                  key={selectedTopic.id}
                  topic={selectedTopic}
                  latestCaption={latestCaption}
                />
              ) : (
                <p className="py-8 text-center text-xs text-[var(--textSecondary)]">
                  Pick a subtask first to take revision notes for it.
                </p>
              )
            ) : panelView === 'steps' ? (
              !selectedTopic ? (
                <p className="py-8 text-center text-xs text-[var(--textSecondary)]">
                  Switch to <strong>Subtasks</strong> to pick a module to track.
                </p>
              ) : (
                <>
                  {/* Concept Hero Card with integrated progress & stat pills */}
                  <div className="rounded-2xl border border-[var(--primary)]/20 bg-gradient-to-br from-emerald-50/70 via-[var(--surface)] to-[var(--surface)] p-3.5 shadow-xs dark:from-emerald-950/30">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="info" size="sm" className="shrink-0 whitespace-nowrap">
                        {selectedTopic.skillName}
                      </Badge>
                      <span className="rounded-full bg-[var(--background)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--textSecondary)]">
                        {selectedTopic.estimatedMinutes > 0 ? `~${selectedTopic.estimatedMinutes} min` : 'Self-paced'}
                      </span>
                    </div>
                    <h4 className="mt-2 text-[14px] font-bold leading-snug text-[var(--text)]">
                      {selectedTopic.title}
                    </h4>
                    {selectedTopic.conceptSummary && (
                      <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--textSecondary)]">
                        {selectedTopic.conceptSummary}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-[var(--background)] px-2 py-0.5 text-[10px] font-semibold text-[var(--textSecondary)]">
                        Steps {completedStepsCount}/5
                      </span>
                      {practiceStats.total > 0 && (
                        <span className="rounded-md bg-[var(--background)] px-2 py-0.5 text-[10px] font-semibold text-[var(--textSecondary)]">
                          Quiz {practiceStats.answered}/{practiceStats.total}
                        </span>
                      )}
                      {selectedTopic.testScore != null && (
                        <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                          Test {selectedTopic.testScore}%
                        </span>
                      )}
                    </div>
                    <div className="mt-2.5 space-y-1.5 border-t border-[var(--border)]/60 pt-2.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[var(--text)]">
                          {checklistSummary.done} / {checklistSummary.total} completed
                        </span>
                        <span
                          className={`font-bold ${checklistSummary.allDone ? 'text-[var(--success)]' : 'text-[var(--primary)]'
                            }`}
                        >
                          {checklistSummary.pct}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--background)]">
                        <div
                          className={`h-full rounded-full transition-[width] duration-300 ${checklistSummary.allDone
                            ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                            : 'bg-gradient-to-r from-[var(--primary)] to-emerald-400'
                            }`}
                          style={{ width: `${checklistSummary.pct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* 1. Step-by-Step Vertical Timeline */}
                  <TrackerAccordion
                    title="Step-by-Step Explanation"
                    badge={`${completedStepsCount}/5`}
                    done={completedStepsCount >= 5}
                    defaultOpen
                  >
                    <div className="space-y-2">
                      {/* Live transition indicator: never shows confusing backward arrows */}
                      {lastCompletedStep && nextPendingStep ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            switchComposerMode('doubt');
                            markStepCompleted(nextPendingStep.number);
                            onSubmitDoubt(nextPendingStep.prompt(selectedTopic));
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--primary)]/30 bg-[var(--primary)]/8 px-2.5 py-2 text-left text-[11px] transition hover:bg-[var(--primary)]/15 disabled:opacity-60"
                        >
                          <span className="min-w-0 truncate text-[var(--text)]">
                            {lastCompletedStep.number < nextPendingStep.number ? (
                              <>
                                <strong className="text-[var(--success)]">{lastCompletedStep.title}</strong>
                                <span className="mx-1.5 text-[var(--textTertiary)]">&rarr;</span>
                                <strong>{nextPendingStep.title}</strong>
                              </>
                            ) : (
                              <>
                                <span className="text-[var(--textSecondary)]">Up next: </span>
                                <strong>{nextPendingStep.title}</strong>
                              </>
                            )}
                          </span>
                          <span className="shrink-0 rounded-full bg-[var(--primary)] px-2 py-0.5 text-[10px] font-semibold text-white">
                            Next
                          </span>
                        </button>
                      ) : completedStepsCount >= TRACKER_STEPS.length ? (
                        <div className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          All 5 explanation steps completed
                        </div>
                      ) : null}

                      <div className="relative pl-1">
                        {TRACKER_STEPS.map((step, idx) => {
                          const StepIcon = step.icon;
                          const done = completedStepSet.has(step.number);
                          const active = !done && nextPendingStep?.number === step.number;
                          const isLast = idx === TRACKER_STEPS.length - 1;
                          return (
                            <div key={step.number} className="relative flex gap-2.5 pb-1.5 last:pb-0">
                              {!isLast && (
                                <span
                                  aria-hidden="true"
                                  className={`absolute bottom-0 left-[9px] top-5 w-[1.5px] ${done ? 'bg-[var(--success)]/60' : 'bg-[var(--border)]'
                                    }`}
                                />
                              )}
                              <button
                                type="button"
                                onClick={() => toggleStepCompleted(step.number)}
                                title={done ? `Unmark Step ${step.number}` : `Mark Step ${step.number} completed`}
                                aria-label={done ? `Unmark ${step.title} as done` : `Mark ${step.title} as done`}
                                className="relative z-[1] mt-1.5 shrink-0 rounded-full transition hover:scale-110"
                              >
                                {done ? (
                                  <CheckCircle2 className="h-[19px] w-[19px] rounded-full bg-[var(--surface)] text-[var(--success)]" />
                                ) : active ? (
                                  <span className="flex h-[19px] w-[19px] items-center justify-center rounded-full border-2 border-[var(--primary)] bg-[var(--surface)] text-[10px] font-bold text-[var(--primary)]">
                                    {step.number}
                                  </span>
                                ) : (
                                  <span className="flex h-[19px] w-[19px] items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[10px] font-semibold text-[var(--textTertiary)]">
                                    {step.number}
                                  </span>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  switchComposerMode('doubt');
                                  markStepCompleted(step.number);
                                  onSubmitDoubt(step.prompt(selectedTopic));
                                }}
                                className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition disabled:opacity-60 ${done
                                  ? 'border-emerald-200/80 bg-emerald-50/50 hover:border-[var(--success)] dark:border-emerald-900 dark:bg-emerald-950/30'
                                  : active
                                    ? 'border-[var(--primary)]/50 bg-[var(--primary)]/10 hover:border-[var(--primary)]'
                                    : 'border-transparent bg-[var(--background)] hover:border-[var(--border)]'
                                  }`}
                              >
                                <StepIcon className="h-3.5 w-3.5 shrink-0 text-[var(--textSecondary)]" />
                                <span
                                  className={`min-w-0 flex-1 truncate text-xs font-medium ${done ? 'text-emerald-900 dark:text-emerald-100' : 'text-[var(--text)]'
                                    }`}
                                >
                                  {step.title}
                                </span>
                                <span
                                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${done
                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                                    : active
                                      ? 'bg-[var(--primary)] text-white'
                                      : 'text-[var(--primary)]'
                                    }`}
                                >
                                  {done ? 'Done' : active ? 'Start' : 'Go'}
                                </span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </TrackerAccordion>

                  {/* 2. Tasks */}
                  <TrackerAccordion
                    title="Tasks"
                    badge={`${(latestTopicSession?.status === 'COMPLETED' ? 1 : 0) +
                      (selectedTopic.lessonReady && selectedTopic.status !== 'NOT_STARTED' ? 1 : 0)
                      }/2`}
                    done={
                      latestTopicSession?.status === 'COMPLETED' &&
                      selectedTopic.lessonReady &&
                      selectedTopic.status !== 'NOT_STARTED'
                    }
                    defaultOpen
                  >
                    <div className="space-y-1.5">
                      <StatusRow
                        icon={Mic}
                        label="AI Professor Coaching"
                        status={
                          latestTopicSession?.status === 'COMPLETED'
                            ? latestTopicSession.masteryScore != null
                              ? `Done · ${latestTopicSession.masteryScore}%`
                              : 'Done'
                            : latestTopicSession?.status === 'ACTIVE'
                              ? isPaused
                                ? 'Paused'
                                : 'In progress'
                              : 'Not started'
                        }
                        tone={
                          latestTopicSession?.status === 'COMPLETED'
                            ? 'done'
                            : latestTopicSession?.status === 'ACTIVE'
                              ? 'active'
                              : 'pending'
                        }
                      />
                      <StatusRow
                        icon={BookOpen}
                        label="Lesson & Study Notes"
                        status={
                          selectedTopic.lessonReady
                            ? selectedTopic.status === 'NOT_STARTED'
                              ? 'Ready'
                              : 'Reviewed'
                            : 'Open'
                        }
                        tone={
                          selectedTopic.lessonReady && selectedTopic.status !== 'NOT_STARTED'
                            ? 'done'
                            : selectedTopic.lessonReady
                              ? 'active'
                              : 'pending'
                        }
                        onClick={() => {
                          setLessonTab('lesson');
                          setActiveDrawer('lesson');
                        }}
                      />
                    </div>
                  </TrackerAccordion>

                  {/* 3. Assignments */}
                  <TrackerAccordion
                    title="Assignments"
                    badge={
                      loadingPractice
                        ? '...'
                        : practiceStats.total === 0
                          ? '0'
                          : `${practiceStats.answered}/${practiceStats.total}`
                    }
                    done={practiceStats.total > 0 && practiceStats.answered >= practiceStats.total}
                    defaultOpen
                  >
                    <div className="space-y-1.5">
                      <StatusRow
                        icon={Code2}
                        label="Practice Questions"
                        status={
                          loadingPractice
                            ? 'Loading...'
                            : practiceStats.total === 0
                              ? 'Open'
                              : `${practiceStats.answered}/${practiceStats.total} done`
                        }
                        tone={
                          practiceStats.total > 0 && practiceStats.answered >= practiceStats.total
                            ? 'done'
                            : practiceStats.answered > 0
                              ? 'active'
                              : 'pending'
                        }
                        onClick={() => setActiveDrawer('practice')}
                      />
                      {practiceStats.total > 0 && (
                        <div className="flex items-center gap-2 px-1">
                          <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--background)]">
                            <div
                              className="h-full rounded-full bg-[var(--primary)] transition-[width] duration-300"
                              style={{
                                width: `${Math.round((practiceStats.answered * 100) / practiceStats.total)}%`,
                              }}
                            />
                          </div>
                          {practiceStats.correct > 0 && (
                            <span className="text-[10px] font-medium text-[var(--success)]">
                              {practiceStats.correct} correct
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </TrackerAccordion>

                  {/* 4. Test */}
                  <TrackerAccordion
                    title="Test"
                    badge={selectedTopic.testScore != null ? `${selectedTopic.testScore}%` : 'Pending'}
                    done={selectedTopic.testScore != null && selectedTopic.testScore >= 70}
                    defaultOpen
                  >
                    <StatusRow
                      icon={ClipboardCheck}
                      label="Topic Test"
                      status={
                        selectedTopic.testScore != null
                          ? `${selectedTopic.testScore}%${selectedTopic.retestScore != null ? ` · Retest ${selectedTopic.retestScore}%` : ''
                          }`
                          : 'Take Test'
                      }
                      tone={
                        selectedTopic.testScore != null && selectedTopic.testScore >= 70
                          ? 'done'
                          : selectedTopic.testScore != null
                            ? 'active'
                            : 'pending'
                      }
                      onClick={() => setActiveDrawer('test')}
                    />
                  </TrackerAccordion>

                  {/* 5. Learning Objectives (collapsible, collapsed by default to keep Test visible) */}
                  {selectedTopic.objectives && selectedTopic.objectives.length > 0 && (
                    <TrackerAccordion
                      title="Learning Objectives"
                      badge={`${checkedObjectives.filter((i) => i < selectedTopic.objectives.length).length}/${selectedTopic.objectives.length
                        }`}
                      done={
                        checkedObjectives.filter((i) => i < selectedTopic.objectives.length).length >=
                        selectedTopic.objectives.length
                      }
                    >
                      <div className="space-y-1.5">
                        {selectedTopic.objectives.map((obj, idx) => {
                          const checked = checkedObjectives.includes(idx);
                          return (
                            <label
                              key={`${selectedTopic.id}-obj-${idx}`}
                              className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)] p-2 text-xs transition hover:border-[var(--primary)]/40"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleObjective(idx)}
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-[var(--border)] text-[var(--primary)] focus:ring-[var(--primary)]"
                              />
                              <span
                                className={`leading-snug ${checked
                                  ? 'text-[var(--textTertiary)] line-through'
                                  : 'text-[var(--text)]'
                                  }`}
                              >
                                {obj}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </TrackerAccordion>
                  )}

                  {/* 6. Personal Session Tasks (collapsible) */}
                  <TrackerAccordion
                    title="My Session Tasks"
                    badge={`${personalTasks.filter((t) => t.done).length}/${personalTasks.length}`}
                    done={personalTasks.length > 0 && personalTasks.every((t) => t.done)}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newTaskText}
                          onChange={(e) => setNewTaskText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addPersonalTask();
                            }
                          }}
                          placeholder="Add a task to complete..."
                          aria-label="Add a session task"
                          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={addPersonalTask}
                          disabled={!newTaskText.trim()}
                          aria-label="Add task"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)] text-white transition hover:brightness-110 disabled:opacity-40"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                      {personalTasks.length === 0 ? (
                        <p className="text-[11px] text-[var(--textTertiary)]">
                          Add follow-ups or practice reminders for this topic.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {personalTasks.map((task) => (
                            <div
                              key={task.id}
                              className="flex items-start gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)] p-2 text-xs"
                            >
                              <input
                                type="checkbox"
                                checked={task.done}
                                onChange={() => togglePersonalTask(task.id)}
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-[var(--border)] text-[var(--primary)] focus:ring-[var(--primary)]"
                              />
                              <span
                                className={`min-w-0 flex-1 leading-snug ${task.done ? 'text-[var(--textTertiary)] line-through' : 'text-[var(--text)]'
                                  }`}
                              >
                                {task.text}
                              </span>
                              <button
                                type="button"
                                onClick={() => removePersonalTask(task.id)}
                                aria-label="Remove task"
                                className="shrink-0 text-[var(--textTertiary)] transition hover:text-[var(--error)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </TrackerAccordion>
                </>
              )
            ) : conceptTopics.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--textSecondary)]">
                Generate your roadmap in the Learn plan to track subtasks here.
              </p>
            ) : visibleTopics.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--textSecondary)]">
                {filter === 'remaining'
                  ? `All ${activeConceptName ?? 'concept'} subtasks are completed!`
                  : `No completed ${activeConceptName ?? 'concept'} subtasks yet.`}
              </p>
            ) : (
              <div className="space-y-2">
                {visibleTopics.map((topic) => {
                  const isSelected = selectedTopic?.id === topic.id;
                  const doneSession = completedSessionByTopic.get(topic.id);
                  const isDone = isTopicCompleted(topic);
                  const isInProgress = !isDone && (topic.status === 'IN_PROGRESS' || Boolean(doneSession));
                  const statusLabel = isDone
                    ? topic.status === 'COMPLETED' && topic.testScore != null
                      ? `Done · ${topic.testScore}%`
                      : 'Done'
                    : isSelected && sessionOnSelected && session?.status === 'ACTIVE'
                      ? isPaused
                        ? 'Paused'
                        : 'Active now'
                      : isInProgress
                        ? 'In progress'
                        : 'Remaining';
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => {
                        onSelectTopic(topic.id);
                        setPanelView('steps');
                      }}
                      className={`w-full rounded-xl border p-3 text-left transition ${isDone
                        ? isSelected
                          ? 'border-[var(--success)] bg-emerald-50/80 shadow-sm dark:bg-emerald-950/40'
                          : 'border-emerald-200 bg-emerald-50/50 hover:border-[var(--success)] dark:border-emerald-900 dark:bg-emerald-950/25'
                        : isSelected
                          ? 'border-[var(--primary)] bg-[var(--primary)]/10 shadow-sm'
                          : 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]/40 hover:bg-[var(--surfaceHover)]'
                        }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 shrink-0">
                          {isDone ? (
                            <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                          ) : isInProgress || isSelected ? (
                            <span className="flex h-4 w-4 items-center justify-center rounded-full border-2 border-[var(--primary)]">
                              <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]" />
                            </span>
                          ) : (
                            <Circle className="h-4 w-4 text-[var(--textTertiary)]" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`line-clamp-2 text-xs font-semibold leading-snug ${isDone ? 'text-emerald-900 dark:text-emerald-100' : 'text-[var(--text)]'
                              }`}
                          >
                            {topic.title}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
                            <Badge variant="info" size="sm" className="shrink-0 whitespace-nowrap">
                              {topic.skillName}
                            </Badge>
                            {isDone ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                                {statusLabel}
                              </span>
                            ) : (
                              <span className="text-[10px] font-medium text-[var(--textSecondary)]">
                                {statusLabel}
                              </span>
                            )}
                          </div>
                          {(topic.estimatedMinutes > 0 || topic.objectives?.length > 0) && (
                            <p className="mt-1 text-[10px] text-[var(--textTertiary)]">
                              {topic.estimatedMinutes > 0 ? `~${topic.estimatedMinutes} min` : ''}
                              {topic.estimatedMinutes > 0 && topic.objectives?.length > 0 ? ' · ' : ''}
                              {topic.objectives?.length > 0
                                ? `${topic.objectives.length} objectives`
                                : ''}
                            </p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-[var(--border)] bg-[var(--background)]/70 px-4 py-2.5 text-center">
            <p className="text-[11px] text-[var(--textSecondary)]">
              {panelView === 'notes'
                ? 'Notes auto-save to your profile for revision anytime'
                : syncState === 'saving'
                  ? 'Saving progress...'
                  : syncState === 'offline'
                    ? 'Saved locally · will sync when back online'
                    : panelView === 'steps'
                      ? syncState === 'saved'
                        ? 'Progress synced to your account'
                        : 'Click Lesson, Practice, or Test to open right here'
                      : `Showing ${activeConceptName ?? 'concept'} subtasks only · finishes when all are done`}
            </p>
          </div>
        </aside>
      </div>

      {/* Actionable Slide-Over Drawer (Lesson & Notes, Practice, Topic Test, Transcript) */}
      {activeDrawer && (
        <div
          className="fixed inset-0 z-[70] flex justify-end bg-black/45 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={
            activeDrawer === 'lesson'
              ? 'Lesson and Study Notes'
              : activeDrawer === 'practice'
                ? 'Practice Questions'
                : activeDrawer === 'test'
                  ? 'Topic Test'
                  : 'Full Session Transcript'
          }
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDrawer();
          }}
        >
          <div className="flex h-full w-full max-w-2xl flex-col border-l border-[var(--border)] bg-[var(--surface)] shadow-2xl">
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                {activeDrawer === 'lesson' && <BookOpen className="h-4 w-4 shrink-0 text-[var(--primary)]" />}
                {activeDrawer === 'practice' && <Code2 className="h-4 w-4 shrink-0 text-[var(--primary)]" />}
                {activeDrawer === 'test' && <ClipboardCheck className="h-4 w-4 shrink-0 text-[var(--primary)]" />}
                {activeDrawer === 'transcript' && <MessageSquare className="h-4 w-4 shrink-0 text-[var(--primary)]" />}
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-[var(--text)]">
                    {activeDrawer === 'lesson'
                      ? 'Lesson & Study Notes'
                      : activeDrawer === 'practice'
                        ? 'Practice Questions'
                        : activeDrawer === 'test'
                          ? 'Topic Test'
                          : 'Session Transcript'}
                  </h3>
                  <p className="truncate text-[11px] text-[var(--textSecondary)]">
                    {selectedTopic ? `${selectedTopic.title} · ${selectedTopic.skillName}` : `Language: ${languageName}`}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {activeDrawer === 'transcript' && transcriptItems.length > 0 && (
                  <>
                    {onCopyTranscript && (
                      <button
                        type="button"
                        onClick={onCopyTranscript}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 text-xs font-medium text-[var(--textSecondary)] transition hover:bg-[var(--surfaceHover)] hover:text-[var(--text)]"
                      >
                        {copiedTranscript ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedTranscript ? 'Copied' : 'Copy'}
                      </button>
                    )}
                    {onDownloadTranscript && (
                      <button
                        type="button"
                        onClick={onDownloadTranscript}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 text-xs font-medium text-[var(--textSecondary)] transition hover:bg-[var(--surfaceHover)] hover:text-[var(--text)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        .txt
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={closeDrawer}
                  aria-label="Close drawer"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--textSecondary)] transition hover:bg-[var(--surfaceHover)] hover:text-[var(--text)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            {activeDrawer === 'lesson' && selectedTopic && (
              <div className="flex shrink-0 items-center gap-1 border-b border-[var(--border)] bg-[var(--background)] px-5 py-2">
                <button
                  type="button"
                  onClick={() => setLessonTab('lesson')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${lessonTab === 'lesson'
                    ? 'bg-[var(--primary)] text-white shadow-sm'
                    : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                    }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Lesson
                </button>
                <button
                  type="button"
                  onClick={() => setLessonTab('notes')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${lessonTab === 'notes'
                    ? 'bg-[var(--primary)] text-white shadow-sm'
                    : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                    }`}
                >
                  <NotebookPen className="h-3.5 w-3.5" />
                  Study Notes
                </button>
              </div>
            )}

            <div ref={drawerBodyRef} className="min-h-0 flex-1 overflow-y-auto p-5">
              {activeDrawer === 'lesson' && selectedTopic && (
                lessonTab === 'lesson' ? (
                  <LessonViewer
                    topic={selectedTopic}
                    initialTab="lesson"
                    onNavigate={(id) => onSelectTopic(id)}
                    onBackToTopics={closeDrawer}
                    onScrollToTop={() => drawerBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
                    onStatusChange={(id, status, score) => {
                      onTopicStatusChange?.(id, status, score);
                      if (status === 'COMPLETED') {
                        onSyncTopicCompleted?.(id, true);
                      }
                    }}
                  />
                ) : (
                  <NotesPanel topicId={selectedTopic.id} />
                )
              )}

              {activeDrawer === 'practice' && selectedTopic && (
                <PracticePanel topicId={selectedTopic.id} />
              )}

              {activeDrawer === 'test' && selectedTopic && (
                <TopicTestPanel
                  topic={selectedTopic}
                  onPassed={(id, score) => {
                    onTopicStatusChange?.(id, 'COMPLETED', score);
                    onSyncTopicCompleted?.(id, true);
                  }}
                  onReadLesson={() => {
                    setLessonTab('lesson');
                    setActiveDrawer('lesson');
                  }}
                  onBackToTopics={closeDrawer}
                  scrollContainerToTop={() => drawerBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
                />
              )}

              {activeDrawer === 'transcript' && (
                <div className="space-y-3">
                  {transcriptItems.length === 0 && !latestCaption && !interimTranscript.trim() ? (
                    <div className="rounded-xl border border-dashed border-[var(--border)] p-8 text-center text-sm text-[var(--textSecondary)]">
                      No messages yet. Start a session or ask Prof. Aria a doubt to see the full formatted transcript and code examples here.
                    </div>
                  ) : transcriptItems.length === 0 && latestCaption ? (
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4">
                      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                        Prof. Aria (AI Professor)
                      </span>
                      <RichText text={latestCaption} className="mt-2" />
                    </div>
                  ) : (
                    transcriptItems.map((turn) => (
                      <div
                        key={turn.id}
                        className={`rounded-xl border p-3.5 ${turn.kind === 'doubt'
                          ? turn.role === 'professor'
                            ? 'border-[var(--primary)]/35 bg-[var(--primary)]/5'
                            : 'ml-6 border-[var(--warning)]/40 bg-[var(--warning)]/5'
                          : turn.role === 'professor'
                            ? 'border-[var(--border)] bg-[var(--background)]'
                            : 'ml-6 border-[var(--primary)]/60 bg-[var(--surfaceHover)]'
                          }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                              {turn.role === 'professor'
                                ? 'Prof. Aria (AI Professor)'
                                : turn.kind === 'doubt'
                                  ? 'Your Doubt'
                                  : 'Your Explanation'}
                            </span>
                            {turn.kind === 'doubt' && (
                              <Badge variant="info" size="sm">
                                Doubt · Unscored
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {turn.understandingLevel && (
                              <Badge
                                variant={UNDERSTANDING_LABELS[turn.understandingLevel].variant}
                                size="sm"
                              >
                                {UNDERSTANDING_LABELS[turn.understandingLevel].label}
                              </Badge>
                            )}
                            {turn.createdAt && (
                              <span className="text-[10px] text-[var(--textTertiary)]">
                                {formatCaptionTime(turn.createdAt)}
                              </span>
                            )}
                          </div>
                        </div>
                        <RichText text={turn.content} className="mt-2" />
                        {turn.coachingTip && (
                          <div className="mt-2 flex items-start gap-2 rounded-lg bg-[var(--surface)] p-2.5 text-xs text-[var(--textSecondary)]">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                            <span>
                              <strong className="text-[var(--text)]">Coaching Tip:</strong> {turn.coachingTip}
                            </span>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                  {interimTranscript.trim() && (
                    <div className="ml-6 rounded-xl border border-dashed border-[var(--primary)]/60 bg-[var(--primary)]/5 p-3 text-xs italic text-[var(--textSecondary)]">
                      <span className="mr-1.5 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--primary)]" />
                      {interimTranscript.trim()}
                    </div>
                  )}
                  <div ref={transcriptDrawerEndRef} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(stageContent, document.body) : stageContent;
}

const NOTES_FALLBACK_PREFIX = 'rightpath:grow-notes:v1:';

function LiveRevisionNotesPane({
  topic,
  latestCaption,
}: Readonly<{
  topic: LearningTopic;
  latestCaption: string | null;
}>) {
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncMode, setSyncMode] = useState<'db' | 'local'>('db');
  const timerRef = useRef<number | undefined>(undefined);
  const latestRef = useRef({ content: '', saved: '', syncMode: 'db' as 'db' | 'local' });
  latestRef.current = { content, saved: savedContent, syncMode };

  const writeLocal = useCallback(
    (text: string) => {
      try {
        window.localStorage.setItem(`${NOTES_FALLBACK_PREFIX}${topic.id}`, text);
      } catch {
        // ignore storage errors
      }
    },
    [topic.id],
  );

  const readLocal = useCallback(() => {
    try {
      return window.localStorage.getItem(`${NOTES_FALLBACK_PREFIX}${topic.id}`) ?? '';
    } catch {
      return '';
    }
  }, [topic.id]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    learningService
      .getNote(topic.id)
      .then((n) => {
        if (cancelled) return;
        const dbText = n.content ?? '';
        setContent(dbText);
        setSavedContent(dbText);
        setUpdatedAt(n.updatedAt ?? null);
        setSyncMode('db');
        writeLocal(dbText);
      })
      .catch(() => {
        if (cancelled) return;
        const local = readLocal();
        setContent(local);
        setSavedContent(local);
        setSyncMode('local');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timerRef.current);
      const { content: unsaved, saved, syncMode: mode } = latestRef.current;
      if (unsaved !== saved && mode === 'db') {
        void learningService.saveNote(topic.id, unsaved).catch(() => undefined);
      }
    };
  }, [topic.id, writeLocal, readLocal]);

  const persistNote = useCallback(
    async (text: string) => {
      writeLocal(text);
      setSaving(true);
      try {
        const saved = await learningService.saveNote(topic.id, text);
        setSavedContent(saved.content);
        setUpdatedAt(saved.updatedAt ?? new Date().toISOString());
        setSyncMode('db');
      } catch {
        setSavedContent(text);
        setUpdatedAt(new Date().toISOString());
        setSyncMode('local');
      } finally {
        setSaving(false);
      }
    },
    [topic.id, writeLocal],
  );

  const handleChange = (text: string) => {
    setContent(text);
    writeLocal(text);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      void persistNote(text);
    }, 1500);
  };

  const handleInsertReply = () => {
    if (!latestCaption) return;
    const clean = latestCaption.replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const entry = `[${stamp}] Prof. Aria: ${clean}`;
    const next = content.trim() ? `${content.trimEnd()}\n\n${entry}\n` : `${entry}\n`;
    handleChange(next);
  };

  const handleDownload = () => {
    if (!content.trim()) return;
    const header = `${topic.title} (${topic.skillName}) — Revision Notes\n${'='.repeat(50)}\n\n`;
    const blob = new Blob([header + content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = topic.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.download = `${slug}-notes.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const dirty = content !== savedContent;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="rounded-xl border border-[var(--primary)]/20 bg-gradient-to-br from-[var(--primary)]/5 via-[var(--surface)] to-[var(--surface)] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-[var(--text)]">{topic.title}</p>
            <p className="text-[10px] text-[var(--textSecondary)]">
              Synced with Learn → Notes for easy revision
            </p>
          </div>
          <Badge variant="info" size="sm" className="shrink-0 whitespace-nowrap">
            {topic.skillName}
          </Badge>
        </div>

        {latestCaption && (
          <button
            type="button"
            onClick={handleInsertReply}
            className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--primary)]/30 bg-[var(--surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--primary)] transition hover:bg-[var(--primary)]/10"
          >
            <Plus className="h-3.5 w-3.5" />
            Capture Prof. Aria&apos;s latest reply
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex flex-1 items-center justify-center py-8 text-xs text-[var(--textSecondary)]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--primary)]" />
          Loading your notes...
        </div>
      ) : (
        <>
          <textarea
            aria-label="Live revision notes for this topic"
            maxLength={20000}
            value={content}
            onChange={(e) => handleChange(e.target.value)}
            placeholder="Jot down key concepts, examples, formulas, or interview tips while listening to Prof. Aria..."
            className="min-h-[180px] w-full flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs leading-relaxed text-[var(--text)] placeholder:text-[var(--textTertiary)] focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] text-[var(--textSecondary)]">
              {saving
                ? 'Saving...'
                : dirty
                  ? 'Unsaved changes'
                  : syncMode === 'local'
                    ? 'Saved locally (this browser)'
                    : updatedAt
                      ? `Saved ${new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                      : 'Ready to take notes'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleDownload}
                disabled={!content.trim()}
                title="Download notes for offline revision"
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--textSecondary)] transition hover:bg-[var(--surfaceHover)] hover:text-[var(--text)] disabled:opacity-40"
              >
                <Download className="h-3 w-3" />
                .txt
              </button>
              <Button
                type="button"
                size="sm"
                disabled={saving || !dirty}
                onClick={() => void persistNote(content)}
                leftIcon={
                  saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />
                }
              >
                Save
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function CandidateCameraPreview() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [cameraState, setCameraState] = useState<'loading' | 'live' | 'denied'>('loading');

  useEffect(() => {
    let cancelled = false;

    const stopTracks = () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    if (!enabled) {
      stopTracks();
      setCameraState('denied');
      return stopTracks;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState('denied');
      return stopTracks;
    }

    setCameraState('loading');
    navigator.mediaDevices
      .getUserMedia({ video: true, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraState('live');
      })
      .catch(() => {
        if (!cancelled) setCameraState('denied');
      });

    return () => {
      cancelled = true;
      stopTracks();
    };
  }, [enabled]);

  return (
    <div
      className="group absolute right-4 top-3 z-10 h-24 w-24 overflow-hidden rounded-2xl border border-[var(--border)] bg-slate-900 shadow-lg ring-2 ring-white/85 transition hover:shadow-xl dark:ring-white/15 sm:h-28 sm:w-28"
      aria-label="Your camera preview (not recorded)"
      title="Local preview only — never recorded or uploaded"
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`h-full w-full scale-x-[-1] object-cover ${cameraState === 'live' ? 'block' : 'hidden'}`}
      />

      {cameraState !== 'live' && (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center text-white/75">
          {cameraState === 'loading' ? (
            <Loader2 className="h-5 w-5 animate-spin text-white/80" />
          ) : (
            <VideoOff className="h-5 w-5 text-white/60" />
          )}
          <span className="text-[10px] font-medium leading-tight">
            {cameraState === 'loading' ? 'Starting camera...' : enabled ? 'Camera unavailable' : 'Camera off'}
          </span>
        </div>
      )}

      {/* Top-right toggle button (never records) */}
      <button
        type="button"
        onClick={() => setEnabled((prev) => !prev)}
        title={enabled ? 'Turn off camera preview' : 'Turn on camera preview'}
        aria-label={enabled ? 'Turn off camera preview' : 'Turn on camera preview'}
        className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/75"
      >
        {enabled ? <Video className="h-3.5 w-3.5" /> : <VideoOff className="h-3.5 w-3.5" />}
      </button>

      {/* Bottom-left self label (green dot = preview active, never recording) */}
      <div className="pointer-events-none absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
        <span
          className={`h-1.5 w-1.5 rounded-full ${cameraState === 'live' ? 'bg-emerald-400' : 'bg-white/40'}`}
          aria-hidden="true"
        />
        You
      </div>
    </div>
  );
}

function TrackerAccordion({
  title,
  badge,
  done = false,
  defaultOpen = false,
  children,
}: Readonly<{
  title: string;
  badge: string;
  done?: boolean;
  defaultOpen?: boolean;
  children: React.ReactNode;
}>) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition hover:bg-[var(--surfaceHover)]/60"
      >
        <span className="flex min-w-0 items-center gap-2 text-xs font-bold text-[var(--text)]">
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-[var(--textSecondary)] transition-transform duration-200 ${open ? 'rotate-0' : '-rotate-90'
              }`}
          />
          <span className="truncate">{title}</span>
        </span>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${done
            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
            : 'bg-[var(--background)] text-[var(--textSecondary)]'
            }`}
        >
          {badge}
        </span>
      </button>
      {open && <div className="border-t border-[var(--border)]/70 p-2.5">{children}</div>}
    </section>
  );
}

function StatusRow({
  icon: Icon,
  label,
  status,
  tone,
  onClick,
}: Readonly<{
  icon: typeof BookOpen;
  label: string;
  status: string;
  tone: 'done' | 'active' | 'pending';
  onClick?: () => void;
}>) {
  const inner = (
    <>
      <div className="flex min-w-0 items-center gap-2">
        {tone === 'done' ? (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
        ) : (
          <Icon
            className={`h-3.5 w-3.5 shrink-0 ${tone === 'active' ? 'text-[var(--primary)]' : 'text-[var(--textSecondary)]'
              }`}
          />
        )}
        <span className="truncate font-medium text-[var(--text)]">{label}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${tone === 'done'
            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
            : tone === 'active'
              ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
              : 'bg-[var(--surface)] text-[var(--textSecondary)]'
            }`}
        >
          {status}
        </span>
        {onClick && (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--textTertiary)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--primary)]" />
        )}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="group flex w-full items-center justify-between gap-2 rounded-lg border border-transparent bg-[var(--background)] px-2.5 py-2 text-left text-xs transition hover:border-[var(--primary)]/40 hover:bg-[var(--surfaceHover)]"
      >
        {inner}
      </button>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--background)] px-2.5 py-2 text-xs">
      {inner}
    </div>
  );
}
