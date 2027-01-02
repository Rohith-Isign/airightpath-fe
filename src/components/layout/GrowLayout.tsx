import { useCallback, useEffect, useState } from 'react';
import { Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Maximize2, Minimize2, Sparkles } from 'lucide-react';
import { Layout } from '@/components/layout/Layout';
import { Logo } from '@/components/ui/Logo';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';

/**
 * Dedicated full-width, distraction-free layout for the Grow module (`/candidate/grow`).
 *
 * Removes the sidebar, main navbar, breadcrumbs, and `max-w-[1400px]` cap so the
 * candidate can give full attention to AI Professor, Communication, and Grammar
 * sessions. Leaves Learn, Career, and all other routes on the standard Layout.
 */
export function GrowLayout() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));
  const section = searchParams.get('section');
  // Keep the consistent standard Layout (with sidebar) across Grow Hub, AI Professor,
  // Speak with AI, Communication Skills, and Grammar. Immersive Full-Screen coaching
  // sessions portal directly to document.body at z-[60].
  const inSession = Boolean(section && !['professor', 'speak', 'communication', 'grammar'].includes(section));

  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Browser may block fullscreen or not support it; focus layout still fills the viewport.
    }
  }, []);

  const handleExit = useCallback(async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore exit errors and still navigate back cleanly.
      }
    }
    navigate(ROUTES.CANDIDATE.DASHBOARD);
  }, [navigate]);

  // On the Grow Hub (`/candidate/grow`), show the standard app Layout with the
  // sidebar visible — matching Learn Hub. Once a candidate opens a practice
  // section (`?section=professor|communication|grammar`), switch to the
  // distraction-free full-width focus workspace.
  if (!inSession) {
    return <Layout />;
  }

  return (
    <div className="layout-canvas min-h-screen w-full">
      <div className="layout-ambient" aria-hidden="true" />

      {/* Slim full-width focus header */}
      <header className="navbar-surface sticky top-0 z-navbar flex h-14 w-full items-center justify-between gap-3 border-b border-[var(--border)] px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Logo className="h-8 w-auto shrink-0" />
          <span className="hidden h-5 w-px bg-[var(--border)] sm:inline-block" aria-hidden="true" />
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--primary)]/30 bg-[var(--primary)]/10 px-2.5 py-0.5 text-xs font-semibold text-[var(--primary)]">
              <Sparkles className="h-3 w-3" />
              Grow · Focus Mode
            </span>
            <span className="hidden truncate text-xs text-[var(--textSecondary)] md:inline">
              Full-screen workspace — stay focused on your session
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void toggleFullscreen()}
            leftIcon={isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
          >
            <span className="hidden sm:inline">{isFullscreen ? 'Exit Full Screen' : 'Full Screen'}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void handleExit()}
            leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
          >
            <span className="hidden sm:inline">Back to Dashboard</span>
            <span className="sm:hidden">Exit</span>
          </Button>
        </div>
      </header>

      {/* Edge-to-edge workspace occupying the entire screen width */}
      <main className="relative z-[1] w-full px-4 py-3 sm:px-6 lg:px-8">
        <Outlet />
      </main>
    </div>
  );
}
