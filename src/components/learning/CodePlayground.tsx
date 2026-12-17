import { useEffect, useState } from 'react';
import Editor from '@monaco-editor/react';
import { Loader2, Play, RotateCcw } from 'lucide-react';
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
 * by lesson exercises. With {@code languages}, the candidate can switch language;
 * the starter code for each comes from {@code starter}. With {@code storageKey},
 * what they typed is kept in this browser, so leaving the page loses nothing.
 */
export function CodePlayground({
  initialCode,
  language: initialLanguage,
  languages,
  starter,
  storageKey,
  height = '300px',
}: {
  initialCode: string;
  language: string;
  /** Languages to offer in a picker; omit for a fixed language. */
  languages?: string[];
  /** Starter code when switching to another language. */
  starter?: (language: string) => string;
  storageKey?: string;
  height?: string;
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

  return (
    <div className="mt-4 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--background)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2">
        {languages && languages.length > 1 ? (
          <select
            aria-label="Language"
            value={language}
            onChange={(e) => switchTo(e.target.value)}
            className="rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-sm text-[var(--text)]"
          >
            {languages.map((l) => (
              <option key={l} value={l}>
                {LANGUAGE_LABEL[l] ?? l}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-sm font-medium text-[var(--text)]">{LANGUAGE_LABEL[language] ?? language} editor</span>
        )}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setCode(fresh);
              setResult(null);
              setError(null);
            }}
            className="inline-flex items-center gap-1 text-xs text-[var(--textSecondary)] hover:text-[var(--text)]"
          >
            <RotateCcw size={12} /> Reset
          </button>
          <button
            type="button"
            onClick={run}
            disabled={running || !code.trim()}
            className={`inline-flex items-center gap-1 rounded-md px-4 py-1.5 text-sm font-medium disabled:opacity-60 ${GREEN}`}
          >
            {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Run ❯
          </button>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2">
        <Editor
          height={height}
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
            placeholder="Input for your program (optional), e.g. 5"
            className="border-b border-[var(--border)] bg-[var(--background)] p-3 font-mono text-xs text-[var(--text)] outline-none"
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
