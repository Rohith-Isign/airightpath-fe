import { useEffect, useMemo, useState } from 'react';
import { interviewService } from '@/services/interview.service';
import { assessmentService } from '@/services/assessment.service';
import { splitResultsJson } from '@/utils/result.utils';
import {
  analyzeSkillGaps,
  type AptitudeEvidenceInput,
  type InterviewEvidenceInput,
  type SkillGapAnalysis,
} from '@/utils/skill-gap.utils';
import type { InterviewSchedule, VoiceEvaluationResult } from '@/types/interview.types';
import type { AptitudeAnswer } from '@/types/result.types';

interface Options {
  email?: string | null;
  /** The interview just finished. Counted even if the history does not list it yet. */
  current?: InterviewSchedule;
  /** Its graded evaluation, once it has arrived. */
  currentEvaluation?: VoiceEvaluationResult | null;
}

interface State {
  analysis: SkillGapAnalysis | null;
  /** True while history is still loading. The current interview's gaps are available straight away. */
  loading: boolean;
  /** True when the earlier records could not be read, so the analysis rests on this interview alone. */
  historyUnavailable: boolean;
}

const MAX_JOBS_FOR_APTITUDE = 5;

/**
 * The candidate's skill gaps, from the interview they just finished plus every
 * earlier graded interview and aptitude assessment on their record.
 *
 * History is best-effort: if it cannot be read the analysis still stands on the
 * current interview, and `historyUnavailable` says so — a missing history must
 * never hide the result they came to see.
 */
export function useSkillGapAnalysis({ email, current, currentEvaluation }: Options): State {
  const [history, setHistory] = useState<InterviewSchedule[]>([]);
  const [aptitude, setAptitude] = useState<AptitudeEvidenceInput[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);

  useEffect(() => {
    if (!email) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);

    (async () => {
      const [interviewRes, assessmentRes] = await Promise.allSettled([
        interviewService.getMyHistory({ silent: true }),
        // Not `getCandidateAssessments`: that is the to-do list and leaves out every attended paper.
        assessmentService.getAllAssessmentsForCandidate(email, { silent: true }),
      ]);
      if (cancelled) return;

      if (interviewRes.status === 'fulfilled') {
        setHistory(Array.isArray(interviewRes.value.data) ? interviewRes.value.data : []);
      } else {
        setHistoryUnavailable(true);
      }

      if (assessmentRes.status === 'fulfilled') {
        const attended = (assessmentRes.value.data ?? []).filter((a) => a.examAttended);
        const prefixes = [...new Set(attended.map((a) => a.jobPrefix).filter(Boolean))].slice(
          0,
          MAX_JOBS_FOR_APTITUDE,
        );
        const rows = await Promise.allSettled(
          prefixes.map((p) => assessmentService.getResultsByEmailAndJobPrefix(email, p)),
        );
        if (cancelled) return;
        const evidence: AptitudeEvidenceInput[] = [];
        rows.forEach((r, i) => {
          if (r.status !== 'fulfilled') return;
          for (const result of r.value.data ?? []) {
            if (result.assessmentType !== 'APTITUDE' || !result.resultsJson) continue;
            evidence.push({
              jobPrefix: prefixes[i],
              answers: splitResultsJson<AptitudeAnswer>(result.resultsJson).answers,
              date: result.submittedAt ?? result.createdAt,
            });
          }
        });
        setAptitude(evidence);
      }
    })().finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [email]);

  const analysis = useMemo(() => {
    const interviews: InterviewEvidenceInput[] = [];

    // The interview just finished leads; the history may list it too, so it is skipped there by id.
    if (currentEvaluation) {
      interviews.push({
        evaluation: currentEvaluation,
        jobPrefix: current?.jobPrefix,
        roundLabel: current?.roundLabel,
        date: current?.endedAt ?? new Date().toISOString(),
      });
    }
    for (const h of history) {
      if (current && h.id === current.id) continue;
      interviews.push({
        evaluation: h.evaluation,
        jobPrefix: h.jobPrefix,
        roundLabel: h.roundLabel,
        date: h.endedAt ?? h.assignedAt,
      });
    }
    if (interviews.length === 0 && aptitude.length === 0) return null;
    return analyzeSkillGaps(interviews, aptitude);
  }, [current, currentEvaluation, history, aptitude]);

  return { analysis, loading, historyUnavailable };
}
