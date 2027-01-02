import type {
  RoadmapCategory,
  RoadmapCategoryId,
  RoadmapDefinition,
  RoadmapNodeDef,
  RoadmapProject,
  RoadmapSectionDef,
} from './roadmap.types';

export const ROADMAP_CATEGORIES: RoadmapCategory[] = [
  { id: 'all', label: 'All Roadmaps' },
  { id: 'beginners', label: 'Absolute Beginners' },
  { id: 'web', label: 'Web Development' },
  { id: 'frameworks', label: 'Frameworks' },
  { id: 'languages', label: 'Languages / Platforms' },
  { id: 'ai-ml', label: 'AI & Machine Learning' },
  { id: 'devops', label: 'DevOps' },
  { id: 'mobile', label: 'Mobile Development' },
  { id: 'databases', label: 'Databases' },
  { id: 'cs', label: 'Computer Science' },
  { id: 'management', label: 'Management' },
  { id: 'game', label: 'Game Development' },
  { id: 'design', label: 'Design' },
  { id: 'blockchain', label: 'Blockchain' },
  { id: 'cybersecurity', label: 'Cyber Security' },
  { id: 'best-practices', label: 'Best Practices' },
];

const n = (
  id: string,
  title: string,
  extra: Partial<Omit<RoadmapNodeDef, 'id' | 'title'>> = {},
): RoadmapNodeDef => ({
  id,
  title,
  recommendation: extra.recommendation ?? 'recommended',
  ...extra,
});

// ── 1. React Developer (faithful to screenshots 4, 5, 6) ────────────────────
const REACT_ROADMAP: RoadmapDefinition = {
  id: 'react',
  title: 'React Developer',
  subtitle: 'Everything that is there to learn about React and the ecosystem in 2026.',
  spineTitle: 'React',
  categories: ['frameworks', 'web'],
  primaryGroup: 'frameworks',
  subjectKey: 'react',
  prerequisite: {
    label: 'JavaScript Roadmap',
    linkedRoadmapId: 'javascript',
    subjectKey: 'javascript',
  },
  topNotes: {
    left: {
      side: 'left',
      text: 'There used to be "Class Components" which React doesn’t recommend any more. You don’t need to learn about them but you might still notice them in some legacy projects.',
    },
    right: {
      side: 'right',
      text: 'Make sure to learn the "Beginner" topics of the JavaScript roadmap before you start learning React.',
      linkLabel: 'Open JavaScript Roadmap',
      linkedRoadmapId: 'javascript',
    },
  },
  sections: [
    {
      id: 'cli-tools',
      milestone: n('react-cli-tools', 'CLI Tools', {
        recommendation: 'none',
        summary: 'Modern scaffolding and dev servers for React apps.',
      }),
      rightBranches: [
        {
          id: 'cli-group',
          nodes: [
            n('react-vite', 'Vite', { detailKey: 'vite', subjectKey: 'react', topicKey: 'react-intro' }),
          ],
        },
      ],
    },
    {
      id: 'components',
      milestone: n('react-components', 'Components', {
        recommendation: 'none',
        subjectKey: 'react',
        topicKey: 'react-components',
        summary: 'Reusable UI building blocks that compose modern React apps.',
      }),
      leftBranches: [
        {
          id: 'component-basics',
          label: 'Component Basics',
          labelPosition: 'bottom',
          headerNode: n('react-functional-components', 'Functional Components', {
            detailKey: 'functional-components',
            subjectKey: 'react',
            topicKey: 'react-components',
          }),
          nodes: [
            n('react-jsx', 'JSX', { detailKey: 'jsx', subjectKey: 'react', topicKey: 'react-intro' }),
            n('react-props-vs-state', 'Props vs State', {
              detailKey: 'props-vs-state',
              subjectKey: 'react',
              topicKey: 'react-state',
            }),
            n('react-conditional-rendering', 'Conditional Rendering', {
              subjectKey: 'react',
              topicKey: 'react-lists',
            }),
            n('react-composition', 'Composition', { subjectKey: 'react', topicKey: 'react-components' }),
          ],
        },
      ],
      rightBranches: [
        {
          id: 'component-concepts',
          nodes: [
            n('react-lifecycle', 'Component Lifecycle', { subjectKey: 'react', topicKey: 'react-effects' }),
            n('react-lists-keys', 'Lists and Keys', { subjectKey: 'react', topicKey: 'react-lists' }),
            n('react-render-props', 'Render Props', { recommendation: 'optional' }),
            n('react-refs', 'Refs', { subjectKey: 'react', topicKey: 'react-hooks' }),
            n('react-events', 'Events', { subjectKey: 'react', topicKey: 'react-events' }),
            n('react-hoc', 'High Order Components', { recommendation: 'optional' }),
          ],
        },
      ],
    },
    {
      id: 'rendering',
      milestone: n('react-rendering', 'Rendering', {
        recommendation: 'none',
        subjectKey: 'react',
        topicKey: 'react-performance',
        summary: 'Reconciliation, Virtual DOM, batching, and commit phases.',
      }),
    },
    {
      id: 'hooks',
      milestone: n('react-hooks', 'Hooks', {
        recommendation: 'none',
        subjectKey: 'react',
        topicKey: 'react-hooks',
        summary: 'Reuse stateful logic and side effects in functional components.',
      }),
      leftBranches: [
        {
          id: 'common-hooks',
          label: 'Common Hooks',
          labelPosition: 'bottom',
          nodes: [
            n('react-custom-hooks', 'Creating Custom Hooks', { subjectKey: 'react', topicKey: 'react-custom-hooks' }),
            n('react-hooks-best-practices', 'Hooks Best Practices', { subjectKey: 'react', topicKey: 'react-custom-hooks' }),
          ],
        },
      ],
      rightBranches: [
        {
          id: 'basic-hooks',
          label: 'Basic Hooks',
          labelPosition: 'top',
          columns: 2,
          nodes: [
            n('react-usestate', 'useState', { detailKey: 'usestate', subjectKey: 'react', topicKey: 'react-state' }),
            n('react-useeffect', 'useEffect', { detailKey: 'useeffect', subjectKey: 'react', topicKey: 'react-effects' }),
            n('react-usecallback', 'useCallback', { subjectKey: 'react', topicKey: 'react-hooks' }),
            n('react-useref', 'useRef', { subjectKey: 'react', topicKey: 'react-hooks' }),
            n('react-usereducer', 'useReducer', { subjectKey: 'react', topicKey: 'react-hooks' }),
            n('react-usememo', 'useMemo', { subjectKey: 'react', topicKey: 'react-hooks' }),
            n('react-usecontext', 'useContext', { subjectKey: 'react', topicKey: 'react-lifting' }),
          ],
        },
      ],
    },
    {
      id: 'routing',
      milestone: n('react-routing-milestone', 'Routing', {
        recommendation: 'none',
        subjectKey: 'react',
        topicKey: 'react-router',
      }),
      leftBranches: [
        {
          id: 'routers-left',
          nodes: [
            n('react-router', 'React Router', { subjectKey: 'react', topicKey: 'react-router' }),
          ],
        },
      ],
      rightBranches: [
        {
          id: 'routers-right',
          nodes: [
            n('react-tanstack-router', 'TanStack Router', { recommendation: 'alternative' }),
          ],
        },
      ],
    },
    {
      id: 'state-management',
      milestone: n('react-state-mgmt', 'State Management', {
        recommendation: 'none',
        subjectKey: 'react',
        topicKey: 'react-redux',
      }),
      rightBranches: [
        {
          id: 'state-libs',
          label: 'Popular Libraries',
          labelPosition: 'top',
          columns: 2,
          nodes: [
            n('react-zustand', 'Zustand', { recommendation: 'recommended' }),
            n('react-redux-toolkit', 'Redux Toolkit', { subjectKey: 'react', topicKey: 'react-redux', recommendation: 'alternative' }),
            n('react-context-api', 'Context API', { subjectKey: 'react', topicKey: 'react-lifting' }),
            n('react-jotai', 'Jotai', { recommendation: 'alternative' }),
          ],
        },
      ],
    },
    {
      id: 'api-calls',
      milestone: n('react-api-calls', 'API Calls', {
        recommendation: 'none',
        summary: 'Data fetching, caching, mutations, and optimistic UI.',
      }),
      leftBranches: [
        {
          id: 'api-left',
          nodes: [
            n('react-fetch-axios', 'Fetch & Axios', { subjectKey: 'web', topicKey: 'web-storage-fetch' }),
          ],
        },
      ],
      rightBranches: [
        {
          id: 'api-right',
          nodes: [
            n('react-tanstack-query', 'TanStack Query', { recommendation: 'recommended' }),
            n('react-swr', 'SWR', { recommendation: 'alternative' }),
          ],
        },
      ],
    },
    {
      id: 'styling-forms',
      milestone: n('react-forms-milestone', 'Forms & Styling', {
        recommendation: 'none',
        subjectKey: 'react',
        topicKey: 'react-forms',
      }),
      leftBranches: [
        {
          id: 'forms-left',
          nodes: [
            n('react-hook-form', 'React Hook Form', { recommendation: 'recommended' }),
            n('react-zod', 'Zod Validation', { recommendation: 'recommended' }),
          ],
        },
      ],
      rightBranches: [
        {
          id: 'styling-right',
          nodes: [
            n('react-tailwind', 'Tailwind CSS', { subjectKey: 'web', topicKey: 'web-frameworks' }),
            n('react-css-modules', 'CSS Modules', { recommendation: 'optional' }),
          ],
        },
      ],
    },
    {
      id: 'testing',
      milestone: n('react-testing-milestone', 'Testing', {
        recommendation: 'none',
        subjectKey: 'react',
        topicKey: 'react-testing',
      }),
      rightBranches: [
        {
          id: 'testing-tools',
          nodes: [
            n('react-vitest', 'Vitest / Jest', { subjectKey: 'react', topicKey: 'react-testing' }),
            n('react-rtl', 'React Testing Library', { subjectKey: 'react', topicKey: 'react-testing' }),
            n('react-playwright', 'Playwright (E2E)', { recommendation: 'optional' }),
          ],
        },
      ],
    },
    {
      id: 'frameworks',
      milestone: n('react-frameworks', 'Frameworks', {
        recommendation: 'none',
        summary: 'Full-stack React frameworks with SSR, streaming, and routing.',
      }),
      leftBranches: [
        {
          id: 'meta-left',
          nodes: [
            n('react-nextjs', 'Next.js', { linkedRoadmapId: 'nextjs', recommendation: 'recommended' }),
          ],
        },
      ],
      rightBranches: [
        {
          id: 'meta-right',
          nodes: [
            n('react-remix', 'Remix / React Router 7', { recommendation: 'alternative' }),
          ],
        },
      ],
    },
  ],
  projects: [
    {
      id: 'p-task-board',
      title: 'Interactive Kanban Task Board',
      difficulty: 'Beginner',
      estimatedHours: '6–8 hrs',
      description: 'Build a multi-column task board with filtering, local storage persistence, and inline editing.',
      skills: ['useState', 'Lists & Keys', 'Props vs State', 'Forms'],
      requirements: [
        'Create, edit, delete, and move tasks between To Do, In Progress, and Done',
        'Persist board state cleanly in localStorage',
        'Add search and priority filters without mutating source state',
      ],
    },
    {
      id: 'p-movie-explorer',
      title: 'API Search & Favorites Dashboard',
      difficulty: 'Intermediate',
      estimatedHours: '10–14 hrs',
      description: 'Consume a public REST API with debounced search, loading skeletons, error states, and detail routes.',
      skills: ['useEffect', 'React Router', 'TanStack Query', 'Custom Hooks'],
      requirements: [
        'Debounce search input with a reusable custom hook',
        'Handle loading, empty, and error states gracefully',
        'Support shareable URL query params and bookmarking',
      ],
    },
    {
      id: 'p-analytics-app',
      title: 'Full-Featured E-Commerce Storefront',
      difficulty: 'Advanced',
      estimatedHours: '20+ hrs',
      description: 'Build a performant storefront with cart state, validated checkout, code splitting, and tests.',
      skills: ['Zustand / Redux', 'React Hook Form', 'Zod', 'Testing'],
      requirements: [
        'Add product variants, cart drawer, and promo code logic',
        'Validate checkout form with React Hook Form + Zod',
        'Write unit and integration tests for cart calculations',
      ],
    },
  ],
};

