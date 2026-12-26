import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Editor from '@monaco-editor/react';
import {
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Terminal,
  WrapText,
  X,
} from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { LearningServiceError, learningService } from '@/services/learning.service';
import { LANGUAGE_LABEL, MONACO_LANGUAGE, type PlaygroundResult } from '@/types/practice.types';

const GREEN = 'bg-[#04AA6D] hover:bg-[#059862] text-white';

/** Reads a saved draft; storage can be off (private mode), which just means no draft. */
function loadDraft(key: string | undefined) {
  if (!key) return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * A code editor with Run: write a program, give it input, see the real output
 * from the platform's engine. Used by tutorial examples ("Try it yourself") and
 * by lesson exercises. Uses a full-width editor with a clean Input/Output tray
 * underneath so code lines are never cramped or truncated, plus an Expand
 * fullscreen view and an optional Close button when opened inline.
 */
export function CodePlayground({
  initialCode,
  language: initialLanguage,
  languages,
  starter,
  storageKey,
  height = '300px',
  onClose,
}: {
  initialCode: string;
  language: string;
  /** Languages to offer in a picker; omit for a fixed language. */
  languages?: string[];
  /** Starter code when switching to another language. */
  starter?: (language: string) => string;
  storageKey?: string;
  height?: string;
  /** When provided, renders a Close button in the toolbar to collapse the editor. */
  onClose?: () => void;
}) {
  const { isDark } = useTheme();
  const [language, setLanguage] = useState(initialLanguage);
  const draftKey = storageKey ? `${storageKey}.${language}` : undefined;
  const fresh = language === initialLanguage ? initialCode : (starter?.(language) ?? '');
  const [code, setCode] = useState(() => loadDraft(draftKey) ?? fresh);
  const [input, setInput] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PlaygroundResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [wordWrap, setWordWrap] = useState(false);

  // Keep the draft as they type.
  useEffect(() => {
    if (!draftKey) return;
    try {
      if (code === fresh) localStorage.removeItem(draftKey);
      else localStorage.setItem(draftKey, code);
    } catch {
      /* storage off: nothing to keep */
    }
  }, [code, draftKey, fresh]);

  // Escape exits fullscreen and lock body scroll while expanded.
  useEffect(() => {
    if (!expanded) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [expanded]);

  const switchTo = (next: string) => {
    setLanguage(next);
    const key = storageKey ? `${storageKey}.${next}` : undefined;
    setCode(loadDraft(key) ?? (next === initialLanguage ? initialCode : (starter?.(next) ?? '')));
    setResult(null);
    setError(null);
  };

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

  const statusLabel = result ? result.status.replace(/_/g, ' ').toLowerCase() : null;
  const isPass = result?.status === 'PASSED' || result?.status === 'OK' || (result && !result.error);

  const editorPanel = (
    <div
      className={
        expanded
          ? 'fixed inset-4 z-[9999] flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl'
          : 'mt-3 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm'
      }
      role={expanded ? 'dialog' : undefined}
      aria-modal={expanded ? true : undefined}
      aria-label={`${LANGUAGE_LABEL[language] ?? language} code playground`}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5">
        <div className="flex items-center gap-2.5">
          {languages && languages.length > 1 ? (
            <select
              aria-label="Language"
              value={language}
              onChange={(e) => switchTo(e.target.value)}
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text)] outline-none focus:border-[var(--primary)]"
            >
              {languages.map((l) => (
                <option key={l} value={l}>
                  {LANGUAGE_LABEL[l] ?? l}
                </option>
              ))}
            </select>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Terminal size={13} />
              {LANGUAGE_LABEL[language] ?? language} Editor
            </span>
          )}
          <span className="hidden text-[11px] text-[var(--textSecondary)] sm:inline">
            Edit &amp; run live
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWordWrap((w) => !w)}
            title={wordWrap ? 'Disable word wrap' : 'Enable word wrap'}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition ${
              wordWrap
                ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--textSecondary)] hover:text-[var(--text)]'
            }`}
          >
            <WrapText size={13} />
            <span className="hidden sm:inline">Wrap</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCode(fresh);
              setResult(null);
              setError(null);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-medium text-[var(--textSecondary)] transition hover:text-[var(--text)]"
          >
            <RotateCcw size={12} />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            title={expanded ? 'Exit fullscreen' : 'Expand editor'}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-medium text-[var(--textSecondary)] transition hover:text-[var(--text)]"
          >
            {expanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            <span className="hidden sm:inline">{expanded ? 'Shrink' : 'Expand'}</span>
          </button>

          <button
            type="button"
            onClick={run}
            disabled={running || !code.trim()}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${GREEN}`}
          >
            {running ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
            {running ? 'Running…' : 'Run'}
          </button>

          {onClose && (
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onClose();
              }}
              aria-label="Close editor"
              className="ml-0.5 inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--textSecondary)] transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
            >
              <X size={13} />
              Close
            </button>
          )}
        </div>
      </div>

      {/* Full-width Monaco editor (never cramped side-by-side) */}
      <div className={expanded ? 'min-h-0 flex-1' : 'w-full'}>
        <Editor
          height={expanded ? '100%' : height}
          language={MONACO_LANGUAGE[language] ?? 'plaintext'}
          theme={isDark ? 'vs-dark' : 'light'}
          value={code}
          onChange={(v) => setCode(v ?? '')}
          options={{
            automaticLayout: true,
            minimap: { enabled: false },
            fontSize: 13.5,
            lineHeight: 22,
            scrollBeyondLastLine: false,
            wordWrap: wordWrap ? 'on' : 'off',
            padding: { top: 12, bottom: 12 },
            renderLineHighlight: 'line',
            tabSize: 4,
          }}
        />
      </div>

      {/* Clean Input + Output tray underneath */}
      <div className="grid grid-cols-1 border-t border-[var(--border)] bg-[var(--background)] md:grid-cols-[240px_1fr]">
        <div className="border-b border-[var(--border)] p-3 md:border-b-0 md:border-r">
          <label className="mb-1.5 block text-[10.5px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">
            Input (stdin)
          </label>
          <textarea
            aria-label="Input (stdin)"
            rows={expanded ? 5 : 3}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Optional input, e.g. 5"
            className="w-full resize-none rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--primary)]"
          />
        </div>

        <div className="flex flex-col p-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">
              Output Console
            </span>
            {result && statusLabel && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                  isPass
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                    : 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                }`}
              >
                {statusLabel} · {result.durationMs} ms
              </span>
            )}
          </div>
          <pre
            className={`scrollbar-thin overflow-auto rounded-lg border border-[var(--border)] p-3 font-mono text-xs leading-relaxed ${
              expanded ? 'min-h-[120px] max-h-[200px]' : 'min-h-[86px] max-h-[220px]'
            } ${
              error
                ? 'bg-rose-50/70 text-rose-700 dark:bg-rose-950/30 dark:text-rose-300'
                : 'bg-slate-950 text-emerald-300 dark:bg-black/60'
            }`}
          >
            {error
              ? error
              : running
                ? 'Compiling & running your code…'
                : result
                  ? `${result.output || '(no output)'}${result.error ? `\n\nError:\n${result.error}` : ''}`
                  : 'Click "Run" above to execute your code and see the output here.'}
          </pre>
        </div>
      </div>
    </div>
  );

  if (!expanded) return editorPanel;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[9998] bg-slate-950/60 backdrop-blur-[2px]"
        onClick={() => setExpanded(false)}
        aria-hidden="true"
      />
      {editorPanel}
    </>,
    document.body,
  );
}
