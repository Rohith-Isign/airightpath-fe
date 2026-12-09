import { LearnPage } from '@/pages/candidate/LearnPage';

/** Deep-link wrapper that opens the unified Learning Module on the Career Plans & Reassessment plan. */
export function CareerPage() {
  return <LearnPage initialPlan="career" />;
}
