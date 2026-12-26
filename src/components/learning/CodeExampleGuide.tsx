import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  ListOrdered,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { RichText } from '@/components/learning/RichText';
import { CodePlayground } from '@/components/learning/CodePlayground';
import { LivePreview, PreviewFrame, type PreviewLanguage } from '@/components/learning/LivePreview';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { LessonExample } from '@/types/practice.types';

function hashCode(input: string): string {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (Math.imul(31, h) + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(36);
}

function readCachedGuide(key: string): string {
  try {
    return window.sessionStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function writeCachedGuide(key: string, value: string) {
  try {
    if (value.trim()) window.sessionStorage.setItem(key, value);
  } catch {
    /* sessionStorage unavailable */
  }
}

function commentPrefixFor(language: string): string {
  const l = language.toLowerCase();
  if (l === 'python' || l === 'py' || l === 'bash' || l === 'sh' || l === 'yaml' || l === 'yml' || l === 'text') {
    return '#';
  }
  if (l === 'sql') return '--';
  return '//';
}

interface CodeExampleGuideProps {
  example: LessonExample;
  runnable: boolean;
  /** Used to stream a tailored line-by-line walkthrough from the chapter AI tutor. */
  subjectKey?: string;
  topicKey?: string;
  /** Alternative streamer (used by personalized roadmap LessonViewer topics). */
  streamPrompt?: (prompt: string, onToken: (chunk: string) => void) => Promise<unknown>;
  cacheNamespace?: string;
  sectionHeading?: string;
}

/**
 * Shared tutorial code example card used by both My Interview Roadmap and
 * Skill Tutorial:
 * - Line-numbered code display with Copy button
 * - Toggleable "Try it Yourself" / "Close editor" live playground (full-width)
 * - Clean summary Explanation
 * - On-demand streaming "Explain line by line" mentor walkthrough referencing
 *   the exact displayed line numbers + commented code version (using `#` / `//` / `--`)
 */
export function CodeExampleGuide({
  example,
  runnable,
  subjectKey,
  topicKey,
  streamPrompt,
  cacheNamespace,
  sectionHeading,
}: CodeExampleGuideProps) {
  const [trying, setTrying] = useState(false);
  const [copied, setCopied] = useState(false);

  const cacheKey = useMemo(
    () => `rp.lineguide.${cacheNamespace ?? `${subjectKey ?? 'g'}.${topicKey ?? 't'}`}.${hashCode(example.code)}`,
    [cacheNamespace, subjectKey, topicKey, example.code],
  );
  const [guideText, setGuideText] = useState(() => readCachedGuide(cacheKey));
  const [guideOpen, setGuideOpen] = useState(() => Boolean(readCachedGuide(cacheKey)));
  const [guideLoading, setGuideLoading] = useState(false);
  const [guideError, setGuideError] = useState<string | null>(null);

  // HTML and React examples render in the browser (sandboxed); code examples run on the server.
  const preview: PreviewLanguage | null =
    example.language === 'html' || example.language === 'jsx' ? example.language : null;
  const canTry = runnable || preview !== null;
  const canExplainLineByLine = Boolean(streamPrompt || (subjectKey && topicKey));
  const commentPrefix = commentPrefixFor(example.language);

  const lines = useMemo(() => example.code.replace(/\r\n/g, '\n').split('\n'), [example.code]);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(example.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* Clipboard can be blocked; text stays selectable. */
    }
  };

  const explainLineByLine = async () => {
    if (!canExplainLineByLine) return;
    setGuideOpen(true);
    setGuideLoading(true);
    setGuideError(null);
    setGuideText('');

    const numbered = lines.map((line, i) => `${i + 1} | ${line}`).join('\n');
    const context = sectionHeading ? ` for the section "${sectionHeading}"` : '';
    const prompt =
      `Act as a patient, clear coding mentor. Walk through this ${example.language} example${context} ` +
      `deeply and line by line so a beginner understands WHY every single line is written.\n\n` +
      `Code (with line numbers):\n\`\`\`${example.language}\n${numbered}\n\`\`\`\n\n` +
      `Format your answer cleanly using **bold** section titles, bullet/numbered lists, fenced code blocks, and \`inline code\` ` +
      `(do not use # markdown headings for titles):\n` +
      `1. **What this program does**: 2–3 clear plain-English sentences plus a real-world analogy if helpful.\n` +
      `2. **Commented code (with \`${commentPrefix}\` inline explanations)**: Show the complete code again with short, crystal-clear \`${commentPrefix}\` comments explaining every important line right next to or above the code.\n` +
      `3. **Line-by-line guide**: Go through every meaningful line using its exact line number (e.g. **Line 3:** \`...\`). ` +
      `For each line explain: (a) what it does, (b) **why** we write it this way, and (c) what would break or behave differently if we removed/changed it. Group closing braces briefly.\n` +
      `4. **Execution flow & output**: Trace the exact step-by-step order the code executes from start to finish and show the expected output.\n` +
      `5. **Common mistake / interview tip**: One practical pitfall and a follow-up point interviewers ask on this code.`;

    let accumulated = '';
    try {
      const onChunk = (chunk: string) => {
        accumulated += chunk;
        setGuideText(accumulated);
      };
      if (streamPrompt) {
        await streamPrompt(prompt, onChunk);
      } else if (subjectKey && topicKey) {
        await learningService.streamChapterMessage(subjectKey, topicKey, prompt, onChunk);
      }
      writeCachedGuide(cacheKey, accumulated);
    } catch (err) {
      setGuideError(
        err instanceof LearningServiceError
          ? err.message
          : 'Could not generate the line-by-line explanation right now. Please try again.',
      );
    } finally {
      setGuideLoading(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-emerald-50/35 p-4 dark:bg-[var(--surfaceHover)]/60">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-100/80 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
            <Code2 size={13} />
            Example · {example.language}
          </span>
          <span className="text-[11px] font-medium text-[var(--textSecondary)]">
            {lines.length} {lines.length === 1 ? 'line' : 'lines'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void copyCode()}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--textSecondary)] transition hover:text-[var(--text)]"
          >
            {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
            {copied ? 'Copied' : 'Copy'}
          </button>

          {canExplainLineByLine && (
            <button
              type="button"
              disabled={guideLoading}
              onClick={() => {
                if (guideText && !guideLoading) {
                  setGuideOpen((o) => !o);
                } else {
                  void explainLineByLine();
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                guideOpen && guideText
                  ? 'border-emerald-400 bg-emerald-100 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-200'
                  : 'border-emerald-300 bg-[var(--surface)] text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/50'
              }`}
            >
              {guideLoading ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <ListOrdered size={13} />
              )}
              {guideLoading
                ? 'Explaining…'
                : guideText
                  ? guideOpen
                    ? 'Hide Line-by-Line'
                    : 'Show Line-by-Line'
                  : 'Explain line by line'}
            </button>
          )}

          {canTry && (
            <button
              type="button"
              onClick={() => setTrying((t) => !t)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                trying
                  ? 'border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                  : 'bg-[#04AA6D] text-white shadow-sm hover:bg-[#059862]'
              }`}
            >
              {trying ? <X size={13} /> : <Play size={13} />}
              {trying ? 'Close Editor' : 'Try it Yourself'}
            </button>
          )}
        </div>
      </div>

      {/* Line-numbered static code block */}
      <div className="overflow-hidden rounded-xl border border-[var(--border)] border-l-4 border-l-[#04AA6D] bg-[var(--surface)]">
        <div className="scrollbar-thin overflow-x-auto">
          <table className="w-full border-collapse font-mono text-[13px] leading-6">
            <tbody>
              {lines.map((line, idx) => (
                <tr key={idx} className="hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20">
                  <td
                    aria-hidden="true"
                    className="w-10 select-none border-r border-[var(--border)] bg-[var(--background)] px-2.5 text-right text-[11.5px] text-[var(--textSecondary)]/75"
                  >
                    {idx + 1}
                  </td>
                  <td className="whitespace-pre px-4 text-[var(--text)]">{line || ' '}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Output box */}
      {example.output && (
        <div>
          <p className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">
            Output
          </p>
          <pre className="scrollbar-thin overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-xs leading-relaxed text-emerald-800 dark:text-emerald-300">
            {example.output}
          </pre>
        </div>
      )}

      {preview === 'html' && !trying && (
        <div>
          <p className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">
            Result
          </p>
          <PreviewFrame code={example.code} language="html" height={180} />
        </div>
      )}

      {/* Closeable, full-width Try it Yourself editor */}
      {trying &&
        (preview ? (
          <LivePreview initialCode={example.code} language={preview} onClose={() => setTrying(false)} />
        ) : (
          <CodePlayground
            initialCode={example.code}
            language={example.language}
            height="280px"
            onClose={() => setTrying(false)}
          />
        ))}

      {/* Built-in Explanation */}
      {example.explanation && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">
              Explanation
            </span>
            {canExplainLineByLine && !guideText && !guideLoading && (
              <button
                type="button"
                onClick={() => void explainLineByLine()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                <Sparkles size={12} /> Need a line-by-line guide?
              </button>
            )}
          </div>
          <RichText text={example.explanation} className="text-sm leading-relaxed text-[var(--text)]" />
        </div>
      )}

      {/* Streaming Line-by-Line Guided Walkthrough */}
      {guideOpen && (guideLoading || guideText || guideError) && (
        <div className="rounded-xl border border-emerald-200 bg-[var(--surface)] shadow-sm dark:border-emerald-900/70">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-50/70 px-4 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/35">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              {guideLoading ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Sparkles size={13} />
              )}
              Guided Line-by-Line Explanation
            </span>
            <div className="flex items-center gap-2">
              {!guideLoading && (
                <button
                  type="button"
                  onClick={() => void explainLineByLine()}
                  title="Regenerate walkthrough"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-emerald-800 transition hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
                >
                  <RefreshCw size={11} /> Refresh
                </button>
              )}
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--textSecondary)] transition hover:bg-[var(--surfaceHover)] hover:text-[var(--text)]"
              >
                <ChevronUp size={13} /> Hide
              </button>
            </div>
          </div>

          <div className="p-4">
            {guideError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--error)]">
                <span>{guideError}</span>
                <button
                  type="button"
                  onClick={() => void explainLineByLine()}
                  className="rounded-md border border-rose-300 px-2.5 py-1 font-semibold hover:bg-rose-50 dark:border-rose-800 dark:hover:bg-rose-950/40"
                >
                  Retry
                </button>
              </div>
            ) : guideText ? (
              <RichText text={guideText} className="text-[13.5px] leading-7 text-[var(--text)]" />
            ) : (
              <div className="flex items-center gap-2 py-2 text-sm text-[var(--textSecondary)]">
                <Loader2 size={15} className="animate-spin text-emerald-600" />
                Writing a guided explanation for each line (1–{lines.length})…
              </div>
            )}
          </div>
        </div>
      )}

      {!guideOpen && guideText && (
        <button
          type="button"
          onClick={() => setGuideOpen(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-300"
        >
          <ChevronDown size={14} /> Show saved line-by-line explanation
        </button>
      )}
    </div>
  );
}
