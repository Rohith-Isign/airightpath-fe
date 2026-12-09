import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Code2,
  Copy,
  FileText,
  HelpCircle,
  Loader2,
  Lock,
  Send,
  Sparkles,
  Target,
  AlertTriangle,
} from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ROUTES } from '@/config/routes';
import { useAuth } from '@/contexts/AuthContext';
import { GrowPlanPanel } from '@/components/learning/GrowPlanPanel';
import { CareerPlanPanel } from '@/components/learning/CareerPlanPanel';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type {
  LearnChatMessage,
  LearningPlan,
  LearningTopic,
  ModuleEntitlement,
  PracticeQuestion,
  PracticeSubmissionResult,
  TopicProgressStatus,
} from '@/types/learning.types';

type LearningPlanTab = 'learn' | 'grow' | 'career';
type LearnTab = 'lesson' | 'chat' | 'notes' | 'practice';

interface LearnPageProps {
  initialPlan?: LearningPlanTab;
}

const PRIORITY_BADGE_VARIANT = {
  HIGH: 'error',
  MEDIUM: 'warning',
  LOW: 'info',
} as const;

const STATUS_LABELS: Record<TopicProgressStatus, string> = {
  NOT_STARTED: 'Not Started',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
};

/**
 * Unified Candidate Learning Module (`Learn · Grow · Career`).
 *
 * Business Logic:
 * 1. Single Module, Three Plans:
 *    - `LEARN`: Skill-gap roadmap (`RP-015`), grounded AI Tutor chat, notes, and practice (`RP-016`).
 *    - `GROW`: Interactive AI Professor (`Prof. Aria`) with voice + concept coaching.
 *    - `CAREER`: Role readiness scoreboard, `RP-020` fresh practice reassessment, and career paths.
 * 2. Access Control & Preview Mode: Checks `learningService.getMyEntitlements()`. In local preview mode
 *    (when backend `/api/learning/*` is not deployed), all three plans default to `FREE_PROMO` granted
 *    so candidates can test all three plans immediately.
 * 3. Non-Guarantee Rule: Clearly states that learning improves readiness without guaranteeing hiring.
 */
