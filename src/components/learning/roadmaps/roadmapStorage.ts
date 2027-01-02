import type {
  NodeProgressStatus,
  RoadmapDefinition,
  RoadmapUserProgress,
  TopicQuizResult,
} from './roadmap.types';

const STORAGE_KEY = 'rightpath.developerRoadmaps.v1';

const EMPTY_PROGRESS: RoadmapUserProgress = {
  bookmarks: [],
  nodeStatus: {},
  quizResults: {},
  notes: {},
  customRoadmaps: [],
};

export const QUIZ_PASS_PERCENT = 70;

export function loadRoadmapProgress(): RoadmapUserProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<RoadmapUserProgress>;
    return {
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
      nodeStatus: parsed.nodeStatus && typeof parsed.nodeStatus === 'object' ? parsed.nodeStatus : {},
      quizResults: parsed.quizResults && typeof parsed.quizResults === 'object' ? parsed.quizResults : {},
      notes: parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : {},
      customRoadmaps: Array.isArray(parsed.customRoadmaps) ? parsed.customRoadmaps : [],
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

export function saveRoadmapProgress(next: RoadmapUserProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or privacy errors gracefully.
  }
}

export function toggleBookmarkInState(state: RoadmapUserProgress, roadmapId: string): RoadmapUserProgress {
  const exists = state.bookmarks.includes(roadmapId);
  const bookmarks = exists
    ? state.bookmarks.filter((id) => id !== roadmapId)
    : [...state.bookmarks, roadmapId];
  return { ...state, bookmarks };
}

export function setNodeStatusInState(
  state: RoadmapUserProgress,
  roadmapId: string,
  nodeId: string,
  status: NodeProgressStatus,
): RoadmapUserProgress {
  const map = { ...(state.nodeStatus[roadmapId] ?? {}) };
  if (status === 'pending') {
    delete map[nodeId];
  } else {
    map[nodeId] = status;
  }
  return {
    ...state,
    nodeStatus: {
      ...state.nodeStatus,
      [roadmapId]: map,
    },
  };
}

/** Saves an MCQ exam result and marks the topic as Done only if passed. */
export function recordQuizResultInState(
  state: RoadmapUserProgress,
  roadmapId: string,
  nodeId: string,
  result: TopicQuizResult,
): RoadmapUserProgress {
  const rmQuizzes = { ...(state.quizResults[roadmapId] ?? {}) };
  rmQuizzes[nodeId] = result;

  const rmStatus = { ...(state.nodeStatus[roadmapId] ?? {}) };
  if (result.passed) {
    rmStatus[nodeId] = 'done';
  } else if (rmStatus[nodeId] !== 'done') {
    rmStatus[nodeId] = 'learning';
  }

  return {
    ...state,
    quizResults: {
      ...state.quizResults,
      [roadmapId]: rmQuizzes,
    },
    nodeStatus: {
      ...state.nodeStatus,
      [roadmapId]: rmStatus,
    },
  };
}

export function setTopicNoteInState(
  state: RoadmapUserProgress,
  roadmapId: string,
  nodeId: string,
  content: string,
): RoadmapUserProgress {
  const prevNotes = state.notes ?? {};
  const rmNotes = { ...(prevNotes[roadmapId] ?? {}) };
  if (!content.trim()) {
    delete rmNotes[nodeId];
  } else {
    rmNotes[nodeId] = content;
  }
  return {
    ...state,
    notes: {
      ...prevNotes,
      [roadmapId]: rmNotes,
    },
  };
}

export function addCustomRoadmapInState(
  state: RoadmapUserProgress,
  roadmap: RoadmapDefinition,
): RoadmapUserProgress {
  return {
    ...state,
    customRoadmaps: [roadmap, ...state.customRoadmaps.filter((r) => r.id !== roadmap.id)],
  };
}

/** Collects every clickable node inside a roadmap (milestones, headers, sub-nodes). */
export function collectRoadmapNodes(roadmap: RoadmapDefinition) {
  const nodes: {
    id: string;
    title: string;
    sectionId: string;
    sectionTitle: string;
    detailKey?: string;
    subjectKey?: string;
    topicKey?: string;
    linkedRoadmapId?: string;
    recommendation?: string;
    summary?: string;
    isMilestone?: boolean;
  }[] = [];
  const seen = new Set<string>();

  const push = (
    node: {
      id: string;
      title: string;
      detailKey?: string;
      subjectKey?: string;
      topicKey?: string;
      linkedRoadmapId?: string;
      recommendation?: string;
      summary?: string;
    },
    sectionId: string,
    sectionTitle: string,
    isMilestone = false,
  ) => {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    nodes.push({ ...node, sectionId, sectionTitle, isMilestone });
  };

  for (const section of roadmap.sections) {
    const sTitle = section.milestone.title;
    push(section.milestone, section.id, sTitle, true);
    for (const grp of [...(section.leftBranches ?? []), ...(section.rightBranches ?? [])]) {
      if (grp.headerNode) push(grp.headerNode, section.id, sTitle, false);
      for (const n of grp.nodes) push(n, section.id, sTitle, false);
    }
  }
  return nodes;
}

export function computeRoadmapStats(
  roadmap: RoadmapDefinition,
  statusMap: Record<string, NodeProgressStatus> | undefined,
  quizMap?: Record<string, TopicQuizResult> | undefined,
) {
  const nodes = collectRoadmapNodes(roadmap);
  const total = nodes.length;
  let done = 0;
  let learning = 0;
  let skipped = 0;
  let quizCount = 0;
  let quizPercentSum = 0;
  let quizPassedCount = 0;

  for (const n of nodes) {
    const st = statusMap?.[n.id] ?? 'pending';
    if (st === 'done') done += 1;
    else if (st === 'learning') learning += 1;
    else if (st === 'skip') skipped += 1;

    const qr = quizMap?.[n.id];
    if (qr) {
      quizCount += 1;
      quizPercentSum += qr.percent;
      if (qr.passed) quizPassedCount += 1;
    }
  }
  const completed = done + skipped;
  const percent = total > 0 ? Math.round((completed * 100) / total) : 0;
  const avgQuizScore = quizCount > 0 ? Math.round(quizPercentSum / quizCount) : null;
  return { total, done, learning, skipped, completed, percent, quizCount, quizPassedCount, avgQuizScore };
}
