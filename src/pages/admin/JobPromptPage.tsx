import { ReusePromptDialog } from '@/components/admin/ReusePromptDialog';
import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { Loader2, Sparkles, Save, Plus, X, BarChart3, Info, Copy, Check, ArrowLeft, Search, Briefcase } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { Badge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { BackLink } from '@/components/ui/BackLink';
import { jobService } from '@/services/job.service';
import { promptService } from '@/services/prompt.service';
import { extractApiError } from '@/services/api.service';
import { MESSAGES } from '@/config/messages';
import type { JobPostDTO } from '@/types/job.types';
import type { EvaluationCategory } from '@/types/interview.types';
import { InterviewRoundSettingsPanel } from '@/components/admin/InterviewRoundSettingsPanel';

function promptTypeLabels(prompts: { promptType: string }[]): string[] {
  const labels = new Set<string>();
  prompts.forEach((p) => {
    if (p.promptType === 'APTITUDE') labels.add('Aptitude');
    else if (p.promptType === 'CODING') labels.add('Coding');
    else if (p.promptType === 'CODING_EXPERT') labels.add('Expert DSA');
    else if (p.promptType === 'INTERVIEW') labels.add('Interview');
  });
  return Array.from(labels);
}

const DEFAULT_CATEGORIES: Omit<EvaluationCategory, 'jobPrefix'>[] = [
  { categoryName: 'Technical Skills', weight: 30, description: 'Core technical knowledge and expertise' },
  { categoryName: 'Communication', weight: 20, description: 'Clarity and effectiveness of communication' },
  { categoryName: 'Problem Solving', weight: 20, description: 'Analytical thinking and approach to problems' },
  { categoryName: 'Behavioral & Culture Fit', weight: 15, description: 'Values alignment and teamwork' },
  { categoryName: 'Articulation & Confidence', weight: 15, description: 'Confidence, poise, and delivery' },
];

interface PromptTab {
  key: string;
  label: string;
  promptType: string;
  promptStage: string | null;
  description: string;
  placeholders: string[];
}

/**
 * Ceiling for every prompt textarea on this page.
 *
 * Raised from 10,000: the generated coding prompt alone reached the old limit
 * and the editor stopped accepting keystrokes mid-sentence.
 */
const MAX_PROMPT_LENGTH = 30000;

const JOB_PLACEHOLDERS = ['{{skills}}', '{{jobTitle}}', '{{experience}}', '{{education}}', '{{jobDescription}}', '{{companyName}}', '{{location}}', '{{role}}', '{{department}}', '{{jobPrefix}}'];

const PROMPT_TABS: PromptTab[] = [
  {
    key: 'aptitude',
    label: 'Aptitude',
    promptType: 'APTITUDE',
    promptStage: null,
    description: 'Prompt used to generate aptitude (MCQ) questions for this job.',
    placeholders: [],
  },
  {
    key: 'coding',
    label: 'Coding',
    promptType: 'CODING',
    promptStage: null,
    description: 'Prompt used to generate coding questions for this job.',
    placeholders: [],
  },
  {
    key: 'coding-expert',
    label: 'Expert DSA Coding',
    promptType: 'CODING_EXPERT',
    promptStage: null,
    description:
      'Prompt used to generate the single expert-level DSA coding question (advanced L1 section) for this job. Until this job has its own, the built-in default is used.',
    placeholders: [],
  },
  {
    key: 'interview-l2-start',
    label: 'L2 Technical',
    promptType: 'INTERVIEW_L2_TECHNICAL',
    promptStage: 'START',
    description:
      'System prompt for the L2 technical interview (basic to intermediate, kept under about 90 minutes), sent at the start of the round. Until this job has its own, the built-in default is used.',
    placeholders: [...JOB_PLACEHOLDERS, '{{email}}', '{{interviewerName}}', '{{categories}}'],
  },
  {
    key: 'interview-l3-start',
    label: 'L3 Advanced Technical',
    promptType: 'INTERVIEW_L3_ADVANCED_TECHNICAL',
    promptStage: 'START',
    description:
      'System prompt for the L3 advanced technical round: a deeper, expert-level interview with coding questions drawn from the job description, for candidates who passed L2. Until this job has its own, the built-in default is used.',
    placeholders: [...JOB_PLACEHOLDERS, '{{email}}', '{{interviewerName}}', '{{categories}}'],
  },
  {
    key: 'interview-l4-start',
    label: 'L4 Managerial',
    promptType: 'INTERVIEW_L4_MANAGERIAL',
    promptStage: 'START',
    description:
      'System prompt for the L4 managerial round: behavioural, leadership and culture-fit questions, the one usually called the HR / manager interview. Until this job has its own, the built-in default is used.',
    placeholders: [...JOB_PLACEHOLDERS, '{{email}}', '{{interviewerName}}', '{{categories}}'],
  },
  {
    key: 'interview-l2-summary',
    label: 'L2 Evaluation',
    promptType: 'INTERVIEW_L2_TECHNICAL',
    promptStage: 'SUMMARY',
    description:
      'Extra criteria for grading L2 technical interviews. Added to the built-in grader, which already sets the score and recommendation format, so write criteria here and not a new output format.',
    placeholders: [...JOB_PLACEHOLDERS],
  },
  {
    key: 'interview-l3-summary',
    label: 'L3 Evaluation',
    promptType: 'INTERVIEW_L3_ADVANCED_TECHNICAL',
    promptStage: 'SUMMARY',
    description:
      'Extra criteria for grading L3 advanced technical interviews, including whether the candidate is suitable for the role. Added to the built-in grader, so write criteria here and not a new output format.',
    placeholders: [...JOB_PLACEHOLDERS],
  },
  {
    key: 'interview-l4-summary',
    label: 'L4 Evaluation',
    promptType: 'INTERVIEW_L4_MANAGERIAL',
    promptStage: 'SUMMARY',
    description:
      'Extra criteria for grading L4 managerial interviews. Added to the built-in grader, so write criteria here and not a new output format.',
    placeholders: [...JOB_PLACEHOLDERS],
  },
  {
    // Kept for jobs configured before rounds existed: both rounds fall back to
    // this when they have no prompt of their own, so removing the tab would
    // hide the prompt those jobs are actually interviewing with.
    key: 'interview-start',
    label: 'Interview (shared)',
    promptType: 'INTERVIEW',
    promptStage: 'START',
    description:
      'Fallback system prompt, used by any round with no prompt of its own. Jobs set up before rounds existed use only this.',
    placeholders: [...JOB_PLACEHOLDERS, '{{email}}', '{{interviewerName}}', '{{categories}}'],
  },
];

/** The parts of the categories that are saved, as one string to compare with. */
function categoriesKey(list: Array<{ categoryName: string; weight: number; description?: string | null }>): string {
  return JSON.stringify(list.map((c) => [c.categoryName, c.weight, c.description ?? '']));
}

export function JobPromptPage() {
  const { showToast } = useToast();
  const location = useLocation();

  const [jobs, setJobs] = useState<JobPostDTO[]>([]);
  const [selectedPrefix, setSelectedPrefix] = useState('');
  const [loadingJobs, setLoadingJobs] = useState(true);

  // 'list' = browse existing prompts (default), 'edit' = configure a job's prompt
  const [mode, setMode] = useState<'list' | 'edit'>('list');
  const [listSearch, setListSearch] = useState('');
  const [reuseFrom, setReuseFrom] = useState('');
  const [reuseDialog, setReuseDialog] = useState(false);
  // Which prompt types each job already has (built by scanning all jobs).
  const [promptsByJob, setPromptsByJob] = useState<Record<string, string[]>>({});
  const [scanning, setScanning] = useState(true);

  // Prompt tabs state
  const [activeTab, setActiveTab] = useState(PROMPT_TABS[0].key);
  const [promptContents, setPromptContents] = useState<Record<string, string>>({});
  const [loadingPrompt, setLoadingPrompt] = useState(false);
  const [saving, setSaving] = useState(false);

  // Placeholder copy state
  const [copiedPlaceholder, setCopiedPlaceholder] = useState<string | null>(null);

  const copyPlaceholder = useCallback(async (placeholder: string) => {
    try {
      await navigator.clipboard.writeText(placeholder);
      setCopiedPlaceholder(placeholder);
      setTimeout(() => setCopiedPlaceholder(null), 1500);
    } catch {
      // Fallback silently
    }
  }, []);

  // Evaluation categories state
  const [categories, setCategories] = useState<Omit<EvaluationCategory, 'jobPrefix'>[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(false);

  // Evaluation instructions state (INTERVIEW/SUMMARY prompt)
  const [evaluationInstructions, setEvaluationInstructions] = useState('');

  // Combined interview save state + existing prompt tracking
  const [savingInterview, setSavingInterview] = useState(false);
  const [existingPromptKeys, setExistingPromptKeys] = useState<Set<string>>(new Set());
  // What is saved on the server, as last loaded or saved here. The save buttons stay off until the editor differs
  // from it, so pressing one always means something changed.
  const [savedContents, setSavedContents] = useState<Record<string, string>>({});
  // The built-in prompt for each tab, and which tabs are showing it because the job has none saved.
  const [defaultContents, setDefaultContents] = useState<Record<string, string>>({});
  const [usingDefault, setUsingDefault] = useState<Set<string>>(new Set());
  const [savedEvaluation, setSavedEvaluation] = useState('');
  const [savedCategoriesJson, setSavedCategoriesJson] = useState('');

  useEffect(() => {
    fetchJobs();
  }, []);

  // Open directly in edit mode for a job when navigated here (e.g. from Assign).
  useEffect(() => {
    const navState = location.state as { jobPrefix?: string; tab?: string } | null;
    if (navState?.jobPrefix) {
      openEditor(navState.jobPrefix);
      // Straight to the prompt being worked on, e.g. the L2 prompt of the round just being booked.
      if (navState.tab && PROMPT_TABS.some((t) => t.key === navState.tab)) setActiveTab(navState.tab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (selectedPrefix) {
      fetchPrompts();
      fetchCategories();
    } else {
      setPromptContents({});
      setCategories([]);
      setEvaluationInstructions('');
      setExistingPromptKeys(new Set());
    }
  }, [selectedPrefix]);

  // Scan every job to find which already have prompts (for the reuse list).
  useEffect(() => {
    if (jobs.length === 0) {
      setScanning(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setScanning(true);
      const entries = await Promise.all(
        jobs.map(async (job) => {
          try {
            const res = await promptService.getByJob(job.jobPrefix, { silent: true });
            return [job.jobPrefix, promptTypeLabels(res.data ?? [])] as const;
          } catch {
            return [job.jobPrefix, [] as string[]] as const;
          }
        })
      );
      if (cancelled) return;
      const map: Record<string, string[]> = {};
      entries.forEach(([prefix, labels]) => {
        map[prefix] = labels;
      });
      setPromptsByJob(map);
      setScanning(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [jobs]);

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

  /**
   * The built-in prompts, keyed by tab. Asked for once per visit: they are the same for every job.
   * A failure leaves the tabs empty, as they were before defaults existed, and is not worth a toast.
   */
  async function loadDefaults(): Promise<Record<string, string>> {
    if (Object.keys(defaultContents).length > 0) return defaultContents;
    try {
      const res = await promptService.getDefaults({ silent: true });
      const byTab: Record<string, string> = {};
      for (const tab of PROMPT_TABS) {
        const match = (res.data ?? []).find(
          (d) => d.promptType === tab.promptType && (d.promptStage ?? null) === tab.promptStage,
        );
        if (match?.prompt) byTab[tab.key] = match.prompt;
      }
      setDefaultContents(byTab);
      return byTab;
    } catch {
      return {};
    }
  }

  async function fetchPrompts() {
    if (!selectedPrefix) return;
    setLoadingPrompt(true);
    try {
      const res = await promptService.getByJob(selectedPrefix);
      const prompts = res.data ?? [];
      const defaults = await loadDefaults();
      const contents: Record<string, string> = {};
      const saved = new Set<string>();
      const defaulted = new Set<string>();
      for (const tab of PROMPT_TABS) {
        const match = prompts.find((p) => p.promptType === tab.promptType && (p.promptStage ?? null) === tab.promptStage);
        if (match?.prompt) {
          contents[tab.key] = match.prompt;
          saved.add(tab.key);
        } else if (defaults[tab.key]) {
          // Nothing saved for this job: show the built-in prompt it is actually using, not an empty box.
          contents[tab.key] = defaults[tab.key];
          defaulted.add(tab.key);
        } else {
          contents[tab.key] = '';
        }
      }
      setPromptContents(contents);
      setSavedContents(contents);
      setUsingDefault(defaulted);

      // Extract INTERVIEW/SUMMARY prompt into evaluation instructions
      const summaryMatch = prompts.find((p) => p.promptType === 'INTERVIEW' && p.promptStage === 'SUMMARY');
      setEvaluationInstructions(summaryMatch?.prompt ?? '');
      setSavedEvaluation(summaryMatch?.prompt ?? '');

      // Track which prompts already exist (for Save vs Update label)
      const keys = new Set<string>(saved);
      if (summaryMatch?.prompt) keys.add('interview-start');
      setExistingPromptKeys(keys);
    } catch {
      setPromptContents({});
      setSavedContents({});
      setUsingDefault(new Set());
      setEvaluationInstructions('');
      setSavedEvaluation('');
      setExistingPromptKeys(new Set());
    } finally {
      setLoadingPrompt(false);
    }
  }

  async function fetchCategories() {
    if (!selectedPrefix) return;
    setLoadingCategories(true);
    try {
      const res = await promptService.getEvaluationCategories(selectedPrefix);
      const data = res.data ?? [];
      if (data.length > 0) {
        const loaded = data.map(({ categoryName, weight, description, id }) => ({
          id,
          categoryName,
          weight,
          description,
        }));
        setCategories(loaded);
        setSavedCategoriesJson(categoriesKey(loaded));
      } else {
        setCategories([...DEFAULT_CATEGORIES]);
        setSavedCategoriesJson(categoriesKey(DEFAULT_CATEGORIES));
      }
    } catch {
      setCategories([...DEFAULT_CATEGORIES]);
      setSavedCategoriesJson(categoriesKey(DEFAULT_CATEGORIES));
    } finally {
      setLoadingCategories(false);
    }
  }

  function openEditor(prefix: string) {
    setReuseFrom('');
    setSelectedPrefix(prefix);
    setActiveTab(PROMPT_TABS[0].key);
    setMode('edit');
  }

  function openCreate() {
    openEditor('');
  }

  function backToList() {
    setSelectedPrefix('');
    setReuseFrom('');
    setMode('list');
    // Refresh which jobs have prompts so newly-saved ones show up.
    setJobs((prev) => [...prev]);
  }

  // Copy an existing job's prompts/categories into the current editor so they
  // can be reused for the selected job. The target job stays selectedPrefix.
  async function handleReuseFrom(sourcePrefix: string) {
    setReuseFrom(sourcePrefix);
    if (!sourcePrefix) return;
    setLoadingPrompt(true);
    try {
      const res = await promptService.getByJob(sourcePrefix, { silent: true });
      const prompts = res.data ?? [];
      const contents: Record<string, string> = {};
      for (const tab of PROMPT_TABS) {
        const match = prompts.find(
          (p) => p.promptType === tab.promptType && (p.promptStage ?? null) === tab.promptStage
        );
        contents[tab.key] = match?.prompt ?? defaultContents[tab.key] ?? '';
      }
      setPromptContents(contents);

      const summaryMatch = prompts.find((p) => p.promptType === 'INTERVIEW' && p.promptStage === 'SUMMARY');
      setEvaluationInstructions(summaryMatch?.prompt ?? '');

      try {
        const catRes = await promptService.getEvaluationCategories(sourcePrefix, undefined, { silent: true });
        const cats = catRes.data ?? [];
        if (cats.length > 0) {
          setCategories(cats.map(({ categoryName, weight, description }) => ({ categoryName, weight, description })));
        }
      } catch {
        // keep existing categories
      }

      const source = jobs.find((j) => j.jobPrefix === sourcePrefix);
      showToast(
        MESSAGES.admin.prompts.reuseCopied(source ? source.jobTitle : sourcePrefix),
        'info'
      );
    } catch {
      showToast(MESSAGES.admin.prompts.loadReuseFailed, 'error');
    } finally {
      setLoadingPrompt(false);
    }
  }

  async function handleSave() {
    if (!selectedPrefix) {
      showToast(MESSAGES.admin.common.selectJob, 'warning');
      return;
    }

    const tab = PROMPT_TABS.find((t) => t.key === activeTab);
    if (!tab) return;

    const content = promptContents[activeTab] ?? '';
    if (!content.trim()) {
      showToast(MESSAGES.admin.prompts.contentEmpty, 'warning');
      return;
    }

    setSaving(true);
    try {
      // Silent: the interceptor's generic toast cannot say which prompt failed,
      // and on this page that is the only thing the admin needs to know.
      await promptService.save(
        {
          jobPrefix: selectedPrefix,
          promptType: tab.promptType,
          promptStage: tab.promptStage,
          prompt: content,
        },
        { silent: true },
      );
      showToast(MESSAGES.admin.prompts.promptSaved(tab.label), 'success');
      setExistingPromptKeys((prev) => new Set([...prev, activeTab]));
      setSavedContents((prev) => ({ ...prev, [activeTab]: content }));
      setUsingDefault((prev) => {
        const next = new Set(prev);
        next.delete(activeTab);
        return next;
      });
    } catch (err) {
      // Pass the server's reason through when it has one — "prompt too long" or
      // "job not found" are actionable in a way "please try again" is not.
      const { code, message } = extractApiError(err);
      const hasReason = message && !code.startsWith('HTTP_');
      showToast(
        hasReason
          ? MESSAGES.admin.prompts.promptSaveFailedReason(tab.label, message)
          : MESSAGES.admin.prompts.promptSaveFailed(tab.label),
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveInterview() {
    if (!selectedPrefix) {
      showToast(MESSAGES.admin.common.selectJob, 'warning');
      return;
    }

    const startPrompt = promptContents['interview-start'] ?? '';
    if (!startPrompt.trim()) {
      showToast(MESSAGES.admin.prompts.interviewPromptEmpty, 'warning');
      return;
    }

    if (!evaluationInstructions.trim()) {
      showToast(MESSAGES.admin.prompts.evaluationPromptEmpty, 'warning');
      return;
    }

    const catTotal = categories.reduce((sum, c) => sum + c.weight, 0);
    if (catTotal !== 100) {
      showToast(MESSAGES.admin.prompts.weightsMustTotal(catTotal), 'warning');
      return;
    }

    if (categories.some((c) => !c.categoryName.trim())) {
      showToast(MESSAGES.admin.prompts.categoryNameRequired, 'warning');
      return;
    }

    setSavingInterview(true);
    try {
      const results = await Promise.allSettled([
        promptService.save({
          jobPrefix: selectedPrefix,
          promptType: 'INTERVIEW',
          promptStage: 'START',
          prompt: startPrompt,
        }),
        promptService.save({
          jobPrefix: selectedPrefix,
          promptType: 'INTERVIEW',
          promptStage: 'SUMMARY',
          prompt: evaluationInstructions,
        }),
        promptService.saveEvaluationCategories({
          jobPrefix: selectedPrefix,
          categories: categories.map((c) => ({
            ...c,
            jobPrefix: selectedPrefix,
          })),
        }),
      ]);

      const labels = ['Interview prompt', 'Evaluation prompt', 'Categories'];
      const failed = results
        .map((r, i) => (r.status === 'rejected' ? labels[i] : null))
        .filter(Boolean);

      if (failed.length === 0) {
        showToast(MESSAGES.admin.prompts.interviewSaved, 'success');
        setExistingPromptKeys((prev) => new Set([...prev, 'interview-start']));
        setSavedContents((prev) => ({ ...prev, 'interview-start': startPrompt }));
        setSavedEvaluation(evaluationInstructions);
        setSavedCategoriesJson(categoriesKey(categories));
      } else if (failed.length === labels.length) {
        showToast(MESSAGES.admin.prompts.interviewSaveFailed, 'error');
      } else {
        showToast(MESSAGES.admin.prompts.partiallySaved(failed.join(', ')), 'warning');
        setExistingPromptKeys((prev) => new Set([...prev, 'interview-start']));
      }
    } catch {
      showToast(MESSAGES.admin.prompts.unexpectedError, 'error');
    } finally {
      setSavingInterview(false);
    }
  }

  function addCategory() {
    setCategories((prev) => [...prev, { categoryName: '', weight: 0, description: '' }]);
  }

  function removeCategory(index: number) {
    setCategories((prev) => prev.filter((_, i) => i !== index));
  }

  function updateCategory(index: number, field: string, value: string | number) {
    setCategories((prev) =>
      prev.map((cat, i) => (i === index ? { ...cat, [field]: value } : cat))
    );
  }

  const totalWeight = categories.reduce((sum, c) => sum + c.weight, 0);
  const currentTab = PROMPT_TABS.find((t) => t.key === activeTab)!;
  const promptChanged = (promptContents[activeTab] ?? '') !== (savedContents[activeTab] ?? '');
  const interviewChanged =
    (promptContents['interview-start'] ?? '') !== (savedContents['interview-start'] ?? '') ||
    evaluationInstructions !== savedEvaluation ||
    categoriesKey(categories) !== savedCategoriesJson;

  const jobOptions = [
    { value: '', label: 'Select a job' },
    ...jobs.map((j) => ({ value: j.jobPrefix, label: `${j.jobTitle} (${j.jobPrefix})` })),
  ];

  // Jobs that already have at least one prompt configured (for the list + reuse).
  const jobsWithPrompts = jobs.filter((j) => (promptsByJob[j.jobPrefix]?.length ?? 0) > 0);

  const listSearchLower = listSearch.toLowerCase();
  const filteredPromptJobs = jobsWithPrompts.filter(
    (j) =>
      !listSearch ||
      j.jobTitle.toLowerCase().includes(listSearchLower) ||
      j.jobPrefix.toLowerCase().includes(listSearchLower) ||
      (j.jobType ?? '').toLowerCase().includes(listSearchLower)
  );

  // Reuse source options: jobs with prompts, excluding the one being edited.
  const reuseOptions = [
    { value: '', label: 'Reuse prompts from…' },
    ...jobsWithPrompts
      .filter((j) => j.jobPrefix !== selectedPrefix)
      .map((j) => ({ value: j.jobPrefix, label: `${j.jobTitle} (${j.jobType || j.jobPrefix})` })),
  ];

  if (loadingJobs) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 size={36} className="animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl space-y-6">
      {/* Shown only when another screen sent us here */}
      <BackLink />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">Job Prompt</h1>
          <p className="text-[var(--textSecondary)] mt-1">
            {mode === 'list'
              ? 'Reuse an existing job prompt or create a new one'
              : 'Configure AI prompts and evaluation categories for this job'}
          </p>
        </div>
        {mode === 'list' ? (
          <Button onClick={openCreate} leftIcon={<Plus size={18} />}>
            Create New Prompt
          </Button>
        ) : (
          <Button variant="ghost" onClick={backToList} leftIcon={<ArrowLeft size={18} />}>
            Back to prompts
          </Button>
        )}
      </div>

      {/* ── List view: existing prompts to reuse ─────────────────────── */}
      {mode === 'list' && (
        <Card padding="none" className="min-w-0 p-4 sm:p-6">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Sparkles size={20} className="text-[var(--primary)]" />
              <CardTitle>Configured Job Prompts</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <Input
                placeholder="Search by job title, type, or prefix..."
                leftIcon={<Search size={18} />}
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
              />

              {scanning ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 size={24} className="animate-spin text-[var(--primary)]" />
                </div>
              ) : filteredPromptJobs.length === 0 ? (
                <div className="text-center py-10">
                  <Briefcase size={44} className="mx-auto text-[var(--textTertiary)] mb-3" />
                  <p className="text-sm font-medium text-[var(--text)]">
                    {jobsWithPrompts.length === 0
                      ? 'No AI prompts configured yet'
                      : 'No jobs match your search'}
                  </p>
                  <p className="text-sm text-[var(--textSecondary)] mt-1">
                    Click “Create New Prompt” to configure one.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredPromptJobs.map((job) => (
                    <button
                      key={job.id ?? job.jobPrefix}
                      type="button"
                      onClick={() => openEditor(job.jobPrefix)}
                      className="text-left p-4 rounded-xl border border-[var(--border)] bg-[var(--surface1)] hover:border-[var(--primary)] hover:bg-[var(--primary)]/[0.04] transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--text)] truncate">{job.jobTitle}</p>
                          <p className="text-xs text-[var(--textSecondary)] mt-0.5">
                            {job.jobType} · {job.jobPrefix}
                          </p>
                        </div>
                        <Badge variant="secondary" size="sm">Reuse</Badge>
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-3">
                        {(promptsByJob[job.jobPrefix] ?? []).map((t) => (
                          <Badge key={t} variant="primary" size="sm">{t}</Badge>
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {mode === 'edit' && (
      <>
      <Card padding="none" className="min-w-0 p-4 sm:p-6">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Sparkles size={20} className="text-[var(--primary)]" />
            <CardTitle>Prompt Configuration</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            {/* Job Selector */}
            <Select
              label="Select Job"
              options={jobOptions}
              value={selectedPrefix}
              onChange={(e) => setSelectedPrefix(e.target.value)}
            />

            {/* One step: copy every prompt, category and setting from another job and save them now. */}
            {selectedPrefix && (
              <div>
                <Button variant="outline" size="sm" className="h-auto min-h-11 w-full max-w-full [&>span]:whitespace-normal sm:w-auto" onClick={() => setReuseDialog(true)}>
                  Copy everything from another job and save
                </Button>
              </div>
            )}
            <ReusePromptDialog
              isOpen={reuseDialog}
              onClose={() => setReuseDialog(false)}
              targetPrefix={selectedPrefix}
              jobs={jobs}
              onCopied={() => {
                void fetchPrompts();
                void fetchCategories();
                setJobs((prev) => [...prev]);
              }}
            />

            {/* Reuse an existing prompt as a starting point */}
            {selectedPrefix && reuseOptions.length > 1 && (
              <Select
                label="Reuse from existing job (optional)"
                options={reuseOptions}
                value={reuseFrom}
                onChange={(e) => handleReuseFrom(e.target.value)}
                helperText="Copies another job's prompts here so you can reuse and save them for this job."
              />
            )}

            {/* Prompt Content */}
            {selectedPrefix && (
              <>
                {loadingPrompt ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 size={24} className="animate-spin text-[var(--primary)]" />
                  </div>
                ) : (
                  <>
                    {/* Prompt Type Tabs */}
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-1 border-b border-[var(--border)]" role="group" aria-label="Prompt type">
                      {PROMPT_TABS.map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          aria-pressed={activeTab === tab.key}
                          onClick={() => setActiveTab(tab.key)}
                          className={`min-w-0 min-h-12 px-3 py-3 text-sm leading-5 font-medium break-words border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)] ${
                            activeTab === tab.key
                              ? 'border-[var(--primary)] text-[var(--primary)]'
                              : 'border-transparent text-[var(--textSecondary)] hover:text-[var(--text)] hover:border-[var(--border)]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {/* Tab description */}
                    <p className="text-sm text-[var(--textSecondary)]">
                      {currentTab.description}
                    </p>

                    {/* Placeholders hint */}
                    {currentTab.placeholders.length > 0 && (
                      <div className="flex items-start gap-2 p-3 rounded-lg bg-[var(--surface1)] text-sm">
                        <Info size={16} className="text-[var(--primary)] mt-0.5 shrink-0" />
                        <div>
                          <span className="text-[var(--textSecondary)]">Available placeholders (click to copy): </span>
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            {currentTab.placeholders.map((p) => (
                              <button
                                key={p}
                                type="button"
                                onClick={() => copyPlaceholder(p)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--surface2)] hover:bg-[var(--primary)]/10 text-[var(--text)] text-xs font-mono cursor-pointer transition-colors"
                                title={`Click to copy ${p}`}
                              >
                                {p}
                                {copiedPlaceholder === p ? (
                                  <Check size={10} className="text-[var(--success)]" />
                                ) : (
                                  <Copy size={10} className="text-[var(--textTertiary)]" />
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {usingDefault.has(activeTab) && (
                      <div className="flex items-start gap-2 p-3 rounded-lg border border-[var(--primary)]/30 bg-[var(--primary)]/5 text-sm">
                        <Info size={16} className="text-[var(--primary)] mt-0.5 shrink-0" />
                        <p className="text-[var(--textSecondary)]">
                          <span className="font-semibold text-[var(--text)]">Using the built-in default.</span> This job
                          has no prompt of its own yet, so this is the text it runs on. Edit it and save to give this job
                          its own version; the default itself is not changed.
                        </p>
                      </div>
                    )}
                    {!usingDefault.has(activeTab) &&
                      defaultContents[activeTab] &&
                      (promptContents[activeTab] ?? '') !== defaultContents[activeTab] && (
                        <div className="flex justify-end [&>button]:h-auto [&>button]:min-h-11 [&>button]:w-full sm:[&>button]:w-auto [&>button>span]:whitespace-normal">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setPromptContents((prev) => ({ ...prev, [activeTab]: defaultContents[activeTab] }))
                            }
                          >
                            Restore the built-in default text
                          </Button>
                        </div>
                      )}

                    <Textarea
                      label={`${currentTab.label} Content`}
                      placeholder={`Enter the ${currentTab.label.toLowerCase()} for this job...`}
                      value={promptContents[activeTab] ?? ''}
                      onChange={(e) => setPromptContents((prev) => ({ ...prev, [activeTab]: e.target.value }))}
                      maxLength={MAX_PROMPT_LENGTH}
                      showCharCount
                      className="min-h-[250px]"
                    />

                    {currentTab.promptType !== 'INTERVIEW' && (
                      <div className="flex justify-end pt-4 border-t border-[var(--border)] [&>button]:h-auto [&>button]:min-h-11 [&>button]:w-full sm:[&>button]:w-auto [&>button>span]:whitespace-normal">
                        <Button
                          onClick={handleSave}
                          isLoading={saving}
                          disabled={!promptChanged}
                          leftIcon={!saving ? <Save size={16} /> : undefined}
                        >
                          {existingPromptKeys.has(activeTab) ? 'Update' : 'Save'} {currentTab.label} Prompt
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {!selectedPrefix && (
              <div className="text-center py-8">
                <Sparkles size={48} className="mx-auto text-[var(--textTertiary)] mb-3" />
                <p className="text-sm text-[var(--textSecondary)]">
                  Select a job above to configure its AI prompt
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Evaluation Configuration — only for interview tab */}
      {selectedPrefix && currentTab.promptType === 'INTERVIEW' && (
        <Card padding="none" className="min-w-0 p-4 sm:p-6">
          <CardHeader>
            <div className="flex items-center gap-2">
              <BarChart3 size={20} className="text-[var(--primary)]" />
              <CardTitle>Evaluation Configuration</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            {loadingCategories ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 size={24} className="animate-spin text-[var(--primary)]" />
              </div>
            ) : (
              <div className="space-y-6">
                {/* Evaluation Prompt */}
                <div className="space-y-4">
                  <p className="text-sm text-[var(--textSecondary)]">
                    Instructions for the AI when evaluating and scoring the completed interview.
                    Use <code className="px-1 py-0.5 rounded bg-[var(--surface2)] text-xs font-mono">{'{{categories}}'}</code> to reference the evaluation categories defined below.
                  </p>

                  {/* Placeholders */}
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-[var(--surface1)] text-sm">
                    <Info size={16} className="text-[var(--primary)] mt-0.5 shrink-0" />
                    <div>
                      <span className="text-[var(--textSecondary)]">Available placeholders (click to copy): </span>
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {[...JOB_PLACEHOLDERS, '{{categories}}'].map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => copyPlaceholder(p)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--surface2)] hover:bg-[var(--primary)]/10 text-[var(--text)] text-xs font-mono cursor-pointer transition-colors"
                            title={`Click to copy ${p}`}
                          >
                            {p}
                            {copiedPlaceholder === p ? (
                              <Check size={10} className="text-[var(--success)]" />
                            ) : (
                              <Copy size={10} className="text-[var(--textTertiary)]" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <Textarea
                    label="Evaluation Prompt *"
                    placeholder="Enter evaluation prompt for this job..."
                    value={evaluationInstructions}
                    onChange={(e) => setEvaluationInstructions(e.target.value)}
                    maxLength={MAX_PROMPT_LENGTH}
                    showCharCount
                    className="min-h-[180px]"
                  />
                </div>

                {/* Divider */}
                <div className="border-t border-[var(--border)]" />

                {/* Categories Section */}
                <div className="space-y-4">
                  <p className="text-sm text-[var(--textSecondary)]">
                    Define the categories and weights used to evaluate candidates.
                    These are injected via <code className="px-1 py-0.5 rounded bg-[var(--surface2)] text-xs font-mono">{'{{categories}}'}</code> into both the interview and evaluation prompts.
                    {' '}This is the list <em>both</em> rounds use; a round can be scored
                    differently under &ldquo;Interview setup by round&rdquo; below.
                  </p>

                  {/* Category rows */}
                  <div className="space-y-3">
                    {categories.map((cat, index) => (
                      <div
                        key={index}
                        className="flex items-start gap-3 p-3 rounded-lg bg-[var(--surface1)]"
                      >
                        <div className="min-w-0 flex-1 grid grid-cols-1 lg:grid-cols-3 gap-3">
                          <Input
                            label={index === 0 ? 'Category Name' : undefined}
                            placeholder="e.g., Communication"
                            value={cat.categoryName}
                            onChange={(e) => updateCategory(index, 'categoryName', e.target.value)}
                          />
                          <Input
                            label={index === 0 ? 'Weight (%)' : undefined}
                            type="number"
                            min={0}
                            max={100}
                            placeholder="0"
                            value={cat.weight}
                            onChange={(e) => updateCategory(index, 'weight', parseInt(e.target.value) || 0)}
                          />
                          <Input
                            label={index === 0 ? 'Description' : undefined}
                            placeholder="Brief description"
                            value={cat.description ?? ''}
                            onChange={(e) => updateCategory(index, 'description', e.target.value)}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeCategory(index)}
                          className={`p-1.5 hover:bg-[var(--surface2)] rounded text-[var(--error)] ${index === 0 ? 'mt-6' : ''}`}
                          title="Remove category"
                        >
                          <X size={16} />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Add Category + Weight total */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={addCategory}
                      leftIcon={<Plus size={14} />}
                    >
                      Add Category
                    </Button>

                    <span className="text-sm font-medium text-[var(--text)]">
                      Total:{' '}
                      <span
                        className={`font-semibold ${
                          totalWeight === 100
                            ? 'text-[var(--success)]'
                            : 'text-[var(--error)]'
                        }`}
                      >
                        {totalWeight}%
                      </span>
                      {totalWeight !== 100 && (
                        <span className="text-xs text-[var(--error)] ml-1">
                          (must equal 100%)
                        </span>
                      )}
                    </span>
                  </div>
                </div>

                {/* Combined Save Button */}
                <div className="flex justify-end pt-4 border-t border-[var(--border)] [&>button]:h-auto [&>button]:min-h-11 [&>button]:w-full sm:[&>button]:w-auto [&>button>span]:whitespace-normal">
                  <Button
                    onClick={handleSaveInterview}
                    isLoading={savingInterview}
                    leftIcon={!savingInterview ? <Save size={16} /> : undefined}
                    disabled={totalWeight !== 100 || !interviewChanged}
                  >
                    {existingPromptKeys.has('interview-start') ? 'Update' : 'Save'} Interview Prompt
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Budget, pitch and per-round scoring. Below the prompts because it is
          the less-often-changed half: a recruiter iterates on wording far more
          than on how many questions the interview asks. */}
      {selectedPrefix && <InterviewRoundSettingsPanel jobPrefix={selectedPrefix} jobSkills={jobs.find((j) => j.jobPrefix === selectedPrefix)?.keySkills} />}
      </>
      )}
    </div>
  );
}
