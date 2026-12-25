import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Code2,
  Copy,
  Dumbbell,
  ExternalLink,
  HelpCircle,
  Map as MapIcon,
  NotebookPen,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { BackBar } from '@/components/learning/BackBar';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { CodePlayground } from '@/components/learning/CodePlayground';
import { LANGUAGE_LABEL } from '@/types/practice.types';
import type {
  NodeProgressStatus,
  RoadmapDefinition,
  RoadmapNodeDef,
  RoadmapSectionDef,
  TopicMcqQuestion,
  TopicQuizResult,
} from './roadmap.types';
import { QUIZ_PASS_PERCENT } from './roadmapStorage';
import { resolveSkillDetail } from './skillDetails';
import { getTopicMcqs } from './topicMcqs';
import { TopicMcqQuiz } from './TopicMcqQuiz';

type WorkspaceTab = 'lesson' | 'practice' | 'test' | 'notes';

const STEPS: { tab: WorkspaceTab; title: string; hint: string; icon: typeof BookOpen }[] = [
  { tab: 'lesson', title: 'Learn', hint: 'Read & run examples', icon: BookOpen },
  { tab: 'practice', title: 'Practise', hint: 'MCQs + code editor', icon: Dumbbell },
  { tab: 'test', title: 'Pass the test', hint: '70%+ marks complete', icon: ClipboardCheck },
  { tab: 'notes', title: 'Notes', hint: 'Save key takeaways', icon: NotebookPen },
];

interface RoadmapSectionWorkspaceProps {
  roadmap: RoadmapDefinition;
  section: RoadmapSectionDef;
  activeNodeId: string;
  initialTab?: WorkspaceTab;
  statusMap: Record<string, NodeProgressStatus>;
  quizMap: Record<string, TopicQuizResult>;
  notesMap: Record<string, string>;
  onSelectNode: (nodeId: string, sectionId: string) => void;
  onBackToRoadmap: () => void;
  onQuizSubmit: (nodeId: string, result: TopicQuizResult) => void;
  onSaveNote: (nodeId: string, content: string) => void;
  onOpenTutorial?: (subjectKey: string, topicKey?: string) => void;
  onOpenRoadmap?: (roadmapId: string) => void;
  onAskTutor?: (prompt: string) => void;
}

/** Extracts all unique topics belonging to a roadmap section (sub-topics first, or milestone if standalone). */
export function getSectionNodes(section: RoadmapSectionDef): RoadmapNodeDef[] {
  const list: RoadmapNodeDef[] = [];
  const seen = new Set<string>();
  const add = (node: RoadmapNodeDef) => {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    list.push(node);
  };
  for (const grp of [...(section.leftBranches ?? []), ...(section.rightBranches ?? [])]) {
    if (grp.headerNode) add(grp.headerNode);
    for (const n of grp.nodes) add(n);
  }
  // If a milestone has no branch children, include the milestone itself as the section topic.
  if (list.length === 0) add(section.milestone);
  return list;
}

/**
 * Split-pane learning workspace for any Developer Roadmap section (e.g., clicking
 * "Fundamentals" opens ALL topics inside Fundamentals on the left, and the
 * Learn / Practise / Pass the test / Notes flow on the right — with content-only scrolling).
 */
