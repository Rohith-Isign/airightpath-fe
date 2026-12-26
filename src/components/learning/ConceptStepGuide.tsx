import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Code2,
  HelpCircle,
  Lightbulb,
  Sparkles,
  Target,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { LearningTopic, ProfessorSession } from '@/types/learning.types';

export interface ConceptStep {
  number: number;
  title: string;
  shortTitle: string;
  description: string;
  icon: React.ReactNode;
  buildPrompt: (topic: LearningTopic) => string;
}

const STEPS: ConceptStep[] = [
  {
    number: 1,
    title: 'Core Idea & Intuition',
    shortTitle: 'Core Idea',
    description: 'Understand what this concept is and why it matters in simple terms.',
    icon: <Lightbulb size={14} />,
    buildPrompt: (topic) =>
      `Walk me through Step 1 (Core Idea) for "${topic.title}" (${topic.skillName}). Explain what it is, why it matters, and give one super simple everyday analogy in plain spoken words.`,
  },
  {
    number: 2,
    title: 'Real-World / Code Example',
    shortTitle: 'Example',
    description: 'See a concrete practical example broken down line by line.',
    icon: <Code2 size={14} />,
    buildPrompt: (topic) =>
      `Walk me through Step 2 (Real-World Example) for "${topic.title}" (${topic.skillName}). Give one clear, practical example and explain how it works step by step.`,
  },
  {
    number: 3,
    title: 'Common Mistakes & Traps',
    shortTitle: 'Mistakes',
    description: 'Learn the subtle pitfalls candidates commonly miss in interviews.',
    icon: <AlertTriangle size={14} />,
    buildPrompt: (topic) =>
      `Walk me through Step 3 (Common Mistakes) for "${topic.title}" (${topic.skillName}).${
        topic.evidence ? ` Keep in mind my interview feedback: "${topic.evidence}".` : ''
      } Show the top 2 mistakes beginners make and the right way to think about them.`,
  },
  {
    number: 4,
    title: 'Quick Understanding Check',
    shortTitle: 'Quick Check',
    description: 'Test your understanding with a bite-sized interactive question.',
    icon: <HelpCircle size={14} />,
    buildPrompt: (topic) =>
      `Give me Step 4 (Quick Understanding Check) for "${topic.title}" (${topic.skillName}). Ask me ONE short, friendly conceptual question to verify I really understand it before we move on.`,
  },
  {
    number: 5,
    title: 'Apply in Interview Scenario',
    shortTitle: 'Apply',
    description: 'Practice explaining trade-offs and real interview follow-ups.',
    icon: <Target size={14} />,
    buildPrompt: (topic) =>
      `Walk me through Step 5 (Interview Scenario) for "${topic.title}" (${topic.skillName}). Ask me one realistic interview question and share what a strong senior-level answer includes after I respond.`,
  },
];

interface ConceptStepGuideProps {
  topic: LearningTopic;
  session: ProfessorSession | null;
  busy: boolean;
  isPaused: boolean;
  onAskStepPrompt: (prompt: string) => void;
  onNextStepAnswer: (prompt: string) => void;
}

/**
 * Interactive 5-step concept walkthrough inside the AI Professor stage.
 * Computes mastered progress directly from the active session's scored turns (zero DB schema changes)
 * and lets the learner jump to any step or tap quick coaching prompts with one click.
 */
