import type {
  GrantLearningAccessRequest,
  LearnChatMessage,
  LearningPlan,
  ModuleEntitlement,
  PracticeQuestion,
  PracticeSubmissionResult,
  ProfessorSession,
  ReassessmentAttempt,
  ReassessmentQuestion,
  RoleReadinessProfile,
  TopicNote,
  TopicProgressStatus,
  UnderstandingLevel,
} from '@/types/learning.types';

/**
 * Local Preview Store for Phase 3 (Learn · Grow · Career).
 *
 * Business Rule:
 * - Used ONLY when backend `/api/learning/*` endpoints return 404 (not yet deployed),
 *   allowing full end-to-end testing of Admin Entitlements, Learn, Grow (AI Professor),
 *   and Career (Readiness + Reassessment) in the browser without masking real 403/500 errors.
 */

const STORAGE_KEYS = {
  ENTITLEMENTS: 'rightpath.preview.learning.entitlements',
  PLANS: 'rightpath.preview.learning.plans',
  CHATS: 'rightpath.preview.learning.chats',
  NOTES: 'rightpath.preview.learning.notes',
  GROW_SESSIONS: 'rightpath.preview.learning.growSessions',
  REASSESSMENTS: 'rightpath.preview.learning.reassessments',
} as const;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in private mode
  }
}