// ── 2. Frontend Developer (complete roadmap with Git!) ──────────────────────
const FRONTEND_ROADMAP: RoadmapDefinition = {
  id: 'frontend',
  title: 'Frontend Developer',
  subtitle: 'Step by step guide to becoming a modern frontend developer in 2026.',
  spineTitle: 'Frontend',
  categories: ['web', 'beginners'],
  primaryGroup: 'web',
  subjectKey: 'web',
  topNotes: {
    left: {
      side: 'left',
      text: 'Start from the top and follow the solid blue line. Click any skill box (like Git, HTML, or React) to open its detailed guide, commands, interview Q&As, and free resources.',
    },
    right: {
      side: 'right',
      text: 'Already comfortable with HTML, CSS & JavaScript? Jump straight to the React Developer roadmap.',
      linkLabel: 'Open React Roadmap',
      linkedRoadmapId: 'react',
    },
  },
  sections: [
    {
      id: 'fe-internet',
      milestone: n('fe-internet-node', 'Internet', {
        detailKey: 'http',
        recommendation: 'none',
        subjectKey: 'web',
        topicKey: 'web-http',
      }),
      rightBranches: [
        {
          id: 'fe-internet-list',
          nodes: [
            n('fe-how-internet', 'How does the internet work?', { detailKey: 'http', subjectKey: 'web', topicKey: 'web-http' }),
            n('fe-http', 'What is HTTP?', { detailKey: 'http', subjectKey: 'web', topicKey: 'web-http' }),
            n('fe-domain-dns', 'DNS & Domain Names', { detailKey: 'http', subjectKey: 'cs-core', topicKey: 'cs-networks' }),
            n('fe-browsers', 'How Browsers Work', { detailKey: 'http', subjectKey: 'web', topicKey: 'web-http' }),
            n('fe-hosting', 'What is Hosting?', { recommendation: 'optional', subjectKey: 'devops', topicKey: 'devops-deploy' }),
          ],
        },
      ],
    },
    {
      id: 'fe-html',
      milestone: n('fe-html-node', 'HTML', {
        detailKey: 'html',
        recommendation: 'none',
        subjectKey: 'web',
        topicKey: 'web-html',
      }),
      leftBranches: [
        {
          id: 'fe-html-list',
          nodes: [
            n('fe-semantic-html', 'Semantic HTML', { detailKey: 'html', subjectKey: 'web', topicKey: 'web-html' }),
            n('fe-forms-validation', 'Forms & Validations', { detailKey: 'html', subjectKey: 'web', topicKey: 'web-forms' }),
            n('fe-a11y', 'Accessibility (a11y)', { subjectKey: 'web', topicKey: 'web-accessibility' }),
            n('fe-seo', 'SEO Basics', { recommendation: 'optional' }),
          ],
        },
      ],
    },
    {
      id: 'fe-css',
      milestone: n('fe-css-node', 'CSS', {
        detailKey: 'css',
        recommendation: 'none',
        subjectKey: 'web',
        topicKey: 'web-css',
      }),
      rightBranches: [
        {
          id: 'fe-css-list',
          nodes: [
            n('fe-css-layouts', 'Flexbox & CSS Grid', { detailKey: 'css', subjectKey: 'web', topicKey: 'web-layout' }),
            n('fe-responsive', 'Responsive Design', { detailKey: 'css', subjectKey: 'web', topicKey: 'web-layout' }),
            n('fe-positioning', 'Positioning & Z-Index', { detailKey: 'css', subjectKey: 'web', topicKey: 'web-positioning' }),
            n('fe-css-animations', 'Variables & Animations', { detailKey: 'css', subjectKey: 'web', topicKey: 'web-css-advanced' }),
          ],
        },
      ],
    },
    {
      id: 'fe-javascript',
      milestone: n('fe-js-node', 'JavaScript', {
        detailKey: 'javascript',
        recommendation: 'none',
        subjectKey: 'javascript',
        topicKey: 'js-basics',
        linkedRoadmapId: 'javascript',
      }),
      leftBranches: [
        {
          id: 'fe-js-list',
          nodes: [
            n('fe-js-syntax', 'ES6+ & Closures', { detailKey: 'javascript', subjectKey: 'javascript', topicKey: 'js-scope' }),
            n('fe-dom', 'DOM Manipulation', { subjectKey: 'web', topicKey: 'web-dom' }),
            n('fe-fetch', 'Fetch API & Async/Await', { detailKey: 'javascript', subjectKey: 'javascript', topicKey: 'js-async' }),
            n('fe-array-methods', 'map, filter & reduce', { detailKey: 'javascript', subjectKey: 'javascript', topicKey: 'js-array-methods' }),
          ],
        },
      ],
    },
    {
      id: 'fe-vcs',
      milestone: n('fe-vcs-node', 'Version Control Systems', {
        detailKey: 'git',
        recommendation: 'none',
        subjectKey: 'git',
        topicKey: 'git-intro',
        linkedRoadmapId: 'git-and-github',
      }),
      leftBranches: [
        {
          id: 'fe-vcs-git',
          label: 'Version Control',
          labelPosition: 'bottom',
          nodes: [
            n('fe-git', 'Git', {
              detailKey: 'git',
              recommendation: 'recommended',
              subjectKey: 'git',
              topicKey: 'git-intro',
              linkedRoadmapId: 'git-and-github',
              summary: 'Branching, commits, merging, rebasing, stashing, and resolving conflicts.',
            }),
          ],
        },
      ],
      rightBranches: [
        {
          id: 'fe-vcs-hosts',
          label: 'VCS Hosting',
          labelPosition: 'top',
          nodes: [
            n('fe-github', 'GitHub', {
              detailKey: 'github',
              recommendation: 'recommended',
              subjectKey: 'git',
              topicKey: 'git-collaboration',
              linkedRoadmapId: 'git-and-github',
            }),
            n('fe-gitlab', 'GitLab', { recommendation: 'alternative', subjectKey: 'git' }),
            n('fe-bitbucket', 'Bitbucket', { recommendation: 'optional', subjectKey: 'git' }),
          ],
        },
      ],
    },
    {
      id: 'fe-pkg',
      milestone: n('fe-pkg-node', 'Package Managers', { recommendation: 'none' }),
      rightBranches: [
        {
          id: 'fe-pkg-list',
          nodes: [
            n('fe-npm', 'npm', { recommendation: 'recommended', subjectKey: 'node', topicKey: 'node-npm' }),
            n('fe-pnpm', 'pnpm', { recommendation: 'alternative' }),
            n('fe-yarn', 'yarn', { recommendation: 'optional' }),
          ],
        },
      ],
    },
    {
      id: 'fe-frameworks',
      milestone: n('fe-fw-node', 'Pick a Framework', { recommendation: 'none' }),
      leftBranches: [
        {
          id: 'fe-fw-primary',
          nodes: [
            n('fe-react', 'React', {
              detailKey: 'react',
              recommendation: 'recommended',
              subjectKey: 'react',
              linkedRoadmapId: 'react',
            }),
            n('fe-vue', 'Vue.js', { recommendation: 'alternative', linkedRoadmapId: 'vue' }),
            n('fe-angular', 'Angular', { recommendation: 'alternative', linkedRoadmapId: 'angular' }),
            n('fe-svelte', 'Svelte', { recommendation: 'optional' }),
          ],
        },
      ],
      rightBranches: [
        {
          id: 'fe-css-fw',
          label: 'Writing CSS',
          labelPosition: 'top',
          nodes: [
            n('fe-tailwind', 'Tailwind CSS', { recommendation: 'recommended', subjectKey: 'web', topicKey: 'web-frameworks' }),
            n('fe-css-modules', 'CSS Modules', { recommendation: 'optional' }),
            n('fe-bootstrap', 'Bootstrap', { recommendation: 'optional', subjectKey: 'web', topicKey: 'web-frameworks' }),
          ],
        },
      ],
    },
    {
      id: 'fe-ts-build',
      milestone: n('fe-ts-node', 'TypeScript & Build Tools', {
        detailKey: 'typescript',
        recommendation: 'none',
        subjectKey: 'typescript',
      }),
      leftBranches: [
        {
          id: 'fe-ts-group',
          nodes: [
            n('fe-typescript', 'TypeScript', {
              detailKey: 'typescript',
              recommendation: 'recommended',
              subjectKey: 'typescript',
              topicKey: 'ts-basics',
              linkedRoadmapId: 'typescript',
            }),
          ],
        },
      ],
      rightBranches: [
        {
          id: 'fe-build-group',
          label: 'Bundlers & Linters',
          labelPosition: 'top',
          columns: 2,
          nodes: [
            n('fe-vite', 'Vite', { detailKey: 'vite', recommendation: 'recommended' }),
            n('fe-eslint', 'ESLint', { recommendation: 'recommended' }),
            n('fe-prettier', 'Prettier', { recommendation: 'recommended' }),
            n('fe-webpack', 'Webpack', { recommendation: 'optional' }),
          ],
        },
      ],
    },
    {
      id: 'fe-testing',
      milestone: n('fe-test-node', 'Testing', {
        recommendation: 'none',
        subjectKey: 'react',
        topicKey: 'react-testing',
      }),
      rightBranches: [
        {
          id: 'fe-test-list',
          nodes: [
            n('fe-vitest', 'Vitest / Jest', { recommendation: 'recommended' }),
            n('fe-rtl', 'React Testing Library', { recommendation: 'recommended' }),
            n('fe-playwright', 'Playwright (E2E)', { recommendation: 'optional' }),
          ],
        },
      ],
    },
    {
      id: 'fe-security-perf',
      milestone: n('fe-sec-node', 'Security & Performance', {
        recommendation: 'none',
        subjectKey: 'web',
        topicKey: 'web-security',
      }),
      leftBranches: [
        {
          id: 'fe-sec-list',
          label: 'Web Security',
          labelPosition: 'bottom',
          nodes: [
            n('fe-cors', 'CORS & HTTPS', { subjectKey: 'web', topicKey: 'web-security' }),
            n('fe-xss-csrf', 'XSS & CSRF Protection', { subjectKey: 'web', topicKey: 'web-security' }),
            n('fe-csp', 'Content Security Policy', { recommendation: 'optional' }),
          ],
        },
      ],
      rightBranches: [
        {
          id: 'fe-perf-list',
          label: 'Performance',
          labelPosition: 'top',
          nodes: [
            n('fe-cwv', 'Core Web Vitals', { recommendation: 'recommended' }),
            n('fe-lazy', 'Lazy Loading & Splitting', { subjectKey: 'react', topicKey: 'react-performance' }),
            n('fe-caching', 'Caching & CDN', { recommendation: 'optional' }),
          ],
        },
      ],
    },
    {
      id: 'fe-ssr-deploy',
      milestone: n('fe-ssr-node', 'SSR & Deployment', {
        recommendation: 'none',
        subjectKey: 'devops',
        topicKey: 'devops-deploy',
      }),
      leftBranches: [
        {
          id: 'fe-ssr-list',
          nodes: [
            n('fe-nextjs', 'Next.js (SSR / SSG)', { linkedRoadmapId: 'nextjs', recommendation: 'recommended' }),
          ],
        },
      ],
      rightBranches: [
        {
          id: 'fe-deploy-list',
          nodes: [
            n('fe-vercel', 'Vercel / Netlify', { recommendation: 'recommended' }),
            n('fe-docker', 'Docker Basics', { detailKey: 'docker', recommendation: 'optional', subjectKey: 'devops', topicKey: 'devops-docker' }),
            n('fe-cicd', 'GitHub Actions CI/CD', { recommendation: 'recommended', subjectKey: 'devops', topicKey: 'devops-cicd' }),
          ],
        },
      ],
    },
  ],
  projects: [
    {
      id: 'fe-p1',
      title: 'Responsive Developer Portfolio',
      difficulty: 'Beginner',
      estimatedHours: '5–8 hrs',
      description: 'Design and deploy a mobile-first personal site with semantic HTML, accessible contrast, and smooth navigation.',
      skills: ['HTML', 'CSS', 'Responsive Design', 'Git', 'GitHub'],
      requirements: ['Mobile, tablet, and desktop breakpoints', 'Accessible landmarks & keyboard focus states', 'Deployed live via GitHub Pages or Vercel'],
    },
    {
      id: 'fe-p2',
      title: 'Weather & Forecast Web App',
      difficulty: 'Intermediate',
      estimatedHours: '10–12 hrs',
      description: 'Fetch live API data with city autocomplete, unit conversion, saved locations, and responsive charts.',
      skills: ['JavaScript', 'Fetch API', 'React', 'Tailwind CSS'],
      requirements: ['Graceful error and offline messages', 'Persist saved cities in localStorage', 'Fast bundle built with Vite'],
    },
    {
      id: 'fe-p3',
      title: 'SaaS Dashboard with Auth & Tests',
      difficulty: 'Advanced',
      estimatedHours: '20+ hrs',
      description: 'Ship a TypeScript + React admin dashboard with role-aware routes, filterable tables, and automated tests.',
      skills: ['TypeScript', 'React', 'Vitest', 'Playwright', 'CI/CD'],
      requirements: ['Typed API layer and strict tsconfig', 'GitHub Actions running lint, build & tests on PRs', 'Lighthouse performance score > 90'],
    },
  ],
};

