import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Headphones,
  Lightbulb,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useSpeechSynthesis } from '@/hooks/useSpeechSynthesis';
import { scoreTone } from '@/utils/comm-score';
import type { CommAttempt, CommQuestion, CommResult, CommSubmit, CommTask } from '@/types/communication.types';

// ── Shared bits ─────────────────────────────────────────────────────────

function countWords(text: string) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function formatTime(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function Card({ title, icon, children }: { title?: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      {title && (
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
          {icon}
          {title}
        </h3>
      )}
      {children}
    </section>
  );
}

function Tips({ tips }: { tips?: string[] }) {
  if (!tips?.length) return null;
  return (
    <div className="rounded-xl border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3 text-sm text-[var(--warning)]">
      <p className="mb-1 flex items-center gap-1.5 font-semibold">
        <Lightbulb size={15} /> Tips
      </p>
      <ul className="list-disc space-y-0.5 pl-5">
        {tips.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

/** Multiple-choice questions; `answers[offset + i]` holds the picked option (-1 = none). */
function Questions({
  questions,
  answers,
  offset = 0,
  onPick,
}: {
  questions: CommQuestion[];
  answers: number[];
  offset?: number;
  onPick: (index: number, option: number) => void;
}) {
  return (
    <ol className="space-y-4">
      {questions.map((q, i) => (
        <li key={i} className="rounded-xl border border-[var(--border)] p-4">
          <p className="mb-3 font-medium text-[var(--text)]">
            {i + 1}. {q.question}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {q.options.map((o, j) => {
              const picked = answers[offset + i] === j;
              return (
                <button
                  key={j}
                  type="button"
                  onClick={() => onPick(offset + i, j)}
                  className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                    picked
                      ? 'border-[var(--primary)] bg-[var(--primary)]/10 font-medium text-[var(--primary)]'
                      : 'border-[var(--border)] hover:border-[var(--primary)]/60'
                  }`}
                >
                  <span className="mr-2 font-semibold">{String.fromCharCode(65 + j)}.</span>
                  {o}
                </button>
              );
            })}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Reads the listening script aloud; the text itself stays hidden until the answers are in. */
function ListeningPlayer({ script }: { script: string }) {
  const { isSpeaking, speak, stop } = useSpeechSynthesis();
  const [rate, setRate] = useState(1);
  const [plays, setPlays] = useState(0);
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => stop, [stop]);

  if (!supported) {
    return (
      <p className="rounded-xl bg-[var(--warning)]/10 p-3 text-sm text-[var(--warning)]">
        Your browser cannot play audio. Use Google Chrome or Microsoft Edge for listening practice.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-gradient-to-r from-emerald-50 to-emerald-50 p-4">
      <button
        type="button"
        onClick={() => {
          if (isSpeaking) return stop();
          setPlays((p) => p + 1);
          speak(script, { rate, lang: 'en-IN' });
        }}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg transition hover:bg-emerald-700"
        aria-label={isSpeaking ? 'Stop audio' : 'Play audio'}
      >
        {isSpeaking ? <Pause size={24} /> : <Play size={24} className="ml-1" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-emerald-900">{isSpeaking ? 'Playing…' : 'Listen carefully'}</p>
        <p className="text-sm text-emerald-800/80">
          Played {plays} time{plays === 1 ? '' : 's'}. Try to answer after one or two listens, like a real call.
        </p>
      </div>
      <div className="flex items-center gap-1 text-sm">
        {[0.8, 1, 1.2].map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRate(r)}
            className={`rounded-full px-3 py-1 ${rate === r ? 'bg-emerald-600 text-white' : 'bg-white text-emerald-800'}`}
          >
            {r}×
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Speaking recorder ───────────────────────────────────────────────────

/* eslint-disable @typescript-eslint/no-explicit-any */
function speechRecognitionCtor(): any {
  if (typeof window === 'undefined') return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

/**
 * Prep countdown, then recording with a live transcript (Web Speech API). Finished
 * phrases accumulate across pauses; the transcript can be corrected or typed by hand.
 */
function SpeakingRecorder({
  prepSeconds = 30,
  speakSeconds = 90,
  transcript,
  onTranscript,
  onDuration,
}: {
  prepSeconds?: number;
  speakSeconds?: number;
  transcript: string;
  onTranscript: (text: string) => void;
  onDuration: (seconds: number) => void;
}) {
  const Ctor = speechRecognitionCtor();
  const [phase, setPhase] = useState<'idle' | 'prep' | 'recording' | 'done'>('idle');
  const [left, setLeft] = useState(prepSeconds);
  const [elapsed, setElapsed] = useState(0);
  const [interim, setInterim] = useState('');
  const recRef = useRef<any>(null);
  const finalRef = useRef('');
  const startedAt = useRef(0);
  const wantRef = useRef(false);

  const stopRecording = useCallback(() => {
    wantRef.current = false;
    recRef.current?.stop();
    setInterim('');
    const seconds = Math.round((Date.now() - startedAt.current) / 1000);
    onDuration(seconds);
    setElapsed(seconds);
    setPhase('done');
  }, [onDuration]);

  const startRecording = useCallback(() => {
    finalRef.current = transcript ? `${transcript.trim()} ` : '';
    startedAt.current = Date.now();
    setElapsed(0);
    setPhase('recording');
    if (!Ctor) return;
    wantRef.current = true;
    const launch = () => {
      const rec = new Ctor();
      rec.lang = 'en-IN';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e: any) => {
        let live = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finalRef.current += `${r[0].transcript.trim()} `;
          else live += r[0].transcript;
        }
        setInterim(live);
        onTranscript(finalRef.current.trimEnd());
      };
      // Chrome ends a session after a silence; restart until the candidate stops.
      rec.onend = () => {
        if (wantRef.current) launch();
      };
      recRef.current = rec;
      try {
        rec.start();
      } catch {
        /* already started */
      }
    };
    launch();
  }, [Ctor, onTranscript, transcript]);

  useEffect(
    () => () => {
      wantRef.current = false;
      recRef.current?.stop();
    },
    [],
  );

  // Countdowns
  useEffect(() => {
    if (phase !== 'prep' && phase !== 'recording') return;
    const t = window.setInterval(() => {
      if (phase === 'prep') {
        setLeft((l) => Math.max(0, l - 0.25));
      } else {
        const s = (Date.now() - startedAt.current) / 1000;
        setElapsed(s);
        if (s >= speakSeconds) stopRecording();
      }
    }, 250);
    return () => clearInterval(t);
  }, [phase, speakSeconds, stopRecording]);

  useEffect(() => {
    if (phase === 'prep' && left <= 0) startRecording();
  }, [phase, left, startRecording]);

  const words = countWords(transcript);
  return (
    <div className="space-y-4">
      {!Ctor && (
        <p className="flex items-start gap-2 rounded-xl bg-[var(--warning)]/10 p-3 text-sm text-[var(--warning)]">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          Voice recording needs Google Chrome or Microsoft Edge. You can still type what you would say below and press
          the timer buttons to measure your pace.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-gradient-to-r from-emerald-50 to-emerald-50 p-4">
        {phase === 'idle' && (
          <>
            <Button onClick={() => setPhase('prep')} leftIcon={<Clock size={16} />} variant="outline">
              Prepare {prepSeconds}s
            </Button>
            <Button onClick={startRecording} leftIcon={<Mic size={16} />}>
              Start speaking
            </Button>
          </>
        )}
        {phase === 'prep' && (
          <>
            <div className="text-3xl font-bold tabular-nums text-emerald-600">{formatTime(left)}</div>
            <p className="flex-1 text-sm text-emerald-900">Think about your points. Recording starts automatically.</p>
            <Button onClick={startRecording} leftIcon={<Mic size={16} />}>
              Start now
            </Button>
          </>
        )}
        {phase === 'recording' && (
          <>
            <span className="relative flex h-4 w-4">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--error)] opacity-75" />
              <span className="relative inline-flex h-4 w-4 rounded-full bg-[var(--error)]" />
            </span>
            <div className="text-3xl font-bold tabular-nums text-[var(--primary)]">
              {formatTime(elapsed)}{' '}
              <span className="text-base font-medium text-[var(--textSecondary)]">/ {formatTime(speakSeconds)}</span>
            </div>
            <div className="h-2 min-w-[8rem] flex-1 overflow-hidden rounded-full bg-[var(--primary)]/10">
              <div
                className="h-full bg-[var(--primary)] transition-all"
                style={{ width: `${Math.min(100, (elapsed / speakSeconds) * 100)}%` }}
              />
            </div>
            <Button onClick={stopRecording} variant="danger" leftIcon={<Square size={16} />}>
              Stop
            </Button>
          </>
        )}
        {phase === 'done' && (
          <>
            <CheckCircle2 className="text-emerald-600" />
            <p className="flex-1 text-sm text-[var(--text)]">
              Recorded {formatTime(elapsed)} · {words} words. Check the transcript, then submit.
            </p>
            <Button
              variant="outline"
              leftIcon={<RotateCcw size={16} />}
              onClick={() => {
                onTranscript('');
                setPhase('idle');
                setLeft(prepSeconds);
              }}
            >
              Record again
            </Button>
          </>
        )}
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium text-[var(--textSecondary)]">
          Your answer (transcript) · {words} words
        </label>
        <textarea
          value={phase === 'recording' && interim ? `${transcript} ${interim}` : transcript}
          onChange={(e) => onTranscript(e.target.value)}
          readOnly={phase === 'recording' && !!Ctor}
          rows={6}
          placeholder={Ctor ? 'Your words appear here as you speak…' : 'Type what you would say…'}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
        />
      </div>
    </div>
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function WritingBox({ task, text, onText }: { task: CommTask; text: string; onText: (t: string) => void }) {
  const words = countWords(text);
  const min = task.minWords ?? 60;
  const max = task.maxWords ?? 200;
  const tone = words < min ? 'text-[var(--warning)]' : words > max ? 'text-[var(--error)]' : 'text-emerald-600';
  return (
    <div>
      <textarea
        value={text}
        onChange={(e) => onText(e.target.value)}
        rows={12}
        placeholder="Write your answer here…"
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 text-[15px] leading-relaxed text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
      />
      <p className={`mt-1 text-right text-sm font-medium ${tone}`}>
        {words} words · aim for {min}–{max}
      </p>
    </div>
  );
}

function PromptBox({ task }: { task: CommTask }) {
  return (
    <div className="space-y-3">
      <p className="whitespace-pre-line rounded-xl bg-[var(--background)] p-4 text-[15px] leading-relaxed text-[var(--text)]">
        {task.prompt}
      </p>
      {!!task.points?.length && (
        <div>
          <p className="mb-1 text-sm font-semibold text-[var(--textSecondary)]">Cover these points</p>
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-[var(--text)]">
            {task.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      <Tips tips={task.tips} />
    </div>
  );
}

// ── Runner ──────────────────────────────────────────────────────────────

const SECTION_LABEL: Record<string, string> = {
  LISTENING: 'Listening',
  READING: 'Reading',
  GRAMMAR: 'Grammar & vocabulary',
  WRITING: 'Writing',
  SPEAKING: 'Speaking',
};

/** Shows an unsubmitted exercise and collects the answer. */
export function ExerciseRunner({
  attempt,
  submitting,
  onSubmit,
}: {
  attempt: CommAttempt;
  submitting: boolean;
  onSubmit: (body: CommSubmit) => void;
}) {
  const task = attempt.task;
  const totalQuestions =
    task.kind === 'EXAM'
      ? (task.sections ?? []).reduce((n, s) => n + (s.questions?.length ?? 0), 0)
      : (task.questions?.length ?? 0);
  const [answers, setAnswers] = useState<number[]>(() => Array(totalQuestions).fill(-1));
  const [text, setText] = useState('');
  const [transcript, setTranscript] = useState('');
  const [duration, setDuration] = useState(0);
  const [step, setStep] = useState(0);
  const openedAt = useRef(Date.now());

  const pick = (i: number, o: number) => setAnswers((a) => a.map((v, k) => (k === i ? o : v)));
  const answered = answers.filter((a) => a >= 0).length;

  const submit = () =>
    onSubmit({
      answers: totalQuestions ? answers : undefined,
      text: text || undefined,
      transcript: transcript || undefined,
      durationSeconds: duration || undefined,
      readingSeconds: task.kind === 'READING' ? Math.round((Date.now() - openedAt.current) / 1000) : undefined,
    });

  const submitBar = (ready: boolean, hint: string) => (
    <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 p-3 shadow-lg backdrop-blur">
      <p className="text-sm text-[var(--textSecondary)]">{hint}</p>
      <Button onClick={submit} disabled={!ready} isLoading={submitting} leftIcon={<Sparkles size={16} />}>
        {submitting ? 'Checking your answer…' : 'Submit for feedback'}
      </Button>
    </div>
  );

  if (task.kind === 'LISTENING' || task.kind === 'READING' || task.kind === 'MCQ') {
    return (
      <div className="space-y-5">
        {task.kind === 'LISTENING' && task.script && (
          <Card title="Audio" icon={<Headphones size={16} />}>
            <ListeningPlayer script={task.script} />
          </Card>
        )}
        {task.kind === 'READING' && (
          <Card title={`Passage · ${task.wordCount ?? countWords(task.passage ?? '')} words`}>
            <article className="whitespace-pre-line text-[15px] leading-7 text-[var(--text)]">{task.passage}</article>
          </Card>
        )}
        <Card title="Questions">
          <Questions questions={task.questions ?? []} answers={answers} onPick={pick} />
        </Card>
        {submitBar(answered > 0, `${answered} of ${totalQuestions} answered`)}
      </div>
    );
  }

  if (task.kind === 'SPEAKING') {
    return (
      <div className="space-y-5">
        <Card title="Your task">
          <PromptBox task={task} />
        </Card>
        <Card title="Speak" icon={<Mic size={16} />}>
          <SpeakingRecorder
            prepSeconds={task.prepSeconds}
            speakSeconds={task.speakSeconds}
            transcript={transcript}
            onTranscript={setTranscript}
            onDuration={setDuration}
          />
        </Card>
        {submitBar(countWords(transcript) >= 15, 'Speak at least 15 words. Feedback covers fluency, grammar and pace.')}
      </div>
    );
  }

  if (task.kind === 'WRITING') {
    return (
      <div className="space-y-5">
        <Card title="Your task">
          <PromptBox task={task} />
        </Card>
        <Card title="Write">
          <WritingBox task={task} text={text} onText={setText} />
        </Card>
        {submitBar(
          countWords(text) >= Math.max(20, Math.floor((task.minWords ?? 60) / 2)),
          'Grammar, tone and structure are checked.',
        )}
      </div>
    );
  }

  // EXAM: one section at a time.
  const sections = task.sections ?? [];
  const offsets = sections.map((_, i) => sections.slice(0, i).reduce((n, s) => n + (s.questions?.length ?? 0), 0));
  const section = sections[step];
  const last = step === sections.length - 1;
  const examReady = answered > 0 && countWords(text) >= 20 && countWords(transcript) >= 15;
  return (
    <div className="space-y-5">
      <ol className="flex flex-wrap gap-2">
        {sections.map((s, i) => (
          <li key={s.type}>
            <button
              type="button"
              onClick={() => setStep(i)}
              className={`rounded-full px-3 py-1.5 text-sm font-medium ${
                i === step
                  ? 'bg-[var(--primary)] text-white'
                  : 'border border-[var(--border)] text-[var(--textSecondary)] hover:border-[var(--primary)]'
              }`}
            >
              {i + 1}. {SECTION_LABEL[s.type] ?? s.type}
            </button>
          </li>
        ))}
      </ol>
      {section && (
        <Card title={`Section ${step + 1} · ${SECTION_LABEL[section.type] ?? section.type}`}>
          <div className="space-y-4">
            {section.type === 'LISTENING' && section.script && <ListeningPlayer script={section.script} />}
            {section.type === 'READING' && (
              <article className="whitespace-pre-line rounded-xl bg-[var(--background)] p-4 text-[15px] leading-7 text-[var(--text)]">
                {section.passage}
              </article>
            )}
            {section.questions && (
              <Questions questions={section.questions} answers={answers} offset={offsets[step]} onPick={pick} />
            )}
            {section.type === 'WRITING' && (
              <>
                <PromptBox task={section} />
                <WritingBox task={section} text={text} onText={setText} />
              </>
            )}
            {section.type === 'SPEAKING' && (
              <>
                <PromptBox task={section} />
                <SpeakingRecorder
                  prepSeconds={section.prepSeconds ?? 20}
                  speakSeconds={section.speakSeconds}
                  transcript={transcript}
                  onTranscript={setTranscript}
                  onDuration={setDuration}
                />
              </>
            )}
          </div>
        </Card>
      )}
      <div className="flex justify-between">
        <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
          Previous section
        </Button>
        {!last && <Button onClick={() => setStep((s) => s + 1)}>Next section</Button>}
      </div>
      {submitBar(
        examReady,
        `${answered}/${totalQuestions} questions · ${countWords(text)} words written · ${countWords(transcript)} words spoken`,
      )}
    </div>
  );
}

// ── Results ─────────────────────────────────────────────────────────────

function ScoreBars({ scores }: { scores: Record<string, number> }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {Object.entries(scores).map(([k, v]) => (
        <div key={k}>
          <div className="mb-1 flex justify-between text-sm">
            <span className="capitalize text-[var(--text)]">{k}</span>
            <span className={`font-semibold ${scoreTone(v)}`}>{v}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--border)]">
            <div
              className={`h-full rounded-full ${v >= 75 ? 'bg-emerald-500' : v >= 50 ? 'bg-[var(--warning)]' : 'bg-[var(--error)]'}`}
              style={{ width: `${v}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function Review({ result }: { result: CommResult }) {
  return (
    <ol className="space-y-3">
      {(result.review ?? []).map((r, i) => (
        <li
          key={i}
          className={`rounded-xl border p-4 ${r.correct ? 'border-emerald-200 bg-emerald-50/50' : 'border-[var(--error)]/40 bg-[var(--error)]/10'}`}
        >
          <p className="mb-2 flex items-start gap-2 font-medium text-[var(--text)]">
            {r.correct ? (
              <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" />
            ) : (
              <XCircle size={18} className="mt-0.5 shrink-0 text-[var(--error)]" />
            )}
            {i + 1}. {r.question}
          </p>
          <p className="pl-7 text-sm">
            {!r.correct && (
              <span className="text-[var(--error)]">
                You chose: {r.selected == null ? 'no answer' : r.options[r.selected]} ·{' '}
              </span>
            )}
            <span className="font-medium text-emerald-700">Answer: {r.options[r.answer]}</span>
          </p>
          {r.explanation && <p className="mt-1 pl-7 text-sm text-[var(--textSecondary)]">{r.explanation}</p>}
        </li>
      ))}
    </ol>
  );
}

function Feedback({ result }: { result: CommResult }) {
  const m = result.metrics;
  return (
    <div className="space-y-5">
      {result.scores && (
        <Card title="Scores">
          <ScoreBars scores={result.scores} />
        </Card>
      )}
      {m && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric label="Words" value={m.words} />
          {m.wpm != null && <Metric label="Words / min" value={m.wpm} hint="Clear speech: 110–150" />}
          {m.fillers != null && (
            <Metric label="Filler words" value={m.fillers} hint={m.fillerWords?.slice(0, 4).join(', ') || 'None'} />
          )}
          {m.seconds != null && <Metric label="Time" value={formatTime(m.seconds)} />}
          {m.minWords != null && <Metric label="Target" value={`${m.minWords}–${m.maxWords}`} hint="words" />}
        </div>
      )}
      <div className="grid gap-5 md:grid-cols-2">
        {!!result.strengths?.length && (
          <Card title="What went well">
            <ul className="space-y-1.5 text-sm text-[var(--text)]">
              {result.strengths.map((s) => (
                <li key={s} className="flex gap-2">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" />
                  {s}
                </li>
              ))}
            </ul>
          </Card>
        )}
        {!!result.improvements?.length && (
          <Card title="Work on this next">
            <ul className="space-y-1.5 text-sm text-[var(--text)]">
              {result.improvements.map((s) => (
                <li key={s} className="flex gap-2">
                  <Lightbulb size={16} className="mt-0.5 shrink-0 text-[var(--warning)]" />
                  {s}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      {!!result.corrections?.length && (
        <Card title="Corrections">
          <ul className="space-y-3">
            {result.corrections.map((c, i) => (
              <li key={i} className="rounded-xl bg-[var(--background)] p-3 text-sm">
                <p className="text-[var(--error)] line-through decoration-[var(--error)]">{c.original}</p>
                <p className="font-medium text-emerald-700">{c.better}</p>
                {c.why && <p className="mt-1 text-[var(--textSecondary)]">{c.why}</p>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {result.improved && (
        <Card title="A stronger version" icon={<Sparkles size={16} />}>
          <p className="whitespace-pre-line text-[15px] leading-relaxed text-[var(--text)]">{result.improved}</p>
        </Card>
      )}
      {(result.transcript || result.text) && (
        <details className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <summary className="cursor-pointer text-sm font-semibold text-[var(--textSecondary)]">Your answer</summary>
          <p className="mt-2 whitespace-pre-line text-sm text-[var(--text)]">{result.transcript || result.text}</p>
        </details>
      )}
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
      <p className="text-xs uppercase tracking-wide text-[var(--textSecondary)]">{label}</p>
      <p className="text-xl font-bold text-[var(--text)]">{value}</p>
      {hint && <p className="truncate text-xs text-[var(--textTertiary)]">{hint}</p>}
    </div>
  );
}

function ResultBody({ result }: { result: CommResult }) {
  return (
    <div className="space-y-5">
      {result.review && (
        <>
          <p className="text-sm text-[var(--textSecondary)]">
            {result.correct} of {result.total} correct
            {result.readingWpm ? ` · reading speed ${result.readingWpm} words/min` : ''}
          </p>
          <Review result={result} />
        </>
      )}
      {result.script && (
        <details className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <summary className="cursor-pointer text-sm font-semibold text-[var(--textSecondary)]">
            Show the audio script
          </summary>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[var(--text)]">{result.script}</p>
        </details>
      )}
      {!result.review && <Feedback result={result} />}
    </div>
  );
}

/** The graded attempt: overall score and CEFR, then per-question review or AI feedback. */
export function ExerciseResult({ attempt }: { attempt: CommAttempt }) {
  const result = attempt.result;
  if (!result) return null;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-5 rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 via-[var(--surface)] to-[var(--surface)] text-[var(--text)] dark:border-[var(--border)] dark:from-emerald-950/30 p-5 shadow-sm">
        <div className="flex h-20 w-20 flex-col items-center justify-center rounded-full bg-[var(--primary)]/10 ring-4 ring-[var(--primary)]/20">
          <span className="text-2xl font-bold">{result.score}</span>
          <span className="text-[10px] uppercase tracking-wide opacity-80">score</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm opacity-80">Your level for this exercise</p>
          <p className="text-2xl font-bold">CEFR {result.cefr ?? attempt.cefr}</p>
          <p className="text-sm opacity-80">
            A1–A2 basic · B1–B2 independent (most job interviews expect B2) · C1–C2 proficient
          </p>
        </div>
      </div>
      {result.sections ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {result.sections.map((s) => (
              <Metric key={s.type} label={SECTION_LABEL[s.type] ?? s.type} value={s.score} />
            ))}
          </div>
          {result.sections.map((s) => (
            <details key={s.type} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <summary className="cursor-pointer font-semibold text-[var(--text)]">
                {SECTION_LABEL[s.type] ?? s.type} · <span className={scoreTone(s.score)}>{s.score}</span>
              </summary>
              <div className="mt-4">
                <ResultBody result={s} />
              </div>
            </details>
          ))}
        </>
      ) : (
        <ResultBody result={result} />
      )}
    </div>
  );
}
