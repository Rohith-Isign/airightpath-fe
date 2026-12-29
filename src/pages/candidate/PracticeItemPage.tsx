import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  Eye,
  Lightbulb,
  Loader2,
  Lock,
  Play,
  RotateCcw,
  Send,
  Trophy,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useTheme } from '@/contexts/ThemeContext';
import { RichText } from '@/components/learning/RichText';
import { LockedModule } from '@/components/learning/LockedModule';
import { BadgeIcon, DifficultyChip, KindChip, StatusIcon } from '@/components/practice/PracticeWidgets';
import { BackBar } from '@/components/learning/BackBar';
import { ChapterTest } from '@/components/practice/ChapterTest';
import { prefetchCached, useCachedLoad } from '@/hooks/useCachedLoad';
import { ROUTES } from '@/config/routes';
import { LearningServiceError, learningService } from '@/services/learning.service';
import {
  LANGUAGE_LABEL,
  LEVEL_LABEL,
  MONACO_LANGUAGE,
  STATUS_LABEL,
  type Badge,
  type CodeRunResult,
  type CodingView,
  type ItemSummary,
  type PracticeItemView,
  type PracticeStatus,
  type SubjectView,
} from '@/types/practice.types';

/**
 * One practice question: an MCQ, or a coding problem with an editor.
 *
 * Business rules (enforced by the server, explained here):
 * - MCQ: the first answer stands; the right answer and explanation appear after.
 * - Coding: Run checks the samples (or your own input) and is not graded.
 *   Submit runs the samples and hidden tests on the server; all passing solves
 *   the problem. Hidden tests show pass/fail only.
 * - The reference solution unlocks after solving, or after a few honest tries.
 * - New badges earned by an answer are celebrated right away.
 */