export function RoadmapSectionWorkspace({
  roadmap,
  section,
  activeNodeId,
  initialTab = 'lesson',
  statusMap,
  quizMap,
  notesMap,
  onSelectNode,
  onBackToRoadmap,
  onQuizSubmit,
  onSaveNote,
  onOpenTutorial,
  onOpenRoadmap,
  onAskTutor,
}: RoadmapSectionWorkspaceProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  const [tab, setTab] = useState<WorkspaceTab>(initialTab);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const sectionNodes = useMemo(() => getSectionNodes(section), [section]);
  const activeIdx = Math.max(0, sectionNodes.findIndex((n) => n.id === activeNodeId));
  const activeNode = sectionNodes[activeIdx] ?? section.milestone;

  const detail = useMemo(
    () =>
      resolveSkillDetail({
        id: activeNode.id,
        title: activeNode.title,
        detailKey: activeNode.detailKey,
        sectionTitle: section.milestone.title,
        roadmapTitle: roadmap.title,
        summary: activeNode.summary,
        subjectKey: activeNode.subjectKey ?? roadmap.subjectKey,
        topicKey: activeNode.topicKey,
        linkedRoadmapId: activeNode.linkedRoadmapId,
      }),
    [activeNode, section.milestone.title, roadmap.title, roadmap.subjectKey],
  );

  const mcqQuestions = useMemo(() => getTopicMcqs(detail), [detail]);
  const activeStatus = statusMap[activeNode.id] ?? 'pending';
  const activeQuiz = quizMap[activeNode.id] ?? null;
  const activePassed = Boolean(activeQuiz?.passed || activeStatus === 'done');

  const sectionDone = sectionNodes.filter((n) => quizMap[n.id]?.passed || statusMap[n.id] === 'done').length;
  const sectionPct = sectionNodes.length ? Math.round((sectionDone * 100) / sectionNodes.length) : 0;

  const prevNode = activeIdx > 0 ? sectionNodes[activeIdx - 1] : null;
  const nextNode = activeIdx < sectionNodes.length - 1 ? sectionNodes[activeIdx + 1] : null;

  const scrollContentToTop = useCallback(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Viewport-fitted split frame so ONLY the right content pane (and sidebar if long) scrolls.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const fit = () => {
      const top = frame.getBoundingClientRect().top + window.scrollY;
      frame.style.setProperty('--ws-frame-top', `${Math.round(top)}px`);
    };
    fit();
    window.addEventListener('resize', fit);
    const ro = new ResizeObserver(fit);
    if (frame.parentElement) ro.observe(frame.parentElement);
    return () => {
      window.removeEventListener('resize', fit);
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    setTab(initialTab);
    setCopiedIdx(null);
    contentRef.current?.scrollTo({ top: 0 });
  }, [activeNode.id, initialTab]);

  const copyCode = async (code: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx((cur) => (cur === idx ? null : cur)), 1800);
    } catch {
      // Ignore clipboard failures gracefully.
    }
  };

  return (
    <div className="space-y-4">
      <BackBar
        label={`Back to ${roadmap.title} roadmap`}
        onBack={onBackToRoadmap}
        trail={[
          { label: roadmap.title, onClick: onBackToRoadmap },
          { label: section.milestone.title },
          { label: activeNode.title },
        ]}
      />

      <div
        ref={frameRef}
        className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm lg:flex lg:h-[max(520px,calc(100vh-var(--ws-frame-top,160px)-20px))] lg:flex-col"
      >
        <div className="grid grid-cols-1 lg:min-h-0 lg:flex-1 lg:grid-cols-[300px_minmax(0,1fr)]">
          {/* Fixed Left Sidebar: ALL topics in this section */}
          <aside className="scrollbar-thin border-b border-[var(--border)] bg-emerald-50/45 dark:bg-[var(--surfaceHover)] lg:h-full lg:overflow-y-auto lg:border-b-0 lg:border-r">
            <div className="sticky top-0 z-10 border-b border-[var(--border)] bg-emerald-50/95 px-4 pb-3 pt-4 backdrop-blur-sm dark:bg-[var(--surfaceHover)]">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-emerald-800 dark:text-emerald-300">
                {section.milestone.title}
              </p>
              <div className="mt-1.5 flex items-center justify-between text-xs text-[var(--textSecondary)]">
                <span className="font-semibold text-[var(--text)] tabular-nums">
                  {sectionDone}/{sectionNodes.length} completed
                </span>
                <span className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {sectionPct}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-emerald-200/70 dark:bg-slate-700">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${sectionPct}%` }}
                />
              </div>
            </div>

            <nav className="space-y-1 p-2.5" aria-label={`${section.milestone.title} topics`}>
              {sectionNodes.map((node, i) => {
                const isActive = node.id === activeNode.id;
                const q = quizMap[node.id];
                const isDone = Boolean(q?.passed || statusMap[node.id] === 'done');
                return (
                  <button
                    key={node.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => onSelectNode(node.id, section.id)}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition ${
                      isActive
                        ? 'bg-[#04AA6D] font-semibold text-white shadow-sm'
                        : 'text-[var(--text)] hover:bg-emerald-100/70 dark:hover:bg-emerald-950/30'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                        isActive
                          ? 'bg-white/25 text-white'
                          : isDone
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700'
                      }`}
                    >
                      {isDone ? <Check size={11} strokeWidth={3} /> : i + 1}
                    </span>
                    <span className="min-w-0 flex-1 text-[13.5px] leading-snug">{node.title}</span>
                    {q && (
                      <span
                        className={`mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : q.passed
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {q.percent}%
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Quick jump to other sections of the same roadmap */}
            {roadmap.sections.length > 1 && (
              <div className="border-t border-[var(--border)] p-3">
                <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--textSecondary)]">
                  All Sections
                </p>
                <div className="space-y-0.5">
                  {roadmap.sections.map((sec) => {
                    const isCurrent = sec.id === section.id;
                    const sNodes = getSectionNodes(sec);
                    const sDone = sNodes.filter((n) => quizMap[n.id]?.passed || statusMap[n.id] === 'done').length;
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => {
                          const first = sNodes[0];
                          if (first) onSelectNode(first.id, sec.id);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                          isCurrent
                            ? 'bg-emerald-100/80 font-bold text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'text-[var(--textSecondary)] hover:bg-emerald-100/50 hover:text-[var(--text)] dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="truncate">{sec.milestone.title}</span>
                        <span className="shrink-0 text-[10px] font-semibold tabular-nums opacity-75">
                          {sDone}/{sNodes.length}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </aside>

          {/* Independently Scrolling Content Pane */}
          <main
            ref={contentRef}
            className="scrollbar-thin min-w-0 px-5 py-6 sm:px-8 lg:h-full lg:overflow-y-auto"
          >
            <article className="mx-auto max-w-4xl space-y-6">
              {/* Aligned Header */}
              <header className="space-y-4 border-b border-[var(--border)] pb-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        {section.milestone.title}
                      </span>
                      {activePassed ? (
                        <Badge variant="success" size="sm">
                          <CheckCircle2 size={11} className="mr-1 inline" /> Completed
                          {activeQuiz ? ` · ${activeQuiz.percent}%` : ''}
                        </Badge>
                      ) : activeQuiz ? (
                        <Badge variant="warning" size="sm">
                          Last score {activeQuiz.percent}% · {QUIZ_PASS_PERCENT}% to pass
                        </Badge>
                      ) : (
                        <Badge variant="info" size="sm">
                          Topic {activeIdx + 1} of {sectionNodes.length}
                        </Badge>
                      )}
                    </div>
                    <h1 className="text-2xl font-bold leading-tight tracking-tight text-[var(--text)] sm:text-3xl">
                      {detail.title}
                    </h1>
                    <p className="text-sm text-[var(--textSecondary)]">{detail.tagline}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!prevNode}
                      leftIcon={<ChevronLeft size={15} />}
                      onClick={() => prevNode && onSelectNode(prevNode.id, section.id)}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!nextNode}
                      rightIcon={<ChevronRight size={15} />}
                      onClick={() => nextNode && onSelectNode(nextNode.id, section.id)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </header>

              {/* 4-Step Learning Tabs */}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                  How to learn this topic
                </p>
                <div role="tablist" aria-label="Steps for this topic" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                  {STEPS.map((step, i) => {
                    const active = tab === step.tab;
                    const done = step.tab === 'test' && activePassed;
                    const hint =
                      step.tab === 'test' && activePassed
                        ? `Passed${activeQuiz ? ` · ${activeQuiz.percent}%` : ''} · retake`
                        : step.tab === 'test' && activeQuiz
                          ? `Last ${activeQuiz.percent}% · 70% pass`
                          : step.hint;
                    return (
                      <button
                        key={step.tab}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setTab(step.tab);
                          scrollContentToTop();
                        }}
                        className={`flex h-full items-center gap-2.5 rounded-xl border px-3 py-3 text-left transition ${
                          active
                            ? 'border-[var(--primary)] bg-[var(--primary)]/5 shadow-sm'
                            : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]/50'
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            done
                              ? 'bg-[var(--primary)] text-white'
                              : active
                                ? 'bg-[var(--primary)]/15 text-[var(--primary)]'
                                : 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]'
                          }`}
                        >
                          {done ? <CheckCircle2 size={15} /> : i + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={`flex items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold leading-tight ${
                              active ? 'text-[var(--primary)]' : 'text-[var(--text)]'
                            }`}
                          >
                            <step.icon size={13} className="shrink-0" />
                            <span className="truncate">{step.tab === 'test' && activePassed ? 'Re-test' : step.title}</span>
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] leading-snug text-[var(--textSecondary)]">
                            {hint}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tab Body */}
              {tab === 'lesson' && (
                <div className="space-y-6">
                  {/* Optional shortcut actions */}
                  {(detail.subjectKey && onOpenTutorial) || (detail.linkedRoadmapId && onOpenRoadmap) || onAskTutor ? (
                    <div className="flex flex-wrap gap-2">
                      {detail.subjectKey && onOpenTutorial && (
                        <button
                          type="button"
                          onClick={() => onOpenTutorial(detail.subjectKey!, detail.topicKey)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                        >
                          <BookOpen size={14} /> Open Full Backend Practice
                        </button>
                      )}
                      {detail.linkedRoadmapId && detail.linkedRoadmapId !== roadmap.id && onOpenRoadmap && (
                        <button
                          type="button"
                          onClick={() => onOpenRoadmap(detail.linkedRoadmapId!)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                        >
                          <MapIcon size={14} /> Open Dedicated Roadmap
                        </button>
                      )}
                      {onAskTutor && (
                        <button
                          type="button"
                          onClick={() => onAskTutor(`Explain ${detail.title} clearly with a practical example.`)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-amber-300 transition hover:bg-slate-800"
                        >
                          <Sparkles size={14} /> Ask AI Tutor
                        </button>
                      )}
                    </div>
                  ) : null}

                  {/* Overview */}
                  <section className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5">
                    <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-400">
                      Overview
                    </h2>
                    <div className="mt-2.5 space-y-2.5">
                      {detail.overview.map((p, i) => (
                        <p key={i} className="text-[14.5px] leading-[1.7] text-[var(--text)]">
                          {p}
                        </p>
                      ))}
                    </div>
                  </section>

                  {/* Core Concepts */}
                  <section className="space-y-3">
                    <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--textSecondary)]">
                      Core Concepts
                    </h2>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {detail.coreConcepts.map((c, idx) => {
                        const isOrphanLast =
                          detail.coreConcepts.length % 2 === 1 && idx === detail.coreConcepts.length - 1;
                        return (
                          <div
                            key={c.title}
                            className={`rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-subtle ${
                              isOrphanLast ? 'sm:col-span-2' : ''
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-[var(--text)]">{c.title}</p>
                                <p className="mt-1 text-[13px] leading-relaxed text-[var(--textSecondary)]">
                                  {c.description}
                                </p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Code / CLI Examples */}
                  {detail.examples && detail.examples.length > 0 && (
                    <section className="space-y-3">
                      <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[var(--textSecondary)]">
                        <Code2 size={14} className="text-emerald-600" /> Essential Commands & Examples
                      </h2>
                      {detail.examples.map((ex, idx) => (
                        <div key={ex.title} className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0b1120]">
                          <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-4 py-2.5">
                            <span className="truncate text-xs font-semibold text-slate-200">{ex.title}</span>
                            <button
                              type="button"
                              onClick={() => void copyCode(ex.code, idx)}
                              className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                            >
                              {copiedIdx === idx ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                              {copiedIdx === idx ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                          <pre className="scrollbar-thin overflow-x-auto p-4 font-mono text-[12.5px] leading-6 text-slate-100">
                            <code>{ex.code}</code>
                          </pre>
                          {ex.explanation && (
                            <p className="border-t border-slate-800/80 bg-slate-900/60 px-4 py-2.5 text-xs text-slate-300">
                              {ex.explanation}
                            </p>
                          )}
                        </div>
                      ))}
                    </section>
                  )}

                  {/* Workflow */}
                  {detail.workflow && detail.workflow.length > 0 && (
                    <section className="space-y-3">
                      <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--textSecondary)]">
                        Recommended Workflow
                      </h2>
                      <ol className="relative space-y-2.5 border-l-2 border-emerald-200 pl-5 dark:border-emerald-900">
                        {detail.workflow.map((w) => (
                          <li
                            key={w.step}
                            className="relative rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
                          >
                            <span
                              aria-hidden
                              className="absolute -left-[27px] top-4 h-3 w-3 rounded-full border-2 border-emerald-600 bg-[var(--surface)]"
                            />
                            <p className="text-sm font-bold text-[var(--text)]">{w.step}</p>
                            <p className="mt-0.5 text-[13px] text-[var(--textSecondary)]">{w.detail}</p>
                          </li>
                        ))}
                      </ol>
                    </section>
                  )}

                  {/* Best Practices & Common Mistakes */}
                  <div className={`grid gap-3.5 ${detail.commonMistakes?.length ? 'sm:grid-cols-2' : ''}`}>
                    <section className="space-y-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/25">
                      <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                        <CheckCircle2 size={14} /> Best Practices
                      </h3>
                      <ul className="space-y-1.5 text-[13px] leading-relaxed text-[var(--text)]">
                        {detail.bestPractices.map((bp, i) => (
                          <li key={i} className="flex gap-2">
                            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                            <span>{bp}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                    {detail.commonMistakes && detail.commonMistakes.length > 0 && (
                      <section className="space-y-2 rounded-2xl border border-amber-200/80 bg-amber-50/60 p-4 dark:border-amber-900/60 dark:bg-amber-950/25">
                        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                          <AlertTriangle size={14} /> Common Mistakes
                        </h3>
                        <ul className="space-y-1.5 text-[13px] leading-relaxed text-[var(--text)]">
                          {detail.commonMistakes.map((m, i) => (
                            <li key={i} className="flex gap-2">
                              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600" />
                              <span>{m}</span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}
                  </div>

                  {/* Interview Questions */}
                  {detail.interviewQuestions.length > 0 && (
                    <section className="space-y-2.5">
                      <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[var(--textSecondary)]">
                        <HelpCircle size={14} className="text-emerald-600" /> Interview Questions
                      </h2>
                      <div className="space-y-2">
                        {detail.interviewQuestions.map((qa, i) => (
                          <details
                            key={i}
                            className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 open:border-emerald-300 dark:open:border-emerald-800"
                          >
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-[var(--text)]">
                              <span>{qa.question}</span>
                              <ChevronDown
                                size={16}
                                className="shrink-0 text-[var(--textSecondary)] transition group-open:rotate-180"
                              />
                            </summary>
                            <p className="mt-3 border-t border-[var(--border)] pt-3 text-[13.5px] leading-relaxed text-[var(--textSecondary)]">
                              {qa.answer}
                            </p>
                          </details>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Free Resources */}
                  <section className="space-y-2.5">
                    <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--textSecondary)]">
                      Free Resources
                    </h2>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {detail.resources.map((res) => (
                        <a
                          key={res.url}
                          href={res.url}
                          target="_blank"
                          rel="noreferrer"
                          className="group flex items-start justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 transition hover:border-emerald-400"
                        >
                          <div className="min-w-0">
                            <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                              {res.type}
                            </span>
                            <p className="mt-0.5 text-sm font-semibold text-[var(--text)] group-hover:text-emerald-700">
                              {res.title}
                            </p>
                          </div>
                          <ExternalLink size={14} className="mt-1 shrink-0 text-[var(--textSecondary)]" />
                        </a>
                      ))}
                    </div>
                  </section>

                  {/* Bottom Step CTA */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-emerald-500/35 bg-gradient-to-r from-emerald-50 to-teal-50/40 p-5 dark:from-emerald-950/35 dark:to-teal-950/20">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        Next Step
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-[var(--text)]">
                        Practise with interactive MCQs & code, then pass the exam ({QUIZ_PASS_PERCENT}%+) to complete this topic.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<Dumbbell size={14} />}
                        onClick={() => {
                          setTab('practice');
                          scrollContentToTop();
                        }}
                      >
                        Practise
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<ClipboardCheck size={14} />}
                        onClick={() => {
                          setTab('test');
                          scrollContentToTop();
                        }}
                      >
                        {activePassed ? 'View Score / Retake' : 'Take MCQ Exam'}
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'practice' && (
                <QuickPracticePanel
                  topicTitle={detail.title}
                  roadmapTitle={roadmap.title}
                  questions={mcqQuestions}
                  onGoToExam={() => {
                    setTab('test');
                    scrollContentToTop();
                  }}
                />
              )}

              {tab === 'test' && (
                <TopicMcqQuiz
                  topicTitle={detail.title}
                  questions={mcqQuestions}
                  previousResult={activeQuiz}
                  onSubmitResult={(res) => {
                    onQuizSubmit(activeNode.id, res);
                    scrollContentToTop();
                  }}
                  onBackToGuide={() => {
                    setTab('lesson');
                    scrollContentToTop();
                  }}
                  onBackToRoadmap={onBackToRoadmap}
                  onNextTopic={nextNode ? () => onSelectNode(nextNode.id, section.id) : undefined}
                  nextTopicTitle={nextNode?.title}
                />
              )}

              {tab === 'notes' && (
                <TopicNotesPanel
                  key={activeNode.id}
                  topicTitle={detail.title}
                  initialValue={notesMap[activeNode.id] ?? ''}
                  onSave={(val) => onSaveNote(activeNode.id, val)}
                />
              )}
            </article>
          </main>
        </div>
      </div>
    </div>
  );
}

/** Practice tab: instant-feedback MCQs + built-in coding playground for technical topics. */
function QuickPracticePanel({
  topicTitle,
  roadmapTitle,
  questions,
  onGoToExam,
}: {
  topicTitle: string;
  roadmapTitle: string;
  questions: TopicMcqQuestion[];
  onGoToExam: () => void;
}) {
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [editorOpen, setEditorOpen] = useState(false);

  const lang = inferPracticeLanguage(`${topicTitle} ${roadmapTitle}`);
  const answered = Object.keys(picked).length;
  const correct = questions.filter((q) => picked[q.id] === q.correctIndex).length;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--text)]">Instant-Feedback Practice</h2>
          <p className="text-xs text-[var(--textSecondary)]">
            Try each question below — feedback shows right away before you take the graded MCQ exam.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 tabular-nums dark:bg-emerald-950/60 dark:text-emerald-300">
            {correct}/{answered} right
          </span>
          <Button size="sm" leftIcon={<Award size={14} />} onClick={onGoToExam}>
            Take Final Exam
          </Button>
        </div>
      </section>

      <div className="space-y-3.5">
        {questions.map((q, idx) => {
          const chosen = picked[q.id];
          const revealed = chosen !== undefined;
          return (
            <div key={q.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-subtle">
              <p className="text-sm font-semibold text-[var(--text)]">
                {idx + 1}. {q.question}
              </p>
              <div className="mt-3 space-y-2">
                {q.options.map((opt, optIdx) => {
                  const isChosen = chosen === optIdx;
                  const isRight = optIdx === q.correctIndex;
                  const style = !revealed
                    ? 'border-[var(--border)] hover:border-emerald-400 hover:bg-emerald-50/40'
                    : isRight
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                      : isChosen
                        ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40'
                        : 'border-[var(--border)] opacity-60';
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      onClick={() => !revealed && setPicked((p) => ({ ...p, [q.id]: optIdx }))}
                      className={`flex w-full items-center gap-2.5 rounded-xl border px-3.5 py-2 text-left text-xs transition ${style}`}
                    >
                      <span className="font-bold text-[var(--textSecondary)]">{String.fromCharCode(65 + optIdx)}.</span>
                      <span className="flex-1 text-[var(--text)]">{opt}</span>
                      {revealed && isRight && <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />}
                      {revealed && isChosen && !isRight && <XCircle size={15} className="text-rose-600 shrink-0" />}
                    </button>
                  );
                })}
              </div>
              {revealed && (
                <p className="mt-2.5 rounded-xl bg-[var(--background)] px-3.5 py-2 text-xs text-[var(--textSecondary)]">
                  <strong className="text-[var(--text)]">Why:</strong> {q.explanation}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {lang && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                <Code2 size={16} className="text-emerald-600" /> Hands-on Code Playground (
                {LANGUAGE_LABEL[lang.language] ?? lang.language})
              </p>
              <p className="mt-0.5 text-xs text-[var(--textSecondary)]">
                Write, run, and experiment with code related to {topicTitle}.
              </p>
            </div>
            <Button size="sm" variant={editorOpen ? 'outline' : 'primary'} onClick={() => setEditorOpen((v) => !v)}>
              {editorOpen ? 'Hide editor' : 'Open code editor'}
            </Button>
          </div>
          {editorOpen && (
            <div className="mt-4">
              <CodePlayground
                initialCode={lang.starter}
                language={lang.language}
                storageKey={`rp.roadmap.code.${topicTitle}`}
                height="280px"
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/** Notes tab: personal takeaways persisted in localStorage per topic. */
function TopicNotesPanel({
  topicTitle,
  initialValue,
  onSave,
}: {
  topicTitle: string;
  initialValue: string;
  onSave: (val: string) => void;
}) {
  const [text, setText] = useState(initialValue);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const handleSave = () => {
    onSave(text);
    setSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  };

  return (
    <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[var(--text)]">Your Notes — {topicTitle}</h2>
          <p className="text-xs text-[var(--textSecondary)]">
            Write key takeaways, commands, or questions to remember before interviews.
          </p>
        </div>
        {savedAt && (
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Saved at {savedAt}</span>
        )}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={10}
        placeholder={`Write your study notes for ${topicTitle}…`}
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 text-sm leading-relaxed text-[var(--text)] outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
      />
      <div className="flex justify-end">
        <Button size="sm" onClick={handleSave}>
          Save Notes
        </Button>
      </div>
    </section>
  );
}

function inferPracticeLanguage(label: string): { language: string; starter: string } | null {
  const s = label.toLowerCase();
  if (s.includes('javascript') || s.includes('react') || s.includes('node') || s.includes('typescript')) {
    return { language: 'javascript', starter: `// Try ${label}\nconsole.log("Hello from RightPath!");\n` };
  }
  if (s.includes('python') || s.includes('django') || s.includes('flask')) {
    return { language: 'python', starter: `# Try ${label}\nprint("Hello from RightPath!")\n` };
  }
  if (s.includes('java') || s.includes('spring')) {
    return {
      language: 'java',
      starter: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from RightPath!");\n    }\n}\n`,
    };
  }
  if (s.includes('c++') || s.includes('cpp')) {
    return {
      language: 'cpp',
      starter: `#include <iostream>\nusing namespace std;\nint main() {\n    cout << "Hello from RightPath!" << endl;\n    return 0;\n}\n`,
    };
  }
  if (s.includes('backend') || s.includes('api')) {
    return { language: 'javascript', starter: `// Practice backend logic\nconst user = { role: "developer", ready: true };\nconsole.log(JSON.stringify(user, null, 2));\n` };
  }
  return null;
}
