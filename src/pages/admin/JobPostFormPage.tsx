import { useState, useEffect, useMemo } from "react";
import { useForm, type DefaultValues } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Send,
  Briefcase,
  CheckCircle,
  Save,
  ArrowLeft,
  Loader2,
  Pencil,
} from "lucide-react";
import { jobPostSchema, jobEditSchema, sanitizeExperience, sanitizeSalary } from "@/config/validation";
import {
  jobService,
  isEndpointMissing,
  createdJobPrefix,
} from "@/services/job.service";
import { extractApiError } from "@/services/api.service";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/Card";
import { ShareJobLink } from "@/components/admin/ShareJobLink";
import { MESSAGES } from "@/config/messages";
import { ROUTES } from "@/config/routes";
import { JOB_TYPES, canonicalJobType } from "@/utils/job.utils";
import type { JobPostDTO } from "@/types/job.types";

import { JobSkillWeights } from '@/components/admin/JobSkillWeights';
import { emptySkillWeights, validateSkillWeights } from '@/utils/skill-weights';
import { promptService } from '@/services/prompt.service';

type JobPostFormData = z.infer<typeof jobPostSchema>;

// Single source of truth — the same list the dashboard and filters group by.
const JOB_TYPE_OPTIONS = [
  { value: "", label: "Select job type" },
  ...JOB_TYPES.map((t) => ({ value: t, label: t })),
];

