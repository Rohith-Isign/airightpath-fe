import type { CommLevel } from '@/types/communication.types';

export type SpeakingTaskKind = 'READ_ALOUD' | 'SUMMARIZE';

export interface SpeakingTaskDef {
  id: string;
  level: CommLevel;
  kind: SpeakingTaskKind;
  title: string;
  badge: string;
  description: string;
  /** Minimum word match (%) for READ_ALOUD, or minimum summary words for SUMMARIZE. */
  targetThreshold: number;
}

export interface SpeakingPrompt {
  id: string;
  taskId: string;
  /** Topic title displayed prominently above the content. */
  label: string;
  /** Sentences to read aloud (READ_ALOUD) or optional reference paragraph (SUMMARIZE). */
  prompt: string;
  /** Short speaking brief shown prominently on the Topic Card (SUMMARIZE). */
  topicPrompt?: string;
  /** Key ideas/concepts for the candidate to cover when summarizing. */
  cues?: string[];
  /** Keywords checked to measure key-idea coverage in spoken summaries. */
  keywords?: string[];
  /** Example strong spoken summary (or exact passage for Read Aloud). */
  modelAnswer: string;
  /** Short coaching tip to help the candidate improve real communication. */
  tip: string;
}

export const LEVELS: { key: CommLevel; label: string; hint: string }[] = [
  { key: 'BEGINNER', label: 'Basic', hint: 'Short, everyday sentences & familiar topics' },
  { key: 'INTERMEDIATE', label: 'Intermediate', hint: 'Workplace updates & project topics' },
  { key: 'ADVANCED', label: 'Advanced', hint: 'Technical & leadership topics' },
];

export const SPEAKING_TASKS: SpeakingTaskDef[] = [
  // ── Basic ───────────────────────────────────────────────────────────────
  {
    id: 'basic-read-aloud',
    level: 'BEGINNER',
    kind: 'READ_ALOUD',
    title: 'Read Aloud',
    badge: 'Clarity',
    description: 'Read the displayed sentences clearly with steady pace and clean pronunciation.',
    targetThreshold: 75,
  },
  {
    id: 'basic-summarize',
    level: 'BEGINNER',
    kind: 'SUMMARIZE',
    title: 'Summarize the Topic',
    badge: 'Summary',
    description: 'Speak clearly in your own words about the given everyday topic.',
    targetThreshold: 10,
  },

  // ── Intermediate ────────────────────────────────────────────────────────
  {
    id: 'inter-read-aloud',
    level: 'INTERMEDIATE',
    kind: 'READ_ALOUD',
    title: 'Read Aloud',
    badge: 'Clarity',
    description: 'Read realistic workplace and interview sentences aloud with smooth phrasing.',
    targetThreshold: 75,
  },
  {
    id: 'inter-summarize',
    level: 'INTERMEDIATE',
    kind: 'SUMMARIZE',
    title: 'Summarize the Topic',
    badge: 'Summary',
    description: 'Summarize the given workplace topic using cause, action, and result.',
    targetThreshold: 15,
  },

  // ── Advanced ────────────────────────────────────────────────────────────
  {
    id: 'adv-read-aloud',
    level: 'ADVANCED',
    kind: 'READ_ALOUD',
    title: 'Read Aloud',
    badge: 'Clarity',
    description: 'Deliver technical and executive passages with crisp pacing and confidence.',
    targetThreshold: 75,
  },
  {
    id: 'adv-summarize',
    level: 'ADVANCED',
    kind: 'SUMMARIZE',
    title: 'Summarize the Topic',
    badge: 'Summary',
    description: 'Deliver a crisp, structured summary on the given technical or leadership topic.',
    targetThreshold: 20,
  },
];