// ── 3. Git and GitHub Roadmap ───────────────────────────────────────────────
const GIT_ROADMAP: RoadmapDefinition = {
  id: 'git-and-github',
  title: 'Git and GitHub',
  subtitle: 'Master version control, branching strategies, Pull Requests, and collaborative engineering workflows.',
  spineTitle: 'Git & GitHub',
  categories: ['web', 'beginners', 'devops'],
  primaryGroup: 'web',
  subjectKey: 'git',
  sections: [
    {
      id: 'git-basics',
      milestone: n('git-m-basics', 'Git Basics', { detailKey: 'git', recommendation: 'none', subjectKey: 'git', topicKey: 'git-intro' }),
      rightBranches: [
        {
          id: 'git-b-list',
          nodes: [
            n('git-init-node', 'git init & clone', { detailKey: 'git', subjectKey: 'git', topicKey: 'git-intro' }),
            n('git-status-add', 'status, add & commit', { detailKey: 'git', subjectKey: 'git', topicKey: 'git-intro' }),
            n('git-log-diff', 'log & diff', { detailKey: 'git', subjectKey: 'git', topicKey: 'git-intro' }),
            n('git-ignore', '.gitignore', { detailKey: 'git', subjectKey: 'git', topicKey: 'git-remote' }),
          ],
        },
      ],
    },
    {
      id: 'git-branching',
      milestone: n('git-m-branch', 'Branching & Merging', { detailKey: 'git', recommendation: 'none', subjectKey: 'git', topicKey: 'git-branches' }),
      leftBranches: [
        {
          id: 'git-br-list',
          nodes: [
            n('git-branch-switch', 'branch & switch', { detailKey: 'git', subjectKey: 'git', topicKey: 'git-branches' }),
            n('git-merge', 'Fast-forward & Merge', { detailKey: 'git', subjectKey: 'git', topicKey: 'git-branches' }),
            n('git-conflicts', 'Merge Conflicts', { detailKey: 'git', subjectKey: 'git', topicKey: 'git-conflicts' }),
            n('git-rebase', 'Rebase vs Merge', { detailKey: 'git', subjectKey: 'git', topicKey: 'git-undo' }),
          ],
        },
      ],
    },
    {
      id: 'git-undoing',
      milestone: n('git-m-undo', 'Undoing & Stashing', { detailKey: 'git', recommendation: 'none', subjectKey: 'git', topicKey: 'git-undo' }),
      rightBranches: [
        {
          id: 'git-u-list',
          nodes: [
            n('git-restore', 'git restore', { detailKey: 'git', subjectKey: 'git', topicKey: 'git-undo' }),
            n('git-reset', 'git reset (soft/mixed/hard)', { detailKey: 'git', subjectKey: 'git', topicKey: 'git-undo' }),
            n('git-revert', 'git revert', { detailKey: 'git', subjectKey: 'git', topicKey: 'git-undo' }),
            n('git-stash', 'git stash', { detailKey: 'git', subjectKey: 'git', topicKey: 'git-undo' }),
          ],
        },
      ],
    },
    {
      id: 'git-github',
      milestone: n('git-m-gh', 'GitHub Collaboration', { detailKey: 'github', recommendation: 'none', subjectKey: 'git', topicKey: 'git-collaboration' }),
      leftBranches: [
        {
          id: 'git-gh-list',
          nodes: [
            n('git-prs', 'Pull Requests & Reviews', { detailKey: 'github', subjectKey: 'git', topicKey: 'git-collaboration' }),
            n('git-forks', 'Forks & Open Source', { detailKey: 'github', subjectKey: 'git', topicKey: 'git-collaboration' }),
            n('git-issues', 'Issues & Milestones', { detailKey: 'github' }),
            n('git-actions', 'GitHub Actions CI/CD', { detailKey: 'github', subjectKey: 'devops', topicKey: 'devops-cicd' }),
          ],
        },
      ],
    },
  ],
};

