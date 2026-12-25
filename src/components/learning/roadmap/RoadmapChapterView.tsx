import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Code2,
  HelpCircle,
  Loader2,
  NotebookPen,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { InlineText, RichText } from '@/components/learning/RichText';
import { CodePlayground } from '@/components/learning/CodePlayground';
import { ItemRow } from '@/components/practice/PracticeWidgets';
import { useToast } from '@/components/ui/Toast';
import { useCachedLoad } from '@/hooks/useCachedLoad';
import { LearningServiceError, learningService } from '@/services/learning.service';
import { ROUTES } from '@/config/routes';
import {
  LEVEL_LABEL,
  type LessonExample,
  type LessonView,
  type SubjectView,
  type TopicRow,
} from '@/types/practice.types';

type ChapterTab = 'lesson' | 'practice' | 'notes';

interface RoadmapChapterViewProps {
  skillLabel: string;
  subject: SubjectView;
  topic: TopicRow;
  initialTab?: 'lesson' | 'practice';
  onSelectChapter: (topicKey: string) => void;
  onPracticeChanged: () => void;
  onScrollToTop?: () => void;
}

/**
 * Full topic explanation + runnable examples + real MCQ & Coding exam practice
 * rendered right inside My Interview Roadmap's split-pane layout (so clicking
 * any Basic / Intermediate / Advanced Java topic never leaves the roadmap!).
 */
