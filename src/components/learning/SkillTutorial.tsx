import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { prefetchCached, useCachedLoad } from '@/hooks/useCachedLoad';
import { useNavigate } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  HelpCircle,
  Home,
  Lightbulb,
  Loader2,
  Play,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useTheme } from '@/contexts/ThemeContext';
import { RichText } from '@/components/learning/RichText';
import { BackBar } from '@/components/learning/BackBar';
import { ScrollArea } from '@/components/learning/ScrollArea';
import { InlineText } from '@/components/learning/RichText';
import { LivePreview, PreviewFrame, type PreviewLanguage } from '@/components/learning/LivePreview';
import { Bar, ItemRow } from '@/components/practice/PracticeWidgets';
import { ROUTES } from '@/config/routes';
import { LearningServiceError, learningService } from '@/services/learning.service';
import {
  LANGUAGE_LABEL,
  LEVEL_LABEL,
  MONACO_LANGUAGE,
  type LessonExample,
  type LessonView,
  type PlaygroundResult,
  type PracticeLevel,
  type SubjectCard,
  type SubjectView,
  type TopicRow,
} from '@/types/practice.types';

const LEVELS: PracticeLevel[] = ['BASIC', 'INTERMEDIATE', 'ADVANCED'];
/** W3Schools-like accents: dark subject bar and the green "Next" / "Try it" buttons. */
const GREEN = 'bg-[#04AA6D] hover:bg-[#059862] text-white';

/**
 * A skill read like a W3Schools tutorial, then practised.
 *
 * Layout: a dark bar with every skill, a left menu of the skill's chapters
 * (Basic → Intermediate → Advanced), and the chapter itself: explanation,
 * examples with their real output and "Try it yourself", key points, common
 * mistakes, interview questions, then "Practice this topic" (MCQs and coding
 * problems) and Previous / Next.
 *
 * Chapters are shared and written once per topic; the first reader of a topic
 * waits while it is written. Practice questions are the candidate's own.
 */