export const SPEAKING_PROMPTS: SpeakingPrompt[] = [
  // ── Basic: Read Aloud (6 random prompts) ────────────────────────────────
  {
    id: 'b-ra-1',
    taskId: 'basic-read-aloud',
    label: 'Team Welcome',
    prompt: 'Good morning everyone, I am excited to work with you on this new project. Please feel free to reach out if you need any help from me.',
    modelAnswer: 'Good morning everyone, I am excited to work with you on this new project. Please feel free to reach out if you need any help from me.',
    tip: 'Pause briefly after "Good morning everyone" so your greeting sounds warm and unhurried.',
  },
  {
    id: 'b-ra-2',
    taskId: 'basic-read-aloud',
    label: 'Daily Progress',
    prompt: 'I finished updating the contact form today. Tomorrow morning I will test it on mobile devices and share the final link with the team.',
    modelAnswer: 'I finished updating the contact form today. Tomorrow morning I will test it on mobile devices and share the final link with the team.',
    tip: 'Pronounce word endings like "finished" and "updating" cleanly without rushing.',
  },
  {
    id: 'b-ra-3',
    taskId: 'basic-read-aloud',
    label: 'Asking Politely',
    prompt: 'Could you share the document link again? I would like to read the notes carefully before our call starts.',
    modelAnswer: 'Could you share the document link again? I would like to read the notes carefully before our call starts.',
    tip: 'Raise your pitch gently at the end of polite requests so they sound friendly.',
  },
  {
    id: 'b-ra-4',
    taskId: 'basic-read-aloud',
    label: 'Quick Gratitude',
    prompt: 'Thank you for your quick response. Your clear example helped me solve the login issue right away.',
    modelAnswer: 'Thank you for your quick response. Your clear example helped me solve the login issue right away.',
    tip: 'Stress positive words like "quick", "clear", and "right away" for natural warmth.',
  },
  {
    id: 'b-ra-5',
    taskId: 'basic-read-aloud',
    label: 'Scheduling a Meeting',
    prompt: 'Are you available at four o clock today for a short meeting? We can review the design changes in ten minutes.',
    modelAnswer: 'Are you available at four o clock today for a short meeting? We can review the design changes in ten minutes.',
    tip: 'Slow down slightly on times and numbers so listeners catch them immediately.',
  },
  {
    id: 'b-ra-6',
    taskId: 'basic-read-aloud',
    label: 'Simple Project Intro',
    prompt: 'I built a simple web app that helps students track their daily study goals. It shows completed tasks and reminds them before deadlines.',
    modelAnswer: 'I built a simple web app that helps students track their daily study goals. It shows completed tasks and reminds them before deadlines.',
    tip: 'Break longer sentences at natural pauses ("goals", "tasks") to keep your voice steady.',
  },

  // ── Basic: Summarize the Topic (6 random paragraphs) ────────────────────
  {
    id: 'b-sum-1',
    taskId: 'basic-summarize',
    label: 'Morning Team Stand-up',
    topicPrompt: 'Explain what a daily morning stand-up meeting is and why software teams do it.',
    prompt:
      'Every morning at nine thirty, our software team meets for ten minutes to share updates. Each person talks about what they finished yesterday, what they plan to do today, and whether anything is blocking their work. This short habit keeps everyone informed and helps us solve problems early.',
    cues: ['Ten-minute morning meeting', 'Share yesterday, today, blockers', 'Helps solve problems early'],
    keywords: ['morning', 'meeting', 'team', 'ten', 'updates', 'yesterday', 'today', 'blockers', 'problems', 'early', 'standup'],
    modelAnswer:
      'Our team holds a ten-minute stand-up every morning to share completed work, daily plans, and blockers so issues get solved early.',
    tip: 'Skip extra details — aim for one or two clear sentences covering Who, What, and Why.',
  },
  {
    id: 'b-sum-2',
    taskId: 'basic-summarize',
    label: 'Keeping Passwords Safe',
    topicPrompt: 'Explain why password safety matters and what habits keep your online accounts safe.',
    prompt:
      'Using the same simple password on every website puts your personal data at risk. Security experts recommend creating a long, unique password for each account and turning on two-factor authentication. Even if one website is hacked, your other accounts remain safe.',
    cues: ['Do not reuse weak passwords', 'Use unique passwords + 2FA', 'Keeps other accounts safe'],
    keywords: ['password', 'passwords', 'unique', 'different', 'safe', 'security', 'two', 'factor', 'accounts', 'risk', 'hacked'],
    modelAnswer:
      'Reusing simple passwords is risky, so you should use unique strong passwords with two-factor authentication to protect all your accounts.',
    tip: 'Lead with the main warning, then give the main recommendation in your own words.',
  },
  {
    id: 'b-sum-3',
    taskId: 'basic-summarize',
    label: 'Why Taking Notes Helps',
    topicPrompt: 'Describe why taking notes during work meetings helps you and your teammates.',
    prompt:
      'During busy work calls, it is easy to forget small details or deadlines. Writing down key action items and owners during the meeting keeps tasks clear for everyone. Sharing a short summary message afterward also helps teammates who missed the call stay updated.',
    cues: ['Prevents forgetting details', 'Record tasks & owners', 'Share summary afterward'],
    keywords: ['notes', 'meeting', 'forget', 'tasks', 'deadlines', 'action', 'owners', 'summary', 'share', 'updated'],
    modelAnswer:
      'Taking notes during meetings prevents missed deadlines by tracking tasks and owners, and sharing a summary keeps absent teammates updated.',
    tip: 'Try starting your summary with "The main idea is..." or the action itself.',
  },
  {
    id: 'b-sum-4',
    taskId: 'basic-summarize',
    label: 'Learning by Building',
    topicPrompt: 'Share why building small coding projects helps more than only watching tutorials.',
    prompt:
      'Watching tutorials teaches you how a programming language works, but real confidence comes from writing code yourself. Building small projects helps you face real errors, search for answers, and remember concepts much longer. Over time, solving small problems prepares you for bigger real-world systems.',
    cues: ['Tutorials alone are not enough', 'Build small projects', 'Solving errors builds confidence'],
    keywords: ['tutorials', 'build', 'projects', 'code', 'practice', 'errors', 'confidence', 'remember', 'real', 'learn'],
    modelAnswer:
      'Tutorials are helpful, but building small projects and fixing real errors is the best way to gain coding confidence and remember concepts.',
    tip: 'Compare the two ideas briefly ("tutorials" vs "building projects") for a crisp summary.',
  },
  {
    id: 'b-sum-5',
    taskId: 'basic-summarize',
    label: 'Remote Work Communication',
    topicPrompt: 'Explain how teammates working remotely should communicate clearly with each other.',
    prompt:
      'When teammates work from different cities or homes, they cannot walk over to a desk to ask quick questions. Clear written messages with full context save hours of back-and-forth chat. Whenever a topic gets confusing, hopping on a quick five-minute video call clears things up right away.',
    cues: ['Remote teams need clear writing', 'Include full context', 'Use short calls when confused'],
    keywords: ['remote', 'teammates', 'clear', 'messages', 'context', 'save', 'time', 'call', 'video', 'confusing'],
    modelAnswer:
      'In remote teams, writing clear messages with context saves time, and switching to a quick video call helps resolve confusion faster.',
    tip: 'Combine related sentences into one natural sentence instead of repeating the paragraph word for word.',
  },
  {
    id: 'b-sum-6',
    taskId: 'basic-summarize',
    label: 'Testing Before Release',
    topicPrompt: 'Explain why testing a feature before releasing it is important for users and the team.',
    prompt:
      'Releasing a new website feature without testing often causes broken buttons or slow pages for users. Checking the main user flows before launch catches simple mistakes while they are still cheap to fix. As a result, customers enjoy a smooth experience and the team avoids late-night emergencies.',
    cues: ['Skipping tests causes bugs', 'Test main flows before launch', 'Cheaper fixes & happy users'],
    keywords: ['test', 'testing', 'feature', 'release', 'bugs', 'mistakes', 'users', 'customers', 'smooth', 'fix', 'launch'],
    modelAnswer:
      'Testing main user flows before releasing a feature catches mistakes early, saves fix costs, and gives customers a smoother experience.',
    tip: 'End your summary with the benefit or outcome ("smoother experience").',
  },

  // ── Intermediate: Read Aloud (6 random prompts) ─────────────────────────
  {
    id: 'i-ra-1',
    taskId: 'inter-read-aloud',
    label: 'Stand-up Status',
    prompt:
      'I resolved the API timeout issue this morning and added automated unit tests. Next, I am coordinating with QA to verify the fix in staging before tomorrow afternoon’s release.',
    modelAnswer:
      'I resolved the API timeout issue this morning and added automated unit tests. Next, I am coordinating with QA to verify the fix in staging before tomorrow afternoon’s release.',
    tip: 'Group ideas cleanly by pausing between what you completed and what comes next.',
  },
  {
    id: 'i-ra-2',
    taskId: 'inter-read-aloud',
    label: 'Clarifying Requirements',
    prompt:
      'Before we start building the upload feature, could we confirm the expected behavior when a user selects an empty or unsupported file? Aligning on edge cases now will save rework later.',
    modelAnswer:
      'Before we start building the upload feature, could we confirm the expected behavior when a user selects an empty or unsupported file? Aligning on edge cases now will save rework later.',
    tip: 'Emphasize "empty or unsupported" slightly so listeners catch the exact edge case.',
  },
  {
    id: 'i-ra-3',
    taskId: 'inter-read-aloud',
    label: 'Handling a Deadline',
    prompt:
      'To deliver on time without compromising quality, I suggest releasing the core checkout workflow first and scheduling the reporting charts for next week’s sprint.',
    modelAnswer:
      'To deliver on time without compromising quality, I suggest releasing the core checkout workflow first and scheduling the reporting charts for next week’s sprint.',
    tip: 'Keep your tone calm and collaborative—this sounds proactive rather than defensive.',
  },
  {
    id: 'i-ra-4',
    taskId: 'inter-read-aloud',
    label: 'Explaining a Bug Fix',
    prompt:
      'The duplicate entries happened because two requests ran at the exact same moment. Adding a unique database constraint stopped the race condition completely and kept historical records clean.',
    modelAnswer:
      'The duplicate entries happened because two requests ran at the exact same moment. Adding a unique database constraint stopped the race condition completely and kept historical records clean.',
    tip: 'Pause slightly between the root cause ("exact same moment") and the fix ("Adding...").',
  },
  {
    id: 'i-ra-5',
    taskId: 'inter-read-aloud',
    label: 'Code Review Feedback',
    prompt:
      'This implementation looks clean and easy to follow. Extracting the validation helper into its own module will make future updates safer and much simpler to unit test.',
    modelAnswer:
      'This implementation looks clean and easy to follow. Extracting the validation helper into its own module will make future updates safer and much simpler to unit test.',
    tip: 'Deliver the positive opening warmly so the suggestion feels constructive.',
  },
  {
    id: 'i-ra-6',
    taskId: 'inter-read-aloud',
    label: 'Feature Demo Summary',
    prompt:
      'This update cuts average page load time nearly in half by caching repeated queries. Candidates can now switch between sections smoothly without waiting for a full browser refresh.',
    modelAnswer:
      'This update cuts average page load time nearly in half by caching repeated queries. Candidates can now switch between sections smoothly without waiting for a full browser refresh.',
    tip: 'Emphasize the user-facing impact ("nearly in half", "smoothly") during demos.',
  },

  // ── Intermediate: Summarize the Topic (6 random paragraphs) ─────────────
  {
    id: 'i-sum-1',
    taskId: 'inter-summarize',
    label: 'Mobile App Performance Fix',
    topicPrompt: 'Summarize how a team can diagnose and fix a slow mobile dashboard for users.',
    prompt:
      'Last month, mobile users complained that the candidate dashboard took over six seconds to load on slower networks. Our frontend team investigated the bundle size and found two heavy chart libraries loaded on every page, even when charts were hidden. By lazy-loading those charts and compressing large images, load time dropped to two seconds and mobile drop-offs fell by thirty percent.',
    cues: ['Slow dashboard on mobile', 'Heavy unused chart libraries', 'Lazy-loading cut load time to 2s'],
    keywords: ['mobile', 'slow', 'dashboard', 'load', 'charts', 'bundle', 'lazy', 'images', 'seconds', 'faster', 'dropped', 'percent'],
    modelAnswer:
      'Our mobile dashboard loaded slowly because heavy chart libraries loaded upfront. By lazy-loading them and compressing images, we cut load time from six to two seconds and reduced drop-offs by thirty percent.',
    tip: 'Follow Cause → Action → Result so your summary sounds crisp and interview-ready.',
  },
  {
    id: 'i-sum-2',
    taskId: 'inter-summarize',
    label: 'Managing Scope Creep',
    topicPrompt: 'Explain how a team should handle extra feature requests arriving in the middle of a sprint.',
    prompt:
      'Midway through the two-week sprint, stakeholders asked for custom PDF exports in addition to the core analytics dashboard. Adding exports immediately would have delayed the planned release date and increased testing risk. The team reviewed priorities with the product manager, kept the dashboard on track for Friday, and placed PDF exports at the top of the next sprint backlog.',
    cues: ['Mid-sprint extra request', 'Risk of delaying Friday release', 'Shipped core first, moved PDF next'],
    keywords: ['sprint', 'stakeholders', 'export', 'pdf', 'delay', 'priority', 'dashboard', 'friday', 'next', 'release', 'scope'],
    modelAnswer:
      'When stakeholders requested PDF exports mid-sprint, the team avoided delaying Friday’s dashboard release by aligning with product to prioritize the core work now and schedule exports for next sprint.',
    tip: 'Highlight the decision and why it protected the team’s commitment.',
  },
  {
    id: 'i-sum-3',
    taskId: 'inter-summarize',
    label: 'Why Code Reviews Matter',
    topicPrompt: 'Summarize the real value of code reviews beyond simply catching typos or bugs.',
    prompt:
      'Code reviews are often seen as a slow step before merging changes, yet they provide far more value than catching typos. Reviews spread knowledge across the team, prevent fragile design shortcuts, and align everyone on naming and testing standards. When feedback stays focused on the code and explains the reason behind each suggestion, reviews accelerate long-term delivery.',
    cues: ['Not just catching typos', 'Shares knowledge & raises quality', 'Respectful feedback speeds delivery'],
    keywords: ['code', 'review', 'reviews', 'knowledge', 'quality', 'design', 'standards', 'feedback', 'team', 'faster', 'delivery'],
    modelAnswer:
      'Beyond catching bugs, code reviews share team knowledge and protect design quality. Keeping feedback constructive and explained helps teams ship faster over the long run.',
    tip: 'Capture the core contrast: short-term extra step vs long-term speed and quality.',
  },
  {
    id: 'i-sum-4',
    taskId: 'inter-summarize',
    label: 'Preventing Duplicate Payments',
    topicPrompt: 'Explain how frontend and backend teams work together to prevent duplicate payments.',
    prompt:
      'During peak traffic, a few customers clicked the Pay button twice when their screen paused, creating accidental duplicate charges. To fix this permanently, backend engineers introduced unique idempotency keys per checkout request and disabled the submit button after the first click. Since the update rolled out, duplicate charges have dropped to zero and support tickets fell sharply.',
    cues: ['Double-clicks caused duplicate charges', 'Idempotency keys + disabled button', 'Zero duplicates afterward'],
    keywords: ['duplicate', 'payments', 'charges', 'click', 'twice', 'idempotency', 'button', 'disabled', 'zero', 'tickets', 'support'],
    modelAnswer:
      'Customers were accidentally charged twice on slow connections, so the team added idempotency keys and disabled the Pay button on click, eliminating duplicate charges and cutting support tickets.',
    tip: 'Mention both the user-side fix and backend fix briefly without getting lost in jargon.',
  },
  {
    id: 'i-sum-5',
    taskId: 'inter-summarize',
    label: 'Automated Staging Checks',
    topicPrompt: 'Summarize why automated smoke tests improve release speed and QA quality.',
    prompt:
      'Previously, engineers deployed code straight to staging and asked QA to test everything manually, which created frequent bottlenecks on release days. The team set up automated smoke tests that run on every pull request before merging. Broken builds are now blocked automatically, letting QA focus on deeper user scenarios instead of repetitive basic checks.',
    cues: ['Manual QA caused bottlenecks', 'Automated PR smoke tests', 'QA focuses on deeper testing'],
    keywords: ['manual', 'qa', 'staging', 'bottleneck', 'automated', 'tests', 'smoke', 'blocked', 'pull', 'request', 'focus', 'release'],
    modelAnswer:
      'Manual testing created release bottlenecks, so the team added automated smoke tests on every pull request. Broken builds are caught early, freeing QA to focus on higher-value scenarios.',
    tip: 'Connect the technical change directly to how it improved team workflow.',
  },
  {
    id: 'i-sum-6',
    taskId: 'inter-summarize',
    label: 'Onboarding New Developers',
    topicPrompt: 'Explain how an engineering team can speed up onboarding for newly joined developers.',
    prompt:
      'New engineers joining our backend team used to spend nearly two weeks setting up local databases and chasing missing environment variables. To solve this, senior developers created a single Docker Compose setup alongside a clear one-page README and paired each newcomer with a buddy during week one. Onboarding time dropped to two days and new hires shipped their first fix within the first week.',
    cues: ['Setup took two weeks before', 'Docker + README + buddy system', 'Cut onboarding to two days'],
    keywords: ['onboarding', 'new', 'engineers', 'weeks', 'docker', 'readme', 'buddy', 'two', 'days', 'faster', 'setup'],
    modelAnswer:
      'Slow two-week setup was solved with Docker Compose, a concise README, and a week-one buddy system—reducing onboarding to two days so new hires ship code in their first week.',
    tip: 'Include key numbers ("two weeks" → "two days") whenever the paragraph provides them.',
  },

  // ── Advanced: Read Aloud (6 random prompts) ─────────────────────────────
  {
    id: 'a-ra-1',
    taskId: 'adv-read-aloud',
    label: 'Architecture Trade-offs',
    prompt:
      'We chose eventual consistency for email notifications so the primary checkout request stays fast and resilient even during unexpected downstream latency spikes. Strong consistency remains strictly enforced on payment ledger writes.',
    modelAnswer:
      'We chose eventual consistency for email notifications so the primary checkout request stays fast and resilient even during unexpected downstream latency spikes. Strong consistency remains strictly enforced on payment ledger writes.',
    tip: 'Deliver contrast pairs ("eventual consistency" vs "strong consistency") with clear vocal emphasis.',
  },
  {
    id: 'a-ra-2',
    taskId: 'adv-read-aloud',
    label: 'Scaling Strategy',
    prompt:
      'Rather than immediately splitting the application into microservices, we profiled database bottlenecks, introduced targeted composite indexing, and decoupled only the asynchronous workloads showing sustained contention.',
    modelAnswer:
      'Rather than immediately splitting the application into microservices, we profiled database bottlenecks, introduced targeted composite indexing, and decoupled only the asynchronous workloads showing sustained contention.',
    tip: 'Keep a steady executive pace (~130 WPM) so multi-syllable technical terms stay crisp.',
  },
  {
    id: 'a-ra-3',
    taskId: 'adv-read-aloud',
    label: 'Incident Post-mortem',
    prompt:
      'Our automated rollback restored customer service within four minutes. To prevent recurrence, we are implementing canary deployments and alerting on elevated error budgets well before a full production rollout.',
    modelAnswer:
      'Our automated rollback restored customer service within four minutes. To prevent recurrence, we are implementing canary deployments and alerting on elevated error budgets well before a full production rollout.',
    tip: 'Sound measured and objective—great post-mortem delivery inspires calm confidence.',
  },
  {
    id: 'a-ra-4',
    taskId: 'adv-read-aloud',
    label: 'Stakeholder Pitch',
    prompt:
      'Investing two sprints in end-to-end test automation today will cut manual regression cycles in half and give product leadership predictable, low-risk weekly releases throughout the upcoming quarter.',
    modelAnswer:
      'Investing two sprints in end-to-end test automation today will cut manual regression cycles in half and give product leadership predictable, low-risk weekly releases throughout the upcoming quarter.',
    tip: 'Land strongly on the business outcome words: "in half", "predictable", and "low-risk".',
  },
  {
    id: 'a-ra-5',
    taskId: 'adv-read-aloud',
    label: 'Mentoring Approach',
    prompt:
      'Instead of handing over the finished solution, I guide junior engineers through structured debugging hypotheses so they cultivate lasting technical judgment, confidence, and independent ownership.',
    modelAnswer:
      'Instead of handing over the finished solution, I guide junior engineers through structured debugging hypotheses so they cultivate lasting technical judgment, confidence, and independent ownership.',
    tip: 'Use slight pauses around the closing triad ("judgment, confidence, and ownership") for impact.',
  },
  {
    id: 'a-ra-6',
    taskId: 'adv-read-aloud',
    label: 'Executive Summary',
    prompt:
      'By consolidating redundant ingestion pipelines and enforcing strict schema validation at the boundary, we significantly improved downstream data reliability while reducing monthly cloud infrastructure spend by thirty percent.',
    modelAnswer:
      'By consolidating redundant ingestion pipelines and enforcing strict schema validation at the boundary, we significantly improved downstream data reliability while reducing monthly cloud infrastructure spend by thirty percent.',
    tip: 'Let your voice slow just a touch on "thirty percent" so the headline metric lands.',
  },

  // ── Advanced: Summarize the Topic (6 random paragraphs) ─────────────────
  {
    id: 'a-sum-1',
    taskId: 'adv-summarize',
    label: 'Modular Monolith vs Microservices',
    topicPrompt: 'Summarize when a team should start with a modular monolith instead of microservices.',
    prompt:
      'Early-stage engineering teams frequently adopt microservices prematurely in anticipation of massive future traffic. However, distributed systems introduce operational tax—network failures, tracing overhead, independent deployment pipelines, and harder debugging—that significantly slows feature iteration. A well-structured modular monolith preserves clear domain boundaries while keeping local development and deployment simple. Teams can then extract specific services cleanly only when genuine scaling or organizational autonomy bottlenecks emerge.',
    cues: ['Microservices add early overhead', 'Modular monolith keeps speed + boundaries', 'Extract services only when needed'],
    keywords: ['monolith', 'microservices', 'overhead', 'complexity', 'early', 'boundaries', 'speed', 'scale', 'extract', 'later', 'bottlenecks'],
    modelAnswer:
      'Adopting microservices too early adds operational complexity that slows small teams down. Starting with a modular monolith keeps clear boundaries and fast iteration, letting teams extract services later only when real scaling needs arise.',
    tip: 'Lead with the core thesis first (Bottom Line Up Front), then give the nuance in sentence two.',
  },
  {
    id: 'a-sum-2',
    taskId: 'adv-summarize',
    label: 'Managing Technical Debt Pragmatically',
    topicPrompt: 'Summarize the difference between intentional technical debt and reckless shortcuts.',
    prompt:
      'Not all technical debt is harmful; sometimes taking a deliberate shortcut lets a company validate a time-sensitive market opportunity weeks earlier. The danger arises when teams incur unrecorded debt in critical paths without scheduling repayment. Healthy engineering organizations distinguish reckless shortcuts from intentional trade-offs by documenting known limitations, monitoring impact, and allocating a steady slice of each sprint to paying down high-interest debt before velocity stalls.',
    cues: ['Some debt is intentional & strategic', 'Unrecorded critical debt slows teams', 'Document, monitor & repay steadily'],
    keywords: ['debt', 'shortcuts', 'tradeoff', 'intentional', 'documented', 'monitor', 'sprint', 'repay', 'velocity', 'critical', 'balance'],
    modelAnswer:
      'Intentional tech debt can speed up urgent product learning, whereas untracked debt erodes velocity. Effective teams document shortcuts, track their cost, and reserve regular sprint capacity to pay down the highest-impact items.',
    tip: 'Keep executive summaries balanced—avoid absolutes like "all tech debt is bad".',
  },
  {
    id: 'a-sum-3',
    taskId: 'adv-summarize',
    label: 'Blameless Incident Post-mortems',
    topicPrompt: 'Explain how blameless post-mortems improve both system reliability and team trust.',
    prompt:
      'When a production outage happens, blaming an individual engineer encourages hiding mistakes instead of uncovering systemic weaknesses. Blameless post-mortems assume teammates acted with good intentions based on the information available at the time. By examining missing guardrails, unclear alerts, and deployment processes, teams build safer automation and recover faster from future surprises while strengthening psychological safety and engineering trust.',
    cues: ['Blame hides root causes', 'Focus on system guardrails & process', 'Improves reliability & team trust'],
    keywords: ['blame', 'blameless', 'outage', 'system', 'guardrails', 'process', 'alerts', 'trust', 'safety', 'learn', 'mistakes', 'prevent'],
    modelAnswer:
      'Blameless post-mortems avoid pointing fingers and instead fix systemic gaps like missing guardrails or unclear alerts. That builds stronger reliability while keeping engineering trust high so problems surface early.',
    tip: 'Connect culture ("psychological safety") directly to operational results ("stronger reliability").',
  },
  {
    id: 'a-sum-4',
    taskId: 'adv-summarize',
    label: 'API Backward Compatibility',
    topicPrompt: 'Summarize how backend teams evolve public APIs without breaking existing clients.',
    prompt:
      'Breaking an existing API contract without notice can disrupt mobile clients, enterprise integrations, and partner workflows that cannot upgrade instantly. Mature API teams treat public contracts as long-term promises: they add optional fields rather than renaming existing ones, version major breaking changes cleanly, and publish deprecation timelines with usage telemetry. This disciplined approach lets backend teams evolve quickly without surprising external consumers.',
    cues: ['Silent breaks hurt older clients', 'Additive changes & clear versioning', 'Deprecation timelines protect consumers'],
    keywords: ['api', 'breaking', 'clients', 'backward', 'compatible', 'version', 'optional', 'deprecation', 'timeline', 'consumers', 'contracts'],
    modelAnswer:
      'Breaking API changes unexpectedly disrupts clients that cannot upgrade right away. Using additive changes, explicit versioning, and communicated deprecation windows lets teams iterate safely without breaking consumers.',
    tip: 'Condense lists into a crisp triad ("additive changes, versioning, and deprecation windows").',
  },
  {
    id: 'a-sum-5',
    taskId: 'adv-summarize',
    label: 'Observability Over Blind Guessing',
    topicPrompt: 'Explain why logs, metrics, and tracing together beat plain console logs in outages.',
    prompt:
      'As web applications grow across queues, caches, and external APIs, relying on sporadic console logs leaves engineers guessing during outages. True observability combines structured logs, latency metrics, and distributed request tracing so any failure can be pinpointed across service boundaries within minutes. Investing in clear dashboards and actionable alerts cuts mean time to recovery and reduces alert fatigue for on-call teams.',
    cues: ['Simple logs fail in complex systems', 'Logs + metrics + tracing together', 'Faster recovery & less alert fatigue'],
    keywords: ['observability', 'logs', 'metrics', 'tracing', 'outages', 'debug', 'recovery', 'alerts', 'fatigue', 'dashboards', 'pinpoint'],
    modelAnswer:
      'Plain logs are insufficient in distributed systems; combining structured logs, metrics, and tracing lets teams isolate failures rapidly, cut recovery time, and reduce on-call alert fatigue.',
    tip: 'Aim to keep an executive summary under 35 words while retaining all three pillars.',
  },
  {
    id: 'a-sum-6',
    taskId: 'adv-summarize',
    label: 'Build vs Buy Decisions',
    topicPrompt: 'Summarize how engineering leaders decide whether to build a feature or buy a platform.',
    prompt:
      'Engineering teams often underestimate the multi-year maintenance cost of building commodity features like authentication, billing, or transactional email in-house. While custom builds avoid monthly subscription fees initially, ongoing security patching, compliance audits, and edge-case bugs quietly consume senior engineering hours. Buying proven platforms for non-differentiating layers frees teams to invest their strongest talent exclusively on core product features that win customers.',
    cues: ['Maintenance cost exceeds initial build', 'Buy commodity infra (auth/billing)', 'Focus talent on core product'],
    keywords: ['build', 'buy', 'maintenance', 'cost', 'commodity', 'auth', 'billing', 'security', 'core', 'product', 'customers', 'focus'],
    modelAnswer:
      'Teams often overlook the ongoing maintenance and security cost of custom commodity tools. Buying proven platforms for non-core layers like auth and billing frees engineers to focus on features that truly differentiate the product.',
    tip: 'Frame technical trade-offs around opportunity cost ("where your strongest engineers spend time").',
  },
];