// ── 4. Backend Developer ────────────────────────────────────────────────────
const BACKEND_ROADMAP: RoadmapDefinition = {
  id: 'backend',
  title: 'Backend Developer',
  subtitle: 'Step by step guide to becoming a modern backend developer in 2026.',
  spineTitle: 'Backend',
  categories: ['web', 'beginners'],
  primaryGroup: 'web',
  subjectKey: 'node',
  sections: [
    {
      id: 'be-lang',
      milestone: n('be-m-lang', 'Pick a Language', { recommendation: 'none' }),
      rightBranches: [
        {
          id: 'be-lang-list',
          columns: 2,
          nodes: [
            n('be-java', 'Java', { subjectKey: 'java', linkedRoadmapId: 'java' }),
            n('be-python', 'Python', { subjectKey: 'python', recommendation: 'alternative', linkedRoadmapId: 'python' }),
            n('be-node', 'Node.js / JS', { subjectKey: 'node', recommendation: 'alternative', linkedRoadmapId: 'nodejs' }),
            n('be-go', 'Go', { recommendation: 'optional' }),
          ],
        },
      ],
    },
    {
      id: 'be-vcs',
      milestone: n('be-m-vcs', 'Version Control', { detailKey: 'git', recommendation: 'none', subjectKey: 'git' }),
      leftBranches: [
        {
          id: 'be-vcs-list',
          nodes: [
            n('be-git', 'Git', { detailKey: 'git', subjectKey: 'git', linkedRoadmapId: 'git-and-github' }),
            n('be-github', 'GitHub', { detailKey: 'github', subjectKey: 'git' }),
          ],
        },
      ],
    },
    {
      id: 'be-db',
      milestone: n('be-m-db', 'Databases', { detailKey: 'sql', recommendation: 'none', subjectKey: 'sql' }),
      leftBranches: [
        {
          id: 'be-sql',
          label: 'Relational',
          labelPosition: 'bottom',
          nodes: [
            n('be-postgres', 'PostgreSQL / MySQL', { detailKey: 'sql', subjectKey: 'sql' }),
            n('be-sql-tuning', 'Indexes & Transactions', { detailKey: 'sql', subjectKey: 'sql', topicKey: 'sql-transactions' }),
          ],
        },
      ],
      rightBranches: [
        {
          id: 'be-nosql',
          label: 'NoSQL & Caching',
          labelPosition: 'top',
          nodes: [
            n('be-mongodb', 'MongoDB', { subjectKey: 'mongodb', recommendation: 'alternative' }),
            n('be-redis', 'Redis (Caching)', { recommendation: 'recommended' }),
          ],
        },
      ],
    },
    {
      id: 'be-apis',
      milestone: n('be-m-apis', 'APIs & Auth', { detailKey: 'http', recommendation: 'none' }),
      rightBranches: [
        {
          id: 'be-api-list',
          nodes: [
            n('be-rest', 'RESTful APIs', { subjectKey: 'node', topicKey: 'node-rest' }),
            n('be-jwt', 'JWT & OAuth2', { subjectKey: 'spring', topicKey: 'spring-security' }),
            n('be-graphql', 'GraphQL', { recommendation: 'optional', linkedRoadmapId: 'graphql' }),
            n('be-openapi', 'OpenAPI / Swagger', { recommendation: 'optional' }),
          ],
        },
      ],
    },
    {
      id: 'be-deploy',
      milestone: n('be-m-deploy', 'Containers & Cloud', { detailKey: 'docker', recommendation: 'none', subjectKey: 'devops' }),
      leftBranches: [
        {
          id: 'be-dep-list',
          nodes: [
            n('be-docker', 'Docker', { detailKey: 'docker', subjectKey: 'devops', topicKey: 'devops-docker' }),
            n('be-cicd', 'CI/CD Pipelines', { subjectKey: 'devops', topicKey: 'devops-cicd' }),
            n('be-aws', 'AWS / Cloud Basics', { subjectKey: 'devops', topicKey: 'devops-cloud' }),
          ],
        },
      ],
    },
  ],
};

