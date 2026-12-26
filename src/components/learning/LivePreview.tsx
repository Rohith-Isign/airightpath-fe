import { useState } from 'react';
import Editor from '@monaco-editor/react';
import { Play, RotateCcw, X } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';

/** Languages whose examples render in the browser instead of running on the server. */
export type PreviewLanguage = 'html' | 'jsx';

// Pinned versions: React 18 UMD builds and Babel to compile JSX in the preview frame.
const REACT_SCRIPTS = [
  'https://unpkg.com/react@18.3.1/umd/react.development.js',
  'https://unpkg.com/react-dom@18.3.1/umd/react-dom.development.js',
  'https://unpkg.com/@babel/standalone@7.24.7/babel.min.js',
];

/** Shows runtime errors inside the preview instead of a blank frame. */
const ERROR_HANDLER = `<script>window.onerror=function(m){document.body.insertAdjacentHTML('beforeend','<pre style="color:#b91c1c;white-space:pre-wrap;font:12px monospace">'+String(m).replace(/</g,'&lt;')+'</pre>')}</script>`;

/** Code placed inside a <script> must not close it early. */
const safeInScript = (code: string) => code.replace(/<\/script/gi, '<\\/script');

/** The full document rendered in the sandboxed frame. */
function previewDocument(code: string, language: PreviewLanguage): string {
  if (language === 'html') {
    return /<html[\s>]/i.test(code) ? code.replace(/<head>/i, `<head>${ERROR_HANDLER}`) : `${ERROR_HANDLER}${code}`;
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${ERROR_HANDLER}
${REACT_SCRIPTS.map((src) => `<script src="${src}"></script>`).join('\n')}
<style>body{font-family:system-ui,sans-serif;padding:12px}</style></head>
<body><div id="root"></div>
<script type="text/babel" data-presets="react">
${safeInScript(code)}
ReactDOM.createRoot(document.getElementById('root')).render(<App />);
</script></body></html>`;
}

/**
 * The rendered result of an HTML or React example. The frame is sandboxed
 * (scripts only, no same-origin), so example code can never reach the app,
 * its cookies or its storage.
 */
export function PreviewFrame({
  code,
  language,
  height = 220,
}: {
  code: string;
  language: PreviewLanguage;
  height?: number;
}) {
  return (
    <iframe
      title="Result"
      sandbox="allow-scripts allow-modals"
      srcDoc={previewDocument(code, language)}
      className="w-full rounded border border-[var(--border)] bg-white"
      style={{ height }}
    />
  );
}

/**
 * W3Schools-style "Try it Yourself" for HTML/CSS and React: edit on the left,
 * press Run, see the page on the right. Nothing is sent to the server.
 */
export function LivePreview({
  initialCode,
  language,
  onClose,
}: {
  initialCode: string;
  language: PreviewLanguage;
  onClose?: () => void;
}) {
  const { isDark } = useTheme();
  const [code, setCode] = useState(initialCode);
  const [rendered, setRendered] = useState(initialCode);
  const [runs, setRuns] = useState(0);

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5">
        <span className="text-xs font-semibold text-[var(--text)]">
          {language === 'html' ? 'HTML editor' : 'React editor (component named App)'}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCode(initialCode);
              setRendered(initialCode);
              setRuns((r) => r + 1);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-medium text-[var(--textSecondary)] hover:text-[var(--text)]"
          >
            <RotateCcw size={12} /> Reset
          </button>
          <button
            type="button"
            onClick={() => {
              setRendered(code);
              setRuns((r) => r + 1);
            }}
            className="inline-flex items-center gap-1 rounded-md bg-[#04AA6D] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#059862]"
          >
            <Play size={13} /> Run
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close editor"
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--textSecondary)] transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
            >
              <X size={13} /> Close
            </button>
          )}
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2">
        <Editor
          height="340px"
          language={language === 'html' ? 'html' : 'javascript'}
          theme={isDark ? 'vs-dark' : 'light'}
          value={code}
          onChange={(v) => setCode(v ?? '')}
          options={{
            automaticLayout: true,
            minimap: { enabled: false },
            fontSize: 13.5,
            scrollBeyondLastLine: false,
            wordWrap: 'on',
          }}
        />
        <div className="border-t border-[var(--border)] p-2 md:border-l md:border-t-0">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--textSecondary)]">Result</p>
          <PreviewFrame key={runs} code={rendered} language={language} height={310} />
        </div>
      </div>
    </div>
  );
}
