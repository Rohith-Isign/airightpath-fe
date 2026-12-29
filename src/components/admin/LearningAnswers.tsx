import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { AssignAgainButton } from '@/components/admin/AssignAgainButton';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { CodingOutcome, CodingResultView } from '@/components/learning/CodingResultView';
import { learningService } from '@/services/learning.service';
import { canAssignAgain, codingTestName } from '@/utils/learning-exam.utils';
import { formatDateTime } from '@/utils/format.utils';
import type { AssignedCodingTest } from '@/types/coding-test.types';
import type { CommAttempt, CommAttemptSummary, CommResult } from '@/types/communication.types';
import type {
  AdminTestAttempt,
  AnswerSheet,
  AnswerSheetView,
  LearningConversation,
  LearningConversationMessage,
  LearningExamKind,
  ProfessorSession,
  TopicNote,
} from '@/types/learning.types';
import type { PracticeItemView, PracticeRecordRow } from '@/types/practice.types';

const record = learningService.admin.record;

/*
 * What a candidate answered in the Learning module, for the admin: lists whose rows open to the questions, answers,
 * code or conversation. Used by the candidate profile and by Learning Status. Read-only.
 */

// ── Shared pieces ─────────────────────────────────────────────────────────

/** Loads once on mount; shows the spinner, the error with a retry, or the loaded content. */
function Loaded<T>({
  load,
  children,
}: Readonly<{ load: () => Promise<T>; children: (data: T, reload: () => void) => ReactNode }>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  const fetchData = useCallback(() => {
    setError(null);
    loadRef
      .current()
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load this.'));
  }, []);
  useEffect(fetchData, [fetchData]);

  if (error) {
    return (
      <div className="space-y-3 py-4">
        <p className="text-sm text-[var(--error)]">{error}</p>
        <Button size="sm" variant="outline" onClick={fetchData}>
          Try again
        </Button>
      </div>
    );
  }
  if (data === null) {
    return (
      <div className="flex justify-center py-6" role="status" aria-label="Loading">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" />
      </div>
    );
  }
  return <>{children(data, fetchData)}</>;
}