// ── 5. Full Stack Developer ─────────────────────────────────────────────────
const FULLSTACK_ROADMAP: RoadmapDefinition = {
  id: 'full-stack',
  title: 'Full Stack Developer',
  subtitle: 'End-to-end path covering frontend UI, backend APIs, databases, Git, and cloud deployment.',
  spineTitle: 'Full Stack',
  categories: ['web', 'beginners'],
  primaryGroup: 'web',
  sections: [
    {
      id: 'fs-fe',
      milestone: n('fs-m-fe', 'Frontend Basics', { detailKey: 'html', recommendation: 'none', subjectKey: 'web' }),
      rightBranches: [
        {
          id: 'fs-fe-list',
          nodes: [
            n('fs-html', 'HTML', { detailKey: 'html', subjectKey: 'web', topicKey: 'web-html' }),
            n('fs-css', 'CSS & Tailwind', { detailKey: 'css', subjectKey: 'web', topicKey: 'web-layout' }),
            n('fs-js', 'JavaScript', { detailKey: 'javascript', subjectKey: 'javascript', linkedRoadmapId: 'javascript' }),
            n('fs-react', 'React', { detailKey: 'react', subjectKey: 'react', linkedRoadmapId: 'react' }),
          ],
        },
      ],
    },
    {
      id: 'fs-git',
      milestone: n('fs-m-git', 'Git & GitHub', { detailKey: 'git', recommendation: 'none', subjectKey: 'git', linkedRoadmapId: 'git-and-github' }),
      leftBranches: [
        {
          id: 'fs-git-list',
          nodes: [
            n('fs-git-cli', 'Git', { detailKey: 'git', subjectKey: 'git' }),
            n('fs-github', 'GitHub PR Workflow', { detailKey: 'github', subjectKey: 'git', topicKey: 'git-collaboration' }),
          ],
        },
      ],
    },
    {
      id: 'fs-be',
      milestone: n('fs-m-be', 'Backend Framework', { recommendation: 'none' }),
      rightBranches: [
        {
          id: 'fs-be-list',
          nodes: [
            n('fs-node', 'Node.js & Express', { subjectKey: 'node', recommendation: 'recommended' }),
            n('fs-spring', 'Spring Boot (Java)', { subjectKey: 'spring', recommendation: 'alternative', linkedRoadmapId: 'spring-boot' }),
          ],
        },
      ],
    },
    {
      id: 'fs-db',
      milestone: n('fs-m-db', 'Databases', { detailKey: 'sql', recommendation: 'none', subjectKey: 'sql' }),
      leftBranches: [
        {
          id: 'fs-db-list',
          nodes: [
            n('fs-sql', 'SQL (PostgreSQL / MySQL)', { detailKey: 'sql', subjectKey: 'sql', linkedRoadmapId: 'sql' }),
            n('fs-mongo', 'MongoDB', { subjectKey: 'mongodb', recommendation: 'alternative' }),
          ],
        },
      ],
    },
    {
      id: 'fs-ship',
      milestone: n('fs-m-ship', 'Deploy & Scale', { detailKey: 'docker', recommendation: 'none', subjectKey: 'devops' }),
      rightBranches: [
        {
          id: 'fs-ship-list',
          nodes: [
            n('fs-docker', 'Docker', { detailKey: 'docker', subjectKey: 'devops', topicKey: 'devops-docker' }),
            n('fs-cicd', 'GitHub Actions', { subjectKey: 'devops', topicKey: 'devops-cicd' }),
            n('fs-cloud', 'Cloud Hosting (AWS / Vercel)', { subjectKey: 'devops', topicKey: 'devops-cloud' }),
          ],
        },
      ],
    },
  ],
};