export function PracticeItemPage() {
  const { itemId = '' } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  // Cached per question: going back and forth between questions is instant (then refreshed).
  const {
    data,
    error: loadError,
    setData: setItem,
    reload,
  } = useCachedLoad<PracticeItemView>(itemId ? `practice:item:${itemId}` : null, () =>
    learningService.practice.getItem(itemId),
  );
  const item = data ?? null;
  /** The questions of the open chapter test, fixed when it opens so that saving answers does not change them. */
  const [test, setTest] = useState<{ items: ItemSummary[]; round: number } | null>(null);
  const [params, setParams] = useSearchParams();
  // The chapter's question list: progress across questions and the final result.
  const subjectKey = data?.subjectKey ?? null;
  const subject = useCachedLoad<SubjectView>(subjectKey ? `practice:subject:${subjectKey}` : null, () =>
    learningService.practice.getSubject(subjectKey!),
  );
  // ?retake=1, from the test history: straight into the chapter test.
  const retakeTopic = params.get('retake') ? data?.topicKey : null;
  const subjectData = subject.data;
  useEffect(() => {
    if (!retakeTopic || !subjectData) return;
    const items = toRetake(subjectData.topics.find((t) => t.key === retakeTopic)?.items ?? []);
    if (items.length > 0) setTest({ items, round: 0 });
    setParams({}, { replace: true });
  }, [retakeTopic, subjectData, setParams]);

  const locked = loadError instanceof LearningServiceError && loadError.isLocked;
  const error =
    loadError && !locked
      ? loadError instanceof LearningServiceError
        ? loadError.message
        : 'Could not open this question.'
      : null;

  // The next question is fetched while this one is worked on.
  const nextId = item?.nextId;
  useEffect(() => {
    if (nextId) prefetchCached(`practice:item:${nextId}`, () => learningService.practice.getItem(nextId), 30_000);
  }, [nextId]);

  const celebrate = useCallback(
    (badges: Badge[]) => badges.forEach((b) => showToast(`Badge earned: ${b.title}! ${b.description}`, 'success')),
    [showToast],
  );

  if (locked) return <LockedModule requiredTier="LEARN" />;
  if (error) {
    return (
      <div className="space-y-4">
        <BackToPath />
        <div className="rounded-lg border border-[var(--error)] p-4 text-sm text-[var(--error)]" role="alert">
          {error}
        </div>
      </div>
    );
  }
  if (!item) {
    return (
      <div className="flex justify-center py-20" role="status" aria-label="Loading question">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  const pathLink = ROUTES.CANDIDATE.learnSkills(item.subjectKey, item.topicKey);
  const isCoding = item.kind === 'CODING';
  const topicRow = subject.data?.topics.find((t) => t.key === item.topicKey);
  const topicItems = [...(topicRow?.items ?? [])].sort((a, b) => a.position - b.position);
  const mcqItems = topicItems.filter((q) => q.kind === 'MCQ');
  const openTest = toRetake(mcqItems);
  const isRetake = openTest.some((q) => q.status === 'ATTEMPTED');
  const startTest = () => setTest({ items: openTest, round: 0 });
  const codingNext = topicItems.find((q) => q.kind === 'CODING' && q.status !== 'SOLVED');
  // Keeps the chapter list in step with an answer, without refetching it.
  const markStatus = (id: string, status: PracticeStatus) => {
    if (!subject.data) return;
    subject.setData({
      ...subject.data,
      topics: subject.data.topics.map((t) =>
        t.key !== item.topicKey ? t : { ...t, items: t.items.map((q) => (q.id === id ? { ...q, status } : q)) },
      ),
    });
  };

  return (
    <div
      className={
        isCoding
          ? 'space-y-5 xl:flex xl:h-[calc(100dvh-11rem)] xl:min-h-0 xl:flex-col xl:gap-4 xl:space-y-0 xl:overflow-hidden'
          : 'space-y-5'
      }
    >
      {/* Breadcrumb + previous/next, like a tutorial's chapter navigation. */}
      <div className="flex flex-wrap items-center justify-between gap-3 xl:shrink-0">
        <BackBar
          label="Back to chapter"
          onBack={() => navigate(pathLink)}
          trail={[
            { label: 'Job-ready skills', onClick: () => navigate(ROUTES.CANDIDATE.learnSkills()) },
            { label: item.subjectTitle, onClick: () => navigate(ROUTES.CANDIDATE.learnSkills(item.subjectKey)) },
            { label: item.topicTitle, onClick: () => navigate(pathLink) },
            { label: 'Practice' },
          ]}
        />
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            leftIcon={<ChevronLeft size={14} />}
            disabled={!item.previousId}
            onClick={() => item.previousId && navigate(ROUTES.CANDIDATE.practiceItem(item.previousId))}
          >
            Previous
          </Button>
          <Button
            size="sm"
            rightIcon={<ArrowRight size={14} />}
            onClick={() => navigate(item.nextId ? ROUTES.CANDIDATE.practiceItem(item.nextId) : pathLink)}
          >
            {item.nextId ? 'Next' : 'Back to topic'}
          </Button>
        </div>
      </div>

      <header className="space-y-2 xl:shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <KindChip kind={item.kind} />
          <DifficultyChip difficulty={item.difficulty} />
          {item.level && (
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--textSecondary)]">
              {LEVEL_LABEL[item.level]}
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-xs text-[var(--textSecondary)]">
            <StatusIcon status={item.status} size={14} /> {STATUS_LABEL[item.status]}
          </span>
        </div>
        <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">{item.title}</h1>
      </header>

      {item.kind === 'MCQ' && item.mcq ? (
        <>
          <McqProgress
            items={mcqItems}
            currentId={item.id}
            onOpen={(id) => navigate(ROUTES.CANDIDATE.practiceItem(id))}
            onTest={isRetake || openTest.length >= 2 ? startTest : undefined}
            testCount={openTest.length}
            retake={isRetake}
          />
          {test && (
            <ChapterTest
              key={test.round}
              items={test.items}
              topicTitle={item.topicTitle}
              onRetake={(ids) =>
                setTest({ items: test.items.filter((q) => ids.includes(q.id)), round: test.round + 1 })
              }
              onClose={() => {
                setTest(null);
                void reload();
              }}
              onAnswered={markStatus}
            />
          )}
          <McqPanel
            key={`${item.id}:${item.attempts}`}
            item={item}
            onAnswered={(next, badges) => {
              setItem(next);
              celebrate(badges);
              markStatus(next.id, next.status);
            }}
          />
          {item.mcq.selectedIndex != null &&
            mcqItems.length > 0 &&
            mcqItems.every((q) => q.status !== 'NOT_STARTED') && (
              <McqResult
                items={mcqItems}
                topicTitle={item.topicTitle}
                onOpen={(id) => navigate(ROUTES.CANDIDATE.practiceItem(id))}
                onChapter={() => navigate(pathLink)}
                onRetake={startTest}
                onRevise={() => navigate(ROUTES.CANDIDATE.LEARN_MISTAKES)}
                onCoding={codingNext ? () => navigate(ROUTES.CANDIDATE.practiceItem(codingNext.id)) : undefined}
              />
            )}
        </>
      ) : item.coding ? (
        <CodingPanel key={item.id} item={item} coding={item.coding} onSubmitted={reload} onBadges={celebrate} />
      ) : null}
    </div>
  );
}

function BackToPath() {
  return (
    <Link
      to={ROUTES.CANDIDATE.learnSkills()}
      className="inline-flex items-center gap-1 text-sm text-[var(--textSecondary)] hover:text-[var(--primary)]"
    >
      <ArrowLeft size={14} /> Job-ready skills
    </Link>
  );
}

/** The chapter's MCQs not answered right yet. */
function toRetake(items: ItemSummary[]) {
  return items.filter((q) => q.kind === 'MCQ' && q.status !== 'SOLVED').sort((a, b) => a.position - b.position);
}

// ── MCQ ─────────────────────────────────────────────────────────────────────

function McqPanel({
  item,
  onAnswered,
}: {
  item: PracticeItemView;
  onAnswered: (next: PracticeItemView, badges: Badge[]) => void;
}) {
  const { showToast } = useToast();
  const mcq = item.mcq!;
  const answered = mcq.selectedIndex != null;
  const [choice, setChoice] = useState<number | null>(mcq.selectedIndex ?? null);
  const [saving, setSaving] = useState(false);
  const submitRef = useRef<() => Promise<void>>(async () => {});

  // Keys A–D (or 1–4) pick an option, Enter checks it.
  useEffect(() => {
    if (answered) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /input|textarea|select/i.test(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      const idx = /^[a-z]$/.test(k) ? k.charCodeAt(0) - 97 : /^[1-9]$/.test(k) ? Number(k) - 1 : -1;
      if (idx >= 0 && idx < mcq.options.length) setChoice((c) => (c === idx ? null : idx));
      else if (e.key === 'Enter' && choice != null && !saving) void submitRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, choice, saving, mcq.options.length]);

  const submit = async () => {
    if (choice == null) return;
    setSaving(true);
    try {
      const r = await learningService.practice.answer(item.id, choice);
      onAnswered(
        {
          ...item,
          status: r.item.status,
          attempts: item.attempts + 1,
          mcq: { ...mcq, selectedIndex: choice, correctIndex: r.correctIndex, explanation: r.explanation },
        },
        r.newBadges,
      );
    } catch (err) {
      showToast(err instanceof LearningServiceError ? err.message : 'Could not save your answer.', 'error');
    } finally {
      setSaving(false);
    }
  };

  submitRef.current = submit;

  return (
    <div className="max-w-3xl space-y-5">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5">
        <RichText text={mcq.prompt} />
      </div>
      <div className="space-y-2" role="radiogroup" aria-label="Options">
        {mcq.options.map((opt, i) => {
          const isCorrect = answered && i === mcq.correctIndex;
          const isWrongPick = answered && i === mcq.selectedIndex && i !== mcq.correctIndex;
          const isSelected = choice === i;
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={answered || saving}
              onClick={() => setChoice((current) => (current === i ? null : i))}
              className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left text-sm transition ${
                isCorrect
                  ? 'border-[var(--success)] bg-emerald-50 dark:bg-emerald-950/30'
                  : isWrongPick
                    ? 'border-[var(--error)] bg-rose-50 dark:bg-rose-950/30'
                    : isSelected
                      ? 'border-[var(--success)] bg-emerald-50 dark:bg-emerald-950/30'
                      : 'border-[var(--border)] hover:bg-[var(--surfaceHover)]'
              }`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                  isSelected && !answered
                    ? 'border-[var(--success)] bg-[var(--success)] text-white'
                    : 'border-[var(--border)] text-[var(--textSecondary)]'
                }`}
              >
                {String.fromCharCode(65 + i)}
              </span>
              <span className="flex-1 whitespace-pre-wrap text-[var(--text)]">{opt}</span>
              {isSelected && !answered && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--success)]">
                  <CheckCircle2 size={18} aria-hidden="true" /> Selected
                </span>
              )}
              {isCorrect && <CheckCircle2 size={18} className="text-[var(--success)]" />}
              {isWrongPick && <XCircle size={18} className="text-[var(--error)]" />}
            </button>
          );
        })}
      </div>
      {!answered ? (
        <div className="flex items-center gap-3">
          <Button onClick={submit} isLoading={saving} disabled={choice == null}>
            Check answer
          </Button>
          {choice != null && (
            <Button variant="outline" disabled={saving} onClick={() => setChoice(null)}>
              Clear selection
            </Button>
          )}
          <span className="text-xs text-[var(--textSecondary)]">
            {choice == null
              ? 'Pick an option. Click it again to unselect.'
              : 'Click the option again to unselect.'}
          </span>
        </div>
      ) : (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-2xl border-l-4 p-5 ${
            mcq.selectedIndex === mcq.correctIndex
              ? 'border-[var(--success)] bg-emerald-50 dark:bg-emerald-950/30'
              : 'border-[var(--warning)] bg-amber-50 dark:bg-amber-950/30'
          }`}
        >
          <p className="font-semibold text-[var(--text)]">
            {mcq.selectedIndex === mcq.correctIndex
              ? 'Correct! Nicely done.'
              : `Not quite — the answer is ${String.fromCharCode(65 + (mcq.correctIndex ?? 0))}.`}
          </p>
          {mcq.explanation && <RichText text={mcq.explanation} className="mt-2 text-sm" />}
        </div>
      )}
    </div>
  );
}

// ── Chapter progress and result ─────────────────────────────────────────

/** One dot per MCQ in the chapter: answered right, wrong, or still open; click to jump. */
function McqProgress({
  items,
  currentId,
  onOpen,
  onTest,
  testCount,
  retake,
}: {
  items: ItemSummary[];
  currentId: string;
  onOpen: (id: string) => void;
  onTest?: () => void;
  testCount: number;
  retake: boolean;
}) {
  if (items.length < 2) return null;
  const index = items.findIndex((q) => q.id === currentId);
  const done = items.filter((q) => q.status !== 'NOT_STARTED').length;
  const right = items.filter((q) => q.status === 'SOLVED').length;
  return (
    <div className="max-w-3xl space-y-2 rounded-xl border border-[var(--border)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-semibold text-[var(--text)]">
          Question {index + 1} of {items.length}
        </span>
        <span className="text-xs text-[var(--textSecondary)]">
          {done} answered · <span className="font-semibold text-[var(--success)]">{right} correct</span>
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
        <div
          className="h-full rounded-full bg-[var(--primary)] transition-all"
          style={{ width: `${(done / items.length) * 100}%` }}
        />
      </div>
      {onTest && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--primary)]/5 px-3 py-2">
          <span className="text-xs text-[var(--textSecondary)]">
            {retake
              ? `Take the test again: ${testCount} question${testCount === 1 ? '' : 's'} not right yet.`
              : `Exam practice: answer the ${testCount} open questions together.`}
          </span>
          <Button size="sm" onClick={onTest}>
            {retake ? 'Retake test' : 'Take chapter test'}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-1.5" aria-label="Questions in this chapter">
        {items.map((q, i) => (
          <button
            key={q.id}
            type="button"
            onClick={() => onOpen(q.id)}
            aria-current={q.id === currentId ? 'step' : undefined}
            title={`Question ${i + 1}: ${STATUS_LABEL[q.status]}`}
            className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold transition ${
              q.status === 'SOLVED'
                ? 'border-[var(--success)] bg-[var(--success)] text-white'
                : q.status === 'ATTEMPTED'
                  ? 'border-[var(--error)] bg-[var(--error)] text-white'
                  : 'border-[var(--border)] text-[var(--textSecondary)] hover:border-[var(--primary)]'
            } ${q.id === currentId ? 'ring-2 ring-[var(--primary)] ring-offset-2 ring-offset-[var(--background)]' : ''}`}
          >
            {i + 1}
          </button>
        ))}
      </div>
    </div>
  );
}

