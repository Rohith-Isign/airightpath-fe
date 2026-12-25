import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SkillTutorial } from '@/components/learning/SkillTutorial';
import { useCachedLoad } from '@/hooks/useCachedLoad';
import { learningService } from '@/services/learning.service';
import type { NodeProgressStatus, TopicQuizResult } from '@/components/learning/roadmaps/roadmap.types';
import { ALL_ROADMAPS, createCustomAiRoadmap } from '@/components/learning/roadmaps/roadmapCatalog';
import {
  addCustomRoadmapInState,
  loadRoadmapProgress,
  recordQuizResultInState,
  saveRoadmapProgress,
  setNodeStatusInState,
  setTopicNoteInState,
  toggleBookmarkInState,
} from '@/components/learning/roadmaps/roadmapStorage';
import { DeveloperRoadmapsHub } from '@/components/learning/roadmaps/DeveloperRoadmapsHub';
import { RoadmapDiagramView } from '@/components/learning/roadmaps/RoadmapDiagramView';

/**
 * Learn → Job-ready skills: redesigned as an interactive Developer Roadmaps portal.
 *
 * Flows:
 * 1. Directory view (/candidate/learn/skills):
 *    Left category sidebar with counts, search bar, 3-column roadmap cards with
 *    bookmark toggles, AI roadmap creator banner, and a quick practice strip linking
 *    to RightPath's existing interactive tutorials.
 * 2. Interactive roadmap view (/candidate/learn/skills?roadmap=frontend or ?roadmap=react):
 *    Central blue spine with yellow milestones, dotted branches, check badges,
 *    hover Learning/Done/Skip status pill, sticky progress header, Projects tab,
 *    and AI Tutor tab.
 * 3. Detailed skill drawer (/candidate/learn/skills?roadmap=frontend&topic=fe-git):
 *    In-depth guide for any clicked skill (e.g. Git) with overview, core concepts,
 *    copyable commands, workflow, best practices, interview Q&As, free resources,
 *    and direct link to RightPath's full tutorial & MCQs.
 * 4. Existing deep links (?subject=java&ptopic=...) continue to open SkillTutorial directly.
 */