export function RoadmapChapterView({
  skillLabel,
  subject,
  topic,
  initialTab = 'lesson',
  onSelectChapter,
  onPracticeChanged,
  onScrollToTop,
}: RoadmapChapterViewProps) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [tab, setTab] = useState<ChapterTab>(initialTab);
  const [busy, setBusy] = useState(false);

  const { data: lesson, error } = useCachedLoad<LessonView>(
    `practice:lesson:${subject.key}:${topic.key}`,
    () => learningService.practice.getLesson(subject.key, topic.key),
    Infinity,
  );

  useEffect(() => {
    setTab(initialTab);
  }, [topic.key, initialTab]);

  const idx = subject.topics.findIndex((t) => t.key === topic.key);
  const prev = idx > 0 ? subject.topics[idx - 1] : null;
  const next = idx >= 0 && idx < subject.topics.length - 1 ? subject.topics[idx + 1] : null;

  const mcqItems = topic.items.filter((i) => i.kind === 'MCQ');
  const codingItems = topic.items.filter((i) => i.kind === 'CODING');
  const mcqSolved = mcqItems.filter((i) => i.status === 'SOLVED').length;
  const codingSolved = codingItems.filter((i) => i.status === 'SOLVED').length;
  const totalSolved = topic.items.filter((i) => i.status === 'SOLVED').length;
  const totalIncorrect = topic.items.filter((i) => i.status === 'ATTEMPTED').length;

  const loadPractice = async (more: boolean) => {
    setBusy(true);
    try {
      await learningService.practice.openTopic(subject.key, topic.key, more);
      onPracticeChanged();
      showToast(more ? 'Added fresh practice questions!' : 'MCQ & coding practice is ready!', 'success');
    } catch (err) {
      showToast(
        err instanceof LearningServiceError ? err.message : 'Could not prepare practice questions.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="mx-auto max-w-4xl space-y-6 pb-20">
      {/* Aligned header */}
      <header className="space-y-4 border-b border-[var(--border)] pb-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 capitalize dark:bg-emerald-950/60 dark:text-emerald-300">
                {skillLabel} · {LEVEL_LABEL[topic.level]}
              </span>
              {topic.mastered ? (
                <Badge variant="success" size="sm">
                  <CheckCircle2 size={11} className="mr-1 inline" /> Mastered
                  {topic.accuracy != null ? ` · ${topic.accuracy}%` : ''}
                </Badge>
              ) : topic.accuracy != null ? (
                <Badge variant={topic.weak ? 'warning' : 'info'} size="sm">
                  Accuracy: {topic.accuracy}%
                </Badge>
              ) : (
                <Badge variant="info" size="sm">
                  {subject.coding ? 'MCQ + Coding' : 'MCQ Practice'}
                </Badge>
              )}
            </div>
            <h1 className="text-2xl font-bold leading-tight tracking-tight text-[var(--text)] sm:text-3xl">
              {topic.title}
            </h1>
            {topic.focus && (
              <p className="text-sm text-[var(--textSecondary)]">
                Covers: {topic.focus}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!prev}
              leftIcon={<ChevronLeft size={15} />}
              onClick={() => prev && onSelectChapter(prev.key)}
            >
              Previous
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!next}
              rightIcon={<ChevronRight size={15} />}
              onClick={() => next && onSelectChapter(next.key)}
            >
              Next
            </Button>
          </div>
        </div>
      </header>

      {/* Equalized 3-Step Tabs */}
      <div role="tablist" aria-label="Chapter steps" className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {(
          [
            {
              key: 'lesson',
              title: '1. Explanation',
              hint: 'Concepts & runnable examples',
              icon: BookOpen,
            },
            {
              key: 'practice',
              title: subject.coding ? '2. MCQ & Coding Exam' : '2. MCQ Practice Exam',
              hint:
                topic.items.length > 0
                  ? `${totalSolved}/${topic.items.length} solved`
                  : subject.coding
                    ? 'MCQs + coding challenges'
                    : 'Multiple-choice questions',
              icon: ClipboardCheck,
            },
            {
              key: 'notes',
              title: '3. Notes',
              hint: 'Save key takeaways',
              icon: NotebookPen,
            },
          ] as const
        ).map((s) => {
          const active = tab === s.key;
          return (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(s.key);
                onScrollToTop?.();
              }}
              className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left transition ${
                active
                  ? 'border-[var(--primary)] bg-[var(--primary)]/5 shadow-sm'
                  : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]/50'
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  active
                    ? 'bg-[var(--primary)] text-white'
                    : 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]'
                }`}
              >
                <s.icon size={15} />
              </span>
              <span className="min-w-0">
                <span
                  className={`block truncate text-[13px] font-semibold ${
                    active ? 'text-[var(--primary)]' : 'text-[var(--text)]'
                  }`}
                >
                  {s.title}
                </span>
                <span className="block truncate text-[11px] text-[var(--textSecondary)]">{s.hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {tab === 'lesson' && (
        <div className="space-y-7">
          {!lesson ? (
            error ? (
              <div className="rounded-xl border border-[var(--border)] p-6 text-center text-sm text-[var(--textSecondary)]">
                Could not load this topic explanation right now. Please try again in a moment.
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 py-14 text-center" role="status">
                <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
                <p className="text-sm font-semibold text-[var(--text)]">Loading clear explanation…</p>
                <p className="max-w-md text-xs text-[var(--textSecondary)]">
                  If this is the first time anyone opens this chapter, its detailed explanation and runnable examples are being prepared now.
                </p>
              </div>
            )
          ) : (
            <>
              {lesson.intro && (
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5 text-[15px] leading-relaxed text-[var(--text)]">
                  <RichText text={lesson.intro} />
                </section>
              )}

              {lesson.sections.map((sec, i) => (
                <section key={i} className="space-y-3 border-b border-[var(--border)] pb-6">
                  <h2 className="text-xl font-bold text-[var(--text)]">
                    <InlineText text={sec.heading} />
                  </h2>
                  <RichText text={sec.body} className="text-[14.5px] leading-7 text-[var(--text)]" />
                  {sec.example && <ChapterExampleBox example={sec.example} runnable={lesson.runnable} />}
                </section>
              ))}

              {lesson.keyPoints.length > 0 && (
                <section className="rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                  <h3 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 size={16} /> Key Takeaways
                  </h3>
                  <ul className="space-y-1.5 text-sm text-[var(--text)]">
                    {lesson.keyPoints.map((pt, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                        <RichText text={pt} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {lesson.commonMistakes.length > 0 && (
                <section className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-5 dark:border-amber-900/60 dark:bg-amber-950/20">
                  <h3 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-amber-800 dark:text-amber-300">
                    <AlertTriangle size={16} /> Common Mistakes to Avoid
                  </h3>
                  <ul className="space-y-1.5 text-sm text-[var(--text)]">
                    {lesson.commonMistakes.map((m, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600" />
                        <RichText text={m} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {lesson.interviewQuestions.length > 0 && (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
                      <HelpCircle size={17} className="text-[var(--primary)]" /> Interview Questions
                    </h3>
                    <span className="text-xs text-[var(--textSecondary)]">
                      Expand any question for the answer — click “Explain in detail” for a deep dive & example
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {lesson.interviewQuestions.map((q, i) => (
                      <InterviewQaCard
                        key={`${topic.key}-qa-${i}`}
                        subjectKey={subject.key}
                        topicKey={topic.key}
                        index={i + 1}
                        question={q.question}
                        answer={q.answer}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Ready CTA */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-emerald-500/35 bg-gradient-to-r from-emerald-50 to-teal-50/40 p-5 dark:from-emerald-950/35 dark:to-teal-950/20">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Test Your Understanding
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-[var(--text)]">
                    Ready for the {topic.title} {subject.coding ? 'MCQ & Coding Exam' : 'MCQ Practice Exam'}?
                  </p>
                </div>
                <Button
                  leftIcon={<ClipboardCheck size={16} />}
                  onClick={() => {
                    setTab('practice');
                    onScrollToTop?.();
                  }}
                >
                  Open {subject.coding ? 'MCQ & Coding Exam' : 'MCQ Practice'}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'practice' && (
        <div className="space-y-5">
          {/* Score summary tiles when questions exist */}
          {topic.items.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <ScoreBox label="Correct / Solved" value={`${totalSolved}`} tone="success" />
              <ScoreBox label="Incorrect / Retry" value={`${totalIncorrect}`} tone="error" />
              <ScoreBox label="MCQs Solved" value={`${mcqSolved}/${mcqItems.length}`} />
              <ScoreBox
                label={subject.coding ? 'Coding Solved' : 'Accuracy'}
                value={
                  subject.coding
                    ? `${codingSolved}/${codingItems.length}`
                    : topic.accuracy != null
                      ? `${topic.accuracy}%`
                      : '—'
                }
              />
            </div>
          )}

          <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--background)] px-5 py-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
                  <Sparkles size={16} className="text-[var(--primary)]" />
                  {subject.coding ? 'MCQ & Coding Practice Exam' : 'MCQ Practice Exam'}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--textSecondary)]">
                  {topic.items.length === 0
                    ? `Generate ${subject.coding ? 'verified MCQs and coding problems' : 'multiple-choice questions'} specifically for ${topic.title}.`
                    : `${totalSolved} of ${topic.items.length} solved${topic.accuracy != null ? ` · ${topic.accuracy}% accuracy` : ''}`}
                </p>
              </div>
              {topic.items.length > 0 && topic.canGenerateMore && (
                <Button
                  size="sm"
                  variant="outline"
                  isLoading={busy}
                  leftIcon={<PlusCircle size={14} />}
                  onClick={() => void loadPractice(true)}
                >
                  More questions
                </Button>
              )}
            </div>

            {topic.items.length === 0 ? (
              <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
                <p className="max-w-md text-sm text-[var(--textSecondary)]">
                  Practice with instant feedback on <strong className="text-[var(--text)]">{topic.title}</strong>.
                  {subject.coding ? ' Includes both MCQs and hands-on coding problems.' : ''}
                </p>
                <Button isLoading={busy} onClick={() => void loadPractice(false)}>
                  Start {subject.coding ? 'MCQ & Coding Exam' : 'MCQ Practice'}
                </Button>
                {busy && (
                  <p className="text-xs text-[var(--textSecondary)]">
                    Preparing your practice questions — this takes a few seconds once.
                  </p>
                )}
              </div>
            ) : (
              <ul>
                {topic.items.map((item) => (
                  <ItemRow
                    key={item.id}
                    item={item}
                    onStart={() => navigate(ROUTES.CANDIDATE.practiceItem(item.id))}
                  />
                ))}
              </ul>
            )}
          </section>

          {subject.coding && subject.languages[0] && (
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
              <p className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                <Code2 size={16} className="text-[var(--primary)]" /> Quick Code Playground ({subject.languages[0]})
              </p>
              <CodePlayground
                initialCode={starterFor(subject.languages[0], topic.title)}
                language={subject.languages[0]}
                storageKey={`rp.chapter.code.${subject.key}.${topic.key}`}
                height="260px"
              />
            </section>
          )}
        </div>
      )}

      {tab === 'notes' && (
        <ChapterNotes key={`${subject.key}-${topic.key}`} storageKey={`rp.notes.${subject.key}.${topic.key}`} title={topic.title} />
      )}
    </article>
  );
}

function InterviewQaCard({
  subjectKey,
  topicKey,
  index,
  question,
  answer,
}: {
  subjectKey: string;
  topicKey: string;
  index: number;
  question: string;
  answer: string;
}) {
  const [deepText, setDeepText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const explainMore = async () => {
    setLoading(true);
    setError(null);
    setDeepText('');
    try {
      const prompt =
        `Give a very clear, detailed, interview-ready answer for the question: "${question}". ` +
        `Structure it with: 1) Clear definition, 2) How/why it works step by step, ` +
        `3) A short concrete code example (with output if applicable), and ` +
        `4) Common mistakes or follow-up points interviewers ask.`;
      await learningService.streamChapterMessage(subjectKey, topicKey, prompt, (chunk) => {
        setDeepText((prev) => prev + chunk);
      });
    } catch (err) {
      setError(
        err instanceof LearningServiceError
          ? err.message
          : 'Could not load a detailed explanation right now. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <details className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] transition open:border-emerald-300 dark:open:border-emerald-800">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-sm font-semibold text-[var(--text)]">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
            Q{index}
          </span>
          <span className="leading-snug">
            <InlineText text={question} />
          </span>
        </span>
        <ChevronDown
          size={16}
          className="shrink-0 text-[var(--textSecondary)] transition group-open:rotate-180 group-open:text-emerald-600"
        />
      </summary>

      <div className="space-y-3 border-t border-[var(--border)] px-4 py-4">
        <div className="rounded-xl bg-[var(--background)] p-3.5">
          <p className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Answer
          </p>
          <RichText text={answer} className="text-sm leading-relaxed text-[var(--text)]" />
        </div>

        {deepText && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              <Sparkles size={13} /> Detailed Interview Explanation & Example
            </p>
            <RichText text={deepText} className="text-sm leading-relaxed text-[var(--text)]" />
          </div>
        )}

        {error && <p className="text-xs font-medium text-[var(--error)]">{error}</p>}

        {!deepText && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={loading}
              onClick={() => void explainMore()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              {loading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              {loading ? 'Writing detailed answer…' : 'Explain in detail with example'}
            </button>
          </div>
        )}
      </div>
    </details>
  );
}

function ChapterExampleBox({ example, runnable }: { example: LessonExample; runnable: boolean }) {
  const [trying, setTrying] = useState(false);
  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-emerald-50/45 p-4 dark:bg-[var(--surfaceHover)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
          Example · {example.language}
        </span>
        {runnable && !trying && (
          <Button size="sm" onClick={() => setTrying(true)}>
            Try it Yourself
          </Button>
        )}
      </div>
      <pre className="scrollbar-thin overflow-x-auto rounded-xl border-l-4 border-[#04AA6D] bg-[var(--surface)] p-4 font-mono text-[13px] leading-6 text-[var(--text)]">
        <code>{example.code}</code>
      </pre>
      {example.output && (
        <div>
          <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">Output</p>
          <pre className="scrollbar-thin overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-xs text-emerald-800 dark:text-emerald-300">
            {example.output}
          </pre>
        </div>
      )}
      {trying && <CodePlayground initialCode={example.code} language={example.language} height="260px" />}
      {example.explanation && (
        <div className="text-sm leading-relaxed text-[var(--textSecondary)]">
          <strong className="mr-1 text-[var(--text)]">Explanation:</strong>
          <RichText text={example.explanation} className="inline" />
        </div>
      )}
    </div>
  );
}

function ScoreBox({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'success' | 'error';
}) {
  const cls =
    tone === 'success'
      ? 'border-emerald-200 bg-emerald-50/60 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
      : tone === 'error'
        ? 'border-rose-200 bg-rose-50/60 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300'
        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)]';
  return (
    <div className={`rounded-xl border px-4 py-3 text-center ${cls}`}>
      <p className="text-[11px] font-bold uppercase tracking-wider opacity-80">{label}</p>
      <p className="mt-1 text-xl font-extrabold tabular-nums">{value}</p>
    </div>
  );
}

function ChapterNotes({ storageKey, title }: { storageKey: string; title: string }) {
  const [text, setText] = useState(() => {
    try {
      return window.localStorage.getItem(storageKey) ?? '';
    } catch {
      return '';
    }
  });
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const save = () => {
    try {
      window.localStorage.setItem(storageKey, text);
      setSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch {
      // Ignore storage failures.
    }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[var(--text)]">Notes — {title}</h2>
          <p className="text-xs text-[var(--textSecondary)]">Saved in your browser for quick revision before interviews.</p>
        </div>
        {savedAt && <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Saved at {savedAt}</span>}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={9}
        placeholder={`Write key points for ${title}…`}
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 text-sm leading-relaxed text-[var(--text)] outline-none focus:border-[var(--primary)]"
      />
      <div className="flex justify-end">
        <Button size="sm" onClick={save}>
          Save Notes
        </Button>
      </div>
    </section>
  );
}

function starterFor(language: string, title: string): string {
  switch (language) {
    case 'java':
      return `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Practicing: ${title}");\n    }\n}\n`;
    case 'python':
      return `# Practicing: ${title}\nprint("Practicing: ${title}")\n`;
    case 'javascript':
      return `// Practicing: ${title}\nconsole.log("Practicing: ${title}");\n`;
    case 'cpp':
      return `#include <iostream>\nusing namespace std;\nint main() {\n    cout << "Practicing: ${title}" << endl;\n    return 0;\n}\n`;
    default:
      return `// Practicing: ${title}\n`;
  }
}