export function SkillTutorial({
  subjects,
  subjectKey,
  topicKey,
  onNavigate,
  onSkillMap,
  backTo = null,
  embedded = false,
  focus = [],
  lessonsMenu,
  content,
  scrollKey,
}: {
  subjects: SubjectCard[];
  subjectKey: string;
  topicKey: string | null;
  onNavigate: (subject: string, topic: string | null) => void;
  onSkillMap: () => void;
  /** Where the ← button goes when the tutorial was opened from the interview roadmap. */
  backTo?: string | null;
  /** Inside the interview roadmap: no back bar or skill strip (the roadmap has its own). */
  embedded?: boolean;
  /** Chapter keys to cover most (from the interview); marked "Focus" in the menu. */
  focus?: string[];
  /** Extra menu entries above the chapters (the roadmap's own lessons for this skill). */
  lessonsMenu?: React.ReactNode;
  /** Shown instead of a chapter (a roadmap lesson); no chapter is selected then. */
  content?: React.ReactNode;
  /** Changes when `content` shows something new, so its pane starts again at the top. */
  scrollKey?: string;
}) {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const frameRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLElement>(null);

  // On a wide screen the frame fills the screen from where it starts down to the
  // bottom, so all of it is in view without scrolling the page first; only its
  // panes scroll. Measured from the page, so whatever sits above it is allowed for.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const fit = () => {
      const top = frame.getBoundingClientRect().top + window.scrollY;
      frame.style.setProperty('--frame-top', `${Math.round(top)}px`);
    };
    fit();
    window.addEventListener('resize', fit);
    // Things above it (the skill bar, a banner) settle after the first paint.
    const ro = new ResizeObserver(fit);
    if (frame.parentElement) ro.observe(frame.parentElement);
    return () => {
      window.removeEventListener('resize', fit);
      ro.disconnect();
    };
  }, []);

  // A new chapter starts its pane at the top, and the menu keeps the open chapter in view.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    menuRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
  }, [subjectKey, topicKey, scrollKey]);

  const fail = useCallback(
    (err: unknown, fallback: string) =>
      showToast(err instanceof LearningServiceError ? err.message : fallback, 'error'),
    [showToast],
  );

  // Cached per skill: switching skills or coming back from a question shows the menu at once.
  const {
    data: subject,
    error: subjectError,
    reload,
  } = useCachedLoad<SubjectView>(`practice:subject:${subjectKey}`, () =>
    learningService.practice.getSubject(subjectKey),
  );
  const reloadSubject = useCallback(() => void reload(), [reload]);

  const topic = subject?.topics.find((t) => t.key === topicKey) ?? null;

  // Levels open by default: the one holding the open chapter, and any with focus
  // chapters (the ones the interview asked for); Basic when there is neither.
  const [openLevels, setOpenLevels] = useState<PracticeLevel[]>([]);
  const toggleLevel = (level: PracticeLevel) =>
    setOpenLevels((o) => (o.includes(level) ? o.filter((l) => l !== level) : [...o, level]));
  const focusKey = focus.join('|');
  useEffect(() => {
    if (!subject) return;
    const want = new Set<PracticeLevel>();
    if (topic) want.add(topic.level);
    subject.topics.filter((t) => focus.includes(t.key) && !t.mastered).forEach((t) => want.add(t.level));
    if (want.size === 0) want.add('BASIC');
    setOpenLevels((o) => Array.from(new Set([...o, ...want])));
    // focusKey stands in for focus, whose array identity changes every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, topic, focusKey]);
  const subjectTitle = subject?.title ?? subjects.find((s) => s.key === subjectKey)?.title ?? 'Skill';
  const chapterTitle = topic?.title ?? (topicKey ? 'Chapter' : null);

  // ← goes up one level (chapter → skill home → all skills), or back to the roadmap it came from.
  const back = backTo
    ? { label: 'Back to my roadmap', go: () => navigate(backTo) }
    : chapterTitle
      ? { label: `Back to ${subjectTitle} home`, go: () => onNavigate(subjectKey, null) }
      : { label: 'Back to all skills', go: onSkillMap };

  return (
    <div className="space-y-4">
      {!embedded && (
        <BackBar
          label={back.label}
          onBack={back.go}
          trail={[
            ...(backTo ? [{ label: 'My roadmap', onClick: () => navigate(backTo) }] : []),
            { label: 'Job-ready skills', onClick: onSkillMap },
            chapterTitle
              ? { label: subjectTitle, onClick: () => onNavigate(subjectKey, null) }
              : { label: subjectTitle },
            ...(chapterTitle ? [{ label: chapterTitle }] : []),
          ]}
        />
      )}
      {/* On a wide screen the frame runs from where it starts to the bottom of the
          screen, and only its panes scroll: chapters on the left, the chapter on the right. */}
      <div
        ref={frameRef}
        className="rounded-2xl border border-[var(--border)] bg-[var(--background)] shadow-sm lg:flex lg:h-[max(520px,calc(100vh-var(--frame-top,160px)-20px))] lg:flex-col lg:overflow-hidden"
      >
        {/* Subject bar */}
        {!embedded && (
          <nav
            className="scrollbar-none flex overflow-x-auto overflow-y-hidden rounded-t-2xl border-b border-[var(--border)] bg-[var(--surface)] lg:shrink-0"
            aria-label="Skills"
          >
            <button
              type="button"
              onClick={onSkillMap}
              className="flex shrink-0 items-center gap-1.5 px-4 py-3 text-sm font-semibold text-[var(--textSecondary)] hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/30"
            >
              <Home size={15} /> Skills
            </button>
            {subjects.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => onNavigate(s.key, null)}
                className={`shrink-0 px-4 py-3 text-sm font-medium uppercase tracking-wide transition ${
                  s.key === subjectKey
                    ? 'border-b-[3px] border-[#04AA6D] text-[#04AA6D]'
                    : 'text-[var(--textSecondary)] hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/30'
                }`}
              >
                {s.title}
              </button>
            ))}
          </nav>
        )}

        <div className="grid grid-cols-1 lg:min-h-0 lg:flex-1 lg:grid-cols-[270px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
          {/* Chapter menu */}
          <aside
            ref={menuRef}
            className={`tutorial-menu-bg border-b border-[var(--border)] lg:flex lg:min-h-0 lg:flex-col lg:overflow-hidden lg:rounded-bl-2xl lg:border-b-0 lg:border-r ${
              embedded ? 'lg:rounded-tl-2xl' : ''
            }`}
          >
            {/* Each part of the menu scrolls on its own, so a long chapter list
                never pushes the interview lessons out of reach. */}
            {lessonsMenu && (
              <ScrollArea label="Lessons" className="border-b border-[var(--border)] lg:max-h-[38%] lg:shrink-0">
                {lessonsMenu}
              </ScrollArea>
            )}
            <ScrollArea label="Chapters" className="lg:min-h-0 lg:flex-1">
              {!subject ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-5 w-5 animate-spin text-[var(--textSecondary)]" />
                </div>
              ) : (
                <nav className="py-3" aria-label={`${subject.title} chapters`}>
                  <p className="px-4 pb-2 text-sm font-semibold uppercase tracking-[0.15em] text-[var(--textSecondary)]">
                    {subject.title} Tutorial
                  </p>
                  <MenuLink active={!topicKey && !content} onClick={() => onNavigate(subject.key, null)}>
                    {subject.title} HOME
                  </MenuLink>
                  {LEVELS.map((level) => {
                    const topics = subject.topics.filter((t) => t.level === level);
                    if (topics.length === 0) return null;
                    const open = openLevels.includes(level);
                    const mastered = topics.filter((t) => t.mastered).length;
                    const focusHere = topics.filter((t) => focus.includes(t.key) && !t.mastered).length;
                    return (
                      <div key={level} className="mt-2">
                        {/* A level folds away, so the list stays short enough to take in. */}
                        <button
                          type="button"
                          onClick={() => toggleLevel(level)}
                          aria-expanded={open}
                          className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs font-semibold uppercase tracking-[0.12em] text-[var(--textSecondary)] transition hover:text-[var(--primary)]"
                        >
                          <ChevronRight
                            size={14}
                            className={`shrink-0 transition-transform ${open ? 'rotate-90' : ''}`}
                          />
                          <span className="flex-1">
                            {subject.title} {LEVEL_LABEL[level]}
                          </span>
                          {focusHere > 0 && (
                            <span className="rounded-full bg-[var(--warning)]/15 px-1.5 py-0.5 text-[10px] normal-case tracking-normal text-[var(--warning)]">
                              {focusHere} focus
                            </span>
                          )}
                          <span className="tabular-nums normal-case tracking-normal">
                            {mastered}/{topics.length}
                          </span>
                        </button>
                        {open &&
                          topics.map((t) => (
                            <MenuLink
                              key={t.key}
                              active={t.key === topicKey}
                              onClick={() => onNavigate(subject.key, t.key)}
                            >
                              <span className="flex-1">{t.title}</span>
                              {focus.includes(t.key) && !t.mastered && (
                                <span
                                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                    t.key === topicKey
                                      ? 'bg-white/25 text-white'
                                      : 'bg-[var(--warning)]/10 text-[var(--warning)]'
                                  }`}
                                >
                                  Focus
                                </span>
                              )}
                              {t.mastered ? (
                                <CheckCircle2 size={14} className="shrink-0 text-[#04AA6D]" aria-label="Mastered" />
                              ) : t.weak ? (
                                <AlertTriangle
                                  size={14}
                                  className="shrink-0 text-[var(--warning)]"
                                  aria-label="Needs revision"
                                />
                              ) : t.solved > 0 ? (
                                <Circle
                                  size={10}
                                  className="shrink-0 fill-current text-[#04AA6D]"
                                  aria-label="In progress"
                                />
                              ) : null}
                            </MenuLink>
                          ))}
                      </div>
                    );
                  })}
                </nav>
              )}
            </ScrollArea>
          </aside>

          {/* Chapter */}
          <ScrollArea
            label="Chapter"
            scrollRef={mainRef}
            moreLabel="Continue reading"
            className="min-w-0 lg:min-h-0"
            innerClassName="px-5 py-8 sm:px-10"
          >
            <main>
              {content ? (
                content
              ) : !subject ? (
                subjectError ? (
                  <p className="py-16 text-center text-[var(--textSecondary)]">
                    {subjectError instanceof LearningServiceError ? subjectError.message : 'Could not load this skill.'}{' '}
                    <button type="button" className="underline" onClick={reloadSubject}>
                      Retry
                    </button>
                  </p>
                ) : (
                  <div className="flex justify-center py-16">
                    <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
                  </div>
                )
              ) : topic ? (
                <Chapter
                  key={topic.key}
                  subject={subject}
                  topic={topic}
                  onNavigate={(t) => onNavigate(subject.key, t)}
                  onPracticeChanged={reloadSubject}
                  onError={fail}
                />
              ) : (
                <SubjectHome subject={subject} onNavigate={(t) => onNavigate(subject.key, t)} onSkillMap={onSkillMap} />
              )}
            </main>
          </ScrollArea>
        </div>
      </div>
    </div>
  );
}

export function MenuLink({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`group flex w-full items-center gap-2 px-4 py-1.5 text-left text-[15px] transition ${
        active
          ? 'rounded-r-full bg-[#04AA6D] font-semibold text-white'
          : 'text-[var(--text)] hover:bg-emerald-100/70 dark:hover:bg-emerald-950/30'
      }`}
    >
      {children}
      <ChevronRight
        size={14}
        className={`shrink-0 transition ${active ? 'text-white' : 'text-[var(--textSecondary)] opacity-0 group-hover:opacity-100'}`}
        aria-hidden="true"
      />
    </button>
  );
}

function NavButtons({
  onPrevious,
  previousLabel = 'Previous',
  onNext,
  nextLabel = 'Next',
}: {
  onPrevious?: () => void;
  previousLabel?: string;
  onNext?: () => void;
  nextLabel?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      {onPrevious ? (
        <button
          type="button"
          onClick={onPrevious}
          className="inline-flex items-center gap-1 rounded-md border border-[var(--text)] px-4 py-2 text-base text-[var(--text)] hover:bg-[var(--surfaceHover)]"
        >
          <ChevronLeft size={18} /> {previousLabel}
        </button>
      ) : (
        <span />
      )}
      {onNext && (
        <button
          type="button"
          onClick={onNext}
          className={`inline-flex items-center gap-1 rounded-md px-4 py-2 text-base font-medium ${GREEN}`}
        >
          {nextLabel} <ChevronRight size={18} />
        </button>
      )}
    </div>
  );
}

// ── Subject home ("Java HOME") ──────────────────────────────────────────────

function SubjectHome({
  subject,
  onNavigate,
  onSkillMap,
}: {
  subject: SubjectView;
  onNavigate: (topic: string) => void;
  onSkillMap: () => void;
}) {
  const mastered = subject.topics.filter((t) => t.mastered).length;
  const first = subject.topics[0];
  const resume = subject.topics.find((t) => !t.mastered && t.solved + t.pending > 0) ?? first;
  const weak = subject.topics.filter((t) => t.weak);

  // The chapter "Continue" opens is fetched while the student reads this page.
  useEffect(() => {
    if (!resume) return;
    prefetchCached(
      lessonKey(subject.key, resume.key),
      () => learningService.practice.getLesson(subject.key, resume.key),
      Infinity,
    );
  }, [subject.key, resume]);

  return (
    <div className="max-w-4xl space-y-8">
      <h1 className="text-4xl font-normal text-[var(--text)] sm:text-5xl">{subject.title} Tutorial</h1>
      <NavButtons onPrevious={onSkillMap} previousLabel="Home" onNext={() => onNavigate(first.key)} />

      <div className="rounded-xl border border-[var(--border)] p-6 sm:p-8">
        <h2 className="text-3xl font-semibold text-[var(--text)]">Learn {subject.title}</h2>
        <p className="mt-4 text-lg text-[var(--text)]">{subject.tagline}</p>
        <p className="mt-3 text-[var(--textSecondary)]">{subject.why}</p>
        <p className="mt-3 text-[var(--textSecondary)]">
          {subject.topics.length} chapters from Basic to Advanced. Read a chapter, try the examples, then practise with{' '}
          {subject.coding ? 'MCQs and coding problems' : 'MCQs'}.
        </p>
        <button
          type="button"
          onClick={() => onNavigate(resume.key)}
          className={`mt-6 inline-flex items-center gap-1 rounded-md px-6 py-3 text-lg font-semibold ${GREEN}`}
        >
          {resume === first && mastered === 0 ? `Learn ${subject.title} now` : 'Continue learning'}
          <ChevronRight size={20} />
        </button>
      </div>

      <div>
        <div className="mb-1 flex justify-between text-sm text-[var(--textSecondary)]">
          <span>
            {mastered} of {subject.topics.length} chapters mastered
          </span>
          {subject.accuracy != null && <span>{subject.accuracy}% of your answers correct</span>}
        </div>
        <Bar value={(mastered * 100) / Math.max(1, subject.topics.length)} />
      </div>

      {weak.length > 0 && (
        <div className="rounded-xl border-l-4 border-[var(--warning)]/40 bg-[var(--warning)]/10 p-4 text-sm dark:bg-[var(--warning)]/10">
          <p className="font-semibold text-[var(--text)]">Revise these chapters</p>
          <p className="mt-1 text-[var(--textSecondary)]">
            {weak.map((t) => `${t.title} (${t.accuracy}% correct)`).join(' · ')}
          </p>
        </div>
      )}
    </div>
  );
}

// ── One chapter ─────────────────────────────────────────────────────────────

function Chapter({
  subject,
  topic,
  onNavigate,
  onPracticeChanged,
  onError,
}: {
  subject: SubjectView;
  topic: TopicRow;
  onNavigate: (topic: string | null) => void;
  onPracticeChanged: () => void;
  onError: (err: unknown, fallback: string) => void;
}) {
  // A written chapter never changes, so it is cached for the session (staleMs = Infinity).
  const { data: lesson, error } = useCachedLoad<LessonView>(
    lessonKey(subject.key, topic.key),
    () => learningService.practice.getLesson(subject.key, topic.key),
    Infinity,
  );
  const failed = Boolean(error);
  const index = subject.topics.findIndex((t) => t.key === topic.key);
  const previous = index > 0 ? subject.topics[index - 1] : null;
  const next = index < subject.topics.length - 1 ? subject.topics[index + 1] : null;

  useEffect(() => {
    // Wide screens scroll the chapter pane instead (see SkillTutorial).
    if (window.matchMedia('(min-width: 1024px)').matches) return;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [topic.key]);

  useEffect(() => {
    if (error) onError(error, 'Could not open this chapter.');
    // onError is stable; report each failure once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  // While the student reads, the next chapter is fetched in the background so "Next" opens instantly.
  const nextKey = next?.key;
  useEffect(() => {
    if (!lesson || !nextKey) return;
    prefetchCached(
      lessonKey(subject.key, nextKey),
      () => learningService.practice.getLesson(subject.key, nextKey),
      Infinity,
    );
  }, [lesson, nextKey, subject.key]);
  const nav = (
    <NavButtons
      onPrevious={() => onNavigate(previous ? previous.key : null)}
      previousLabel={previous ? 'Previous' : 'Home'}
      onNext={next ? () => onNavigate(next.key) : undefined}
    />
  );

  return (
    <article className="max-w-4xl space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#04AA6D]">
          {subject.title} · {LEVEL_LABEL[topic.level]}
        </p>
        <h1 className="mt-1 text-4xl font-normal text-[var(--text)] sm:text-5xl">{topic.title}</h1>
      </div>
      {nav}

      {!lesson ? (
        failed ? (
          <p className="text-[var(--textSecondary)]">This chapter could not be opened. Please try again in a moment.</p>
        ) : (
          <div className="flex flex-col items-center gap-2 py-16 text-center" role="status">
            <Loader2 className="h-7 w-7 animate-spin text-[#04AA6D]" />
            <p className="font-medium text-[var(--text)]">Opening the chapter…</p>
            <p className="max-w-md text-sm text-[var(--textSecondary)]">
              If you are the first to read it, it is being written and its examples run now. This can take up to a
              minute, once.
            </p>
          </div>
        )
      ) : (
        <>
          {lesson.intro && (
            <div className="border-y border-[var(--border)] py-6 text-lg text-[var(--text)]">
              <RichText text={lesson.intro} />
            </div>
          )}

          {lesson.sections.map((s, i) => (
            <section key={i} className="space-y-4 border-b border-[var(--border)] pb-8">
              <h2 className="text-3xl font-normal text-[var(--text)]">
                <InlineText text={s.heading} />
              </h2>
              <RichText text={s.body} className="text-[15px] leading-7 text-[var(--text)]" />
              {s.example && <ExampleBox example={s.example} runnable={lesson.runnable} />}
            </section>
          ))}

          {lesson.keyPoints.length > 0 && (
            <ListBlock
              title="Key points"
              items={lesson.keyPoints}
              icon={<CheckCircle2 size={16} className="text-[#04AA6D]" />}
            />
          )}
          {lesson.commonMistakes.length > 0 && (
            <ListBlock
              title="Common mistakes"
              items={lesson.commonMistakes}
              icon={<AlertTriangle size={16} className="text-[var(--warning)]" />}
            />
          )}
          {lesson.interviewQuestions.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-3xl font-normal text-[var(--text)]">Interview questions</h2>
              {lesson.interviewQuestions.map((q, i) => (
                <details key={i} className="group rounded-lg border border-[var(--border)] p-4">
                  <summary className="flex cursor-pointer list-none items-start gap-2 font-medium text-[var(--text)]">
                    <HelpCircle size={16} className="mt-1 shrink-0 text-[#04AA6D]" /> {q.question}
                  </summary>
                  <RichText text={q.answer} className="mt-3 text-sm text-[var(--textSecondary)]" />
                </details>
              ))}
            </section>
          )}
        </>
      )}

      <TopicPractice subject={subject} topic={topic} onChanged={onPracticeChanged} onError={onError} />
      {nav}
    </article>
  );
}

const lessonKey = (subject: string, topic: string) => `practice:lesson:${subject}:${topic}`;

function ListBlock({ title, items, icon }: { title: string; items: string[]; icon: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-3xl font-normal text-[var(--text)]">
        <InlineText text={title} />
      </h2>
      <ul className="space-y-2">
        {items.map((it, i) => (
          <li key={i} className="flex gap-2 text-[15px] text-[var(--text)]">
            <span className="mt-1 shrink-0">{icon}</span>
            <RichText text={it} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A W3Schools example box: code, its real output, and "Try it Yourself" in place. */
function ExampleBox({ example, runnable }: { example: LessonExample; runnable: boolean }) {
  const [trying, setTrying] = useState(false);
  // HTML and React examples render in the browser (sandboxed); code examples run on the server.
  const preview: PreviewLanguage | null =
    example.language === 'html' || example.language === 'jsx' ? example.language : null;
  const canTry = runnable || preview !== null;
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-emerald-50/60 p-5 dark:bg-[var(--surfaceHover)]">
        <h3 className="mb-3 text-2xl font-normal text-[var(--text)]">Example</h3>
        <pre className="overflow-x-auto border-l-4 border-[#04AA6D] bg-[var(--surface)] p-4 font-mono text-sm leading-6 text-[var(--text)]">
          {example.code}
        </pre>
        {example.output && (
          <div className="mt-3">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--textSecondary)]">Output</p>
            <pre className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-sm text-emerald-800 dark:text-emerald-300">
              {example.output}
            </pre>
          </div>
        )}
        {preview === 'html' && !trying && (
          <div className="mt-3">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--textSecondary)]">Result</p>
            <PreviewFrame code={example.code} language="html" height={180} />
          </div>
        )}
        {canTry && !trying && (
          <button
            type="button"
            onClick={() => setTrying(true)}
            className={`mt-4 inline-flex items-center gap-1 rounded-md px-5 py-2.5 font-medium ${GREEN}`}
          >
            Try it Yourself <ChevronRight size={16} />
          </button>
        )}
        {trying &&
          (preview ? (
            <LivePreview initialCode={example.code} language={preview} />
          ) : (
            <TryIt initialCode={example.code} language={example.language} />
          ))}
      </div>
      {example.explanation && (
        <div>
          <h3 className="text-xl font-normal text-[var(--text)]">Example explained</h3>
          <RichText text={example.explanation} className="mt-2 text-[15px] leading-7 text-[var(--text)]" />
        </div>
      )}
    </div>
  );
}

function TryIt({ initialCode, language }: { initialCode: string; language: string }) {
  const { isDark } = useTheme();
  const [code, setCode] = useState(initialCode);
  const [input, setInput] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PlaygroundResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      setResult(await learningService.practice.playground(language, code, input || undefined));
    } catch (err) {
      setError(err instanceof LearningServiceError ? err.message : 'Could not run the code.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="mt-4 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
        <span className="text-sm font-medium text-[var(--text)]">{LANGUAGE_LABEL[language] ?? language} editor</span>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setCode(initialCode)}
            className="text-xs text-[var(--textSecondary)] hover:text-[var(--text)]"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={run}
            disabled={running}
            className={`inline-flex items-center gap-1 rounded-md px-4 py-1.5 text-sm font-medium disabled:opacity-60 ${GREEN}`}
          >
            {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Run ❯
          </button>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2">
        <Editor
          height="300px"
          language={MONACO_LANGUAGE[language] ?? 'plaintext'}
          theme={isDark ? 'vs-dark' : 'light'}
          value={code}
          onChange={(v) => setCode(v ?? '')}
          options={{ minimap: { enabled: false }, fontSize: 14, scrollBeyondLastLine: false }}
        />
        <div className="flex flex-col border-t border-[var(--border)] md:border-l md:border-t-0">
          <textarea
            aria-label="Input (stdin)"
            rows={3}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Input for your program (optional)"
            className="border-b border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-xs text-[var(--text)] outline-none"
          />
          <pre className="min-h-[160px] flex-1 overflow-auto bg-slate-50 p-3 font-mono text-xs text-emerald-800 dark:bg-[var(--surfaceHover)] dark:text-emerald-300">
            {error
              ? error
              : result
                ? `${result.output || ''}${result.error ? `\n\n${result.error}` : ''}\n\n[${result.status
                    .replace(/_/g, ' ')
                    .toLowerCase()} · ${result.durationMs} ms]`
                : 'Click "Run" to see the output.'}
          </pre>
        </div>
      </div>
    </div>
  );
}

// ── Practice under the chapter ──────────────────────────────────────────────

function TopicPractice({
  subject,
  topic,
  onChanged,
  onError,
}: {
  subject: SubjectView;
  topic: TopicRow;
  onChanged: () => void;
  onError: (err: unknown, fallback: string) => void;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const total = topic.items.length;

  // The first unsolved questions are fetched in the background, so opening one is instant.
  const toWarm = topic.items
    .filter((i) => i.status !== 'SOLVED')
    .slice(0, 3)
    .map((i) => i.id)
    .join(',');
  useEffect(() => {
    toWarm
      .split(',')
      .filter(Boolean)
      .forEach((id) => prefetchCached(`practice:item:${id}`, () => learningService.practice.getItem(id), 30_000));
  }, [toWarm]);

  const load = async (more: boolean) => {
    setBusy(true);
    try {
      await learningService.practice.openTopic(subject.key, topic.key, more);
      onChanged();
    } catch (err) {
      onError(err, 'Could not prepare this practice set. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4 rounded-xl border-2 border-[#04AA6D]/40 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-[var(--text)]">Practice this topic</h2>
          <p className="text-sm text-[var(--textSecondary)]">
            {total === 0
              ? `Test yourself with ${subject.coding ? 'MCQs and coding problems' : 'MCQs'} on ${topic.title}.`
              : `${topic.solved} of ${total} solved${topic.accuracy != null ? ` · ${topic.accuracy}% correct` : ''}`}
          </p>
        </div>
        {topic.mastered && (
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
            Mastered
          </span>
        )}
      </div>
      {topic.weak && (
        <p className="flex items-center gap-2 rounded-lg bg-[var(--warning)]/10 p-3 text-sm text-[var(--warning)] dark:bg-[var(--warning)]/10 dark:text-[var(--warning)]">
          <Lightbulb size={16} /> You are getting {topic.accuracy}% right here. Re-read the examples above, then retry
          or take a fresh set.
        </p>
      )}

      {total === 0 ? (
        busy ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center" role="status">
            <Loader2 className="h-6 w-6 animate-spin text-[#04AA6D]" />
            <p className="text-sm font-medium text-[var(--text)]">Preparing your practice set</p>
            <p className="max-w-md text-xs text-[var(--textSecondary)]">
              Writing questions and verifying every coding test by running a reference solution. Up to a minute.
            </p>
          </div>
        ) : (
          <Button leftIcon={<Sparkles size={16} />} onClick={() => load(false)}>
            Get my practice questions
          </Button>
        )
      ) : (
        <>
          <Bar value={(topic.solved * 100) / total} className="h-1.5" />
          <ol className="overflow-hidden rounded-xl border border-[var(--border)]">
            {topic.items.map((item) => (
              <ItemRow key={item.id} item={item} onStart={() => navigate(ROUTES.CANDIDATE.practiceItem(item.id))} />
            ))}
          </ol>
          {topic.canGenerateMore && (
            <Button
              size="sm"
              variant="outline"
              isLoading={busy}
              leftIcon={busy ? undefined : <PlusCircle size={14} />}
              onClick={() => load(true)}
            >
              More practice (harder)
            </Button>
          )}
        </>
      )}
    </section>
  );
}
