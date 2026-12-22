import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { setNotepadClip } from '@/components/interview/notepad-clipboard';

export function InterviewLayout() {
  useEffect(() => {
    document.body.classList.add('interview-lockdown');

    const isNotepad = (target: EventTarget | null) =>
      target instanceof HTMLTextAreaElement && target.hasAttribute('data-interview-notepad');

    const handleContextMenu = (e: MouseEvent) => {
      if (isNotepad(e.target)) return;
      e.preventDefault();
    };

    // Copy and cut inside the notepad work on the candidate's own text. What was last taken from it is remembered, so
    // pasting it back is allowed (moving a line, undoing a cut) while anything copied elsewhere is still refused.
    const handleCopyCut = (e: ClipboardEvent) => {
      if (isNotepad(e.target)) {
        const area = e.target as HTMLTextAreaElement;
        const picked = area.value.slice(area.selectionStart, area.selectionEnd);
        if (picked) setNotepadClip(picked);
        return;
      }
      e.preventDefault();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Block dev tools shortcuts
      if (e.key === 'F12') {
        e.preventDefault();
        return;
      }
      if (e.ctrlKey && e.key === 'u') {
        e.preventDefault();
        return;
      }
      if (e.ctrlKey && e.shiftKey && ['I', 'i', 'J', 'j', 'C', 'c'].includes(e.key)) {
        e.preventDefault();
        return;
      }

      // Candidates may select, copy, cut and paste their own notepad text in either editor size. Whether a paste is
      // theirs is decided by the notepad's own paste handler; here it only has to be let through.
      if ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'a'].includes(e.key.toLowerCase())) {
        if (isNotepad(e.target)) return;
        e.preventDefault();
      }
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };

    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('copy', handleCopyCut);
    document.addEventListener('cut', handleCopyCut);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      document.body.classList.remove('interview-lockdown');
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('copy', handleCopyCut);
      document.removeEventListener('cut', handleCopyCut);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  return <Outlet />;
}
