import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Code2, Languages, ListChecks, Loader2, Map as MapIcon, MessagesSquare } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Tab, TabGroup, TabList, TabPanel } from '@/components/ui/Tabs';
import { CandidateLearningTracker } from '@/components/admin/CandidateLearningTracker';
import { CodingOutcome, CodingResultView } from '@/components/learning/CodingResultView';
import { learningService } from '@/services/learning.service';
import { codingTestName } from '@/utils/learning-exam.utils';
import { formatDateTime } from '@/utils/format.utils';
import type { AssignedCodingTest } from '@/types/coding-test.types';
import type { CommAttempt, CommAttemptSummary, CommResult } from '@/types/communication.types';
import type { ProfessorSession } from '@/types/learning.types';
import type { PracticeItemView, PracticeRecordRow } from '@/types/practice.types';

const record = learningService.admin.record;

/**
 * Admin → User Management → candidate profile: everything the candidate did in
 * the Learning module. The first tab is the roadmap; the others list their work,
 * and each row opens to the answers, code or conversation. Read-only.
 */
export function CandidateLearningRecord({ email }: Readonly<{ email: string }>) {
  return (
    <TabGroup defaultTab="roadmap" variant="underline">
      <TabList className="flex-wrap">
        <Tab value="roadmap" icon={<MapIcon size={15} />}>
          Roadmap &amp; progress
        </Tab>
        <Tab value="practice" icon={<ListChecks size={15} />}>
          Practice
        </Tab>
        <Tab value="coding" icon={<Code2 size={15} />}>
          Coding tests
        </Tab>
        <Tab value="interviews" icon={<MessagesSquare size={15} />}>
          AI interview practice
        </Tab>
        <Tab value="english" icon={<Languages size={15} />}>
          Communication
        </Tab>
      </TabList>
      <TabPanel value="roadmap">
        <CandidateLearningTracker email={email} />
      </TabPanel>
      <TabPanel value="practice">
        <PracticeTab email={email} />
      </TabPanel>
      <TabPanel value="coding">
        <CodingTab email={email} />
      </TabPanel>
      <TabPanel value="interviews">
        <InterviewsTab email={email} />
      </TabPanel>
      <TabPanel value="english">
        <CommunicationTab email={email} />
      </TabPanel>
    </TabGroup>
  );
}

// ── Shared pieces ─────────────────────────────────────────────────────────

/** Loads once on mount; shows the spinner, the error with a retry, or the loaded content. */
function Loaded<T>({ load, children }: Readonly<{ load: () => Promise<T>; children: (data: T) => ReactNode }>) {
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
  return <>{children(data)}</>;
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

// ── Practice ──────────────────────────────────────────────────────────────

const PRACTICE_FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: 'MCQ', label: 'MCQ' },
  { key: 'CODING', label: 'Coding' },
  { key: 'WRONG', label: 'Not solved' },
] as const;

function PracticeTab({ email }: Readonly<{ email: string }>) {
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
                            r.kind === 'MCQ' ? 'MCQ' : `Coding, ${count(r.attempts, 'submission')}`,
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

function CodingTab({ email }: Readonly<{ email: string }>) {
  return (
    <Panel>
      <Loaded load={() => learningService.admin.codingTests(email)}>
        {(tests: AssignedCodingTest[]) =>
          tests.length === 0 ? (
            <Empty>No coding tests yet. Assign a weekly or final test from Manage Access.</Empty>
          ) : (
            <ul className="space-y-2">
              {tests.map(({ test, state }) => (
                <OpenRow
                  key={test.id}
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
                  {state === 'SUBMITTED' ? (
                    <CodingResultView load={() => learningService.admin.codingTestResult(test.id)} />
                  ) : (
                    <Empty>The code and score appear here once the candidate submits.</Empty>
                  )}
                </OpenRow>
              ))}
            </ul>
          )
        }
      </Loaded>
    </Panel>
  );
}

// ── AI interview practice ─────────────────────────────────────────────────

function InterviewsTab({ email }: Readonly<{ email: string }>) {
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
                        {full.turns.map((t) => (
                          <div
                            key={t.id}
                            className={`rounded-lg p-3 ${
                              t.role === 'candidate' ? 'border border-[var(--border)]' : 'bg-[var(--surface1)]'
                            }`}
                          >
                            <Text label={t.role === 'candidate' ? 'Candidate' : 'AI interviewer'}>{t.content}</Text>
                          </div>
                        ))}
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

function CommunicationTab({ email }: Readonly<{ email: string }>) {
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
                  <Loaded load={() => record.communicationAttempt(email, a.id)}>
                    {(full: CommAttempt) => (
                      <div className="space-y-3">
                        <Text label="Task">{full.task.prompt}</Text>
                        {full.result ? <CommAnswer result={full.result} /> : <Empty>No result was saved.</Empty>}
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
