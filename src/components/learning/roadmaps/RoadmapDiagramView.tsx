import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  Download,
  Flag,
  FolderKanban,
  Map as MapIcon,
  Send,
  Share2,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Trophy,
  X,
} from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import type {
  NodeProgressStatus,
  NodeRecommendation,
  RoadmapBranchGroup,
  RoadmapDefinition,
  RoadmapNodeDef,
  TopicQuizResult,
} from './roadmap.types';
import { collectRoadmapNodes, computeRoadmapStats, QUIZ_PASS_PERCENT } from './roadmapStorage';
import { resolveSkillDetail } from './skillDetails';
import { SkillDetailDrawer } from './SkillDetailDrawer';

type DetailTab = 'roadmap' | 'projects' | 'tutor';

interface RoadmapDiagramViewProps {
  roadmap: RoadmapDefinition;
  bookmarked: boolean;
  statusMap: Record<string, NodeProgressStatus>;
  quizMap: Record<string, TopicQuizResult>;
  initialTopicId?: string | null;
  onBack: () => void;
  onToggleBookmark: () => void;
  onSetNodeStatus: (nodeId: string, status: NodeProgressStatus) => void;
  onRecordQuizResult: (nodeId: string, result: TopicQuizResult) => void;
  onOpenRoadmap: (roadmapId: string, topicId?: string | null) => void;
  onOpenTutorial: (subjectKey: string, topicKey?: string) => void;
  onTopicParamChange?: (topicId: string | null) => void;
}

const REC_BADGE_COLOR: Record<NodeRecommendation, string> = {
  recommended: 'bg-[#7c3aed] text-white',
  alternative: 'bg-[#16a34a] text-white',
  optional: 'bg-[#94a3b8] text-white',
  none: 'hidden',
};

function RecommendationBadge({
  recommendation,
  status,
  position = 'left',
}: {
  recommendation?: NodeRecommendation;
  status: NodeProgressStatus;
  position?: 'left' | 'right';
}) {
  const posClass = position === 'right' ? '-right-2.5' : '-left-2.5';
  if (status === 'done') {
    return (
      <span
        className={`absolute ${posClass} top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm ring-2 ring-white dark:ring-slate-900`}
        title="Done"
      >
        <Check size={11} strokeWidth={3} />
      </span>
    );
  }
  if (status === 'learning') {
    return (
      <span
        className={`absolute ${posClass} top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-white shadow-sm ring-2 ring-white dark:ring-slate-900`}
        title="Learning"
      >
        <BookOpen size={10} strokeWidth={2.5} />
      </span>
    );
  }
  if (status === 'skip') {
    return (
      <span
        className={`absolute ${posClass} top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full bg-slate-500 text-white shadow-sm ring-2 ring-white dark:ring-slate-900`}
        title="Skipped"
      >
        <X size={11} strokeWidth={3} />
      </span>
    );
  }
  const rec = recommendation ?? 'none';
  if (rec === 'none') return null;
  return (
    <span
      className={`absolute ${posClass} top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full shadow-sm ring-2 ring-white dark:ring-slate-900 ${REC_BADGE_COLOR[rec]}`}
      title={
        rec === 'recommended'
          ? 'Personal Recommendation'
          : rec === 'alternative'
            ? 'Alternative Option'
            : 'Order not strict'
      }
    >
      <Check size={11} strokeWidth={3} />
    </span>
  );
}

/** Floating Learning | Done | Skip popover above a roadmap node. */
function QuickStatusPill({
  status,
  onSelect,
}: {
  status: NodeProgressStatus;
  onSelect: (next: NodeProgressStatus) => void;
}) {
  return (
    <div
      className="pointer-events-auto absolute -top-9 left-1/2 z-30 flex -translate-x-1/2 items-center divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white shadow-lg dark:divide-slate-700 dark:border-slate-600 dark:bg-slate-900"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => onSelect(status === 'learning' ? 'pending' : 'learning')}
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-l-lg px-2.5 py-1 text-[11px] font-semibold transition ${
          status === 'learning'
            ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
            : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
        }`}
      >
        <BookOpen size={11} /> Learning
      </button>
      <button
        type="button"
        onClick={() => onSelect(status === 'done' ? 'pending' : 'done')}
        className={`inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold transition ${
          status === 'done'
            ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
            : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
        }`}
      >
        <Check size={11} className="text-emerald-600" /> Done
      </button>
      <button
        type="button"
        onClick={() => onSelect(status === 'skip' ? 'pending' : 'skip')}
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-r-lg px-2.5 py-1 text-[11px] font-semibold transition ${
          status === 'skip'
            ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
            : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
        }`}
      >
        <X size={11} /> Skip
      </button>
    </div>
  );
}

