import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type { TopicMcqQuestion, TopicQuizResult } from './roadmap.types';
import { QUIZ_PASS_PERCENT } from './roadmapStorage';

interface TopicMcqQuizProps {
  topicTitle: string;
  questions: TopicMcqQuestion[];
  previousResult?: TopicQuizResult | null;
  onSubmitResult: (result: TopicQuizResult) => void;
  onBackToGuide: () => void;
  onBackToRoadmap?: () => void;
  onNextTopic?: () => void;
  nextTopicTitle?: string;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export function TopicMcqQuiz({
  topicTitle,
  questions,
  previousResult = null,
  onSubmitResult,
  onBackToGuide,
  onBackToRoadmap,
  onNextTopic,
  nextTopicTitle,
}: TopicMcqQuizProps) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState<TopicQuizResult | null>(previousResult);

  // Reset local exam state when switching to a different topic
  useEffect(() => {
    setSubmitted(previousResult ?? null);
    setAnswers(previousResult?.answers ?? {});
  }, [topicTitle, previousResult]);

  const answeredCount = questions.filter((q) => answers[q.id] !== undefined).length;
  const allAnswered = answeredCount === questions.length && questions.length > 0;

  const handleSelect = (questionId: string, optionIndex: number) => {
    if (submitted) return;
    setAnswers((prev) => ({ ...prev, [questionId]: optionIndex }));
  };

  const handleSubmit = () => {
    if (!allAnswered) return;
    let score = 0;
    for (const q of questions) {
      if (answers[q.id] === q.correctIndex) score += 1;
    }
    const total = questions.length;
    const percent = Math.round((score * 100) / total);
    const passed = percent >= QUIZ_PASS_PERCENT;
    const result: TopicQuizResult = {
      score,
      total,
      percent,
      passed,
      submittedAt: new Date().toISOString(),
      answers: { ...answers },
    };
    setSubmitted(result);
    onSubmitResult(result);
  };

  const handleRetake = () => {
    setAnswers({});
    setSubmitted(null);
  };

  return (
    <div className="space-y-5">
      {/* Score Summary Card (shown immediately after submitting or when reopening a tested topic) */}
      {submitted ? (
        <section
          role="status"
          className={`space-y-4 rounded-2xl border-2 p-5 shadow-subtle ${
            submitted.passed
              ? 'border-emerald-500 bg-gradient-to-br from-emerald-50 to-teal-50/70 dark:border-emerald-700 dark:from-emerald-950/50 dark:to-teal-950/30'
              : 'border-amber-500 bg-gradient-to-br from-amber-50 to-orange-50/60 dark:border-amber-700 dark:from-amber-950/40 dark:to-orange-950/20'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <span
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                  submitted.passed ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-white'
                }`}
              >
                {submitted.passed ? <Award size={24} /> : <RotateCcw size={22} />}
              </span>
              <div>
                <p
                  className={`text-xs font-bold uppercase tracking-wider ${
                    submitted.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {submitted.passed ? 'Exam Passed · Topic Completed' : 'Not Passed Yet · Read & Retake'}
                </p>
                <h3 className="mt-0.5 text-2xl font-extrabold text-[var(--text)] tabular-nums">
                  {submitted.percent}%{' '}
                  <span className="text-sm font-semibold text-[var(--textSecondary)]">
                    ({QUIZ_PASS_PERCENT}% required)
                  </span>
                </h3>
              </div>
            </div>
          </div>

          {/* Explicit Correct / Incorrect / Total Tiles */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-emerald-200 bg-[var(--surface)] px-4 py-3 text-center dark:border-emerald-900/60">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Correct
              </p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums dark:text-emerald-400">
                {submitted.score}
              </p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-[var(--surface)] px-4 py-3 text-center dark:border-rose-900/60">
              <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                Incorrect
              </p>
              <p className="mt-1 text-2xl font-extrabold text-rose-700 tabular-nums dark:text-rose-400">
                {Math.max(0, submitted.total - submitted.score)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-center">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">Total</p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--text)] tabular-nums">{submitted.total}</p>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-[var(--text)]">
            {submitted.passed
              ? `${topicTitle} is now marked Completed on your roadmap! Move to the next topic or retake anytime.`
              : `Review the explanations below, go back to read the lesson again, and retake the exam until you score ${QUIZ_PASS_PERCENT}% or higher.`}
          </p>

          <div className="flex flex-wrap gap-2">
            {!submitted.passed && (
              <button
                type="button"
                onClick={onBackToGuide}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
              >
                <BookOpen size={14} /> Read lesson again
              </button>
            )}
            <button
              type="button"
              onClick={handleRetake}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] shadow-subtle transition hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RotateCcw size={13} /> Retake Exam
            </button>
            {onBackToRoadmap && (
              <button
                type="button"
                onClick={onBackToRoadmap}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] shadow-subtle transition hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ArrowLeft size={13} /> Back to Roadmap
              </button>
            )}
            {submitted.passed && onNextTopic && (
              <button
                type="button"
                onClick={onNextTopic}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
              >
                <span className="max-w-[140px] truncate">{nextTopicTitle ?? 'Next Topic'}</span>
                <ArrowRight size={13} />
              </button>
            )}
          </div>
        </section>
      ) : (
        /* Pre-submit header & live progress */
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-subtle">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                <ClipboardCheck size={16} />
              </span>
              <div>
                <h3 className="text-sm font-bold text-[var(--text)]">{topicTitle} MCQ Exam</h3>
                <p className="text-xs text-[var(--textSecondary)]">
                  {questions.length} questions · Pass mark {QUIZ_PASS_PERCENT}% to mark completed
                </p>
              </div>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-300">
              {answeredCount} / {questions.length} answered
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${questions.length ? (answeredCount * 100) / questions.length : 0}%` }}
            />
          </div>
        </section>
      )}

