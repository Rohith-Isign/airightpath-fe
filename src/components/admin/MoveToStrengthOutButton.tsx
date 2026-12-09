import { useState } from 'react';
import { CheckCircle2, Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { STRINGS } from '@/constants/strings';
import { interviewService } from '@/services/interview.service';
import { extractApiError } from '@/services/api.service';
import { INTERVIEW_ROUND_SHORT } from '@/types/interview.types';
import type { InterviewSchedule } from '@/types/interview.types';

/**
 * Triggers pushing a completed interview candidate (L2 Technical or L3 Behavioural —
 * profile, resume, full interview result, and stored videos) to StrengthOut.
 */
export function MoveToStrengthOutButton({
  interview,
  onMoved,
  variant = 'outline',
}: Readonly<{
  interview: InterviewSchedule;
  onMoved?: (updated: InterviewSchedule) => void;
  variant?: 'primary' | 'outline' | 'ghost';
}>) {
  const { showToast } = useToast();
  const [moving, setMoving] = useState(false);

  if (interview.attemptStatus !== 'COMPLETED' || interview.deletedAt) {
    return null;
  }

  const roundTag = INTERVIEW_ROUND_SHORT[interview.round ?? 'L2_TECHNICAL'];
  const alreadyMoved = Boolean(interview.movedToStrengthOutAt);

  const handleMove = async () => {
    if (moving) return;
    setMoving(true);
    try {
      const res = await interviewService.moveToStrengthOut({ scheduleId: interview.id });
      const data = res.data;
      showToast(
        data?.message || STRINGS.strengthOut.movedSuccessSingle(roundTag),
        'success',
      );
      onMoved?.({
        ...interview,
        movedToStrengthOutAt: data?.movedToStrengthOutAt ?? new Date().toISOString(),
        strengthOutCandidateId: data?.strengthOutCandidateId ?? interview.strengthOutCandidateId,
      });
    } catch (err) {
      const apiErr = extractApiError(err);
      showToast(apiErr.serverMessage || apiErr.message || STRINGS.strengthOut.moveFailed, 'error');
    } finally {
      setMoving(false);
    }
  };

  return (
    <Button
      variant={alreadyMoved ? 'outline' : variant}
      size="sm"
      disabled={moving}
      onClick={handleMove}
      title={
        alreadyMoved
          ? STRINGS.strengthOut.tooltipMoved(new Date(interview.movedToStrengthOutAt!).toLocaleString())
          : STRINGS.strengthOut.tooltipDefault(roundTag)
      }
      leftIcon={
        moving ? (
          <Loader2 size={14} className="animate-spin" />
        ) : alreadyMoved ? (
          <CheckCircle2 size={14} className="strengthout-moved-icon" />
        ) : (
          <Send size={14} />
        )
      }
      className={alreadyMoved ? 'strengthout-moved-btn' : undefined}
    >
      {moving
        ? STRINGS.strengthOut.movingButton
        : alreadyMoved
          ? STRINGS.strengthOut.movedButton
          : STRINGS.strengthOut.moveButton}
    </Button>
  );
}