/** Today's local date as `YYYY-MM-DD` for a date input `min`. */
function localDateToday(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

// Keystrokes that would produce a non-integer opening count.
const BLOCKED_NUMBER_KEYS = new Set([".", ",", "e", "E", "+", "-"]);

// DefaultValues, not the full form type, so a field can start empty: the admin must type the number of openings
// rather than inherit a pre-filled 1 they may not notice. Left empty, the schema says "Number of openings is required".
const EMPTY_FORM: DefaultValues<JobPostFormData> = {
  jobPrefix: "",
  jobTitle: "",
  companyName: "",
  location: "",
  jobDescription: "",
  keySkills: "",
  experience: "",
  education: "",
  salaryRange: "",
  jobType: "",
  industry: "",
  department: "",
  role: "",
  numberOfOpenings: undefined,
  applicationDeadline: "",
};

/** The deadline arrives as a LocalDate or an ISO timestamp — the input wants `YYYY-MM-DD`. */
function toDateInput(value?: string): string {
  if (!value) return "";
  return value.slice(0, 10);
}

function toFormValues(job: JobPostDTO): JobPostFormData {
  return {
    jobPrefix: job.jobPrefix ?? "",
    jobTitle: job.jobTitle ?? "",
    companyName: job.companyName ?? "",
    location: job.location ?? "",
    jobDescription: job.jobDescription ?? "",
    keySkills: job.keySkills ?? "",
    experience: job.experience ?? "",
    education: job.education ?? "",
    salaryRange: job.salaryRange ?? "",
    // Canonicalised so a legacy "Full-time" preselects the "Full-Time" option
    // and saving writes the standard spelling back.
    jobType: job.jobType?.trim() ? canonicalJobType(job.jobType) : "",
    industry: job.industry ?? "",
    department: job.department ?? "",
    role: job.role ?? "",
    numberOfOpenings: job.numberOfOpenings ?? 1,
    applicationDeadline: toDateInput(job.applicationDeadline),
  };
}

/**
 * Create and edit share this form. Edit mode is entered via
 * `/admin/jobs/:jobPrefix/edit`; the job is handed over in router state from the
 * jobs list, and refetched by prefix on a hard reload.
 */
export function JobPostFormPage() {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { jobPrefix: editPrefix } = useParams<{ jobPrefix: string }>();
  const isEdit = !!editPrefix;
  // The same form, read-only: the whole job as it was filled in, with Edit one click away.
  const isView = isEdit && location.pathname.endsWith("/view");

  const [skillWeights, setSkillWeights] = useState(emptySkillWeights);
  const [pendingWeightsPrefix, setPendingWeightsPrefix] = useState<string | null>(null);
  /** The weightage as it was loaded on an edit, so a change to it alone still enables saving. */
  const [loadedWeights, setLoadedWeights] = useState<string>('[]');
  const weightsChanged = isEdit && JSON.stringify(skillWeights.map(row => [row.categoryName.trim(), row.weight])) !== loadedWeights;
  const [submitting, setSubmitting] = useState(false);
  // Job prefix of the most recently created job — drives the share-link panel.
  const [createdPrefix, setCreatedPrefix] = useState<string | null>(null);
  // Computed once on mount so the deadline floor doesn't drift each render.
  const [minDeadline] = useState(localDateToday);

  const [job, setJob] = useState<JobPostDTO | null>(
    (location.state as { job?: JobPostDTO } | null)?.job ?? null,
  );
  const [loadingJob, setLoadingJob] = useState(isEdit && !job);

  // A job saved with a type outside the standard list keeps it as an extra
  // option — otherwise the select would silently blank an unrecognised value.
  const jobTypeOptions = useMemo(() => {
    const current = job?.jobType?.trim() ? canonicalJobType(job.jobType) : "";
    const isCustom = !!current && !JOB_TYPES.some((t) => t === current);
    return isCustom
      ? [
          ...JOB_TYPE_OPTIONS,
          { value: current, label: `${current} (existing)` },
        ]
      : JOB_TYPE_OPTIONS;
  }, [job?.jobType]);

  // An expired posting keeps its original deadline so a typo fix doesn't force
  // the admin to reopen applications.
  const schema = useMemo(
    () =>
      isEdit
        ? jobEditSchema(toDateInput(job?.applicationDeadline))
        : jobPostSchema,
    [isEdit, job?.applicationDeadline],
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isValid, isDirty },
  } = useForm<JobPostFormData>({
    resolver: zodResolver(schema),
    mode: "onChange",
    defaultValues: job ? toFormValues(job) : EMPTY_FORM,
  });

  // Deep-linked or reloaded edit page: the list isn't in memory, so find the job.
  useEffect(() => {
    if (!isEdit || job) return;
    let cancelled = false;
    (async () => {
      setLoadingJob(true);
      try {
        const res = await jobService.getAllJobs();
        const found = (res.data ?? []).find((j) => j.jobPrefix === editPrefix);
        if (cancelled) return;
        if (!found) {
          showToast(MESSAGES.admin.jobPost.notFound, "error");
          navigate(ROUTES.ADMIN.JOBS);
          return;
        }
        setJob(found);
        reset(toFormValues(found));
      } catch {
        // Error toast auto-handled by the API interceptor.
      } finally {
        if (!cancelled) setLoadingJob(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, editPrefix]);

  // An edited job shows the weightage it already has. Only a list that names the job's own skills is shown as one: the
  // broad scoring categories older jobs carry ("Technical Skills") are not skill weights and are left alone.
  useEffect(() => {
    if (!isEdit || !job?.jobPrefix) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await promptService.getEvaluationCategories(job.jobPrefix, undefined, { silent: true });
        const rows = (res.data ?? []).filter(c => c.categoryName);
        const skills = new Set((job.keySkills ?? '').split(/[,;\n\r|]+/).map(skill => skill.trim().toLowerCase()).filter(Boolean));
        if (cancelled || !rows.length || !rows.every(c => skills.has(c.categoryName.trim().toLowerCase()))) return;
        const loaded = rows.map(c => ({ categoryName: c.categoryName, weight: c.weight, description: c.description ?? '' }));
        setSkillWeights(loaded);
        setLoadedWeights(JSON.stringify(loaded.map(row => [row.categoryName.trim(), row.weight])));
      } catch {
        // Best effort: the form still saves the job without it.
      }
    })();
    return () => { cancelled = true; };
  }, [isEdit, job?.jobPrefix, job?.keySkills]);

  async function onSubmit(data: JobPostFormData) {
    if (submitting) return;
    if (!isEdit || weightsChanged || skillWeights.length > 0) {
      const weightError = validateSkillWeights(skillWeights);
      if (weightError) { showToast(weightError, 'error'); return; }
      const required = [...new Set(data.keySkills.split(/[,;\n\r|]+/).map(skill => skill.trim().toLowerCase()).filter(Boolean))];
      const names = skillWeights.map(row => row.categoryName.trim().toLowerCase());
      if (isEdit && loadedWeights !== '[]' && names.length === 0) {
        showToast('Skill weights cannot be removed here. Adjust them so they total 100%.', 'error');
        return;
      }
      if (names.length && (names.length !== required.length || required.some(skill => !names.includes(skill)))) {
        showToast('Add every skill from the Skills field exactly once so all required skills receive a weight.', 'error');
        return;
      }
    }
    // Defense in depth: never let a past deadline reach the backend, even if the
    // form's validity state slips (schema + min attribute already guard the UI).
    // On an edit, an untouched already-past deadline is allowed through.
    const unchangedDeadline =
      isEdit &&
      data.applicationDeadline === toDateInput(job?.applicationDeadline);
    const deadline = new Date(`${data.applicationDeadline}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (
      Number.isNaN(deadline.getTime()) ||
      (!unchangedDeadline && deadline.getTime() < today.getTime())
    ) {
      showToast(MESSAGES.admin.jobPost.deadlineInPast, "error");
      return;
    }

    setSubmitting(true);
    try {
      if (isEdit) {
        if (job?.id == null) {
          showToast(MESSAGES.admin.jobPost.updateNoId, "error");
          return;
        }
        // The prefix is the key applications and assessments hang off — send the
        // stored one back untouched.
        await jobService.updateJob(job.id, {
          ...job,
          ...data,
          jobPrefix: job.jobPrefix,
        });
        if (weightsChanged && skillWeights.length) {
          try {
            await promptService.saveEvaluationCategories({ jobPrefix: job.jobPrefix,
              categories: skillWeights.map(row => ({ ...row, categoryName: row.categoryName.trim(), jobPrefix: job.jobPrefix })) });
          } catch {
            showToast('The job was updated, but its skill weights could not be saved. Open it again and retry.', 'error');
            return;
          }
        }
        showToast(MESSAGES.admin.jobPost.updated, "success");
        navigate(ROUTES.ADMIN.JOBS);
        return;
      }

      const prefix = pendingWeightsPrefix ?? createdJobPrefix((await jobService.createJob(data)).data);
      const configured = skillWeights;
      if (!prefix && configured.length) {
        showToast('Job created, but its identifier was missing. Configure weights from Manage AI Prompts for the created job.', 'warning');
        reset();
        setSkillWeights(emptySkillWeights());
        return;
      }
      if (prefix) {
        setPendingWeightsPrefix(prefix);
        try {
          if (configured.length) {
            await promptService.saveEvaluationCategories({ jobPrefix: prefix,
              categories: skillWeights.map(row => ({ ...row, categoryName: row.categoryName.trim(), jobPrefix: prefix })) });
          }
        } catch {
          showToast('Job created, but some weights could not be saved. Retry to finish setup without creating another job.', 'error');
          return;
        }
      }
      setPendingWeightsPrefix(null);
      setCreatedPrefix(prefix);
      showToast(MESSAGES.admin.jobPost.posted, 'success');
      reset();
      setSkillWeights(emptySkillWeights());
    } catch (error) {
      if (isEdit) {
        // updateJob suppresses the auto-toast so a missing route reads as what
        // it is, rather than a bare 404.
        showToast(
          isEndpointMissing(error)
            ? MESSAGES.admin.jobPost.updateUnavailable
            : extractApiError(error).message,
          "error",
        );
      }
      // Create errors are toasted by the API interceptor.
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingJob) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {isEdit && (
        <button
          type="button"
          onClick={() => navigate(ROUTES.ADMIN.JOBS)}
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--textSecondary)] hover:text-[var(--primary)] transition-colors"
        >
          <ArrowLeft size={16} />
          Back to Job Events
        </button>
      )}

      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
          {isView
            ? "View Job Post"
            : isEdit
              ? "Edit Job Post"
              : "Create Job Post"}
        </h1>
        <p className="text-[var(--textSecondary)] mt-1">
          {isView
            ? `All the details of ${job?.jobPrefix ?? editPrefix}, as posted.`
            : isEdit
              ? `Update the details of ${job?.jobPrefix ?? editPrefix}. Changes apply to the live posting immediately.`
              : "Fill in the details below to create a new job posting"}
        </p>
      </div>

      {pendingWeightsPrefix && <div role="alert" className="rounded-lg border border-amber-400 p-4 text-sm">
        Job {pendingWeightsPrefix} was created. Skill weights still need to be saved. Use "Retry saving skill weights" below to finish setup without creating another job.
      </div>}
      {createdPrefix && (
        <Card>
          <CardContent>
            <div className="flex items-start gap-3 pt-5">
              <CheckCircle
                size={22}
                className="mt-0.5 flex-shrink-0 text-green-500"
              />
              <div className="min-w-0 flex-1 space-y-3">
                <div>
                  <p className="font-semibold text-[var(--text)]">
                    Job{" "}
                    <span className="text-[var(--primary)]">
                      {createdPrefix}
                    </span>{" "}
                    created
                  </p>
                  <p className="text-sm text-[var(--textSecondary)]">
                    Share this link so candidates can apply directly.
                  </p>
                </div>
                <ShareJobLink jobPrefix={createdPrefix} />
                <button
                  type="button"
                  onClick={() => setCreatedPrefix(null)}
                  className="text-sm font-medium text-[var(--primary)] hover:underline"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Briefcase size={20} className="text-[var(--primary)]" />
            <CardTitle>Job Details</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            {/* A disabled fieldset switches off every field inside it, so the view cannot drift from the form. */}
            <fieldset
              disabled={isView || submitting || !!pendingWeightsPrefix}
              className="m-0 min-w-0 space-y-6 border-0 p-0"
            >
              {/* Row 1 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Job Prefix"
                  required
                  placeholder="e.g. DEV-2024-001"
                  // Applications, assessments and results are all filed under the
                  // prefix — renaming it would orphan them. `readOnly` rather than
                  // `disabled` so the value still posts back and stays copyable.
                  readOnly={isEdit}
                  className={isEdit ? "opacity-60 cursor-not-allowed" : ""}
                  helperText={
                    isEdit
                      ? "Cannot be changed after creation"
                      : "Letters, numbers, hyphens (-) and underscores (_) only. A number is added automatically, e.g. DEV-2024 becomes DEV-2024-001."
                  }
                  error={errors.jobPrefix?.message}
                  {...register("jobPrefix")}
                />
                <Input
                  label="Job Title"
                  required
                  placeholder="e.g. Senior Software Engineer"
                  error={errors.jobTitle?.message}
                  {...register("jobTitle")}
                />
              </div>

              {/* Row 2 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Company Name"
                  required
                  placeholder="e.g. Acme Corp"
                  error={errors.companyName?.message}
                  {...register("companyName")}
                />
                <Input
                  label="Location"
                  required
                  placeholder="e.g. Hyderabad, India"
                  error={errors.location?.message}
                  {...register("location")}
                />
              </div>

              {/* Job Description */}
              <Textarea
                label="Job Description"
                required
                resizable={false}
                placeholder="Provide a detailed job description..."
                maxLength={3000}
                showCharCount
                error={errors.jobDescription?.message}
                {...register("jobDescription")}
              />

              {/* Row 3 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Skills"
                  required
                  placeholder="e.g. React, Node.js, TypeScript"
                  error={errors.keySkills?.message}
                  {...register("keySkills")}
                />
                <Input
                  label="Experience"
                  required
                  placeholder="e.g. 3-5 years"
                  error={errors.experience?.message}
                  {...register("experience")}
                  onChange={(e) => {
                    e.target.value = sanitizeExperience(e.target.value);
                    void register("experience").onChange(e);
                  }}
                />
              </div>

              <JobSkillWeights value={skillWeights} onChange={setSkillWeights} />

              {/* Row 4 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Education"
                  required
                  placeholder="e.g. B.Tech in CS"
                  error={errors.education?.message}
                  {...register("education")}
                />
                <Input
                  label="Salary"
                  placeholder="e.g. 10-15 LPA"
                  helperText="Optional"
                  error={errors.salaryRange?.message}
                  {...register("salaryRange")}
                  onChange={(e) => {
                    e.target.value = sanitizeSalary(e.target.value);
                    void register("salaryRange").onChange(e);
                  }}
                />
              </div>

              {/* Row 5 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Select
                  label="Job Type"
                  required
                  options={jobTypeOptions}
                  error={errors.jobType?.message}
                  {...register("jobType")}
                />
                <Input
                  label="Industry"
                  placeholder="e.g. Information Technology"
                  helperText="Optional"
                  error={errors.industry?.message}
                  {...register("industry")}
                />
              </div>

              {/* Row 6 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Department"
                  required
                  placeholder="e.g. Engineering"
                  helperText="Used to categorise the job in reporting and candidate search"
                  error={errors.department?.message}
                  {...register("department")}
                />
                <Input
                  label="Role"
                  required
                  placeholder="e.g. Backend Developer"
                  helperText="The role or category this job belongs to. The Job Title above is the name shown everywhere."
                  error={errors.role?.message}
                  {...register("role")}
                />
              </div>

              {/* Row 7 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Number of Openings"
                  required
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  placeholder="e.g. 3"
                  helperText="Whole numbers only"
                  onKeyDown={(e) => {
                    if (BLOCKED_NUMBER_KEYS.has(e.key)) e.preventDefault();
                  }}
                  error={errors.numberOfOpenings?.message}
                  {...register("numberOfOpenings", { valueAsNumber: true })}
                />
                <Input
                  label="Application Deadline"
                  required
                  type="date"
                  // An expired posting may keep its own past date; any new date
                  // must still be today or later.
                  min={isEdit ? undefined : minDeadline}
                  helperText={
                    isEdit
                      ? "Keep as-is, or pick today or later"
                      : "Today or later"
                  }
                  error={errors.applicationDeadline?.message}
                  {...register("applicationDeadline")}
                />
              </div>
            </fieldset>

            {/* Submit */}
            {isView ? (
              <div className="flex flex-col-reverse gap-3 border-t border-[var(--border)] pt-4 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate(ROUTES.ADMIN.JOBS)}
                >
                  Back to Job Events
                </Button>
                <Button
                  type="button"
                  leftIcon={<Pencil size={16} />}
                  onClick={() =>
                    navigate(ROUTES.ADMIN.jobsEdit(editPrefix!), {
                      state: { job },
                    })
                  }
                >
                  Edit Job
                </Button>
              </div>
            ) : (
              <div className="flex flex-col sm:items-end gap-2 pt-4 border-t border-[var(--border)]">
                {!isValid && (
                  <p className="text-sm text-[var(--textSecondary)]">
                    Fill in all required fields (
                    <span className="text-[var(--error)]">*</span>) to enable{" "}
                    {isEdit ? "saving" : "posting"}.
                  </p>
                )}
                {isEdit && isValid && !isDirty && !weightsChanged && (
                  <p className="text-sm text-[var(--textSecondary)]">
                    Change a field to enable saving.
                  </p>
                )}
                {/* Stacked on a phone, inline from sm up, so three actions never
                  run off the edge. */}
                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 w-full">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      isEdit ? navigate(ROUTES.ADMIN.JOBS) : (reset(), setSkillWeights(emptySkillWeights()))
                    }
                    className="w-full sm:w-auto"
                    disabled={submitting || !!pendingWeightsPrefix}
                  >
                    {isEdit ? "Cancel" : "Reset"}
                  </Button>
                  {isEdit && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        reset(job ? toFormValues(job) : EMPTY_FORM)
                      }
                      className="w-full sm:w-auto"
                      disabled={submitting || !isDirty}
                    >
                      Revert Changes
                    </Button>
                  )}
                  <Button
                    type="submit"
                    className="w-full sm:w-auto"
                    isLoading={submitting}
                    disabled={!isValid || submitting || (isEdit && !isDirty && !weightsChanged) || !!validateSkillWeights(skillWeights)}
                    leftIcon={
                      !submitting ? (
                        isEdit ? (
                          <Save size={16} />
                        ) : (
                          <Send size={16} />
                        )
                      ) : undefined
                    }
                  >
                    {isEdit ? "Save Changes" : pendingWeightsPrefix ? "Retry saving skill weights" : "Post Job"}
                  </Button>
                </div>
              </div>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
