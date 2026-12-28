import type { AssessmentSummary } from '@/types/assessment.types';
import type { JobApplicationStatus } from '@/types/job.types';
import type { CandidateInterviewStanding } from '@/utils/interview-standing.utils';

/**
 * Virtual pipeline phases for the L1 Expert DSA Coding follow-up, derived from
 * each candidate's latest {@code CODING_EXPERT} assessment summary. Never stored
 * on the application row.
 */
export const EXPERT_PHASES = ['EXPERT_SENT', 'EXPERT_DONE'] as string[] as JobApplicationStatus[];

export type ExpertPhase = 'EXPERT_SENT' | 'EXPERT_DONE';

/**
 * Maps lowercased candidate email → their latest Expert DSA phase for a job.
 * A candidate with an unattended latest CODING_EXPERT paper is EXPERT_SENT;
 * once attended, EXPERT_DONE.
 */
export function buildExpertPhases(summaries: AssessmentSummary[]): Map<string, ExpertPhase> {
  const latestByEmail = new Map<string, AssessmentSummary>();
  for (const summary of summaries) {
    if (summary.assessmentType !== 'CODING_EXPERT') continue;
    const key = (summary.candidateEmail ?? '').toLowerCase();
    if (!key) continue;
    // Endpoint returns oldest-first per candidate; later entry (or higher id/assignedAt) wins.
    const prev = latestByEmail.get(key);
    if (!prev || (summary.id ?? 0) >= (prev.id ?? 0)) {
      latestByEmail.set(key, summary);
    }
  }
  const phases = new Map<string, ExpertPhase>();
  for (const [email, latest] of latestByEmail.entries()) {
    phases.set(email, latest.examAttended ? 'EXPERT_DONE' : 'EXPERT_SENT');
  }
  return phases;
}

/**
 * Where a candidate is in the interview rounds, as a pipeline stage of its own.
 *
 * The stored application status says only "interview scheduled" or "interview completed", which cannot tell L2 from
 * L3. Each round is its own phase here, derived from the interviews themselves:
 *
 * - L2 Sent: L2 booked, not finished (waiting to be sat, or missed)
 * - L2 Done: L2 finished, nothing booked after it, the point at which the admin moves the candidate to L3
 * - L3 Sent / L3 Done: the same for L3 (advanced technical)
 * - L4 Sent / L4 Done: the same for L4 (managerial)
 *
 * They are typed as application statuses so they can sit among the stage tabs, but they are never stored.
 */
export const INTERVIEW_PHASES = ['L2_SENT', 'L2_DONE', 'L3_SENT', 'L3_DONE', 'L4_SENT', 'L4_DONE'] as string[] as JobApplicationStatus[];

const asStage = (value: string) => value as JobApplicationStatus;

/** Pre-interview statuses where a candidate's Expert DSA phase should determine their visible tab. */
const PRE_INTERVIEW_STATUSES = new Set([
  'APPLIED',
  'SHORTLISTED',
  'ACKNOWLEDGED',
  'ACKNOWLEDGED_BACK',
  'RECONFIRMED',
  'EXAM_SENT',
  'EXAM_COMPLETED',
]);

/** The stage tab a candidate belongs on, given their stored status, interviews, and optional Expert DSA phase. */
export function stageOf(
  status: string | undefined,
  standing: CandidateInterviewStanding | undefined,
  expertPhase?: ExpertPhase,
): JobApplicationStatus {
  const current = status ?? '';
  if (PRE_INTERVIEW_STATUSES.has(current) && expertPhase) {
    // Only mark EXPERT_DONE when no standard exam is still pending (EXAM_SENT stays EXPERT_SENT if needed).
    if (expertPhase === 'EXPERT_SENT') return asStage('EXPERT_SENT');
    if (expertPhase === 'EXPERT_DONE' && current !== 'EXAM_SENT') return asStage('EXPERT_DONE');
  }
  if (current !== 'INTERVIEW_SCHEDULED' && current !== 'INTERVIEW_COMPLETED') return asStage(current);

  const l2 = standing?.rounds.find((r) => r.round === 'L2_TECHNICAL');
  const l3 = standing?.rounds.find((r) => r.round === 'L3_ADVANCED_TECHNICAL');
  const l4 = standing?.rounds.find((r) => r.round === 'L4_MANAGERIAL');
  if (l4) return asStage(l4.state === 'completed' ? 'L4_DONE' : 'L4_SENT');
  if (l3) return asStage(l3.state === 'completed' ? 'L3_DONE' : 'L3_SENT');
  if (l2) return asStage(l2.state === 'completed' ? 'L2_DONE' : 'L2_SENT');
  // No interview rows to go on (still loading, or an older record): follow the stored status.
  return asStage(current === 'INTERVIEW_COMPLETED' ? 'L2_DONE' : 'L2_SENT');
}
