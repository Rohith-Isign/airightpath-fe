import { useState } from 'react';
import { Activity } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { CandidateLearningTracker } from '@/components/admin/CandidateLearningTracker';

/**
 * Row action button for Admin → User Management that opens a candidate's
 * full-screen, solid Learning Status & Exam Report (roadmap progress, topic
 * completion, ALL learning exam scores, daily activity, and daily/weekly updates).
 */
export function LearningStatusButton({
  candidateEmail,
  candidateName,
  className = '',
}: {
  candidateEmail: string;
  candidateName: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className={className}
        leftIcon={<Activity size={14} className="text-emerald-600" />}
        onClick={() => setOpen(true)}
      >
        Learning Status
      </Button>
      {open && (
        <CandidateLearningTracker
          email={candidateEmail}
          candidateName={candidateName}
          forceFullScreen
          onCloseFullScreen={() => setOpen(false)}
        />
      )}
    </>
  );
}