// ── Catalog Metadata Entries (matches screenshots 1, 2, 3!) ─────────────────
interface CatalogStub {
  id: string;
  title: string;
  primaryGroup: RoadmapCategoryId;
  categories: RoadmapCategoryId[];
  subtitle?: string;
  subjectKey?: string;
  milestones?: { title: string; items: string[] }[];
}

const CATALOG_STUBS: CatalogStub[] = [
  // Web Development
  { id: 'cloud-computing', title: 'Cloud Computing', primaryGroup: 'web', categories: ['web', 'devops'], subjectKey: 'devops' },
  { id: 'api-design', title: 'API Design', primaryGroup: 'web', categories: ['web', 'best-practices'] },
  { id: 'wordpress', title: 'WordPress', primaryGroup: 'web', categories: ['web'] },
  { id: 'graphql', title: 'GraphQL', primaryGroup: 'web', categories: ['web'] },
  { id: 'forward-deployed-engineer', title: 'Forward Deployed Engineer', primaryGroup: 'web', categories: ['web', 'ai-ml'] },
  { id: 'seo', title: 'SEO', primaryGroup: 'web', categories: ['web'] },
  { id: 'qa', title: 'QA', primaryGroup: 'web', categories: ['web', 'best-practices'] },

  // Absolute Beginners
  {
    id: 'backend-beginner',
    title: 'Backend Beginner',
    primaryGroup: 'beginners',
    categories: ['beginners', 'web'],
    subtitle: 'Friendly step-by-step backend roadmap covering HTTP, APIs, databases, Git, auth, and deployment.',
    subjectKey: 'node',
    milestones: [
      {
        title: 'Fundamentals',
        items: ['How the Web & HTTP Work', 'Servers, Clients & JSON', 'Terminal & CLI Basics', 'Git Version Control'],
      },
      {
        title: 'Core Concepts',
        items: ['Programming Language Basics', 'RESTful API Design', 'SQL & Relational Databases', 'NoSQL & MongoDB'],
      },
      {
        title: 'Intermediate Skills',
        items: ['Authentication (JWT & Sessions)', 'Validation & Error Handling', 'Automated API Testing', 'Caching Basics (Redis)'],
      },
      {
        title: 'Production & Mastery',
        items: ['Environment Config & Secrets', 'Docker Container Basics', 'CI/CD with GitHub Actions', 'Cloud Deployment Basics'],
      },
    ],
  },
  {
    id: 'frontend-beginner',
    title: 'Frontend Beginner',
    primaryGroup: 'beginners',
    categories: ['beginners', 'web'],
    subtitle: 'Start from zero and build responsive, interactive websites with HTML, CSS, JavaScript, Git, and React.',
    subjectKey: 'web',
    milestones: [
      {
        title: 'Fundamentals',
        items: ['How the Web & HTTP Work', 'HTML Semantic Structure', 'CSS Box Model & Layouts', 'Git Version Control'],
      },
      {
        title: 'Core Concepts',
        items: ['Responsive Design & Flexbox', 'JavaScript Fundamentals', 'DOM & Browser Events', 'Fetch API & Async/Await'],
      },
      {
        title: 'Intermediate Skills',
        items: ['React Components & Props', 'Hooks (useState & useEffect)', 'Forms & Validation', 'Tailwind CSS Styling'],
      },
      {
        title: 'Production & Mastery',
        items: ['TypeScript Basics', 'Vite Bundling & Linting', 'Web Accessibility (a11y)', 'Deploying to Vercel / Netlify'],
      },
    ],
  },
  {
    id: 'devops-beginner',
    title: 'DevOps Beginner',
    primaryGroup: 'beginners',
    categories: ['beginners', 'devops'],
    subtitle: 'Beginner path to Linux, Git, Docker containers, CI/CD pipelines, and cloud fundamentals.',
    subjectKey: 'devops',
    milestones: [
      {
        title: 'Fundamentals',
        items: ['Linux Command Line Basics', 'Networking & HTTP Basics', 'Git & Branching', 'Shell Scripting Intro'],
      },
      {
        title: 'Containers & Builds',
        items: ['Docker Images & Containers', 'Writing Dockerfiles', 'Docker Compose Stacks', 'Package & Artifact Management'],
      },
      {
        title: 'CI/CD & Cloud',
        items: ['GitHub Actions Pipelines', 'Automated Testing in CI', 'AWS Core Services', 'Reverse Proxies (Nginx)'],
      },
      {
        title: 'Operations & Reliability',
        items: ['Logs & Monitoring Basics', 'Health Checks & Alerts', 'Secrets Management', 'Kubernetes Overview'],
      },
    ],
  },
  {
    id: 'git-github-beginner',
    title: 'Git and GitHub Beginner',
    primaryGroup: 'beginners',
    categories: ['beginners', 'web'],
    subtitle: 'Learn version control from scratch: commits, branches, Pull Requests, and team workflows.',
    subjectKey: 'git',
    milestones: [
      {
        title: 'Fundamentals',
        items: ['Version Control Basics', 'git init, status & add', 'Commits & History (log)', '.gitignore & README'],
      },
      {
        title: 'Branching & Merging',
        items: ['Creating & Switching Branches', 'Merging Branches', 'Resolving Merge Conflicts', 'git stash Workflow'],
      },
      {
        title: 'GitHub Collaboration',
        items: ['Remotes, Push & Pull', 'Forks & Pull Requests', 'Code Reviews & Issues', 'GitHub Actions Intro'],
      },
    ],
  },

  // Frameworks
  { id: 'aspnet-core', title: 'ASP.NET Core', primaryGroup: 'frameworks', categories: ['frameworks', 'web'] },
  { id: 'spring-boot', title: 'Spring Boot', primaryGroup: 'frameworks', categories: ['frameworks', 'web', 'languages'], subjectKey: 'spring', milestones: [
    { title: 'Core Spring', items: ['IoC & Dependency Injection', 'Beans & Scopes', 'Auto-Configuration'] },
    { title: 'Web & REST APIs', items: ['Controllers & Routing', 'DTOs & Validation', 'Exception Handling'] },
    { title: 'Data Layer', items: ['Spring Data JPA', 'Entity Relationships', 'Transactions & Migrations'] },
    { title: 'Security & Ops', items: ['Spring Security & JWT', 'JUnit & Mockito Testing', 'Docker & Deployment'] },
  ] },
  { id: 'django', title: 'Django', primaryGroup: 'frameworks', categories: ['frameworks', 'web', 'languages'] },
  { id: 'angular', title: 'Angular', primaryGroup: 'frameworks', categories: ['frameworks', 'web'] },
  { id: 'laravel', title: 'Laravel', primaryGroup: 'frameworks', categories: ['frameworks', 'web'] },
  { id: 'nextjs', title: 'Next.js', primaryGroup: 'frameworks', categories: ['frameworks', 'web'] },
  { id: 'vue', title: 'Vue', primaryGroup: 'frameworks', categories: ['frameworks', 'web'] },
  { id: 'ruby-on-rails', title: 'Ruby on Rails', primaryGroup: 'frameworks', categories: ['frameworks', 'web'] },

  // AI & Machine Learning
  { id: 'claude-code', title: 'Claude Code', primaryGroup: 'ai-ml', categories: ['ai-ml'] },
  { id: 'codex', title: 'Codex', primaryGroup: 'ai-ml', categories: ['ai-ml'] },
  { id: 'grok-build', title: 'Grok Build', primaryGroup: 'ai-ml', categories: ['ai-ml'] },
  { id: 'prompt-context-engineering', title: 'Prompt & Context Engineering', primaryGroup: 'ai-ml', categories: ['ai-ml'] },
  { id: 'vibe-coding', title: 'Vibe Coding', primaryGroup: 'ai-ml', categories: ['ai-ml', 'beginners'] },
  { id: 'ai-agents', title: 'AI Agents', primaryGroup: 'ai-ml', categories: ['ai-ml'] },
  { id: 'ai-red-teaming', title: 'AI Red Teaming', primaryGroup: 'ai-ml', categories: ['ai-ml', 'cybersecurity'] },
  { id: 'ai-product-builders', title: 'AI Product Builders', primaryGroup: 'ai-ml', categories: ['ai-ml', 'management'] },
  { id: 'ai-engineer', title: 'AI Engineer', primaryGroup: 'ai-ml', categories: ['ai-ml'], milestones: [
    { title: 'Foundations', items: ['Python & APIs', 'How LLMs Work', 'Tokens & Context Windows'] },
    { title: 'Prompting & Eval', items: ['Prompt Engineering', 'Structured Outputs', 'Evaluation Harnesses'] },
    { title: 'RAG & Vectors', items: ['Embeddings', 'Vector Databases', 'Chunking & Retrieval'] },
    { title: 'Agents & Production', items: ['Tool Calling', 'Guardrails & Safety', 'Latency & Cost Tuning'] },
  ] },
  { id: 'openclaw', title: 'OpenClaw', primaryGroup: 'ai-ml', categories: ['ai-ml'] },
  { id: 'cloudflare', title: 'Cloudflare', primaryGroup: 'ai-ml', categories: ['ai-ml', 'devops', 'web'] },
  { id: 'inference-engineering', title: 'Inference Engineering', primaryGroup: 'ai-ml', categories: ['ai-ml'] },
  { id: 'machine-learning', title: 'Machine Learning', primaryGroup: 'ai-ml', categories: ['ai-ml'] },
  { id: 'data-engineer', title: 'Data Engineer', primaryGroup: 'ai-ml', categories: ['ai-ml', 'databases'] },
  { id: 'mlops', title: 'MLOps', primaryGroup: 'ai-ml', categories: ['ai-ml', 'devops'] },
  { id: 'python-data-analysis', title: 'Python for Data Analysis', primaryGroup: 'ai-ml', categories: ['ai-ml', 'languages'] },
  { id: 'power-bi', title: 'Power BI', primaryGroup: 'ai-ml', categories: ['ai-ml', 'databases'] },
  { id: 'r-programming', title: 'R Programming', primaryGroup: 'ai-ml', categories: ['ai-ml', 'languages'] },
  { id: 'data-analyst', title: 'Data Analyst', primaryGroup: 'ai-ml', categories: ['ai-ml', 'databases'] },
  { id: 'ai-data-scientist', title: 'AI and Data Scientist', primaryGroup: 'ai-ml', categories: ['ai-ml'] },
  { id: 'bi-analyst', title: 'BI Analyst', primaryGroup: 'ai-ml', categories: ['ai-ml', 'databases'] },

  // Languages / Platforms
  { id: 'javascript', title: 'JavaScript', primaryGroup: 'languages', categories: ['languages', 'web', 'beginners'], subjectKey: 'javascript', milestones: [
    { title: 'Fundamentals', items: ['Variables & Types', 'Conditions & Loops', 'Functions & Arrows'] },
    { title: 'Data Structures', items: ['Arrays & Methods', 'Objects & Destructuring', 'Maps & Sets'] },
    { title: 'Core Mechanics', items: ['Scope & Closures', 'this & Prototypes', 'Modules (ESM)'] },
    { title: 'Async & Browser', items: ['Event Loop', 'Promises & async/await', 'DOM & Fetch API'] },
  ] },
  { id: 'typescript', title: 'TypeScript', primaryGroup: 'languages', categories: ['languages', 'web'], subjectKey: 'typescript' },
  { id: 'java', title: 'Java', primaryGroup: 'languages', categories: ['languages', 'beginners'], subjectKey: 'java', milestones: [
    { title: 'Core Java', items: ['JDK, JRE & JVM', 'Data Types & Loops', 'Strings & Arrays'] },
    { title: 'OOP Principles', items: ['Classes & Constructors', 'Inheritance & Polymorphism', 'Interfaces & Abstraction'] },
    { title: 'Standard Library', items: ['Collections (List, Set, Map)', 'Exception Handling', 'Generics'] },
    { title: 'Modern Java', items: ['Lambdas & Streams', 'Multithreading', 'Spring Boot Next'] },
  ] },
  { id: 'python', title: 'Python', primaryGroup: 'languages', categories: ['languages', 'beginners', 'ai-ml'], subjectKey: 'python' },
  { id: 'nodejs', title: 'Node.js', primaryGroup: 'languages', categories: ['languages', 'web'], subjectKey: 'node' },
  { id: 'cpp', title: 'C++', primaryGroup: 'languages', categories: ['languages', 'cs'], subjectKey: 'cpp' },

  // DevOps
  { id: 'devops', title: 'DevOps', primaryGroup: 'devops', categories: ['devops', 'beginners'], subjectKey: 'devops' },
  { id: 'docker', title: 'Docker', primaryGroup: 'devops', categories: ['devops'], subjectKey: 'devops' },
  { id: 'kubernetes', title: 'Kubernetes', primaryGroup: 'devops', categories: ['devops'], subjectKey: 'devops' },
  { id: 'linux', title: 'Linux', primaryGroup: 'devops', categories: ['devops', 'beginners'], subjectKey: 'devops' },
  { id: 'aws', title: 'AWS', primaryGroup: 'devops', categories: ['devops'], subjectKey: 'devops' },

  // Mobile Development
  { id: 'android', title: 'Android', primaryGroup: 'mobile', categories: ['mobile'] },
  { id: 'ios', title: 'iOS', primaryGroup: 'mobile', categories: ['mobile'] },
  { id: 'react-native', title: 'React Native', primaryGroup: 'mobile', categories: ['mobile', 'frameworks'] },
  { id: 'flutter', title: 'Flutter', primaryGroup: 'mobile', categories: ['mobile', 'frameworks'] },

  // Databases
  { id: 'sql', title: 'SQL', primaryGroup: 'databases', categories: ['databases', 'beginners', 'web'], subjectKey: 'sql', milestones: [
    { title: 'Query Basics', items: ['SELECT, WHERE & ORDER BY', 'Filtering & Aliases', 'DDL & DML'] },
    { title: 'Combining Data', items: ['INNER / LEFT / RIGHT Joins', 'GROUP BY & HAVING', 'Subqueries & CTEs'] },
    { title: 'Schema Design', items: ['Keys & Constraints', 'Normalization (1NF–3NF)', 'ER Modeling'] },
    { title: 'Performance', items: ['Indexes & Query Plans', 'ACID Transactions', 'Window Functions'] },
  ] },
  { id: 'postgresql', title: 'PostgreSQL', primaryGroup: 'databases', categories: ['databases'], subjectKey: 'sql' },
  { id: 'mongodb', title: 'MongoDB', primaryGroup: 'databases', categories: ['databases'], subjectKey: 'mongodb' },
  { id: 'redis', title: 'Redis', primaryGroup: 'databases', categories: ['databases'] },

  // Computer Science
  { id: 'computer-science', title: 'Computer Science', primaryGroup: 'cs', categories: ['cs', 'beginners'], subjectKey: 'cs-core' },
  { id: 'dsa', title: 'Data Structures & Algorithms', primaryGroup: 'cs', categories: ['cs', 'beginners'], subjectKey: 'dsa' },
  { id: 'system-design', title: 'System Design', primaryGroup: 'cs', categories: ['cs', 'best-practices'], subjectKey: 'cs-core' },

  // Management
  { id: 'engineering-manager', title: 'Engineering Manager', primaryGroup: 'management', categories: ['management'] },
  { id: 'product-manager', title: 'Product Manager', primaryGroup: 'management', categories: ['management'] },

  // Game Development
  { id: 'game-developer', title: 'Game Developer', primaryGroup: 'game', categories: ['game'] },

  // Design
  { id: 'ux-design', title: 'UX Design', primaryGroup: 'design', categories: ['design', 'web'] },

  // Blockchain
  { id: 'blockchain', title: 'Blockchain', primaryGroup: 'blockchain', categories: ['blockchain'] },

  // Cyber Security
  { id: 'cyber-security', title: 'Cyber Security', primaryGroup: 'cybersecurity', categories: ['cybersecurity'] },

  // Best Practices
  { id: 'code-review', title: 'Code Review', primaryGroup: 'best-practices', categories: ['best-practices'] },
  { id: 'api-security', title: 'API Security', primaryGroup: 'best-practices', categories: ['best-practices', 'cybersecurity', 'web'] },
];

