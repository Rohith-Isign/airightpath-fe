import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Loader2,
  ClipboardList,
  Send,
  Sparkles,
  Library,
  Upload,
  Eye,
  Download,
  FileText,
  X,
  FileCog,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { BackLink } from '@/components/ui/BackLink';
import { QuestionBankPicker } from '@/components/admin/QuestionBankPicker';
import { ReusePromptDialog } from '@/components/admin/ReusePromptDialog';
import { QuestionPaperExportDialog } from '@/components/admin/QuestionPaperExportDialog';
import { ExamDurationFields } from '@/components/admin/ExamDurationFields';
import { PassMarkField } from '@/components/admin/PassMarkField';
import { DEFAULT_PASS_PERCENTAGE } from '@/utils/result.utils';
import { DateTimeInput } from '@/components/ui/DateTimeInput';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { jobService } from '@/services/job.service';
import { jobApplicationService } from '@/services/job-application.service';
import { assessmentService } from '@/services/assessment.service';
import { promptService } from '@/services/prompt.service';
import { ROUTES } from '@/config/routes';
import { nowDateTimeLocal, isPast } from '@/utils/datetime.utils';
import { usePersistentState } from '@/hooks/usePersistentState';
import { useNow } from '@/hooks/useNow';
import { parseQuestionPaper } from '@/utils/question-paper.utils';
import {
  clampMinutesPerQuestion,
  defaultMinutesPerQuestion,
  effectiveQuestionCount,
} from '@/utils/exam-duration.utils';
import { MESSAGES } from '@/config/messages';
import { APP_CONFIG } from '@/config/app.config';
import type { JobPostDTO, JobApplicationDTO, JobApplicationStatus } from '@/types/job.types';

/**
 * Who may be assigned an exam.
 *
 * RECONFIRMED is the first round of the full pipeline. EXAM_SENT and
 * EXAM_COMPLETED are here because an exam round is not always one assignment: a
 * job may set aptitude first and add coding once it is sat, and listing only
 * RECONFIRMED made that impossible — the candidate left this screen the moment
 * their first paper was assigned, so their coding exam could never be created
 * and never appeared on their assessments list.
 *
 * APPLIED and SHORTLISTED are the direct route. A recruiter who already wants a
 * candidate examined can send the paper without walking them through the ack and
 * reconfirmation round-trip; the backend shortlists an applicant as part of the
 * assignment, so they still pass through SHORTLISTED on the way to EXAM_SENT.
 */
const ASSIGNABLE_STATUSES = new Set<JobApplicationStatus>([
  'APPLIED',
  'SHORTLISTED',
  'RECONFIRMED',
  'EXAM_SENT',
  'EXAM_COMPLETED',
]);

/** Marks a candidate who already has at least one exam for this job. */
function hasExamAlready(status: JobApplicationStatus): boolean {
  return status === 'EXAM_SENT' || status === 'EXAM_COMPLETED';
}

interface FileState {
  file: File | null;
  source: 'ai' | 'upload' | 'bank' | null;
}

/**
 * Every serialisable field on this form is persisted (see the `assign:` keys
 * below), so leaving for another module and coming back no longer wipes the
 * half-filled form. Keys are namespaced and sessionStorage-backed: per tab, and
 * gone when the tab closes.
 */
const KEY = 'assign:';

/**
 * The two question papers, held outside React.
 *
 * A File cannot go into sessionStorage, and an AI-generated paper costs a long
 * backend call — losing it was the expensive half of the bug. This cache
 * outlives the component, which is the thing that unmounts when the admin
 * visits another module, without pretending to outlive the tab. A real reload
 * still drops it, which is what the unload guard further down warns about.
 */
/**
 * Which AI generations are running, kept outside the component.
 *
 * Generating a paper is a minutes-long request, and an admin reasonably wanders off
 * to another screen while it runs. The result used to be written into the
 * component's own state — gone with the component — so the success toast appeared on
 * some other page and the questions were nowhere when they came back, with no sign
 * that anything had been generated or was still being generated. Now the result goes
 * into the same module-level cache the attached papers use, and the running state
 * lives here, so a screen that is opened mid-generation shows it and one opened
 * after shows the paper.
 */
const generation = { aptitude: false, coding: false, codingExpert: false };
const generationListeners = new Set<() => void>();
function notifyGeneration() {
  generationListeners.forEach((listener) => listener());
}

const paperCache: { aptitude: FileState; coding: FileState; codingExpert: FileState } = {
  aptitude: { file: null, source: null },
  coding: { file: null, source: null },
  codingExpert: { file: null, source: null },
};

/** Wipe the retained form after a successful assign, so the next one starts clean. */
function clearPaperCache(): void {
  paperCache.aptitude = { file: null, source: null };
  paperCache.coding = { file: null, source: null };
  paperCache.codingExpert = { file: null, source: null };
}

/**
 * Questions in a paper, or null when the file isn't readable as one.
 *
 * Generated papers are JSON and count exactly; a PDF or Word upload doesn't,
 * and the admin types the number instead. Either way this only drives the total
 * shown on screen — the candidate's clock is recomputed from the real paper
 * when the exam opens, so a wrong guess here cannot shorten anyone's exam.
 */
async function countQuestionsInPaper(file: File): Promise<number | null> {
  try {
    const paper = parseQuestionPaper(await file.text());
    return paper.kind === 'raw' ? null : paper.items.length;
  } catch {
    return null;
  }
}

/**
 * Adds the timing config for one assessment type to the assign payload.
 *
 * `minutesPerQuestion` is the authoritative field — it is what the exam clock is
 * built from. The count and the total go along as `estimated*` so nobody
 * downstream mistakes an admin's typed guess for a duration the exam must obey.
 */
function appendTiming(
  form: FormData,
  prefix: 'aptitude' | 'coding' | 'codingExpert',
  minutesPerQuestion: number,
  detectedCount: number | null,
  manualCount: string
): void {
  const minutes = clampMinutesPerQuestion(minutesPerQuestion);
  form.append(`${prefix}MinutesPerQuestion`, String(minutes));

  const count = effectiveQuestionCount(detectedCount, manualCount);
  if (count) {
    form.append(`${prefix}QuestionCount`, String(count));
    form.append(`${prefix}EstimatedDurationMinutes`, String(count * minutes));
  }
}

/**
 * The typed pass mark as a whole number, or the default when the field is blank
 * or nonsense. Bounds are 1-100: a paper nobody can fail is not a pass mark.
 */
function parsePassMark(raw: string): number {
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value <= 0 || value > 100) return DEFAULT_PASS_PERCENTAGE;
  return value;
}