const DEFAULT_TOPICS: LearningPlan['topics'] = [
  // Skill 1: Backend Security
  {
    id: 'topic-spring-security',
    title: 'JWT Authentication & Filter Chain',
    skillName: 'Backend Security',
    priority: 'HIGH',
    estimatedMinutes: 35,
    baselineScore: 48,
    status: 'IN_PROGRESS',
    conceptSummary:
      'Master stateless JWT authentication, SecurityFilterChain configuration, and OncePerRequestFilter execution order.',
    lessonExplanation:
      'In Spring Security, every incoming HTTP request passes through a SecurityFilterChain before reaching your @RestController. A custom OncePerRequestFilter extracts the Bearer token (or HttpOnly cookie), verifies its signature and expiry, and sets UsernamePasswordAuthenticationToken on SecurityContextHolder.',
    codeExample: `@Component
public class JwtAuthFilter extends OncePerRequestFilter {
  @Override
  protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
      throws ServletException, IOException {
    String token = extractJwtFromCookieOrHeader(req);
    if (token != null && jwtService.isValid(token)) {
      var auth = jwtService.buildAuthentication(token);
      SecurityContextHolder.getContext().setAuthentication(auth);
    }
    chain.doFilter(req, res);
  }
}`,
    objectives: [
      'Explain how OncePerRequestFilter validates JWT signatures and populates SecurityContextHolder',
      'Differentiate authentication (401) vs authorization (403) in Spring Security',
      'Implement secure HttpOnly cookie refresh token rotation',
    ],
  },
  {
    id: 'topic-rbac-cookies',
    title: 'RBAC & HttpOnly Refresh Tokens',
    skillName: 'Backend Security',
    priority: 'HIGH',
    estimatedMinutes: 25,
    baselineScore: 48,
    status: 'NOT_STARTED',
    conceptSummary:
      'Protect endpoints with @PreAuthorize role checks and prevent XSS token theft using HttpOnly, SameSite cookies.',
    lessonExplanation:
      'Never store long-lived refresh tokens in localStorage where injected scripts can read them. Issue short-lived access tokens alongside HttpOnly, Secure, SameSite=Lax cookies, and enforce method-level RBAC with @PreAuthorize("hasRole(\'ADMIN\')").',
    codeExample: `@PostMapping("/api/learning/access/grant")
@PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
public ResponseEntity<ModuleEntitlementDto> grantAccess(
    @Valid @RequestBody GrantAccessRequest request) {
  return ResponseEntity.ok(learningAccessService.grant(request));
}`,
    objectives: [
      'Configure @EnableMethodSecurity and @PreAuthorize guards cleanly',
      'Rotate refresh tokens and invalidate reused token families',
      'Return 401 for unauthenticated requests and 403 for insufficient roles',
    ],
  },
  // Skill 2: REST API Design
  {
    id: 'topic-rest-exceptions',
    title: 'Global Exception Handling (@RestControllerAdvice)',
    skillName: 'REST API Design',
    priority: 'HIGH',
    estimatedMinutes: 25,
    baselineScore: 54,
    status: 'NOT_STARTED',
    conceptSummary:
      'Centralize validation and domain exceptions with @RestControllerAdvice and consistent error envelopes.',
    lessonExplanation:
      'Instead of wrapping every controller method in try/catch blocks, declare a @RestControllerAdvice class. Map domain exceptions (NotFoundException, AccessDeniedException, MethodArgumentNotValidException) to a consistent JSON envelope containing code, message, and timestamp.',
    codeExample: `@RestControllerAdvice
public class GlobalExceptionHandler {
  @ExceptionHandler(ResourceNotFoundException.class)
  public ResponseEntity<ApiError> handleNotFound(ResourceNotFoundException ex) {
    return ResponseEntity.status(HttpStatus.NOT_FOUND)
        .body(new ApiError("RESOURCE_NOT_FOUND", ex.getMessage()));
  }
}`,
    objectives: [
      'Design a unified ApiErrorEnvelope with stable error codes',
      'Map domain exceptions cleanly to HTTP 400/403/404/409/503 responses',
      'Prevent stack-trace leaks in production responses',
    ],
  },
  {
    id: 'topic-rest-validation',
    title: 'DTO Validation & Idempotent Endpoints',
    skillName: 'REST API Design',
    priority: 'MEDIUM',
    estimatedMinutes: 20,
    baselineScore: 58,
    status: 'NOT_STARTED',
    conceptSummary:
      'Validate request payloads with Bean Validation (@NotBlank, @Email) and design predictable pagination & status codes.',
    lessonExplanation:
      'Always separate persistence entities from API DTOs. Annotate incoming request DTOs with @NotBlank, @Email, and @Size, and trigger validation automatically with @Valid in controller parameters.',
    codeExample: `public record GrantAccessRequest(
    @NotBlank @Email String candidateEmail,
    @NotBlank String jobPrefix,
    boolean learnEnabled,
    boolean growEnabled,
    boolean careerEnabled) {}`,
    objectives: [
      'Use Java records or immutable DTOs with Jakarta Validation annotations',
      'Return 201 Created for new resources and 200/204 for idempotent updates',
      'Paginate list endpoints with page and size bounds',
    ],
  },
  // Skill 3: Java & Spring Boot
  {
    id: 'topic-java-streams',
    title: 'Java Streams, Optionals & Clean Service Logic',
    skillName: 'Java & Spring Boot',
    priority: 'MEDIUM',
    estimatedMinutes: 30,
    baselineScore: 65,
    status: 'NOT_STARTED',
    conceptSummary:
      'Write concise, null-safe data transformations with Stream pipelines and Optional chaining.',
    lessonExplanation:
      'Use Optional.orElseThrow() in service layers instead of returning null references, and prefer readable Stream map/filter/collect pipelines for transforming DTO lists.',
    codeExample: `List<LearningTopicDto> highPriority = topics.stream()
    .filter(t -> t.getPriority() == Priority.HIGH)
    .map(LearningTopicMapper::toDto)
    .toList();`,
    objectives: [
      'Avoid NullPointerException with Optional.map and orElseThrow',
      'Keep stream pipelines readable without side effects',
      'Use @Transactional(readOnly = true) on query service methods',
    ],
  },
  {
    id: 'topic-jpa-nplus1',
    title: 'JPA Entity Fetching & N+1 Query Prevention',
    skillName: 'Java & Spring Boot',
    priority: 'MEDIUM',
    estimatedMinutes: 25,
    baselineScore: 60,
    status: 'NOT_STARTED',
    conceptSummary:
      'Diagnose lazy-loading N+1 queries and optimize Hibernate fetching with @EntityGraph or JOIN FETCH.',
    lessonExplanation:
      'When iterating over parent entities and accessing a LAZY child collection, Hibernate fires 1 query for parents plus N queries for children. Solve this with JPQL JOIN FETCH or @EntityGraph on repository queries.',
    codeExample: `@EntityGraph(attributePaths = {"topics", "skillGaps"})
Optional<LearningPlan> findByCandidateEmailAndJobPrefix(
    String candidateEmail, String jobPrefix);`,
    objectives: [
      'Identify N+1 query patterns in SQL logs',
      'Choose between @EntityGraph, JOIN FETCH, and DTO projections',
      'Never expose JPA entities directly in REST responses',
    ],
  },
  // Skill 4: React & TypeScript
  {
    id: 'topic-react-hooks',
    title: 'Type-Safe React State & Custom Hooks',
    skillName: 'React & TypeScript',
    priority: 'MEDIUM',
    estimatedMinutes: 25,
    baselineScore: 68,
    status: 'NOT_STARTED',
    conceptSummary:
      'Eliminate race conditions in useEffect fetches and model loading/error/data states cleanly in TypeScript.',
    lessonExplanation:
      'When fetching async data inside useEffect, always guard state updates with a cancelled flag or AbortController so fast route changes do not overwrite fresh state with stale responses.',
    codeExample: `useEffect(() => {
  let cancelled = false;
  learningService.getAnalyzedLearningPlan(jobPrefix, email).then((data) => {
    if (!cancelled) setPlan(data);
  });
  return () => { cancelled = true; };
}, [jobPrefix, email]);`,
    objectives: [
      'Prevent stale-closure and race-condition bugs in useEffect',
      'Type API payloads strictly without any or unsafe casts',
      'Extract reusable async state logic into custom hooks',
    ],
  },
  // Skill 5: Communication & Ownership
  {
    id: 'topic-star-behavioral',
    title: 'Structured STAR Behavioral Storytelling',
    skillName: 'Communication & Ownership',
    priority: 'MEDIUM',
    estimatedMinutes: 20,
    baselineScore: 62,
    status: 'NOT_STARTED',
    conceptSummary:
      'Structure technical conflict, deadline pressure, and ownership stories using Situation, Task, Action, and measurable Result.',
    lessonExplanation:
      'Interviewers score behavioral answers on individual ownership and measurable impact. Keep Situation + Task under 25% of your speaking time, spend 60% on the exact Actions YOU took, and close with concrete Result metrics.',
    codeExample: `Situation: Production checkout latency spiked to 2.4s during peak traffic.
Task: Reduce p95 latency below 400ms before the weekend release.
Action: Profiled Hibernate queries, added @EntityGraph + Redis cache for read-heavy catalogs.
Result: Cut p95 latency by 82% (to 340ms) with zero downtime.`,
    objectives: [
      'Keep Situation/Task concise (<25% of answer) and focus on your Action',
      'Quantify Results with concrete metrics (latency, defects, delivery time)',
    ],
  },
];

