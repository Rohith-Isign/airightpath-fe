import { Fragment, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

/**
 * Renders the light markdown the AI tutor, lessons and professor write:
 * paragraphs, bullet / numbered lists, **bold**, `inline code` and ``` fenced
 * code blocks.
 *
 * Built from React elements, never innerHTML, so model output can not inject
 * markup or scripts into the page.
 */
export function RichText({ text, className = '' }: { text: string; className?: string }) {
  const blocks = splitBlocks(text ?? '');
  return (
    <div className={`space-y-3 text-sm leading-relaxed text-[var(--text)] ${className}`}>
      {blocks.map((block, i) =>
        block.kind === 'code' ? (
          <CodeBlock key={i} code={block.content} language={block.language} />
        ) : block.kind === 'list' ? (
          block.ordered ? (
            <ol key={i} className="list-decimal space-y-1 pl-5">
              {block.items.map((item, j) => (
                <li key={j}>{inline(item)}</li>
              ))}
            </ol>
          ) : (
            <ul key={i} className="list-disc space-y-1 pl-5">
              {block.items.map((item, j) => (
                <li key={j}>{inline(item)}</li>
              ))}
            </ul>
          )
        ) : (
          <p key={i} className="whitespace-pre-line">
            {inline(block.content)}
          </p>
        ),
      )}
    </div>
  );
}

/** A code box with a language label and a copy button, like a tutorial site's example box. */
export function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked (permissions, insecure origin); the code stays selectable.
    }
  };
  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border)]">
      <div className="flex items-center justify-between bg-[var(--surfaceHover)] px-3 py-1.5">
        <span className="text-xs font-medium uppercase tracking-wide text-[var(--textSecondary)]">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1 text-xs text-[var(--textSecondary)] hover:text-[var(--text)]"
          aria-label="Copy code"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto bg-[#1e1e1e] p-3 text-[13px] leading-relaxed text-[#d4d4d4]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

type Block =
  | { kind: 'code'; content: string; language?: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'para'; content: string };

function splitBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let para: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushPara = () => {
    if (para.join('').trim()) blocks.push({ kind: 'para', content: para.join('\n').trim() });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push({ kind: 'list', ...list });
    list = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.trim().match(/^```(\w+)?/);
    if (fence) {
      flushPara();
      flushList();
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++]);
      blocks.push({ kind: 'code', content: code.join('\n'), language: fence[1] });
      continue;
    }
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      flushPara();
      const ordered = !!numbered;
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push((bullet ?? numbered)![1]);
      continue;
    }
    if (!line.trim()) {
      flushPara();
      flushList();
      continue;
    }
    flushList();
    para.push(line.replace(/^#{1,6}\s+/, ''));
  }
  flushPara();
  flushList();
  return blocks;
}

/** `code` and **bold** inside a line. */
/** One line of text with `code` and **bold** rendered, for headings and labels. */
export function InlineText({ text }: { text: string }) {
  return <>{inline(text ?? '')}</>;
}

function inline(text: string): ReactNode {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={i}
          className="rounded border border-emerald-200/70 bg-emerald-50/70 px-1 py-px font-mono text-[0.86em] font-medium text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}