/** A list row that opens to show the work itself; the body is only loaded once it is opened. */
function OpenRow({
  title,
  meta,
  right,
  children,
}: Readonly<{ title: string; meta: string; right: ReactNode; children: ReactNode }>) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-xl border border-[var(--border)] bg-[var(--background)]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left"
      >
        <span className="min-w-0 flex-1 basis-60">
          <span className="block break-words text-sm font-semibold text-[var(--text)]">{title}</span>
          <span className="block text-xs text-[var(--textSecondary)]">{meta}</span>
        </span>
        <span className="flex items-center gap-2">
          {right}
          <ChevronDown
            size={16}
            className={`text-[var(--textSecondary)] transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>
      {open && <div className="border-t border-[var(--border)] p-3">{children}</div>}
    </li>
  );
}

function Empty({ children }: Readonly<{ children: ReactNode }>) {
  return <p className="py-4 text-sm text-[var(--textSecondary)]">{children}</p>;
}

function Panel({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <Card>
      <CardContent className="space-y-4 pt-5">{children}</CardContent>
    </Card>
  );
}

function Text({ label, children }: Readonly<{ label: string; children?: string | null }>) {
  if (!children) return null;
  return (
    <div>
      <p className="text-xs font-semibold text-[var(--textSecondary)]">{label}</p>
      <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-[var(--text)]">{children}</p>
    </div>
  );
}

function Options({
  options,
  chosen,
  answer,
}: Readonly<{ options: string[]; chosen?: number | null; answer?: number | null }>) {
  return (
    <ul className="space-y-1.5">
      {options.map((option, i) => {
        const right = i === answer;
        const wrong = i === chosen && !right;
        return (
          <li
            key={i}
            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm text-[var(--text)] ${
              right ? 'border-[var(--success)]' : wrong ? 'border-[var(--error)]' : 'border-[var(--border)]'
            }`}
          >
            <span className="min-w-0 break-words">{option}</span>
            <span className="flex gap-1.5 text-xs font-semibold">
              {i === chosen && <span className="text-[var(--textSecondary)]">Their answer</span>}
              {right && <span className="text-[var(--success)]">Correct answer</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

// ── Tests and answers ─────────────────────────────────────────────────────

const SHEET_KIND: Record<AnswerSheet['kind'], string> = {
  TOPIC: 'Topic test',
  RETEST: 'Re-test',
  FINAL: 'Final test',
  REASSESSMENT: 'Reassessment',
  QUICK: 'Quick questions',
};

export function TestsTab({ email }: Readonly<{ email: string }>) {
  return (
    <Panel>
      <Loaded load={() => record.answers(email)}>
        {(sheets: AnswerSheet[]) =>
          sheets.length === 0 ? (
            <Empty>This candidate has not finished any roadmap test yet.</Empty>
          ) : (
            <ul className="space-y-2">
              {sheets.map((s) => (
                <OpenRow
                  key={`${s.kind}:${s.id}`}
                  title={s.title}
                  meta={[SHEET_KIND[s.kind], s.jobPrefix, s.answeredAt ? formatDateTime(s.answeredAt) : '']
                    .filter(Boolean)
                    .join(' · ')}
                  right={
                    <>
                      <span className="text-sm font-bold tabular-nums text-[var(--text)]">{s.score ?? 0}%</span>
                      {s.passed != null && (
                        <Badge size="sm" variant={s.passed ? 'success' : 'warning'}>
                          {s.passed ? 'Passed' : 'Not passed'}
                        </Badge>
                      )}
                    </>
                  }
                >
                  <Loaded load={() => record.answerSheet(email, s)}>
                    {(view: AnswerSheetView) => <SheetAnswers email={email} view={view} />}
                  </Loaded>
                </OpenRow>
              ))}
            </ul>
          )
        }
      </Loaded>
    </Panel>
  );
}

function SheetAnswers({ email, view }: Readonly<{ email: string; view: AnswerSheetView }>) {
  const { sheet, answersKept, questions, coding, warnings, endReason } = view;
  return (
    <div className="space-y-5">
      <p className="text-xs text-[var(--textSecondary)]">
        {answersKept
          ? `${sheet.correct} of ${sheet.total} questions answered correctly`
          : 'This was taken before answers were saved, so only the questions, correct answers and score are available.'}
      </p>
      {warnings != null && (
        <p
          className={`text-xs font-semibold ${warnings > 0 || endReason ? 'text-[var(--warning)]' : 'text-[var(--success)]'}`}
        >
          Proctored · {count(warnings, 'warning')}
          {endReason ? ` · Submitted automatically: ${endReason}` : ''}
        </p>
      )}
      {questions.map((q, i) => (
        <div key={i} className="space-y-2">
          <Text label={`Question ${i + 1}${q.topic ? ` · ${q.topic}` : ''}`}>{q.prompt}</Text>
          <Options options={q.options} chosen={q.selectedIndex} answer={q.correctIndex} />
          {answersKept && q.selectedIndex == null && (
            <p className="text-xs font-semibold text-[var(--warning)]">Not answered</p>
          )}
          <Text label="Explanation">{q.explanation}</Text>
        </div>
      ))}
      {coding.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-bold text-[var(--text)]">Coding part</p>
          <ul className="space-y-2">
            {coding.map((c) => (
              <OpenRow key={c.itemId} title={c.title} meta="Coding problem" right={null}>
                <Loaded load={() => record.practiceItem(email, c.itemId)}>
                  {(item: PracticeItemView) => <PracticeAnswer item={item} />}
                </Loaded>
              </OpenRow>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ── Notes and AI chats ────────────────────────────────────────────────────

export function NotesTab({ email }: Readonly<{ email: string }>) {
  return (
    <Panel>
      <section className="space-y-2">
        <h3 className="text-sm font-bold text-[var(--text)]">AI tutor and assistant chats</h3>
        <Loaded load={() => record.chats(email)}>
          {(chats: LearningConversation[]) =>
            chats.length === 0 ? (
              <Empty>This candidate has not asked the AI tutor anything yet.</Empty>
            ) : (
              <ul className="space-y-2">
                {chats.map((c) => (
                  <OpenRow
                    key={`${c.topic}:${c.ref}`}
                    title={c.title}
                    meta={`${count(c.questions, 'question')} · last ${formatDateTime(c.lastAt)}`}
                    right={null}
                  >
                    <Loaded load={() => record.chat(email, c)}>
                      {(messages: LearningConversationMessage[]) => (
                        <Conversation
                          turns={messages.map((m) => ({ mine: m.role === 'candidate', text: m.content }))}
                          other="AI tutor"
                        />
                      )}
                    </Loaded>
                  </OpenRow>
                ))}
              </ul>
            )
          }
        </Loaded>
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-bold text-[var(--text)]">Notes</h3>
        <Loaded load={() => record.notes(email)}>
          {(notes: TopicNote[]) =>
            notes.length === 0 ? (
              <Empty>This candidate has not written any notes yet.</Empty>
            ) : (
              <ul className="space-y-2">
                {notes.map((n) => (
                  <OpenRow
                    key={n.topicId}
                    title={n.topicTitle}
                    meta={n.updatedAt ? `updated ${formatDateTime(n.updatedAt)}` : ''}
                    right={null}
                  >
                    <Text label="Note">{n.content}</Text>
                  </OpenRow>
                ))}
              </ul>
            )
          }
        </Loaded>
      </section>
    </Panel>
  );
}

function Conversation({ turns, other }: Readonly<{ turns: { mine: boolean; text: string }[]; other: string }>) {
  return (
    <div className="max-h-[32rem] space-y-3 overflow-y-auto">
      {turns.map((t, i) => (
        <div key={i} className={`rounded-lg p-3 ${t.mine ? 'border border-[var(--border)]' : 'bg-[var(--surface1)]'}`}>
          <Text label={t.mine ? 'Candidate' : other}>{t.text}</Text>
        </div>
      ))}
    </div>
  );
}

// ── Practice ──────────────────────────────────────────────────────────────

const PRACTICE_FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: 'MCQ', label: 'MCQ' },
  { key: 'CODING', label: 'Coding' },
  { key: 'WRONG', label: 'Not solved' },
] as const;

export function PracticeTab({ email }: Readonly<{ email: string }>) {
  const [filter, setFilter] = useState<(typeof PRACTICE_FILTERS)[number]['key']>('ALL');
  return (
    <Panel>
      <Loaded load={() => record.practice(email)}>
        {(rows: PracticeRecordRow[]) => {
          if (rows.length === 0) return <Empty>This candidate has not answered any practice question yet.</Empty>;
          const shown = rows.filter((r) =>
            filter === 'ALL' ? true : filter === 'WRONG' ? r.status !== 'SOLVED' : r.kind === filter,
          );
          const subjects = [...new Set(shown.map((r) => r.subjectKey))];
          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-[var(--text)]">
                  <span className="font-bold tabular-nums">{rows.filter((r) => r.status === 'SOLVED').length}</span> of{' '}
                  <span className="font-bold tabular-nums">{rows.length}</span> tried questions solved
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {PRACTICE_FILTERS.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      aria-pressed={filter === f.key}
                      onClick={() => setFilter(f.key)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                        filter === f.key
                          ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                          : 'border-[var(--border)] text-[var(--textSecondary)] hover:border-[var(--primary)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              {shown.length === 0 && <Empty>Nothing matches this filter.</Empty>}
              {subjects.map((key) => {
                const mine = shown.filter((r) => r.subjectKey === key);
                return (
                  <details key={key} open={subjects.length === 1} className="rounded-xl bg-[var(--surface1)] p-3">
                    <summary className="cursor-pointer text-sm font-bold text-[var(--text)]">
                      {mine[0].subjectTitle}{' '}
                      <span className="text-xs font-normal tabular-nums text-[var(--textSecondary)]">
                        {mine.filter((r) => r.status === 'SOLVED').length} of {mine.length} solved
                      </span>
                    </summary>
                    <ul className="mt-3 space-y-2">
                      {mine.map((r) => (
                        <OpenRow
                          key={r.id}
                          title={r.title}
                          meta={[
                            r.topicTitle,
                            r.kind === 'MCQ'
                              ? r.attempts > 1
                                ? `MCQ, try ${r.attempts}`
                                : 'MCQ'
                              : `Coding, ${count(r.attempts, 'submission')}`,
                            r.solvedAt ? formatDateTime(r.solvedAt) : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                          right={
                            <Badge size="sm" variant={r.status === 'SOLVED' ? 'success' : 'warning'}>
                              {r.kind === 'MCQ'
                                ? r.status === 'SOLVED'
                                  ? 'Correct'
                                  : 'Wrong'
                                : r.status === 'SOLVED'
                                  ? 'Solved'
                                  : 'Not solved'}
                            </Badge>
                          }
                        >
                          <Loaded load={() => record.practiceItem(email, r.id)}>
                            {(item: PracticeItemView) => <PracticeAnswer item={item} />}
                          </Loaded>
                        </OpenRow>
                      ))}
                    </ul>
                  </details>
                );
              })}
            </>
          );
        }}
      </Loaded>
    </Panel>
  );
}

function PracticeAnswer({ item }: Readonly<{ item: PracticeItemView }>) {
  if (item.mcq) {
    return (
      <div className="space-y-3">
        <Text label="Question">{item.mcq.prompt}</Text>
        <Options options={item.mcq.options} chosen={item.mcq.selectedIndex} answer={item.mcq.correctIndex} />
        <Text label="Explanation">{item.mcq.explanation}</Text>
      </div>
    );
  }
  if (!item.coding) return null;
  return (
    <div className="space-y-3">
      <Text label="Problem">{item.coding.statement}</Text>
      {item.coding.lastCode ? (
        <div>
          <p className="text-xs font-semibold text-[var(--textSecondary)]">
            Their latest code{item.coding.lastLanguage ? ` (${item.coding.lastLanguage})` : ''}
          </p>
          <pre className="mt-1 max-h-96 overflow-auto rounded-lg border border-[var(--border)] bg-[var(--surface1)] p-3 font-mono text-xs leading-5 text-[var(--text)]">
            {item.coding.lastCode}
          </pre>
        </div>
      ) : (
        <Empty>No code was saved.</Empty>
      )}
    </div>
  );
}

// ── Coding tests ──────────────────────────────────────────────────────────

const CODING_STATE: Record<Exclude<AssignedCodingTest['state'], 'SUBMITTED'>, string> = {
  SCHEDULED: 'Scheduled',
  OPEN: 'Not started',
  IN_PROGRESS: 'In progress',
  MISSED: 'Missed',
};

function CodingTestRow({
  row,
  all,
  onAssigned,
}: Readonly<{ row: AssignedCodingTest; all: AssignedCodingTest[]; onAssigned: () => void }>) {
  const { test, state } = row;
  return (
    <OpenRow
      title={codingTestName(test)}
      meta={`${test.jobPrefix} · ${
        test.submittedAt
          ? `submitted ${formatDateTime(test.submittedAt)}`
          : `${test.kind === 'PRACTICE' ? 'opened' : 'assigned'} ${formatDateTime(test.createdAt)}`
      }`}
      right={
        state === 'SUBMITTED' ? (
          <>
            <span className="text-sm font-bold tabular-nums text-[var(--text)]">{test.score}%</span>
            <CodingOutcome size="sm" test={test} />
          </>
        ) : (
          <Badge size="sm" variant={state === 'MISSED' ? 'warning' : 'info'}>
            {CODING_STATE[state]}
          </Badge>
        )
      }
    >
      {canAssignAgain(row, all) && (
        <div className="mb-3">
          <AssignAgainButton row={row} onAssigned={onAssigned} />
        </div>
      )}
      {state === 'SUBMITTED' ? (
        <CodingResultView load={() => learningService.admin.codingTestResult(test.id)} />
      ) : (
        <Empty>The code and score appear here once the candidate submits.</Empty>
      )}
    </OpenRow>
  );
}

const CODING_GROUPS = [
  { kind: 'PRACTICE', title: 'Coding practice', none: 'No coding practice taken yet.' },
  {
    kind: 'WEEKLY',
    title: 'Weekly coding tests',
    none: 'No weekly coding test assigned yet. Assign one from Manage Access.',
  },
  {
    kind: 'FINAL',
    title: 'Final coding tests',
    none: 'No final coding test assigned yet. Assign one from Manage Access.',
  },
] as const;

/** One job's coding practice, weekly and final tests, each opening to the questions and the code written. */
export function JobCodingTests({ email, jobPrefix }: Readonly<{ email: string; jobPrefix: string }>) {
  return (
    <Loaded load={() => learningService.admin.codingTests(email)}>
      {(rows: AssignedCodingTest[], reload) => (
        <div className="space-y-5">
          {CODING_GROUPS.map((g) => {
            const mine = rows.filter(
              ({ test }) => test.kind === g.kind && test.jobPrefix.toLowerCase() === jobPrefix.toLowerCase(),
            );
            return (
              <section key={g.kind} className="space-y-2.5">
                <h3 className="text-sm font-bold text-[var(--text)]">
                  {g.title} ({mine.length})
                </h3>
                {mine.length === 0 ? (
                  <p className="text-sm text-[var(--textSecondary)]">{g.none}</p>
                ) : (
                  <ul className="space-y-2">
                    {mine.map((row) => (
                      <CodingTestRow key={row.test.id} row={row} all={rows} onAssigned={reload} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </Loaded>
  );
}

export function CodingTab({ email }: Readonly<{ email: string }>) {
  return (
    <Panel>
      <Loaded load={() => learningService.admin.codingTests(email)}>
        {(tests: AssignedCodingTest[], reload) =>
          tests.length === 0 ? (
            <Empty>No coding tests yet. Assign a weekly or final test from Manage Access.</Empty>
          ) : (
            <ul className="space-y-2">
              {tests.map((row) => (
                <CodingTestRow key={row.test.id} row={row} all={tests} onAssigned={reload} />
              ))}
            </ul>
          )
        }
      </Loaded>
    </Panel>
  );
}

// ── AI interview practice ─────────────────────────────────────────────────

export function InterviewsTab({ email }: Readonly<{ email: string }>) {
  return (
    <Panel>
      <Loaded load={() => record.interviews(email)}>
        {(sessions: ProfessorSession[]) =>
          sessions.length === 0 ? (
            <Empty>This candidate has not practised with the AI interviewer yet.</Empty>
          ) : (
            <ul className="space-y-2">
              {sessions.map((s) => (
                <OpenRow
                  key={s.sessionId}
                  title={s.topicTitle}
                  meta={`${s.skillName}${s.startedAt ? ` · ${formatDateTime(s.startedAt)}` : ''}`}
                  right={
                    <>
                      {s.masteryScore != null && (
                        <span className="text-sm font-bold tabular-nums text-[var(--text)]">{s.masteryScore}%</span>
                      )}
                      <Badge size="sm" variant={s.status === 'COMPLETED' ? 'success' : 'info'}>
                        {s.status === 'COMPLETED' ? 'Finished' : 'In progress'}
                      </Badge>
                    </>
                  }
                >
                  <Loaded load={() => record.interview(email, s.sessionId)}>
                    {(full: ProfessorSession) => (
                      <div className="space-y-3">
                        <Text label="Summary">{full.summary}</Text>
                        <Conversation
                          turns={full.turns.map((t) => ({ mine: t.role === 'candidate', text: t.content }))}
                          other="AI interviewer"
                        />
                      </div>
                    )}
                  </Loaded>
                </OpenRow>
              ))}
            </ul>
          )
        }
      </Loaded>
    </Panel>
  );
}

// ── Communication ─────────────────────────────────────────────────────────

const sentence = (key: string) => key.charAt(0) + key.slice(1).toLowerCase().replace(/_/g, ' ');

export function CommunicationTab({ email }: Readonly<{ email: string }>) {
  return (
    <Panel>
      <Loaded load={() => record.communication(email)}>
        {(attempts: CommAttemptSummary[]) =>
          attempts.length === 0 ? (
            <Empty>This candidate has not finished any communication exercise yet.</Empty>
          ) : (
            <ul className="space-y-2">
              {attempts.map((a) => (
                <OpenRow
                  key={a.id}
                  title={a.title}
                  meta={`${sentence(a.skill)} · ${sentence(a.level)} · ${formatDateTime(a.createdAt)}`}
                  right={
                    a.score != null && (
                      <span className="text-sm font-bold tabular-nums text-[var(--text)]">
                        {a.score}%{a.cefr ? ` · ${a.cefr}` : ''}
                      </span>
                    )
                  }
                >
                  <CommDetail email={email} id={a.id} />
                </OpenRow>
              ))}
            </ul>
          )
        }
      </Loaded>
    </Panel>
  );
}

function CommAnswer({ result }: Readonly<{ result: CommResult }>) {
  return (
    <div className="space-y-3">
      <Text label="What they said">{result.transcript}</Text>
      <Text label="What they wrote">{result.text}</Text>
      {result.review?.map((q, i) => (
        <div key={i} className="space-y-2">
          <Text label={`Question ${i + 1}`}>{q.question}</Text>
          <Options options={q.options} chosen={q.selected} answer={q.answer} />
        </div>
      ))}
      <Text label="Strengths">{result.strengths?.join('\n')}</Text>
      <Text label="To improve">{result.improvements?.join('\n')}</Text>
      {result.sections?.map((s, i) => (
        <section key={i} className="rounded-lg bg-[var(--surface1)] p-3">
          <p className="mb-2 text-sm font-bold text-[var(--text)]">
            {sentence(s.type)} · {s.score}%
          </p>
          <CommAnswer result={s} />
        </section>
      ))}
    </div>
  );
}

function CommDetail({ email, id }: Readonly<{ email: string; id: string }>) {
  return (
    <Loaded load={() => record.communicationAttempt(email, id)}>
      {(full: CommAttempt) => (
        <div className="space-y-3">
          <Text label="Task">{full.task.prompt}</Text>
          {full.result ? <CommAnswer result={full.result} /> : <Empty>No result was saved.</Empty>}
        </div>
      )}
    </Loaded>
  );
}

// ── Exam history row ──────────────────────────────────────────────────────

const EXAM_KIND: Record<LearningExamKind, string> = {
  TOPIC: 'Topic test',
  RETEST: 'Re-test',
  FINAL: 'Final test',
  PRACTICE_MCQ: 'Practice MCQ',
  PRACTICE_CODING: 'Practice coding',
  CODING_TEST: 'Coding test',
  REASSESSMENT: 'Reassessment',
  COMMUNICATION: 'Communication',
};

/** One entry of the tracker's exam history; opens to the questions and what the candidate answered. */
export function ExamRow({ email, exam }: Readonly<{ email: string; exam: AdminTestAttempt }>) {
  return (
    <OpenRow
      title={exam.topicTitle}
      meta={[exam.skillName, EXAM_KIND[exam.kind], exam.submittedAt ? formatDateTime(exam.submittedAt) : '']
        .filter(Boolean)
        .join(' · ')}
      right={
        <>
          <span className="text-sm font-bold tabular-nums text-[var(--text)]">
            {exam.score ?? 0}%{exam.correctCount != null && ` (${exam.correctCount}/${exam.totalQuestions})`}
          </span>
          <Badge size="sm" variant={exam.passed ? 'success' : 'warning'}>
            {exam.passed ? 'Passed' : 'Not passed'}
          </Badge>
        </>
      }
    >
      <ExamAnswers email={email} exam={exam} />
    </OpenRow>
  );
}

/** The history puts a prefix on each id to say where it comes from (LearningTrackingService). */
function ExamAnswers({ email, exam }: Readonly<{ email: string; exam: AdminTestAttempt }>) {
  const id = exam.testId.replace(/^(coding|comm|reassess|hub)-/, '');
  switch (exam.kind) {
    case 'CODING_TEST':
      return <CodingResultView load={() => learningService.admin.codingTestResult(id)} />;
    case 'COMMUNICATION':
      return <CommDetail email={email} id={id} />;
    case 'PRACTICE_MCQ':
    case 'PRACTICE_CODING':
      return <ChapterAnswers email={email} exam={exam} subjectKey={id.split('|')[0]} />;
    default:
      return (
        <Loaded load={() => record.answerSheet(email, { id, kind: exam.kind as AnswerSheet['kind'] })}>
          {(view: AnswerSheetView) => <SheetAnswers email={email} view={view} />}
        </Loaded>
      );
  }
}

/** The questions of one practice chapter the candidate has answered. */
function ChapterAnswers({
  email,
  exam,
  subjectKey,
}: Readonly<{ email: string; exam: AdminTestAttempt; subjectKey: string }>) {
  const kind = exam.kind === 'PRACTICE_CODING' ? 'CODING' : 'MCQ';
  return (
    <Loaded load={() => record.practice(email)}>
      {(rows: PracticeRecordRow[]) => (
        <ol className="space-y-5">
          {rows
            // The exam title is the chapter's title followed by a dash and the kind.
            .filter(
              (r) => r.subjectKey === subjectKey && r.kind === kind && exam.topicTitle.startsWith(`${r.topicTitle} — `),
            )
            .map((r) => (
              <li key={r.id}>
                <Loaded load={() => record.practiceItem(email, r.id)}>
                  {(item: PracticeItemView) => <PracticeAnswer item={item} />}
                </Loaded>
              </li>
            ))}
        </ol>
      )}
    </Loaded>
  );
}