      {/* Questions List */}
      <div className="space-y-4">
        {questions.map((q, qIdx) => {
          const picked = answers[q.id];
          const isCorrect = submitted ? picked === q.correctIndex : null;

          return (
            <article
              key={q.id}
              className={`rounded-2xl border p-4.5 sm:p-5 transition ${
                submitted
                  ? isCorrect
                    ? 'border-emerald-300 bg-emerald-50/35 dark:border-emerald-800/80 dark:bg-emerald-950/20'
                    : 'border-rose-300 bg-rose-50/35 dark:border-rose-800/80 dark:bg-rose-950/20'
                  : 'border-[var(--border)] bg-[var(--surface)] shadow-subtle'
              }`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${
                    submitted
                      ? isCorrect
                        ? 'bg-emerald-600 text-white'
                        : 'bg-rose-600 text-white'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {qIdx + 1}
                </span>
                <p className="text-[14.5px] font-semibold leading-snug text-[var(--text)]">{q.question}</p>
              </div>

              <div className="mt-3.5 space-y-2 pl-9">
                {q.options.map((opt, optIdx) => {
                  const selected = picked === optIdx;
                  const rightOption = optIdx === q.correctIndex;

                  let style =
                    'border-[var(--border)] bg-[var(--background)] text-[var(--text)] hover:border-emerald-400 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20';

                  if (submitted) {
                    if (rightOption) {
                      style =
                        'border-emerald-600 bg-emerald-50 text-emerald-950 font-semibold dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-100';
                    } else if (selected && !rightOption) {
                      style =
                        'border-rose-500 bg-rose-50 text-rose-950 dark:border-rose-500 dark:bg-rose-950/50 dark:text-rose-100';
                    } else {
                      style =
                        'border-[var(--border)] bg-[var(--background)]/60 text-[var(--textSecondary)] opacity-75';
                    }
                  } else if (selected) {
                    style =
                      'border-emerald-600 bg-emerald-50 text-emerald-950 font-semibold ring-1 ring-emerald-500/30 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-100';
                  }

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      disabled={Boolean(submitted)}
                      onClick={() => handleSelect(q.id, optIdx)}
                      className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[13.5px] transition ${style}`}
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold ${
                          submitted && rightOption
                            ? 'bg-emerald-600 text-white'
                            : submitted && selected && !rightOption
                              ? 'bg-rose-600 text-white'
                              : selected
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-200/80 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {OPTION_LETTERS[optIdx] ?? optIdx + 1}
                      </span>
                      <span className={`flex-1 leading-snug ${selected && !submitted ? 'font-semibold' : ''}`}>{opt}</span>
                      {((submitted && rightOption) || (!submitted && selected)) && (
                        <CheckCircle2
                          size={18}
                          className="shrink-0 text-emerald-600 dark:text-emerald-400"
                          aria-label={submitted ? 'Correct answer' : 'Selected'}
                        />
                      )}
                      {submitted && selected && !rightOption && (
                        <XCircle size={18} className="shrink-0 text-rose-600 dark:text-rose-400" aria-label="Incorrect answer" />
                      )}
                    </button>
                  );
                })}
              </div>

              {submitted && (
                <div className="mt-3 ml-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--textSecondary)]">
                  <strong className="text-[var(--text)]">Explanation:</strong> {q.explanation}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Bottom Submit / Back / Retake actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-subtle">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBackToGuide}
            className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-2 text-xs font-semibold text-[var(--text)] transition hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            ← {submitted && !submitted.passed ? 'Read lesson again' : 'Back to Guide'}
          </button>
          {onBackToRoadmap && submitted && (
            <button
              type="button"
              onClick={onBackToRoadmap}
              className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-2 text-xs font-semibold text-[var(--textSecondary)] transition hover:text-[var(--text)]"
            >
              Back to Roadmap
            </button>
          )}
        </div>

        {!submitted ? (
          <button
            type="button"
            disabled={!allAnswered}
            onClick={handleSubmit}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ClipboardCheck size={16} />
            {allAnswered
              ? 'Submit Exam & View Score'
              : `Answer ${questions.length - answeredCount} more to submit`}
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRetake}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800 dark:bg-emerald-600"
            >
              <RotateCcw size={14} /> Retake Exam
            </button>
            {submitted.passed && onNextTopic && (
              <button
                type="button"
                onClick={onNextTopic}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
              >
                <span className="max-w-[140px] truncate">{nextTopicTitle ?? 'Next Topic'}</span>
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