const DEFAULT_GAPS: LearningPlan['skillGaps'] = [
  {
    id: 'gap-1',
    skillName: 'Backend Security',
    currentScore: 48,
    targetScore: 75,
    priority: 'HIGH',
    sourceStage: 'L2_TECHNICAL',
    evidenceSummary: 'Missed token expiry handling and RBAC filter ordering during L2 follow-up.',
  },
  {
    id: 'gap-2',
    skillName: 'REST API Design',
    currentScore: 54,
    targetScore: 75,
    priority: 'HIGH',
    sourceStage: 'L1_CODING',
    evidenceSummary: 'Coding submission returned raw 500 instead of structured 4xx validation errors.',
  },
  {
    id: 'gap-3',
    skillName: 'Communication & Ownership',
    currentScore: 62,
    targetScore: 80,
    priority: 'MEDIUM',
    sourceStage: 'L3_BEHAVIORAL',
    evidenceSummary: 'L3 behavioral answer described team effort without quantifying individual Result.',
  },
];

const PRACTICE_BANK: Record<string, PracticeQuestion[]> = {
  'topic-spring-security': [
    {
      id: 'pq-sec-1',
      topicId: 'topic-spring-security',
      prompt: 'Which HTTP status code should a Spring Security filter return when a user is authenticated but lacks the required role?',
      options: ['401 Unauthorized', '403 Forbidden', '404 Not Found', '500 Internal Server Error'],
      difficulty: 'FOUNDATIONAL',
    },
    {
      id: 'pq-sec-2',
      topicId: 'topic-spring-security',
      prompt: 'Why should JWT access and refresh tokens be stored in HttpOnly cookies rather than localStorage?',
      options: [
        'HttpOnly cookies are compressed automatically by the browser',
        'JavaScript cannot read HttpOnly cookies, protecting tokens from XSS theft',
        'localStorage expires after 5 minutes by default',
        'Cookies bypass CORS checks automatically',
      ],
      difficulty: 'STANDARD',
    },
  ],
  'topic-rest-exceptions': [
    {
      id: 'pq-rest-1',
      topicId: 'topic-rest-exceptions',
      prompt: 'What is the primary benefit of using @RestControllerAdvice in Spring Boot?',
      options: [
        'It caches all GET responses in memory',
        'It centralizes exception-to-HTTP-response mapping across all controllers',
        'It automatically generates Swagger documentation',
        'It disables CSRF protection globally',
      ],
      difficulty: 'FOUNDATIONAL',
    },
  ],
  'topic-star-behavioral': [
    {
      id: 'pq-star-1',
      topicId: 'topic-star-behavioral',
      prompt: 'In the STAR method, which two parts should make up the majority of your interview answer?',
      options: [
        'Situation and Task',
        'Action and Result',
        'Situation and Result',
        'Task and Company Background',
      ],
      difficulty: 'FOUNDATIONAL',
    },
  ],
};

