import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, CircleDot, Hourglass, Loader2, Lock, Sprout } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import { useCachedLoad } from '@/hooks/useCachedLoad';
import { learningService } from '@/services/learning.service';
import type { SubjectCard } from '@/types/practice.types';

/** A skill counts as done once most of its practice is solved. */
const DONE_AT = 80;
/** About an hour a day: one week per skill at the start, a little less once it is under way. */
const WEEKS_PER_SKILL = 2;

type StepState = 'done' | 'current' | 'next';

/**
 * Learn → My interview roadmap, for a candidate with no released results yet
 * (a fresher starting out, or one whose interview has not happened).
 *
 * The roadmap is the core skills fresher hiring tests, in the order the skill map
 * lists them, each Basics → Intermediate → Advanced. Progress comes from their own
 * practice, so it moves as they learn. Once a result is released, the page shows
 * the interview roadmap built from it instead.
 */
export function StarterRoadmap({ awaitingRelease }: { awaitingRelease: number }) {
  const navigate = useNavigate();
  const here = useLocation();
  const { data: hub, error, reload } = useCachedLoad('practice:hub', learningService.practice.getHub);

  const steps = useMemo(() => {
    const core = (hub?.subjects ?? []).filter((s) => s.essential);
    const list = core.length > 0 ? core : (hub?.subjects ?? []).slice(0, 6);
    let currentGiven = false;
    return list.map((s, i) => {
      let state: StepState = s.percentSolved >= DONE_AT ? 'done' : 'next';
      if (state === 'next' && !currentGiven) {
        state = 'current';
        currentGiven = true;
      }
      return { subject: s, state, week: i * WEEKS_PER_SKILL + 1 };
    });
  }, [hub]);

  if (!hub) {
    return error ? (
      <div className="rounded-lg border border-[var(--error)] p-3 text-sm text-[var(--error)]" role="alert">
        Could not load your starter roadmap.{' '}
        <button type="button" className="underline" onClick={() => void reload()}>
          Retry
        </button>
      </div>
    ) : (
      <div className="flex justify-center py-16" role="status" aria-label="Loading roadmap">
        <Loader2 className="h-7 w-7 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  const open = (s: SubjectCard) =>
    navigate(ROUTES.CANDIDATE.learnSkills(s.key, undefined, here.pathname + here.search));
  const current = steps.find((s) => s.state === 'current') ?? null;
  const done = steps.filter((s) => s.state === 'done').length;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-[var(--textSecondary)]">Learning › My interview roadmap</p>
        <h2 className="mt-1 text-2xl font-extrabold text-[var(--text)] sm:text-3xl">Your starter roadmap</h2>
        <p className="mt-1 text-sm text-[var(--textSecondary)]">
          No interview yet? Start here. The skills every fresher interview tests, in the order to learn them.
        </p>
      </div>

      {awaitingRelease > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3 text-sm text-[var(--text)]">
          <Hourglass size={18} className="mt-0.5 shrink-0 text-[var(--warning)]" />
          <span>
            Your interview results are waiting to be released by your administrator. When they are, this page turns into
            your personal interview roadmap, built from your own answers. Keep going here until then.
          </span>
        </div>
      )}

      {current && (
        <section className="flex flex-col gap-4 rounded-2xl border border-[var(--primary)]/30 bg-[color-mix(in_srgb,var(--primary)_6%,var(--background))] p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-[var(--primary)]">Your next step</p>
            <p className="mt-1 text-lg font-bold text-[var(--text)]">Learn {current.subject.title}</p>
            <p className="mt-0.5 text-sm text-[var(--textSecondary)]">{current.subject.why}</p>
            <p className="mt-2 text-xs text-[var(--textSecondary)]">
              {done} of {steps.length} skills done
            </p>
          </div>
          <Button rightIcon={<ArrowRight size={16} />} onClick={() => open(current.subject)} className="shrink-0">
            {current.subject.percentSolved > 0 ? 'Continue' : 'Start'}
          </Button>
        </section>
      )}

      <section className="space-y-3">
        <h3 className="text-xl font-bold text-[var(--text)]">Your step-by-step plan</h3>
        <ol className="relative space-y-3 border-l-2 border-[var(--border)] pl-6">
          {steps.map(({ subject: s, state, week }, i) => (
            <li key={s.key} className="relative">
              <span
                className={`absolute -left-[33px] top-4 flex h-6 w-6 items-center justify-center rounded-full border-2 bg-[var(--background)] ${
                  state === 'done'
                    ? 'border-[var(--success)] text-[var(--success)]'
                    : state === 'current'
                      ? 'border-[var(--primary)] text-[var(--primary)]'
                      : 'border-[var(--border)] text-[var(--textSecondary)]'
                }`}
              >
                {state === 'done' ? (
                  <CheckCircle2 size={14} />
                ) : state === 'current' ? (
                  <CircleDot size={14} />
                ) : (
                  <Lock size={11} />
                )}
              </span>
              <button
                type="button"
                onClick={() => open(s)}
                className={`group w-full rounded-xl border p-4 text-left transition hover:border-[var(--primary)] ${
                  state === 'current'
                    ? 'border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_4%,var(--background))]'
                    : 'border-[var(--border)] bg-[var(--background)]'
                }`}
              >
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-base font-bold text-[var(--text)]">
                    {i + 1}. {s.title}
                    {state === 'current' && (
                      <span className="ml-2 rounded-full bg-[var(--primary)] px-2 py-0.5 align-middle text-[10px] font-bold uppercase text-white">
                        You are here
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-[var(--textSecondary)]">
                    {state === 'done' ? 'Done' : `Week ${week}–${week + WEEKS_PER_SKILL - 1}`}
                  </span>
                </span>
                <span className="mt-1 block text-sm text-[var(--textSecondary)]">{s.tagline}</span>
                <span className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-[var(--textSecondary)]">
                  <span className="rounded-md bg-[var(--primary)]/10 px-1.5 py-0.5 font-medium text-[var(--primary)]">
                    Basics
                  </span>
                  →
                  <span className="rounded-md bg-[var(--primary)]/10 px-1.5 py-0.5 font-medium text-[var(--primary)]">
                    Intermediate
                  </span>
                  →
                  <span className="rounded-md bg-[var(--primary)]/10 px-1.5 py-0.5 font-medium text-[var(--primary)]">
                    Advanced
                  </span>
                  <span className="ml-1">· {s.topics} chapters</span>
                </span>
                <span className="mt-3 flex items-center gap-3">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--border)]">
                    <span
                      className="block h-full rounded-full bg-[var(--primary)]"
                      style={{ width: `${Math.min(100, s.percentSolved)}%` }}
                    />
                  </span>
                  <span className="text-xs font-semibold text-[var(--text)] tabular-nums">{s.percentSolved}%</span>
                  <ArrowRight
                    size={14}
                    className="text-[var(--primary)] transition group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </span>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <div className="flex items-start gap-3 rounded-xl border border-dashed border-[var(--border)] p-4 text-sm text-[var(--textSecondary)]">
        <Sprout size={18} className="mt-0.5 shrink-0 text-[var(--primary)]" />
        <span>
          After your first assessment or interview is scored and released, your roadmap is rebuilt from your own
          answers: high-focus topics on exactly the skills you missed, round by round.
        </span>
      </div>
    </div>
  );
}