function SubNodeButton({
  node,
  status,
  badgePosition,
  isHeader = false,
  dimmed = false,
  onOpen,
  onStatus,
}: {
  node: RoadmapNodeDef;
  status: NodeProgressStatus;
  badgePosition: 'left' | 'right';
  isHeader?: boolean;
  dimmed?: boolean;
  onOpen: () => void;
  onStatus: (next: NodeProgressStatus) => void;
}) {
  const [hovered, setHovered] = useState(false);

  const tone =
    status === 'done'
      ? 'bg-emerald-100 border-emerald-700 text-emerald-950 line-through decoration-emerald-700/60 dark:bg-emerald-950/75 dark:border-emerald-500 dark:text-emerald-100'
      : status === 'skip'
        ? 'bg-slate-100 border-slate-400 text-slate-500 line-through dark:bg-slate-800 dark:border-slate-600 dark:text-slate-400'
        : status === 'learning'
          ? 'bg-amber-200 border-amber-700 text-slate-950 ring-2 ring-amber-400/50 dark:bg-amber-500/30 dark:border-amber-400 dark:text-amber-100'
          : isHeader
            ? 'bg-[#f4c95d] border-slate-900 text-slate-950 hover:bg-[#eebf44]'
            : 'bg-[#ffe9a6] border-slate-900 text-slate-950 hover:bg-[#ffdf7a] dark:bg-[#fde68a]/95 dark:border-slate-950';

  return (
    <div
      className={`relative transition-opacity ${dimmed ? 'opacity-25' : ''}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {hovered && <QuickStatusPill status={status} onSelect={onStatus} />}
      <button
        type="button"
        onClick={onOpen}
        className={`relative w-full rounded-lg border-[1.75px] px-4 py-2.5 text-center text-[13px] font-semibold leading-tight shadow-[0_2px_0_rgba(15,23,42,0.12)] transition duration-150 hover:-translate-y-0.5 hover:shadow-[0_4px_0_rgba(15,23,42,0.12)] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${tone}`}
      >
        <RecommendationBadge recommendation={node.recommendation} status={status} position={badgePosition} />
        {node.title}
      </button>
    </div>
  );
}

function BranchGroupCard({
  group,
  side,
  statusMap,
  filterRec,
  onOpenNode,
  onSetStatus,
}: {
  group: RoadmapBranchGroup;
  side: 'left' | 'right';
  statusMap: Record<string, NodeProgressStatus>;
  filterRec: NodeRecommendation | 'all';
  onOpenNode: (node: RoadmapNodeDef) => void;
  onSetStatus: (nodeId: string, status: NodeProgressStatus) => void;
}) {
  const badgePos: 'left' | 'right' = side === 'left' ? 'left' : 'right';
  const showBorder = Boolean(group.label || group.headerNode || group.columns === 2);

  return (
    <div className="w-full max-w-[285px]">
      {group.label && group.labelPosition === 'top' && (
        <div className="mb-1.5 text-center text-xs font-bold tracking-wide text-slate-600 dark:text-slate-300">
          {group.label}
        </div>
      )}

      {showBorder ? (
        <div className="rounded-xl border-[1.75px] border-slate-800 bg-white/95 p-3 shadow-sm dark:border-slate-500 dark:bg-slate-900/85">
          {group.headerNode && (
            <div className="mb-2.5">
              <SubNodeButton
                node={group.headerNode}
                status={statusMap[group.headerNode.id] ?? 'pending'}
                badgePosition={badgePos}
                isHeader
                dimmed={filterRec !== 'all' && group.headerNode.recommendation !== filterRec}
                onOpen={() => onOpenNode(group.headerNode!)}
                onStatus={(st) => onSetStatus(group.headerNode!.id, st)}
              />
            </div>
          )}
          <div className={`grid gap-2 ${group.columns === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {group.nodes.map((node) => (
              <SubNodeButton
                key={node.id}
                node={node}
                status={statusMap[node.id] ?? 'pending'}
                badgePosition={badgePos}
                dimmed={filterRec !== 'all' && node.recommendation !== filterRec}
                onOpen={() => onOpenNode(node)}
                onStatus={(st) => onSetStatus(node.id, st)}
              />
            ))}
          </div>
          {group.label && group.labelPosition !== 'top' && (
            <p className="mt-2.5 text-center text-xs font-bold tracking-wide text-slate-600 dark:text-slate-300">
              {group.label}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {group.nodes.map((node) => (
            <SubNodeButton
              key={node.id}
              node={node}
              status={statusMap[node.id] ?? 'pending'}
              badgePosition={badgePos}
              dimmed={filterRec !== 'all' && node.recommendation !== filterRec}
              onOpen={() => onOpenNode(node)}
              onStatus={(st) => onSetStatus(node.id, st)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function RoadmapDiagramView({
  roadmap,
  bookmarked,
  statusMap,
  quizMap,
  initialTopicId = null,
  onBack,
  onToggleBookmark,
  onSetNodeStatus,
  onRecordQuizResult,
  onOpenRoadmap,
  onOpenTutorial,
  onTopicParamChange,
}: RoadmapDiagramViewProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<DetailTab>('roadmap');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(initialTopicId);
  const [drawerMode, setDrawerMode] = useState<'guide' | 'quiz'>('guide');
  const [showPersonalize, setShowPersonalize] = useState(false);
  const [filterRec, setFilterRec] = useState<NodeRecommendation | 'all'>('all');
  const [isSticky, setIsSticky] = useState(false);
  const [tutorInput, setTutorInput] = useState('');
  const [floatingInput, setFloatingInput] = useState('');
  const [chatHistory, setChatHistory] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const flatNodes = useMemo(() => collectRoadmapNodes(roadmap), [roadmap]);
  const stats = useMemo(() => computeRoadmapStats(roadmap, statusMap, quizMap), [roadmap, statusMap, quizMap]);

  useEffect(() => {
    setSelectedNodeId(initialTopicId);
  }, [initialTopicId]);

  useEffect(() => {
    setChatHistory([
      {
        role: 'assistant',
        text: `Hi! I'm your AI Tutor for ${roadmap.title}. Ask me about any topic on this roadmap — for example, "What order should I learn this?", "Explain Git branching", or "Give me interview questions".`,
      },
    ]);
    setTab('roadmap');
    setFilterRec('all');
  }, [roadmap.id, roadmap.title]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => setIsSticky(!entry.isIntersecting),
      { threshold: 0 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const openNode = (nodeId: string | null, mode: 'guide' | 'quiz' = 'guide') => {
    setDrawerMode(mode);
    setSelectedNodeId(nodeId);
    onTopicParamChange?.(nodeId);
  };

  /** Enforces passing the topic MCQ exam before marking any topic as Done. */
  const handleStatusRequest = (nodeId: string, nextStatus: NodeProgressStatus) => {
    if (nextStatus === 'done' && !quizMap[nodeId]?.passed) {
      const nodeTitle = flatNodes.find((n) => n.id === nodeId)?.title ?? 'this topic';
      showToast(`Pass the MCQ exam (${QUIZ_PASS_PERCENT}%+) to mark "${nodeTitle}" as completed.`, 'info');
      openNode(nodeId, 'quiz');
      return;
    }
    onSetNodeStatus(nodeId, nextStatus);
  };

  const selectedIndex = selectedNodeId ? flatNodes.findIndex((n) => n.id === selectedNodeId) : -1;
  const selectedMeta = selectedIndex >= 0 ? flatNodes[selectedIndex] : null;
  const selectedDetail = useMemo(() => {
    if (!selectedMeta) return null;
    return resolveSkillDetail({
      id: selectedMeta.id,
      title: selectedMeta.title,
      detailKey: selectedMeta.detailKey,
      sectionTitle: selectedMeta.sectionTitle,
      roadmapTitle: roadmap.title,
      summary: selectedMeta.summary,
      subjectKey: selectedMeta.subjectKey,
      topicKey: selectedMeta.topicKey,
      linkedRoadmapId: selectedMeta.linkedRoadmapId,
    });
  }, [selectedMeta, roadmap.title]);

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('Roadmap link copied to clipboard!', 'success');
    } catch {
      showToast('Could not copy link. Copy the URL from your browser bar.', 'info');
    }
  };

  const handleDownload = () => {
    const lines = [
      `# ${roadmap.title}`,
      '',
      roadmap.subtitle,
      '',
      `Progress: ${stats.completed} of ${stats.total} done (${stats.percent}%)`,
      '',
    ];
    for (const s of roadmap.sections) {
      lines.push(`## ${s.milestone.title}`);
      for (const grp of [...(s.leftBranches ?? []), ...(s.rightBranches ?? [])]) {
        if (grp.headerNode) {
          lines.push(`- [${statusMap[grp.headerNode.id] === 'done' ? 'x' : ' '}] ${grp.headerNode.title}`);
        }
        for (const node of grp.nodes) {
          lines.push(`- [${statusMap[node.id] === 'done' ? 'x' : ' '}] ${node.title}`);
        }
      }
      lines.push('');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${roadmap.id}-roadmap.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Downloaded ${roadmap.title} checklist (.md)`, 'success');
  };

  const answerQuestion = (rawQ: string) => {
    const q = rawQ.trim();
    if (!q) return;
    const lower = q.toLowerCase();
    const matched = flatNodes.find((node) => lower.includes(node.title.toLowerCase()));
    let reply = '';
    if (matched) {
      const detail = resolveSkillDetail({
        id: matched.id,
        title: matched.title,
        detailKey: matched.detailKey,
        sectionTitle: matched.sectionTitle,
        roadmapTitle: roadmap.title,
        summary: matched.summary,
        subjectKey: matched.subjectKey,
        topicKey: matched.topicKey,
        linkedRoadmapId: matched.linkedRoadmapId,
      });
      reply = `${detail.title}: ${detail.overview[0]}\n\nKey concepts to master:\n${detail.coreConcepts
        .slice(0, 3)
        .map((c) => `• ${c.title}: ${c.description}`)
        .join('\n')}\n\nTip: Click "${matched.title}" on the Roadmap tab for commands, examples, and interview Q&As.`;
    } else if (lower.includes('first') || lower.includes('start') || lower.includes('order')) {
      const firstThree = roadmap.sections.slice(0, 3).map((s) => s.milestone.title);
      reply = `Start at the top of the blue spine in this order:\n${firstThree.map((t, i) => `${i + 1}. ${t}`).join('\n')}\n\nFocus on purple-checked (Personal Recommendation) topics first, and mark each one Learning → Done as you build small examples.`;
    } else if (lower.includes('interview')) {
      const sample = flatNodes.slice(0, 4).map((n) => `• Explain how ${n.title} works and a real use case.`);
      reply = `Common ${roadmap.title} interview prompts:\n${sample.join('\n')}\n\nOpen any node on the diagram to expand its dedicated Interview Questions section.`;
    } else {
      reply = `Great question about "${q}" in ${roadmap.title}!\n\nYou are at ${stats.completed} of ${stats.total} done (${stats.percent}%). Focus on the next pending milestone on the diagram, practice with a project from the Projects tab, and click any topic box for full guides, code examples, and interview Q&As.`;
    }

    setChatHistory((prev) => [...prev, { role: 'user', text: q }, { role: 'assistant', text: reply }]);
  };

  const handleTutorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tutorInput.trim()) return;
    answerQuestion(tutorInput);
    setTutorInput('');
  };

  const handleFloatingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!floatingInput.trim()) return;
    answerQuestion(floatingInput);
    setFloatingInput('');
    setTab('tutor');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const milestoneProgress = [
    { label: 'Getting Started', icon: <Sprout size={13} />, reached: stats.percent >= 10 },
    { label: 'Halfway', icon: <Flag size={13} />, reached: stats.percent >= 50 },
    { label: 'Almost There', icon: <Sparkles size={13} />, reached: stats.percent >= 80 },
    { label: 'Complete', icon: <Trophy size={13} />, reached: stats.percent >= 100 },
  ];

  return (
    <div className="relative pb-24">
      {/* Compact sticky progress bar when scrolled — portaled above content so z-index never fights */}
      {isSticky &&
        createPortal(
          <div
            className="fixed right-0 top-14 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)]/95 px-6 py-2.5 shadow-sm backdrop-blur-md"
            style={{ left: 'var(--sidebar-width, 0px)' }}
          >
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onBack}
                className="text-xs font-medium text-[var(--textSecondary)] hover:text-[var(--text)]"
                aria-label="Back to all roadmaps"
              >
                <ArrowLeft size={15} />
              </button>
              <span className="text-sm font-bold text-[var(--text)]">{roadmap.title}</span>
              <div className="hidden sm:flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                {(
                  [
                    { id: 'roadmap', label: 'Roadmap' },
                    { id: 'projects', label: 'Projects' },
                    { id: 'tutor', label: 'AI Tutor' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                      tab === t.id
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${stats.percent}%` }}
                />
              </div>
              <span className="whitespace-nowrap text-xs font-semibold text-[var(--textSecondary)] tabular-nums">
                {stats.completed}/{stats.total} done
              </span>
            </div>
          </div>,
          document.body,
        )}

      {/* Main elevated shell */}
      <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-card">
        {/* Hero Header */}
        <div className="relative border-b border-[var(--border)] bg-gradient-to-br from-[var(--surface)] via-[var(--surface)] to-emerald-50/40 px-6 pt-6 dark:to-emerald-950/15 sm:px-10">
          {/* Action bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBack}
              className="group inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--textSecondary)] shadow-subtle transition hover:border-slate-300 hover:text-[var(--text)]"
            >
              <ArrowLeft size={14} className="transition group-hover:-translate-x-0.5" /> All Roadmaps
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleBookmark}
                aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark roadmap'}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                  bookmarked
                    ? 'border-amber-400 bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--textSecondary)] hover:border-slate-300 hover:text-[var(--text)]'
                }`}
              >
                <Bookmark size={16} fill={bookmarked ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#facc15] px-4 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-[#eab308]"
              >
                <Download size={14} /> Download
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                aria-label="Share roadmap"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-subtle transition hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Share2 size={15} />
              </button>
            </div>
          </div>

          {/* Title & subtitle */}
          <div className="mt-6">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text)] sm:text-[40px] sm:leading-tight">
                {roadmap.title}
              </h1>
              {roadmap.isCustom && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                  AI Generated
                </span>
              )}
            </div>
            <p className="mt-1.5 max-w-2xl text-[15px] text-[var(--textSecondary)]">{roadmap.subtitle}</p>
          </div>

          {/* Tabs + Personalize */}
          <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-6">
              {(
                [
                  { id: 'roadmap', label: 'Roadmap', icon: <MapIcon size={16} /> },
                  { id: 'projects', label: 'Projects', icon: <FolderKanban size={16} /> },
                  { id: 'tutor', label: 'AI Tutor', icon: <Bot size={16} /> },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`-mb-px inline-flex items-center gap-1.5 border-b-[2.5px] pb-3 text-sm font-semibold transition ${
                    tab === t.id
                      ? 'border-emerald-600 text-[var(--text)]'
                      : 'border-transparent text-[var(--textSecondary)] hover:text-[var(--text)]'
                  }`}
                >
                  {t.icon} {t.label}
                </button>
              ))}
            </div>

            <div className="relative pb-2">
              <button
                type="button"
                onClick={() => setShowPersonalize((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-semibold text-[var(--textSecondary)] transition hover:border-[var(--border)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
              >
                <SlidersHorizontal size={14} /> Personalize
                {filterRec !== 'all' && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                )}
              </button>
              {showPersonalize && (
                <div className="absolute right-0 top-10 z-30 w-60 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-floating">
                  <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-bold uppercase tracking-wider text-[var(--textSecondary)]">
                    Highlight Topics
                  </p>
                  {(
                    [
                      { value: 'all', label: 'Show all topics' },
                      { value: 'recommended', label: 'Personal recommendations' },
                      { value: 'alternative', label: 'Alternative options' },
                      { value: 'optional', label: 'Optional / anytime' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setFilterRec(opt.value);
                        setShowPersonalize(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                        filterRec === opt.value
                          ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'text-[var(--text)] hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {filterRec === opt.value && <Check size={13} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sentinel for sticky progress bar */}
        <div ref={sentinelRef} className="h-0 w-full" />

        {/* Tab content */}
        {tab === 'roadmap' && (
          <div className="bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:20px_20px] px-4 py-7 dark:bg-[radial-gradient(#334155_1px,transparent_1px)] sm:px-8 sm:py-9">
            {/* Milestone progress bar card */}
            <div className="mx-auto mb-9 max-w-5xl rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 p-3 shadow-subtle backdrop-blur-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-2.5">
                <span className="text-xs font-bold text-[var(--text)]">Your Progress</span>
                <span className="text-xs font-semibold text-[var(--textSecondary)] tabular-nums">
                  <strong className="text-emerald-600 dark:text-emerald-400">{stats.completed}</strong> of {stats.total} done
                  {stats.learning > 0 && ` · ${stats.learning} learning`}
                  {stats.avgQuizScore != null && ` · Avg score ${stats.avgQuizScore}%`} · {stats.percent}%
                </span>
              </div>
              <div className="mb-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
                  style={{ width: `${stats.percent}%` }}
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {milestoneProgress.map((m) => (
                  <div
                    key={m.label}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                      m.reached
                        ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800'
                        : 'bg-slate-50 text-slate-500 dark:bg-slate-800/70 dark:text-slate-400'
                    }`}
                  >
                    {m.icon}
                    <span className="truncate">{m.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Interactive Diagram Canvas */}
            <div className="relative mx-auto max-w-5xl">
              {/* Top row: Legend | Spine Title | Guidance card */}
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_240px_1fr]">
                <div className="space-y-4">
                  <div className="rounded-xl border-[1.75px] border-slate-800 bg-[var(--surface)] p-4 shadow-sm dark:border-slate-500">
                    <ul className="space-y-2.5 text-[12.5px] font-semibold text-[var(--text)]">
                      <li className="flex items-center gap-2.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7c3aed] text-white shadow-sm">
                          <Check size={11} strokeWidth={3} />
                        </span>
                        Personal Recommendation (Opinion)
                      </li>
                      <li className="flex items-center gap-2.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#16a34a] text-white shadow-sm">
                          <Check size={11} strokeWidth={3} />
                        </span>
                        Alternative Option (Pick this or purple)
                      </li>
                      <li className="flex items-center gap-2.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#94a3b8] text-white shadow-sm">
                          <Check size={11} strokeWidth={3} />
                        </span>
                        Order in Roadmap not strict (Learn anytime)
                      </li>
                    </ul>
                  </div>

                  {roadmap.topNotes?.left && (
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 p-4 text-[13px] leading-relaxed text-[var(--textSecondary)] shadow-subtle">
                      <p>{roadmap.topNotes.left.text}</p>
                    </div>
                  )}
                </div>

                {/* Center spine title */}
                <div className="flex flex-col items-center">
                  <div className="h-7 border-l-[3px] border-dotted border-blue-600" />
                  <span className="my-2 rounded-full border border-blue-200 bg-white px-5 py-1.5 text-lg font-extrabold tracking-tight text-slate-900 shadow-sm dark:border-blue-800 dark:bg-slate-900 dark:text-white">
                    {roadmap.spineTitle ?? roadmap.title}
                  </span>
                  {roadmap.prerequisite && (
                    <>
                      <div className="h-7 w-[3px] bg-blue-600" />
                      <button
                        type="button"
                        onClick={() => {
                          if (roadmap.prerequisite?.linkedRoadmapId) {
                            onOpenRoadmap(roadmap.prerequisite.linkedRoadmapId);
                          } else if (roadmap.prerequisite?.subjectKey) {
                            onOpenTutorial(roadmap.prerequisite.subjectKey);
                          }
                        }}
                        className="w-full max-w-[215px] rounded-lg bg-[#4338ca] px-4 py-2.5 text-center text-xs font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#3730a3]"
                      >
                        {roadmap.prerequisite.label} →
                      </button>
                    </>
                  )}
                  <div className="h-8 w-[3px] bg-blue-600" />
                </div>

                {/* Right callout card */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-emerald-200/80 bg-[var(--surface)]/95 p-4 text-[13px] text-[var(--text)] shadow-subtle dark:border-emerald-900/60">
                    <p className="font-semibold text-[var(--text)]">How to use this roadmap</p>
                    <p className="mt-1 leading-relaxed text-[var(--textSecondary)]">
                      Click any box to open detailed guides, commands, examples, and interview questions. Hover any box to mark it Learning, Done, or Skip.
                    </p>
                  </div>
                  {roadmap.topNotes?.right && (
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 p-4 text-[13px] leading-relaxed text-[var(--textSecondary)] shadow-subtle">
                      <p>{roadmap.topNotes.right.text}</p>
                      {roadmap.topNotes.right.linkedRoadmapId && (
                        <button
                          type="button"
                          onClick={() => onOpenRoadmap(roadmap.topNotes!.right!.linkedRoadmapId!)}
                          className="mt-2.5 inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          {roadmap.topNotes.right.linkLabel ?? 'Open roadmap'} →
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Spine sections */}
              <div className="relative mt-0">
                <div
                  aria-hidden
                  className="pointer-events-none absolute bottom-6 left-1/2 top-0 hidden w-[3px] -translate-x-1/2 rounded-full bg-blue-600 lg:block"
                />

                <div className="space-y-10 lg:space-y-12">
                  {roadmap.sections.map((section, idx) => {
                    const mStatus = statusMap[section.milestone.id] ?? 'pending';
                    const hasLeft = Boolean(section.leftBranches && section.leftBranches.length > 0);
                    const hasRight = Boolean(section.rightBranches && section.rightBranches.length > 0);

                    return (
                      <div
                        key={section.id}
                        className="relative grid grid-cols-1 items-center gap-4 lg:grid-cols-[1fr_240px_1fr] lg:gap-0"
                      >
                        <div className="relative flex flex-col items-center gap-3 lg:items-end lg:pr-10">
                          {hasLeft && (
                            <>
                              <div
                                aria-hidden
                                className="pointer-events-none absolute right-0 top-1/2 hidden w-10 -translate-y-1/2 border-t-[3px] border-dotted border-blue-600 lg:block"
                              />
                              {section.leftBranches!.map((grp) => (
                                <BranchGroupCard
                                  key={grp.id}
                                  group={grp}
                                  side="left"
                                  statusMap={statusMap}
                                  filterRec={filterRec}
                                  onOpenNode={(node) => openNode(node.id)}
                                  onSetStatus={handleStatusRequest}
                                />
                              ))}
                            </>
                          )}
                        </div>

                        <div className="relative z-10 flex flex-col items-center justify-center">
                          <MilestoneButton
                            node={section.milestone}
                            status={mStatus}
                            index={idx + 1}
                            onOpen={() => openNode(section.milestone.id)}
                            onStatus={(st) => handleStatusRequest(section.milestone.id, st)}
                          />
                        </div>

                        <div className="relative flex flex-col items-center gap-3 lg:items-start lg:pl-10">
                          {hasRight && (
                            <>
                              <div
                                aria-hidden
                                className="pointer-events-none absolute left-0 top-1/2 hidden w-10 -translate-y-1/2 border-t-[3px] border-dotted border-blue-600 lg:block"
                              />
                              {section.rightBranches!.map((grp) => (
                                <BranchGroupCard
                                  key={grp.id}
                                  group={grp}
                                  side="right"
                                  statusMap={statusMap}
                                  filterRec={filterRec}
                                  onOpenNode={(node) => openNode(node.id)}
                                  onSetStatus={handleStatusRequest}
                                />
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Finish banner */}
                <div className="mt-12 flex flex-col items-center">
                  <button
                    type="button"
                    onClick={() => setTab('projects')}
                    className="inline-flex items-center gap-2 rounded-full border-2 border-emerald-600 bg-[var(--surface)] px-6 py-2.5 text-sm font-bold text-emerald-700 shadow-sm transition hover:-translate-y-0.5 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                  >
                    <Trophy size={16} /> Keep Building — Explore Projects Tab →
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Projects tab */}
        {tab === 'projects' && (
          <div className="bg-[var(--background)] px-6 py-8 sm:px-10">
            <div className="mx-auto max-w-4xl space-y-5">
              <div>
                <h2 className="text-2xl font-extrabold text-[var(--text)]">{roadmap.title} Projects</h2>
                <p className="mt-1 text-sm text-[var(--textSecondary)]">
                  Hands-on portfolio builds to turn roadmap knowledge into interview-ready proof.
                </p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {(roadmap.projects ?? []).map((proj) => (
                  <div
                    key={proj.id}
                    className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-subtle transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-card"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          proj.difficulty === 'Beginner'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : proj.difficulty === 'Intermediate'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                        }`}
                      >
                        {proj.difficulty}
                      </span>
                      <span className="text-xs font-medium text-[var(--textSecondary)]">{proj.estimatedHours}</span>
                    </div>
                    <h3 className="mt-3 text-lg font-bold text-[var(--text)]">{proj.title}</h3>
                    <p className="mt-1.5 text-sm text-[var(--textSecondary)]">{proj.description}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {proj.skills.map((s) => (
                        <span
                          key={s}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                    <ul className="mt-4 space-y-1.5 border-t border-[var(--border)] pt-3 text-xs text-[var(--text)]">
                      {proj.requirements.map((r) => (
                        <li key={r} className="flex items-start gap-2">
                          <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* AI Tutor tab */}
        {tab === 'tutor' && (
          <div className="bg-[var(--background)] px-6 py-8 sm:px-10">
            <div className="mx-auto max-w-3xl space-y-4">
              <div className="flex flex-wrap gap-2">
                {[
                  'What order should I learn this roadmap?',
                  'Give me interview questions',
                  roadmap.id === 'frontend' ? 'Explain Git branching & merging' : `Explain ${flatNodes[1]?.title ?? roadmap.title}`,
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => answerQuestion(prompt)}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text)] shadow-subtle transition hover:border-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                  >
                    <Sparkles size={12} className="mr-1 inline text-amber-500" />
                    {prompt}
                  </button>
                ))}
              </div>

              <div className="scrollbar-thin min-h-[300px] max-h-[460px] space-y-3 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-subtle">
                {chatHistory.map((msg, i) => (
                  <div
                    key={i}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-slate-900 text-white dark:bg-emerald-600'
                          : 'border border-[var(--border)] bg-[var(--background)] text-[var(--text)]'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleTutorSubmit} className="flex gap-2.5">
                <input
                  type="text"
                  value={tutorInput}
                  onChange={(e) => setTutorInput(e.target.value)}
                  placeholder={`Ask anything about ${roadmap.title}…`}
                  className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm text-[var(--text)] outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-amber-300 shadow-sm transition hover:bg-slate-800 dark:bg-amber-400 dark:text-slate-950"
                >
                  <Send size={15} /> Send
                </button>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* Floating bottom AI Tutor pill — portaled & centered inside the content area */}
      {tab === 'roadmap' &&
        !selectedNodeId &&
        createPortal(
          <form
            onSubmit={handleFloatingSubmit}
            className="fixed bottom-5 z-40 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-2 rounded-full bg-slate-950/95 px-4 py-2.5 text-white shadow-[0_12px_32px_rgba(15,23,42,0.35)] ring-1 ring-white/10 backdrop-blur-md"
            style={{ left: 'calc(50% + var(--sidebar-width, 0px) / 2)' }}
          >
            <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-bold text-[#facc15]">
              <Sparkles size={14} /> AI Tutor
            </span>
            <input
              type="text"
              value={floatingInput}
              onChange={(e) => setFloatingInput(e.target.value)}
              placeholder="Have a question? Type here"
              className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder-slate-400 outline-none"
            />
            {floatingInput.trim() && (
              <button
                type="submit"
                aria-label="Ask AI Tutor"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#facc15] text-slate-950 transition hover:bg-[#eab308]"
              >
                <Send size={13} />
              </button>
            )}
          </form>,
          document.body,
        )}

      {/* Detailed Topic Slide-Over Drawer (portaled above navbar & sidebar) */}
      <SkillDetailDrawer
        detail={selectedDetail}
        roadmapTitle={roadmap.title}
        sectionTitle={selectedMeta?.sectionTitle ?? roadmap.title}
        status={selectedMeta ? (statusMap[selectedMeta.id] ?? 'pending') : 'pending'}
        quizResult={selectedMeta ? (quizMap[selectedMeta.id] ?? null) : null}
        initialMode={drawerMode}
        onStatusChange={(st) => {
          if (selectedMeta) handleStatusRequest(selectedMeta.id, st);
        }}
        onQuizSubmit={(res) => {
          if (!selectedMeta) return;
          onRecordQuizResult(selectedMeta.id, res);
          if (res.passed) {
            showToast(
              `Passed ${selectedMeta.title}! Score: ${res.score}/${res.total} (${res.percent}%) — marked Completed.`,
              'success',
            );
          } else {
            showToast(
              `Score: ${res.score}/${res.total} (${res.percent}%). Need ${QUIZ_PASS_PERCENT}% to complete — review and retake.`,
              'info',
            );
          }
        }}
        onClose={() => openNode(null)}
        onOpenTutorial={onOpenTutorial}
        onOpenRoadmap={(id) => {
          openNode(null);
          onOpenRoadmap(id);
        }}
        onAskTutor={(prompt) => {
          answerQuestion(prompt);
          setTab('tutor');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onPrev={selectedIndex > 0 ? () => openNode(flatNodes[selectedIndex - 1].id) : undefined}
        prevTitle={selectedIndex > 0 ? flatNodes[selectedIndex - 1].title : undefined}
        onNext={
          selectedIndex >= 0 && selectedIndex < flatNodes.length - 1
            ? () => openNode(flatNodes[selectedIndex + 1].id)
            : undefined
        }
        nextTitle={
          selectedIndex >= 0 && selectedIndex < flatNodes.length - 1
            ? flatNodes[selectedIndex + 1].title
            : undefined
        }
      />
    </div>
  );
}

function MilestoneButton({
  node,
  status,
  index,
  onOpen,
  onStatus,
}: {
  node: RoadmapNodeDef;
  status: NodeProgressStatus;
  index: number;
  onOpen: () => void;
  onStatus: (next: NodeProgressStatus) => void;
}) {
  const [hovered, setHovered] = useState(false);

  const tone =
    status === 'done'
      ? 'bg-emerald-500 border-emerald-800 text-white'
      : status === 'skip'
        ? 'bg-slate-200 border-slate-500 text-slate-600 line-through dark:bg-slate-700 dark:text-slate-300'
        : status === 'learning'
          ? 'bg-amber-400 border-slate-900 text-slate-950 ring-4 ring-amber-200'
          : 'bg-[#fff000] border-slate-900 text-slate-950 hover:bg-[#ffe100]';

  return (
    <div
      className="relative w-full max-w-[215px]"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {hovered && <QuickStatusPill status={status} onSelect={onStatus} />}
      <button
        type="button"
        onClick={onOpen}
        className={`relative w-full rounded-lg border-[2px] px-4 py-3 text-center text-sm font-extrabold tracking-tight shadow-[0_3px_0_rgba(15,23,42,0.16)] transition duration-150 hover:-translate-y-0.5 hover:shadow-[0_5px_0_rgba(15,23,42,0.16)] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${tone}`}
      >
        {status === 'done' && (
          <CheckCircle2 size={14} className="mr-1.5 inline align-[-2px]" />
        )}
        {status === 'skip' && (
          <SkipForward size={14} className="mr-1.5 inline align-[-2px]" />
        )}
        <span>{node.title}</span>
        <span className="sr-only">Step {index}</span>
      </button>
    </div>
  );
}
