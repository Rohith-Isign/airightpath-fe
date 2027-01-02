import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, ClipboardCheck, Clock, Code2, Map as MapIcon, Sparkles, Target } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import { useLearningAlerts } from '@/contexts/LearningAlertsContext';
import type { LearningAlert, LearningDashboard } from '@/types/learning.types';
import { formatDateTime } from '@/utils/format.utils';

/** Learn's home: where you are, what is waiting for you, and the ways to study. */
export function LearnHub({
  dashboard,
  onRoadmap,
  onSkills,
}: Readonly<{ dashboard: LearningDashboard; onRoadmap: () => void; onSkills: () => void }>) {
  const navigate = useNavigate();
  const here = useLocation();
  const { tests } = useLearningAlerts();
  return (
    <div className="space-y-6">
      <RoadmapHero dashboard={dashboard} onOpen={onRoadmap} />

      {tests.length > 0 && (
        <section className="space-y-3" aria-labelledby="learn-todo">
          <h2 id="learn-todo" className="text-lg font-bold text-[var(--text)]">
            To do
          </h2>
          <ul className="space-y-3">
            {tests.map((t) => (
              <AssignedTest
                key={t.id}
                test={t}
                onOpen={() => navigate(ROUTES.CANDIDATE.learnRoadmap(t.jobPrefix ?? undefined))}
              />
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3" aria-labelledby="learn-more">
        <h2 id="learn-more" className="text-lg font-bold text-[var(--text)]">
          Study and practise
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <HubCard
            icon={<Target size={22} />}
            title="Job-ready skills"
            text="Step-by-step roadmaps, lessons and practice for every role and skill."
            action="Explore skills"
            onClick={onSkills}
          />
          <HubCard
            icon={<Code2 size={22} />}
            title="My coding results"
            text="Your code, score and test cases for every practice, weekly and final coding test."
            action="View results"
            onClick={() =>
              navigate(ROUTES.CANDIDATE.LEARN_CODING_RESULTS, { state: { backTo: here.pathname + here.search } })
            }
          />
        </div>
      </section>
    </div>
  );
}

function RoadmapHero({ dashboard, onOpen }: Readonly<{ dashboard: LearningDashboard; onOpen: () => void }>) {
  const { jobs, topicsTotal, topicsCompleted, topicsInProgress } = dashboard;
  const planned = jobs.filter((j) => j.hasPlan);
  const hasPlan = planned.length > 0 && topicsTotal > 0;
  const percent = hasPlan ? Math.round((topicsCompleted * 100) / topicsTotal) : 0;
  const waiting = jobs.length === 0 && (dashboard.jobsAwaitingRelease ?? 0) > 0;

  let title: string;
  let text: string;
  let action: string;
  if (hasPlan) {
    title = percent === 100 ? 'Every topic completed' : topicsCompleted > 0 ? 'Keep going' : 'Your roadmap is ready';
    text =
      percent === 100
        ? 'Take the final test to finish your roadmap, or re-test a topic to keep it fresh.'
        : 'Read a lesson, practise, then pass its test to complete the topic.';
    action =
      percent === 100
        ? 'Open my roadmap'
        : topicsCompleted + topicsInProgress > 0
          ? 'Continue learning'
          : 'Start learning';
  } else if (jobs.length > 0) {
    title = 'Turn your interview results into a study plan';
    text = 'Your results are released. Build a roadmap with the skills to improve, in the order to learn them.';
    action = 'Build my roadmap';
  } else {
    title = waiting ? 'Your results are waiting for approval' : 'Your roadmap starts with your results';
    text = waiting
      ? 'Your roadmap opens here as soon as your administrator releases them. Until then, start with Job-ready skills.'
      : 'It opens here once your administrator releases your assessment or interview results. Until then, start with Job-ready skills.';
    action = 'Check access';
  }

  return (
    <section className="overflow-hidden rounded-3xl border border-[var(--primary)]/20 bg-gradient-to-br from-[var(--primary)]/10 via-[var(--surface)] to-[var(--surface)] p-5 shadow-sm sm:p-8">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
        {hasPlan ? (
          <ProgressRing percent={percent} />
        ) : (
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary)] text-white">
            {jobs.length > 0 ? <Sparkles size={30} /> : <MapIcon size={30} />}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[var(--primary)]">
            My interview roadmap{planned.length === 1 && hasPlan ? ` · ${planned[0].jobTitle}` : ''}
          </p>
          <h2 className="mt-1 text-2xl font-bold text-[var(--text)] sm:text-3xl">{title}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--textSecondary)]">{text}</p>
          {hasPlan && (
            <p className="mt-3 text-sm text-[var(--text)]">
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
            </p>
          )}
        </div>
        <Button size="lg" className="w-full shrink-0 sm:w-auto" rightIcon={<ArrowRight size={18} />} onClick={onOpen}>
          {action}
        </Button>
      </div>
    </section>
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

function AssignedTest({ test, onOpen }: Readonly<{ test: LearningAlert; onOpen: () => void }>) {
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-[var(--warning)]/40 bg-[var(--warning)]/5 p-4 sm:flex-row sm:items-center">
      <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--warning)]/15 text-[var(--warning)] sm:flex">
        <ClipboardCheck size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-bold text-[var(--text)]">
          {test.title}
          {test.jobPrefix && <span className="font-normal text-[var(--textSecondary)]"> · {test.jobPrefix}</span>}
        </p>
        <p className="text-sm text-[var(--textSecondary)]">{test.detail}</p>
        {test.dueAt && (
          <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-[var(--warning)]">
            <Clock size={14} /> Start before {formatDateTime(test.dueAt)}
          </p>
        )}
      </div>
      <Button variant="outline" className="w-full shrink-0 sm:w-auto" onClick={onOpen}>
        Go to test
      </Button>
    </li>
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
      className="group flex items-start gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-left shadow-sm transition hover:border-[var(--primary)] hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-base font-bold text-[var(--text)]">{title}</span>
        <span className="mt-1 block text-sm leading-relaxed text-[var(--textSecondary)]">{text}</span>
        <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--primary)]">
          {action}
          <ArrowRight size={16} className="transition group-hover:translate-x-0.5" />
        </span>
      </span>
    </button>
  );
}