function buildStubRoadmap(stub: CatalogStub): RoadmapDefinition {
  const milestones = stub.milestones ?? [
    {
      title: 'Fundamentals',
      items: [`Introduction to ${stub.title}`, 'Core Terminology', 'Setup & Tooling', 'First Project'],
    },
    {
      title: 'Core Concepts',
      items: ['Architecture & Patterns', 'Working with Data', 'Version Control with Git', 'Debugging'],
    },
    {
      title: 'Intermediate Skills',
      items: ['Testing & Quality', 'Performance Basics', 'Security Essentials', 'Ecosystem Tools'],
    },
    {
      title: 'Production & Mastery',
      items: ['CI/CD & Deployment', 'Monitoring & Scaling', 'Best Practices', 'Interview Prep'],
    },
  ];

  const sections: RoadmapSectionDef[] = milestones.map((m, idx) => {
    const isLeft = idx % 2 === 1;
    const branch = {
      id: `${stub.id}-branch-${idx}`,
      label: idx === 0 ? 'Start Here' : undefined,
      labelPosition: 'top' as const,
      nodes: m.items.map((label, j) => {
        const isGit = label.toLowerCase().includes('git');
        return n(`${stub.id}-${idx}-${j}`, label, {
          detailKey: isGit ? 'git' : undefined,
          subjectKey: isGit ? 'git' : stub.subjectKey,
          linkedRoadmapId: isGit ? 'git-and-github' : undefined,
          recommendation: j === m.items.length - 1 ? 'optional' : j === 1 ? 'alternative' : 'recommended',
        });
      }),
    };

    return {
      id: `${stub.id}-sec-${idx}`,
      milestone: n(`${stub.id}-m-${idx}`, m.title, {
        recommendation: 'none',
        subjectKey: stub.subjectKey,
      }),
      leftBranches: isLeft ? [branch] : undefined,
      rightBranches: !isLeft ? [branch] : undefined,
    };
  });

  const projects: RoadmapProject[] = [
    {
      id: `${stub.id}-proj-1`,
      title: `${stub.title} Starter App`,
      difficulty: 'Beginner',
      estimatedHours: '4–6 hrs',
      description: `Apply core ${stub.title} fundamentals by building and documenting a clean starter project on GitHub.`,
      skills: [stub.title, 'Git', 'Documentation'],
      requirements: ['Clean repository structure with README', 'Working core flow', 'Committed cleanly with Git feature branches'],
    },
    {
      id: `${stub.id}-proj-2`,
      title: `Production-Ready ${stub.title} Capstone`,
      difficulty: 'Intermediate',
      estimatedHours: '12–16 hrs',
      description: `Combine best practices, testing, error handling, and deployment into a portfolio-ready ${stub.title} project.`,
      skills: [stub.title, 'Testing', 'Deployment', 'Security'],
      requirements: ['Automated tests passing', 'Error & edge-case handling', 'Deployed or runnable via Docker'],
    },
  ];

  return {
    id: stub.id,
    title: stub.title,
    subtitle: stub.subtitle ?? `Step-by-step learning path for mastering ${stub.title} in 2026.`,
    spineTitle: stub.title,
    categories: stub.categories,
    primaryGroup: stub.primaryGroup,
    subjectKey: stub.subjectKey,
    sections,
    projects,
  };
}