export function ConceptStepGuide({
  topic,
  session,
  busy,
  isPaused,
  onAskStepPrompt,
  onNextStepAnswer,
}: ConceptStepGuideProps) {
  const autoStep = useMemo(() => {
    if (!session || session.topicId !== topic.id) return 1;
    const progressed = session.turns.filter(
      (t) =>
        t.role === 'candidate' &&
        (t.understandingLevel === 'STRONG' || t.understandingLevel === 'DEVELOPING'),
    ).length;
    return Math.min(STEPS.length, 1 + progressed);
  }, [session, topic.id]);

  const [selectedStep, setSelectedStep] = useState<number>(autoStep);

  useEffect(() => {
    setSelectedStep(autoStep);
  }, [autoStep, topic.id]);

  const currentStep = STEPS.find((s) => s.number === selectedStep) ?? STEPS[0];
  const sessionActive = session?.status === 'ACTIVE' && session.topicId === topic.id;
  const completedCount = sessionActive ? Math.max(0, autoStep - 1) : session?.status === 'COMPLETED' ? 5 : 0;
  const progressPct = Math.round((completedCount / STEPS.length) * 100);

  const handleExplainCurrentStep = () => {
    onAskStepPrompt(currentStep.buildPrompt(topic));
  };

  const handleAdvanceStep = () => {
    const nextNum = Math.min(STEPS.length, selectedStep + 1);
    setSelectedStep(nextNum);
    const next = STEPS.find((s) => s.number === nextNum) ?? currentStep;
    if (sessionActive && !isPaused) {
      onNextStepAnswer(
        `I understand Step ${currentStep.number} (${currentStep.title}). Please move on to Step ${next.number}: ${next.title}.`,
      );
    } else {
      onAskStepPrompt(next.buildPrompt(topic));
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--primary)]" />
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
            Interactive Step-by-Step Guide
          </span>
          <Badge variant="info" size="sm">
            Step {selectedStep} of {STEPS.length}
          </Badge>
        </div>
        <span className="text-[11px] font-medium text-[var(--textSecondary)]">
          {progressPct}% completed
        </span>
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]/70">
        <div
          className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
          style={{ width: `${Math.max(sessionActive || completedCount > 0 ? 12 : 0, progressPct)}%` }}
        />
      </div>

      {/* 5 Clickable Steps */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
        {STEPS.map((step) => {
          const isCurrent = step.number === selectedStep;
          const isDone =
            session?.status === 'COMPLETED' || (sessionActive && step.number < autoStep);

          return (
            <button
              key={step.number}
              type="button"
              onClick={() => setSelectedStep(step.number)}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-left transition ${
                isCurrent
                  ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)] shadow-sm'
                  : isDone
                    ? 'border-[var(--success)]/40 bg-[var(--success)]/5 text-[var(--text)] hover:bg-[var(--success)]/10'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)]'
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  isDone
                    ? 'bg-[var(--success)] text-white'
                    : isCurrent
                      ? 'bg-[var(--primary)] text-white'
                      : 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]'
                }`}
              >
                {isDone ? <CheckCircle2 size={12} /> : step.number}
              </span>
              <span className="truncate text-[11px] font-semibold">{step.shortTitle}</span>
            </button>
          );
        })}
      </div>

      {/* Active Step Card + One-Click Interactive Controls */}
      <div className="flex flex-col gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
            <span className="text-[var(--primary)]">{currentStep.icon}</span>
            Step {currentStep.number}: {currentStep.title}
          </p>
          <p className="text-xs text-[var(--textSecondary)]">{currentStep.description}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            leftIcon={<Sparkles size={13} />}
            onClick={handleExplainCurrentStep}
          >
            Explain Step {currentStep.number}
          </Button>
          {selectedStep < STEPS.length && (
            <Button
              type="button"
              size="sm"
              disabled={busy}
              rightIcon={<ArrowRight size={13} />}
              onClick={handleAdvanceStep}
            >
              Next Step
            </Button>
          )}
        </div>
      </div>

      {/* Quick Interactive Learning Chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-medium text-[var(--textTertiary)]">Quick ask:</span>
        {[
          {
            label: 'Simplify this',
            prompt: `Explain "${topic.title}" (Step ${currentStep.number}: ${currentStep.title}) much more simply, like I am learning it for the first time, with one everyday analogy.`,
          },
          {
            label: 'Give me an example',
            prompt: `Give me a clear step-by-step real-world or code example for "${topic.title}" focused on ${currentStep.title}.`,
          },
          {
            label: 'Common mistakes',
            prompt: `What are the most common mistakes or interview traps for "${topic.title}", and how do I avoid them?`,
          },
          {
            label: 'Quiz me',
            prompt: `Ask me one quick interactive question about "${topic.title}" (${currentStep.title}) to check my understanding.`,
          },
        ].map((chip) => (
          <button
            key={chip.label}
            type="button"
            disabled={busy}
            onClick={() => onAskStepPrompt(chip.prompt)}
            className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--textSecondary)] transition hover:border-[var(--primary)] hover:bg-[var(--primary)]/5 hover:text-[var(--primary)] disabled:opacity-50"
          >
            {chip.label}
          </button>
        ))}
      </div>
    </div>
  );
}
