export const ROUTES = {
  PUBLIC: {
    HOME: '/',
    LOGIN: '/login',
    REGISTER: '/register',
    FORGOT_PASSWORD: '/forgot-password',
    RESET_PASSWORD: '/reset-password',
    ABOUT: '/about',
    CONTACT: '/contact',
    PUBLIC_SHOWCASE: '/showcase',
    PUBLIC_PROFILE: '/showcase/:slug',
    publicProfile: (slug: string) => `/showcase/${encodeURIComponent(slug)}`,
  },
  ADMIN: {
    DASHBOARD: '/admin/dashboard',
    JOBS: '/admin/jobs',
    JOBS_CREATE: '/admin/jobs/create',
    JOBS_EDIT: '/admin/jobs/:jobPrefix/edit',
    JOBS_VIEW: '/admin/jobs/:jobPrefix/view',
    jobsView: (jobPrefix: string) => `/admin/jobs/${encodeURIComponent(jobPrefix)}/view`,
    jobsEdit: (jobPrefix: string) => `/admin/jobs/${encodeURIComponent(jobPrefix)}/edit`,
    CANDIDATES: '/admin/candidates',
    USERS: '/admin/users',
    RELEASE_ACCESS: '/admin/release-access',
    MENTOR_REQUESTS: '/admin/mentor-requests',
    LEARNING_PROGRESS: '/admin/learning-progress',
    QUESTION_BANK: '/admin/question-bank',
    userDetail: (email: string) => `/admin/users/${encodeURIComponent(email)}`,
    ATS: '/admin/ats',
    ATS_BATCH: '/admin/ats/batch',
    ASSESSMENTS_ASSIGN: '/admin/assessments/assign',
    ASSESSMENTS_UPLOAD: '/admin/assessments/upload',
    ASSESSMENTS_RESULTS: '/admin/assessments/results',
    // One candidate's interview, every round, as a page rather than a modal —
    // it holds full transcripts and per-area scores, which a dialog cannot show
    // and which reviewers need to link to and come back to.
    INTERVIEW_RESULT_DETAIL: '/admin/interviews/results/:jobPrefix/:email',
    interviewResultDetail: (jobPrefix: string, email: string) =>
      `/admin/interviews/results/${encodeURIComponent(jobPrefix)}/${encodeURIComponent(email)}`,
    CANDIDATE_RESULT_DETAIL: '/admin/assessments/results/:jobPrefix/:email',
    candidateResultDetail: (jobPrefix: string, email: string) =>
      `/admin/assessments/results/${encodeURIComponent(jobPrefix)}/${encodeURIComponent(email)}`,
    INTERVIEWS_SCHEDULE: '/admin/interviews/schedule',
    INTERVIEWS_RESULTS: '/admin/interviews/results',
    PROMPTS: '/admin/prompts',
    PROFILE: '/admin/profile',
    CHANGE_PASSWORD: '/admin/change-password',
    /**
     * Test Mode — a sandbox that replays the candidate experience for each
     * assessment and interview stage. Everything it does lives in React state
     * and is gone on refresh; nothing is written to the backend.
     */
    TEST_MODE: '/admin/test-mode',
    TEST_MODE_APTITUDE: '/admin/test-mode/aptitude',
    TEST_MODE_CODING: '/admin/test-mode/coding',
    TEST_MODE_INTERVIEW_TECHNICAL: '/admin/test-mode/interview/technical',
    TEST_MODE_INTERVIEW_BEHAVIORAL: '/admin/test-mode/interview/behavioral',
  },
  CANDIDATE: {
    DASHBOARD: '/candidate/dashboard',
    PROFILE: '/candidate/profile',
    CHANGE_PASSWORD: '/candidate/change-password',
    RESUME: '/candidate/resume',
    EVENTS: '/candidate/events',
    APPLICATIONS: '/candidate/applications',
    APPLY: '/candidate/apply',
    APPLY_JOB: '/candidate/apply/:jobPrefix',
    ASSESSMENTS: '/candidate/assessments',
    INSTRUCTIONS: '/candidate/instructions',
    EXAM_APTITUDE: '/candidate/exam/aptitude',
    EXAM_CODING: '/candidate/exam/coding',
    INTERVIEWS: '/candidate/interviews',
    INTERVIEW: '/candidate/interview',
    INTERVIEW_DEMO: '/candidate/interview/demo',
    INTERVIEW_SUMMARY: '/candidate/interview/summary',
    RESULTS: '/candidate/results',
    RESULT_DETAIL: '/candidate/results/:id',
    SKILL_GAP: '/candidate/results/skill-gap',
    /** Learn's hub: the two things it offers, and nothing else. */
    LEARN: '/candidate/learn',
    learnForJob: (jobPrefix: string) => `/candidate/learn/roadmap?jobPrefix=${encodeURIComponent(jobPrefix)}`,
    /** Learn → My interview roadmap, a page of its own. */
    LEARN_ROADMAP: '/candidate/learn/roadmap',
    learnRoadmap: (jobPrefix?: string) =>
      `/candidate/learn/roadmap${jobPrefix ? `?jobPrefix=${encodeURIComponent(jobPrefix)}` : ''}`,
    /** Learn → Job-ready skills, a page of its own. */
    LEARN_SKILLS: '/candidate/learn/skills',
    LEARN_CODING_RESULTS: '/candidate/learn/coding-results',
    GROW: '/candidate/grow',
    growForJob: (jobPrefix: string) => `/candidate/grow?jobPrefix=${encodeURIComponent(jobPrefix)}`,
    CAREER: '/candidate/career',
    careerForJob: (jobPrefix: string) => `/candidate/career?jobPrefix=${encodeURIComponent(jobPrefix)}`,
    /** Learn → Job-ready skills; optionally one skill and topic. */
    /** Learn → Job-ready skills; optionally one skill and topic, and `back` (a /candidate/ URL) for the ← button. */
    learnSkills: (subject?: string, topic?: string, back?: string) => {
      const q = [
        subject ? `subject=${encodeURIComponent(subject)}` : '',
        topic ? `ptopic=${encodeURIComponent(topic)}` : '',
        back ? `back=${encodeURIComponent(back)}` : '',
      ].filter(Boolean);
      return `/candidate/learn/skills${q.length ? `?${q.join('&')}` : ''}`;
    },
    /** Old address of Communication skills; it now lives in Grow as its own section. */
    COMMUNICATION: '/candidate/learn/communication',
    /** Grow → Communication section; optionally a tab (listening, speaking…) and an open exercise. */
    communication: (tab?: string, attempt?: string) =>
      `/candidate/grow?section=communication${tab ? `&tab=${encodeURIComponent(tab)}` : ''}${attempt ? `&attempt=${encodeURIComponent(attempt)}` : ''}`,
    PRACTICE_ITEM: '/candidate/learn/practice/:itemId',
    practiceItem: (itemId: string) => `/candidate/learn/practice/${encodeURIComponent(itemId)}`,
  },
  ERRORS: {
    UNAUTHORIZED: '/unauthorized',
    FORBIDDEN: '/forbidden',
  },
} as const;

