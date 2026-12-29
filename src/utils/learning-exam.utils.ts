import type { Assessment } from '@/types/assessment.types';
import type { CodingTestAttempt, CodingTestKind, LearningExam } from '@/types/coding-test.types';

export const CODING_TEST_TITLE: Record<CodingTestKind, string> = {
  PRACTICE: 'Coding practice',
  WEEKLY: 'Weekly coding test',
  FINAL: 'Final coding test',
};

/** "Coding practice: Loops, try 2" */
export function codingTestName({ kind, topic, tryNo }: Pick<CodingTestAttempt, 'kind' | 'topic' | 'tryNo'>): string {
  return `${CODING_TEST_TITLE[kind]}${topic ? `: ${topic}` : ''}${tryNo > 1 ? `, try ${tryNo}` : ''}`;
}

/**
 * A learning coding test in the shape the L1 exam pages display. The id is a placeholder: in learning mode those
 * pages never send it, they use the attempt's own id with the learning endpoints.
 */
export function learningExamAsAssessment({ attempt }: LearningExam, candidateEmail?: string | null): Assessment {
  return {
    id: 0,
    assessmentType: 'CODING',
    uploadedBy: '',
    candidateEmail: candidateEmail ?? '',
    examAttended: false,
    expired: false,
    adminAcceptance: true,
    assignedAt: attempt.createdAt,
    deadline: '',
    jobPrefix: attempt.jobPrefix,
    durationMinutes: attempt.durationMinutes,
  } as Assessment;
}
