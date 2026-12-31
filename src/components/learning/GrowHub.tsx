import type { ReactNode } from 'react';
import { ArrowRight, BookOpen, MessageCircle, Mic, Sparkles, TrendingUp, Users } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { LearningDashboard } from '@/types/learning.types';

export type GrowHubSection = 'professor' | 'speak' | 'communication' | 'grammar' | 'readiness' | 'mentor';

/**
 * Clean landing hub shared by Grow and Career — mirrors LearnHub's calm layout.
 * Grow shows 4 practice modes; Career includes those exact 4 plus Connect With Mentor.
 */
export function GrowHub({
  dashboard,
  onOpenSection,
  mode = 'grow',
}: Readonly<{
  dashboard: LearningDashboard;
  onOpenSection: (section: GrowHubSection) => void;
  mode?: 'grow' | 'career';
}>) {
  const isCareer = mode === 'career';
  const { jobs, topicsTotal, topicsCompleted, topicsInProgress, professorSessions, averageMastery } = dashboard;
  const planned = jobs.filter((j) => j.hasPlan);
  const hasPlan = planned.length > 0 && topicsTotal > 0;
  const percent = hasPlan ? Math.round((topicsCompleted * 100) / topicsTotal) : 0;

  let title: string;
  let text: string;
  let action: string;
  if (hasPlan) {
    title =
      percent === 100
        ? 'Every topic mastered'
        : professorSessions > 0 || topicsCompleted > 0
          ? isCareer
            ? 'Advance your career readiness'
            : 'Keep growing with Prof. Aria'
          : isCareer
            ? 'Your Career workspace is ready'
            : 'Your Grow workspace is ready';
    text = isCareer
      ? 'Practise roadmap topics with your AI Professor, speak aloud with AI, sharpen communication and grammar, or connect directly with a mentor.'
      : 'Pick a coaching mode below: practise roadmap topics aloud with your AI Professor, build communication fluency, or sharpen grammar.';
    action = professorSessions > 0 ? 'Continue AI Professor' : 'Start AI Professor';
  } else {
    title = isCareer ? 'Accelerate your career with AI & mentors' : 'Grow with guided AI coaching';
    text = isCareer
      ? 'Start Speak with AI, Communication, Grammar, or Connect With Mentor right away. AI Professor unlocks once your roadmap is ready.'
      : 'Start Communication Skills or Grammar right away. Once your interview roadmap is ready, AI Professor will coach you on every topic.';
    action = 'Open AI Professor';
  }

  return (
    <div className="space-y-5 pb-20">
      {/* Clean page heading */}
      <div className="space-y-0.5">
        <h1 className="text-2xl font-bold text-[var(--text)] sm:text-3xl">
          {isCareer ? 'Career' : 'Grow'}
        </h1>
        <p className="text-sm text-[var(--textSecondary)]">
          {isCareer
            ? 'AI Professor coaching, voice practice, communication, grammar, and 1-on-1 mentor guidance.'
            : 'Coaching from your AI Professor, voice practice, communication skills, and grammar mastery.'}
        </p>
      </div>

      {/* Hero progress card matching LearnHub */}
      <section className="overflow-hidden rounded-3xl border border-[var(--primary)]/20 bg-gradient-to-br from-[var(--primary)]/10 via-[var(--surface)] to-[var(--surface)] p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          {hasPlan ? (
            <ProgressRing percent={percent} />
          ) : (
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary)] text-white shadow-sm">
              <Sparkles size={30} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[var(--primary)]">
              {isCareer ? 'Career' : 'Grow'} · AI Professor{planned.length === 1 && hasPlan ? ` · ${planned[0].jobTitle}` : ''}
            </p>
            <h2 className="mt-1 text-2xl font-bold text-[var(--text)] sm:text-3xl">{title}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--textSecondary)]">{text}</p>
            {(hasPlan || professorSessions > 0) && (
              <p className="mt-2.5 text-sm text-[var(--text)]">
                {hasPlan && (
                  <>
                    <strong>
                      {topicsCompleted} of {topicsTotal}
                    </strong>{' '}
                    topics completed
                    {topicsInProgress > 0 && (
                      <>
                        {' · '}
                        <strong>{topicsInProgress}</strong> in progress
                      </>
                    )}
                  </>
                )}
                {professorSessions > 0 && (
                  <>
                    {hasPlan ? ' · ' : ''}
                    <strong>{professorSessions}</strong> coaching {professorSessions === 1 ? 'session' : 'sessions'}
                  </>
                )}
                {averageMastery != null && (
                  <>
                    {' · '}
                    <strong>{averageMastery}%</strong> avg mastery
                  </>
                )}
                {hasPlan && planned.length > 1 && (
                  <span className="ml-1.5 text-xs text-[var(--textSecondary)]">(all active roadmaps)</span>
                )}
              </p>
            )}
          </div>
          <Button
            size="lg"
            className="w-full shrink-0 sm:w-auto"
            rightIcon={<ArrowRight size={18} />}
            onClick={() => onOpenSection('professor')}
          >
            {action}
          </Button>
        </div>
      </section>

      {/* Clean section cards */}
      <section className="space-y-3" aria-labelledby="grow-sections">
        <h2 id="grow-sections" className="text-lg font-bold text-[var(--text)]">
          Choose your practice
        </h2>
        <div className={`grid gap-4 sm:grid-cols-2 ${isCareer ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
          <HubCard
            icon={<Sparkles size={22} />}
            title="AI Professor"
            text="1-on-1 voice coaching on your roadmap with steps, quiz, and live notes."
            action="Start coaching"
            onClick={() => onOpenSection('professor')}
          />
          <HubCard
            icon={<Mic size={22} />}
            title="Speak with AI"
            text="Hands-free two-way voice chat to ask doubts and speak with confidence."
            action="Start speaking"
            onClick={() => onOpenSection('speak')}
          />
          <HubCard
            icon={<MessageCircle size={22} />}
            title="Communication Skills"
            text="Speaking and listening drills with structured instant AI feedback."
            action="Open communication"
            onClick={() => onOpenSection('communication')}
          />
          <HubCard
            icon={<BookOpen size={22} />}
            title="Grammar"
            text="Clear grammar rules, practical examples, and quick topic tests."
            action="Practise grammar"
            onClick={() => onOpenSection('grammar')}
          />
          {isCareer && (
            <>
              <HubCard
                icon={<TrendingUp size={22} />}
                title="Readiness & Reassessment"
                text="Track your readiness score, explore matching career paths, and take skill reassessments."
                action="View readiness"
                onClick={() => onOpenSection('readiness')}
              />
              <HubCard
                icon={<Users size={22} />}
                title="Connect With Mentor"
                text="Request 1-on-1 guidance with your preferred mode, language, and purpose."
                action="Connect now"
                onClick={() => onOpenSection('mentor')}
              />
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function ProgressRing({ percent }: Readonly<{ percent: number }>) {
  const r = 42;
  const length = 2 * Math.PI * r;
  return (
    <div className="relative h-28 w-28 shrink-0" role="img" aria-label={`${percent}% of your roadmap completed`}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--border)" strokeWidth="9" />
        {percent > 0 && (
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke="var(--primary)"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={length}
            strokeDashoffset={length * (1 - percent / 100)}
          />
        )}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-2xl font-bold tabular-nums text-[var(--text)]">
        {percent}%
      </span>
    </div>
  );
}

function HubCard({
  icon,
  title,
  text,
  action,
  onClick,
}: Readonly<{ icon: ReactNode; title: string; text: string; action: string; onClick: () => void }>) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex h-full flex-col items-start gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-left shadow-sm transition hover:border-[var(--primary)]/50 hover:shadow-md"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)] transition group-hover:bg-[var(--primary)] group-hover:text-white">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold text-[var(--text)]">{title}</span>
        <span className="mt-1.5 block text-sm leading-relaxed text-[var(--textSecondary)]">{text}</span>
      </span>
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--primary)]">
        {action}
        <ArrowRight size={15} className="transition group-hover:translate-x-0.5" />
      </span>
    </button>
  );
}