export function LearnPage({ initialPlan }: LearnPageProps = {}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedJobPrefix = searchParams.get('jobPrefix') ?? undefined;
  const queryPlan = searchParams.get('plan');
  const resolvedInitialPlan: LearningPlanTab =
    queryPlan === 'grow' || queryPlan === 'career' || queryPlan === 'learn'
      ? queryPlan
      : (initialPlan ?? 'learn');
  const [activePlan, setActivePlan] = useState<LearningPlanTab>(resolvedInitialPlan);
  const { showToast } = useToast();

  useEffect(() => {
    if (queryPlan === 'grow' || queryPlan === 'career' || queryPlan === 'learn') {
      setActivePlan(queryPlan);
    } else if (initialPlan) {
      setActivePlan(initialPlan);
    } else {
      setActivePlan('learn');
    }
  }, [initialPlan, queryPlan]);

  const [loading, setLoading] = useState(true);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [entitlements, setEntitlements] = useState<ModuleEntitlement[]>([]);
  const [plan, setPlan] = useState<LearningPlan | null>(null);
  const [generatingPlan, setGeneratingPlan] = useState(false);

  const [selectedSkill, setSelectedSkill] = useState<string | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<LearnTab>('lesson');
  const [copiedExample, setCopiedExample] = useState(false);

  // Topic-level AI Tutor Chat state
  const [chatMessages, setChatMessages] = useState<LearnChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [loadingTopicData, setLoadingTopicData] = useState(false);

  // Topic-level Study Notes state
  const [noteContent, setNoteContent] = useState('');
  const [noteUpdatedAt, setNoteUpdatedAt] = useState<string | null>(null);
  const [savingNote, setSavingNote] = useState(false);

  // Topic-level Practice Questions state
  const [practiceQuestions, setPracticeQuestions] = useState<PracticeQuestion[]>([]);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, number>>({});
  const [practiceResults, setPracticeResults] = useState<Record<string, PracticeSubmissionResult>>({});
  const [submittingQuestionId, setSubmittingQuestionId] = useState<string | null>(null);

  /**
   * Central error handler for LearnPage so every API failure surfaces a consistent,
   * user-safe message derived from `LearningServiceError` (global exception layer).
   */
  const handleError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      const msg = err instanceof LearningServiceError ? err.message : fallbackMessage;
      showToast(msg, 'error');
      return msg;
    },
    [showToast],
  );

  // Load candidate entitlements and personalized learning plan on mount
  useEffect(() => {
    let cancelled = false;

    const loadInitial = async () => {
      setLoading(true);
      setGlobalError(null);
      try {
        const [accessList, loadedPlan] = await Promise.all([
          learningService.getMyEntitlements(user?.email ?? undefined),
          learningService.getAnalyzedLearningPlan(requestedJobPrefix, user?.email ?? undefined),
        ]);
        if (cancelled) return;

        setEntitlements(accessList);
        setPlan(loadedPlan);
        if (loadedPlan?.topics.length) {
          setSelectedTopicId(loadedPlan.topics[0].id);
        }
      } catch (err) {
        if (cancelled) return;
        const msg = handleError(err, 'Unable to load your Learning Hub.');
        setGlobalError(msg);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [requestedJobPrefix, user?.email, handleError]);

  // Active entitlement for the current job (or any granted Learning/Grow/Career entitlement)
  const activeEntitlement = useMemo(() => {
    if (requestedJobPrefix) {
      return (
        entitlements.find((e) => e.jobPrefix === requestedJobPrefix) ??
        entitlements.find((e) => e.jobPrefix === 'GLOBAL') ??
        null
      );
    }
    return (
      entitlements.find(
        (e) => e.status === 'GRANTED' && (e.learnEnabled || e.growEnabled || e.careerEnabled),
      ) ??
      entitlements[0] ??
      null
    );
  }, [entitlements, requestedJobPrefix]);

  const hasLearnAccess =
    !!activeEntitlement &&
    activeEntitlement.status === 'GRANTED' &&
    (activeEntitlement.learnEnabled ||
      activeEntitlement.growEnabled ||
      activeEntitlement.careerEnabled);

  const uniqueSkills = useMemo(() => {
    if (!plan?.topics.length) return [];
    return Array.from(new Set(plan.topics.map((t) => t.skillName)));
  }, [plan]);

  const activeSkill = useMemo(() => {
    if (selectedSkill && uniqueSkills.includes(selectedSkill)) return selectedSkill;
    return uniqueSkills[0] ?? null;
  }, [selectedSkill, uniqueSkills]);

  const skillTopics = useMemo(() => {
    if (!plan?.topics.length) return [];
    if (!activeSkill) return plan.topics;
    return plan.topics.filter((t) => t.skillName === activeSkill);
  }, [plan, activeSkill]);

  const selectedTopic: LearningTopic | null = useMemo(() => {
    if (!skillTopics.length) return plan?.topics[0] ?? null;
    return skillTopics.find((t) => t.id === selectedTopicId) ?? skillTopics[0];
  }, [plan, skillTopics, selectedTopicId]);

  const currentTopicIndex = useMemo(() => {
    if (!selectedTopic) return -1;
    return skillTopics.findIndex((t) => t.id === selectedTopic.id);
  }, [skillTopics, selectedTopic]);

  const prevTopic = currentTopicIndex > 0 ? skillTopics[currentTopicIndex - 1] : null;
  const nextTopic =
    currentTopicIndex >= 0 && currentTopicIndex < skillTopics.length - 1
      ? skillTopics[currentTopicIndex + 1]
      : null;

  const handleSelectSkill = (skill: string) => {
    setSelectedSkill(skill);
    const first = plan?.topics.find((t) => t.skillName === skill);
    if (first) setSelectedTopicId(first.id);
    setCopiedExample(false);
  };

  const handleCopyExample = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedExample(true);
      setTimeout(() => setCopiedExample(false), 1800);
    } catch {
      showToast('Could not copy example to clipboard.', 'warning');
    }
  };

  // Load chat history, study note, and practice questions whenever selected topic changes
  useEffect(() => {
    if (!hasLearnAccess || !selectedTopic) return;
    let cancelled = false;

    const loadTopicDetails = async () => {
      setLoadingTopicData(true);
      try {
        const [history, note, questions] = await Promise.all([
          learningService.getTopicChatHistory(selectedTopic.id),
          learningService.getTopicNote(selectedTopic.id),
          learningService.getTopicPracticeQuestions(selectedTopic.id),
        ]);
        if (cancelled) return;
        setChatMessages(history);
        setNoteContent(note?.content ?? '');
        setNoteUpdatedAt(note?.updatedAt ?? null);
        setPracticeQuestions(questions);
        setSelectedOptions({});
        setPracticeResults({});
      } catch (err) {
        if (!cancelled) {
          handleError(err, 'Could not load topic study materials.');
        }
      } finally {
        if (!cancelled) setLoadingTopicData(false);
      }
    };

    void loadTopicDetails();
    return () => {
      cancelled = true;
    };
  }, [hasLearnAccess, selectedTopic, handleError]);

  const handleGeneratePlan = async () => {
    const jobPrefix = requestedJobPrefix ?? activeEntitlement?.jobPrefix;
    if (!jobPrefix) return;
    setGeneratingPlan(true);
    try {
      const created = await learningService.generateLearningPlan(jobPrefix);
      setPlan(created);
      if (created.topics.length) setSelectedTopicId(created.topics[0].id);
      showToast('Personalized learning roadmap generated from your results.', 'success');
    } catch (err) {
      handleError(err, 'Could not generate your learning roadmap.');
    } finally {
      setGeneratingPlan(false);
    }
  };

  const handleUpdateTopicStatus = async (topic: LearningTopic, nextStatus: TopicProgressStatus) => {
    try {
      await learningService.updateTopicProgress(topic.id, nextStatus);
      setPlan((prev) =>
        prev
          ? {
              ...prev,
              topics: prev.topics.map((t) => (t.id === topic.id ? { ...t, status: nextStatus } : t)),
            }
          : prev,
      );
      showToast(`Topic marked as ${STATUS_LABELS[nextStatus]}.`, 'success');
    } catch (err) {
      handleError(err, 'Failed to update topic progress.');
    }
  };

  const handleSendChat = async (overrideText?: string) => {
    const raw = typeof overrideText === 'string' ? overrideText : chatInput;
    if (!selectedTopic || !raw.trim() || sendingChat) return;
    const text = raw.trim();
    const optimisticUserMsg: LearnChatMessage = {
      id: `local-${Date.now()}`,
      topicId: selectedTopic.id,
      role: 'candidate',
      content: text,
      createdAt: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, optimisticUserMsg]);
    if (typeof overrideText !== 'string') setChatInput('');
    setSendingChat(true);

    try {
      const reply = await learningService.sendLearnChatMessage(selectedTopic.id, text);
      setChatMessages((prev) => [...prev, reply]);
    } catch (err) {
      // Remove optimistic message on failure so candidate can edit/retry cleanly
      setChatMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
      setChatInput(text);
      handleError(err, 'AI Learning Tutor could not respond right now.');
    } finally {
      setSendingChat(false);
    }
  };

  const handleSaveNote = async () => {
    if (!selectedTopic || savingNote) return;
    setSavingNote(true);
    try {
      const saved = await learningService.saveTopicNote(selectedTopic.id, noteContent);
      setNoteUpdatedAt(saved.updatedAt);
      showToast('Study note saved.', 'success');
    } catch (err) {
      handleError(err, 'Could not save your study note.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleSubmitPractice = async (question: PracticeQuestion) => {
    const selectedIdx = selectedOptions[question.id];
    if (selectedIdx === undefined || submittingQuestionId) return;
    setSubmittingQuestionId(question.id);
    try {
      const res = await learningService.submitPracticeAnswer(
        question.topicId,
        question.id,
        selectedIdx,
      );
      setPracticeResults((prev) => ({ ...prev, [question.id]: res }));
    } catch (err) {
      handleError(err, 'Could not submit your practice answer.');
    } finally {
      setSubmittingQuestionId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  if (globalError && !entitlements.length) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            <AlertTriangle className="h-10 w-10 text-amber-500" />
            <h2 className="text-lg font-semibold text-[var(--text)]">Unable to Open Learn Hub</h2>
            <p className="text-sm text-[var(--textSecondary)]">{globalError}</p>
            <Button onClick={() => navigate(ROUTES.CANDIDATE.RESULTS)}>Back to My Results</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Locked state: Candidate has not been granted LEARN access by Admin yet
  if (!hasLearnAccess) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--surface1)]">
              <Lock className="h-7 w-7 text-[var(--textSecondary)]" />
            </div>
            <h1 className="text-xl font-bold text-[var(--text)]">Learn Program Not Unlocked Yet</h1>
            <p className="max-w-md text-sm text-[var(--textSecondary)]">
              Access to the personalized <strong>Learn</strong> roadmap and AI Tutor is granted by an
              administrator after reviewing your L1, L2, or L3 assessment results.
            </p>
            <Button onClick={() => navigate(ROUTES.CANDIDATE.RESULTS)}>
              View My Exam &amp; Interview Results
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const handleSelectPlan = (nextPlan: LearningPlanTab) => {
    setActivePlan(nextPlan);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('plan', nextPlan);
    setSearchParams(nextParams, { replace: true });
  };

  const completedTopics = plan?.topics.filter((t) => t.status === 'COMPLETED').length ?? 0;
  const totalTopics = plan?.topics.length ?? 0;
  const completionPct = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Learning Module Header */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-[var(--cardBg)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <BookOpen className="h-5 w-5 text-[var(--primary)]" />
            <h1 className="text-xl font-bold text-[var(--text)]">
              Learning ·{' '}
              {activePlan === 'learn' ? 'Learn' : activePlan === 'grow' ? 'Grow' : 'Career'}
            </h1>
            <Badge variant="success" size="sm">
              {activeEntitlement.planTier === 'FREE_PROMO'
                ? 'Free Program (Beta Access)'
                : 'Pro Plan'}
            </Badge>
          </div>
          <p className="text-xs text-[var(--textSecondary)]">
            Completing learning improves skill readiness and does not guarantee hiring.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-xs font-medium text-[var(--textSecondary)]">Roadmap Progress</p>
            <p className="text-sm font-bold text-[var(--text)]">
              {completedTopics} / {totalTopics} Topics ({completionPct}%)
            </p>
          </div>
        </div>
      </div>

      {(activePlan === 'learn' && !activeEntitlement.learnEnabled) ||
      (activePlan === 'grow' && !activeEntitlement.growEnabled) ||
      (activePlan === 'career' && !activeEntitlement.careerEnabled) ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <Lock className="h-8 w-8 text-[var(--textSecondary)]" />
            <h2 className="text-lg font-semibold text-[var(--text)]">
              This Plan Is Currently Disabled
            </h2>
            <p className="max-w-md text-sm text-[var(--textSecondary)]">
              An administrator has not enabled this specific plan for your account yet.
            </p>
            <Button variant="outline" onClick={() => navigate(ROUTES.CANDIDATE.RESULTS)}>
              View My Results
            </Button>
          </CardContent>
        </Card>
      ) : activePlan === 'grow' ? (
        <GrowPlanPanel plan={plan} onSwitchToCareer={() => handleSelectPlan('career')} />
      ) : activePlan === 'career' ? (
        <CareerPlanPanel
          jobPrefix={plan?.jobPrefix ?? requestedJobPrefix}
          onSwitchToGrow={() => handleSelectPlan('grow')}
        />
      ) : !plan || !plan.topics.length ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
            <Sparkles className="h-10 w-10 text-[var(--primary)]" />
            <h2 className="text-lg font-semibold text-[var(--text)]">
              Generate Your Personalized Learning Roadmap
            </h2>
            <p className="max-w-md text-sm text-[var(--textSecondary)]">
              We will map your L1/L2/L3 skill gaps into an actionable topic-by-topic study plan with
              an AI Tutor, study notes, and practice exercises.
            </p>
            <Button onClick={handleGeneratePlan} disabled={generatingPlan}>
              {generatingPlan ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Generating Roadmap...
                </>
              ) : (
                'Generate My Learning Plan'
              )}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {/* W3Schools-style Top Horizontal Skill Navigation Bar */}
          {uniqueSkills.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--cardBg)] p-2">
              {uniqueSkills.map((skill) => {
                const isSkillActive = skill === activeSkill;
                const gapForSkill = plan.skillGaps.find(
                  (g) => g.skillName.toLowerCase() === skill.toLowerCase(),
                );
                return (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => handleSelectSkill(skill)}
                    className={`inline-flex flex-shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
                      isSkillActive
                        ? 'bg-[var(--primary)] text-white shadow-sm'
                        : 'bg-[var(--surface1)] text-[var(--textSecondary)] hover:bg-[var(--surface2)] hover:text-[var(--text)]'
                    }`}
                  >
                    <span>{skill}</span>
                    {gapForSkill && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                          isSkillActive
                            ? 'bg-white/20 text-white'
                            : 'bg-[var(--primary)]/15 text-[var(--primary)]'
                        }`}
                      >
                        {gapForSkill.currentScore}%
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left W3Schools-style Tutorial Sidebar (Topics for Selected Skill) */}
            <div className="space-y-4 lg:col-span-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-bold">
                    {activeSkill ? `${activeSkill} Tutorial` : 'Skill Topics'}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1.5">
                  {skillTopics.map((topic, index) => {
                    const isSelected = selectedTopic?.id === topic.id;
                    return (
                      <button
                        key={topic.id}
                        type="button"
                        onClick={() => {
                          setSelectedTopicId(topic.id);
                          setCopiedExample(false);
                        }}
                        className={`w-full rounded-lg border-l-4 px-3 py-2.5 text-left transition-all ${
                          isSelected
                            ? 'border-l-[var(--primary)] bg-[var(--primary)]/10 text-[var(--text)] font-semibold'
                            : 'border-l-transparent bg-[var(--surface1)] text-[var(--textSecondary)] hover:bg-[var(--surface2)] hover:text-[var(--text)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {topic.status === 'COMPLETED' ? (
                              <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-500" />
                            ) : (
                              <Circle className="h-4 w-4 flex-shrink-0 text-[var(--textTertiary)]" />
                            )}
                            <span className="truncate text-sm">
                              {index + 1}. {topic.title}
                            </span>
                          </div>
                          <span className="inline-flex flex-shrink-0 items-center gap-1 text-[11px] text-[var(--textTertiary)]">
                            <Clock className="h-3 w-3" />
                            {topic.estimatedMinutes}m
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </CardContent>
              </Card>

              {plan.skillGaps.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <Target className="h-4 w-4 text-[var(--primary)]" />
                      Your Skill Gap Analysis
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {plan.skillGaps.map((gap) => {
                      const gapDelta = Math.max(0, gap.targetScore - gap.currentScore);
                      return (
                        <div
                          key={gap.id}
                          className="rounded-lg border border-[var(--border)] bg-[var(--surface1)] p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--text)]">
                              {gap.skillName}
                            </span>
                            <Badge variant={PRIORITY_BADGE_VARIANT[gap.priority]} size="sm">
                              {gap.priority}
                            </Badge>
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--textSecondary)]">
                            <span>Now: {gap.currentScore}%</span>
                            <span>Target: {gap.targetScore}%</span>
                            {gapDelta > 0 && (
                              <span className="font-medium text-[var(--primary)]">
                                +{gapDelta}% needed
                              </span>
                            )}
                          </div>
                          <progress
                            value={Math.min(100, Math.max(0, gap.currentScore))}
                            max={100}
                            className="mt-1 h-1.5 w-full accent-[var(--primary)]"
                          />
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              )}
            </div>

          {/* Right Workspace: Tutorial Lesson, AI Chatbot, Study Notes & Practice (W3Schools Style) */}
          <div className="lg:col-span-8">
            {selectedTopic && (
              <Card className="flex h-full flex-col">
                <CardHeader className="border-b border-[var(--border)]">
                  {/* W3Schools-style Previous / Next bar */}
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!prevTopic}
                      onClick={() => prevTopic && setSelectedTopicId(prevTopic.id)}
                    >
                      <ChevronLeft className="mr-1 h-4 w-4" />
                      Previous
                    </Button>
                    <div className="flex items-center gap-2">
                      {selectedTopic.status !== 'COMPLETED' ? (
                        <Button
                          size="sm"
                          onClick={() => handleUpdateTopicStatus(selectedTopic, 'COMPLETED')}
                        >
                          Mark Completed
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleUpdateTopicStatus(selectedTopic, 'IN_PROGRESS')}
                        >
                          Completed ✓
                        </Button>
                      )}
                      <Button
                        size="sm"
                        disabled={!nextTopic}
                        onClick={() => nextTopic && setSelectedTopicId(nextTopic.id)}
                      >
                        Next
                        <ChevronRight className="ml-1 h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="info" size="sm">
                        {selectedTopic.skillName}
                      </Badge>
                      <Badge variant={PRIORITY_BADGE_VARIANT[selectedTopic.priority]} size="sm">
                        {selectedTopic.priority} PRIORITY
                      </Badge>
                      <Badge variant="default" size="sm">
                        {STATUS_LABELS[selectedTopic.status]}
                      </Badge>
                    </div>
                    <CardTitle className="mt-2 text-xl">{selectedTopic.title}</CardTitle>
                    <p className="mt-1 text-sm text-[var(--textSecondary)]">
                      {selectedTopic.conceptSummary}
                    </p>
                  </div>

                  {/* Workspace Tabs */}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('lesson')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                        activeTab === 'lesson'
                          ? 'bg-[var(--primary)] text-white'
                          : 'bg-[var(--surface1)] text-[var(--textSecondary)] hover:text-[var(--text)]'
                      }`}
                    >
                      <BookOpen className="h-4 w-4" />
                      Tutorial Lesson
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('chat')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                        activeTab === 'chat'
                          ? 'bg-[var(--primary)] text-white'
                          : 'bg-[var(--surface1)] text-[var(--textSecondary)] hover:text-[var(--text)]'
                      }`}
                    >
                      <Bot className="h-4 w-4" />
                      AI Tutor Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('notes')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                        activeTab === 'notes'
                          ? 'bg-[var(--primary)] text-white'
                          : 'bg-[var(--surface1)] text-[var(--textSecondary)] hover:text-[var(--text)]'
                      }`}
                    >
                      <FileText className="h-4 w-4" />
                      My Notes
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('practice')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                        activeTab === 'practice'
                          ? 'bg-[var(--primary)] text-white'
                          : 'bg-[var(--surface1)] text-[var(--textSecondary)] hover:text-[var(--text)]'
                      }`}
                    >
                      <HelpCircle className="h-4 w-4" />
                      Practice ({practiceQuestions.length})
                    </button>
                  </div>
                </CardHeader>

                <CardContent className="flex-1 p-4 sm:p-5">
                  {loadingTopicData ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
                    </div>
                  ) : activeTab === 'lesson' ? (
                    <div className="space-y-5">
                      {/* Concept Explanation */}
                      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-4">
                        <h3 className="text-sm font-bold text-[var(--text)]">
                          Concept Explanation
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-[var(--textSecondary)]">
                          {selectedTopic.lessonExplanation ?? selectedTopic.conceptSummary}
                        </p>
                      </div>

                      {/* Key Learning Objectives */}
                      {selectedTopic.objectives.length > 0 && (
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-4">
                          <h3 className="text-sm font-bold text-[var(--text)]">
                            What You&apos;ll Learn
                          </h3>
                          <ul className="mt-2 space-y-1.5 text-sm text-[var(--textSecondary)]">
                            {selectedTopic.objectives.map((obj, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--primary)]" />
                                <span>{obj}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* W3Schools-style Code / Scenario Example */}
                      {selectedTopic.codeExample && (
                        <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-slate-950 text-slate-100">
                          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                              <Code2 className="h-4 w-4 text-emerald-400" />
                              Example
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyExample(selectedTopic.codeExample!)}
                              className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
                            >
                              {copiedExample ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  Copy
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="overflow-x-auto p-4 text-xs leading-relaxed">
                            <code>{selectedTopic.codeExample}</code>
                          </pre>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setActiveTab('chat')}
                        >
                          <Bot className="mr-1.5 h-4 w-4" />
                          Ask AI Tutor About This
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => setActiveTab('practice')}
                        >
                          <HelpCircle className="mr-1.5 h-4 w-4" />
                          Take Topic Quiz
                        </Button>
                      </div>
                    </div>
                  ) : activeTab === 'chat' ? (
                    <div className="flex flex-col gap-4">
                      <div className="max-h-[420px] min-h-[260px] space-y-3 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-4">
                        {chatMessages.length === 0 ? (
                          <div className="py-8 text-center text-sm text-[var(--textSecondary)]">
                            Ask the AI Tutor any question about <strong>{selectedTopic.title}</strong>
                            — explanations, examples, or interview tips.
                          </div>
                        ) : (
                          chatMessages.map((msg) => (
                            <div
                              key={msg.id}
                              className={`flex ${
                                msg.role === 'candidate' ? 'justify-end' : 'justify-start'
                              }`}
                            >
                              <div
                                className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm whitespace-pre-wrap ${
                                  msg.role === 'candidate'
                                    ? 'bg-[var(--primary)] text-white'
                                    : 'border border-[var(--border)] bg-[var(--cardBg)] text-[var(--text)]'
                                }`}
                              >
                                {msg.content.replace(/\*\*/g, '')}
                              </div>
                            </div>
                          ))
                        )}
                        {sendingChat && (
                          <div className="flex justify-start">
                            <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--cardBg)] px-3.5 py-2 text-xs text-[var(--textSecondary)]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--primary)]" />
                              AI Tutor is thinking...
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {[
                          'Where am I weak?',
                          'Explain step by step',
                          'Give me an example',
                          'Quiz me on this',
                        ].map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            disabled={sendingChat}
                            onClick={() => void handleSendChat(prompt)}
                            className="rounded-full border border-[var(--border)] bg-[var(--surface1)] px-3 py-1 text-xs font-medium text-[var(--textSecondary)] transition hover:border-[var(--primary)] hover:text-[var(--text)] disabled:opacity-50"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              void handleSendChat();
                            }
                          }}
                          placeholder={`Ask about ${selectedTopic.title}...`}
                          className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface1)] px-3.5 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--primary)]"
                        />
                        <Button
                          onClick={() => void handleSendChat()}
                          disabled={!chatInput.trim() || sendingChat}
                        >
                          {sendingChat ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Send className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </div>
                  ) : activeTab === 'notes' ? (
                    <div className="space-y-3">
                      <textarea
                        rows={10}
                        value={noteContent}
                        onChange={(e) => setNoteContent(e.target.value)}
                        placeholder={`Write your key takeaways, code snippets, or formulas for ${selectedTopic.title}...`}
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-3.5 text-sm text-[var(--text)] outline-none focus:border-[var(--primary)]"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-[var(--textTertiary)]">
                          {noteUpdatedAt
                            ? `Last saved ${new Date(noteUpdatedAt).toLocaleString()}`
                            : 'Not saved yet'}
                        </span>
                        <Button onClick={handleSaveNote} disabled={savingNote}>
                          {savingNote ? 'Saving...' : 'Save Note'}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {practiceQuestions.length === 0 ? (
                        <p className="py-8 text-center text-sm text-[var(--textSecondary)]">
                          No practice questions available for this topic yet.
                        </p>
                      ) : (
                        practiceQuestions.map((q, qIdx) => {
                          const submission = practiceResults[q.id];
                          const chosen = selectedOptions[q.id];
                          return (
                            <div
                              key={q.id}
                              className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-4"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold text-[var(--text)]">
                                  Q{qIdx + 1}. {q.prompt}
                                </span>
                                <Badge variant="info" size="sm">
                                  {q.difficulty}
                                </Badge>
                              </div>
                              <div className="space-y-2">
                                {q.options.map((opt, optIdx) => (
                                  <label
                                    key={optIdx}
                                    className={`flex cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 text-sm ${
                                      chosen === optIdx
                                        ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                                        : 'border-[var(--border)] bg-[var(--cardBg)]'
                                    }`}
                                  >
                                    <input
                                      type="radio"
                                      name={`practice-${q.id}`}
                                      checked={chosen === optIdx}
                                      disabled={!!submission}
                                      onChange={() =>
                                        setSelectedOptions((prev) => ({
                                          ...prev,
                                          [q.id]: optIdx,
                                        }))
                                      }
                                    />
                                    <span className="text-[var(--text)]">{opt}</span>
                                  </label>
                                ))}
                              </div>
                              {!submission ? (
                                <Button
                                  size="sm"
                                  disabled={chosen === undefined || submittingQuestionId === q.id}
                                  onClick={() => handleSubmitPractice(q)}
                                >
                                  {submittingQuestionId === q.id ? 'Checking...' : 'Check Answer'}
                                </Button>
                              ) : (
                                <div
                                  className={`rounded-lg border p-3 text-xs ${
                                    submission.isCorrect
                                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                                      : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200'
                                  }`}
                                >
                                  <p className="font-semibold">
                                    {submission.isCorrect ? 'Correct!' : 'Not quite right.'}
                                  </p>
                                  <p className="mt-1">{submission.explanation}</p>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
