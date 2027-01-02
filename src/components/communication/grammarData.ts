import type { CommLevel } from '@/types/communication.types';

export type GrammarQuestionType = 'MCQ' | 'FILL_BLANK' | 'SPOT_ERROR';

export interface GrammarRule {
  title: string;
  formula?: string;
  explanation: string;
  examples: string[];
}

export interface GrammarMistake {
  wrong: string;
  right: string;
  why: string;
}

export interface GrammarQuestion {
  id: string;
  type: GrammarQuestionType;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface GrammarTopic {
  id: string;
  level: CommLevel;
  title: string;
  shortDesc: string;
  readTime: string;
  summary: string;
  rules: GrammarRule[];
  mistakes: GrammarMistake[];
  tip: string;
  questions: GrammarQuestion[];
}

export const GRAMMAR_LEVELS: { key: CommLevel; label: string; hint: string }[] = [
  { key: 'BEGINNER', label: 'Basic', hint: 'Core building blocks & everyday sentence accuracy' },
  { key: 'INTERMEDIATE', label: 'Intermediate', hint: 'Prepositions, voice, modals & conditionals' },
  { key: 'ADVANCED', label: 'Advanced', hint: 'Error spotting, clarity & polished interview English' },
];

export const GRAMMAR_TOPICS: GrammarTopic[] = [
  // ── Basic (4 topics) ────────────────────────────────────────────────────
  {
    id: 'basic-parts-of-speech',
    level: 'BEGINNER',
    title: 'Parts of Speech',
    shortDesc: 'Know the role of nouns, verbs, adjectives, adverbs, and pronouns.',
    readTime: '3 min read',
    summary:
      'Every clear English sentence combines words doing specific jobs. Understanding whether a word is naming something, describing it, or showing an action helps you stop mixing up word forms in interviews and emails.',
    rules: [
      {
        title: 'Nouns & Pronouns (Who / What)',
        formula: 'Subject = Noun or Pronoun',
        explanation: 'Nouns name people, places, things, or ideas. Pronouns (he, she, it, they, we) replace nouns to avoid repeating them.',
        examples: ['The developer fixed the bug.', 'She tested it before the release.'],
      },
      {
        title: 'Verbs (Action / State)',
        formula: 'Subject + Verb (+ Object)',
        explanation: 'Every complete sentence needs a verb. Verbs express action (build, deploy, explain) or state (is, seems, became).',
        examples: ['We deploy updates every Friday.', 'The dashboard is fast now.'],
      },
      {
        title: 'Adjectives vs Adverbs',
        formula: 'Adjective → describes Noun | Adverb → describes Verb',
        explanation: 'Use adjectives before nouns or after linking verbs (is/feels). Use adverbs (often ending in -ly) to describe how an action happens.',
        examples: ['That was a quick fix. (adjective)', 'The team resolved it quickly. (adverb)'],
      },
    ],
    mistakes: [
      {
        wrong: 'She explained the project very clear.',
        right: 'She explained the project very clearly.',
        why: 'Use the adverb "clearly" to describe the verb "explained", not the adjective "clear".',
      },
      {
        wrong: 'He is a confidence speaker.',
        right: 'He is a confident speaker.',
        why: '"Confidence" is a noun; use the adjective "confident" before the noun "speaker".',
      },
    ],
    tip: 'Ask: "Does this word describe a thing or an action?" Thing → adjective (quick, clear). Action → adverb (quickly, clearly).',
    questions: [
      {
        id: 'pos-1',
        type: 'MCQ',
        prompt: 'In "The engineer carefully reviewed the pull request," what part of speech is "carefully"?',
        options: ['Adjective', 'Adverb', 'Noun', 'Pronoun'],
        correctIndex: 1,
        explanation: '"Carefully" modifies the verb "reviewed" by telling us how the action was done, so it is an adverb.',
      },
      {
        id: 'pos-2',
        type: 'FILL_BLANK',
        prompt: 'Choose the right word: "Our new API responds very ___ under heavy traffic."',
        options: ['efficient', 'efficiency', 'efficiently', 'efficiencies'],
        correctIndex: 2,
        explanation: 'It modifies the verb "responds", so the adverb "efficiently" is required.',
      },
      {
        id: 'pos-3',
        type: 'SPOT_ERROR',
        prompt: 'Which sentence uses the correct word form?',
        options: [
          'He writes clean and reliable code.',
          'He writes cleanly and reliable code.',
          'He writes clean and reliably code.',
          'He write clean and reliable code.',
        ],
        correctIndex: 0,
        explanation: '"Clean" and "reliable" are both adjectives describing the noun "code".',
      },
      {
        id: 'pos-4',
        type: 'FILL_BLANK',
        prompt: 'Choose the right word: "Clear ___ helps teams avoid rework during a sprint."',
        options: ['communicate', 'communicative', 'communicated', 'communication'],
        correctIndex: 3,
        explanation: 'After the adjective "Clear" and as the subject of the sentence, we need the noun "communication".',
      },
      {
        id: 'pos-5',
        type: 'MCQ',
        prompt: 'Which word in "They solved the critical outage fast" is an adjective?',
        options: ['They', 'solved', 'critical', 'fast'],
        correctIndex: 2,
        explanation: '"Critical" describes the noun "outage", making it an adjective.',
      },
    ],
  },
  {
    id: 'basic-articles',
    level: 'BEGINNER',
    title: 'Articles (a, an, the)',
    shortDesc: 'Master when to use a, an, the, or no article at all.',
    readTime: '3 min read',
    summary:
      'Missing or misused articles ("a", "an", "the") are the most common grammar slip in spoken interviews. Choice depends on sound (not spelling) and whether the listener already knows which specific thing you mean.',
    rules: [
      {
        title: 'Use "a" or "an" by SOUND',
        formula: 'a + consonant sound | an + vowel sound',
        explanation: 'Listen to the first sound of the next word, not the letter. "Hour" starts with a vowel sound (an hour); "University" and "User" start with a "y" consonant sound (a university, a user).',
        examples: ['an API endpoint, an hour, an honest answer', 'a user profile, a European client, a unit test'],
      },
      {
        title: 'Use "the" for Specific or Known Things',
        formula: 'First mention: a/an → Second mention: the',
        explanation: 'Use "the" when both speaker and listener know the exact item, when something is unique, or when you already mentioned it.',
        examples: ['I found a bug in login. The bug blocked new users.', 'Please check the staging database before the demo.'],
      },
      {
        title: 'No Article for General Concepts & Plural Generalizations',
        formula: 'Ø + plural / uncountable general noun',
        explanation: 'Drop the article when talking about a subject, skill, or category in general.',
        examples: ['Testing saves time. (not "The testing")', 'Developers use Git every day.'],
      },
    ],
    mistakes: [
      {
        wrong: 'I built an useful dashboard for the sales team.',
        right: 'I built a useful dashboard for the sales team.',
        why: '"Useful" starts with a "yoo" consonant sound, so use "a", not "an".',
      },
      {
        wrong: 'He has a experience in Java and SQL.',
        right: 'He has experience in Java and SQL.',
        why: '"Experience" is uncountable here, so do not put "a" before it.',
      },
    ],
    tip: 'Say the word aloud: "an SQL query" (pronounced "ess-cue-el" → vowel sound!) vs "a database query" (consonant sound).',
    questions: [
      {
        id: 'art-1',
        type: 'FILL_BLANK',
        prompt: 'The outage lasted for ___ hour before rollback finished.',
        options: ['a', 'an', 'the', 'no article'],
        correctIndex: 1,
        explanation: 'The "h" in "hour" is silent, so it begins with a vowel sound ("our") → "an hour".',
      },
      {
        id: 'art-2',
        type: 'FILL_BLANK',
        prompt: 'We are hiring ___ software engineer to join the payments team.',
        options: ['a', 'an', 'the', 'no article'],
        correctIndex: 0,
        explanation: 'This refers to any one unspecified engineer and starts with a consonant sound → "a".',
      },
      {
        id: 'art-3',
        type: 'FILL_BLANK',
        prompt: 'I wrote a unit test yesterday. ___ test caught a null pointer issue immediately.',
        options: ['A', 'An', 'The', 'No article'],
        correctIndex: 2,
        explanation: 'It was already introduced in the first sentence, so the second mention uses "The".',
      },
      {
        id: 'art-4',
        type: 'SPOT_ERROR',
        prompt: 'Which sentence is grammatically correct?',
        options: [
          'She attends an university in Hyderabad.',
          'She submitted a unique design proposal.',
          'We need an one-page summary today.',
          'He gave me an useful advice.',
        ],
        correctIndex: 1,
        explanation: '"Unique" begins with a "y" sound so "a unique" is right; "university" and "one-page" also start with consonant sounds, and "advice" is uncountable.',
      },
      {
        id: 'art-5',
        type: 'FILL_BLANK',
        prompt: '___ good communication is essential when working in a remote team.',
        options: ['A', 'An', 'The', 'No article'],
        correctIndex: 3,
        explanation: '"Communication" is used as a general uncountable concept, so no article is needed.',
      },
    ],
  },
  {
    id: 'basic-tenses',
    level: 'BEGINNER',
    title: 'Tenses Basics (Present, Past, Future)',
    shortDesc: 'Keep timelines clear when explaining projects and daily work.',
    readTime: '4 min read',
    summary:
      'Mixing past and present tenses confuses interviewers when you explain your projects. Simple rules help you clearly separate routines, finished work, ongoing tasks, and future plans.',
    rules: [
      {
        title: 'Simple Present — Habits, Facts & Current Roles',
        formula: 'Subject + base verb (+ s/es for he/she/it)',
        explanation: 'Use it for regular actions, general truths, and what a system currently does.',
        examples: ['I work as a Java developer.', 'Our cache reduces database load by 40%.'],
      },
      {
        title: 'Simple Past — Completed Past Actions',
        formula: 'Subject + verb (past form / -ed)',
        explanation: 'Use it for finished events at a specific past time (yesterday, last sprint, in my college project).',
        examples: ['We migrated the API last Tuesday.', 'I built the login module using Spring Security.'],
      },
      {
        title: 'Present Perfect vs Future',
        formula: 'have/has + V3 (link to now) | will / going to + V1',
        explanation: 'Use "have/has + past participle" for recent work with an effect now (no exact past time). Use "will" for plans and decisions.',
        examples: ['I have completed the test suite. (ready now)', 'Tomorrow I will deploy the update to staging.'],
      },
    ],
    mistakes: [
      {
        wrong: 'Yesterday I have submitted the assignment.',
        right: 'Yesterday I submitted the assignment.',
        why: 'Never use "have/has + V3" with a finished past time word like "yesterday" or "last week".',
      },
      {
        wrong: 'Last year I am working on an e-commerce project.',
        right: 'Last year I worked on an e-commerce project.',
        why: 'Use Simple Past for finished projects from last year.',
      },
    ],
    tip: 'If you say "yesterday", "last month", or "in 2024", always pair it with Simple Past (worked, built, fixed).',
    questions: [
      {
        id: 'tense-1',
        type: 'FILL_BLANK',
        prompt: 'Last sprint, our team ___ the checkout response time by 45%.',
        options: ['improves', 'improved', 'has improved', 'will improve'],
        correctIndex: 1,
        explanation: '"Last sprint" names a finished past period, so Simple Past ("improved") is correct.',
      },
      {
        id: 'tense-2',
        type: 'FILL_BLANK',
        prompt: 'I ___ the report already, so you can review it right now.',
        options: ['finish', 'finished', 'have finished', 'am finish'],
        correctIndex: 2,
        explanation: '"Already" with a present result ("you can review it right now") takes Present Perfect ("have finished").',
      },
      {
        id: 'tense-3',
        type: 'SPOT_ERROR',
        prompt: 'Choose the grammatically correct sentence:',
        options: [
          'She has joined the company two years ago.',
          'She joined the company two years ago.',
          'She joins the company two years ago.',
          'She is joined the company two years ago.',
        ],
        correctIndex: 1,
        explanation: '"Two years ago" is a finished time in the past → Simple Past ("joined").',
      },
      {
        id: 'tense-4',
        type: 'FILL_BLANK',
        prompt: 'Every morning at 9:30, the engineering team ___ a quick stand-up.',
        options: ['hold', 'holds', 'held', 'holding'],
        correctIndex: 1,
        explanation: '"Team" is singular here and "Every morning" signals a routine → "holds".',
      },
      {
        id: 'tense-5',
        type: 'MCQ',
        prompt: 'Which tense correctly describes a plan for next week?',
        options: [
          'I migrated the logs next week.',
          'I will migrate the logs next week.',
          'I have migrated the logs next week.',
          'I migrate the logs yesterday.',
        ],
        correctIndex: 1,
        explanation: '"Will migrate" clearly expresses a planned future action.',
      },
    ],
  },
  {
    id: 'basic-sva',
    level: 'BEGINNER',
    title: 'Subject–Verb Agreement',
    shortDesc: 'Match singular and plural subjects cleanly with their verbs.',
    readTime: '3 min read',
    summary:
      'In English, the verb must agree in number with its true subject — even when extra phrases sit in between. Mastering this immediately makes your speaking sound crisp and professional.',
    rules: [
      {
        title: 'Singular vs Plural Basics',
        formula: 'He/She/It + verb-s | They/We/I/You + base verb',
        explanation: 'In Present Simple, add -s/-es for a singular third-person subject; do not add -s for plural subjects.',
        examples: ['The service handles 1,000 requests.', 'The services handle 1,000 requests.'],
      },
      {
        title: 'Ignore Phrases Between Subject & Verb',
        formula: 'The list [of users] IS ready.',
        explanation: 'Words inside "of ...", "with ...", or "along with ..." do not change the true subject.',
        examples: ['The quality of the tests matters. (subject = quality)', 'Each of the candidates gets 30 minutes.'],
      },
      {
        title: 'Everyone, Each, Either & Neither',
        formula: 'Everyone / Each / Nobody → Singular verb',
        explanation: 'These words always take a singular verb even though they feel plural in meaning.',
        examples: ['Everyone on the team agrees.', 'Neither option works without authentication.'],
      },
    ],
    mistakes: [
      {
        wrong: 'One of my projects use Spring Boot and React.',
        right: 'One of my projects uses Spring Boot and React.',
        why: 'The subject is "One" (singular), not "projects".',
      },
      {
        wrong: 'Everyone have completed the online assessment.',
        right: 'Everyone has completed the online assessment.',
        why: '"Everyone" always takes a singular verb ("has").',
      },
    ],
    tip: 'Cross out any "of ..." phrase mentally to spot the real subject: "One [of the APIs] fails."',
    questions: [
      {
        id: 'sva-1',
        type: 'FILL_BLANK',
        prompt: 'One of the database servers ___ currently offline for maintenance.',
        options: ['is', 'are', 'were', 'have'],
        correctIndex: 0,
        explanation: 'The subject is "One" (singular), not "servers" → "is".',
      },
      {
        id: 'sva-2',
        type: 'FILL_BLANK',
        prompt: 'Each of the modules ___ its own unit test suite.',
        options: ['have', 'has', 'are having', 'were having'],
        correctIndex: 1,
        explanation: '"Each" is always singular → "has".',
      },
      {
        id: 'sva-3',
        type: 'SPOT_ERROR',
        prompt: 'Which sentence has correct subject–verb agreement?',
        options: [
          'The results of the benchmark shows strong speed.',
          'The results of the benchmark show strong speed.',
          'The result of the benchmarks show strong speed.',
          'Everyone in both rooms are ready.',
        ],
        correctIndex: 1,
        explanation: '"Results" is plural so it pairs with "show".',
      },
      {
        id: 'sva-4',
        type: 'FILL_BLANK',
        prompt: 'Neither the frontend nor the backend logs ___ any errors.',
        options: ['shows', 'show', 'showing', 'is show'],
        correctIndex: 1,
        explanation: 'With "neither ... nor ...", the verb agrees with the nearest subject ("logs", plural) → "show".',
      },
      {
        id: 'sva-5',
        type: 'MCQ',
        prompt: 'Pick the correct completion: "Nobody on the night shift ___ about the update."',
        options: ['know', 'knows', 'are knowing', 'have known'],
        correctIndex: 1,
        explanation: '"Nobody" is singular → "knows".',
      },
    ],
  },

  // ── Intermediate (4 topics) ─────────────────────────────────────────────
  {
    id: 'inter-prepositions',
    level: 'INTERMEDIATE',
    title: 'Prepositions (in, on, at, for, since)',
    shortDesc: 'Use exact time, place, and workplace prepositions accurately.',
    readTime: '4 min read',
    summary:
      'Small words like "in", "on", "at", "for", and "since" change meaning completely when discussing schedules, deadlines, and experience durations.',
    rules: [
      {
        title: 'Time Pyramid: IN → ON → AT',
        formula: 'AT (exact time) | ON (day/date) | IN (month/year/duration)',
        explanation: 'Think from smallest to largest: exact clock times take "at", days/dates take "on", months/years/periods take "in".',
        examples: ['at 10:30 AM, at noon', 'on Monday, on May 12th', 'in April, in 2026, in two weeks'],
      },
      {
        title: 'FOR (Duration) vs SINCE (Starting Point)',
        formula: 'for + length of time | since + exact start point',
        explanation: 'Use "for" to count how long something lasted, and "since" to point to when it began.',
        examples: ['I have coded in Java for three years.', 'I have worked here since January.'],
      },
      {
        title: 'Common Workplace Collocations',
        formula: 'good at · responsible for · depend on · interested in',
        explanation: 'Some adjectives and verbs always pair with fixed prepositions.',
        examples: ['She is responsible for API testing.', 'Our launch date depends on QA sign-off.'],
      },
    ],
    mistakes: [
      {
        wrong: 'I have been learning React since two years.',
        right: 'I have been learning React for two years.',
        why: '"Two years" is a duration, not a starting date, so use "for".',
      },
      {
        wrong: 'Let us meet in Monday on 3 PM.',
        right: 'Let us meet on Monday at 3 PM.',
        why: 'Use "on" for days and "at" for exact clock times.',
      },
    ],
    tip: 'Never say "discuss about" or "return back" — "discuss the issue" and "return to work" are already complete.',
    questions: [
      {
        id: 'prep-1',
        type: 'FILL_BLANK',
        prompt: 'The deployment window starts ___ Friday ___ 11:00 PM.',
        options: ['in / on', 'on / at', 'at / in', 'on / in'],
        correctIndex: 1,
        explanation: 'Days take "on" (on Friday) and exact times take "at" (at 11:00 PM).',
      },
      {
        id: 'prep-2',
        type: 'FILL_BLANK',
        prompt: 'She has maintained that microservice ___ over 18 months.',
        options: ['since', 'for', 'from', 'at'],
        correctIndex: 1,
        explanation: '"Over 18 months" is a duration → "for".',
      },
      {
        id: 'prep-3',
        type: 'FILL_BLANK',
        prompt: 'He is responsible ___ reviewing all incoming pull requests.',
        options: ['of', 'to', 'for', 'with'],
        correctIndex: 2,
        explanation: 'The fixed expression is "responsible for + -ing/noun".',
      },
      {
        id: 'prep-4',
        type: 'SPOT_ERROR',
        prompt: 'Which sentence is grammatically correct?',
        options: [
          'We discussed about the timeout issue yesterday.',
          'We discussed the timeout issue yesterday.',
          'I am good in debugging SQL queries.',
          'They have been here for 9 AM.',
        ],
        correctIndex: 1,
        explanation: '"Discuss" does not take "about"; "good at" and "since 9 AM" are the correct forms in the other choices.',
      },
      {
        id: 'prep-5',
        type: 'MCQ',
        prompt: 'Complete the sentence: "The final release depends ___ automated test coverage."',
        options: ['in', 'on', 'with', 'to'],
        correctIndex: 1,
        explanation: 'The verb "depend" always pairs with "on".',
      },
    ],
  },
  {
    id: 'inter-voice',
    level: 'INTERMEDIATE',
    title: 'Active & Passive Voice',
    shortDesc: 'Know when to highlight who acted vs what happened.',
    readTime: '4 min read',
    summary:
      'Active voice sounds direct, confident, and owned — ideal for talking about your own achievements. Passive voice works best in status notes when the action matters more than the actor.',
    rules: [
      {
        title: 'Active Voice (Default for Interviews)',
        formula: 'Doer + Verb + Object',
        explanation: 'Shows personal ownership clearly and keeps sentences shorter and stronger.',
        examples: ['I optimized the SQL query.', 'Our team shipped the mobile app on time.'],
      },
      {
        title: 'Passive Voice (Focus on the Result)',
        formula: 'Object + be (is/was/has been) + V3 (+ by Doer)',
        explanation: 'Use passive when the actor is unknown, obvious, or less important than the outcome.',
        examples: ['The vulnerability was patched within two hours.', 'All user passwords are encrypted at rest.'],
      },
      {
        title: 'Matching Tense When Converting',
        formula: 'Active Past → was/were + V3 | Active Perfect → has/have been + V3',
        explanation: 'Always keep the exact same time tense when changing from active to passive.',
        examples: ['They fixed the bug → The bug was fixed.', 'She has built the dashboard → The dashboard has been built.'],
      },
    ],
    mistakes: [
      {
        wrong: 'The release was deploy yesterday night.',
        right: 'The release was deployed yesterday night.',
        why: 'Passive voice always uses the past participle (V3): "was deployed".',
      },
      {
        wrong: 'The error fixed automatically by the script.',
        right: 'The error was fixed automatically by the script.',
        why: 'Do not drop the helping verb "was/is/been" in passive voice.',
      },
    ],
    tip: 'In interviews, prefer active voice for your work ("I designed...") rather than hiding behind passive ("It was designed...").',
    questions: [
      {
        id: 'voice-1',
        type: 'MCQ',
        prompt: 'Which is the correct passive form of "The QA team approved the build"?',
        options: [
          'The build approved by the QA team.',
          'The build was approved by the QA team.',
          'The build is approving by the QA team.',
          'The build has approve by the QA team.',
        ],
        correctIndex: 1,
        explanation: 'Simple Past active converts to "was/were + V3" → "was approved".',
      },
      {
        id: 'voice-2',
        type: 'FILL_BLANK',
        prompt: 'All sensitive configuration values ___ encrypted before storage.',
        options: ['are', 'is', 'were be', 'have'],
        correctIndex: 0,
        explanation: 'Plural subject "values" + general fact in passive → "are encrypted".',
      },
      {
        id: 'voice-3',
        type: 'MCQ',
        prompt: 'Which sentence sounds strongest in a job interview to show ownership?',
        options: [
          'The login issue was eventually fixed by someone.',
          'I traced and fixed the login race condition in two hours.',
          'The login race condition got resolved by a fix.',
          'It was handled properly by the team code.',
        ],
        correctIndex: 1,
        explanation: 'Direct active voice clearly communicates what you personally accomplished.',
      },
      {
        id: 'voice-4',
        type: 'SPOT_ERROR',
        prompt: 'Find the correct passive sentence:',
        options: [
          'The report has been send to the manager.',
          'The report has been sent to the manager.',
          'The report has sent to the manager.',
          'The report been sent to the manager.',
        ],
        correctIndex: 1,
        explanation: 'Present Perfect passive follows "has/have + been + V3" ("has been sent").',
      },
      {
        id: 'voice-5',
        type: 'FILL_BLANK',
        prompt: 'A new monitoring alert ___ added after last month’s incident.',
        options: ['was', 'were', 'is been', 'are'],
        correctIndex: 0,
        explanation: 'Singular subject "A new monitoring alert" + finished past time → "was added".',
      },
    ],
  },
  {
    id: 'inter-modals',
    level: 'INTERMEDIATE',
    title: 'Modals (can, could, should, must, would)',
    shortDesc: 'Sound polite, confident, and precise in professional English.',
    readTime: '3 min read',
    summary:
      'Modal verbs express ability, politeness, advice, obligation, and possibility. Using the right modal instantly upgrades email tone and interview answers.',
    rules: [
      {
        title: 'Base Verb Rule',
        formula: 'Modal + base verb (NO -s, NO -ed, NO "to")',
        explanation: 'Always follow modals with the plain base form of the verb.',
        examples: ['She can debug quickly. (not "can debugs")', 'We must test edge cases. (not "must to test")'],
      },
      {
        title: 'Polite Requests: COULD / WOULD vs CAN',
        formula: 'Could you ...? / Would you mind ...?',
        explanation: '"Could" and "would" sound noticeably more polite and professional than blunt demands in workplace messages.',
        examples: ['Could you share the staging logs?', 'I would appreciate a quick review today.'],
      },
      {
        title: 'Advice vs Obligation: SHOULD vs MUST / HAVE TO',
        formula: 'should (recommendation) | must (strict rule)',
        explanation: 'Use "should" for best practices and suggestions; use "must" or "have to" for non-negotiable requirements.',
        examples: ['We should refactor this helper soon.', 'Users must verify their email before login.'],
      },
    ],
    mistakes: [
      {
        wrong: 'We must to finish this task before Friday.',
        right: 'We must finish this task before Friday.',
        why: 'Never put "to" directly after "must", "can", "could", "should", or "would".',
      },
      {
        wrong: 'He can speaks three languages.',
        right: 'He can speak three languages.',
        why: 'Never add "-s" to the verb following a modal.',
      },
    ],
    tip: 'Prefer "Could we schedule a quick call?" over "Can you call me?" when writing to managers or clients.',
    questions: [
      {
        id: 'mod-1',
        type: 'FILL_BLANK',
        prompt: '___ you please confirm whether the API keys have been rotated?',
        options: ['Could', 'Should', 'Must', 'Might'],
        correctIndex: 0,
        explanation: '"Could you please..." is the polite, standard modal for workplace requests.',
      },
      {
        id: 'mod-2',
        type: 'FILL_BLANK',
        prompt: 'Developers ___ never commit passwords to a public repository.',
        options: ['might', 'must', 'could', 'would'],
        correctIndex: 1,
        explanation: 'Security rules express strong obligation/prohibition → "must never".',
      },
      {
        id: 'mod-3',
        type: 'SPOT_ERROR',
        prompt: 'Which sentence is grammatically correct?',
        options: [
          'We should to add retry logic here.',
          'We should add retry logic here.',
          'We should adding retry logic here.',
          'We shoulds add retry logic here.',
        ],
        correctIndex: 1,
        explanation: 'Modals always take the plain base verb with no "to", "-ing", or "-s".',
      },
      {
        id: 'mod-4',
        type: 'MCQ',
        prompt: 'Which modal best expresses a gentle recommendation during code review?',
        options: ['Must', 'Should', 'Will not', 'Cannot'],
        correctIndex: 1,
        explanation: '"Should" communicates helpful advice rather than a strict command.',
      },
      {
        id: 'mod-5',
        type: 'FILL_BLANK',
        prompt: 'If I had more time, I ___ add end-to-end tests for this flow.',
        options: ['can', 'must', 'would', 'shall'],
        correctIndex: 2,
        explanation: 'Imaginary/hypothetical results pair with "would" + base verb.',
      },
    ],
  },
  {
    id: 'inter-conditionals',
    level: 'INTERMEDIATE',
    title: 'Conditionals (If Clauses)',
    shortDesc: 'Handle real plans, hypotheticals, and trade-offs effortlessly.',
    readTime: '4 min read',
    summary:
      'Interviewers constantly ask "What would you do if...?" scenarios. Choosing the right conditional keeps your reasoning crystal clear between facts, real possibilities, and hypothetical situations.',
    rules: [
      {
        title: 'Zero & First Conditional (Real / Possible)',
        formula: 'Zero: If + present, present | First: If + present, will + V1',
        explanation: 'Zero states general facts. First predicts a real future result.',
        examples: ['If a request lacks a token, the API returns 401. (fact)', 'If we cache this query, load time will drop. (real plan)'],
      },
      {
        title: 'Second Conditional (Hypothetical Now / Future)',
        formula: 'If + past simple (were), would + V1',
        explanation: 'Use it for imaginary or unlikely scenarios ("What would you do if production went down?").',
        examples: ['If I were leading the rollout, I would enable feature flags first.'],
      },
      {
        title: 'Third Conditional (Past Regret / Alternate Past)',
        formula: 'If + had + V3, would have + V3',
        explanation: 'Use it to reflect on past mistakes or lessons learned in retrospectives.',
        examples: ['If we had tested with realistic data, we would have caught the timeout earlier.'],
      },
    ],
    mistakes: [
      {
        wrong: 'If it will rain, the event will move indoors.',
        right: 'If it rains, the event will move indoors.',
        why: 'Do not put "will" inside the "if" clause — use Simple Present instead.',
      },
      {
        wrong: 'If I would have known, I would inform you.',
        right: 'If I had known, I would have informed you.',
        why: 'Third conditional uses "If + had + V3, ... would have + V3".',
      },
    ],
    tip: 'Memory shortcut: Never put "will" or "would" in the same half as "If".',
    questions: [
      {
        id: 'cond-1',
        type: 'FILL_BLANK',
        prompt: 'If we ___ the index today, query latency will drop significantly.',
        options: ['add', 'will add', 'added', 'had added'],
        correctIndex: 0,
        explanation: 'First conditional uses Simple Present inside the "if" clause.',
      },
      {
        id: 'cond-2',
        type: 'FILL_BLANK',
        prompt: 'If the server went down during peak hours, we ___ traffic to the backup region.',
        options: ['will route', 'would route', 'routed', 'had routed'],
        correctIndex: 1,
        explanation: 'Hypothetical scenario ("If ... went down") takes "would + base verb".',
      },
      {
        id: 'cond-3',
        type: 'SPOT_ERROR',
        prompt: 'Which sentence is grammatically correct?',
        options: [
          'If I had added logs earlier, I would have found the bug faster.',
          'If I would have added logs earlier, I found the bug faster.',
          'If I added logs earlier, I would have found the bug faster.',
          'If I have added logs earlier, I would find the bug faster.',
        ],
        correctIndex: 0,
        explanation: 'Third conditional follows "If + had + V3, ... would have + V3".',
      },
      {
        id: 'cond-4',
        type: 'MCQ',
        prompt: 'Which conditional expresses a general technical fact?',
        options: [
          'If memory fills up, the process crashes.',
          'If memory filled up, the process would crash.',
          'If memory had filled up, the process would have crashed.',
          'If memory will fill up, the process crashed.',
        ],
        correctIndex: 0,
        explanation: 'Zero conditional (Present Simple + Present Simple) describes facts that are always true.',
      },
      {
        id: 'cond-5',
        type: 'FILL_BLANK',
        prompt: 'If I ___ in your position, I would discuss the deadline early.',
        options: ['am', 'was be', 'were', 'will be'],
        correctIndex: 2,
        explanation: 'Formal hypothetical advice uses "If I were...".',
      },
    ],
  },

  // ── Advanced (4 topics) ─────────────────────────────────────────────────
  {
    id: 'adv-modifiers',
    level: 'ADVANCED',
    title: 'Sentence Correction & Modifiers',
    shortDesc: 'Eliminate misplaced and dangling phrases for razor-sharp clarity.',
    readTime: '4 min read',
    summary:
      'A modifying phrase must sit right next to the noun it describes. When it drifts away, the sentence becomes confusing or accidentally says something absurd.',
    rules: [
      {
        title: 'Place Modifiers Next to What They Describe',
        formula: 'Opening modifier, + [EXACT subject being described]',
        explanation: 'After an introductory phrase like "After reviewing the logs,", the very next word MUST be the person or thing doing that action.',
        examples: ['After reviewing the logs, the engineer spotted the timeout. (clear)', 'Running late, the train was missed. (wrong — the train was not running late!)'],
      },
      {
        title: 'Watch "Only", "Almost", and "Just"',
        formula: 'Put limiting words directly before the word they limit',
        explanation: 'Moving "only" changes the entire meaning of a requirement or commitment.',
        examples: ['We only tested login. (didn’t deploy)', 'We tested only login. (no other feature)'],
      },
    ],
    mistakes: [
      {
        wrong: 'Built with React, the users loved the fast dashboard.',
        right: 'Built with React, the dashboard loaded fast for users.',
        why: 'The dashboard was built with React, not the users!',
      },
      {
        wrong: 'Having finished the migration, the server restarted smoothly.',
        right: 'Having finished the migration, we restarted the server smoothly.',
        why: 'The team finished the migration, not the server.',
      },
    ],
    tip: 'Whenever a sentence starts with an "-ing" phrase and a comma, check: "Who is actually doing that -ing action?"',
    questions: [
      {
        id: 'modif-1',
        type: 'SPOT_ERROR',
        prompt: 'Which sentence has NO misplaced modifier?',
        options: [
          'Running in production, we noticed the memory leak.',
          'While running in production, the service leaked memory.',
          'Built in Java, the team deployed the billing API.',
          'After writing unit tests, the build passed immediately.',
        ],
        correctIndex: 1,
        explanation: 'The service is what runs in production, so placing "the service" immediately after the comma is exact.',
      },
      {
        id: 'modif-2',
        type: 'MCQ',
        prompt: 'Which sentence clearly means NO feature except search was updated?',
        options: [
          'Only we updated the search feature.',
          'We only updated the search feature.',
          'We updated only the search feature.',
          'We updated the search feature only yesterday.',
        ],
        correctIndex: 2,
        explanation: 'Placing "only" directly before "the search feature" removes ambiguity.',
      },
      {
        id: 'modif-3',
        type: 'SPOT_ERROR',
        prompt: 'Fix: "Driving to the office, the outage alert rang on my phone."',
        options: [
          'Driving to the office, I received the outage alert on my phone.',
          'Driving to the office, the phone rang with an outage alert.',
          'The outage alert, driving to the office, rang on my phone.',
          'Driving to the office, outage alerts were ringing.',
        ],
        correctIndex: 0,
        explanation: '"I" am the one driving, so "I" must follow the comma.',
      },
      {
        id: 'modif-4',
        type: 'MCQ',
        prompt: 'What is wrong with "Covered in dust, Ravi wiped the old server rack"?',
        options: [
          'Wrong verb tense',
          'It sounds like Ravi was covered in dust',
          'Missing an article before Ravi',
          'Wrong preposition',
        ],
        correctIndex: 1,
        explanation: 'The opening modifier attaches to "Ravi" instead of "the old server rack".',
      },
      {
        id: 'modif-5',
        type: 'FILL_BLANK',
        prompt: 'Written in clear plain English, ___ helped every new hire ramp up quickly.',
        options: [
          'our engineers read the handbook that',
          'the onboarding handbook',
          'we shared the handbook which',
          'starting week one, managers',
        ],
        correctIndex: 1,
        explanation: '"The onboarding handbook" is what was written in clear plain English.',
      },
    ],
  },
  {
    id: 'adv-parallelism',
    level: 'ADVANCED',
    title: 'Parallelism & Concise Writing',
    shortDesc: 'Keep lists, comparisons, and resume bullets balanced and crisp.',
    readTime: '3 min read',
    summary:
      'Parallel structure repeats the same grammatical pattern across items in a list or comparison. It makes technical explanations, presentations, and resumes sound effortless and senior.',
    rules: [
      {
        title: 'Match Form in Lists',
        formula: 'verb + verb + verb | noun + noun + noun | -ing + -ing + -ing',
        explanation: 'Every item joined by "and" or "or" should share the exact same grammatical shape.',
        examples: ['I design APIs, write tests, and mentor juniors.', 'Our focus is speed, security, and reliability.'],
      },
      {
        title: 'Correlative Pairs Must Match',
        formula: 'either A or B · neither A nor B · not only A but also B',
        explanation: 'Whatever structure follows the first word must mirror what follows the second.',
        examples: ['The tool is not only fast but also easy to maintain.'],
      },
    ],
    mistakes: [
      {
        wrong: 'My responsibilities include coding, testing, and to deploy builds.',
        right: 'My responsibilities include coding, testing, and deploying builds.',
        why: 'Keep all three items as "-ing" gerunds for clean parallel balance.',
      },
      {
        wrong: 'It is easier to fix bugs early than fixing them in production.',
        right: 'It is easier to fix bugs early than to fix them in production.',
        why: 'Match "to fix" with "to fix" across the comparison.',
      },
    ],
    tip: 'Read bullet points aloud — mismatched grammar immediately trips your ear!',
    questions: [
      {
        id: 'par-1',
        type: 'SPOT_ERROR',
        prompt: 'Which sentence uses correct parallel structure?',
        options: [
          'The pipeline validates input, transforms records, and loads data.',
          'The pipeline validates input, transforming records, and data loading.',
          'The pipeline validates input, transforms records, and to load data.',
          'The pipeline is validating input, transforms records, and loads data.',
        ],
        correctIndex: 0,
        explanation: 'All three verbs follow Present Simple ("validates ... transforms ... loads").',
      },
      {
        id: 'par-2',
        type: 'FILL_BLANK',
        prompt: 'Good documentation should be concise, accurate, and ___.',
        options: ['easily reading', 'easy to read', 'to read easily', 'readability'],
        correctIndex: 1,
        explanation: '"Concise", "accurate", and "easy to read" are all adjectives describing documentation.',
      },
      {
        id: 'par-3',
        type: 'FILL_BLANK',
        prompt: 'The refactor not only cut memory usage but also ___ startup speed.',
        options: ['improved', 'improving', 'to improve', 'improvement'],
        correctIndex: 0,
        explanation: 'Mirror the past tense verb "cut" with "improved".',
      },
      {
        id: 'par-4',
        type: 'MCQ',
        prompt: 'Which sentence is most concise and professional?',
        options: [
          'Due to the fact that we had a delay, we postponed the launch.',
          'Because of the delay, we postponed the launch.',
          'At this point in time, we are postponing the launch due to a delay.',
          'In the event that there was a delay, we postponed it.',
        ],
        correctIndex: 1,
        explanation: 'Replacing wordy filler ("Due to the fact that") with "Because of" makes the sentence crisp and clear.',
      },
      {
        id: 'par-5',
        type: 'SPOT_ERROR',
        prompt: 'Fix: "He enjoys mentoring juniors, reviewing code, and to lead design calls."',
        options: [
          'He enjoys mentoring juniors, reviewing code, and leading design calls.',
          'He enjoys to mentor juniors, reviewing code, and leading design calls.',
          'He enjoys mentoring juniors, code review, and to lead design calls.',
          'He enjoys mentor juniors, review code, and lead design calls.',
        ],
        correctIndex: 0,
        explanation: 'After "enjoys", use parallel "-ing" forms for all three activities.',
      },
    ],
  },
  {
    id: 'adv-reported-speech',
    level: 'ADVANCED',
    title: 'Reported Speech (Direct → Indirect)',
    shortDesc: 'Report client updates, feedback, and meeting decisions cleanly.',
    readTime: '4 min read',
    summary:
      'When sharing what a manager or client said in a previous meeting, you usually shift tense one step back and adjust pronouns and time words accurately.',
    rules: [
      {
        title: 'Tense Backshift After Past Reporting Verbs',
        formula: 'is/am → was | will → would | can → could | worked → had worked',
        explanation: 'When the reporting verb is past ("said", "told us", "mentioned"), step the verb tense back one level.',
        examples: ['Direct: "We will ship Friday." → Indirect: She said they would ship Friday.'],
      },
      {
        title: 'Pronouns & Time Words Shift',
        formula: 'today → that day | tomorrow → the next day | here → there',
        explanation: 'Update pronouns and time references so they make sense from the reporter’s point of view.',
        examples: ['"I need this tomorrow." → He told me he needed that the next day.'],
      },
    ],
    mistakes: [
      {
        wrong: 'She said me that the client is happy.',
        right: 'She told me that the client was happy.',
        why: 'Use "told + person" (never "said + person") and backshift "is" to "was".',
      },
      {
        wrong: 'He asked me where is the staging URL.',
        right: 'He asked me where the staging URL was.',
        why: 'Indirect questions follow statement word order (subject before verb), not question order.',
      },
    ],
    tip: 'If the reporting verb is present ("He says..."), no tense backshift is needed!',
    questions: [
      {
        id: 'rep-1',
        type: 'MCQ',
        prompt: 'Report: Client said, "We can test the build tomorrow."',
        options: [
          'The client said they could test the build the next day.',
          'The client said me they can test the build tomorrow.',
          'The client told they could test the build tomorrow.',
          'The client said they will test the build yesterday.',
        ],
        correctIndex: 0,
        explanation: '"Can" backshifts to "could" and "tomorrow" shifts to "the next day".',
      },
      {
        id: 'rep-2',
        type: 'FILL_BLANK',
        prompt: 'My lead ___ me that the migration had already passed QA.',
        options: ['said', 'told', 'spoke', 'explained to'],
        correctIndex: 1,
        explanation: 'When directly followed by an object pronoun ("me"), use "told".',
      },
      {
        id: 'rep-3',
        type: 'SPOT_ERROR',
        prompt: 'Which reported question uses the correct word order?',
        options: [
          'She asked me when would the API be ready.',
          'She asked me when the API would be ready.',
          'She asked me that when the API would be ready.',
          'She asked when is the API ready yesterday.',
        ],
        correctIndex: 1,
        explanation: 'Reported questions use normal statement order: subject ("the API") before verb ("would be").',
      },
      {
        id: 'rep-4',
        type: 'MCQ',
        prompt: 'Report: "I have fixed the cache bug."',
        options: [
          'He said he had fixed the cache bug.',
          'He said he fixes the cache bug.',
          'He said me he fixed the cache bug.',
          'He said I had fixed the cache bug.',
        ],
        correctIndex: 0,
        explanation: 'Present Perfect ("have fixed") shifts back to Past Perfect ("had fixed").',
      },
      {
        id: 'rep-5',
        type: 'FILL_BLANK',
        prompt: 'The manager asked us ___ we had updated the sprint board.',
        options: ['if', 'that what', 'did', 'were'],
        correctIndex: 0,
        explanation: 'Yes/No questions convert to reported speech with "if" or "whether".',
      },
    ],
  },
  {
    id: 'adv-connectors',
    level: 'ADVANCED',
    title: 'Formal Connectors & Interview Tone',
    shortDesc: 'Link ideas smoothly using however, although, despite, and therefore.',
    readTime: '3 min read',
    summary:
      'Strong connectors separate fluent, executive answers from choppy sentences. Knowing what grammar follows each linker prevents awkward run-on sentences.',
    rules: [
      {
        title: 'Although vs Despite / In spite of',
        formula: 'Although + full clause (S+V) | Despite + noun / -ing',
        explanation: '"Although" introduces a subject and verb. "Despite" is a preposition followed directly by a noun or "-ing" phrase.',
        examples: ['Although traffic doubled, latency stayed flat.', 'Despite doubled traffic, latency stayed flat.'],
      },
      {
        title: 'However, Therefore & Moreover (Punctuation)',
        formula: 'Sentence 1; however, Sentence 2. (or period before However,)',
        explanation: 'These link two independent ideas — pair them with a period or semicolon and a comma after.',
        examples: ['The tests passed; however, memory spiked during load.'],
      },
    ],
    mistakes: [
      {
        wrong: 'Despite of the delay, the client stayed happy.',
        right: 'Despite the delay, the client stayed happy.',
        why: 'Never write "despite of" — use either "despite" or "in spite of".',
      },
      {
        wrong: 'Although it rained, but we completed the event.',
        right: 'Although it rained, we completed the event.',
        why: 'Never combine "although" and "but" in the same sentence.',
      },
    ],
    tip: 'Pick one contrast word per sentence — never "Although ... but ...".',
    questions: [
      {
        id: 'con-1',
        type: 'FILL_BLANK',
        prompt: '___ the tight deadline, the team delivered zero critical bugs.',
        options: ['Although', 'Despite', 'Because', 'However'],
        correctIndex: 1,
        explanation: '"The tight deadline" is a noun phrase (no verb) → "Despite".',
      },
      {
        id: 'con-2',
        type: 'SPOT_ERROR',
        prompt: 'Which sentence is grammatically correct?',
        options: [
          'Although the query was slow, but we kept it live.',
          'Despite of the slow query, we shipped on time.',
          'Although the query was slow, we resolved it with an index.',
          'Because we added an index, so latency dropped.',
        ],
        correctIndex: 2,
        explanation: 'Do not double up "although/but" or "because/so", and never add "of" after "despite".',
      },
      {
        id: 'con-3',
        type: 'FILL_BLANK',
        prompt: 'All unit tests passed; ___, staging integration failed due to a missing env key.',
        options: ['therefore', 'however', 'because', 'despite'],
        correctIndex: 1,
        explanation: 'The second clause contrasts with the first → "however".',
      },
      {
        id: 'con-4',
        type: 'MCQ',
        prompt: 'Which connector correctly introduces a result/consequence?',
        options: ['However', 'Although', 'Therefore', 'In spite of'],
        correctIndex: 2,
        explanation: '"Therefore" signals a logical result of the previous statement.',
      },
      {
        id: 'con-5',
        type: 'FILL_BLANK',
        prompt: '___ we automated deployment, release errors fell by 60%.',
        options: ['Despite', 'However', 'Since', 'In spite of'],
        correctIndex: 2,
        explanation: '"Since" (meaning because) introduces a full cause clause ("we automated deployment").',
      },
    ],
  },
];
