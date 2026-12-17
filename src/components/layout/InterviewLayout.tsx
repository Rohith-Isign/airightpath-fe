import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';

export function InterviewLayout() {
  useEffect(() => {
    document.body.classList.add('interview-lockdown');

    const isNotepad = (target: EventTarget | null) =>
      target instanceof HTMLTextAreaElement && target.hasAttribute('data-interview-notepad');

    const handleContextMenu = (e: MouseEvent) => {
      if (isNotepad(e.target)) return;
      e.preventDefault();
    };

    const handleCopyCut = (e: ClipboardEvent) => {
      if (e.type === 'copy' && isNotepad(e.target)) return;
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

      // Candidates may select and copy their own notepad answer in either editor size.
      if ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'a'].includes(e.key.toLowerCase())) {
        if (isNotepad(e.target) && ['c', 'a'].includes(e.key.toLowerCase())) return;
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