export const ALL_ROADMAPS: RoadmapDefinition[] = [
  FRONTEND_ROADMAP,
  BACKEND_ROADMAP,
  FULLSTACK_ROADMAP,
  GIT_ROADMAP,
  REACT_ROADMAP,
  ...CATALOG_STUBS.map(buildStubRoadmap),
];

export const ROADMAP_BY_ID = new Map(ALL_ROADMAPS.map((r) => [r.id, r]));

/** Generates a custom interactive roadmap when a user uses "Not seeing what you need? Create one using AI". */
export function createCustomAiRoadmap(promptTitle: string): RoadmapDefinition {
  const clean = promptTitle.trim() || 'Custom Developer Skill';
  const id = `custom-${clean.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36).slice(-4)}`;
  return {
    ...buildStubRoadmap({
      id,
      title: clean,
      primaryGroup: 'web',
      categories: ['all', 'web'],
      subtitle: `AI-tailored step-by-step roadmap to learn and master ${clean}.`,
      milestones: [
        { title: '1. Foundations', items: [`Why ${clean} Matters`, 'Core Concepts', 'Environment Setup', 'Git Version Control'] },
        { title: '2. Hands-On Building', items: ['Core Workflows', 'Common Patterns', 'APIs & Data Integration', 'Debugging Techniques'] },
        { title: '3. Quality & Scale', items: ['Automated Testing', 'Security Considerations', 'Performance Optimization', 'Observability'] },
        { title: '4. Career Readiness', items: ['Portfolio Project', 'Architecture Trade-offs', 'Interview Questions', 'Production Deployment'] },
      ],
    }),
    isCustom: true,
  };
}
