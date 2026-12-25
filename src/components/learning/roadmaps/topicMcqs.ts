import type { SkillDetailContent, TopicMcqQuestion } from './roadmap.types';

/**
 * Curated 5-question MCQ exams for flagship roadmap topics.
 * Any topic without a hand-crafted bank receives a 5-question exam generated
 * dynamically from its own concepts, best practices, and workflow so every
 * topic on every roadmap has a real test before completion.
 */
const CURATED_MCQS: Record<string, TopicMcqQuestion[]> = {
  git: [
    {
      id: 'git-q1',
      question: 'Which command downloads new commits from a remote repository WITHOUT merging them into your current branch?',
      options: ['git pull', 'git fetch', 'git push', 'git merge'],
      correctIndex: 1,
      explanation: 'git fetch downloads remote commits and updates remote-tracking branches (like origin/main) without changing your working directory.',
    },
    {
      id: 'git-q2',
      question: 'Which command is the safest way to undo a commit that has ALREADY been pushed to a shared main branch?',
      options: ['git reset --hard HEAD~1', 'git revert <commit-hash>', 'git clean -fd', 'git checkout --force'],
      correctIndex: 1,
      explanation: 'git revert creates a new commit that reverses the earlier commit without rewriting shared history.',
    },
    {
      id: 'git-q3',
      question: 'What are the three main areas changes pass through in Git?',
      options: [
        'Local, Cloud, Mirror',
        'Working Directory, Staging Area (Index), Repository',
        'Branch, Tag, Fork',
        'Cache, Commit, Remote',
      ],
      correctIndex: 1,
      explanation: 'You edit files in the working directory, stage them with git add, and snapshot them permanently into the repository with git commit.',
    },
    {
      id: 'git-q4',
      question: 'Which flag with git reset moves HEAD back one commit while keeping your changes STAGED?',
      options: ['--hard', '--mixed', '--soft', '--force'],
      correctIndex: 2,
      explanation: 'git reset --soft HEAD~1 moves HEAD only, leaving all changes intact in the staging area.',
    },
    {
      id: 'git-q5',
      question: 'What does git stash temporarily do?',
      options: [
        'Deletes untracked files permanently',
        'Shelves uncommitted changes so you can switch branches cleanly',
        'Pushes code directly to GitHub',
        'Squashes all previous commits into one',
      ],
      correctIndex: 1,
      explanation: 'git stash saves your dirty working directory changes onto a stack so you can apply them back later with git stash pop.',
    },
  ],

  github: [
    {
      id: 'gh-q1',
      question: 'What is the main difference between cloning and forking a repository on GitHub?',
      options: [
        'Cloning creates a cloud copy; forking downloads locally',
        'Cloning downloads locally; forking creates an independent copy under your GitHub account',
        'They are identical operations',
        'Forking only copies the latest commit without history',
      ],
      correctIndex: 1,
      explanation: 'Forking copies the repo to your GitHub account (often for contributing back via PR), while cloning copies a repo to your local machine.',
    },
    {
      id: 'gh-q2',
      question: 'What is the primary purpose of a Pull Request (PR)?',
      options: [
        'To permanently delete a branch',
        'To propose changes, run checks, inspect diffs, and review code before merging',
        'To install npm packages automatically',
        'To bypass branch protection rules',
      ],
      correctIndex: 1,
      explanation: 'Pull Requests facilitate code review, CI validation, and collaborative discussion before integrating branch changes.',
    },
    {
      id: 'gh-q3',
      question: 'Which GitHub feature automates linting, testing, and deployment on pushes and PRs?',
      options: ['GitHub Pages', 'GitHub Actions', 'GitHub Gists', 'GitHub Stars'],
      correctIndex: 1,
      explanation: 'GitHub Actions runs YAML-defined CI/CD workflows inside `.github/workflows/`.',
    },
    {
      id: 'gh-q4',
      question: 'Which file tells Git and GitHub which files (like node_modules or .env) should NOT be tracked?',
      options: ['README.md', '.gitignore', 'package.json', 'LICENSE'],
      correctIndex: 1,
      explanation: '.gitignore lists path patterns to exclude from Git tracking and commits.',
    },
    {
      id: 'gh-q5',
      question: 'What is a recommended branch protection practice for the main branch?',
      options: [
        'Allow anyone to force-push directly',
        'Require Pull Request reviews and passing CI checks before merging',
        'Disable commit history logging',
        'Store secrets in README.md',
      ],
      correctIndex: 1,
      explanation: 'Requiring PR reviews and green CI checks keeps the main branch stable and deployable.',
    },
  ],

  html: [
    {
      id: 'html-q1',
      question: 'Which HTML element is best suited for the primary, unique content of a page?',
      options: ['<div id="box">', '<main>', '<span>', '<aside>'],
      correctIndex: 1,
      explanation: '<main> semantically identifies the dominant content of the document for accessibility and SEO.',
    },
    {
      id: 'html-q2',
      question: 'What is the difference between defer and async on a <script> tag?',
      options: [
        'defer executes in document order before DOMContentLoaded; async executes as soon as downloaded',
        'async pauses HTML parsing immediately; defer blocks rendering',
        'defer only works with inline scripts',
        'There is no difference',
      ],
      correctIndex: 0,
      explanation: 'Both download in parallel, but defer preserves script order and runs after parsing completes.',
    },
    {
      id: 'html-q3',
      question: 'Which element should you use to trigger an in-page action (like opening a modal or submitting a form)?',
      options: ['<div onClick>', '<button>', '<span>', '<b>'],
      correctIndex: 1,
      explanation: '<button> provides built-in keyboard accessibility, focus management, and semantic role.',
    },
    {
      id: 'html-q4',
      question: 'Which attribute links a <label> element to its corresponding <input>?',
      options: ['name', 'for', 'target', 'href'],
      correctIndex: 1,
      explanation: 'The label’s `for` attribute (htmlFor in JSX) matches the input’s `id` for accessibility and click focus.',
    },
    {
      id: 'html-q5',
      question: 'Why should images include an alt attribute?',
      options: [
        'It speeds up image compression',
        'It provides fallback text for screen readers and broken image loads',
        'It replaces the src attribute',
        'It changes image border radius',
      ],
      correctIndex: 1,
      explanation: 'Alt text describes visual content to assistive technologies and displays when an image fails to load.',
    },
  ],

  css: [
    {
      id: 'css-q1',
      question: 'What does `box-sizing: border-box` change about an element?',
      options: [
        'Margins are removed automatically',
        'Declared width and height include padding and border',
        'Elements become inline by default',
        'Z-index is reset to 0',
      ],
      correctIndex: 1,
      explanation: 'border-box prevents padding and borders from expanding an element beyond its specified width/height.',
    },
    {
      id: 'css-q2',
      question: 'When should you prefer CSS Grid over Flexbox?',
      options: [
        'For aligning a single row of buttons',
        'For 2D layouts that control both rows and columns together',
        'Only for text coloring',
        'Grid does not support gap',
      ],
      correctIndex: 1,
      explanation: 'Flexbox is 1-dimensional (row OR column), while CSS Grid excels at 2-dimensional layouts.',
    },
    {
      id: 'css-q3',
      question: 'Which selector has the HIGHEST specificity among the following?',
      options: ['div p', '.card .title', '#header', 'button:hover'],
      correctIndex: 2,
      explanation: 'An ID selector (#header) outweighs class, pseudo-class, and element selectors.',
    },
    {
      id: 'css-q4',
      question: 'Which CSS property defines reusable theme tokens like `--primary`?',
      options: ['CSS Variables (Custom Properties)', 'float', 'display: inline', 'content'],
      correctIndex: 0,
      explanation: 'Custom properties declared on `:root` can be referenced anywhere with `var(--token)`.',
    },
    {
      id: 'css-q5',
      question: 'What is the modern way to add even space between Flex or Grid items without margin hacks?',
      options: ['float', 'gap', 'text-indent', 'vertical-align'],
      correctIndex: 1,
      explanation: 'The `gap` property creates clean spacing strictly between tracks/items without outer margin issues.',
    },
  ],

  javascript: [
    {
      id: 'js-q1',
      question: 'Which equality operator avoids implicit type coercion in JavaScript?',
      options: ['==', '===', '!=', '='],
      correctIndex: 1,
      explanation: '`===` (strict equality) checks both value and type without coercing operands.',
    },
    {
      id: 'js-q2',
      question: 'What is a closure in JavaScript?',
      options: [
        'A syntax error inside a loop',
        'A function that retains access to variables from its outer lexical scope',
        'A way to exit Node.js immediately',
        'A built-in browser storage API',
      ],
      correctIndex: 1,
      explanation: 'Closures let inner functions remember outer variables even after the outer function has returned.',
    },
    {
      id: 'js-q3',
      question: 'Which queue is drained FIRST after synchronous code finishes on the call stack?',
      options: ['Macrotask queue (setTimeout)', 'Microtask queue (Promise callbacks)', 'Network queue', 'Render queue'],
      correctIndex: 1,
      explanation: 'The event loop processes all queued microtasks (Promises) before picking the next macrotask.',
    },
    {
      id: 'js-q4',
      question: 'Which array method creates a NEW array containing only elements that pass a test function?',
      options: ['.forEach()', '.filter()', '.push()', '.splice()'],
      correctIndex: 1,
      explanation: '.filter() returns a new shallow array containing items where the predicate returned true.',
    },
    {
      id: 'js-q5',
      question: 'Which keyword should you default to when declaring variables that will not be reassigned?',
      options: ['var', 'let', 'const', 'global'],
      correctIndex: 2,
      explanation: 'Defaulting to `const` prevents accidental reassignment and communicates intent clearly.',
    },
  ],

  typescript: [
    {
      id: 'ts-q1',
      question: 'What is the key safety advantage of `unknown` over `any` in TypeScript?',
      options: [
        '`unknown` is faster at runtime',
        '`unknown` forces you to narrow or validate the type before using it',
        '`any` cannot hold strings',
        'They behave identically',
      ],
      correctIndex: 1,
      explanation: '`any` disables type checking completely, while `unknown` stays type-safe until narrowed.',
    },
    {
      id: 'ts-q2',
      question: 'Which utility type makes all properties of type `T` optional?',
      options: ['Required<T>', 'Partial<T>', 'Readonly<T>', 'Pick<T>'],
      correctIndex: 1,
      explanation: '`Partial<T>` marks every property in `T` as optional (`?`).',
    },
    {
      id: 'ts-q3',
      question: 'Which tsconfig option enables the full suite of recommended type-safety checks?',
      options: ['"allowJs": true', '"strict": true', '"noEmit": false', '"skipLibCheck": false'],
      correctIndex: 1,
      explanation: 'Enabling `"strict": true` turns on strictNullChecks, noImplicitAny, and other critical checks.',
    },
    {
      id: 'ts-q4',
      question: 'What are TypeScript types at runtime after compilation to JavaScript?',
      options: [
        'Enforced by V8 engine',
        'Completely erased (zero runtime overhead)',
        'Stored in localStorage',
        'Converted into classes',
      ],
      correctIndex: 1,
      explanation: 'TypeScript performs static checking at compile time and strips type annotations from emitted JS.',
    },
    {
      id: 'ts-q5',
      question: 'Which feature lets you write reusable functions that preserve the caller’s type?',
      options: ['Enums', 'Generics (<T>)', 'Namespaces', 'Any casts'],
      correctIndex: 1,
      explanation: 'Generics capture input types so outputs remain accurately typed across diverse usages.',
    },
  ],

  react: [
    {
      id: 'react-q1',
      question: 'Why are `key` props important when rendering lists in React?',
      options: [
        'They style list borders automatically',
        'They give each element a stable identity for accurate reconciliation',
        'They encrypt DOM attributes',
        'They replace useState',
      ],
      correctIndex: 1,
      explanation: 'Stable unique keys let React match items across re-renders instead of reusing the wrong DOM/component state.',
    },
    {
      id: 'react-q2',
      question: 'Which Hook lets you add reactive local state to a function component?',
      options: ['useEffect', 'useState', 'useRef', 'useId'],
      correctIndex: 1,
      explanation: 'useState returns `[value, setValue]` and triggers a re-render whenever state is updated.',
    },
    {
      id: 'react-q3',
      question: 'How should you update an array in React state?',
      options: [
        'Mutate it directly with arr.push()',
        'Return a new array reference (e.g. [...prev, newItem])',
        'Call window.location.reload()',
        'Assign it directly to props',
      ],
      correctIndex: 1,
      explanation: 'React detects state updates by reference equality, so state updates must always be immutable.',
    },
    {
      id: 'react-q4',
      question: 'When should you use `setCount(prev => prev + 1)` instead of `setCount(count + 1)`?',
      options: [
        'When updating based on the previous state (especially across batched updates)',
        'Only inside CSS files',
        'Only when count is a string',
        'Never',
      ],
      correctIndex: 0,
      explanation: 'The functional updater guarantees you compute from the latest queued state snapshot.',
    },
    {
      id: 'react-q5',
      question: 'In React, how does data normally flow between components?',
      options: ['Bidirectionally through globals', 'One-way (top-down) via props', 'Only via URL hashes', 'Bottom-up via CSS'],
      correctIndex: 1,
      explanation: 'Data flows downward via props; children communicate upward via callback functions passed as props.',
    },
  ],

  sql: [
    {
      id: 'sql-q1',
      question: 'What is the difference between WHERE and HAVING?',
      options: [
        'WHERE filters rows BEFORE grouping; HAVING filters groups AFTER GROUP BY',
        'HAVING filters rows before SELECT; WHERE sorts results',
        'They are completely interchangeable',
        'WHERE only works with numbers',
      ],
      correctIndex: 0,
      explanation: 'WHERE operates on individual rows prior to aggregation, whereas HAVING filters aggregated groups.',
    },
    {
      id: 'sql-q2',
      question: 'Which JOIN returns ALL rows from the left table and matching rows (or NULL) from the right table?',
      options: ['INNER JOIN', 'LEFT JOIN', 'CROSS JOIN', 'NATURAL DELETE'],
      correctIndex: 1,
      explanation: 'LEFT JOIN preserves every row from the left table even when no matching row exists in the right table.',
    },
    {
      id: 'sql-q3',
      question: 'What does ACID stand for in relational database transactions?',
      options: [
        'Array, Column, Index, Data',
        'Atomicity, Consistency, Isolation, Durability',
        'Access, Cache, Input, Delete',
        'Async, Commit, Insert, Drop',
      ],
      correctIndex: 1,
      explanation: 'ACID properties guarantee reliable, safe transaction processing even during failures or concurrency.',
    },
    {
      id: 'sql-q4',
      question: 'What is the primary defense against SQL Injection attacks?',
      options: [
        'Using SELECT * everywhere',
        'Parameterized queries / prepared statements',
        'Storing SQL in HTML comments',
        'Removing all indexes',
      ],
      correctIndex: 1,
      explanation: 'Parameterized queries separate SQL code from user input so injected text is never executed as SQL.',
    },
    {
      id: 'sql-q5',
      question: 'Which window function assigns ranks with NO gaps when there are ties?',
      options: ['ROW_NUMBER()', 'RANK()', 'DENSE_RANK()', 'COUNT(*)'],
      correctIndex: 2,
      explanation: 'DENSE_RANK() gives tied rows the same rank and does not skip the next rank number.',
    },
  ],

  docker: [
    {
      id: 'dk-q1',
      question: 'How is a Docker container different from a Virtual Machine?',
      options: [
        'A container includes a full guest OS kernel per app',
        'A container shares the host OS kernel, making it lightweight and fast',
        'Containers cannot run Linux apps',
        'VMs cannot expose network ports',
      ],
      correctIndex: 1,
      explanation: 'Containers isolate processes using OS namespaces and cgroups while sharing the host kernel.',
    },
    {
      id: 'dk-q2',
      question: 'What is the relationship between a Docker image and a container?',
      options: [
        'An image is a read-only blueprint; a container is a running instance of it',
        'A container builds an image on shutdown',
        'They are two names for the same thing',
        'Images only store logs',
      ],
      correctIndex: 0,
      explanation: 'You can launch many isolated containers from a single immutable Docker image.',
    },
    {
      id: 'dk-q3',
      question: 'Why should `COPY package*.json ./` come BEFORE `COPY . .` in a Dockerfile?',
      options: [
        'To disable caching',
        'To leverage Docker layer caching so dependencies only reinstall when lockfiles change',
        'To skip running npm install',
        'Docker rejects copying all files first',
      ],
      correctIndex: 1,
      explanation: 'Putting dependency installation in an earlier layer speeds up builds when only source code changes.',
    },
    {
      id: 'dk-q4',
      question: 'What do Docker volumes solve?',
      options: [
        'Audio playback',
        'Persisting data outside a container’s ephemeral filesystem',
        'Minifying JavaScript bundles',
        'Generating TLS certificates automatically',
      ],
      correctIndex: 1,
      explanation: 'Volumes preserve database files and uploads even when containers are recreated or replaced.',
    },
    {
      id: 'dk-q5',
      question: 'Which tool defines and starts multi-container stacks (app + DB + cache) from one YAML file?',
      options: ['Docker Compose', 'Docker Hub', 'git init', 'webpack'],
      correctIndex: 0,
      explanation: 'Docker Compose orchestrates multiple connected local services with a single `docker compose up`.',
    },
  ],

  http: [
    {
      id: 'http-q1',
      question: 'What is the difference between HTTP status codes 401 and 403?',
      options: [
        '401 = Not Found; 403 = Server Crash',
        '401 = Unauthenticated (missing/invalid credentials); 403 = Authenticated but not authorized',
        '403 asks the user to retry later',
        'They mean the exact same thing',
      ],
      correctIndex: 1,
      explanation: '401 means the server does not know who you are; 403 means it knows who you are, but denies permission.',
    },
    {
      id: 'http-q2',
      question: 'Which HTTP method is typically used for a PARTIAL update of an existing resource?',
      options: ['GET', 'PATCH', 'HEAD', 'OPTIONS'],
      correctIndex: 1,
      explanation: 'PATCH applies partial modifications, whereas PUT replaces the full resource representation.',
    },
    {
      id: 'http-q3',
      question: 'What does DNS do before an HTTP request reaches a server?',
      options: [
        'Compresses CSS files',
        'Translates a human-readable domain name into an IP address',
        'Validates JWT signatures',
        'Renders HTML in the DOM',
      ],
      correctIndex: 1,
      explanation: 'The Domain Name System resolves domain names (like example.com) to IP addresses.',
    },
    {
      id: 'http-q4',
      question: 'Why does CORS exist in web browsers?',
      options: [
        'To prevent browsers from loading fonts',
        'To protect users by restricting unauthorized cross-origin requests under the Same-Origin Policy',
        'To speed up DNS lookups',
        'To encrypt local files',
      ],
      correctIndex: 1,
      explanation: 'CORS lets servers explicitly specify which external origins are permitted to read their responses.',
    },
    {
      id: 'http-q5',
      question: 'Which HTTP status class represents successful responses?',
      options: ['1xx', '2xx', '4xx', '5xx'],
      correctIndex: 1,
      explanation: '2xx status codes (200 OK, 201 Created, 204 No Content) indicate the request succeeded.',
    },
  ],

  usestate: [
    {
      id: 'us-q1',
      question: 'What does `useState(initial)` return?',
      options: ['Just the state value', 'A tuple `[state, setState]`', 'A Promise', 'A DOM ref object'],
      correctIndex: 1,
      explanation: 'useState returns an array containing the current state value and its setter function.',
    },
    {
      id: 'us-q2',
      question: 'Why does `console.log(count)` print the old value immediately after `setCount(count + 1)`?',
      options: [
        'useState is broken',
        'State setters schedule the next render; the current render variable stays unchanged',
        'console.log runs backwards',
        'React discards the update',
      ],
      correctIndex: 1,
      explanation: 'State variables behave like snapshots for each render.',
    },
    {
      id: 'us-q3',
      question: 'How do you run an expensive initial state calculation ONLY on the first render?',
      options: ['useState(compute())', 'useState(() => compute())', 'useState(null)', 'Compute inside useEffect'],
      correctIndex: 1,
      explanation: 'Passing an initializer function enables lazy initialization so React invokes it only once on mount.',
    },
    {
      id: 'us-q4',
      question: 'What is the safest way to delete an item by index from an array in state?',
      options: [
        'items.splice(index, 1)',
        'setItems(prev => prev.filter((_, i) => i !== index))',
        'delete items[index]',
        'items.length = 0',
      ],
      correctIndex: 1,
      explanation: 'filter() returns a brand-new array without mutating the existing state.',
    },
    {
      id: 'us-q5',
      question: 'Which rule must ALL React Hooks obey?',
      options: [
        'Call Hooks only at the top level of React functions (not inside loops or conditions)',
        'Call Hooks only inside class constructors',
        'Always call Hooks inside try/catch blocks',
        'Only use one Hook per file',
      ],
      correctIndex: 0,
      explanation: 'React tracks Hooks by call order across renders, so their call order must never change.',
    },
  ],

  useeffect: [
    {
      id: 'ue-q1',
      question: 'When does a `useEffect` with an empty dependency array `[]` run?',
      options: ['On every keystroke', 'Once after the initial mount', 'Only on unmount', 'Never'],
      correctIndex: 1,
      explanation: 'An empty dependency array tells React the effect depends on no reactive values, so it runs once on mount.',
    },
    {
      id: 'ue-q2',
      question: 'When does the cleanup function returned from `useEffect` execute?',
      options: [
        'Only when an error is thrown',
        'Before re-running the effect on dependency change and when the component unmounts',
        'Before the first render',
        'Never in React 18+',
      ],
      correctIndex: 1,
      explanation: 'Cleanups prevent memory leaks by canceling subscriptions, timers, or AbortControllers.',
    },
    {
      id: 'ue-q3',
      question: 'What is the recommended way to cancel an in-flight `fetch` inside `useEffect`?',
      options: ['window.stop()', 'AbortController signal aborted in cleanup', 'setTimeout(0)', 'Throw an error'],
      correctIndex: 1,
      explanation: 'AbortController avoids race conditions and stale responses updating unmounted or changed views.',
    },
    {
      id: 'ue-q4',
      question: 'Which case should NOT use `useEffect`?',
      options: [
        'Subscribing to window resize events',
        'Deriving `fullName` from `firstName` and `lastName` props',
        'Synchronizing with a charting library',
        'Setting up a WebSocket connection',
      ],
      correctIndex: 1,
      explanation: 'Derived values should be computed directly during render rather than synced via useEffect.',
    },
    {
      id: 'ue-q5',
      question: 'What happens if you call `setState` unconditionally inside a `useEffect` with NO dependency array?',
      options: ['It runs once', 'It causes an infinite re-render loop', 'React skips it silently', 'It resets props'],
      correctIndex: 1,
      explanation: 'No dependency array runs after every render, which triggers another state update and render endlessly.',
    },
  ],
};

