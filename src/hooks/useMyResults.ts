import { useEffect, useMemo, useState } from 'react';
import { extractApiError } from '@/services/api.service';
import { assessmentService } from '@/services/assessment.service';
import { interviewService } from '@/services/interview.service';
import { splitResultsJson } from '@/utils/result.utils';
import { buildLevelReports } from '@/utils/skill-gap.utils';
import type { AptitudeAnswer, Result } from '@/types/result.types';
import type { InterviewSchedule } from '@/types/interview.types';

/**
 * Everything the signed-in candidate has been graded on — attended assessments and
 * finished interviews — plus the per-level skill-gap report built from them.
 * Shared by the Results list and the Skill Gap report page.
 */
export function useMyResults(email?: string | null) {
  const [assessmentResults, setAssessmentResults] = useState<Result[]>([]);
  const [interviews, setInterviews] = useState<InterviewSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [unreleasedAssessmentJobs, setUnreleasedAssessmentJobs] = useState<string[]>([]);
  const [assessmentLoadError, setAssessmentLoadError] = useState(false);
  const [interviewLoadError, setInterviewLoadError] = useState(false);

  useEffect(() => {
    setAssessmentResults([]);
    setInterviews([]);
    setUnreleasedAssessmentJobs([]);
    setAssessmentLoadError(false);
    setInterviewLoadError(false);
    if (!email) {
      setLoading(false);
      return;
    }
    let cancelled = false;

    async function load(addr: string) {
      setLoading(true);
      // Each source stands alone: if one fails the other is still worth showing.
      const [interviewRes, assessmentRes] = await Promise.allSettled([
        interviewService.getMyHistory({ silent: true }),
        // `getCandidateAssessments` is the to-do list and omits attended papers, so it can never show a result.
        assessmentService.getAllAssessmentsForCandidate(addr, { silent: true }),
      ]);
      if (cancelled) return;

      setInterviewLoadError(interviewRes.status === 'rejected');
      setAssessmentLoadError(assessmentRes.status === 'rejected');
      if (interviewRes.status === 'fulfilled') {
        setInterviews(Array.isArray(interviewRes.value.data) ? interviewRes.value.data : []);
      }

      if (assessmentRes.status === 'fulfilled') {
        const attended = (assessmentRes.value.data ?? []).filter((a) => a.examAttended);
        const prefixes = [...new Set(attended.map((a) => a.jobPrefix).filter(Boolean))];
        const perJob = await Promise.allSettled(
          prefixes.map((p) => assessmentService.getResultsByEmailAndJobPrefix(addr, p, { silent: true })),
        );
        if (cancelled) return;
        const rows: Result[] = [];
        const unreleased: string[] = [];
        let failed = false;
        perJob.forEach((r, i) => {
          if (r.status === 'rejected') {
            if (extractApiError(r.reason).code === 'RESULT_NOT_RELEASED') {
              unreleased.push(prefixes[i]);
            } else {
              failed = true;
            }
            return;
          }
          for (const row of r.value.data ?? []) rows.push({ ...row, jobPrefix: row.jobPrefix ?? prefixes[i] });
        });
        rows.sort(
          (a, b) =>
            Date.parse(b.submittedAt ?? b.createdAt ?? '') - Date.parse(a.submittedAt ?? a.createdAt ?? '') || 0,
        );
        setAssessmentResults(rows);
        setUnreleasedAssessmentJobs(unreleased);
        setAssessmentLoadError(failed);
      }
    }

    load(email).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [email]);

  const report = useMemo(
    () =>
      buildLevelReports({
        interviews: interviews.map((iv) => ({
          evaluation: iv.evaluation,
          jobPrefix: iv.jobPrefix,
          roundLabel: iv.roundLabel,
          round: iv.round,
          date: iv.endedAt ?? iv.assignedAt,
        })),
        aptitude: assessmentResults
          .filter((r) => r.assessmentType === 'APTITUDE' && r.resultsJson)
          .map((r) => ({
            jobPrefix: r.jobPrefix,
            answers: splitResultsJson<AptitudeAnswer>(r.resultsJson).answers,
            date: r.submittedAt ?? r.createdAt,
          })),
        coding: assessmentResults
          .filter((r) => {
            if (r.assessmentType !== 'CODING' && r.assessmentType !== 'CODING_EXPERT') return false;
            // Coding submits score=0 with percentage=null; avoid fabricating a 0% gap
            // when neither a stored percentage nor totalMarks exists yet.
            return typeof r.percentage === 'number' || (typeof r.totalMarks === 'number' && r.totalMarks > 0);
          })
          .map((r) => ({
            jobPrefix: r.jobPrefix,
            percentage: r.percentage ?? (r.totalMarks ? (r.score / r.totalMarks) * 100 : r.score),
            date: r.submittedAt ?? r.createdAt,
          })),
      }),
    [interviews, assessmentResults],
  );

  return { assessmentResults, interviews, loading, report, unreleasedAssessmentJobs, assessmentLoadError, interviewLoadError };
}
