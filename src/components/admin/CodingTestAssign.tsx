import { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, Database, Sparkles, Trash2, Trophy, X } from 'lucide-react';
import { AssignAgainButton } from '@/components/admin/AssignAgainButton';
import { Badge } from '@/components/ui/Badge';
import { CodingOutcome } from '@/components/learning/CodingResultView';
import { Button } from '@/components/ui/Button';
import { DateTimeInput } from '@/components/ui/DateTimeInput';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { assessmentService } from '@/services/assessment.service';
import { learningService } from '@/services/learning.service';
import { CODING_TEST_TITLE, canAssignAgain, codingTestName, isOpenTest } from '@/utils/learning-exam.utils';
import { formatDateTime } from '@/utils/format.utils';
import type { RawCodingQuestion } from '@/types/assessment.types';
import type { AssignedCodingTest } from '@/types/coding-test.types';
import type { JobOption } from '@/types/learning.types';

const QUESTIONS = 6;
const KINDS = [
  { kind: 'WEEKLY' as const, icon: CalendarCheck },
  { kind: 'FINAL' as const, icon: Trophy },
];

const STATE: Record<
  AssignedCodingTest['state'],
  { label: string; variant: 'info' | 'warning' | 'success' | 'secondary' }
> = {
  SCHEDULED: { label: 'Scheduled', variant: 'secondary' },
  OPEN: { label: 'Not started', variant: 'info' },
  IN_PROGRESS: { label: 'In progress', variant: 'warning' },
  MISSED: { label: 'Missed', variant: 'secondary' },
  SUBMITTED: { label: 'Submitted', variant: 'success' },
};

const wording = (q: RawCodingQuestion) =>
  `${q.title ?? q.question ?? ''}|${q.description ?? ''}`.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Manage Access → weekly and final coding tests. Works like assigning an L1 coding paper: six questions, picked from
 * the saved ones, written by the AI, or a mix, with an optional window. Assigning takes effect at once; it is not part
 * of the dialog's Save button. Results show in the same list.
 */