/** Generates a 5-question MCQ exam for any topic so every node can be tested before completion. */
export function getTopicMcqs(detail: SkillDetailContent): TopicMcqQuestion[] {
  const curated = CURATED_MCQS[detail.key.toLowerCase()];
  if (curated && curated.length >= 5) return curated;

  const t = detail.title;
  const c0 = detail.coreConcepts[0];
  const c1 = detail.coreConcepts[1];
  const bp0 = detail.bestPractices[0] ?? `Follow idiomatic ${t} patterns and keep code simple and maintainable.`;
  const q0 = detail.interviewQuestions[0];

  return [
    {
      id: `${detail.key}-g1`,
      question: `What best describes the primary purpose of ${t}?`,
      options: [
        detail.tagline,
        `Replacing version control systems completely`,
        `Eliminating the need for testing and code review`,
        `Disabling browser and runtime security checks`,
      ],
      correctIndex: 0,
      explanation: detail.overview[0] ?? detail.tagline,
    },
    {
      id: `${detail.key}-g2`,
      question: c0
        ? `Which statement accurately explains "${c0.title}" in ${t}?`
        : `Which mindset helps most when starting to learn ${t}?`,
      options: [
        c0 ? c0.description : `Master the fundamentals and build one small working demo first`,
        `Avoid reading official documentation or testing edge cases`,
        `Hardcode all production secrets inside source files`,
        `Skip error handling to make code shorter`,
      ],
      correctIndex: 0,
      explanation: c0 ? `${c0.title}: ${c0.description}` : `Strong fundamentals make debugging and scaling ${t} far easier.`,
    },
    {
      id: `${detail.key}-g3`,
      question: `Which of the following is a recommended best practice when working with ${t}?`,
      options: [
        `Copy-paste solutions without understanding trade-offs`,
        bp0,
        `Mix unrelated changes into one massive commit`,
        `Ignore warnings and failing checks during development`,
      ],
      correctIndex: 1,
      explanation: `Best practice: ${bp0}`,
    },
    {
      id: `${detail.key}-g4`,
      question: c1
        ? `How does "${c1.title}" help you work effectively with ${t}?`
        : `What is the recommended workflow step after reading about ${t}?`,
      options: [
        `It prevents teams from collaborating on code`,
        `It removes all runtime performance constraints`,
        c1 ? c1.description : `Build a small sandbox example and apply it in a real feature`,
        `It replaces the need for automated tests`,
      ],
      correctIndex: 2,
      explanation: c1 ? `${c1.title}: ${c1.description}` : `Hands-on practice locks in your mental model of ${t}.`,
    },
    {
      id: `${detail.key}-g5`,
      question: q0 ? q0.question : `What should you emphasize when discussing ${t} in a technical interview?`,
      options: [
        q0
          ? q0.answer.slice(0, 140) + (q0.answer.length > 140 ? '…' : '')
          : `The problem it solves, a concrete example, and key trade-offs`,
        `Memorizing buzzwords without understanding how it works`,
        `Never mentioning alternatives or limitations`,
        `Claiming there are zero edge cases`,
      ],
      correctIndex: 0,
      explanation: q0
        ? q0.answer
        : `Interviewers look for clarity on why you chose ${t}, how you used it, and the trade-offs involved.`,
    },
  ];
}
