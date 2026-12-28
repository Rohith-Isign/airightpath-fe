import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { Bar } from '@/components/practice/PracticeWidgets';
import type { PracticeHub } from '@/types/practice.types';
import type {
  NodeProgressStatus,
  RoadmapCategoryId,
  RoadmapDefinition,
} from './roadmap.types';
import { ROADMAP_CATEGORIES } from './roadmapCatalog';
import { computeRoadmapStats } from './roadmapStorage';

interface DeveloperRoadmapsHubProps {
  roadmaps: RoadmapDefinition[];
  bookmarks: string[];
  nodeStatus: Record<string, Record<string, NodeProgressStatus>>;
  practiceHub?: PracticeHub | null;
  onSelectRoadmap: (roadmapId: string) => void;
  onToggleBookmark: (roadmapId: string) => void;
  onCreateAiRoadmap: (topic: string) => void;
  onOpenTutorial: (subjectKey: string, topicKey?: string) => void;
}

const SECTION_ORDER: RoadmapCategoryId[] = [
  'web',
  'beginners',
  'frameworks',
  'ai-ml',
  'languages',
  'devops',
  'mobile',
  'databases',
  'cs',
  'management',
  'game',
  'design',
  'blockchain',
  'cybersecurity',
  'best-practices',
];

const CATEGORY_LABEL = new Map(ROADMAP_CATEGORIES.map((c) => [c.id, c.label]));

