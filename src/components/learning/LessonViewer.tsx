import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Lightbulb,
  Loader2,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { CodeBlock, RichText } from '@/components/learning/RichText';
import { PracticePanel } from '@/components/learning/PracticePanel';
import { NotesPanel } from '@/components/learning/NotesPanel';
import { TopicTestPanel } from '@/components/learning/TopicTestPanel';
import { LearningServiceError, learningService } from '@/services/learning.service';
import { prefetchCached, useCachedLoad } from '@/hooks/useCachedLoad';
import type { LearningTopic, LessonContent, TopicProgressStatus } from '@/types/learning.types';

type LessonTab = 'lesson' | 'practice' | 'test' | 'notes';

const lessonKey = (topicId: string) => `learn:lesson:${topicId}`;

const TAB_LABEL: Record<LessonTab, string> = {
  lesson: 'Lesson',
  practice: 'Practice',
  test: 'Topic test',
  notes: 'Notes',
};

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
  onNavigate,
  onStatusChange,
}: {
  topic: LearningTopic;
  onNavigate: (topicId: string) => void;
  /** `testScore` is passed when a topic test was just passed, so the roadmap can show it. */
  onStatusChange: (topicId: string, status: TopicProgressStatus, testScore?: number) => void;
}) {
  const [tab, setTab] = useState<LessonTab>('lesson');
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
    setTab('lesson');
  }, [topic.id]);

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
    <article className="space-y-5">
      <header className="space-y-3">
        <p className="text-xs font-medium uppercase tracking-wide text-[var(--primary)]">{topic.skillName}</p>
        <h1 className="text-3xl font-normal text-[var(--text)] sm:text-4xl">{topic.title}</h1>
        {nav}
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--textSecondary)]">
          <Badge variant="info" size="sm">
            ~{topic.estimatedMinutes} min
          </Badge>
          {topic.baselineScore != null && <span>Your score in this skill: {topic.baselineScore}/100</span>}
          {topic.status === 'COMPLETED' ? (
            <Badge variant="success" size="sm">
              Completed{topic.testScore != null ? ` · test ${topic.testScore}%` : ''}
            </Badge>
          ) : (
            topic.testScore != null && (
              <Badge variant="warning" size="sm">
                Best test {topic.testScore}% — pass 70% to complete
              </Badge>
            )
          )}
          {topic.retestScore != null && (
            <Badge variant={topic.retestScore >= 70 ? 'success' : 'warning'} size="sm">
              Re-test {topic.retestScore}%
            </Badge>
          )}
        </div>
      </header>

      <div role="tablist" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-[var(--border)]">
        {(['lesson', 'practice', 'test', 'notes'] as LessonTab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition ${
              tab === t
                ? 'border-[var(--primary)] text-[var(--primary)]'
                : 'border-transparent text-[var(--textSecondary)] hover:text-[var(--text)]'
            }`}
          >
            {t === 'test' && topic.status === 'COMPLETED' ? 'Re-test' : TAB_LABEL[t]}
          </button>
        ))}
      </div>

      {tab === 'practice' ? (
        <PracticePanel topicId={topic.id} />
      ) : tab === 'test' ? (
        <TopicTestPanel topic={topic} onPassed={(id, score) => onStatusChange(id, 'COMPLETED', score)} />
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
            {topic.evidence && (
              <div className="rounded-lg border-l-4 border-[var(--warning)] bg-[var(--surfaceHover)] p-3 text-sm text-[var(--text)]">
                <strong>Why this topic:</strong> {topic.evidence}
              </div>
            )}

            <RichText text={lesson.introduction} className="text-base" />

            {topic.objectives.length > 0 && (
              <div className="rounded-lg bg-[var(--surfaceHover)] p-4">
                <p className="mb-2 text-sm font-semibold text-[var(--text)]">In this lesson you will</p>
                <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--text)]">
                  {topic.objectives.map((o, i) => (
                    <li key={i}>{o}</li>
                  ))}
                </ul>
              </div>
            )}

            {lesson.sections.map((section, i) => (
              <section key={i} className="space-y-3 border-t border-[var(--border)] pt-5">
                <h2 className="text-xl font-semibold text-[var(--text)]">{section.heading}</h2>
                <RichText text={section.body} />
                {section.example && (
                  <div className="space-y-2 rounded-xl bg-[var(--surfaceHover)] p-4">
                    <p className="text-sm font-semibold text-[var(--text)]">Example</p>
                    <CodeBlock code={section.example.snippet} language={section.example.language} />
                    {section.example.explanation && (
                      <p className="text-sm text-[var(--textSecondary)]">{section.example.explanation}</p>
                    )}
                  </div>
                )}
                {section.tip && (
                  <div className="flex gap-2 rounded-lg border-l-4 border-[var(--primary)] bg-[var(--surface)] p-3 text-sm text-[var(--text)]">
                    <Lightbulb className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--primary)]" />
                    <span>
                      <strong>Note:</strong> {section.tip}
                    </span>
                  </div>
                )}
              </section>
            ))}

            {lesson.keyPoints.length > 0 && (
              <section className="space-y-2 border-t border-[var(--border)] pt-5">
                <h2 className="text-xl font-semibold text-[var(--text)]">Summary</h2>
                <ul className="space-y-1.5">
                  {lesson.keyPoints.map((p, i) => (
                    <li key={i} className="flex gap-2 text-sm text-[var(--text)]">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--success)]" />
                      {p}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {(lesson.useCases?.length ?? 0) > 0 && (
              <section className="space-y-2">
                <h2 className="text-xl font-semibold text-[var(--text)]">Real-world use cases</h2>
                <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--text)]">
                  {lesson.useCases!.map((u, i) => (
                    <li key={i}>{u}</li>
                  ))}
                </ul>
              </section>
            )}

            {lesson.commonMistakes.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-xl font-semibold text-[var(--text)]">Common mistakes</h2>
                <ul className="space-y-1.5">
                  {lesson.commonMistakes.map((m, i) => (
                    <li key={i} className="flex gap-2 text-sm text-[var(--text)]">
                      <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--warning)]" />
                      {m}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {lesson.exercises.length > 0 && (
              <section className="space-y-3 border-t border-[var(--border)] pt-5">
                <h2 className="text-xl font-semibold text-[var(--text)]">Try it yourself</h2>
                {lesson.exercises.map((ex, i) => (
                  <ExerciseCard key={i} index={i + 1} prompt={ex.prompt} hint={ex.hint} solution={ex.solution} />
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

function ExerciseCard({
  index,
  prompt,
  hint,
  solution,
}: {
  index: number;
  prompt: string;
  hint?: string | null;
  solution?: string | null;
}) {
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  return (
    <div className="space-y-2 rounded-xl border border-[var(--border)] p-4">
      <p className="text-sm font-semibold text-[var(--text)]">Exercise {index}</p>
      <RichText text={prompt} />
      <div className="flex flex-wrap gap-2">
        {hint && (
          <Button size="sm" variant="ghost" onClick={() => setShowHint((v) => !v)}>
            {showHint ? 'Hide hint' : 'Show hint'}
          </Button>
        )}
        {solution && (
          <Button size="sm" variant="ghost" onClick={() => setShowSolution((v) => !v)}>
            {showSolution ? 'Hide solution' : 'Show solution'}
          </Button>
        )}
      </div>
      {showHint && hint && <p className="text-sm text-[var(--textSecondary)]">{hint}</p>}
      {showSolution && solution && (
        <div className="rounded-lg bg-[var(--surfaceHover)] p-3">
          <RichText text={solution} />
        </div>
      )}
    </div>
  );
}