export interface WordMatchResult {
  tokens: { raw: string; matched: boolean }[];
  missedWords: string[];
  matchedCount: number;
  totalCount: number;
  accuracy: number;
}

export const FILLER_WORDS = new Set(['um', 'uh', 'er', 'ah', 'hmm', 'basically', 'literally']);

export function normalizeWord(word: string) {
  return word.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function classifyPace(wpm: number | null): { label: string; tone: 'good' | 'warn' | 'muted' } {
  if (wpm === null) return { label: '—', tone: 'muted' };
  if (wpm < 95) return { label: 'Slow', tone: 'warn' };
  if (wpm <= 165) return { label: 'Ideal', tone: 'good' };
  return { label: 'Fast', tone: 'warn' };
}

/**
 * Matches target words against spoken words in order with a small lookahead window
 * so a single skipped word or filler never breaks alignment for the rest of the sentence.
 */
export function scoreExactReading(targetText: string, spokenText: string): WordMatchResult {
  const rawTokens = targetText.trim().split(/\s+/).filter(Boolean);
  const spokenNorm = spokenText
    .trim()
    .split(/\s+/)
    .map(normalizeWord)
    .filter(Boolean);

  let spokenIdx = 0;
  let matchedCount = 0;
  const missedWords: string[] = [];
  const LOOKAHEAD = 4;

  const tokens = rawTokens.map((raw) => {
    const targetNorm = normalizeWord(raw);
    if (!targetNorm) return { raw, matched: true };

    let foundAt = -1;
    const limit = Math.min(spokenNorm.length, spokenIdx + LOOKAHEAD + 1);
    for (let i = spokenIdx; i < limit; i++) {
      if (spokenNorm[i] === targetNorm) {
        foundAt = i;
        break;
      }
    }

    if (foundAt !== -1) {
      spokenIdx = foundAt + 1;
      matchedCount += 1;
      return { raw, matched: true };
    }
    const clean = raw.replace(/[.,?!:;"'()]/g, '');
    if (clean) missedWords.push(clean);
    return { raw, matched: false };
  });

  const totalCount = rawTokens.length || 1;
  const accuracy = Math.round((matchedCount / totalCount) * 100);
  return { tokens, missedWords: [...new Set(missedWords)], matchedCount, totalCount, accuracy };
}

export interface SummaryEvaluation {
  wordCount: number;
  sourceWordCount: number;
  fillerCount: number;
  matchedKeywords: string[];
  score: number;
  passed: boolean;
  feedback: string;
  wpm: number | null;
}

export function scoreSummary(
  prompt: SpeakingPrompt,
  spokenText: string,
  minWords: number,
  durationSeconds?: number,
): SummaryEvaluation {
  const sourceWordCount = prompt.prompt.trim().split(/\s+/).filter(Boolean).length;
  const normalizedWords = spokenText
    .trim()
    .split(/\s+/)
    .map(normalizeWord)
    .filter(Boolean);
  const wordCount = normalizedWords.length;
  const fillerCount = normalizedWords.filter((w) => FILLER_WORDS.has(w)).length;

  const keywords = prompt.keywords ?? [];
  const wordSet = new Set(normalizedWords);
  const matchedKeywords = keywords.filter((kw) => wordSet.has(normalizeWord(kw)));

  // Keep spoken summaries concise and focused on key points for the given topic.
  const targetConcepts = Math.min(4, keywords.length);
  const conceptRatio = targetConcepts > 0 ? Math.min(1, matchedKeywords.length / targetConcepts) : 1;
  const lengthRatio = Math.min(1, wordCount / Math.max(1, minWords));
  const softMaxWords = Math.max(60, Math.round(sourceWordCount * 1.4));
  const tooLongPenalty = wordCount > softMaxWords ? 10 : 0;
  const fillerPenalty = Math.min(15, fillerCount * 4);

  const rawScore = Math.round(conceptRatio * 60 + lengthRatio * 40 - tooLongPenalty - fillerPenalty);
  const score = Math.max(0, Math.min(100, rawScore));
  const passed = wordCount >= minWords && score >= 60;
  const wpm = durationSeconds && durationSeconds >= 3 ? Math.round((wordCount / durationSeconds) * 60) : null;

  let feedback: string;
  if (tooLongPenalty > 0) {
    feedback = `Try keeping it concise — aim to summarize the key points in under ${softMaxWords} words.`;
  } else if (passed && fillerCount === 0) {
    feedback = 'Clear, well-structured summary covering the key talking points!';
  } else if (passed) {
    feedback = `Strong summary! Trimming ${fillerCount} filler word${fillerCount === 1 ? '' : 's'} will make it even sharper.`;
  } else if (wordCount < minWords) {
    feedback = `Too brief — aim for at least ${minWords} words to explain this topic clearly.`;
  } else {
    feedback = 'Include one or two more talking points from the topic to strengthen your summary.';
  }

  return { wordCount, sourceWordCount, fillerCount, matchedKeywords, score, passed, feedback, wpm };
}

export function countFillers(spokenText: string): number {
  return spokenText
    .trim()
    .split(/\s+/)
    .map(normalizeWord)
    .filter((w) => FILLER_WORDS.has(w)).length;
}

/** Picks a random prompt for a task without repeating previously seen ones until the pool cycles. */
export function pickRandomPrompt(taskId: string, seenIds: string[], excludeId?: string): SpeakingPrompt {
  const pool = SPEAKING_PROMPTS.filter((p) => p.taskId === taskId);
  const unseen = pool.filter((p) => !seenIds.includes(p.id) && p.id !== excludeId);
  const candidates = unseen.length > 0 ? unseen : pool.filter((p) => p.id !== excludeId);
  const finalPool = candidates.length > 0 ? candidates : pool;
  return finalPool[Math.floor(Math.random() * finalPool.length)];
}