export function CodingTestAssign({
  candidateEmail,
  candidateName,
  jobs,
  learnOn,
  onPickFromBank,
  onViewResult,
}: Readonly<{
  candidateEmail: string;
  candidateName: string;
  jobs: JobOption[];
  /** The saved Learn switch: without it the candidate cannot open the test. */
  learnOn: boolean;
  /** The dialog shows the question bank over itself, and hands the chosen paper back. */
  onPickFromBank: (jobPrefix: string, onUse: (file: File) => void) => void;
  /** The dialog shows the marked paper over itself. */
  onViewResult: (testId: string) => void;
}>) {
  const { showToast } = useToast();
  const [tests, setTests] = useState<AssignedCodingTest[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [kind, setKind] = useState<'WEEKLY' | 'FINAL'>('WEEKLY');
  const [job, setJob] = useState(jobs[0]?.jobPrefix ?? '');
  const [questions, setQuestions] = useState<RawCodingQuestion[]>([]);
  const [minutes, setMinutes] = useState('25');
  const [opensAt, setOpensAt] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(
    () =>
      learningService.admin
        .codingTests(candidateEmail)
        .then((list) => {
          setTests(list);
          setLoadFailed(false);
        })
        .catch(() => setLoadFailed(true)),
    [candidateEmail],
  );
  useEffect(() => void load(), [load]);

  if (jobs.length === 0) {
    return (
      <p className="text-sm text-[var(--textSecondary)]">
        Coding tests belong to a job&apos;s roadmap. {candidateName} needs a scored result for a job first.
      </p>
    );
  }

  /** Adds to what is chosen, up to six, skipping repeats. */
  const add = (more: RawCodingQuestion[]) => {
    const have = new Set(questions.map(wording));
    const fresh = more.filter((q) => {
      const key = wording(q);
      return !have.has(key) && !!have.add(key);
    });
    const room = QUESTIONS - questions.length;
    setQuestions([...questions, ...fresh.slice(0, room)]);
    if (fresh.length > room) {
      showToast(`A test has ${QUESTIONS} questions, so the first ${room} were added.`, 'info');
    } else if (fresh.length < more.length) {
      showToast('Questions already in this test were skipped.', 'info');
    }
  };

  const generate = async () => {
    setGenerating(true);
    try {
      add((await assessmentService.generateCodingQuestions(job)).data);
    } catch {
      // The API layer shows the error.
    } finally {
      setGenerating(false);
    }
  };

  const minutesEach = Number(minutes);
  const minutesOk = Number.isInteger(minutesEach) && minutesEach >= 5 && minutesEach <= 120;
  const windowError = dueAt && opensAt && dueAt <= opensAt ? 'The last date must be after the opening time.' : '';
  const alreadyOpen = tests.some((t) => t.test.kind === kind && t.test.jobPrefix === job && isOpenTest(t));
  const givenBefore = new Set(tests.flatMap((t) => t.questionTitles.map((x) => x.trim().toLowerCase())));
  const missing = QUESTIONS - questions.length;

  const assign = async () => {
    setAssigning(true);
    try {
      const { emailed } = await learningService.admin.assignCodingTest(candidateEmail, {
        jobPrefix: job,
        kind,
        questions,
        minutesPerQuestion: minutesEach,
        opensAt: opensAt || null,
        dueAt: dueAt || null,
      });
      showToast(
        emailed
          ? `${CODING_TEST_TITLE[kind]} assigned and emailed to ${candidateName}.`
          : `${CODING_TEST_TITLE[kind]} assigned, but the email could not be sent. Please tell ${candidateName}.`,
        emailed ? 'success' : 'warning',
      );
      setQuestions([]);
      setOpensAt('');
      setDueAt('');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not assign the test.', 'error');
    } finally {
      setAssigning(false);
    }
  };

  const remove = async (id: string) => {
    setRemoving(id);
    try {
      await learningService.admin.removeCodingTest(id);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not remove the test.', 'error');
    } finally {
      setRemoving(null);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-[var(--border)] p-4">
      {!learnOn && (
        <p className="rounded-lg bg-[var(--warning)]/10 p-3 text-xs text-[var(--text)]">
          Learn is off for this candidate, so they cannot open a test. Switch it on and save first.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 text-xs font-semibold text-[var(--text)]">Test</p>
          <div className="grid grid-cols-2 gap-2">
            {KINDS.map(({ kind: k, icon: Icon }) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                  kind === k
                    ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]'
                    : 'border-[var(--border)] text-[var(--textSecondary)] hover:border-[var(--primary)]'
                }`}
              >
                <Icon size={14} /> {k === 'WEEKLY' ? 'Weekly' : 'Final'}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-[var(--text)]">Job</span>
          <select
            value={job}
            disabled={generating}
            onChange={(e) => {
              setJob(e.target.value);
              setQuestions([]);
            }}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
          >
            {jobs.map((j) => (
              <option key={j.jobPrefix} value={j.jobPrefix}>
                {j.jobTitle} ({j.jobPrefix})
              </option>
            ))}
          </select>
        </label>
      </div>

      {alreadyOpen ? (
        <p className="text-xs text-[var(--textSecondary)]">
          {candidateName} already has an open {CODING_TEST_TITLE[kind].toLowerCase()} for this job. You can assign the
          next one once it is submitted or removed.
        </p>
      ) : (
        <>
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--text)]">
                Questions ({questions.length} of {QUESTIONS})
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<Database size={14} />}
                  disabled={missing === 0 || generating}
                  onClick={() =>
                    onPickFromBank(job, (file) => {
                      void file.text().then((text) => add(JSON.parse(text) as RawCodingQuestion[]));
                    })
                  }
                >
                  Choose saved questions
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<Sparkles size={14} />}
                  disabled={missing === 0}
                  isLoading={generating}
                  onClick={() => void generate()}
                >
                  {generating ? 'Generating…' : 'Generate with AI'}
                </Button>
              </div>
            </div>
            {generating && (
              <p className="mt-2 text-xs text-[var(--textSecondary)]">
                This can take a few minutes. If you close this window, the questions will still be in the saved ones.
              </p>
            )}
            {questions.length > 0 && (
              <ol className="mt-2 space-y-1.5">
                {questions.map((q, i) => (
                  <li
                    key={wording(q)}
                    className="flex items-start gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <span className="w-4 shrink-0 text-xs font-semibold leading-5 text-[var(--textSecondary)]">
                      {i + 1}.
                    </span>
                    <details className="min-w-0 flex-1">
                      <summary className="cursor-pointer break-words text-[var(--text)]">
                        {q.title || q.question}
                        {q.Difficulty && (
                          <span className="ml-2 text-xs text-[var(--textSecondary)]">{q.Difficulty}</span>
                        )}
                        {givenBefore.has((q.title ?? '').trim().toLowerCase()) && (
                          <span className="ml-2 text-xs font-semibold text-[var(--warning)]">
                            Already given to this candidate
                          </span>
                        )}
                      </summary>
                      <p className="mt-1.5 whitespace-pre-wrap break-words text-xs text-[var(--textSecondary)]">
                        {[q.question, q.description].filter(Boolean).join('\n\n')}
                      </p>
                      <p className="mt-1 text-xs text-[var(--textSecondary)]">{q.testCases?.length ?? 0} test cases</p>
                    </details>
                    <button
                      type="button"
                      aria-label={`Remove question ${i + 1}`}
                      disabled={generating}
                      onClick={() => setQuestions(questions.filter((_, n) => n !== i))}
                      className="rounded p-1 text-[var(--textSecondary)] hover:text-[var(--error)] disabled:opacity-40"
                    >
                      <X size={14} />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="max-w-xs">
            <Input
              type="number"
              label="Minutes per question"
              min={5}
              max={120}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              helperText={minutesOk ? `${minutesEach * QUESTIONS} minutes in total` : 'Enter 5 to 120'}
            />
          </div>
          {/* Side by side only where each date and time pair has room for both of its fields. */}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))] gap-3">
            <DateTimeInput label="Opens (optional)" value={opensAt} onChange={setOpensAt} />
            <DateTimeInput label="Start before (optional)" value={dueAt} onChange={setDueAt} error={windowError} />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            {missing > 0 && (
              <span className="text-xs text-[var(--textSecondary)]">
                Add {missing} more question{missing === 1 ? '' : 's'} to assign.
              </span>
            )}
            <Button
              size="sm"
              disabled={missing > 0 || !minutesOk || !!windowError || !learnOn}
              isLoading={assigning}
              onClick={() => void assign()}
            >
              Assign {CODING_TEST_TITLE[kind].toLowerCase()}
            </Button>
          </div>
        </>
      )}

      {loadFailed && (
        <p className="text-xs text-[var(--error)]">
          Could not load assigned tests.{' '}
          <button type="button" className="font-semibold underline" onClick={() => void load()}>
            Try again
          </button>
        </p>
      )}
      {tests.length > 0 && (
        <div className="border-t border-[var(--border)] pt-3">
          <p className="mb-2 text-xs font-semibold text-[var(--text)]">Coding tests and results</p>
          <ul className="max-h-60 space-y-1.5 overflow-y-auto">
            {tests.map((row) => {
              const { test, state, warnings, endReason } = row;
              return (
                <li
                  key={test.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface1)] px-3 py-2 text-xs text-[var(--textSecondary)]"
                >
                  <span className="min-w-0">
                    <span className="font-semibold text-[var(--text)]">{codingTestName(test)}</span> · {test.jobPrefix}{' '}
                    · {test.kind === 'PRACTICE' ? 'taken' : 'assigned'} {formatDateTime(test.createdAt)}
                    {state === 'SCHEDULED' && test.opensAt && ` · opens ${formatDateTime(test.opensAt)}`}
                    {state !== 'SUBMITTED' && test.dueAt && ` · start before ${formatDateTime(test.dueAt)}`}
                    {!!warnings && ` · ${warnings} warning${warnings === 1 ? '' : 's'}`}
                    {endReason && ` · ended automatically: ${endReason}`}
                  </span>
                  <span className="flex items-center gap-2">
                    {state === 'SUBMITTED' && (
                      <span className="font-semibold tabular-nums text-[var(--text)]">
                        {test.score}% · {test.testsPassed}/{test.testsTotal} test cases
                      </span>
                    )}
                    {state === 'SUBMITTED' ? (
                      <CodingOutcome size="sm" test={test} />
                    ) : (
                      <Badge size="sm" variant={STATE[state].variant}>
                        {STATE[state].label}
                      </Badge>
                    )}
                    {state === 'SUBMITTED' && (
                      <button
                        type="button"
                        onClick={() => onViewResult(test.id)}
                        className="font-semibold text-[var(--primary)] hover:underline"
                      >
                        View code
                      </button>
                    )}
                    {canAssignAgain(row, tests) && (
                      <AssignAgainButton row={row} disabled={!learnOn} onAssigned={() => void load()} />
                    )}
                    {!test.startedAt && (
                      <button
                        type="button"
                        aria-label="Remove this test"
                        disabled={removing === test.id}
                        onClick={() => void remove(test.id)}
                        className="rounded p-1 hover:text-[var(--error)] disabled:opacity-50"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