export function DeveloperRoadmapsHub({
  roadmaps,
  bookmarks,
  nodeStatus,
  practiceHub,
  onSelectRoadmap,
  onToggleBookmark,
  onCreateAiRoadmap,
  onOpenTutorial,
}: DeveloperRoadmapsHubProps) {
  const [selectedCategory, setSelectedCategory] = useState<RoadmapCategoryId>('all');
  const [search, setSearch] = useState('');
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Lock the hub card to the remaining viewport height so only the sidebar
  // and cards grid scroll — never the entire browser window.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const fit = () => {
      const top = frame.getBoundingClientRect().top + window.scrollY;
      frame.style.setProperty('--roadmap-hub-top', `${Math.round(top)}px`);
    };
    fit();
    const settled = window.setTimeout(fit, 450);
    window.addEventListener('resize', fit);
    const ro = new ResizeObserver(fit);
    if (frame.parentElement) ro.observe(frame.parentElement);
    return () => {
      window.clearTimeout(settled);
      window.removeEventListener('resize', fit);
      ro.disconnect();
    };
  }, []);

  // Return the cards pane to the top when switching category, search, or Saved.
  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [selectedCategory, onlyBookmarked, search]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: roadmaps.length };
    for (const cat of ROADMAP_CATEGORIES) {
      if (cat.id === 'all') continue;
      counts[cat.id] = roadmaps.filter((r) => r.categories.includes(cat.id)).length;
    }
    return counts;
  }, [roadmaps]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roadmaps.filter((r) => {
      if (onlyBookmarked && !bookmarks.includes(r.id)) return false;
      if (selectedCategory !== 'all' && !r.categories.includes(selectedCategory)) return false;
      if (q) {
        return (
          r.title.toLowerCase().includes(q) ||
          r.subtitle.toLowerCase().includes(q) ||
          r.categories.some((c) => (CATEGORY_LABEL.get(c) ?? '').toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [roadmaps, selectedCategory, search, onlyBookmarked, bookmarks]);

  const groupedSections = useMemo(() => {
    if (selectedCategory !== 'all') {
      const primary = filtered.filter((r) => r.primaryGroup === selectedCategory);
      const secondary = filtered.filter((r) => r.primaryGroup !== selectedCategory);
      const sections: { id: string; title: string; items: RoadmapDefinition[] }[] = [];
      if (primary.length > 0) {
        sections.push({
          id: selectedCategory,
          title: CATEGORY_LABEL.get(selectedCategory) ?? selectedCategory,
          items: primary,
        });
      }
      for (const secId of SECTION_ORDER) {
        if (secId === selectedCategory) continue;
        const items = secondary.filter((r) => r.primaryGroup === secId);
        if (items.length > 0) {
          sections.push({ id: secId, title: CATEGORY_LABEL.get(secId) ?? secId, items });
        }
      }
      return sections;
    }

    const sections: { id: string; title: string; items: RoadmapDefinition[] }[] = [];
    for (const secId of SECTION_ORDER) {
      const items = filtered.filter((r) => r.primaryGroup === secId);
      if (items.length > 0) {
        sections.push({ id: secId, title: CATEGORY_LABEL.get(secId) ?? secId, items });
      }
    }
    return sections;
  }, [filtered, selectedCategory]);

  const handleAiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = aiPrompt.trim();
    if (!cleaned) return;
    onCreateAiRoadmap(cleaned);
    setAiPrompt('');
    setAiModalOpen(false);
  };

  return (
    <div
      ref={frameRef}
      className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-card lg:h-[max(460px,calc(100vh-var(--roadmap-hub-top,140px)-32px))]"
    >
      <div className="grid grid-cols-1 lg:h-full lg:grid-cols-[248px_minmax(0,1fr)]">
        {/* Left Category Sidebar — independently scrollable, never moves the page */}
        <aside className="scrollbar-thin border-b border-[var(--border)] bg-[var(--background)]/40 px-3 py-4 lg:h-full lg:overflow-y-auto lg:border-b-0 lg:border-r lg:py-0">
          {/* Mobile horizontal pills */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden scrollbar-none">
            {ROADMAP_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id && !onlyBookmarked;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setOnlyBookmarked(false);
                    setSelectedCategory(cat.id);
                  }}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-emerald-50 font-bold text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800'
                      : 'text-[var(--textSecondary)] hover:bg-[var(--surface)]'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span className="text-[11px] opacity-65 tabular-nums">{categoryCounts[cat.id] ?? 0}</span>
                </button>
              );
            })}
          </div>

          {/* Desktop vertical list */}
          <nav className="hidden space-y-0.5 pb-5 lg:block" aria-label="Roadmap categories">
            <p className="sticky top-0 z-10 -mx-3 mb-1 bg-[var(--surface)]/95 px-6 pb-2 pt-5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--textSecondary)] backdrop-blur-sm">
              Categories
            </p>
            {ROADMAP_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id && !onlyBookmarked;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setOnlyBookmarked(false);
                    setSelectedCategory(cat.id);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13.5px] transition ${
                    active
                      ? 'bg-emerald-50 font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'font-medium text-slate-600 hover:bg-[var(--surface)] hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200'
                  }`}
                >
                  <span className="truncate">{cat.label}</span>
                  <span
                    className={`ml-2 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                      active
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {categoryCounts[cat.id] ?? 0}
                  </span>
                </button>
              );
            })}

            {bookmarks.length > 0 && (
              <div className="mt-3 border-t border-[var(--border)] pt-3">
                <button
                  type="button"
                  onClick={() => setOnlyBookmarked((v) => !v)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13.5px] transition ${
                    onlyBookmarked
                      ? 'bg-amber-50 font-bold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                      : 'font-medium text-slate-600 hover:bg-[var(--surface)] dark:text-slate-400 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Bookmark size={14} fill={onlyBookmarked ? 'currentColor' : 'none'} /> Saved
                  </span>
                  <span className="text-xs font-semibold tabular-nums">{bookmarks.length}</span>
                </button>
              </div>
            )}
          </nav>
        </aside>

        {/* Main Directory Panel — pinned header, content-only scrolling grid */}
        <div className="min-w-0 lg:flex lg:h-full lg:min-h-0 lg:flex-col">
          {/* Header (pinned on desktop) */}
          <div className="shrink-0 flex flex-col gap-4 border-b border-[var(--border)] bg-gradient-to-br from-[var(--surface)] via-[var(--surface)] to-emerald-50/35 px-6 py-5 dark:to-emerald-950/15 sm:flex-row sm:items-end sm:justify-between sm:px-8">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text)] sm:text-[38px] sm:leading-tight">
                Developer Roadmaps
              </h1>
              <p className="mt-1.5 text-[15px] text-[var(--textSecondary)]">
                Step-by-step paths for every role and skill.
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--textSecondary)]"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search roadmaps"
                aria-label="Search roadmaps"
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-10 pr-8 text-sm text-[var(--text)] placeholder-[var(--textSecondary)] shadow-subtle outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--textSecondary)] hover:text-[var(--text)]"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Sections Grid — scrolls independently */}
          <div
            ref={contentRef}
            className="scrollbar-thin space-y-8 px-6 py-6 pb-24 sm:px-8 lg:min-h-0 lg:flex-1 lg:overflow-y-auto"
          >
            {groupedSections.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--background)]/50 py-14 text-center">
                <p className="text-base font-bold text-[var(--text)]">No matching roadmaps found</p>
                <p className="mt-1 text-sm text-[var(--textSecondary)]">
                  Try another search term or generate a custom roadmap with AI.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAiPrompt(search);
                    setAiModalOpen(true);
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#facc15] px-4 py-2.5 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-[#eab308]"
                >
                  <Sparkles size={15} /> Create "{search || 'Custom'}" roadmap with AI
                </button>
              </div>
            ) : (
              groupedSections.map((section, secIdx) => (
                <section key={section.id} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                      {section.title}
                    </h2>
                    <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                      {section.items.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                    {section.items.map((rm) => {
                      const saved = bookmarks.includes(rm.id);
                      const stats = computeRoadmapStats(rm, nodeStatus[rm.id]);
                      return (
                        <div
                          key={rm.id}
                          className="group relative flex h-full min-h-[64px] items-center justify-between gap-2 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 shadow-subtle transition hover:-translate-y-[1px] hover:border-emerald-400 hover:shadow-card dark:hover:border-emerald-600"
                        >
                          <button
                            type="button"
                            onClick={() => onSelectRoadmap(rm.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <span className="block truncate text-[14px] font-semibold text-[var(--text)] group-hover:text-emerald-700 dark:group-hover:text-emerald-400">
                              {rm.title}
                            </span>
                            {stats.completed > 0 && (
                              <span className="mt-0.5 block text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                {stats.completed}/{stats.total} done ({stats.percent}%)
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleBookmark(rm.id);
                            }}
                            aria-label={saved ? `Remove bookmark for ${rm.title}` : `Bookmark ${rm.title}`}
                            className={`shrink-0 rounded-lg p-1.5 transition ${
                              saved
                                ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                : 'text-slate-300 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300'
                            }`}
                          >
                            <Bookmark size={15} fill={saved ? 'currentColor' : 'none'} />
                          </button>
                          {stats.completed > 0 && (
                            <span
                              aria-hidden
                              className="absolute bottom-0 left-0 h-[3px] bg-emerald-500 transition-all"
                              style={{ width: `${stats.percent}%` }}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Yellow AI CTA Banner */}
                  {secIdx === 0 && (
                    <button
                      type="button"
                      onClick={() => setAiModalOpen(true)}
                      className="group mt-3 flex w-full items-center justify-between gap-3 rounded-xl border border-amber-300/90 bg-gradient-to-r from-[#fef3b8] to-[#fde992] px-4 py-3.5 text-left text-sm shadow-subtle transition hover:border-amber-400 hover:shadow-sm dark:border-amber-600/50 dark:from-amber-950/40 dark:to-amber-900/30"
                    >
                      <span className="flex flex-wrap items-center gap-2 text-slate-900 dark:text-amber-100">
                        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-400/30 text-amber-700 dark:text-amber-300">
                          <Sparkles size={15} />
                        </span>
                        <strong className="font-bold">Not seeing what you need?</strong>
                        <span className="text-slate-700 dark:text-amber-200/80">Create one using AI</span>
                      </span>
                      <ArrowRight size={16} className="shrink-0 text-amber-800 transition group-hover:translate-x-0.5 dark:text-amber-300" />
                    </button>
                  )}
                </section>
              ))
            )}

            {/* Preserved compact RightPath practice strip */}
            {practiceHub && (
              <section className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5">
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-400">
                      <BookOpen size={14} /> Interactive Practice & Tutorials
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[var(--text)]">
                      {practiceHub.stats.solved} of {practiceHub.stats.questions} questions solved ·{' '}
                      {practiceHub.stats.topicsMastered} topics mastered
                    </p>
                    <Bar value={practiceHub.stats.percentSolved} className="mt-2 h-1.5 max-w-md" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {practiceHub.subjects.slice(0, 5).map((s) => (
                      <button
                        key={s.key}
                        type="button"
                        onClick={() => onOpenTutorial(s.key)}
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] shadow-subtle transition hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-400"
                      >
                        {s.title}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>

      {/* Create Roadmap using AI Modal — portaled above Navbar and Sidebar */}
      {aiModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Create roadmap using AI"
          >
            <button
              type="button"
              onClick={() => setAiModalOpen(false)}
              aria-label="Close modal"
              className="absolute inset-0 bg-slate-950/50 backdrop-blur-[3px]"
            />
            <form
              onSubmit={handleAiSubmit}
              className="relative z-10 w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-modal animate-scale-in"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-extrabold text-[var(--text)]">
                    <Sparkles size={18} className="text-amber-500" /> Create a Roadmap with AI
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--textSecondary)]">
                    Enter any role or skill to generate an instant interactive roadmap diagram.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAiModalOpen(false)}
                  className="rounded-lg p-1.5 text-[var(--textSecondary)] hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X size={18} />
                </button>
              </div>

              <input
                type="text"
                autoFocus
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="e.g. Golang Backend, Rust, Site Reliability Engineer"
                className="mt-4 h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 text-sm text-[var(--text)] outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
              />

              <div className="mt-3 flex flex-wrap gap-1.5">
                {['Rust Developer', 'Cloud Architect', 'QA Automation', 'Next.js Full Stack'].map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => setAiPrompt(idea)}
                    className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {idea}
                  </button>
                ))}
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAiModalOpen(false)}
                  className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-semibold text-[var(--textSecondary)] hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!aiPrompt.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#facc15] px-4 py-2 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-[#eab308] disabled:opacity-50"
                >
                  Generate Roadmap <ArrowRight size={15} />
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}
    </div>
  );
}