const PASS_MARK = 70;

/** Shown once every MCQ in the chapter is answered: score, pass or revise, and what to review. */
function McqResult({
  items,
  topicTitle,
  onOpen,
  onChapter,
  onCoding,
  onRetake,
  onRevise,
}: {
  items: ItemSummary[];
  topicTitle: string;
  onOpen: (id: string) => void;
  onChapter: () => void;
  onCoding?: () => void;
  onRetake: () => void;
  onRevise: () => void;
}) {
  const right = items.filter((q) => q.status === 'SOLVED').length;
  const wrong = items.filter((q) => q.status === 'ATTEMPTED');
  const score = Math.round((right / items.length) * 100);
  const passed = score >= PASS_MARK;
  return (
    <section
      aria-live="polite"
      className={`max-w-3xl space-y-4 rounded-2xl border-2 p-5 ${
        passed ? 'border-[var(--success)]' : 'border-[var(--warning)]'
      }`}
    >
      <div className="flex flex-wrap items-center gap-4">
        <div
          className={`flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-full border-4 ${
            passed ? 'border-[var(--success)] text-[var(--success)]' : 'border-[var(--warning)] text-[var(--warning)]'
          }`}
        >
          <span className="text-2xl font-extrabold">{score}%</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
            {passed && <Trophy size={18} className="text-[var(--success)]" />}
            {passed ? 'Chapter practice complete!' : 'Not passed yet. Revise and take the test again.'}
          </p>
          <p className="text-sm text-[var(--textSecondary)]">
            {topicTitle}: {right} of {items.length} correct · {wrong.length} wrong · pass mark {PASS_MARK}%
          </p>
        </div>
      </div>
      {wrong.length > 0 && (
        <div>
          <p className="text-sm font-semibold text-[var(--text)]">Review these</p>
          <ul className="mt-1 space-y-1">
            {wrong.map((q) => (
              <li key={q.id}>
                <button
                  type="button"
                  onClick={() => onOpen(q.id)}
                  className="inline-flex items-center gap-1.5 text-sm text-[var(--error)] hover:underline"
                >
                  <XCircle size={14} /> Q{items.indexOf(q) + 1}. {q.title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {wrong.length > 0 && <Button onClick={onRetake}>Retake test</Button>}
        {onCoding && (
          <Button variant={wrong.length > 0 ? 'outline' : 'primary'} onClick={onCoding}>
            Try the coding problems
          </Button>
        )}
        {wrong.length > 0 && (
          <Button variant="outline" onClick={onRevise}>
            Revise my mistakes
          </Button>
        )}
        <Button variant={onCoding || wrong.length > 0 ? 'outline' : 'primary'} onClick={onChapter}>
          {passed ? 'Back to chapter' : 'Re-read the chapter'}
        </Button>
      </div>
    </section>
  );
}

// ── Coding ──────────────────────────────────────────────────────────────────

const draftKey = (itemId: string, lang: string) => `practice-draft:${itemId}:${lang}`;

function readDraft(itemId: string, lang: string): string | null {
  try {
    return localStorage.getItem(draftKey(itemId, lang));
  } catch {
    return null;
  }
}

function writeDraft(itemId: string, lang: string, code: string) {
  try {
    localStorage.setItem(draftKey(itemId, lang), code);
  } catch {
    // Storage unavailable (private mode): the server keeps the last run anyway.
  }
}

function CodingPanel({
  item,
  coding,
  onSubmitted,
  onBadges,
}: {
  item: PracticeItemView;
  coding: CodingView;
  onSubmitted: () => void;
  onBadges: (badges: Badge[]) => void;
}) {
  const { showToast } = useToast();
  const { isDark } = useTheme();
  const initialLang =
    coding.lastLanguage && coding.languages.includes(coding.lastLanguage) ? coding.lastLanguage : coding.languages[0];
  const [lang, setLang] = useState(initialLang);
  const codeFor = (l: string) =>
    readDraft(item.id, l) ??
    (l === coding.lastLanguage && coding.lastCode ? coding.lastCode : (coding.starterCode[l] ?? ''));
  const [code, setCode] = useState(() => codeFor(initialLang));
  const [customInput, setCustomInput] = useState('');
  const [useCustom, setUseCustom] = useState(false);
  const [running, setRunning] = useState<'run' | 'submit' | null>(null);
  const [result, setResult] = useState<CodeRunResult | null>(null);
  const [hintsShown, setHintsShown] = useState(0);
  const [showSolution, setShowSolution] = useState(false);
  const [solution, setSolution] = useState<string | null>(coding.solution ?? null);

  const changeLang = (next: string) => {
    writeDraft(item.id, lang, code);
    setLang(next);
    setCode(codeFor(next));
  };

  const execute = async (mode: 'run' | 'submit') => {
    writeDraft(item.id, lang, code);
    setRunning(mode);
    setResult(null);
    try {
      const r =
        mode === 'run'
          ? await learningService.practice.run(item.id, lang, code, useCustom ? customInput : undefined)
          : await learningService.practice.submit(item.id, lang, code);
      setResult(r);
      if (r.solution) setSolution(r.solution);
      if (mode === 'submit') {
        if (r.solved) showToast('All tests passed — problem solved!', 'success');
        onBadges(r.newBadges);
        onSubmitted();
      }
    } catch (err) {
      showToast(err instanceof LearningServiceError ? err.message : 'Could not run your code.', 'error');
    } finally {
      setRunning(null);
    }
  };

  const unlocked = solution != null;
  const triesLeft = Math.max(0, coding.solutionUnlockAttempts - item.attempts);
  const testCases = coding.testCases ?? coding.samples;

  return (
    <div className="grid grid-cols-1 gap-5 xl:h-full xl:min-h-0 xl:min-w-0 xl:flex-1 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] xl:overflow-hidden">
      {/* Problem */}
      <div
        role="region"
        aria-label="Question details"
        tabIndex={0}
        className="practice-scroll space-y-4 xl:min-h-0 xl:min-w-0 xl:overflow-y-auto xl:overscroll-contain xl:pr-2"
      >
        {item.status === 'SOLVED' && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">
            <CheckCircle2 size={16} /> Solved. Try another language, or move to the next problem.
          </div>
        )}
        <Block title="Problem">
          <RichText text={coding.statement} />
        </Block>
        {coding.inputFormat && (
          <Block title="Input format">
            <RichText text={coding.inputFormat} />
          </Block>
        )}
        {coding.outputFormat && (
          <Block title="Output format">
            <RichText text={coding.outputFormat} />
          </Block>
        )}
        {coding.constraints && (
          <Block title="Constraints">
            <RichText text={coding.constraints} />
          </Block>
        )}
        {testCases.map((s, i) => (
          <Block key={i} title={`Test case ${i + 1}`}>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Mono label="Input" text={s.input} />
              <Mono label="Expected output" text={s.output} />
            </div>
            {s.explanation && <p className="mt-2 text-sm text-[var(--textSecondary)]">{s.explanation}</p>}
          </Block>
        ))}
        <p className="text-xs text-[var(--textSecondary)]">
          Read from standard input and print to standard output. Run checks the examples; Submit checks the full test
          suite.
        </p>

        {coding.hints.length > 0 && (
          <Block title="Hints">
            {coding.hints.slice(0, hintsShown).map((h, i) => (
              <p key={i} className="flex gap-2 text-sm text-[var(--text)]">
                <Lightbulb size={16} className="mt-0.5 shrink-0 text-[var(--warning)]" /> {h}
              </p>
            ))}
            {hintsShown < coding.hints.length && (
              <Button size="sm" variant="ghost" onClick={() => setHintsShown((n) => n + 1)}>
                Show hint {hintsShown + 1} of {coding.hints.length}
              </Button>
            )}
          </Block>
        )}

        <Block title="Solution">
          {unlocked ? (
            showSolution ? (
              <Mono label={LANGUAGE_LABEL[coding.solutionLanguage ?? 'java'] ?? ''} text={solution ?? ''} />
            ) : (
              <Button size="sm" variant="outline" leftIcon={<Eye size={14} />} onClick={() => setShowSolution(true)}>
                Show reference solution
              </Button>
            )
          ) : (
            <p className="flex items-center gap-2 text-sm text-[var(--textSecondary)]">
              <Lock size={14} /> Unlocks when you solve it, or after {triesLeft} more submission
              {triesLeft === 1 ? '' : 's'}.
            </p>
          )}
        </Block>
      </div>

      {/* Editor */}
      <div className="space-y-3 xl:flex xl:min-h-0 xl:min-w-0 xl:flex-col xl:gap-3 xl:space-y-0">
        <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] xl:flex xl:min-h-0 xl:flex-[3] xl:flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2 xl:shrink-0">
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => changeLang(e.target.value)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-sm text-[var(--text)]"
            >
              {coding.languages.map((l) => (
                <option key={l} value={l}>
                  {LANGUAGE_LABEL[l] ?? l}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setCode(coding.starterCode[lang] ?? '')}
              className="inline-flex items-center gap-1 text-xs text-[var(--textSecondary)] hover:text-[var(--text)]"
            >
              <RotateCcw size={12} /> Reset code
            </button>
          </div>
          <div className="h-[420px] min-h-0 xl:h-auto xl:flex-1">
            <Editor
              height="100%"
              language={MONACO_LANGUAGE[lang] ?? 'plaintext'}
              theme={isDark ? 'vs-dark' : 'light'}
              value={code}
              onChange={(v) => setCode(v ?? '')}
              options={{ minimap: { enabled: false }, fontSize: 14, scrollBeyondLastLine: false, tabSize: 4 }}
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-[var(--text)] xl:shrink-0">
          <input type="checkbox" checked={useCustom} onChange={(e) => setUseCustom(e.target.checked)} />
          Run with my own input
        </label>
        {useCustom && (
          <textarea
            aria-label="Custom input"
            rows={3}
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-sm text-[var(--text)] xl:shrink-0"
            placeholder="Input your program will read from stdin"
          />
        )}

        <div className="flex justify-end gap-2 xl:shrink-0">
          <Button
            variant="outline"
            leftIcon={<Play size={14} />}
            isLoading={running === 'run'}
            disabled={running !== null}
            onClick={() => execute('run')}
          >
            Run
          </Button>
          <Button
            leftIcon={<Send size={14} />}
            isLoading={running === 'submit'}
            disabled={running !== null}
            onClick={() => execute('submit')}
          >
            Submit
          </Button>
        </div>

        {running && (
          <p className="flex items-center gap-2 text-sm text-[var(--textSecondary)] xl:shrink-0" role="status">
            <Loader2 size={14} className="animate-spin" />{' '}
            {running === 'run' ? 'Running your code…' : 'Grading on all tests…'}
          </p>
        )}
        {result && (
          <div
            role="region"
            aria-label="Code run results"
            tabIndex={0}
            className="practice-scroll max-h-72 overflow-y-auto overscroll-contain xl:min-h-0 xl:max-h-none xl:flex-[2]"
          >
            <RunResultPanel result={result} />
          </div>
        )}
      </div>
    </div>
  );
}

function RunResultPanel({ result }: { result: CodeRunResult }) {
  const ok = result.compileError == null && result.passed === result.total;
  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex items-center justify-between gap-2">
        <p className={`flex items-center gap-2 font-semibold ${ok ? 'text-[var(--success)]' : 'text-[var(--error)]'}`}>
          {ok ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
          {result.compileError
            ? 'Compilation error'
            : `${result.passed}/${result.total} ${result.submission ? 'tests' : 'cases'} passed`}
        </p>
        <span className="text-xs text-[var(--textSecondary)]">
          {result.submission ? 'Graded submission' : 'Run (not graded)'}
        </span>
      </div>
      {result.compileError && (
        <pre className="max-h-48 overflow-auto rounded-lg bg-[var(--surfaceHover)] p-3 text-xs text-[var(--error)]">
          {result.compileError}
        </pre>
      )}
      {!result.compileError && (
        <ul className="space-y-2">
          {result.cases.map((c) => (
            <li key={c.index} className="rounded-xl border border-[var(--border)] p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-medium text-[var(--text)]">
                  {c.passed ? (
                    <CheckCircle2 size={15} className="text-[var(--success)]" />
                  ) : (
                    <XCircle size={15} className="text-[var(--error)]" />
                  )}
                  {`Test case ${c.index}`}
                </span>
                <span className="text-xs text-[var(--textSecondary)]">
                  {c.status.replace(/_/g, ' ').toLowerCase()} · {c.durationMs} ms
                </span>
              </div>
              {!c.hidden && (c.input != null || c.actualOutput != null) && (
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Mono label="Input" text={c.input ?? ''} />
                  {c.expectedOutput != null && <Mono label="Expected" text={c.expectedOutput} />}
                  <Mono label="Your output" text={c.actualOutput ?? ''} />
                </div>
              )}
              {c.errorMessage && !c.passed && (
                <p className="mt-2 text-xs text-[var(--error)]">
                  {c.errorMessage}
                  {c.hint && <span className="block text-[var(--textSecondary)]">Tip: {c.hint}</span>}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {result.newBadges.length > 0 && (
        <div className="flex flex-wrap gap-3 border-t border-[var(--border)] pt-3">
          {result.newBadges.map((b) => (
            <span key={b.key} className="flex items-center gap-2 text-sm font-medium text-[var(--text)]">
              <BadgeIcon icon={b.icon} earned /> {b.title}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--textSecondary)]">{title}</h2>
      {children}
    </section>
  );
}

function Mono({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-[var(--textSecondary)]">{label}</p>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-[var(--surfaceHover)] p-2.5 font-mono text-xs text-[var(--text)]">
        {text || ' '}
      </pre>
    </div>
  );
}
