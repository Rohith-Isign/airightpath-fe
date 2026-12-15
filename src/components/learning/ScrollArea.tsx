import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

/**
 * A pane that scrolls on its own on a wide screen, and says so: a soft fade and
 * an arrow button appear at an edge only while there is more to see past it, so
 * nothing below the fold goes unnoticed. Clicking an arrow moves most of a
 * screen. On a narrow screen it is an ordinary block and the page scrolls.
 *
 * `className` sizes the pane (it is a flex column); the scrolling happens inside.
 * The fade takes its colour from `--fade`, so it matches whatever it sits on.
 */
export function ScrollArea({
  children,
  className = '',
  innerClassName = '',
  scrollRef,
  label,
  moreLabel = 'More',
}: {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  /** For a parent that scrolls this pane itself (back to the top on a new chapter). */
  scrollRef?: RefObject<HTMLDivElement>;
  /** Names the pane for screen readers: "Chapters", "Lesson". */
  label: string;
  moreLabel?: string;
}) {
  const own = useRef<HTMLDivElement>(null);
  const ref = scrollRef ?? own;
  const body = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ up: false, down: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const up = el.scrollTop > 8;
      const down = el.scrollTop + el.clientHeight < el.scrollHeight - 8;
      setEdges((e) => (e.up === up && e.down === down ? e : { up, down }));
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    // Content that loads or opens later (a lesson, an expanded level) changes what is below.
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (body.current) ro.observe(body.current);
    return () => {
      el.removeEventListener('scroll', update);
      ro.disconnect();
    };
  }, [ref]);

  const page = (dir: 1 | -1) => {
    const el = ref.current;
    if (el) el.scrollBy({ top: dir * el.clientHeight * 0.8, behavior: 'smooth' });
  };

  return (
    <div className={`relative flex flex-col ${className}`}>
      <div
        ref={ref}
        className={`tutorial-scroll lg:min-h-0 lg:flex-1 lg:overflow-y-auto ${innerClassName}`}
        role="region"
        aria-label={label}
        tabIndex={-1}
      >
        <div ref={body}>{children}</div>
      </div>

      {edges.up && (
        <>
          <div className="scroll-fade-top pointer-events-none absolute inset-x-0 top-0 hidden h-8 lg:block" />
          <button
            type="button"
            onClick={() => page(-1)}
            aria-label={`Scroll ${label.toLowerCase()} up`}
            className="absolute right-3 top-2 hidden h-7 w-7 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--background)] text-[var(--primary)] shadow-sm transition hover:bg-[var(--primary)] hover:text-white lg:flex"
          >
            <ChevronUp size={16} />
          </button>
        </>
      )}
      {edges.down && (
        <>
          <div className="scroll-fade-bottom pointer-events-none absolute inset-x-0 bottom-0 hidden h-12 lg:block" />
          <button
            type="button"
            onClick={() => page(1)}
            aria-label={`Scroll ${label.toLowerCase()} down`}
            className="absolute bottom-2 left-1/2 hidden -translate-x-1/2 items-center gap-1 rounded-full bg-[var(--primary)] px-3 py-1 text-xs font-semibold text-white shadow-md transition hover:opacity-90 lg:flex"
          >
            {moreLabel} <ChevronDown size={14} />
          </button>
        </>
      )}
    </div>
  );
}