const PRACTICE_ANSWERS: Record<string, { correctIndex: number; explanation: string }> = {
  'pq-sec-1': {
    correctIndex: 1,
    explanation: '401 means unauthenticated (missing/invalid credentials), whereas 403 Forbidden means authenticated but lacking permission.',
  },
  'pq-sec-2': {
    correctIndex: 1,
    explanation: 'HttpOnly prevents client-side scripts from reading the cookie via document.cookie, mitigating XSS token exfiltration.',
  },
  'pq-rest-1': {
    correctIndex: 1,
    explanation: '@RestControllerAdvice acts as a global interceptor for controller exceptions, ensuring consistent error payloads.',
  },
  'pq-star-1': {
    correctIndex: 1,
    explanation: 'Interviewers evaluate what YOU specifically did (Action) and the measurable outcome (Result).',
  },
};

export const learningPreviewStore = {
  getAllEntitlements(): ModuleEntitlement[] {
    return readJson<ModuleEntitlement[]>(STORAGE_KEYS.ENTITLEMENTS, []);
  },

  getEntitlements(candidateEmail?: string): ModuleEntitlement[] {
    const all = this.getAllEntitlements();
    if (!candidateEmail) return all;
    const target = candidateEmail.trim().toLowerCase();
    const matches = all.filter((e) => e.candidateEmail.toLowerCase() === target);
    if (matches.length > 0) return matches;

    // Preview fallback when testing in a separate browser/Incognito before backend `/api/learning/*` exists:
    // grant default FREE_PROMO access until Admin explicitly disables it in this browser.
    return [
      {
        id: Date.now(),
        candidateEmail: candidateEmail.trim(),
        jobPrefix: 'GLOBAL',
        learnEnabled: true,
        growEnabled: true,
        careerEnabled: true,
        planTier: 'FREE_PROMO',
        status: 'GRANTED',
        grantedBy: 'Preview Mode',
        grantedAt: new Date().toISOString(),
        adminNote: 'Default Free Beta preview access (backend /api/learning/* not deployed yet).',
      },
    ];
  },

  getCandidateEntitlement(jobPrefix: string, email: string): ModuleEntitlement | null {
    const all = this.getAllEntitlements();
    return (
      all.find(
        (e) =>
          (e.jobPrefix === jobPrefix || e.jobPrefix === 'GLOBAL') &&
          e.candidateEmail.toLowerCase() === email.toLowerCase(),
      ) ?? null
    );
  },

  grantEntitlement(payload: GrantLearningAccessRequest): ModuleEntitlement {
    const all = this.getAllEntitlements();
    const idx = all.findIndex(
      (e) =>
        e.jobPrefix === payload.jobPrefix &&
        e.candidateEmail.toLowerCase() === payload.candidateEmail.toLowerCase(),
    );
    const anyEnabled = payload.learnEnabled || payload.growEnabled || payload.careerEnabled;
    const record: ModuleEntitlement = {
      id: idx >= 0 ? all[idx].id : Date.now(),
      candidateEmail: payload.candidateEmail,
      jobPrefix: payload.jobPrefix,
      learnEnabled: payload.learnEnabled,
      growEnabled: payload.growEnabled,
      careerEnabled: payload.careerEnabled,
      planTier: payload.planTier,
      status: anyEnabled ? 'GRANTED' : 'LOCKED',
      grantedBy: 'Admin',
      grantedAt: new Date().toISOString(),
      expiresAt: payload.expiresAt,
      adminNote: payload.adminNote,
    };
    if (idx >= 0) all[idx] = record;
    else all.unshift(record);
    writeJson(STORAGE_KEYS.ENTITLEMENTS, all);
    return record;
  },

  getPlan(jobPrefix = 'INTERVIEW-TEST-003'): LearningPlan {
    const plans = readJson<Record<string, LearningPlan>>(STORAGE_KEYS.PLANS, {});
    if (plans[jobPrefix]) return plans[jobPrefix];
    const created: LearningPlan = {
      id: 101,
      candidateEmail: 'candidate@rightpath.local',
      jobPrefix,
      jobTitle: 'Full-Stack Java & React Developer',
      planTier: 'FREE_PROMO',
      generatedAt: new Date().toISOString(),
      skillGaps: DEFAULT_GAPS,
      topics: DEFAULT_TOPICS,
    };
    plans[jobPrefix] = created;
    writeJson(STORAGE_KEYS.PLANS, plans);
    return created;
  },

  buildAnalyzedPlan(
    jobPrefix: string,
    candidateEmail: string,
    assessedItems: Array<{
      assessmentType: string;
      jobPrefix: string;
      scorePercent: number;
    }>,
  ): LearningPlan {
    const plans = readJson<Record<string, LearningPlan>>(STORAGE_KEYS.PLANS, {});
    const cacheKey = `${candidateEmail.toLowerCase()}::${jobPrefix}`;
    const existing = plans[cacheKey];

    // Analyze where candidate is below 80% target from real attended assessments
    const dynamicGaps: LearningPlan['skillGaps'] = [];
    const dynamicTopics: LearningPlan['topics'] = [];

    for (const item of assessedItems) {
      const score = Math.max(0, Math.min(100, Math.round(item.scorePercent)));
      if (score >= 80) continue;
      const priority = score < 55 ? 'HIGH' : 'MEDIUM';
      const isCoding = item.assessmentType.toUpperCase().includes('CODING');
      const gapId = `gap-${item.assessmentType.toLowerCase()}-${item.jobPrefix}`;
      const topicId = isCoding ? 'topic-rest-exceptions' : 'topic-spring-security';

      dynamicGaps.push({
        id: gapId,
        skillName: isCoding ? 'Coding & Edge-Case Accuracy' : 'Aptitude & Problem Solving',
        currentScore: score,
        targetScore: 80,
        priority,
        sourceStage: isCoding ? 'L1_CODING' : 'L1_APTITUDE',
        evidenceSummary: `Scored ${score}% in ${item.assessmentType} (${item.jobPrefix}) — need +${80 - score}% to reach the 80% readiness benchmark.`,
      });

      const baseTopic =
        DEFAULT_TOPICS.find((t) => t.id === topicId) ?? DEFAULT_TOPICS[0];
      if (!dynamicTopics.some((t) => t.id === baseTopic.id)) {
        const prevStatus = existing?.topics.find((t) => t.id === baseTopic.id)?.status;
        dynamicTopics.push({
          ...baseTopic,
          baselineScore: score,
          priority,
          status: prevStatus ?? baseTopic.status,
        });
      }
    }

    // Preserve any existing topic progress and ensure full skill-wise curriculum is available
    const mergedDefaultTopics = DEFAULT_TOPICS.map((t) => ({
      ...t,
      status: existing?.topics.find((ex) => ex.id === t.id)?.status ?? t.status,
    }));

    const combinedTopics = [...dynamicTopics];
    for (const defTopic of mergedDefaultTopics) {
      if (!combinedTopics.some((t) => t.id === defTopic.id)) {
        combinedTopics.push(defTopic);
      }
    }

    const result: LearningPlan = {
      id: existing?.id ?? Date.now(),
      candidateEmail,
      jobPrefix,
      jobTitle:
        assessedItems.length > 0
          ? `Personalized Gap Roadmap (${assessedItems[0].jobPrefix})`
          : 'Core Engineering & Interview Readiness',
      planTier: 'FREE_PROMO',
      generatedAt: new Date().toISOString(),
      skillGaps: dynamicGaps.length > 0 ? dynamicGaps : DEFAULT_GAPS,
      topics: combinedTopics,
    };

    plans[cacheKey] = result;
    plans[jobPrefix] = result;
    writeJson(STORAGE_KEYS.PLANS, plans);
    return result;
  },

  updateTopicStatus(topicId: string, status: TopicProgressStatus): void {
    const plans = readJson<Record<string, LearningPlan>>(STORAGE_KEYS.PLANS, {});
    for (const key of Object.keys(plans)) {
      plans[key].topics = plans[key].topics.map((t) => (t.id === topicId ? { ...t, status } : t));
    }
    writeJson(STORAGE_KEYS.PLANS, plans);
  },

  getChatHistory(topicId: string): LearnChatMessage[] {
    const all = readJson<Record<string, LearnChatMessage[]>>(STORAGE_KEYS.CHATS, {});
    return all[topicId] ?? [];
  },

  sendChatMessage(topicId: string, message: string): LearnChatMessage {
    const plan = this.getPlan();
    const topic = plan.topics.find((t) => t.id === topicId) ?? plan.topics[0];
    const relatedGap =
      plan.skillGaps.find((g) => g.skillName.toLowerCase() === topic.skillName.toLowerCase()) ??
      plan.skillGaps[0];
    const all = readJson<Record<string, LearnChatMessage[]>>(STORAGE_KEYS.CHATS, {});
    const history = all[topicId] ?? [];
    const q = message.trim().toLowerCase();

    const isGreeting = /^(hi|hello|hey|hii|hola|good\s*(morning|afternoon|evening))\b/.test(q);
    let replyContent = '';

    if (isGreeting) {
      replyContent =
        `Hi! I'm your RightPath AI Tutor for ${topic.title}.\n\n` +
        (relatedGap
          ? `Right now your ${relatedGap.skillName} readiness is at ${relatedGap.currentScore}% (Target: ${relatedGap.targetScore}%). `
          : '') +
        `How would you like to start?\n` +
        `1. Ask "Where am I weak?" to review your exact skill gap.\n` +
        `2. Ask "Explain step by step" to master ${topic.title}.\n` +
        `3. Ask "Give me an example" or "Quiz me" to test yourself.`;
    } else if (
      q.includes('weak') ||
      q.includes('perfect') ||
      q.includes('analy') ||
      q.includes('gap') ||
      q.includes('score') ||
      q.includes('improve')
    ) {
      const gapLines = plan.skillGaps
        .map(
          (g, idx) =>
            `${idx + 1}. ${g.skillName} (${g.currentScore}% / ${g.targetScore}% target — ${g.priority} priority): ${g.evidenceSummary}`,
        )
        .join('\n');
      replyContent =
        `Here is your Skill Gap Analysis showing where to improve:\n\n${gapLines}\n\n` +
        `Recommended first step on ${topic.title}: ${topic.objectives[0] ?? topic.conceptSummary}`;
    } else if (q.includes('401') || q.includes('403') || q.includes('unauth')) {
      replyContent =
        `In ${topic.title}, here is the exact distinction:\n\n` +
        `• 401 Unauthorized: Identity could not be verified (missing, expired, or invalid JWT).\n` +
        `• 403 Forbidden: Identity IS verified, but the user's roles/authorities do not permit the action.\n\n` +
        `Interview tip: Explain that OncePerRequestFilter validates the token before UsernamePasswordAuthenticationFilter runs.`;
    } else if (q.includes('jwt') || q.includes('token') || q.includes('refresh') || q.includes('cookie')) {
      replyContent =
        `JWT & Refresh Token Security in ${topic.title}:\n\n` +
        `1. Keep access tokens short-lived (e.g. 15 min) and store refresh tokens in HttpOnly, Secure cookies so JavaScript cannot read them.\n` +
        `2. Rotate refresh tokens on each refresh and revoke the token family if reuse is detected.\n` +
        `3. Never put sensitive PII inside JWT claims because payloads are Base64-encoded, not encrypted.`;
    } else if (q.includes('exception') || q.includes('error') || q.includes('advice') || q.includes('500')) {
      replyContent =
        `Global Exception Handling in ${topic.title}:\n\n` +
        `• Use @RestControllerAdvice + @ExceptionHandler to map domain errors to a single consistent envelope (code, message, timestamp).\n` +
        `• Map validation failures (MethodArgumentNotValidException) to 400 and missing records to 404 — never leak raw stack traces or 500s to clients.`;
    } else if (q.includes('quiz') || q.includes('test')) {
      replyContent =
        `Quick Check on ${topic.title}:\n\n` +
        `Question: In ${topic.skillName}, why is "${topic.objectives[0] ?? topic.conceptSummary}" critical in production?\n\n` +
        `Reply with your 1-2 sentence explanation and I'll review it, or click the Practice tab above for multiple-choice questions!`;
    } else if (q.includes('example') || q.includes('code') || q.includes('star') || q.includes('interview')) {
      replyContent =
        `Practical Example for ${topic.title}:\n\n` +
        `• Situation/Problem: ${relatedGap?.evidenceSummary ?? topic.conceptSummary}\n` +
        `• What to implement/say: ${topic.objectives.join(' -> ')}\n` +
        `• Measurable Result: Explain the concrete outcome (fewer production errors, stronger auth checks, or faster response time).`;
    } else if (q.includes('explain') || q.includes('step') || q.includes('how') || q.includes('what') || q.includes('why')) {
      const steps = topic.objectives.map((obj, idx) => `${idx + 1}. ${obj}`).join('\n');
      replyContent =
        `Step-by-Step Breakdown of ${topic.title}:\n\n` +
        `${topic.conceptSummary}\n\n` +
        `Focus steps:\n${steps}\n\n` +
        `Would you like an example or a quick quiz question on any of these steps?`;
    } else {
      const nextObjective =
        topic.objectives[history.length % Math.max(topic.objectives.length, 1)] ??
        topic.conceptSummary;
      replyContent =
        `Good point on "${message.trim()}" (${topic.title}):\n\n` +
        `• Core Takeaway: ${nextObjective}\n` +
        `• Why it matters for your score: ${relatedGap ? `${relatedGap.skillName} is currently at ${relatedGap.currentScore}% (target ${relatedGap.targetScore}%).` : topic.conceptSummary}\n\n` +
        `You can ask "Where am I weak?", "Explain step by step", "Give me an example", or "Quiz me".`;
    }

    const userMsg: LearnChatMessage = {
      id: `u-${Date.now()}`,
      topicId,
      role: 'candidate',
      content: message,
      createdAt: new Date().toISOString(),
    };
    const aiMsg: LearnChatMessage = {
      id: `a-${Date.now() + 1}`,
      topicId,
      role: 'assistant',
      content: replyContent,
      createdAt: new Date().toISOString(),
      groundedSources: [topic.skillName, topic.title],
    };
    all[topicId] = [...history, userMsg, aiMsg];
    writeJson(STORAGE_KEYS.CHATS, all);
    return aiMsg;
  },

  getNote(topicId: string): TopicNote | null {
    const all = readJson<Record<string, TopicNote>>(STORAGE_KEYS.NOTES, {});
    return all[topicId] ?? null;
  },

  saveNote(topicId: string, content: string): TopicNote {
    const all = readJson<Record<string, TopicNote>>(STORAGE_KEYS.NOTES, {});
    const note: TopicNote = { topicId, content, updatedAt: new Date().toISOString() };
    all[topicId] = note;
    writeJson(STORAGE_KEYS.NOTES, all);
    return note;
  },

  getPracticeQuestions(topicId: string): PracticeQuestion[] {
    return PRACTICE_BANK[topicId] ?? PRACTICE_BANK['topic-spring-security'];
  },

  submitPracticeAnswer(questionId: string, selectedOptionIndex: number): PracticeSubmissionResult {
    const key = PRACTICE_ANSWERS[questionId] ?? {
      correctIndex: 0,
      explanation: 'Review the core concept summary and objectives for this topic.',
    };
    return {
      questionId,
      isCorrect: selectedOptionIndex === key.correctIndex,
      correctOptionIndex: key.correctIndex,
      explanation: key.explanation,
    };
  },

  startGrowSession(topicId: string): ProfessorSession {
    const plan = this.getPlan();
    const topic = plan.topics.find((t) => t.id === topicId) ?? plan.topics[0];
    const session: ProfessorSession = {
      sessionId: `grow-${Date.now()}`,
      topicId: topic.id,
      topicTitle: topic.title,
      skillName: topic.skillName,
      status: 'ACTIVE',
      turns: [
        {
          id: `prof-${Date.now()}`,
          role: 'professor',
          content:
            `Hello! I'm your AI Professor. Today we'll strengthen **${topic.title}** (${topic.skillName}). ` +
            `${topic.conceptSummary} To start, in your own words, how would you explain ${topic.objectives[0] ?? topic.title}?`,
          createdAt: new Date().toISOString(),
        },
      ],
    };
    const sessions = readJson<Record<string, ProfessorSession>>(STORAGE_KEYS.GROW_SESSIONS, {});
    sessions[session.sessionId] = session;
    writeJson(STORAGE_KEYS.GROW_SESSIONS, sessions);
    return session;
  },

  respondGrowSession(sessionId: string, answerText: string): ProfessorSession {
    const sessions = readJson<Record<string, ProfessorSession>>(STORAGE_KEYS.GROW_SESSIONS, {});
    const session = sessions[sessionId];
    if (!session) throw new Error('Grow session not found');

    const words = answerText.trim().split(/\s+/).filter(Boolean).length;
    const understandingLevel: UnderstandingLevel =
      words >= 18 ? 'STRONG' : words >= 8 ? 'DEVELOPING' : 'NEEDS_REVIEW';

    const candTurn = {
      id: `cand-${Date.now()}`,
      role: 'candidate' as const,
      content: answerText,
      createdAt: new Date().toISOString(),
    };

    const replyContent =
      understandingLevel === 'STRONG'
        ? `Well articulated! You covered the core reasoning clearly. Next, let's push one level deeper: what edge case or failure mode would you watch out for in production when implementing ${session.topicTitle}?`
        : understandingLevel === 'DEVELOPING'
          ? `Good start — you're on the right track! Let's sharpen one detail: make sure you explicitly mention how ${session.skillName} handles security or error boundaries. Can you add a concrete example?`
          : `No problem — let's break it down together. Focus on the main goal first: why do we need ${session.topicTitle} in a real application? Try explaining it with a simple flow.`;

    const profTurn = {
      id: `prof-${Date.now() + 1}`,
      role: 'professor' as const,
      content: replyContent,
      createdAt: new Date().toISOString(),
      understandingLevel,
      coachingTip:
        understandingLevel === 'STRONG'
          ? 'Strong clarity and technical depth.'
          : 'Try adding a concrete example and edge-case handling.',
    };

    session.turns = [...session.turns, candTurn, profTurn];
    sessions[sessionId] = session;
    writeJson(STORAGE_KEYS.GROW_SESSIONS, sessions);
    return session;
  },

  endGrowSession(sessionId: string): ProfessorSession {
    const sessions = readJson<Record<string, ProfessorSession>>(STORAGE_KEYS.GROW_SESSIONS, {});
    const session = sessions[sessionId];
    if (!session) throw new Error('Grow session not found');
    session.status = 'COMPLETED';
    session.masteryScore = Math.min(92, 68 + session.turns.length * 4);
    session.summary = `Completed interactive coaching on ${session.topicTitle}. Continue with a quick Practice Reassessment in Career to measure your score improvement.`;
    sessions[sessionId] = session;
    writeJson(STORAGE_KEYS.GROW_SESSIONS, sessions);
    return session;
  },

  getCareerReadiness(jobPrefix = 'INTERVIEW-TEST-003'): RoleReadinessProfile {
    const plan = this.getPlan(jobPrefix);
    const completedCount = plan.topics.filter((t) => t.status === 'COMPLETED').length;
    const reassessments = readJson<ReassessmentAttempt[]>(STORAGE_KEYS.REASSESSMENTS, []);
    const baselineScore = 54;
    const latestReassessment = reassessments[0];
    const bonusFromLearn = completedCount * 6;
    const bonusFromReassessment = latestReassessment
      ? Math.max(0, Math.round(latestReassessment.improvementDelta * 0.5))
      : 0;
    const currentReadinessScore = Math.min(96, baselineScore + bonusFromLearn + bonusFromReassessment);

    return {
      jobPrefix,
      jobTitle: plan.jobTitle ?? 'Software Engineer',
      baselineScore,
      currentReadinessScore,
      deltaScore: currentReadinessScore - baselineScore,
      planTier: 'FREE_PROMO',
      reassessmentHistory: reassessments,
      recommendedRoles: [
        {
          id: 'role-1',
          roleTitle: 'Java Backend Developer',
          readinessPercentage: currentReadinessScore,
          matchingSkills: ['Core Java', 'Spring Boot', 'SQL'],
          missingSkills: completedCount >= 2 ? [] : ['Spring Security & JWT'],
          recommendedAction:
            currentReadinessScore >= 75
              ? 'Ready to apply / request L2 re-evaluation'
              : 'Complete remaining High-priority Learn & Grow topics',
          isInternalMatch: true,
        },
        {
          id: 'role-2',
          roleTitle: 'Full-Stack Software Engineer',
          readinessPercentage: Math.max(50, currentReadinessScore - 5),
          matchingSkills: ['React', 'TypeScript', 'REST APIs'],
          missingSkills: ['System Design', 'API Error Resilience'],
          recommendedAction: 'Practice API exception handling in Learn Hub',
          isInternalMatch: true,
        },
      ],
    };
  },

  generateReassessment(): ReassessmentQuestion[] {
    return [
      {
        id: 'ra-1',
        skillName: 'Backend Security',
        prompt: 'In stateless JWT authentication, where should role/authority validation happen on every request?',
        options: [
          'In the React frontend router only',
          'Inside the backend SecurityFilterChain before reaching controller methods',
          'Only during initial user registration',
          'In browser localStorage',
        ],
        difficulty: 'STANDARD',
      },
      {
        id: 'ra-2',
        skillName: 'REST API Design',
        prompt: 'When an upstream AI service times out (503), what should a global exception handler return?',
        options: [
          'Raw Java stack trace with 200 OK',
          'Structured error code (AI_SERVICE_ERROR) with 503 status and safe user message',
          'Empty response body with 404',
          'Redirect to login page',
        ],
        difficulty: 'STANDARD',
      },
      {
        id: 'ra-3',
        skillName: 'Communication & Ownership',
        prompt: 'Which element makes a STAR behavioral answer strongest for senior reviewers?',
        options: [
          'Spending 80% of the time on company history',
          'Concrete individual Actions paired with quantified Results',
          'Avoiding mention of any challenges faced',
          'Speaking as fast as possible',
        ],
        difficulty: 'FOUNDATIONAL',
      },
    ];
  },

  submitReassessment(answers: Record<string, number>): ReassessmentAttempt {
    const key: Record<string, number> = { 'ra-1': 1, 'ra-2': 1, 'ra-3': 1 };
    const total = Object.keys(key).length;
    let correct = 0;
    for (const qId of Object.keys(key)) {
      if (answers[qId] === key[qId]) correct += 1;
    }
    const reassessmentScore = Math.round((correct / total) * 100);
    const baselineScore = 54;
    const attempt: ReassessmentAttempt = {
      id: `reassess-${Date.now()}`,
      skillName: 'Combined L1/L2/L3 Target Skills',
      baselineScore,
      reassessmentScore,
      improvementDelta: reassessmentScore - baselineScore,
      attemptedAt: new Date().toISOString(),
      summary: `Scored ${correct}/${total} (${reassessmentScore}%) vs. baseline ${baselineScore}%. Evidence shows skill progress; does not guarantee hiring.`,
    };
    const prev = readJson<ReassessmentAttempt[]>(STORAGE_KEYS.REASSESSMENTS, []);
    writeJson(STORAGE_KEYS.REASSESSMENTS, [attempt, ...prev]);
    return attempt;
  },
};