export function JobReadySkills() {
  const [params, setParams] = useSearchParams();
  const subjectKey = params.get('subject');
  const roadmapId = params.get('roadmap');
  const topicId = params.get('topic');

  const [progress, setProgress] = useState(loadRoadmapProgress);

  // Loaded quietly in the background for tutorials and the compact practice strip.
  const { data: hub, reload } = useCachedLoad('practice:hub', learningService.practice.getHub);

  // Opened from the interview roadmap: the ← button returns there. Only in-app paths are accepted.
  const back = params.get('back');
  const backTo = back && back.startsWith('/candidate/') ? back : null;

  const updateProgress = useCallback(
    (updater: (prev: ReturnType<typeof loadRoadmapProgress>) => ReturnType<typeof loadRoadmapProgress>) => {
      setProgress((prev) => {
        const next = updater(prev);
        saveRoadmapProgress(next);
        return next;
      });
    },
    [],
  );

  const allRoadmaps = useMemo(
    () => [...progress.customRoadmaps, ...ALL_ROADMAPS],
    [progress.customRoadmaps],
  );

  const activeRoadmap = useMemo(
    () => (roadmapId ? allRoadmaps.find((r) => r.id === roadmapId) ?? null : null),
    [allRoadmaps, roadmapId],
  );

  const openSubject = useCallback(
    (key: string | null, topic?: string | null) => {
      if (!key) void reload();
      const p = new URLSearchParams(params);
      p.set('section', 'skills');
      if (key) {
        p.set('subject', key);
      } else {
        p.delete('subject');
        p.delete('back');
      }
      if (topic) p.set('ptopic', topic);
      else p.delete('ptopic');
      setParams(p);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [params, reload, setParams],
  );

  const openRoadmap = useCallback(
    (id: string | null, nextTopicId: string | null = null) => {
      const p = new URLSearchParams(params);
      p.set('section', 'skills');
      p.delete('subject');
      p.delete('ptopic');
      if (id) p.set('roadmap', id);
      else p.delete('roadmap');
      if (nextTopicId) p.set('topic', nextTopicId);
      else p.delete('topic');
      setParams(p);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [params, setParams],
  );

  const handleTopicParamChange = useCallback(
    (nextTopicId: string | null) => {
      const p = new URLSearchParams(params);
      if (nextTopicId) p.set('topic', nextTopicId);
      else p.delete('topic');
      setParams(p, { replace: true });
    },
    [params, setParams],
  );

  const handleToggleBookmark = useCallback(
    (id: string) => {
      updateProgress((prev) => toggleBookmarkInState(prev, id));
    },
    [updateProgress],
  );

  const handleSetNodeStatus = useCallback(
    (rmId: string, nodeId: string, status: NodeProgressStatus) => {
      updateProgress((prev) => setNodeStatusInState(prev, rmId, nodeId, status));
    },
    [updateProgress],
  );

  const handleRecordQuizResult = useCallback(
    (rmId: string, nodeId: string, result: TopicQuizResult) => {
      updateProgress((prev) => recordQuizResultInState(prev, rmId, nodeId, result));
    },
    [updateProgress],
  );

  const handleSaveNote = useCallback(
    (rmId: string, nodeId: string, content: string) => {
      updateProgress((prev) => setTopicNoteInState(prev, rmId, nodeId, content));
    },
    [updateProgress],
  );

  const handleCreateAiRoadmap = useCallback(
    (promptTitle: string) => {
      const custom = createCustomAiRoadmap(promptTitle);
      updateProgress((prev) => addCustomRoadmapInState(prev, custom));
      openRoadmap(custom.id);
    },
    [openRoadmap, updateProgress],
  );

  // Preserve full interactive W3Schools-style tutorial when a subject is opened directly
  if (subjectKey) {
    return (
      <SkillTutorial
        subjects={hub?.subjects ?? []}
        subjectKey={subjectKey}
        topicKey={params.get('ptopic')}
        onNavigate={(k, t) => openSubject(k, t)}
        onSkillMap={() => openSubject(null)}
        backTo={backTo}
      />
    );
  }

  // Interactive roadmap diagram view (e.g. Frontend Developer, React Developer, Git & GitHub)
  if (activeRoadmap) {
    return (
      <RoadmapDiagramView
        roadmap={activeRoadmap}
        bookmarked={progress.bookmarks.includes(activeRoadmap.id)}
        statusMap={progress.nodeStatus[activeRoadmap.id] ?? {}}
        quizMap={progress.quizResults[activeRoadmap.id] ?? {}}
        notesMap={progress.notes?.[activeRoadmap.id] ?? {}}
        initialTopicId={topicId}
        onBack={() => openRoadmap(null)}
        onToggleBookmark={() => handleToggleBookmark(activeRoadmap.id)}
        onSetNodeStatus={(nodeId, st) => handleSetNodeStatus(activeRoadmap.id, nodeId, st)}
        onRecordQuizResult={(nodeId, res) => handleRecordQuizResult(activeRoadmap.id, nodeId, res)}
        onSaveNote={(nodeId, content) => handleSaveNote(activeRoadmap.id, nodeId, content)}
        onOpenRoadmap={openRoadmap}
        onOpenTutorial={(subj, tKey) => openSubject(subj, tKey ?? null)}
        onTopicParamChange={handleTopicParamChange}
      />
    );
  }

  // Default Developer Roadmaps directory view
  return (
    <DeveloperRoadmapsHub
      roadmaps={allRoadmaps}
      bookmarks={progress.bookmarks}
      nodeStatus={progress.nodeStatus}
      practiceHub={hub}
      onSelectRoadmap={(id) => openRoadmap(id)}
      onToggleBookmark={handleToggleBookmark}
      onCreateAiRoadmap={handleCreateAiRoadmap}
      onOpenTutorial={(subj, tKey) => openSubject(subj, tKey ?? null)}
    />
  );
}
