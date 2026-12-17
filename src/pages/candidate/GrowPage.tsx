import { LearnPage } from '@/pages/candidate/LearnPage';

/** Deep-link wrapper that opens the unified Learning Module on the Grow (AI Professor) plan. */
export function GrowPage() {
  return <LearnPage initialPlan="grow" />;
}