export function AssignAssessmentPage() {
  const { showToast } = useToast();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  // Candidates to pre-select once they load (passed from the Candidate page).
  const pendingEmailsRef = useRef<string[] | null>(null);
  const pendingPreselectTypeRef = useRef<'CODING_EXPERT' | null>(null);
  const preselectAppliedRef = useRef(false);
  // False until the job-change effect has run once, so its first (mount) pass
  // can be told apart from an actual change of job.
  const mountedPrefixRef = useRef(false);

  const [jobs, setJobs] = useState<JobPostDTO[]>([]);
  const [selectedPrefix, setSelectedPrefix] = usePersistentState(`${KEY}jobPrefix`, '');
  const [candidates, setCandidates] = useState<JobApplicationDTO[]>([]);
  // Persisted as an array — a Set does not survive JSON. The Set is what the
  // rest of the screen reads, and it is derived rather than mirrored so the two
  // can never drift apart.
  const [selectedEmailList, setSelectedEmailList] = usePersistentState<string[]>(
    `${KEY}selectedEmails`,
    []
  );
  const selectedEmails = useMemo(() => new Set(selectedEmailList), [selectedEmailList]);
  const [startTime, setStartTime] = usePersistentState(`${KEY}startTime`, '');
  const [deadline, setDeadline] = usePersistentState(`${KEY}deadline`, '');
  /**
   * Whether the exam opens the moment it is assigned, or at a time the admin picks.
   *
   * "Start now" is the default and has no time to get wrong. A start time picked a minute ahead used to be in the
   * past by the time the rest of the form was filled in, and the assignment was refused for a time the admin had
   * chosen correctly when they chose it.
   */
  const [startMode, setStartMode] = usePersistentState<'now' | 'later'>(`${KEY}startMode`, 'now');
  // Ticks, so the floor of the pickers and the errors follow the clock while the form sits open.
  const now = useNow(15_000);
  const minDateTime = useMemo(() => nowDateTimeLocal(), [now]);
  /** A picked start that passed this recently is treated as "now", not as a mistake. */
  const START_GRACE_MS = 2 * 60_000;

  // Shown against the fields themselves rather than only as a toast on submit,
  // so an impossible window is visible while it is being chosen. `min` on the
  // input does not cover a typed value, nor one that expires while the form is
  // open — the submit guards still run, these just surface the same rules early.
  const startInPast =
    startMode === 'later' && !!startTime && new Date(startTime).getTime() < now.getTime() - START_GRACE_MS;
  const windowStart = startMode === 'now' ? minDateTime : startTime;
  const deadlineInvalid =
    !!deadline &&
    (isPast(deadline) || (!!windowStart && new Date(deadline).getTime() <= new Date(windowStart).getTime()));

  // Checkbox state for assessment types
  const [aptitudeChecked, setAptitudeChecked] = usePersistentState(`${KEY}aptitudeChecked`, false);
  const [codingChecked, setCodingChecked] = usePersistentState(`${KEY}codingChecked`, false);
  const [codingExpertChecked, setCodingExpertChecked] = usePersistentState(
    `${KEY}codingExpertChecked`,
    false
  );

  // File state for each type, seeded from whatever survived the last visit.
  const [aptitudeFile, setAptitudeFile] = useState<FileState>(() => paperCache.aptitude);
  const [codingFile, setCodingFile] = useState<FileState>(() => paperCache.coding);
  const [codingExpertFile, setCodingExpertFile] = useState<FileState>(
    () => paperCache.codingExpert
  );

  useEffect(() => {
    paperCache.aptitude = aptitudeFile;
  }, [aptitudeFile]);

  useEffect(() => {
    paperCache.coding = codingFile;
  }, [codingFile]);

  useEffect(() => {
    paperCache.codingExpert = codingExpertFile;
  }, [codingExpertFile]);

  /**
   * A reload is the one exit this screen cannot cover on its own: the fields
   * come back from sessionStorage, the attached paper cannot, and regenerating
   * one is a minutes-long AI call. So warn — but only when there is a paper to
   * lose. An unconditional guard on a form this long would nag on every
   * refresh, and people stop reading a prompt that always fires.
   */
  const hasAttachedPaper = !!aptitudeFile.file || !!codingFile.file || !!codingExpertFile.file;

  useEffect(() => {
    if (!hasAttachedPaper) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Browsers show their own wording and ignore this string, but setting it
      // is still what makes the prompt appear at all.
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasAttachedPaper]);

  // Per-question time, and the question counts used to show the resulting total.
  const [aptitudeMinutes, setAptitudeMinutes] = usePersistentState(
    `${KEY}aptitudeMinutes`,
    defaultMinutesPerQuestion('APTITUDE')
  );
  const [codingMinutes, setCodingMinutes] = usePersistentState(
    `${KEY}codingMinutes`,
    defaultMinutesPerQuestion('CODING')
  );
  const [codingExpertMinutes, setCodingExpertMinutes] = usePersistentState(
    `${KEY}codingExpertMinutes`,
    defaultMinutesPerQuestion('CODING_EXPERT')
  );
  // Held as strings so the field can be emptied while typing; validated on submit.
  const [aptitudePassMark, setAptitudePassMark] = usePersistentState(
    `${KEY}aptitudePassMark`,
    String(DEFAULT_PASS_PERCENTAGE)
  );
  const [codingPassMark, setCodingPassMark] = usePersistentState(
    `${KEY}codingPassMark`,
    String(DEFAULT_PASS_PERCENTAGE)
  );
  const [codingExpertPassMark, setCodingExpertPassMark] = usePersistentState(
    `${KEY}codingExpertPassMark`,
    String(DEFAULT_PASS_PERCENTAGE)
  );
  // Derived from the paper itself, so they come back with the cached file.
  const [aptitudeCount, setAptitudeCount] = useState<number | null>(null);
  const [codingCount, setCodingCount] = useState<number | null>(null);
  const [codingExpertCount, setCodingExpertCount] = useState<number | null>(null);
  const [aptitudeCountManual, setAptitudeCountManual] = usePersistentState(
    `${KEY}aptitudeCountManual`,
    ''
  );
  const [codingCountManual, setCodingCountManual] = usePersistentState(
    `${KEY}codingCountManual`,
    ''
  );
  const [codingExpertCountManual, setCodingExpertCountManual] = usePersistentState(
    `${KEY}codingExpertCountManual`,
    '1'
  );
  /** Paper being exported, with the heading its document should carry. */
  const [exporting, setExporting] = useState<{ file: File; title: string } | null>(null);

  // Loading states
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  // Which paper is being built from the question bank, if either.
  const [reusePrompts, setReusePrompts] = useState(false);
  const [bankPicker, setBankPicker] = useState<'APTITUDE' | 'CODING' | 'CODING_EXPERT' | null>(null);
  const [generatingAptitude, setGeneratingAptitude] = useState(generation.aptitude);
  const [generatingCoding, setGeneratingCoding] = useState(generation.coding);
  const [generatingCodingExpert, setGeneratingCodingExpert] = useState(generation.codingExpert);

  // Follow generations that start, finish, or finished while this screen was closed.
  useEffect(() => {
    const sync = () => {
      setGeneratingAptitude(generation.aptitude);
      setGeneratingCoding(generation.coding);
      setGeneratingCodingExpert(generation.codingExpert);
      setAptitudeFile(paperCache.aptitude);
      setCodingFile(paperCache.coding);
      setCodingExpertFile(paperCache.codingExpert);
    };
    generationListeners.add(sync);
    sync();
    return () => {
      generationListeners.delete(sync);
    };
  }, []);
  const [submitting, setSubmitting] = useState(false);

  // Prompt types already configured for the selected job (to label Edit vs Create).
  const [configuredPromptTypes, setConfiguredPromptTypes] = useState<Set<string>>(new Set());

  // File input refs
  const aptitudeInputRef = useRef<HTMLInputElement>(null);
  const codingInputRef = useRef<HTMLInputElement>(null);
  const codingExpertInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchJobs();
  }, []);

  // Pre-fill the job + candidates when navigated here from the Candidate page.
  useEffect(() => {
    if (preselectAppliedRef.current) return;
    const navState = location.state as {
      jobPrefix?: string;
      emails?: string[];
      preselectType?: 'CODING_EXPERT';
    } | null;
    if (navState?.jobPrefix) {
      preselectAppliedRef.current = true;
      pendingEmailsRef.current = navState.emails ?? null;
      pendingPreselectTypeRef.current = navState.preselectType ?? null;
      setSelectedPrefix(navState.jobPrefix);
      if (navState.preselectType === 'CODING_EXPERT') {
        setAptitudeChecked(false);
        setCodingChecked(false);
        setCodingExpertChecked(true);
      }
    }
  }, [location.state, setSelectedPrefix, setAptitudeChecked, setCodingChecked, setCodingExpertChecked]);

  useEffect(() => {
    if (selectedPrefix) {
      fetchCandidates();
    } else {
      setCandidates([]);
    }
    // Only on a real job change. On mount this effect also runs, and clearing
    // there would throw away the very selection that was just restored from the
    // last visit — the bug this screen is being fixed for.
    if (mountedPrefixRef.current) {
      // Everything on this form belongs to the job it was filled in for: the papers were written for that job's
      // questions, the window for its candidates. Carrying any of it to another job put the old job's values on a
      // different job's assignment, so a change of job starts the form clean.
      setSelectedEmailList([]);
      setStartMode('now');
      setStartTime('');
      setDeadline('');
      setAptitudeChecked(false);
      setCodingChecked(false);
      setCodingExpertChecked(pendingPreselectTypeRef.current === 'CODING_EXPERT');
      pendingPreselectTypeRef.current = null;
      clearPaperCache();
      setAptitudeFile({ file: null, source: null });
      setCodingFile({ file: null, source: null });
      setCodingExpertFile({ file: null, source: null });
      setAptitudeMinutes(defaultMinutesPerQuestion('APTITUDE'));
      setCodingMinutes(defaultMinutesPerQuestion('CODING'));
      setCodingExpertMinutes(defaultMinutesPerQuestion('CODING_EXPERT'));
      setAptitudePassMark(String(DEFAULT_PASS_PERCENTAGE));
      setCodingPassMark(String(DEFAULT_PASS_PERCENTAGE));
      setCodingExpertPassMark(String(DEFAULT_PASS_PERCENTAGE));
      setAptitudeCountManual('');
      setCodingCountManual('');
      setCodingExpertCountManual('1');
    }
    mountedPrefixRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPrefix]);

  /**
   * Prompt types configured for a job, upper-cased.
   *
   * Throws if the read fails, so each caller can decide what a failure means —
   * the label below treats it as "none", while the generate guard treats it as
   * "don't block". Collapsing those into one silent empty set would make a
   * network blip look like a missing prompt.
   */
  const fetchPromptTypes = useCallback(async (prefix: string): Promise<Set<string>> => {
    const res = await promptService.getByJob(prefix, { silent: true });
    // Tolerate both a raw array and an { data: [...] } envelope; normalize case.
    const body = res.data as unknown;
    let list: Array<{ promptType?: string }> = [];
    if (Array.isArray(body)) {
      list = body;
    } else if (Array.isArray((body as { data?: unknown })?.data)) {
      list = (body as { data: Array<{ promptType?: string }> }).data;
    }
    return new Set(list.map((p) => String(p.promptType ?? '').toUpperCase()).filter(Boolean));
  }, []);

  // Track which prompts this job already has, to label the button Edit vs Create.
  const refreshConfiguredPrompts = useCallback(
    async (prefix: string) => {
      if (!prefix) {
        setConfiguredPromptTypes(new Set());
        return;
      }
      try {
        setConfiguredPromptTypes(await fetchPromptTypes(prefix));
      } catch {
        setConfiguredPromptTypes(new Set());
      }
    },
    [fetchPromptTypes]
  );

  useEffect(() => {
    refreshConfiguredPrompts(selectedPrefix);
  }, [selectedPrefix, refreshConfiguredPrompts]);

  // Re-check when returning to this tab (e.g. after configuring on the Prompts screen).
  useEffect(() => {
    const onFocus = () => refreshConfiguredPrompts(selectedPrefix);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [selectedPrefix, refreshConfiguredPrompts]);

  // Go to the Prompts screen (with this job selected) to reuse/create/edit a prompt.
  function goToPromptScreen(tab?: string) {
    if (!selectedPrefix) {
      showToast(MESSAGES.admin.common.selectJobFirst, 'warning');
      return;
    }
    navigate(ROUTES.ADMIN.PROMPTS, {
      state: {
        jobPrefix: selectedPrefix,
        ...(tab ? { tab } : {}),
        // Hand the context back so returning restores the job and selection.
        from: {
          label: 'Assign Assessment',
          path: ROUTES.ADMIN.ASSESSMENTS_ASSIGN,
          state: { jobPrefix: selectedPrefix, emails: Array.from(selectedEmails) },
        },
      },
    });
  }

  // Apply the pending pre-selection once the candidate list has loaded.
  useEffect(() => {
    if (!pendingEmailsRef.current || candidates.length === 0) return;
    const wanted = new Set(pendingEmailsRef.current);
    const toSelect = new Set<string>();
    candidates.forEach((c) => {
      if (wanted.has(c.email) || (c.userEmail && wanted.has(c.userEmail))) {
        toSelect.add(c.email);
      }
    });
    if (toSelect.size > 0) setSelectedEmailList(Array.from(toSelect));
    pendingEmailsRef.current = null;
  }, [candidates, setSelectedEmailList]);

  // Clear file when checkbox unchecked
  useEffect(() => {
    if (!aptitudeChecked) setAptitudeFile({ file: null, source: null });
  }, [aptitudeChecked]);

  useEffect(() => {
    if (!codingChecked) setCodingFile({ file: null, source: null });
  }, [codingChecked]);

  useEffect(() => {
    if (!codingExpertChecked) setCodingExpertFile({ file: null, source: null });
  }, [codingExpertChecked]);

  // Count each paper as it arrives so the admin sees the total exam time change
  // with the paper rather than having to work it out.
  useEffect(() => {
    const file = aptitudeFile.file;
    if (!file) {
      setAptitudeCount(null);
      return;
    }
    let cancelled = false;
    countQuestionsInPaper(file).then((count) => {
      if (!cancelled) setAptitudeCount(count);
    });
    return () => {
      cancelled = true;
    };
  }, [aptitudeFile.file]);

  useEffect(() => {
    const file = codingFile.file;
    if (!file) {
      setCodingCount(null);
      return;
    }
    let cancelled = false;
    countQuestionsInPaper(file).then((count) => {
      if (!cancelled) setCodingCount(count);
    });
    return () => {
      cancelled = true;
    };
  }, [codingFile.file]);

  useEffect(() => {
    const file = codingExpertFile.file;
    if (!file) {
      setCodingExpertCount(null);
      return;
    }
    let cancelled = false;
    countQuestionsInPaper(file).then((count) => {
      if (!cancelled) setCodingExpertCount(count);
    });
    return () => {
      cancelled = true;
    };
  }, [codingExpertFile.file]);

  async function fetchJobs() {
    setLoadingJobs(true);
    try {
      const res = await jobService.getAllJobs();
      setJobs(res.data ?? []);
    } catch {
      // Error toast auto-handled by interceptor
    } finally {
      setLoadingJobs(false);
    }
  }

  async function fetchCandidates() {
    if (!selectedPrefix) return;
    setLoadingCandidates(true);
    try {
      const res = await jobApplicationService.getByPrefix(selectedPrefix);
      const eligible = (res.data ?? []).filter((c) => ASSIGNABLE_STATUSES.has(c.status));
      setCandidates(eligible);
      // A selection restored from an earlier visit can name someone who has
      // since been assigned and dropped off this list. They would be invisible
      // on screen and still go out in the payload, so keep only who the fresh
      // list still offers.
      const offered = new Set(eligible.map((c) => c.email));
      setSelectedEmailList((prev) => prev.filter((email) => offered.has(email)));
    } catch {
      // Error toast auto-handled by interceptor
    } finally {
      setLoadingCandidates(false);
    }
  }

  function toggleEmail(email: string) {
    setSelectedEmailList((prev) =>
      prev.includes(email) ? prev.filter((e) => e !== email) : [...prev, email]
    );
  }

  function toggleAll() {
    if (selectedEmails.size === candidates.length) {
      setSelectedEmailList([]);
    } else {
      setSelectedEmailList(candidates.map((c) => c.email));
    }
  }

  async function handleGenerateAptitude() {
    if (!selectedPrefix) {
      showToast(MESSAGES.admin.common.selectJobFirst, 'warning');
      return;
    }
    if (generation.aptitude) return;
    generation.aptitude = true;
    notifyGeneration();
    try {
      // No check for a saved prompt first: a job with none runs on the built-in default, as the server does, so
      // blocking here on "no prompt" stopped a generation that would have worked.
      const res = await assessmentService.generateQuestions(selectedPrefix);
      const json = JSON.stringify(res.data, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const file = new File([blob], `${selectedPrefix}_aptitude_questions.json`, {
        type: 'application/json',
      });
      // Into the cache, not only this component's state: the admin may have left.
      paperCache.aptitude = { file, source: 'ai' };
      showToast(MESSAGES.admin.assign.aptitudeGenerated, 'success');
    } catch {
      // Error toast auto-handled by interceptor. A job without its own prompt uses the built-in default;
      // "Customise Prompt" opens the Prompts screen to give the job its own.
    } finally {
      generation.aptitude = false;
      notifyGeneration();
    }
  }

  async function handleGenerateCoding() {
    if (!selectedPrefix) {
      showToast(MESSAGES.admin.common.selectJobFirst, 'warning');
      return;
    }
    if (generation.coding) return;
    generation.coding = true;
    notifyGeneration();
    try {
      const res = await assessmentService.generateCodingQuestions(selectedPrefix);
      const json = JSON.stringify(res.data, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const file = new File([blob], `${selectedPrefix}_coding_questions.json`, {
        type: 'application/json',
      });
      paperCache.coding = { file, source: 'ai' };
      showToast(MESSAGES.admin.assign.codingGenerated, 'success');
    } catch {
      // Error toast auto-handled by interceptor.
    } finally {
      generation.coding = false;
      notifyGeneration();
    }
  }

  async function handleGenerateCodingExpert() {
    if (!selectedPrefix) {
      showToast(MESSAGES.admin.common.selectJobFirst, 'warning');
      return;
    }
    if (generation.codingExpert) return;
    generation.codingExpert = true;
    notifyGeneration();
    try {
      const res = await assessmentService.generateExpertCodingQuestions(selectedPrefix);
      const list = Array.isArray(res.data) ? res.data.slice(0, 1) : res.data;
      const json = JSON.stringify(list, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const file = new File([blob], `${selectedPrefix}_coding_expert_questions.json`, {
        type: 'application/json',
      });
      paperCache.codingExpert = { file, source: 'ai' };
      showToast(MESSAGES.admin.assign.codingExpertGenerated, 'success');
    } catch {
      // Error toast auto-handled by interceptor.
    } finally {
      generation.codingExpert = false;
      notifyGeneration();
    }
  }

  function handleFileUpload(
    type: 'aptitude' | 'coding' | 'codingExpert',
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (type === 'aptitude') {
      setAptitudeFile({ file, source: 'upload' });
    } else if (type === 'coding') {
      setCodingFile({ file, source: 'upload' });
    } else {
      setCodingExpertFile({ file, source: 'upload' });
    }
    // Reset input so same file can be re-selected
    e.target.value = '';
  }

  function clearFile(type: 'aptitude' | 'coding' | 'codingExpert') {
    if (type === 'aptitude') {
      setAptitudeFile({ file: null, source: null });
    } else if (type === 'coding') {
      setCodingFile({ file: null, source: null });
    } else {
      setCodingExpertFile({ file: null, source: null });
    }
  }

  function viewFile(file: File) {
    const url = URL.createObjectURL(file);
    window.open(url, '_blank');
  }

  async function handleSubmit() {
    if (!selectedPrefix) {
      showToast(MESSAGES.admin.common.selectJob, 'warning');
      return;
    }
    if (!aptitudeChecked && !codingChecked && !codingExpertChecked) {
      showToast(MESSAGES.admin.assign.selectAssessmentType, 'warning');
      return;
    }
    if (aptitudeChecked && !aptitudeFile.file) {
      showToast(MESSAGES.admin.assign.aptitudePaperRequired, 'warning');
      return;
    }
    if (codingChecked && !codingFile.file) {
      showToast(MESSAGES.admin.assign.codingPaperRequired, 'warning');
      return;
    }
    if (codingExpertChecked && !codingExpertFile.file) {
      showToast(MESSAGES.admin.assign.codingExpertPaperRequired, 'warning');
      return;
    }
    if (codingExpertChecked && codingExpertCount !== null && codingExpertCount !== 1) {
      showToast(MESSAGES.admin.assign.codingExpertSingleQuestion, 'warning');
      return;
    }
    if (selectedEmails.size === 0) {
      showToast(MESSAGES.admin.common.selectCandidate, 'warning');
      return;
    }
    // Catch a mistyped allowance here rather than silently clamping it — the
    // number decides how long every candidate gets.
    const minPerQ = APP_CONFIG.EXAM_MIN_MINUTES_PER_QUESTION;
    const maxPerQ = APP_CONFIG.EXAM_MAX_MINUTES_PER_QUESTION;
    const outOfRange = (minutes: number) => minutes < minPerQ || minutes > maxPerQ;
    if (
      (aptitudeChecked && outOfRange(aptitudeMinutes)) ||
      (codingChecked && outOfRange(codingMinutes)) ||
      (codingExpertChecked && outOfRange(codingExpertMinutes))
    ) {
      showToast(MESSAGES.admin.assign.minutesPerQuestionInvalid(minPerQ, maxPerQ), 'warning');
      return;
    }
    if (startMode === 'later' && !startTime) {
      showToast(MESSAGES.admin.assign.startTimeRequired, 'warning');
      return;
    }
    if (!deadline) {
      showToast(MESSAGES.admin.assign.deadlineRequired, 'warning');
      return;
    }
    // Reject past date/time and an out-of-order window before saving.
    const nowMs = Date.now();
    // "Start now" opens at the moment of assigning. A picked start that has only just passed counts as now too;
    // a start that is well in the past is a mistake, and is said so.
    let start = startMode === 'now' ? nowDateTimeLocal() : startTime;
    if (startMode === 'later' && new Date(startTime).getTime() < nowMs) {
      if (new Date(startTime).getTime() < nowMs - START_GRACE_MS) {
        showToast(MESSAGES.admin.assign.startInPast, 'warning');
        return;
      }
      start = nowDateTimeLocal();
    }
    if (new Date(deadline).getTime() < nowMs) {
      showToast(MESSAGES.admin.assign.deadlineInPast, 'warning');
      return;
    }
    if (new Date(deadline).getTime() <= new Date(start).getTime()) {
      showToast(MESSAGES.admin.assign.deadlineBeforeStart, 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('candidateEmails', Array.from(selectedEmails).join(','));
      formData.append('startTime', start);
      formData.append('deadline', deadline);
      formData.append('uploadedBy', user?.email ?? '');
      formData.append('jobPrefix', selectedPrefix);

      if (aptitudeChecked && aptitudeFile.file) {
        formData.append('aptitudeQuestionPaper', aptitudeFile.file);
        appendTiming(formData, 'aptitude', aptitudeMinutes, aptitudeCount, aptitudeCountManual);
        formData.append('aptitudePassPercentage', String(parsePassMark(aptitudePassMark)));
      }
      if (codingChecked && codingFile.file) {
        formData.append('codingQuestionPaper', codingFile.file);
        appendTiming(formData, 'coding', codingMinutes, codingCount, codingCountManual);
        formData.append('codingPassPercentage', String(parsePassMark(codingPassMark)));
      }
      if (codingExpertChecked && codingExpertFile.file) {
        formData.append('codingExpertQuestionPaper', codingExpertFile.file);
        appendTiming(
          formData,
          'codingExpert',
          codingExpertMinutes,
          codingExpertCount,
          codingExpertCountManual
        );
        formData.append(
          'codingExpertPassPercentage',
          String(parsePassMark(codingExpertPassMark))
        );
      }

      const res = await assessmentService.assignMultipart(formData);
      // A candidate who already holds this paper, unsubmitted, is not sent a second invitation; say so rather than
      // reporting a plain success.
      const report = res.data as unknown as { assignedCount?: number; skippedCount?: number; message?: string };
      if (report?.skippedCount) {
        showToast(
          report.assignedCount
            ? `${report.assignedCount} assigned. ${report.skippedCount} skipped: already assigned and not yet submitted.`
            : (report.message ?? 'Already assigned and not yet submitted.'),
          'warning',
        );
      } else {
        showToast(MESSAGES.admin.assign.assigned, 'success');
      }

      // Reset form — including everything retained for the trip to another
      // module, so the next assign does not open pre-filled with the last one.
      clearPaperCache();
      setSelectedEmailList([]);
      setStartMode('now');
      setStartTime('');
      setDeadline('');
      setAptitudeChecked(false);
      setCodingChecked(false);
      setCodingExpertChecked(false);
      setAptitudeFile({ file: null, source: null });
      setCodingFile({ file: null, source: null });
      setCodingExpertFile({ file: null, source: null });
      setAptitudeMinutes(defaultMinutesPerQuestion('APTITUDE'));
      setCodingMinutes(defaultMinutesPerQuestion('CODING'));
      setCodingExpertMinutes(defaultMinutesPerQuestion('CODING_EXPERT'));
      setAptitudePassMark(String(DEFAULT_PASS_PERCENTAGE));
      setCodingPassMark(String(DEFAULT_PASS_PERCENTAGE));
      setCodingExpertPassMark(String(DEFAULT_PASS_PERCENTAGE));
      setAptitudeCountManual('');
      setCodingCountManual('');
      setCodingExpertCountManual('1');

      // Refresh candidate list so assigned candidates (now EXAM_SENT) disappear
      if (selectedPrefix) fetchCandidates();
    } catch {
      // Error toast auto-handled by interceptor
    } finally {
      setSubmitting(false);
    }
  }

  const jobOptions = [
    { value: '', label: 'Select a job' },
    ...jobs.map((j) => ({ value: j.jobPrefix, label: `${j.jobTitle} (${j.jobPrefix})` })),
  ];

  const acceptedFileTypes = '.pdf,.doc,.docx,.xlsx,.json';

  if (loadingJobs) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 size={36} className="animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Shown only when another screen sent us here */}
      <BackLink />

      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">Assign Assessment</h1>
        <p className="text-[var(--textSecondary)] mt-1">
          Select a job, choose candidates, and assign an assessment
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ClipboardList size={20} className="text-[var(--primary)]" />
            <CardTitle>Assessment Details</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            {/* Job Selector */}
            <Select
              label="Job"
              options={jobOptions}
              searchable
              searchPlaceholder="Search by job title or prefix..."
              value={selectedPrefix}
              onChange={(e) => setSelectedPrefix(e.target.value)}
            />

            {/* Assessment Type Checkboxes */}
            <div>
              <label className="block text-sm font-medium text-[var(--text)] mb-3">
                Assessment Type
              </label>
              <div className="flex flex-wrap gap-6">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aptitudeChecked}
                    onChange={(e) => setAptitudeChecked(e.target.checked)}
                    className="w-4 h-4 rounded border-[var(--inputBorder)] text-[var(--primary)] focus:ring-[var(--inputFocus)]"
                  />
                  <span className="text-sm text-[var(--text)]">Aptitude</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={codingChecked}
                    onChange={(e) => setCodingChecked(e.target.checked)}
                    className="w-4 h-4 rounded border-[var(--inputBorder)] text-[var(--primary)] focus:ring-[var(--inputFocus)]"
                  />
                  <span className="text-sm text-[var(--text)]">Coding</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={codingExpertChecked}
                    onChange={(e) => setCodingExpertChecked(e.target.checked)}
                    className="w-4 h-4 rounded border-[var(--inputBorder)] text-[var(--primary)] focus:ring-[var(--inputFocus)]"
                  />
                  <span className="text-sm text-[var(--text)]">Expert DSA Coding (1 Question)</span>
                </label>
              </div>
            </div>

            {/* Aptitude Section */}
            {aptitudeChecked && (
              <div className="border border-[var(--border)] rounded-lg p-4 space-y-3">
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  Aptitude Question Paper
                </h3>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleGenerateAptitude}
                      isLoading={generatingAptitude}
                      leftIcon={!generatingAptitude ? <Sparkles size={14} /> : undefined}
                      disabled={submitting}
                    >
                      Generate via AI
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => (selectedPrefix ? setBankPicker('APTITUDE') : showToast(MESSAGES.admin.common.selectJobFirst, 'warning'))}
                      leftIcon={<Library size={14} />}
                      disabled={submitting || generatingAptitude}
                      title="Pick questions that already exist — no waiting for the AI"
                    >
                      Choose from Question Bank
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => (selectedPrefix ? setReusePrompts(true) : showToast(MESSAGES.admin.common.selectJobFirst, 'warning'))}
                      leftIcon={<Library size={14} />}
                      disabled={submitting}
                      title="Copy another job's prompts to this job"
                    >
                      Reuse prompts
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => goToPromptScreen('aptitude')}
                      leftIcon={<FileCog size={14} />}
                      disabled={submitting}
                      title="Reuse another job's prompt or create/edit this job's prompt"
                    >
                      {configuredPromptTypes.has('APTITUDE') ? 'Edit Prompt' : 'Customise Prompt'}
                    </Button>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-[var(--textTertiary)]">
                    <span className="h-px flex-1 bg-[var(--border)]" />
                    or
                    <span className="h-px flex-1 bg-[var(--border)]" />
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => aptitudeInputRef.current?.click()}
                    leftIcon={<Upload size={14} />}
                    disabled={generatingAptitude || submitting}
                  >
                    Upload from Local System
                  </Button>
                  <input
                    ref={aptitudeInputRef}
                    type="file"
                    accept={acceptedFileTypes}
                    className="hidden"
                    onChange={(e) => handleFileUpload('aptitude', e)}
                  />
                </div>

                {aptitudeFile.file && (
                  <div className="flex items-center gap-2 bg-[var(--surface1)] rounded-md px-3 py-2">
                    <FileText size={16} className="text-[var(--primary)] flex-shrink-0" />
                    <span className="text-sm text-[var(--text)] truncate flex-1">
                      {aptitudeFile.file.name}
                    </span>
                    <span className="text-xs text-[var(--textSecondary)] flex-shrink-0">
                      {aptitudeFile.source === 'ai' ? '(AI Generated)' : aptitudeFile.source === 'bank' ? '(From Question Bank)' : '(Uploaded)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => viewFile(aptitudeFile.file!)}
                      className="p-1 hover:bg-[var(--surface2)] rounded text-[var(--primary)]"
                      title="View raw file"
                    >
                      <Eye size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExporting({
                          file: aptitudeFile.file!,
                          title: `${selectedPrefix} — Aptitude Question Paper`,
                        })
                      }
                      className="p-1 hover:bg-[var(--surface2)] rounded text-[var(--primary)]"
                      title="Download as PDF, Word or JSON"
                    >
                      <Download size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => clearFile('aptitude')}
                      className="p-1 hover:bg-[var(--surface2)] rounded text-[var(--error)]"
                      title="Remove file"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                <ExamDurationFields
                  type="APTITUDE"
                  minutesPerQuestion={aptitudeMinutes}
                  onMinutesPerQuestionChange={setAptitudeMinutes}
                  detectedCount={aptitudeCount}
                  manualCount={aptitudeCountManual}
                  onManualCountChange={setAptitudeCountManual}
                  disabled={submitting}
                />

                <PassMarkField
                  type="APTITUDE"
                  value={aptitudePassMark}
                  onChange={setAptitudePassMark}
                  disabled={submitting}
                />
              </div>
            )}

            {/* Coding Section */}
            {codingChecked && (
              <div className="border border-[var(--border)] rounded-lg p-4 space-y-3">
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  Coding Question Paper
                </h3>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleGenerateCoding}
                      isLoading={generatingCoding}
                      leftIcon={!generatingCoding ? <Sparkles size={14} /> : undefined}
                      disabled={submitting}
                    >
                      Generate via AI
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => (selectedPrefix ? setBankPicker('CODING') : showToast(MESSAGES.admin.common.selectJobFirst, 'warning'))}
                      leftIcon={<Library size={14} />}
                      disabled={submitting || generatingCoding}
                      title="Pick questions that already exist — no waiting for the AI"
                    >
                      Choose from Question Bank
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => (selectedPrefix ? setReusePrompts(true) : showToast(MESSAGES.admin.common.selectJobFirst, 'warning'))}
                      leftIcon={<Library size={14} />}
                      disabled={submitting}
                      title="Copy another job's prompts to this job"
                    >
                      Reuse prompts
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => goToPromptScreen('coding')}
                      leftIcon={<FileCog size={14} />}
                      disabled={submitting}
                      title="Reuse another job's prompt or create/edit this job's prompt"
                    >
                      {configuredPromptTypes.has('CODING') ? 'Edit Prompt' : 'Customise Prompt'}
                    </Button>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-[var(--textTertiary)]">
                    <span className="h-px flex-1 bg-[var(--border)]" />
                    or
                    <span className="h-px flex-1 bg-[var(--border)]" />
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => codingInputRef.current?.click()}
                    leftIcon={<Upload size={14} />}
                    disabled={generatingCoding || submitting}
                  >
                    Upload from Local System
                  </Button>
                  <input
                    ref={codingInputRef}
                    type="file"
                    accept={acceptedFileTypes}
                    className="hidden"
                    onChange={(e) => handleFileUpload('coding', e)}
                  />
                </div>

                {codingFile.file && (
                  <div className="flex items-center gap-2 bg-[var(--surface1)] rounded-md px-3 py-2">
                    <FileText size={16} className="text-[var(--primary)] flex-shrink-0" />
                    <span className="text-sm text-[var(--text)] truncate flex-1">
                      {codingFile.file.name}
                    </span>
                    <span className="text-xs text-[var(--textSecondary)] flex-shrink-0">
                      {codingFile.source === 'ai' ? '(AI Generated)' : codingFile.source === 'bank' ? '(From Question Bank)' : '(Uploaded)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => viewFile(codingFile.file!)}
                      className="p-1 hover:bg-[var(--surface2)] rounded text-[var(--primary)]"
                      title="View raw file"
                    >
                      <Eye size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExporting({
                          file: codingFile.file!,
                          title: `${selectedPrefix} — Coding Question Paper`,
                        })
                      }
                      className="p-1 hover:bg-[var(--surface2)] rounded text-[var(--primary)]"
                      title="Download as PDF, Word or JSON"
                    >
                      <Download size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => clearFile('coding')}
                      className="p-1 hover:bg-[var(--surface2)] rounded text-[var(--error)]"
                      title="Remove file"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                <ExamDurationFields
                  type="CODING"
                  minutesPerQuestion={codingMinutes}
                  onMinutesPerQuestionChange={setCodingMinutes}
                  detectedCount={codingCount}
                  manualCount={codingCountManual}
                  onManualCountChange={setCodingCountManual}
                  disabled={submitting}
                />

                <PassMarkField
                  type="CODING"
                  value={codingPassMark}
                  onChange={setCodingPassMark}
                  disabled={submitting}
                />
              </div>
            )}

            {/* Expert DSA Coding Section (Separate L1 advanced follow-up — 1 question) */}
            {codingExpertChecked && (
              <div className="border border-[var(--primary)]/40 rounded-lg p-4 space-y-3 bg-[var(--primary)]/[0.02]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text)]">
                      Expert DSA Coding Question Paper
                    </h3>
                    <p className="text-xs text-[var(--textSecondary)]">
                      Separate advanced L1 section containing exactly 1 DSA coding question (for candidates who completed L1 Aptitude &amp; Coding).
                    </p>
                  </div>
                  <Badge variant="info" size="sm">L1 · 1 DSA Question</Badge>
                </div>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleGenerateCodingExpert}
                      isLoading={generatingCodingExpert}
                      leftIcon={!generatingCodingExpert ? <Sparkles size={14} /> : undefined}
                      disabled={submitting}
                    >
                      Generate via AI
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => (selectedPrefix ? setBankPicker('CODING_EXPERT') : showToast(MESSAGES.admin.common.selectJobFirst, 'warning'))}
                      leftIcon={<Library size={14} />}
                      disabled={submitting || generatingCodingExpert}
                      title="Pick an existing expert DSA question from the bank"
                    >
                      Choose from Question Bank
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => (selectedPrefix ? setReusePrompts(true) : showToast(MESSAGES.admin.common.selectJobFirst, 'warning'))}
                      leftIcon={<Library size={14} />}
                      disabled={submitting}
                      title="Copy another job's prompts to this job"
                    >
                      Reuse prompts
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => goToPromptScreen('coding-expert')}
                      leftIcon={<FileCog size={14} />}
                      disabled={submitting}
                      title="Reuse another job's prompt or create/edit this job's expert DSA prompt"
                    >
                      {configuredPromptTypes.has('CODING_EXPERT') ? 'Edit Prompt' : 'Customise Prompt'}
                    </Button>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-[var(--textTertiary)]">
                    <span className="h-px flex-1 bg-[var(--border)]" />
                    or
                    <span className="h-px flex-1 bg-[var(--border)]" />
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => codingExpertInputRef.current?.click()}
                    leftIcon={<Upload size={14} />}
                    disabled={generatingCodingExpert || submitting}
                  >
                    Upload from Local System
                  </Button>
                  <input
                    ref={codingExpertInputRef}
                    type="file"
                    accept={acceptedFileTypes}
                    className="hidden"
                    onChange={(e) => handleFileUpload('codingExpert', e)}
                  />
                </div>

                {codingExpertFile.file && (
                  <div className="flex items-center gap-2 bg-[var(--surface1)] rounded-md px-3 py-2">
                    <FileText size={16} className="text-[var(--primary)] flex-shrink-0" />
                    <span className="text-sm text-[var(--text)] truncate flex-1">
                      {codingExpertFile.file.name}
                    </span>
                    <span className="text-xs text-[var(--textSecondary)] flex-shrink-0">
                      {codingExpertFile.source === 'ai' ? '(AI Generated)' : codingExpertFile.source === 'bank' ? '(From Question Bank)' : '(Uploaded)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => viewFile(codingExpertFile.file!)}
                      className="p-1 hover:bg-[var(--surface2)] rounded text-[var(--primary)]"
                      title="View raw file"
                    >
                      <Eye size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExporting({
                          file: codingExpertFile.file!,
                          title: `${selectedPrefix} — Expert DSA Coding Question`,
                        })
                      }
                      className="p-1 hover:bg-[var(--surface2)] rounded text-[var(--primary)]"
                      title="Download as PDF, Word or JSON"
                    >
                      <Download size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => clearFile('codingExpert')}
                      className="p-1 hover:bg-[var(--surface2)] rounded text-[var(--error)]"
                      title="Remove file"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                {codingExpertCount !== null && codingExpertCount !== 1 && (
                  <p className="text-xs font-medium text-[var(--error)]">
                    This file contains {codingExpertCount} questions. Expert DSA Coding requires exactly 1 coding question.
                  </p>
                )}

                <ExamDurationFields
                  type="CODING_EXPERT"
                  minutesPerQuestion={codingExpertMinutes}
                  onMinutesPerQuestionChange={setCodingExpertMinutes}
                  detectedCount={codingExpertCount}
                  manualCount={codingExpertCountManual}
                  onManualCountChange={setCodingExpertCountManual}
                  disabled={submitting}
                />

                <PassMarkField
                  type="CODING_EXPERT"
                  value={codingExpertPassMark}
                  onChange={setCodingExpertPassMark}
                  disabled={submitting}
                />
              </div>
            )}

            {/* Exam window. Picker-only, so `min` cannot be typed past; the
                errors still catch a window that went stale while the form sat
                open, or one walked backwards with the arrow keys. */}
            <div className="space-y-4">
              {/* When the exam opens. "Start now" is the default: nothing to pick, nothing to go stale. */}
              <div>
                <p className="block text-sm font-medium text-[var(--text)] mb-2">Start</p>
                <div className="inline-flex rounded-xl border border-[var(--border)] p-1 gap-1" role="group" aria-label="When the exam opens">
                  {([
                    ['now', 'Start now'],
                    ['later', 'Schedule a start time'],
                  ] as const).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={startMode === mode}
                      onClick={() => setStartMode(mode)}
                      className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                        startMode === mode
                          ? 'bg-[var(--primary)] text-white'
                          : 'text-[var(--textSecondary)] hover:text-[var(--text)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {startMode === 'now' && (
                  <p className="mt-1.5 text-sm text-[var(--textSecondary)]">
                    Candidates can start as soon as the assessment is assigned.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {startMode === 'later' && (
                  <DateTimeInput
                    label="Start time"
                    required
                    min={minDateTime}
                    value={startTime}
                    onChange={setStartTime}
                    helperText={startInPast ? undefined : 'Pick a time from now on'}
                    error={
                      startInPast ? 'That start time has passed. Pick a later time, or choose Start now.' : undefined
                    }
                  />
                )}
                <DateTimeInput
                  label="Deadline"
                  required
                  min={windowStart || minDateTime}
                  value={deadline}
                  onChange={setDeadline}
                  helperText={deadlineInvalid ? undefined : 'When the exam closes. Must be after the start.'}
                  error={deadlineInvalid ? 'The deadline must be in the future and after the start.' : undefined}
                />
              </div>
            </div>

            {/* Candidate Selection */}
            {selectedPrefix && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <label className="text-sm font-medium text-[var(--text)]">
                    Select Candidates ({selectedEmails.size} selected)
                  </label>
                  {candidates.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleAll}
                      className="text-sm text-[var(--primary)] hover:underline"
                    >
                      {selectedEmails.size === candidates.length ? 'Deselect All' : 'Select All'}
                    </button>
                  )}
                </div>

                {loadingCandidates ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 size={24} className="animate-spin text-[var(--primary)]" />
                  </div>
                ) : candidates.length === 0 ? (
                  <EmptyState
                    title="No candidates"
                    description="No candidates have applied for this job yet."
                  />
                ) : (
                  <div className="max-h-64 overflow-y-auto border border-[var(--border)] rounded-lg divide-y divide-[var(--border)]">
                    {candidates.map((c) => (
                      <label
                        key={c.email}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-[var(--surface1)] cursor-pointer transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={selectedEmails.has(c.email)}
                          onChange={() => toggleEmail(c.email)}
                          className="w-4 h-4 rounded border-[var(--inputBorder)] text-[var(--primary)] focus:ring-[var(--inputFocus)]"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-[var(--text)]">
                            {c.firstName} {c.lastName}
                          </p>
                          <p className="text-xs text-[var(--textSecondary)] truncate">
                            {c.email}
                          </p>
                        </div>
                        {/* Says which of these candidates is on their second
                            paper, so an admin assigning coding does not wonder
                            why someone who has already sat aptitude is listed. */}
                        {hasExamAlready(c.status) && (
                          <Badge variant="info" size="sm" className="flex-shrink-0">
                            {c.status === 'EXAM_COMPLETED' ? 'Exam done' : 'Exam sent'}
                          </Badge>
                        )}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Submit */}
            <div className="flex justify-end pt-4 border-t border-[var(--border)]">
              <Button
                onClick={handleSubmit}
                isLoading={submitting}
                leftIcon={!submitting ? <Send size={16} /> : undefined}
              >
                Assign Assessment
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Format picker for downloading a generated paper */}
      <ReusePromptDialog
        isOpen={reusePrompts}
        onClose={() => setReusePrompts(false)}
        targetPrefix={selectedPrefix}
        jobs={jobs}
        onCopied={() => void refreshConfiguredPrompts(selectedPrefix)}
      />

      <QuestionBankPicker
        isOpen={bankPicker !== null}
        onClose={() => setBankPicker(null)}
        jobPrefix={selectedPrefix}
        type={bankPicker ?? 'APTITUDE'}
        onUse={(file) => {
          if (bankPicker === 'CODING_EXPERT') setCodingExpertFile({ file, source: 'bank' });
          else if (bankPicker === 'CODING') setCodingFile({ file, source: 'bank' });
          else setAptitudeFile({ file, source: 'bank' });
          showToast('Question paper built from the question bank.', 'success');
        }}
      />

      {exporting && (
        <QuestionPaperExportDialog
          file={exporting.file}
          title={exporting.title}
          onClose={() => setExporting(null)}
        />
      )}
    </div>
  );
}
