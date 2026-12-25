import { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Code2,
  Dumbbell,
  Flag,
  Lightbulb,
  Loader2,
  MessageCircle,
  NotebookPen,
  PenLine,
  RefreshCw,
  RotateCcw,
  Sparkles,
  AlertTriangle,
  TrendingUp,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { InlineText, RichText } from '@/components/learning/RichText';
import { CodeExampleGuide } from '@/components/learning/CodeExampleGuide';
import { PracticePanel } from '@/components/learning/PracticePanel';
import { NotesPanel } from '@/components/learning/NotesPanel';
import { TopicTestPanel } from '@/components/learning/TopicTestPanel';
import { CodePlayground } from '@/components/learning/CodePlayground';
import { LANGUAGE_LABEL } from '@/types/practice.types';
import { LearningServiceError, learningService } from '@/services/learning.service';
import { prefetchCached, useCachedLoad } from '@/hooks/useCachedLoad';
import type { LearningTopic, LessonContent, TopicProgressStatus } from '@/types/learning.types';

type LessonTab = 'lesson' | 'practice' | 'test' | 'notes';

const lessonKey = (topicId: string) => `learn:lesson:${topicId}`;

/**
 * The four tabs, presented as the order to work in. Every topic is learned the
 * same way, so after one topic the candidate knows the routine for all of them.
 */
const STEPS: { tab: LessonTab; title: string; hint: string; icon: typeof BookOpen }[] = [
  { tab: 'lesson', title: 'Learn', hint: 'Read & run examples', icon: BookOpen },
  { tab: 'practice', title: 'Practise', hint: 'MCQs + code editor', icon: Dumbbell },
  { tab: 'test', title: 'Pass the test', hint: '70%+ marks complete', icon: ClipboardCheck },
  { tab: 'notes', title: 'Notes', hint: 'Save key takeaways', icon: NotebookPen },
];

/** What a candidate gets in a RightPath lesson that a course video does not give them. */
const FEATURES: { icon: typeof BookOpen; title: string; text: string }[] = [
  { icon: Flag, title: 'Made from your interview', text: 'This topic is here because of a gap your interview found.' },
  {
    icon: MessageCircle,
    title: 'AI tutor on this topic',
    text: 'Stuck? "Ask AI Tutor" answers about exactly this lesson.',
  },
  { icon: Dumbbell, title: 'Practise until it sticks', text: 'Questions mark themselves, so you know straight away.' },
  { icon: TrendingUp, title: 'Your roadmap moves', text: 'Pass the topic test and this step is ticked off.' },
];

const GUIDE_KEY = 'rp.learn.lessonGuideHidden';

/** The evidence labels the gap report writes, said the way a candidate would. */
const EVIDENCE_LABEL: [RegExp, string][] = [
  [/^Concept never asked:\s*/i, 'Not covered in your interview: '],
  [/^Concept answered incorrectly:\s*/i, 'Answered incorrectly: '],
  [/^Concept only partly covered:\s*/i, 'Only partly answered: '],
  [/^Q(\d+):\s*/i, 'Question $1: '],
];

/**
 * The gap report's evidence arrives as one run of text ("…not a low mark. Concept
 * never asked: X Concept never asked: Y"). Split it back into its points and say
 * each plainly, so the candidate can read why the topic is in their plan.
 */
function evidencePoints(evidence: string): string[] {
  return (
    evidence
      .replace(/\s+(?=(Concept (never asked|answered incorrectly|only partly covered):|Q\d+:))/gi, '\n')
      .split('\n')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => EVIDENCE_LABEL.reduce((text, [re, label]) => text.replace(re, label), p))
      // "L2 TECHNICAL interview" → "L2 technical interview"
      .map((p) =>
        p.replace(
          /\b(L[1-4]) ([A-Z][A-Z_ ]*[A-Z])\b/g,
          (_m, l: string, w: string) => `${l} ${w.replace(/_/g, ' ').toLowerCase()}`,
        ),
      )
  );
}

