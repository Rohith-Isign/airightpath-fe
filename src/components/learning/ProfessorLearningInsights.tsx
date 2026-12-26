import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Lightbulb,
  Map as MapIcon,
  Play,
  Sparkles,
  Target,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { ROUTES } from '@/config/routes';
import type {
  LearningPlan,
  LearningTopic,
  SkillGapItem,
  SkillGapPriority,
  SkillGapReport,
} from '@/types/learning.types';

type InsightTab = 'gaps' | 'roadmap' | 'mistakes' | 'recommendations';

interface ProfessorLearningInsightsProps {
  plan: LearningPlan | null;
  report?: SkillGapReport | null;
  selectedTopicId: string | null;
  onSelectTopic: (topicId: string) => void;
  onStartCoaching: (topicId: string) => void;
  onAskAboutMistake: (prompt: string) => void;
}

const PRIORITY_BADGE: Record<SkillGapPriority, { label: string; variant: 'error' | 'warning' | 'info' }> = {
  HIGH: { label: 'High Priority', variant: 'error' },
  MEDIUM: { label: 'Medium', variant: 'warning' },
  LOW: { label: 'Low', variant: 'info' },
};

const STAGE_LABEL: Record<string, string> = {
  L1_APTITUDE: 'L1 Aptitude',
  L1_CODING: 'L1 Coding',
  L2_TECHNICAL: 'L2 Technical',
  L3_ADVANCED_TECHNICAL: 'L3 Advanced Technical',
  L4_MANAGERIAL: 'L4 Managerial',
};

const PROGRAM_STAGE_BADGE: Record<string, { label: string; variant: 'info' | 'warning' | 'success' }> = {
  FOUNDATION: { label: 'Foundation', variant: 'info' },
  INTERMEDIATE: { label: 'Intermediate', variant: 'warning' },
  ADVANCED: { label: 'Advanced', variant: 'success' },
};

const PRIORITY_RANK: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

function formatStage(stage?: string | null): string {
  if (!stage) return 'Interview';
  return STAGE_LABEL[stage] ?? stage.replace(/_/g, ' ');
}

interface MistakeItem {
  id: string;
  skillName: string;
  stageLabel: string;
  text: string;
  questionNumbers?: number[];
  kind: 'mistake' | 'unanswered';
}

/**
 * Compact Learning Insights hub inside the AI Professor panel:
 * - Interview-based skill gap identification
 * - Personalized learning roadmap
 * - Previous interview mistake analysis (with one-click "Discuss with Aria")
 * - Topic-wise learning recommendations
 */