/** Relative apply path for a specific job, e.g. `/candidate/apply/DEV-2024-001`. */
export function applyJobPath(jobPrefix: string): string {
  return `/candidate/apply/${encodeURIComponent(jobPrefix)}`;
}

/** Absolute, shareable apply URL for a specific job (includes the current origin). */
export function applyJobUrl(jobPrefix: string): string {
  return `${window.location.origin}${applyJobPath(jobPrefix)}`;
}

/**
 * The route a signed-in user belongs on when no specific destination was asked
 * for — after login, or when they land on a public/auth-only page. Admins get
 * the admin dashboard, everyone else the candidate one.
 */
export function getDefaultDashboard(roles: readonly string[]): string {
  const isAdmin = roles.some((r) => r === 'ADMIN' || r === 'SUPER_ADMIN');
  return isAdmin ? ROUTES.ADMIN.DASHBOARD : ROUTES.CANDIDATE.DASHBOARD;
}

/** Routes a signed-in user must never be redirected back onto. */
const AUTH_ONLY_PATHS: readonly string[] = [
  ROUTES.PUBLIC.HOME,
  ROUTES.PUBLIC.LOGIN,
  ROUTES.PUBLIC.REGISTER,
  ROUTES.PUBLIC.FORGOT_PASSWORD,
  ROUTES.PUBLIC.RESET_PASSWORD,
  ROUTES.ERRORS.UNAUTHORIZED,
  ROUTES.ERRORS.FORBIDDEN,
];

/**
 * Where to send a user after they sign in: back to the page that bounced them
 * to login, or their role's dashboard. `from` is ignored when it points at an
 * auth page, which would otherwise bounce them straight back to login.
 */
export function resolvePostLoginPath(roles: readonly string[], from?: string | null): string {
  if (from && from.startsWith('/') && !from.startsWith('//') && !AUTH_ONLY_PATHS.includes(from.split('?')[0])) {
    // Only somewhere this user may go: an admin page for an admin, a candidate page for a candidate. A link meant for
    // the other side lands on their own dashboard rather than a "forbidden" page.
    const isAdmin = roles.some((r) => r === 'ADMIN' || r === 'SUPER_ADMIN');
    const area = from.split('/')[1];
    if ((area === 'admin' && !isAdmin) || (area === 'candidate' && isAdmin)) {
      return getDefaultDashboard(roles);
    }
    return from;
  }
  return getDefaultDashboard(roles);
}