function WhyThisTopic({ evidence }: { evidence: string }) {
  const points = evidencePoints(evidence);
  return (
    <section className="rounded-xl border border-[var(--warning)]/40 bg-[var(--warning)]/5 p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
        <Flag size={15} className="text-[var(--warning)]" /> Why this topic is in your plan
      </p>
      <ul className="mt-2 space-y-1.5 text-sm text-[var(--text)]">
        {points.map((p, i) => (
          <li key={i} className="flex gap-2">
            <ChevronRight size={15} className="mt-0.5 shrink-0 text-[var(--warning)]" />
            <span>{p}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * One topic, laid out like a W3Schools chapter: title, « Previous / Next »,
 * short sections each with an example box, tip callouts, key points, common
 * mistakes and "Try it yourself" exercises with hint and solution.
 *
 * Completion is earned: the bottom of every lesson leads to the topic test, and
 * passing it (70%+) is what marks the topic completed. After that the same tab
 * offers the re-test.
 *
 * The lesson is written by the AI the first time the topic is opened (so the
 * first open takes a few seconds) and is stored, so it reads the same afterwards.
 */
export function LessonViewer({
  topic,
  initialTab = 'lesson',
  onNavigate,
  onBackToTopics,
  onScrollToTop,
  onStatusChange,
}: {
  topic: LearningTopic;
  initialTab?: LessonTab;
  onNavigate: (topicId: string) => void;
  onBackToTopics?: () => void;
  onScrollToTop?: () => void;
  /** `testScore` is passed when a topic test was just passed, so the roadmap can show it. */
  onStatusChange: (topicId: string, status: TopicProgressStatus, testScore?: number) => void;
}) {
  const [tab, setTab] = useState<LessonTab>(initialTab);
  // The "what you get" strip shows until the candidate closes it, then stays out of the way.
  const [guideHidden, setGuideHidden] = useState(() => {
    try {
      return localStorage.getItem(GUIDE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const setGuide = (hidden: boolean) => {
    setGuideHidden(hidden);
    try {
      localStorage.setItem(GUIDE_KEY, hidden ? '1' : '0');
    } catch {
      // private mode: the choice lasts for this visit only
    }
  };
  // Cached: a lesson read before opens instantly (and refreshes quietly).
  const {
    data,
    error: loadError,
    reload,
  } = useCachedLoad<LessonContent>(lessonKey(topic.id), () => learningService.getLesson(topic.id));
  const lesson = data ?? null;
  const loading = !lesson && !loadError;
  const error = loadError
    ? loadError instanceof LearningServiceError
      ? loadError.message
      : 'Could not load this lesson.'
    : null;

  useEffect(() => {
    setTab(initialTab);
  }, [topic.id, initialTab]);

  // Opening a not-started topic starts it on the server; mirror that locally.
  const opened = Boolean(lesson);
  useEffect(() => {
    if (opened && topic.status === 'NOT_STARTED') onStatusChange(topic.id, 'IN_PROGRESS');
    // onStatusChange is a parent callback; only the topic and its first load matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, topic.id]);

  // The next lesson is fetched while this one is read, so "Next" opens at once.
  const nextId = lesson?.nextTopicId;
  useEffect(() => {
    if (nextId) prefetchCached(lessonKey(nextId), () => learningService.getLesson(nextId), 60_000);
  }, [nextId]);

  // W3Schools-style chapter buttons: « Previous outlined, Next » solid green.
  // The server's previous/next walk the whole roadmap, so Next can cross into the next skill.
  const nav = lesson && (
    <div className="flex items-center justify-between gap-2">
      <Button
        variant="outline"
        disabled={!lesson.previousTopicId}
        leftIcon={<ChevronLeft size={16} />}
        onClick={() => lesson.previousTopicId && onNavigate(lesson.previousTopicId)}
      >
        Previous
      </Button>
      <Button
        variant="primary"
        disabled={!lesson.nextTopicId}
        rightIcon={<ChevronRight size={16} />}
        onClick={() => lesson.nextTopicId && onNavigate(lesson.nextTopicId)}
      >
        Next
      </Button>
    </div>
  );

  return (
    <article className="space-y-5 pb-20">
      <header className="space-y-4 border-b border-[var(--border)] pb-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                {topic.skillName}
              </span>
              <Badge variant="info" size="sm">
                ~{topic.estimatedMinutes} min
              </Badge>
              {topic.status === 'COMPLETED' ? (
                <Badge variant="success" size="sm">
                  Completed{topic.testScore != null ? ` · ${topic.testScore}%` : ''}
                </Badge>
              ) : (
                topic.testScore != null && (
                  <Badge variant="warning" size="sm">
                    Best {topic.testScore}% · 70% to pass
                  </Badge>
                )
              )}
              {topic.retestScore != null && (
                <Badge variant={topic.retestScore >= 70 ? 'success' : 'warning'} size="sm">
                  Re-test {topic.retestScore}%
                </Badge>
              )}
            </div>
            <h1 className="text-2xl font-bold leading-tight tracking-tight text-[var(--text)] sm:text-3xl">
              <InlineText text={topic.title} />
            </h1>
            {topic.baselineScore != null && (
              <p className="text-xs font-medium text-[var(--textSecondary)]">
                Interview baseline score: {topic.baselineScore}/100
              </p>
            )}
          </div>
          {nav && <div className="flex shrink-0 items-center gap-2">{nav}</div>}
        </div>
      </header>

      {!guideHidden ? (
        <section className="rounded-xl border border-[var(--primary)]/25 bg-[var(--primary)]/5 p-4">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-bold text-[var(--text)]">What you get in this lesson</p>
            <button
              type="button"
              onClick={() => setGuide(true)}
              className="-m-1 rounded-md p-1 text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)]"
              aria-label="Hide this guide"
            >
              <X size={16} />
            </button>
          </div>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex items-start gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)]/10 text-[var(--primary)]">
                  <f.icon size={16} />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-[var(--text)]">{f.title}</span>
                  <span className="block text-xs leading-snug text-[var(--textSecondary)]">{f.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* The four tabs as numbered steps: what to do, and in which order. */}
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
            How to learn this topic
          </p>
          {guideHidden && (
            <button
              type="button"
              onClick={() => setGuide(false)}
              className="text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              What you get here
            </button>
          )}
        </div>
        <div role="tablist" aria-label="Steps for this topic" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {STEPS.map((step, i) => {
            const active = tab === step.tab;
            const passed = topic.status === 'COMPLETED';
            const done = (step.tab === 'lesson' && topic.status !== 'NOT_STARTED') || (step.tab === 'test' && passed);
            const hint =
              step.tab === 'test' && passed
                ? `Passed${topic.testScore != null ? ` · ${topic.testScore}%` : ''} · re-test`
                : step.tab === 'test' && topic.testScore != null
                  ? `Best ${topic.testScore}% · 70% to pass`
                  : step.hint;
            return (
              <button
                key={step.tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(step.tab);
                  onScrollToTop?.();
                }}
                className={`flex h-full items-center gap-2.5 rounded-xl border px-3 py-3 text-left transition ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--primary)]/5 shadow-sm'
                    : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]/50'
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    done
                      ? 'bg-[var(--primary)] text-white'
                      : active
                        ? 'bg-[var(--primary)]/15 text-[var(--primary)]'
                        : 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]'
                  }`}
                >
                  {done ? <CheckCircle2 size={15} /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`flex items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold leading-tight ${
                      active ? 'text-[var(--primary)]' : 'text-[var(--text)]'
                    }`}
                  >
                    <step.icon size={13} className="shrink-0" />
                    <span className="truncate">{step.tab === 'test' && passed ? 'Re-test' : step.title}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] leading-snug text-[var(--textSecondary)]">{hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'practice' ? (
        <div className="space-y-6">
          <PracticePanel topicId={topic.id} />
          <TopicCodingSandbox skillName={topic.skillName} topicTitle={topic.title} />
        </div>
      ) : tab === 'test' ? (
        <TopicTestPanel
          topic={topic}
          onPassed={(id, score) => onStatusChange(id, 'COMPLETED', score)}
          onReadLesson={() => {
            setTab('lesson');
            onScrollToTop?.();
          }}
          onBackToTopics={onBackToTopics}
          onNextTopic={lesson?.nextTopicId ? () => onNavigate(lesson.nextTopicId!) : undefined}
          scrollContainerToTop={onScrollToTop}
        />
      ) : tab === 'notes' ? (
        <NotesPanel topicId={topic.id} />
      ) : loading ? (
        <div className="flex flex-col items-center gap-3 py-16 text-sm text-[var(--textSecondary)]" role="status">
          <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
          {topic.lessonReady ? 'Loading lesson…' : 'Writing your lesson for the first time — this takes a few seconds…'}
        </div>
      ) : error ? (
        <div className="space-y-3 rounded-xl border border-[var(--border)] p-6 text-center">
          <p className="text-sm text-[var(--textSecondary)]">{error}</p>
          <Button size="sm" variant="outline" leftIcon={<RotateCcw size={14} />} onClick={() => void reload()}>
            Try again
          </Button>
        </div>
      ) : (
        lesson && (
          <div className="space-y-6">
            {topic.evidence && <WhyThisTopic evidence={topic.evidence} />}

            <RichText text={lesson.introduction} className="text-base" />

            {topic.objectives.length > 0 && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surfaceHover)] p-4">
                <p className="mb-2 text-sm font-semibold text-[var(--text)]">In this lesson you will</p>
                <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--text)]">
                  {topic.objectives.map((o, i) => (
                    <li key={i}>
                      <InlineText text={o} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {lesson.sections.map((section, i) => (
              <LessonSectionCard
                key={`${topic.id}-sec-${i}`}
                topicId={topic.id}
                skillName={topic.skillName}
                topicTitle={topic.title}
                section={section}
              />
            ))}

            {lesson.keyPoints.length > 0 && (
              <section className="space-y-2 border-t border-[var(--border)] pt-5">
                <h2 className="text-xl font-semibold text-[var(--text)]">Summary</h2>
                <ul className="space-y-2">
                  {lesson.keyPoints.map((p, i) => (
                    <li key={i} className="flex gap-2 text-sm leading-relaxed text-[var(--text)]">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--success)]" />
                      <InlineText text={p} />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {(lesson.useCases?.length ?? 0) > 0 && (
              <section className="space-y-2">
                <h2 className="text-xl font-semibold text-[var(--text)]">Real-world use cases</h2>
                <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
                  {lesson.useCases!.map((u, i) => (
                    <li key={i}>
                      <InlineText text={u} />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {lesson.commonMistakes.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-xl font-semibold text-[var(--text)]">Common mistakes</h2>
                <ul className="space-y-2">
                  {lesson.commonMistakes.map((m, i) => (
                    <li key={i} className="flex gap-2 text-sm leading-relaxed text-[var(--text)]">
                      <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--warning)]" />
                      <InlineText text={m} />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {lesson.exercises.length > 0 && (
              <section className="space-y-3 border-t border-[var(--border)] pt-5">
                <h2 className="text-xl font-semibold text-[var(--text)]">Try it yourself</h2>
                {lesson.exercises.map((ex, i) => (
                  <ExerciseCard
                    key={i}
                    index={i + 1}
                    prompt={ex.prompt}
                    hint={ex.hint}
                    solution={ex.solution}
                    language={exerciseLanguage(topic.skillName, ex.solution)}
                    storageKey={`rp.learn.exercise.${topic.id}.${i}`}
                  />
                ))}
              </section>
            )}

            {/* "Test yourself" closes every chapter; passing the test is what completes the topic. */}
            <div className="flex flex-col gap-3 rounded-xl border-2 border-[var(--primary)] bg-[var(--surfaceHover)] p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <ClipboardCheck className="mt-0.5 h-6 w-6 flex-shrink-0 text-[var(--primary)]" />
                <div>
                  <p className="font-semibold text-[var(--text)]">
                    {topic.status === 'COMPLETED' ? 'Check it stuck' : 'Test yourself'}
                  </p>
                  <p className="text-sm text-[var(--textSecondary)]">
                    {topic.status === 'COMPLETED'
                      ? 'Take the re-test with new questions and compare with your first score.'
                      : '10 MCQs on this lesson. Score 70% or more to complete the topic.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setTab('practice')}>
                  Practice first
                </Button>
                <Button leftIcon={<CheckCircle2 size={16} />} onClick={() => setTab('test')}>
                  {topic.status === 'COMPLETED' ? 'Take re-test' : 'Take topic test'}
                </Button>
              </div>
            </div>

            {nav}
          </div>
        )
      )}
    </article>
  );
}

/** Languages the code runner takes. */
const RUNNABLE = Object.keys(LANGUAGE_LABEL);

/**
 * The language a lesson's exercises are written in: the solution's code fence
 * first (```java), then the skill's name. Null for skills that are not
 * programming (aptitude, communication): those get a plain answer box.
 */
function exerciseLanguage(skillName: string, solution?: string | null): string | null {
  const fence = solution?.match(/```\s*([a-z+#]+)/i)?.[1]?.toLowerCase();
  const pick = (s: string) => {
    if (/\b(java|spring)\b/.test(s)) return 'java';
    if (/python|django|flask|\bpy\b/.test(s)) return 'python';
    if (/javascript|\bjs\b|node|react|typescript|\bts\b|angular|vue/.test(s)) return 'javascript';
    if (/c\+\+|\bcpp\b/.test(s)) return 'cpp';
    if (/^c$|\bc programming\b|\bc language\b/.test(s)) return 'c';
    return null;
  };
  return (fence && pick(fence)) || pick(skillName.toLowerCase());
}

/** A first program to type into, with the task as a comment so it stays in view. */
function starterCode(language: string, prompt: string) {
  const task = prompt.replace(/\s+/g, ' ').trim();
  switch (language) {
    case 'java':
      return `// Exercise: ${task}\npublic class Main {\n    public static void main(String[] args) {\n        // Write your code here\n\n    }\n}\n`;
    case 'python':
      return `# Exercise: ${task}\n# Write your code here\n\n`;
    case 'javascript':
      return `// Exercise: ${task}\n// Write your code here\n\n`;
    case 'cpp':
      return `// Exercise: ${task}\n#include <iostream>\nusing namespace std;\n\nint main() {\n    // Write your code here\n\n    return 0;\n}\n`;
    case 'c':
      return `// Exercise: ${task}\n#include <stdio.h>\n\nint main() {\n    // Write your code here\n\n    return 0;\n}\n`;
    default:
      return '';
  }
}

/**
 * One exercise: the task, a place to do it, then hint and solution.
 * Programming skills get the code editor with Run (input box and real output);
 * other skills get an answer box. Both keep what was typed in this browser.
 */
function ExerciseCard({
  index,
  prompt,
  hint,
  solution,
  language,
  storageKey,
}: {
  index: number;
  prompt: string;
  hint?: string | null;
  solution?: string | null;
  language: string | null;
  storageKey: string;
}) {
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [writing, setWriting] = useState(() => {
    try {
      return Object.keys(localStorage).some((k) => k.startsWith(storageKey));
    } catch {
      return false;
    }
  });
  const [answer, setAnswer] = useState(() => {
    try {
      return localStorage.getItem(`${storageKey}.text`) ?? '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    try {
      if (answer) localStorage.setItem(`${storageKey}.text`, answer);
      else localStorage.removeItem(`${storageKey}.text`);
    } catch {
      /* storage off */
    }
  }, [answer, storageKey]);

  return (
    <div className="space-y-3 rounded-xl border border-[var(--border)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[var(--text)]">Exercise {index}</p>
        {language && (
          <span className="rounded-md bg-[var(--primary)]/10 px-2 py-0.5 text-xs font-medium text-[var(--primary)]">
            {LANGUAGE_LABEL[language] ?? language}
          </span>
        )}
      </div>
      <RichText text={prompt} />

      {writing ? (
        language ? (
          <CodePlayground
            initialCode={starterCode(language, prompt)}
            language={language}
            languages={RUNNABLE}
            starter={(l) => starterCode(l, prompt)}
            storageKey={storageKey}
            height="320px"
            onClose={() => setWriting(false)}
          />
        ) : (
          <textarea
            aria-label={`Your answer to exercise ${index}`}
            rows={6}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Write your answer here, then compare it with the solution."
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-sm text-[var(--text)] outline-none focus:border-[var(--primary)]"
          />
        )
      ) : null}

      <div className="flex flex-wrap gap-2">
        {!writing && (
          <Button
            size="sm"
            leftIcon={language ? <Code2 size={14} /> : <PenLine size={14} />}
            onClick={() => setWriting(true)}
          >
            {language ? 'Write & run code' : 'Write your answer'}
          </Button>
        )}
        {hint && (
          <Button size="sm" variant="outline" onClick={() => setShowHint((v) => !v)}>
            {showHint ? 'Hide hint' : 'Show hint'}
          </Button>
        )}
        {solution && (
          <Button size="sm" variant="ghost" onClick={() => setShowSolution((v) => !v)}>
            {showSolution ? 'Hide solution' : 'Show solution'}
          </Button>
        )}
      </div>
      {showHint && hint && (
        <p className="rounded-lg border-l-4 border-[var(--warning)] bg-[var(--warning)]/10 p-3 text-sm text-[var(--text)]">
          {hint}
        </p>
      )}
      {showSolution && solution && (
        <div className="rounded-lg border border-[var(--border)] bg-[color-mix(in_srgb,var(--primary)_4%,var(--background))] p-3">
          <RichText text={solution} />
        </div>
      )}
    </div>
  );
}

/**
 * Optional coding sandbox shown inside Practise for technical/coding skills so
 * candidates can run real code alongside MCQs for every coding topic.
 */
function inferCodingLanguage(skillName: string): { language: string; starter: string } | null {
  const s = skillName.toLowerCase();
  if (s.includes('javascript') || s.includes('react') || s.includes('node') || s.includes('typescript')) {
    return {
      language: 'javascript',
      starter: `// Practice ${skillName}\nfunction solve() {\n  console.log("Ready to practise ${skillName}!");\n}\nsolve();\n`,
    };
  }
  if (s.includes('python') || s.includes('django') || s.includes('flask')) {
    return {
      language: 'python',
      starter: `# Practice ${skillName}\ndef solve():\n    print("Ready to practise ${skillName}!")\n\nsolve()\n`,
    };
  }
  if (s.includes('java') || s.includes('spring')) {
    return {
      language: 'java',
      starter: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Ready to practise ${skillName}!");\n    }\n}\n`,
    };
  }
  if (s.includes('c++') || s.includes('cpp')) {
    return {
      language: 'cpp',
      starter: `#include <iostream>\nusing namespace std;\n\nint main() {\n    cout << "Ready to practise ${skillName}!" << endl;\n    return 0;\n}\n`,
    };
  }
  return null;
}

function TopicCodingSandbox({ skillName, topicTitle }: { skillName: string; topicTitle: string }) {
  const inferred = inferCodingLanguage(skillName);
  const [open, setOpen] = useState(false);
  if (!inferred) return null;

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
            <Code2 size={16} className="text-[var(--primary)]" /> Coding Practice Playground ({LANGUAGE_LABEL[inferred.language] ?? inferred.language})
          </p>
          <p className="mt-0.5 text-xs text-[var(--textSecondary)]">
            Write and execute code related to <strong className="text-[var(--text)]">{topicTitle}</strong> right here.
          </p>
        </div>
        <Button size="sm" variant={open ? 'outline' : 'primary'} onClick={() => setOpen((v) => !v)}>
          {open ? 'Hide playground' : 'Open code editor'}
        </Button>
      </div>
      {open && (
        <div className="mt-4">
          <CodePlayground
            initialCode={inferred.starter}
            language={inferred.language}
            storageKey={`rp.coding.${skillName}.${topicTitle}`}
            height="280px"
            onClose={() => setOpen(false)}
          />
        </div>
      )}
    </section>
  );
}

function readCachedDeepDive(key: string): string {
  try {
    return window.sessionStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function writeCachedDeepDive(key: string, value: string) {
  try {
    if (value.trim()) window.sessionStorage.setItem(key, value);
  } catch {
    /* sessionStorage unavailable */
  }
}

function isRunnableLanguage(language: string): boolean {
  const l = language.toLowerCase();
  return RUNNABLE.includes(l);
}

/**
 * One section of a roadmap lesson:
 * - Rich theory body rendered cleanly via RichText
 * - On-demand "Explain deeper" button so even previously-saved short sections
 *   expand into a thorough, multi-paragraph mentor walkthrough (cached in sessionStorage)
 * - Upgraded CodeExampleGuide (line numbers, Copy, closeable Try it Yourself editor,
 *   built-in explanation, and streaming line-by-line + `#`/`//` commented walkthrough)
 * - Cleanly formatted Note callout (no raw backticks!)
 */
function LessonSectionCard({
  topicId,
  skillName,
  topicTitle,
  section,
}: {
  topicId: string;
  skillName: string;
  topicTitle: string;
  section: LessonContent['sections'][number];
}) {
  const cacheKey = `rp.deepdive.${topicId}.${section.heading.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  const [deepText, setDeepText] = useState(() => readCachedDeepDive(cacheKey));
  const [deepOpen, setDeepOpen] = useState(() => Boolean(readCachedDeepDive(cacheKey)));
  const [deepLoading, setDeepLoading] = useState(false);
  const [deepError, setDeepError] = useState<string | null>(null);

  const commentPrefix =
    section.example?.language?.toLowerCase() === 'python' ||
    section.example?.language?.toLowerCase() === 'text'
      ? '#'
      : section.example?.language?.toLowerCase() === 'sql'
        ? '--'
        : '//';

  const explainDeeper = async () => {
    setDeepOpen(true);
    setDeepLoading(true);
    setDeepError(null);
    setDeepText('');

    const prompt =
      `Give a crystal-clear, deep, comprehensive explanation of the sub-topic "${section.heading}" ` +
      `inside "${topicTitle}" (${skillName}) for a learner preparing for technical interviews.\n\n` +
      `The short summary currently shown is:\n"${section.body}"\n\n` +
      `Do NOT repeat a 2-line summary — go genuinely deep and format cleanly using **bold** headings, ` +
      `bullet/numbered lists, fenced code blocks, and \`inline code\` (do not use # markdown headings for titles):\n` +
      `1. **Intuition & real-world analogy**: Explain the idea simply so anyone grasps it immediately.\n` +
      `2. **How it works deeply (under the hood)**: Step-by-step mechanics, key rules, and why it is designed this way.\n` +
      `3. **Clear example with \`${commentPrefix}\` inline comments**: A practical, beginner-friendly example where key lines have clear \`${commentPrefix}\` comments explaining why each line is written, plus expected output.\n` +
      `4. **When to use it vs when not to**: Trade-offs, alternatives, and real-world use cases.\n` +
      `5. **Common mistakes & interview follow-ups**: 2–3 pitfalls and how interviewers test this concept.`;

    let accumulated = '';
    try {
      await learningService.streamChatMessage(topicId, prompt, (chunk) => {
        accumulated += chunk;
        setDeepText(accumulated);
      });
      writeCachedDeepDive(cacheKey, accumulated);
    } catch (err) {
      setDeepError(
        err instanceof LearningServiceError
          ? err.message
          : 'Could not load a deeper explanation right now. Please try again.',
      );
    } finally {
      setDeepLoading(false);
    }
  };

  return (
    <section className="space-y-4 border-t border-[var(--border)] pt-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-xl font-bold text-[var(--text)]">
          <InlineText text={section.heading} />
        </h2>
        <button
          type="button"
          disabled={deepLoading}
          onClick={() => {
            if (deepText && !deepLoading) {
              setDeepOpen((o) => !o);
            } else {
              void explainDeeper();
            }
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
            deepOpen && deepText
              ? 'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200'
              : 'border-emerald-300 bg-[var(--surface)] text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/40'
          }`}
        >
          {deepLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
          {deepLoading
            ? 'Expanding…'
            : deepText
              ? deepOpen
                ? 'Hide Deep Dive'
                : 'Show Deep Dive'
              : 'Explain deeper'}
        </button>
      </div>

      <RichText text={section.body} className="text-[15px] leading-7 text-[var(--text)]" />

      {deepOpen && (deepLoading || deepText || deepError) && (
        <div className="rounded-2xl border border-emerald-200 bg-[var(--surface)] shadow-sm dark:border-emerald-900/70">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-50/70 px-4 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/35">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              {deepLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              Deep Explanation &amp; Example — {section.heading}
            </span>
            <div className="flex items-center gap-2">
              {!deepLoading && (
                <button
                  type="button"
                  onClick={() => void explainDeeper()}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-emerald-800 transition hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
                >
                  <RefreshCw size={11} /> Refresh
                </button>
              )}
              <button
                type="button"
                onClick={() => setDeepOpen(false)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--textSecondary)] transition hover:bg-[var(--surfaceHover)] hover:text-[var(--text)]"
              >
                <ChevronUp size={13} /> Hide
              </button>
            </div>
          </div>
          <div className="p-5">
            {deepError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--error)]">
                <span>{deepError}</span>
                <button
                  type="button"
                  onClick={() => void explainDeeper()}
                  className="rounded-md border border-rose-300 px-2.5 py-1 font-semibold hover:bg-rose-50 dark:border-rose-800 dark:hover:bg-rose-950/40"
                >
                  Retry
                </button>
              </div>
            ) : deepText ? (
              <RichText text={deepText} className="text-[14px] leading-7 text-[var(--text)]" />
            ) : (
              <div className="flex items-center gap-2 py-2 text-sm text-[var(--textSecondary)]">
                <Loader2 size={15} className="animate-spin text-emerald-600" />
                Writing a thorough explanation with analogy, mechanics, and commented examples…
              </div>
            )}
          </div>
        </div>
      )}

      {!deepOpen && deepText && (
        <button
          type="button"
          onClick={() => setDeepOpen(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-300"
        >
          <ChevronDown size={14} /> Show saved deep explanation
        </button>
      )}

      {section.example && (
        <CodeExampleGuide
          example={{
            code: section.example.snippet,
            language: section.example.language,
            explanation: section.example.explanation ?? '',
            output: null,
          }}
          runnable={isRunnableLanguage(section.example.language)}
          streamPrompt={(prompt, onToken) => learningService.streamChatMessage(topicId, prompt, onToken)}
          cacheNamespace={`lesson.${topicId}`}
          sectionHeading={section.heading}
        />
      )}

      {section.tip && (
        <div className="flex gap-2.5 rounded-xl border-l-4 border-[var(--primary)] bg-emerald-50/40 p-3.5 text-sm leading-relaxed text-[var(--text)] dark:bg-emerald-950/20">
          <Lightbulb className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--primary)]" />
          <span>
            <strong className="mr-1">Note:</strong>
            <InlineText text={section.tip} />
          </span>
        </div>
      )}
    </section>
  );
}