export function ProfessorLearningInsights({
  plan,
  report,
  selectedTopicId,
  onSelectTopic,
  onStartCoaching,
  onAskAboutMistake,
}: ProfessorLearningInsightsProps) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<InsightTab>('gaps');

  const gaps = useMemo<SkillGapItem[]>(() => {
    const source = report?.gaps?.length ? report.gaps : plan?.skillGaps ?? [];
    return [...source].sort((a, b) => {
      const pDiff = (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3);
      if (pDiff !== 0) return pDiff;
      return (a.currentScore ?? 100) - (b.currentScore ?? 100);
    });
  }, [report, plan]);

  const strengths = report?.strengths ?? [];
  const topics = useMemo(() => plan?.topics ?? [], [plan]);

  const mistakes = useMemo<MistakeItem[]>(() => {
    const list: MistakeItem[] = [];
    const seen = new Set<string>();

    for (const g of gaps) {
      for (let i = 0; i < (g.evidence?.length ?? 0); i++) {
        const text = g.evidence[i]?.trim();
        if (!text) continue;
        const key = `${g.skillName}:${text.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({
          id: `gap-${g.id}-${i}`,
          skillName: g.skillName,
          stageLabel: formatStage(g.sourceStage),
          text,
          questionNumbers: g.questionNumbers,
          kind: 'mistake',
        });
      }
    }

    for (const src of report?.sources ?? []) {
      for (let i = 0; i < (src.unansweredTopics?.length ?? 0); i++) {
        const topic = src.unansweredTopics[i]?.trim();
        if (!topic) continue;
        const key = `unanswered:${src.stage}:${topic.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({
          id: `unans-${src.stage}-${i}`,
          skillName: topic,
          stageLabel: src.label || formatStage(src.stage),
          text: `Skipped or left unanswered during ${src.label || formatStage(src.stage)}.`,
          kind: 'unanswered',
        });
      }
    }

    // Fallback to topic-level evidence if report didn't carry detailed lines
    if (list.length === 0) {
      for (const t of topics) {
        const ev = t.evidence?.trim();
        if (!ev) continue;
        const key = `topic:${t.skillName}:${ev.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({
          id: `topic-ev-${t.id}`,
          skillName: t.skillName,
          stageLabel: t.title,
          text: ev,
          kind: 'mistake',
        });
      }
    }

    return list;
  }, [gaps, report, topics]);

  const recommendations = useMemo(() => {
    const gapBySkill = new Map<string, SkillGapItem>();
    for (const g of gaps) {
      if (!gapBySkill.has(g.skillName.toLowerCase())) {
        gapBySkill.set(g.skillName.toLowerCase(), g);
      }
    }

    return [...topics]
      .sort((a, b) => {
        // Incomplete first, then highest priority, then lowest baseline score
        const doneA = a.status === 'COMPLETED' ? 1 : 0;
        const doneB = b.status === 'COMPLETED' ? 1 : 0;
        if (doneA !== doneB) return doneA - doneB;
        const pDiff = (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3);
        if (pDiff !== 0) return pDiff;
        return (a.baselineScore ?? 100) - (b.baselineScore ?? 100);
      })
      .map((topic) => ({
        topic,
        gap: gapBySkill.get(topic.skillName.toLowerCase()) ?? null,
      }));
  }, [topics, gaps]);

  const findTopicForSkill = (skillName: string): LearningTopic | undefined => {
    const target = skillName.toLowerCase();
    return (
      topics.find((t) => t.skillName.toLowerCase() === target && t.status !== 'COMPLETED') ??
      topics.find((t) => t.skillName.toLowerCase() === target)
    );
  };

  if (!plan && !report) return null;

  const progressPct = plan?.progress?.percentComplete ?? 0;

  const tabs: { key: InsightTab; label: string; count: number; icon: React.ReactNode }[] = [
    { key: 'gaps', label: 'Skill Gaps', count: gaps.length, icon: <Target size={14} /> },
    { key: 'roadmap', label: 'Roadmap', count: topics.length, icon: <MapIcon size={14} /> },
    { key: 'mistakes', label: 'Mistakes', count: mistakes.length, icon: <AlertTriangle size={14} /> },
    {
      key: 'recommendations',
      label: 'Recommendations',
      count: recommendations.filter((r) => r.topic.status !== 'COMPLETED').length || recommendations.length,
      icon: <Lightbulb size={14} />,
    },
  ];

  return (
    <Card>
      <CardContent className="p-4">
        {/* Header / Collapse toggle */}
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--primary)]/10 text-[var(--primary)]">
              <Compass size={15} />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-[var(--text)]">
                Personalized Learning Insights
              </h3>
              <p className="text-xs text-[var(--textSecondary)]">
                Skill gaps, roadmap progress, previous interview mistakes &amp; recommended topics
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {plan && (
              <Badge variant={progressPct >= 80 ? 'success' : 'info'} size="sm">
                {plan.progress.topicsCompleted}/{plan.progress.topicsTotal} done · {progressPct}%
              </Badge>
            )}
            <span className="rounded-md p-1 text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)]">
              {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </span>
          </div>
        </button>

        {/* Compact 4-Tile Summary Bar (click any tile to open details) */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tabs.map((t) => {
            const active = expanded && activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  if (expanded && activeTab === t.key) {
                    setExpanded(false);
                  } else {
                    setActiveTab(t.key);
                    setExpanded(true);
                  }
                }}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)] shadow-sm'
                    : 'border-[var(--border)] bg-[var(--background)] text-[var(--text)] hover:border-[var(--primary)]/40 hover:bg-[var(--surfaceHover)]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className={active ? 'text-[var(--primary)]' : 'text-[var(--textSecondary)]'}>{t.icon}</span>
                  <span className="truncate text-xs font-semibold">{t.label}</span>
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    active
                      ? 'bg-[var(--primary)] text-white'
                      : 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]'
                  }`}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>

        {expanded && (
          <div className="mt-4 space-y-4 border-t border-[var(--border)] pt-4">
            {/* 1. Interview-based skill gap identification */}
            {activeTab === 'gaps' && (
              <div className="space-y-3">
                {gaps.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--textSecondary)]">
                    No skill gaps flagged yet for this role.
                  </p>
                ) : (
                  <div className="grid max-h-72 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                    {gaps.map((g) => {
                      const pBadge = PRIORITY_BADGE[g.priority] ?? PRIORITY_BADGE.MEDIUM;
                      const score = g.currentScore;
                      const target = g.targetScore || 70;
                      const barPct = score == null ? 0 : Math.min(100, Math.max(0, Math.round((score / target) * 100)));
                      const matchedTopic = findTopicForSkill(g.skillName);

                      return (
                        <div
                          key={g.id}
                          className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                        >
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="text-sm font-semibold text-[var(--text)]">{g.skillName}</span>
                              <Badge variant={pBadge.variant} size="sm">
                                {pBadge.label}
                              </Badge>
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-[var(--textSecondary)]">
                              <span>{formatStage(g.sourceStage)}</span>
                              <span>
                                Score:{' '}
                                <strong className="text-[var(--text)]">
                                  {score == null ? 'Not assessed' : `${score}%`}
                                </strong>{' '}
                                / Target {target}%
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]/70">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  score == null
                                    ? 'bg-[var(--textTertiary)]'
                                    : score >= target
                                      ? 'bg-[var(--success)]'
                                      : score >= 45
                                        ? 'bg-[var(--warning)]'
                                        : 'bg-[var(--error)]'
                                }`}
                                style={{ width: `${barPct}%` }}
                              />
                            </div>
                          </div>
                          {matchedTopic && (
                            <Button
                              size="sm"
                              variant="outline"
                              leftIcon={<Sparkles size={13} />}
                              onClick={() => onStartCoaching(matchedTopic.id)}
                            >
                              Practice with Aria
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {strengths.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[var(--success)]/5 px-3 py-2 text-xs">
                    <CheckCircle2 size={14} className="shrink-0 text-[var(--success)]" />
                    <span className="font-semibold text-[var(--text)]">Strengths:</span>
                    {strengths.map((s) => (
                      <Badge key={`${s.skillName}-${s.sourceStage}`} variant="success" size="sm">
                        {s.skillName} ({s.score}%)
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 2. Personalized learning roadmap */}
            {activeTab === 'roadmap' && (
              <div className="space-y-3">
                {plan && (
                  <div className="space-y-1.5 rounded-xl bg-[var(--background)] p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--text)]">
                        {plan.jobTitle || plan.jobPrefix} · Personalized Roadmap
                      </span>
                      <span className="font-semibold text-[var(--primary)]">{progressPct}% complete</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--border)]/70">
                      <div
                        className="h-full rounded-full bg-[var(--primary)] transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {topics.map((t, idx) => {
                    const active = selectedTopicId === t.id;
                    const stageBadge = t.programStage ? PROGRAM_STAGE_BADGE[t.programStage] : null;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onSelectTopic(t.id)}
                        className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition ${
                          active
                            ? 'border-[var(--primary)] bg-[var(--primary)]/5'
                            : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--surfaceHover)]'
                        }`}
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          <span
                            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                              t.status === 'COMPLETED'
                                ? 'bg-[var(--success)]/15 text-[var(--success)]'
                                : t.status === 'IN_PROGRESS'
                                  ? 'bg-[var(--warning)]/15 text-[var(--warning)]'
                                  : 'bg-[var(--surfaceHover)] text-[var(--textSecondary)]'
                            }`}
                          >
                            {t.status === 'COMPLETED' ? <CheckCircle2 size={13} /> : idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold text-[var(--text)]">{t.title}</span>
                              {stageBadge && (
                                <Badge variant={stageBadge.variant} size="sm">
                                  {stageBadge.label}
                                </Badge>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--textSecondary)]">
                              <span>{t.skillName}</span>
                              <span className="inline-flex items-center gap-0.5">
                                <Clock size={11} /> {t.estimatedMinutes} min
                              </span>
                              {t.baselineScore != null && <span>Baseline: {t.baselineScore}%</span>}
                              {t.testScore != null && <span>Test: {t.testScore}%</span>}
                            </div>
                          </div>
                        </div>
                        <Badge
                          variant={
                            t.status === 'COMPLETED'
                              ? 'success'
                              : t.status === 'IN_PROGRESS'
                                ? 'warning'
                                : 'default'
                          }
                          size="sm"
                        >
                          {t.status === 'COMPLETED'
                            ? 'Done'
                            : t.status === 'IN_PROGRESS'
                              ? 'In progress'
                              : 'Pending'}
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. Previous interview mistake analysis */}
            {activeTab === 'mistakes' && (
              <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                {mistakes.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--textSecondary)]">
                    No previous interview mistakes recorded for this role yet.
                  </p>
                ) : (
                  mistakes.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={m.kind === 'unanswered' ? 'warning' : 'error'} size="sm">
                            {m.kind === 'unanswered' ? 'Unanswered' : 'Mistake / Gap'}
                          </Badge>
                          <span className="text-xs font-semibold text-[var(--text)]">{m.skillName}</span>
                          <span className="text-[11px] text-[var(--textTertiary)]">· {m.stageLabel}</span>
                          {m.questionNumbers && m.questionNumbers.length > 0 && (
                            <span className="text-[11px] text-[var(--textTertiary)]">
                              (Q{m.questionNumbers.join(', Q')})
                            </span>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed text-[var(--textSecondary)]">{m.text}</p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="shrink-0"
                        leftIcon={<Sparkles size={13} />}
                        onClick={() =>
                          onAskAboutMistake(
                            `In my previous ${m.stageLabel} interview on ${m.skillName}, I struggled with this: "${m.text}". Please explain what went wrong, give me a simple example, and show how I should answer it next time.`,
                          )
                        }
                      >
                        Discuss with Aria
                      </Button>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* 4. Topic-wise learning recommendations */}
            {activeTab === 'recommendations' && (
              <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                {recommendations.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--textSecondary)]">
                    Build your roadmap first to see topic-wise recommendations.
                  </p>
                ) : (
                  recommendations.slice(0, 8).map(({ topic, gap }, idx) => (
                    <div
                      key={topic.id}
                      className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-[var(--primary)]/10 px-1.5 py-0.5 text-[11px] font-bold text-[var(--primary)]">
                            #{idx + 1}
                          </span>
                          <span className="text-sm font-semibold text-[var(--text)]">{topic.title}</span>
                          <Badge variant={PRIORITY_BADGE[topic.priority]?.variant ?? 'info'} size="sm">
                            {topic.skillName}
                          </Badge>
                        </div>
                        <span className="text-[11px] text-[var(--textTertiary)]">
                          ~{topic.estimatedMinutes} min
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed text-[var(--textSecondary)]">
                        {gap?.recommendedAction || topic.conceptSummary || topic.objectives[0]}
                      </p>

                      {topic.objectives.length > 0 && (
                        <ul className="space-y-0.5 text-[11px] text-[var(--textSecondary)]">
                          {topic.objectives.slice(0, 2).map((obj, i) => (
                            <li key={i} className="flex items-start gap-1.5">
                              <ArrowRight size={11} className="mt-0.5 shrink-0 text-[var(--primary)]" />
                              <span>{obj}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <Button
                          size="sm"
                          leftIcon={<Play size={13} />}
                          onClick={() => onStartCoaching(topic.id)}
                        >
                          Coach with Aria
                        </Button>
                        {plan?.jobPrefix && (
                          <Button
                            size="sm"
                            variant="outline"
                            leftIcon={<BookOpen size={13} />}
                            onClick={() =>
                              navigate(
                                `${ROUTES.CANDIDATE.LEARN_ROADMAP}?jobPrefix=${encodeURIComponent(plan.jobPrefix)}&topic=${encodeURIComponent(topic.id)}`,
                              )
                            }
                          >
                            Open Lesson
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
