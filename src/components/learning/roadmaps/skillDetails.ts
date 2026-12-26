import type { SkillDetailContent } from './roadmap.types';

/**
 * Rich in-depth guides opened when clicking any node in a Developer Roadmap diagram.
 * Keys are normalized lower-case slugs. Unlisted nodes receive a structured generated guide
 * tailored to their node title, parent section, and roadmap context.
 */
export const SKILL_DETAILS: Record<string, SkillDetailContent> = {
  git: {
    key: 'git',
    title: 'Git',
    category: 'Version Control System',
    tagline: 'Distributed version control for tracking code changes, collaborating safely, and shipping software reliably.',
    overview: [
      'Git is a free, open-source distributed version control system (VCS) created by Linus Torvalds in 2005. Every developer keeps a complete copy of the repository history locally, which makes branching, committing, diffing, and rolling back fast and reliable even offline.',
      'In day-to-day engineering teams, Git acts as your safety net and collaboration timeline: you can isolate features on separate branches, inspect every line changed before merging, revert broken releases instantly, and review teammates’ code through Pull Requests.',
    ],
    coreConcepts: [
      {
        title: 'Working Directory, Staging Area & Repository',
        description:
          'Changes move through three areas: edit files in the working directory, select what belongs in the next snapshot with git add (staging/index), and record it permanently with git commit.',
      },
      {
        title: 'Commits & SHA-1 Hashes',
        description:
          'Each commit is an immutable snapshot of your project plus metadata (author, timestamp, message, parent commit). Git identifies every commit with a unique hash.',
      },
      {
        title: 'Branches & HEAD',
        description:
          'A branch is a lightweight movable pointer to a commit. HEAD points to the branch or commit you currently have checked out.',
      },
      {
        title: 'Merging vs Rebasing',
        description:
          'git merge joins branch histories with a merge commit (or fast-forward), preserving exact history. git rebase replays your commits onto a new base for a linear history.',
      },
      {
        title: 'Remote Repositories',
        description:
          'Remotes (like origin on GitHub/GitLab) let teams synchronize commits using git fetch, git pull, and git push.',
      },
      {
        title: 'Undoing Safely (Restore, Revert, Reset, Stash)',
        description:
          'Use git revert to safely undo shared commits with a new inverse commit; git reset moves branch pointers locally; git stash temporarily shelves unfinished work.',
      },
    ],
    examples: [
      {
        title: 'Initialize, Stage, Commit & Check History',
        language: 'bash',
        code: `# Create a new Git repository and configure identity
git init
git config --global user.name "Your Name"
git config --global user.email "you@example.com"

# Check status, stage changes, and commit
git status
git add .
git commit -m "feat: add initial project setup"

# View concise commit graph
git log --oneline --graph --decorate -n 10`,
        explanation:
          'Prefer clear, atomic commits with descriptive messages (like Conventional Commits: feat:, fix:, refactor:, docs:).',
      },
      {
        title: 'Branching, Merging & Pushing Feature Work',
        language: 'bash',
        code: `# Create and switch to a new feature branch
git switch -c feat/login-form

# After editing & committing on the feature branch
git add src/LoginForm.tsx
git commit -m "feat: build accessible login form"

# Push branch to remote and set upstream tracking
git push -u origin feat/login-form

# Update main and merge your branch (or open a Pull Request)
git switch main
git pull origin main
git merge feat/login-form`,
        explanation: 'Feature branches keep main deployable and make code reviews focused and safe.',
      },
      {
        title: 'Stashing, Undoing & Syncing',
        language: 'bash',
        code: `# Save uncommitted work temporarily and reapply later
git stash push -m "wip: header styling"
git stash list
git stash pop

# Discard unstaged changes in one file
git restore src/App.tsx

# Undo the last commit while keeping changes staged
git reset --soft HEAD~1

# Safely undo a commit that is already pushed to main
git revert <commit-hash>`,
        explanation:
          'Never force-push rewritten history onto shared branches like main. Use git revert for public commits.',
      },
    ],
    workflow: [
      { step: '1. Pull latest changes', detail: 'Sync your local main branch with git pull origin main before starting new work.' },
      { step: '2. Create a branch', detail: 'Run git switch -c feat/short-name to isolate your changes.' },
      { step: '3. Make small, logical commits', detail: 'Inspect changes with git diff, stage selectively with git add, and commit with clear messages.' },
      { step: '4. Push & open a Pull Request', detail: 'Push your branch to GitHub/GitLab, resolve any review comments or merge conflicts.' },
      { step: '5. Merge & clean up', detail: 'Merge via PR, pull updated main, and delete the finished feature branch locally and remotely.' },
    ],
    bestPractices: [
      'Commit small, cohesive changes rather than huge multi-feature commits.',
      'Always add a proper .gitignore so node_modules, build outputs, logs, and .env secrets are never committed.',
      'Write commit messages explaining WHY a change was made, not just repeating the filename.',
      'Run git diff --staged before committing to catch debug logs, stray files, or hardcoded credentials.',
      'Prefer git fetch + rebase/merge and understand conflict markers (<<<<<<<, =======, >>>>>>>) calmly.',
    ],
    commonMistakes: [
      'Committing directly to main instead of working on feature branches.',
      'Using git reset --hard or git push --force without understanding data loss risk.',
      'Confusing git fetch (downloads only) with git pull (downloads and integrates).',
      'Checking in API keys, passwords, or large binary artifacts into Git history.',
    ],
    interviewQuestions: [
      {
        question: 'What is the difference between git fetch and git pull?',
        answer:
          'git fetch downloads new commits, branches, and tags from the remote into your local remote-tracking branches (like origin/main) without touching your working tree. git pull runs git fetch followed immediately by git merge (or git rebase if configured).',
      },
      {
        question: 'When should you use git revert instead of git reset?',
        answer:
          'Use git revert on shared/public branches because it creates a new commit that undoes the changes without rewriting history. Use git reset only for local commits that have not been pushed to collaborators.',
      },
      {
        question: 'What is the difference between git merge and git rebase?',
        answer:
          'git merge joins two branch histories together and records a merge commit (preserving when and how branches diverged). git rebase moves your branch commits on top of the latest target branch, producing a clean linear history.',
      },
      {
        question: 'What are the three types of git reset?',
        answer:
          '--soft moves HEAD only (changes stay staged), --mixed (default) moves HEAD and unstages changes (keeps working tree edits), and --hard moves HEAD, clears staging, and discards working tree modifications.',
      },
    ],
    resources: [
      {
        title: 'Pro Git Book (Official & Free)',
        type: 'Official Docs',
        url: 'https://git-scm.com/book/en/v2',
        description: 'The most complete reference from Git basics to internals.',
      },
      {
        title: 'Learn Git Branching (Interactive)',
        type: 'Interactive',
        url: 'https://learngitbranching.js.org/',
        description: 'Visual sandbox for mastering branches, rebase, cherry-pick, and reset.',
      },
      {
        title: 'Git Cheat Sheet (GitHub)',
        type: 'Guide',
        url: 'https://education.github.com/git-cheat-sheet-education.pdf',
        description: 'Quick printable summary of everyday Git commands.',
      },
    ],
    subjectKey: 'git',
    topicKey: 'git-intro',
    linkedRoadmapId: 'git-and-github',
  },

  github: {
    key: 'github',
    title: 'GitHub',
    category: 'Repo Hosting Service',
    tagline: 'Collaborative platform built on Git for hosting repositories, Pull Requests, code reviews, Issues, and CI/CD.',
    overview: [
      'GitHub is a cloud-based Git repository hosting and developer collaboration platform. While Git manages version history on your machine, GitHub connects your team with Pull Requests, code reviews, Issue tracking, Actions CI/CD, and security scanning.',
      'Nearly every engineering hiring team inspects candidates’ GitHub profiles to evaluate code quality, commit clarity, documentation, and real-world project collaboration.',
    ],
    coreConcepts: [
      { title: 'Repositories & Remotes', description: 'Cloud copies of Git repos with READMEs, licenses, branch protection rules, and visibility controls.' },
      { title: 'Forks & Pull Requests (PRs)', description: 'Propose changes safely from a branch or fork, discuss line-by-line diffs, run automated checks, and merge when approved.' },
      { title: 'Issues, Labels & Projects', description: 'Track bugs, feature specs, sprints, and link PRs with keywords like "Closes #42".' },
      { title: 'GitHub Actions', description: 'Built-in CI/CD automation triggered by pushes, PRs, or schedules to run tests, lint, build, and deploy.' },
    ],
    examples: [
      {
        title: 'Connect Local Repo & Open a PR Workflow',
        language: 'bash',
        code: `# Clone an existing repository
git clone https://github.com/org/project.git
cd project

# Add remote to an existing local repo
git remote add origin https://github.com/you/my-app.git
git push -u origin main

# Inspect remotes
git remote -v`,
      },
      {
        title: 'Minimal GitHub Actions CI Workflow (.github/workflows/ci.yml)',
        language: 'yaml',
        code: `name: CI
on: [push, pull_request]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: npm run build`,
      },
    ],
    bestPractices: [
      'Protect main with required Pull Request reviews and passing CI checks.',
      'Write a clear README with setup steps, architecture overview, and screenshots.',
      'Keep PRs focused and include a short summary + testing notes in the description.',
      'Use SSH keys or GitHub CLI (gh auth login) instead of pasting tokens manually.',
    ],
    interviewQuestions: [
      {
        question: 'What is the difference between cloning and forking a repository?',
        answer:
          'Cloning copies a repository to your local computer so you can work on it. Forking creates your own independent copy of someone else’s repository under your GitHub account, commonly used for contributing via Pull Requests.',
      },
      {
        question: 'What is a Pull Request?',
        answer:
          'A Pull Request (PR) notifies teammates about changes pushed to a branch, enabling automated checks, diff inspection, code review comments, and safe merging into the base branch.',
      },
    ],
    resources: [
      { title: 'GitHub Docs', type: 'Official Docs', url: 'https://docs.github.com/en/get-started' },
      { title: 'GitHub Skills (Interactive Repos)', type: 'Interactive', url: 'https://skills.github.com/' },
    ],
    subjectKey: 'git',
    topicKey: 'git-collaboration',
    linkedRoadmapId: 'git-and-github',
  },

  html: {
    key: 'html',
    title: 'HTML',
    category: 'Web Fundamentals',
    tagline: 'HyperText Markup Language — the semantic skeleton and structure of every web page.',
    overview: [
      'HTML defines the meaning and hierarchy of content on the web using elements and attributes. Clean, semantic HTML improves accessibility for screen readers, SEO rankings, maintainability, and browser performance before you write a single line of CSS or JavaScript.',
    ],
    coreConcepts: [
      { title: 'Semantic Elements', description: 'Use <header>, <nav>, <main>, <article>, <section>, <aside>, and <footer> instead of generic <div> wrappers.' },
      { title: 'Forms & Native Validation', description: 'Build accessible forms with <label for>, appropriate input types (email, number, date), required, pattern, and clear error states.' },
      { title: 'Accessibility (a11y)', description: 'Proper heading hierarchy (h1–h6), alt text for images, keyboard navigation, and ARIA attributes when native elements are insufficient.' },
      { title: 'Document Structure & SEO', description: 'DOCTYPE, viewport meta tag, descriptive <title>, meta description, and Open Graph tags.' },
    ],
    examples: [
      {
        title: 'Semantic Page Skeleton',
        language: 'html',
        code: `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Developer Profile</title>
  </head>
  <body>
    <header><nav><a href="#about">About</a></nav></header>
    <main>
      <article>
        <h1>Frontend Developer</h1>
        <p>Building accessible, responsive web interfaces.</p>
      </article>
    </main>
    <footer>© 2026</footer>
  </body>
</html>`,
      },
    ],
    bestPractices: [
      'Use exactly one <h1> per page describing the primary topic.',
      'Always pair form inputs with visible <label> elements.',
      'Use <button> for actions and <a> for navigation — never click handlers on bare <div>s.',
    ],
    interviewQuestions: [
      {
        question: 'Why does semantic HTML matter?',
        answer:
          'Semantic elements convey meaning to browsers, screen readers, and search engines, giving you better accessibility, keyboard support, SEO, and clearer code structure.',
      },
      {
        question: 'What is the difference between defer and async on a <script> tag?',
        answer:
          'async downloads scripts in parallel and executes immediately once downloaded (order not guaranteed). defer downloads in parallel and executes in document order right before DOMContentLoaded.',
      },
    ],
    resources: [
      { title: 'MDN HTML Guide', type: 'Official Docs', url: 'https://developer.mozilla.org/en-US/docs/Web/HTML' },
      { title: 'web.dev Learn HTML', type: 'Guide', url: 'https://web.dev/learn/html' },
    ],
    subjectKey: 'web',
    topicKey: 'web-html',
  },

  css: {
    key: 'css',
    title: 'CSS',
    category: 'Web Fundamentals',
    tagline: 'Cascading Style Sheets — layout, typography, responsive design, animations, and visual polish.',
    overview: [
      'CSS controls how HTML elements look across screens, devices, and themes. Mastering the box model, Flexbox, CSS Grid, specificity, custom properties, and responsive media queries lets you craft any layout cleanly without fragile hacks.',
    ],
    coreConcepts: [
      { title: 'Box Model', description: 'Every element consists of content, padding, border, and margin. Use box-sizing: border-box everywhere.' },
      { title: 'Flexbox & CSS Grid', description: 'Flexbox excels at 1D alignment (navbars, toolbars, cards). Grid excels at 2D page and dashboard layouts.' },
      { title: 'Cascade, Specificity & Inheritance', description: 'Inline > ID > Class/Attribute/Pseudo-class > Element selectors, plus @layer for modern cascade control.' },
      { title: 'Responsive Design', description: 'Mobile-first layouts using fluid units (rem, %, fr, clamp()), Flexbox wrapping, and @media queries.' },
    ],
    examples: [
      {
        title: 'Responsive Grid & Custom Properties',
        language: 'css',
        code: `:root {
  --surface: #ffffff;
  --accent: #059669;
}

.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 1rem;
}`,
      },
    ],
    bestPractices: [
      'Avoid !important and overly deep selector chains.',
      'Use CSS custom properties for theme tokens (colors, spacing, radii).',
      'Prefer gap over margin hacks inside flex and grid containers.',
    ],
    interviewQuestions: [
      {
        question: 'When would you choose CSS Grid over Flexbox?',
        answer:
          'Use Flexbox for single-axis layouts (one row or one column). Use CSS Grid when you need explicit control over both rows and columns simultaneously.',
      },
      {
        question: 'Explain box-sizing: border-box.',
        answer:
          'With border-box, an element’s declared width and height include padding and border, preventing unexpected layout overflow.',
      },
    ],
    resources: [
      { title: 'MDN CSS Guide', type: 'Official Docs', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS' },
      { title: 'CSS-Tricks Complete Guide to Flexbox', type: 'Guide', url: 'https://css-tricks.com/snippets/css/a-guide-to-flexbox/' },
    ],
    subjectKey: 'web',
    topicKey: 'web-css',
  },

  javascript: {
    key: 'javascript',
    title: 'JavaScript',
    category: 'Programming Language',
    tagline: 'The language of the web — powering interactivity, SPAs, APIs, and full-stack Node.js apps.',
    overview: [
      'JavaScript brings logic, state, network calls, and interactivity to web pages. A solid grasp of ES6+ syntax, closures, the event loop, promises, async/await, and DOM manipulation is essential before jumping into frameworks like React or Vue.',
    ],
    coreConcepts: [
      { title: 'Scope, Hoisting & Closures', description: 'Lexical scope lets inner functions remember variables from outer scopes even after the outer function returns.' },
      { title: 'Event Loop & Async JS', description: 'Call stack, microtask queue (Promises), and macrotask queue (setTimeout, events) explain non-blocking concurrency.' },
      { title: 'Array & Object Patterns', description: 'Destructuring, spread/rest, optional chaining, and immutable transforms with map, filter, and reduce.' },
      { title: 'this, Prototypes & Modules', description: 'Understand ES modules (import/export), prototype delegation, and how arrow functions capture lexical this.' },
    ],
    examples: [
      {
        title: 'Async Fetch with Error Handling',
        language: 'javascript',
        code: `async function loadUser(id) {
  const res = await fetch(\`/api/users/\${id}\`);
  if (!res.ok) throw new Error(\`Request failed: \${res.status}\`);
  const { name, role } = await res.json();
  return { name, role };
}`,
      },
    ],
    bestPractices: [
      'Default to const; use let only when reassigning; avoid var.',
      'Always handle Promise rejections with try/catch or .catch().',
      'Use strict equality (===) to avoid subtle type coercion bugs.',
    ],
    interviewQuestions: [
      {
        question: 'What is a closure in JavaScript?',
        answer:
          'A closure is formed when a function retains access to its outer lexical scope even after the outer function has finished executing. Closures power data privacy, factories, memoization, and React hooks.',
      },
      {
        question: 'What is the difference between microtasks and macrotasks?',
        answer:
          'After each synchronous call stack finishes, the event loop drains the entire microtask queue (Promise callbacks, queueMicrotask) before running the next macrotask (setTimeout, setInterval, I/O).',
      },
    ],
    resources: [
      { title: 'JavaScript.info (Modern JS Tutorial)', type: 'Guide', url: 'https://javascript.info/' },
      { title: 'MDN JavaScript Reference', type: 'Official Docs', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript' },
    ],
    subjectKey: 'javascript',
    topicKey: 'js-basics',
    linkedRoadmapId: 'javascript',
  },

  typescript: {
    key: 'typescript',
    title: 'TypeScript',
    category: 'Language / Type System',
    tagline: 'Typed JavaScript that catches bugs before runtime and supercharges editor autocomplete.',
    overview: [
      'TypeScript adds static type checking on top of JavaScript and compiles down to plain JS. Modern React, Angular, Next.js, and Node.js teams adopt TypeScript for safer refactoring, self-documenting APIs, and fewer production runtime errors.',
    ],
    coreConcepts: [
      { title: 'Primitives, Interfaces & Type Aliases', description: 'Model exact data contracts for props, API payloads, and domain objects.' },
      { title: 'Union Types & Narrowing', description: 'Use discriminated unions and type guards (typeof, in, custom predicates) to handle every branch exhaustively.' },
      { title: 'Generics & Utility Types', description: 'Write reusable typed helpers with <T>, Partial<T>, Pick<T, K>, Omit<T, K>, and Record<K, V>.' },
    ],
    examples: [
      {
        title: 'Discriminated Union for Async UI State',
        language: 'typescript',
        code: `type RequestState<T> =
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; message: string };

function renderMessage<T>(state: RequestState<T>) {
  if (state.status === 'loading') return 'Loading...';
  if (state.status === 'error') return state.message;
  return 'Loaded!';
}`,
      },
    ],
    bestPractices: [
      'Enable "strict": true in tsconfig.json from day one.',
      'Prefer unknown over any when validating external API data.',
      'Let TypeScript infer obvious local types; annotate public function signatures.',
    ],
    interviewQuestions: [
      {
        question: 'What is the difference between any and unknown?',
        answer:
          'any disables type checking entirely. unknown accepts any value safely but forces you to narrow or validate its type before calling methods or reading properties.',
      },
    ],
    resources: [
      { title: 'TypeScript Handbook', type: 'Official Docs', url: 'https://www.typescriptlang.org/docs/' },
    ],
    subjectKey: 'typescript',
    topicKey: 'ts-basics',
    linkedRoadmapId: 'typescript',
  },

  react: {
    key: 'react',
    title: 'React',
    category: 'Frontend Library',
    tagline: 'Component-based JavaScript library for building fast, declarative, interactive user interfaces.',
    overview: [
      'React lets you compose UIs from small, reusable function components whose output is a pure reflection of state and props. Its reconciliation engine efficiently updates only the DOM nodes that actually changed.',
    ],
    coreConcepts: [
      { title: 'Components, JSX & Props', description: 'Break screens into focused components communicating top-down via props.' },
      { title: 'State & Hooks', description: 'Manage local state with useState, side effects with useEffect, shared state with useContext, and reusable logic via custom hooks.' },
      { title: 'Rendering & Keys', description: 'Re-renders trigger on state/prop changes. Always provide stable unique keys when rendering lists.' },
    ],
    examples: [
      {
        title: 'Reusable Counter Component',
        language: 'tsx',
        code: `import { useState } from 'react';

export function Counter({ step = 1 }: { step?: number }) {
  const [count, setCount] = useState(0);
  return (
    <button onClick={() => setCount((c) => c + step)}>
      Count: {count}
    </button>
  );
}`,
      },
    ],
    bestPractices: [
      'Derive computed values during render instead of duplicating them in state.',
      'Keep state as close as possible to where it is consumed.',
      'Use functional updates setCount(prev => prev + 1) when next state depends on previous state.',
    ],
    interviewQuestions: [
      {
        question: 'Why are keys important in React lists?',
        answer:
          'Keys give each element a stable identity across renders so React can match items accurately during reconciliation instead of mis-reusing DOM state or needlessly remounting nodes.',
      },
    ],
    resources: [
      { title: 'React Official Docs (react.dev)', type: 'Official Docs', url: 'https://react.dev/learn' },
    ],
    subjectKey: 'react',
    topicKey: 'react-intro',
    linkedRoadmapId: 'react',
  },

  vite: {
    key: 'vite',
    title: 'Vite',
    category: 'Build Tool & CLI',
    tagline: 'Next-generation frontend build tool with instant dev server startup and lightning-fast HMR.',
    overview: [
      'Vite leverages native ES modules in the browser during development so the server starts in milliseconds regardless of app size, and uses Rollup under the hood to produce optimized production bundles.',
    ],
    coreConcepts: [
      { title: 'Instant Dev Server & HMR', description: 'Serves modules on demand over native ESM and updates edited files in place without losing component state.' },
      { title: 'Production Bundling', description: 'Tree-shakes, minifies, and code-splits assets with Rollup during vite build.' },
      { title: 'Environment Variables', description: 'Variables prefixed with VITE_ are safely exposed via import.meta.env.' },
    ],
    examples: [
      {
        title: 'Scaffold a React + TypeScript App with Vite',
        language: 'bash',
        code: `npm create vite@latest my-app -- --template react-ts
cd my-app
npm install
npm run dev`,
      },
    ],
    bestPractices: [
      'Never store private API secrets in VITE_ env variables — they are bundled into client code.',
      'Configure path aliases (like @/ → src/) in both vite.config.ts and tsconfig.json.',
    ],
    interviewQuestions: [
      {
        question: 'Why is Vite faster than legacy bundlers in development?',
        answer:
          'Legacy bundlers bundle the entire dependency graph before serving. Vite serves source files as native ES modules on demand and pre-bundles dependencies once using esbuild (written in Go).',
      },
    ],
    resources: [{ title: 'Vite Guide', type: 'Official Docs', url: 'https://vite.dev/guide/' }],
    subjectKey: 'react',
    topicKey: 'react-intro',
  },

  usestate: {
    key: 'usestate',
    title: 'useState',
    category: 'React Basic Hook',
    tagline: 'Adds reactive local state to function components and triggers re-renders on updates.',
    overview: [
      'useState returns a tuple [value, setValue]. Calling setValue schedules a re-render with the new state. State updates are batched and treated as immutable snapshots.',
    ],
    coreConcepts: [
      { title: 'Immutable Updates', description: 'Always create a new array/object reference instead of mutating state directly.' },
      { title: 'Functional Updater Form', description: 'Pass a callback prev => next when multiple updates may stack in the same render cycle.' },
      { title: 'Lazy Initialization', description: 'Pass () => expensiveComputation() so the initializer runs only on the first render.' },
    ],
    examples: [
      {
        title: 'Updating Objects & Arrays Immutably',
        language: 'tsx',
        code: `const [todos, setTodos] = useState<string[]>([]);

const addTodo = (item: string) => setTodos((prev) => [...prev, item]);
const removeTodo = (idx: number) =>
  setTodos((prev) => prev.filter((_, i) => i !== idx));`,
      },
    ],
    bestPractices: [
      'Never mutate state arrays/objects with .push() or direct property assignment.',
      'Prefer deriving values from existing state instead of synchronizing extra useState calls.',
    ],
    interviewQuestions: [
      {
        question: 'Why is console.log(count) stale right after setCount(count + 1)?',
        answer:
          'State setters do not mutate the current render’s variable. They enqueue an update for the next render, so the variable still holds the current snapshot until React re-renders.',
      },
    ],
    resources: [{ title: 'useState Reference', type: 'Official Docs', url: 'https://react.dev/reference/react/useState' }],
    subjectKey: 'react',
    topicKey: 'react-state',
  },

  useeffect: {
    key: 'useeffect',
    title: 'useEffect',
    category: 'React Basic Hook',
    tagline: 'Synchronize React components with external systems like APIs, subscriptions, timers, and the DOM.',
    overview: [
      'useEffect runs after React commits DOM changes. Use it strictly for synchronizing with things outside React — event listeners, network requests, intervals, or third-party widgets — and return a cleanup function to avoid leaks.',
    ],
    coreConcepts: [
      { title: 'Dependency Array', description: '[] runs once on mount; [id] re-runs whenever id changes; omitting runs after every render.' },
      { title: 'Cleanup Function', description: 'Abort pending fetch requests, clear timers, or remove listeners before re-running or unmounting.' },
    ],
    examples: [
      {
        title: 'Fetching Data with AbortController Cleanup',
        language: 'tsx',
        code: `useEffect(() => {
  const controller = new AbortController();
  fetch(\`/api/users/\${userId}\`, { signal: controller.signal })
    .then((res) => res.json())
    .then(setUser)
    .catch((err) => {
      if (err.name !== 'AbortError') setError(err.message);
    });
  return () => controller.abort();
}, [userId]);`,
      },
    ],
    bestPractices: [
      'Do not use useEffect to transform props into state — compute it during render.',
      'Always include every reactive value read inside the effect in its dependency array.',
    ],
    interviewQuestions: [
      {
        question: 'When does the useEffect cleanup function execute?',
        answer:
          'It runs before the effect re-runs due to changed dependencies, and once more when the component unmounts.',
      },
    ],
    resources: [{ title: 'useEffect Reference', type: 'Official Docs', url: 'https://react.dev/reference/react/useEffect' }],
    subjectKey: 'react',
    topicKey: 'react-effects',
  },

  docker: {
    key: 'docker',
    title: 'Docker',
    category: 'Containers & DevOps',
    tagline: 'Package apps and all their dependencies into portable, reproducible containers.',
    overview: [
      'Docker eliminates “it works on my machine” by bundling your application code, runtime, libraries, and config into lightweight container images that run identically on laptops, CI pipelines, and cloud servers.',
    ],
    coreConcepts: [
      { title: 'Images vs Containers', description: 'An image is a read-only blueprint; a container is a running instance of that image.' },
      { title: 'Dockerfile', description: 'Step-by-step instructions (FROM, WORKDIR, COPY, RUN, CMD) to build an image.' },
      { title: 'Volumes & Networks', description: 'Persist database data across restarts and isolate container communication cleanly.' },
      { title: 'Docker Compose', description: 'Define and run multi-container stacks (frontend + backend + Postgres + Redis) with one command.' },
    ],
    examples: [
      {
        title: 'Multi-Stage Node.js Dockerfile',
        language: 'dockerfile',
        code: `FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80`,
      },
    ],
    bestPractices: [
      'Use small base images (alpine/slim) and multi-stage builds to shrink production images.',
      'Order COPY package*.json before COPY . . to maximize Docker layer caching.',
      'Run containers as a non-root user in production.',
    ],
    interviewQuestions: [
      {
        question: 'How is a Docker container different from a Virtual Machine?',
        answer:
          'A VM virtualizes hardware and runs a full guest OS kernel. A container shares the host OS kernel using namespaces and cgroups, making it much lighter and faster to start.',
      },
    ],
    resources: [{ title: 'Docker Docs', type: 'Official Docs', url: 'https://docs.docker.com/get-started/' }],
    subjectKey: 'devops',
    topicKey: 'devops-docker',
  },

  sql: {
    key: 'sql',
    title: 'SQL',
    category: 'Relational Databases',
    tagline: 'Query, join, aggregate, and design structured relational data reliably.',
    overview: [
      'SQL (Structured Query Language) is the universal language for PostgreSQL, MySQL, SQL Server, Oracle, and SQLite. Almost every developer, QA, backend, and data interview evaluates joins, aggregations, indexing, and schema normalization.',
    ],
    coreConcepts: [
      { title: 'Joins', description: 'INNER, LEFT, RIGHT, FULL, and SELF joins combine normalized tables by keys.' },
      { title: 'Aggregations & Window Functions', description: 'GROUP BY/HAVING summarize rows; OVER (PARTITION BY ...) computes ranks and running totals without collapsing rows.' },
      { title: 'Indexes & ACID Transactions', description: 'B-Tree indexes speed up lookups; transactions guarantee Atomicity, Consistency, Isolation, and Durability.' },
    ],
    examples: [
      {
        title: 'Second Highest Salary & Window Ranking',
        language: 'sql',
        code: `SELECT department, name, salary,
       DENSE_RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS rnk
FROM employees
WHERE status = 'ACTIVE';`,
      },
    ],
    bestPractices: [
      'Use parameterized queries (never string concatenation) to prevent SQL injection.',
      'Index foreign keys and columns frequently used in WHERE/JOIN/ORDER BY.',
      'Avoid SELECT * in production APIs; fetch only needed columns.',
    ],
    interviewQuestions: [
      {
        question: 'What is the difference between WHERE and HAVING?',
        answer:
          'WHERE filters individual rows before grouping. HAVING filters grouped summary rows after GROUP BY and aggregation functions execute.',
      },
    ],
    resources: [{ title: 'SQLBolt (Interactive)', type: 'Interactive', url: 'https://sqlbolt.com/' }],
    subjectKey: 'sql',
    topicKey: 'sql-select',
    linkedRoadmapId: 'sql',
  },

  http: {
    key: 'http',
    title: 'How the Internet & HTTP Work',
    category: 'Web Fundamentals',
    tagline: 'Understand DNS, TCP/TLS, HTTP methods, status codes, headers, cookies, and CORS.',
    overview: [
      'Every time a user opens a URL or a frontend calls a backend API, DNS resolves the domain, a TCP/TLS connection is established, and an HTTP request-response cycle transfers headers and body data.',
    ],
    coreConcepts: [
      { title: 'HTTP Methods', description: 'GET (read), POST (create), PUT (replace), PATCH (partial update), DELETE (remove).' },
      { title: 'Status Codes', description: '2xx Success, 3xx Redirect, 4xx Client Error (400/401/403/404/429), 5xx Server Error.' },
      { title: 'CORS & Security Headers', description: 'Browsers enforce the Same-Origin Policy unless the server explicitly permits cross-origin requests.' },
    ],
    examples: [
      {
        title: 'Inspect HTTP Response Headers with curl',
        language: 'bash',
        code: `curl -i https://api.example.com/health`,
      },
    ],
    bestPractices: [
      'Always use HTTPS in production so traffic is encrypted via TLS.',
      'Use proper semantic status codes instead of returning HTTP 200 for errors.',
    ],
    interviewQuestions: [
      {
        question: 'What is the difference between 401 Unauthorized and 403 Forbidden?',
        answer:
          '401 means the client is not authenticated (missing or invalid credentials). 403 means the client is authenticated, but lacks permission to access the requested resource.',
      },
    ],
    resources: [{ title: 'MDN HTTP Overview', type: 'Official Docs', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Overview' }],
    subjectKey: 'web',
    topicKey: 'web-http',
  },

  'functional-components': {
    key: 'functional-components',
    title: 'Functional Components',
    category: 'React Components',
    tagline: 'Plain JavaScript functions that accept props and return JSX — the modern standard in React.',
    overview: [
      'Functional components replaced legacy class components in modern React. They are simpler to read, easier to test, and unlock the full power of Hooks like useState, useEffect, and custom hooks.',
    ],
    coreConcepts: [
      { title: 'Pure Rendering', description: 'Given the same props and state, a component should return the same UI without unexpected side effects.' },
      { title: 'Composition via children', description: 'Build flexible wrapper and layout components using the children prop rather than rigid inheritance.' },
    ],
    examples: [
      {
        title: 'Simple Functional Component',
        language: 'tsx',
        code: `interface BadgeProps {
  label: string;
  tone?: 'success' | 'neutral';
}

export function Badge({ label, tone = 'neutral' }: BadgeProps) {
  return <span className={tone === 'success' ? 'text-emerald-700' : 'text-slate-600'}>{label}</span>;
}`,
      },
    ],
    bestPractices: ['Name components in PascalCase.', 'Keep components small and focused on one responsibility.'],
    interviewQuestions: [
      {
        question: 'Why did React move from Class Components to Functional Components?',
        answer:
          'Functional components avoid confusing `this` binding, eliminate boilerplate lifecycle methods, and allow stateful logic to be reused cleanly via custom Hooks.',
      },
    ],
    resources: [{ title: 'Your First Component — react.dev', type: 'Official Docs', url: 'https://react.dev/learn/your-first-component' }],
    subjectKey: 'react',
    topicKey: 'react-components',
  },

  jsx: {
    key: 'jsx',
    title: 'JSX',
    category: 'React Fundamentals',
    tagline: 'Syntax extension that lets you write HTML-like markup directly inside JavaScript/TypeScript.',
    overview: [
      'JSX compiles to standard JavaScript function calls (`jsx(...)`). It lets you keep rendering logic and markup together while enjoying full JS expressions inside `{}`.',
    ],
    coreConcepts: [
      { title: 'Single Root Element', description: 'Return one root node or wrap siblings in a Fragment (`<>...</>`).' },
      { title: 'JS Expressions in {}', description: 'Embed variables, ternaries, and `.map()` calls directly inside markup.' },
      { title: 'camelCase Attributes', description: 'Use `className`, `htmlFor`, `onClick`, and close self-closing tags like `<img />`.' },
    ],
    examples: [
      {
        title: 'JSX Expressions & Fragment',
        language: 'tsx',
        code: `export function Greeting({ name, online }: { name: string; online: boolean }) {
  return (
    <>
      <h2>Hello, {name}</h2>
      <p>Status: {online ? 'Online' : 'Offline'}</p>
    </>
  );
}`,
      },
    ],
    bestPractices: ['Keep complex conditional logic outside JSX in helper variables or components.'],
    interviewQuestions: [
      {
        question: 'Can browsers execute JSX directly?',
        answer: 'No. Build tools like Vite/Babel/SWC transpile JSX into plain JavaScript calls before it runs in the browser.',
      },
    ],
    resources: [{ title: 'Writing Markup with JSX — react.dev', type: 'Official Docs', url: 'https://react.dev/learn/writing-markup-with-jsx' }],
    subjectKey: 'react',
    topicKey: 'react-intro',
  },

  'props-vs-state': {
    key: 'props-vs-state',
    title: 'Props vs State',
    category: 'React Component Basics',
    tagline: 'Props pass immutable data downward from parents; state holds mutable reactive data owned by a component.',
    overview: [
      'Understanding when data belongs in props versus state is fundamental to React data flow. Props are inputs to a component (like function arguments), while state is internal memory that changes over time in response to user actions or events.',
    ],
    coreConcepts: [
      { title: 'Props (Read-Only)', description: 'Passed from parent to child. A child must never mutate the props it receives.' },
      { title: 'State (Component Memory)', description: 'Managed inside the component (or lifted to a shared parent) with useState/useReducer.' },
      { title: 'Lifting State Up', description: 'When two siblings need the same changing value, move state to their closest common parent and pass it down as props.' },
    ],
    bestPractices: ['Do not copy props into useState unless you intentionally want a disconnected initial draft value.'],
    interviewQuestions: [
      {
        question: 'What happens if you mutate a prop directly?',
        answer: 'React treats props as immutable. Mutating them breaks one-way data flow, causes unpredictable UI bugs, and will not reliably trigger re-renders.',
      },
    ],
    resources: [{ title: 'Passing Props — react.dev', type: 'Official Docs', url: 'https://react.dev/learn/passing-props-to-a-component' }],
    subjectKey: 'react',
    topicKey: 'react-state',
  },
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Resolves rich detail content for any roadmap node.
 * Checks explicit `detailKey`, normalized `id`, normalized `title`, then builds
 * a clean structured learning guide so every single node is deeply informative.
 */
export function resolveSkillDetail(opts: {
  id: string;
  title: string;
  detailKey?: string;
  sectionTitle: string;
  roadmapTitle: string;
  summary?: string;
  subjectKey?: string;
  topicKey?: string;
  linkedRoadmapId?: string;
}): SkillDetailContent {
  const candidates = [
    opts.detailKey,
    slugify(opts.id),
    slugify(opts.title),
  ].filter(Boolean) as string[];

  for (const key of candidates) {
    const exact = SKILL_DETAILS[key.toLowerCase()];
    if (exact) {
      return {
        ...exact,
        subjectKey: opts.subjectKey ?? exact.subjectKey,
        topicKey: opts.topicKey ?? exact.topicKey,
        linkedRoadmapId: opts.linkedRoadmapId ?? exact.linkedRoadmapId,
      };
    }
  }

  // Also check partial well-known aliases (e.g. 'git-vcs' -> 'git')
  const lowerTitle = opts.title.toLowerCase();
  if (lowerTitle === 'git' || lowerTitle.startsWith('git ')) {
    const git = SKILL_DETAILS.git;
    return { ...git, subjectKey: opts.subjectKey ?? git.subjectKey, linkedRoadmapId: opts.linkedRoadmapId ?? git.linkedRoadmapId };
  }
  if (lowerTitle.includes('github')) {
    return { ...SKILL_DETAILS.github, subjectKey: opts.subjectKey ?? 'git' };
  }
  if (lowerTitle.includes('usestate')) return SKILL_DETAILS.usestate;
  if (lowerTitle.includes('useeffect')) return SKILL_DETAILS.useeffect;

  const query = encodeURIComponent(`${opts.title} documentation`);
  const guideQuery = encodeURIComponent(`${opts.title} tutorial guide`);

  return {
    key: slugify(opts.title),
    title: opts.title,
    category: `${opts.roadmapTitle} · ${opts.sectionTitle}`,
    tagline:
      opts.summary ??
      `Essential building block inside ${opts.sectionTitle} on the ${opts.roadmapTitle} path.`,
    overview: [
      `${opts.title} is a core topic in ${opts.sectionTitle} for anyone learning ${opts.roadmapTitle}. Understanding both the fundamentals and practical trade-offs helps you write cleaner, more maintainable solutions and answer interview questions with confidence.`,
      opts.summary
        ? `Key focus: ${opts.summary}`
        : `Focus first on how ${opts.title} solves real problems in ${opts.sectionTitle}, build one small working example from scratch, and then explore performance, edge cases, and team conventions.`,
    ],
    coreConcepts: [
      {
        title: `Why ${opts.title} exists`,
        description: `Understand the problem ${opts.title} solves inside ${opts.sectionTitle} and when it is the right choice over alternatives.`,
      },
      {
        title: 'Core primitives & mental model',
        description: `Learn the essential terminology, configuration, and lifecycle behavior you will use daily.`,
      },
      {
        title: 'Real-world integration',
        description: `Practice connecting ${opts.title} with adjacent tools in the ${opts.roadmapTitle} ecosystem.`,
      },
      {
        title: 'Debugging & trade-offs',
        description: `Recognize common failure modes, performance characteristics, and best practices used in production teams.`,
      },
    ],
    workflow: [
      { step: '1. Grasp the mental model', detail: `Read the official docs introduction for ${opts.title} and sketch how data or control flows.` },
      { step: '2. Build a small sandbox', detail: `Create a minimal working demo covering the 20% of ${opts.title} features used 80% of the time.` },
      { step: '3. Apply it in a real feature', detail: `Integrate ${opts.title} into a project in the Projects tab to retain what you learned.` },
      { step: '4. Mark as Done & review', detail: `Quiz yourself with the interview questions below and mark this node Done in your roadmap.` },
    ],
    bestPractices: [
      `Prefer simple, idiomatic ${opts.title} patterns before reaching for advanced abstractions.`,
      'Read error messages carefully and verify assumptions in a small reproducible example.',
      'Document non-obvious decisions so teammates can understand and maintain your work.',
    ],
    interviewQuestions: [
      {
        question: `What problem does ${opts.title} solve, and when would you choose it?`,
        answer: `Explain the primary pain point in ${opts.sectionTitle} that ${opts.title} addresses, give one concrete example from a project, and mention at least one alternative and trade-off.`,
      },
      {
        question: `What is one common mistake beginners make with ${opts.title}?`,
        answer: `Interviewers look for practical experience — highlight a real edge case, debugging lesson, or best practice you follow when using ${opts.title}.`,
      },
    ],
    resources: [
      {
        title: `${opts.title} Official Docs Search`,
        type: 'Official Docs',
        url: `https://www.google.com/search?q=${query}`,
        description: 'Jump straight to official documentation and API reference.',
      },
      {
        title: `${opts.title} Tutorial & Examples`,
        type: 'Guide',
        url: `https://www.google.com/search?q=${guideQuery}`,
        description: 'Find step-by-step articles and hands-on guides.',
      },
      {
        title: `MDN Web Docs`,
        type: 'Guide',
        url: `https://developer.mozilla.org/en-US/search?q=${encodeURIComponent(opts.title)}`,
        description: 'Trusted developer documentation and compatibility guides.',
      },
    ],
    subjectKey: opts.subjectKey,
    topicKey: opts.topicKey,
    linkedRoadmapId: opts.linkedRoadmapId,
  };
}
