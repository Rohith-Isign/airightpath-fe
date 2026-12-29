import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { learningService } from '@/services/learning.service';
import { CODING_TEST_TITLE } from '@/utils/learning-exam.utils';
import type { AssignedCodingTest } from '@/types/coding-test.types';

const sameTest = (a: AssignedCodingTest, b: AssignedCodingTest) =>
  a.test.kind === b.test.kind && a.test.jobPrefix.toLowerCase() === b.test.jobPrefix.toLowerCase();

/** Assigned and still to be taken or submitted. A retake the candidate has not started does not count: it is replaced. */
export const isOpenTest = ({ test, state }: AssignedCodingTest) =>
  !['SUBMITTED', 'MISSED'].includes(state) && !(test.tryNo > 1 && !test.startedAt);

/** A weekly or final test that is over can be assigned again, unless another of its kind is open for the job. */
export function canAssignAgain(row: AssignedCodingTest, all: AssignedCodingTest[]) {
  return (
    row.test.kind !== 'PRACTICE' &&
    ['SUBMITTED', 'MISSED'].includes(row.state) &&
    !all.some((t) => sameTest(t, row) && isOpenTest(t))
  );
}

/** Gives the candidate the same questions as a new test, after a confirmation, since it also emails them. */
export function AssignAgainButton({
  row: { test },
  disabled,
  onAssigned,
}: Readonly<{ row: AssignedCodingTest; disabled?: boolean; onAssigned: () => void }>) {
  const { showToast } = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  const assign = async () => {
    setBusy(true);
    try {
      const { emailed } = await learningService.admin.reassignCodingTest(test.id);
      showToast(
        emailed
          ? `${CODING_TEST_TITLE[test.kind]} assigned again and emailed to the candidate.`
          : `${CODING_TEST_TITLE[test.kind]} assigned again, but the email could not be sent. Please tell the candidate.`,
        emailed ? 'success' : 'warning',
      );
      setAsking(false);
      onAssigned();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not assign the test again.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!asking) {
    return (
      <Button
        size="sm"
        variant="outline"
        leftIcon={<RotateCcw size={14} />}
        disabled={disabled}
        onClick={() => setAsking(true)}
      >
        Assign again
      </Button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs text-[var(--text)]">
      Same {test.questionCount} questions, starting with empty code. Assign now?
      <Button size="sm" isLoading={busy} onClick={() => void assign()}>
        Yes, assign
      </Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => setAsking(false)}>
        Cancel
      </Button>
    </span>
  );
}
