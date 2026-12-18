import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  Plus,
  Save,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { ENDPOINTS } from '@/config/api.endpoints';
import { ROUTES } from '@/config/routes';
import { showcaseService } from '@/services/showcase.service';
import { extractApiError } from '@/services/api.service';
import { parseProjectPoints, serializeProjectPoints } from '@/utils/showcasePoints';
import type {
  CustomShowcaseSection,
  ProjectSocialLink,
  ShowcaseProfile,
} from '@/types/showcase.types';

interface SkillCategoryGroup {
  category: string;
  skills: string[];
  draft: string;
}

const CORE_SKILL_CATEGORIES = ['Frontend', 'Backend', 'Database'] as const;

const SUGGESTED_SKILL_CATEGORIES = [
  'Languages',
  'Cloud & DevOps',
  'AI & Integrations',
  'ERP / Low-Code',
  'Core CS',
  'Testing',
  'Other',
] as const;

const SKILL_PLACEHOLDERS: Record<string, string> = {
  Frontend: 'e.g. React JS, Angular',
  Backend: 'e.g. Spring Boot, Microservices',
  Database: 'e.g. MySQL, Oracle SQL',
  Languages: 'e.g. Java, TypeScript, SQL',
  'Cloud & DevOps': 'e.g. AWS, Docker, CI/CD, Git',
  'AI & Integrations': 'e.g. OpenAI GPT API, Twilio API',
  'ERP / Low-Code': 'e.g. Zoho Creator (Deluge)',
  'Core CS': 'e.g. OOP, Data Structures',
  Testing: 'e.g. JUnit, Playwright',
  Other: 'e.g. System Design, Agile',
};

function createDefaultSkillGroups(): SkillCategoryGroup[] {
  return CORE_SKILL_CATEGORIES.map((category) => ({
    category,
    skills: [],
    draft: '',
  }));
}

interface ShowcaseProfileEditorProps {
  mode: 'candidate' | 'admin';
  targetEmail?: string;
}

/**
 * Reusable Showcase Portfolio & Intro Video Editor.
 *
 * - `candidate` mode: lets the signed-in candidate update education, city, DOB,
 *   skills, strengths, projects/social links, custom sections, and intro video.
 * - `admin` mode: lets ADMIN / SUPER_ADMIN edit any candidate's showcase details,
 *   upload a video, and publish/unpublish the standalone public URL (`/showcase/:slug`).
 */
export function ShowcaseProfileEditor({ mode, targetEmail }: ShowcaseProfileEditorProps) {
  const { showToast } = useToast();
  const videoInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [removingVideo, setRemovingVideo] = useState(false);
  const [togglingPublish, setTogglingPublish] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [profile, setProfile] = useState<ShowcaseProfile | null>(null);
  const [headline, setHeadline] = useState('');
  const [highestEducation, setHighestEducation] = useState('');
  const [city, setCity] = useState('');
  const [skillGroups, setSkillGroups] = useState<SkillCategoryGroup[]>(createDefaultSkillGroups);
  const [customCategoryDraft, setCustomCategoryDraft] = useState('');
  const [strengths, setStrengths] = useState<string[]>([]);
  const [strengthDraft, setStrengthDraft] = useState('');
  const [projects, setProjects] = useState<ProjectSocialLink[]>([]);
  const [projectPointDrafts, setProjectPointDrafts] = useState<Record<number, string>>({});
  const [customSections, setCustomSections] = useState<CustomShowcaseSection[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const hydrateForm = useCallback((data: ShowcaseProfile) => {
    const legacy = data as ShowcaseProfile & { public?: boolean };
    setProfile({
      ...data,
      isPublic: Boolean(legacy.isPublic ?? legacy.public),
    });
    setHeadline(data.headline ?? '');
    setHighestEducation(data.highestEducation ?? '');
    setCity(data.city ?? '');
    const grouped = new Map<string, string[]>();
    for (const core of CORE_SKILL_CATEGORIES) {
      grouped.set(core, []);
    }

    const addUniqueSkill = (categoryName: string, skill: string) => {
      const existingKey = Array.from(grouped.keys()).find(
        (k) => k.toLowerCase() === categoryName.toLowerCase(),
      );
      const targetKey = existingKey ?? categoryName;
      const list = grouped.get(targetKey) ?? [];
      if (!list.some((item) => item.toLowerCase() === skill.toLowerCase())) {
        list.push(skill);
      }
      grouped.set(targetKey, list);
    };

    for (const raw of data.technicalSkills ?? []) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx > 0 && colonIdx <= 40) {
        const category = trimmed.slice(0, colonIdx).trim();
        const skill = trimmed.slice(colonIdx + 1).trim();
        if (category && skill) {
          addUniqueSkill(category, skill);
          continue;
        }
      }
      // Legacy uncategorized skill defaults based on common keywords
      if (/^(java|spring|node|python|django|express|c#|go|php)/i.test(trimmed)) {
        addUniqueSkill('Backend', trimmed);
      } else if (/^(mysql|postgres|sql|mongo|redis|oracle|sqlite|mariadb)/i.test(trimmed)) {
        addUniqueSkill('Database', trimmed);
      } else {
        addUniqueSkill('Other', trimmed);
      }
    }

    setSkillGroups(
      Array.from(grouped.entries()).map(([category, skills]) => ({
        category,
        skills,
        draft: '',
      })),
    );
    setCustomCategoryDraft('');
    setStrengths(data.strengths ?? []);
    setStrengthDraft('');
    setProjects(data.projectsAndSocial ?? []);
    setProjectPointDrafts({});
    setCustomSections(data.customSections ?? []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    const request =
      mode === 'admin' && targetEmail
        ? showcaseService.getAdminShowcase(targetEmail)
        : showcaseService.getMyShowcase();

    request
      .then((data) => {
        if (!cancelled) hydrateForm(data);
      })
      .catch((err) => {
        if (cancelled) return;
        const apiErr = extractApiError(err);
        const msg =
          apiErr.status === 404
            ? 'Showcase API (/api/showcase/**) is not deployed on this backend server yet (404). Deploy the updated backend or use staging/local API.'
            : apiErr.message || 'Could not load public showcase details.';
        setLoadError(msg);
        showToast(msg, 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode, targetEmail, hydrateForm, showToast]);

  const addToList = (
    draft: string,
    setDraft: (v: string) => void,
    list: string[],
    setList: React.Dispatch<React.SetStateAction<string[]>>,
    errorKey?: string,
  ) => {
    const val = draft.trim();
    if (!val) return;
    if (!list.some((item) => item.toLowerCase() === val.toLowerCase())) {
      setList((prev) => [...prev, val]);
    }
    setDraft('');
    if (errorKey && fieldErrors[errorKey]) {
      setFieldErrors((prev) => ({ ...prev, [errorKey]: '' }));
    }
  };

  const addSkillToGroup = (category: string) => {
    setSkillGroups((prev) =>
      prev.map((group) => {
        if (group.category !== category) return group;
        const val = group.draft.trim();
        if (!val) return group;
        const exists = group.skills.some((item) => item.toLowerCase() === val.toLowerCase());
        return {
          ...group,
          skills: exists ? group.skills : [...group.skills, val],
          draft: '',
        };
      }),
    );
    if (fieldErrors.skills) {
      setFieldErrors((prev) => ({ ...prev, skills: '' }));
    }
  };

  const addSkillCategory = (rawCategory: string) => {
    const category = rawCategory.trim().replace(/:/g, '');
    if (!category) return;
    setSkillGroups((prev) => {
      if (prev.some((g) => g.category.toLowerCase() === category.toLowerCase())) {
        return prev;
      }
      return [...prev, { category, skills: [], draft: '' }];
    });
    setCustomCategoryDraft('');
  };

  const removeSkillCategory = (category: string) => {
    setSkillGroups((prev) => prev.filter((g) => g.category !== category));
  };

  const handleSave = async () => {
    // Include any pending text typed into inputs even if + wasn't clicked yet
    const combinedTechnicalSkills = skillGroups.flatMap((group) => {
      const finalSkills = group.draft.trim()
        ? Array.from(new Set([...group.skills, group.draft.trim()]))
        : group.skills;
      return finalSkills.map((s) => `${group.category}: ${s}`);
    });

    const finalStrengths = strengthDraft.trim()
      ? Array.from(new Set([...strengths, strengthDraft.trim()]))
      : strengths;

    const errors: Record<string, string> = {};

    if (!headline.trim()) errors.headline = 'Headline / Role Title is required.';
    if (!highestEducation.trim()) errors.highestEducation = 'Highest Education is required.';
    if (!city.trim()) errors.city = 'City is required.';
    if (combinedTechnicalSkills.length === 0) {
      errors.skills = 'Please add at least one skill (Frontend, Backend, Database, or Other).';
    }
    if (finalStrengths.length === 0) errors.strengths = 'Please add at least one strength.';

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      showToast('Please fill in all required (*) fields.', 'warning');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        headline: headline.trim(),
        highestEducation: highestEducation.trim(),
        city: city.trim(),
        technicalSkills: combinedTechnicalSkills,
        strengths: finalStrengths,
        projectsAndSocial: projects
          .map((p, idx) => {
            const pending = parseProjectPoints(projectPointDrafts[idx]);
            const existing = parseProjectPoints(p.description);
            const combined = [...existing, ...pending];
            return {
              label: p.label.trim(),
              url: '',
              description: combined.length > 0 ? serializeProjectPoints(combined) : '',
            };
          })
          .filter((p) => p.label),
        customSections: customSections
          .map((sec) => ({
            title: sec.title.trim(),
            items: sec.items.map((item) => item.trim()).filter(Boolean),
          }))
          .filter((sec) => sec.title || sec.items.length > 0),
      };

      const updated =
        mode === 'admin' && targetEmail
          ? await showcaseService.updateAdminShowcase(targetEmail, payload)
          : await showcaseService.updateMyShowcase(payload);

      hydrateForm(updated);
      showToast('Showcase profile saved.', 'success');
    } catch {
      showToast('Failed to save showcase profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleVideoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 150 * 1024 * 1024) {
      showToast('Please select a video smaller than 150 MB.', 'warning');
      return;
    }

    setUploadingVideo(true);
    try {
      const updated =
        mode === 'admin' && targetEmail
          ? await showcaseService.uploadAdminVideo(targetEmail, file)
          : await showcaseService.uploadMyVideo(file);

      hydrateForm(updated);
      showToast('Intro video uploaded successfully.', 'success');
    } catch {
      showToast('Video upload failed. Supported formats: MP4, WebM, MOV.', 'error');
    } finally {
      setUploadingVideo(false);
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  };

  const handleRemoveVideo = async () => {
    if (!profile?.hasVideo || removingVideo) return;
    setRemovingVideo(true);
    try {
      const updated =
        mode === 'admin' && targetEmail
          ? await showcaseService.removeAdminVideo(targetEmail)
          : await showcaseService.removeMyVideo();
      hydrateForm(updated);
      showToast('Intro video removed.', 'success');
    } catch (err) {
      const apiErr = extractApiError(err);
      showToast(apiErr.message || 'Failed to remove intro video.', 'error');
    } finally {
      setRemovingVideo(false);
    }
  };

  const handleTogglePublish = async () => {
    if (mode !== 'admin' || !targetEmail || !profile) return;
    setTogglingPublish(true);
    try {
      const nextPublic = !profile.isPublic;
      const updated = await showcaseService.publishShowcase(targetEmail, nextPublic);
      hydrateForm(updated);
      showToast(
        nextPublic ? 'Candidate profile is now public.' : 'Candidate profile is now private.',
        'success',
      );
    } catch {
      showToast('Failed to update public visibility.', 'error');
    } finally {
      setTogglingPublish(false);
    }
  };

  const publicPath = profile ? ROUTES.PUBLIC.publicProfile(profile.publicSlug) : '';
  const publicFullUrl = publicPath ? `${window.location.origin}${publicPath}` : '';
  const directoryFullUrl = `${window.location.origin}${ROUTES.PUBLIC.PUBLIC_SHOWCASE}`;

  const previewVideoUrl =
    profile?.hasVideo
      ? showcaseService.resolveMediaUrl(
          mode === 'admin' && targetEmail
            ? ENDPOINTS.SHOWCASE.ADMIN_USER_VIDEO(targetEmail)
            : ENDPOINTS.SHOWCASE.MY_VIDEO,
        )
      : null;

  const copyPublicUrl = async () => {
    if (!publicFullUrl) return;
    try {
      await navigator.clipboard.writeText(publicFullUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      showToast('Could not copy link.', 'warning');
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
        </CardContent>
      </Card>
    );
  }

  if (loadError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Public Showcase Profile, Skills &amp; Intro Video</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-xl border border-[var(--error)]/40 bg-[var(--surface1)] p-4 text-sm text-[var(--textSecondary)]">
            {loadError}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Public Showcase Profile, Skills &amp; Intro Video</CardTitle>
            <p className="mt-1 text-xs text-[var(--textSecondary)]">
              {mode === 'admin'
                ? 'Edit candidate showcase details, upload an intro video, and publish a standalone public link.'
                : 'Add your skills, strengths, custom sections, and intro video. An administrator controls when your public link goes live.'}
            </p>
          </div>
          {profile && (
            <div className="flex flex-wrap items-center gap-2">
              {profile.isPublic ? (
                <Badge variant="success" size="sm">
                  <Globe className="mr-1 h-3 w-3" />
                  Public
                </Badge>
              ) : (
                <Badge variant="warning" size="sm">
                  <Lock className="mr-1 h-3 w-3" />
                  Private
                </Badge>
              )}
              {mode === 'admin' && (
                <Button
                  type="button"
                  size="sm"
                  variant={profile.isPublic ? 'danger' : 'primary'}
                  disabled={togglingPublish}
                  onClick={handleTogglePublish}
                >
                  {togglingPublish
                    ? 'Updating...'
                    : profile.isPublic
                      ? 'Make Private'
                      : 'Make Public & Publish'}
                </Button>
              )}
            </div>
          )}
        </div>

        {profile?.isPublic && publicFullUrl && (
          <div className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="truncate font-medium text-emerald-900">
                Profile Link: {publicFullUrl}
              </span>
              <div className="flex items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={copyPublicUrl}>
                  {copiedUrl ? (
                    <>
                      <Check className="mr-1 h-3.5 w-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="mr-1 h-3.5 w-3.5" />
                      Copy Link
                    </>
                  )}
                </Button>
                <a
                  href={publicPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primaryHover)]"
                >
                  Open Profile
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/80 pt-2">
              <span className="truncate text-emerald-800">
                All Public Profiles Directory: {directoryFullUrl}
              </span>
              <a
                href={ROUTES.PUBLIC.PUBLIC_SHOWCASE}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-emerald-800 underline hover:text-emerald-950"
              >
                Open Directory
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Core Showcase Info with Clear buttons */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input
            label="Headline / Role Title"
            required
            placeholder="e.g. Full-Stack Java & React Developer"
            value={headline}
            error={fieldErrors.headline}
            rightIcon={
              headline ? (
                <button
                  type="button"
                  aria-label="Clear Headline"
                  onClick={() => setHeadline('')}
                  className="rounded p-0.5 text-[var(--textTertiary)] hover:text-[var(--error)]"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : undefined
            }
            onChange={(e) => {
              setHeadline(e.target.value);
              if (fieldErrors.headline) setFieldErrors((prev) => ({ ...prev, headline: '' }));
            }}
          />
          <Input
            label="Highest Education"
            required
            placeholder="e.g. Bachelors of Engineering"
            value={highestEducation}
            error={fieldErrors.highestEducation}
            rightIcon={
              highestEducation ? (
                <button
                  type="button"
                  aria-label="Clear Highest Education"
                  onClick={() => setHighestEducation('')}
                  className="rounded p-0.5 text-[var(--textTertiary)] hover:text-[var(--error)]"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : undefined
            }
            onChange={(e) => {
              setHighestEducation(e.target.value);
              if (fieldErrors.highestEducation) {
                setFieldErrors((prev) => ({ ...prev, highestEducation: '' }));
              }
            }}
          />
          <Input
            label="City"
            required
            placeholder="e.g. Hyderabad"
            value={city}
            error={fieldErrors.city}
            rightIcon={
              city ? (
                <button
                  type="button"
                  aria-label="Clear City"
                  onClick={() => setCity('')}
                  className="rounded p-0.5 text-[var(--textTertiary)] hover:text-[var(--error)]"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : undefined
            }
            onChange={(e) => {
              setCity(e.target.value);
              if (fieldErrors.city) setFieldErrors((prev) => ({ ...prev, city: '' }));
            }}
          />
        </div>

        {/* Categorized Technical Skills (Core + Custom Categories) */}
        <div className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[var(--text)]">
              Technical Skills<span className="text-[var(--error)] ml-0.5">*</span>
            </span>
            <div className="flex items-center gap-3">
              <span className="text-xs text-[var(--textSecondary)]">
                Add one skill at a time with + or add more categories below
              </span>
              {skillGroups.some((g) => g.skills.length > 0 || g.draft.trim()) && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setSkillGroups((prev) =>
                      prev.map((g) => ({ ...g, skills: [], draft: '' })),
                    )
                  }
                >
                  Clear All
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {skillGroups.map((group) => {
              const isCore = (CORE_SKILL_CATEGORIES as readonly string[]).includes(group.category);
              return (
                <div
                  key={group.category}
                  className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                      {group.category}
                    </label>
                    {!isCore && (
                      <button
                        type="button"
                        aria-label={`Remove ${group.category} category`}
                        onClick={() => removeSkillCategory(group.category)}
                        className="text-xs text-[var(--textTertiary)] hover:text-[var(--error)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      placeholder={SKILL_PLACEHOLDERS[group.category] ?? `e.g. ${group.category} skill`}
                      value={group.draft}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSkillGroups((prev) =>
                          prev.map((g) =>
                            g.category === group.category ? { ...g, draft: val } : g,
                          ),
                        );
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addSkillToGroup(group.category);
                        }
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => addSkillToGroup(group.category)}
                      aria-label={`Add ${group.category} skill`}
                      className="h-11 px-3.5"
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                  {group.skills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {group.skills.map((skill, idx) => (
                        <span
                          key={`${group.category}-${skill}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface1)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
                        >
                          <span>{skill}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${skill}`}
                            onClick={() =>
                              setSkillGroups((prev) =>
                                prev.map((g) =>
                                  g.category === group.category
                                    ? { ...g, skills: g.skills.filter((_, i) => i !== idx) }
                                    : g,
                                ),
                              )
                            }
                            className="text-[var(--textTertiary)] hover:text-[var(--error)]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add more skill categories (quick-pick presets + custom category) */}
          <div className="space-y-2.5 border-t border-[var(--border)] pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-[var(--textSecondary)]">
                Add category:
              </span>
              {SUGGESTED_SKILL_CATEGORIES.filter(
                (preset) =>
                  !skillGroups.some((g) => g.category.toLowerCase() === preset.toLowerCase()),
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => addSkillCategory(preset)}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
                >
                  <Plus className="h-3 w-3" />
                  {preset}
                </button>
              ))}
            </div>
            <div className="flex max-w-sm items-center gap-2">
              <Input
                placeholder="Or custom category (e.g. Mobile, Security)"
                value={customCategoryDraft}
                onChange={(e) => setCustomCategoryDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkillCategory(customCategoryDraft);
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => addSkillCategory(customCategoryDraft)}
                className="h-11 shrink-0 px-3"
              >
                <Plus className="mr-1 h-3.5 w-3.5" />
                Category
              </Button>
            </div>
          </div>

          {fieldErrors.skills && (
            <p className="text-xs text-[var(--error)]">{fieldErrors.skills}</p>
          )}
        </div>

        {/* Strengths with + Add Button */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="block text-sm font-medium text-[var(--text)]">
              Strengths<span className="text-[var(--error)] ml-0.5">*</span>
            </label>
            {(strengths.length > 0 || strengthDraft.trim()) && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setStrengths([]);
                  setStrengthDraft('');
                }}
              >
                Clear All
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Input
              placeholder="e.g. Problem Solving"
              value={strengthDraft}
              onChange={(e) => setStrengthDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addToList(strengthDraft, setStrengthDraft, strengths, setStrengths, 'strengths');
                }
              }}
            />
            <Button
              type="button"
              size="sm"
              onClick={() =>
                addToList(strengthDraft, setStrengthDraft, strengths, setStrengths, 'strengths')
              }
              aria-label="Add strength"
              className="h-11 px-3.5"
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          {strengths.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {strengths.map((strength, idx) => (
                <span
                  key={`${strength}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface1)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
                >
                  <span>{strength}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${strength}`}
                    onClick={() =>
                      setStrengths((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-[var(--textTertiary)] hover:text-[var(--error)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
          {fieldErrors.strengths && (
            <p className="text-xs text-[var(--error)]">{fieldErrors.strengths}</p>
          )}
        </div>

        {/* Intro Video Upload */}
        <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Video className="h-4 w-4 text-[var(--primary)]" />
              <span className="text-sm font-semibold text-[var(--text)]">
                Self-Introduction Video (Myself)<span className="text-[var(--error)] ml-0.5">*</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={videoInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/x-matroska"
                className="hidden"
                onChange={handleVideoChange}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={uploadingVideo || removingVideo}
                onClick={() => videoInputRef.current?.click()}
              >
                {uploadingVideo ? (
                  <>
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <Upload className="mr-1.5 h-4 w-4" />
                    {profile?.hasVideo ? 'Replace Video' : 'Upload Video'}
                  </>
                )}
              </Button>
              {profile?.hasVideo && (
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  disabled={uploadingVideo || removingVideo}
                  onClick={handleRemoveVideo}
                >
                  <Trash2 className="mr-1.5 h-4 w-4" />
                  {removingVideo ? 'Removing...' : 'Remove Video'}
                </Button>
              )}
            </div>
          </div>

          {previewVideoUrl ? (
            <video
              src={previewVideoUrl}
              controls
              playsInline
              preload="metadata"
              className="max-h-64 w-full rounded-lg bg-black"
            />
          ) : (
            <p className="text-xs text-[var(--textSecondary)]">
              No intro video uploaded yet. Upload an MP4 or WebM video introducing yourself.
            </p>
          )}
        </div>

        {/* Projects (Project Name + Description) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--text)]">
              Projects
            </h3>
            <div className="flex items-center gap-2">
              {projects.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setProjects([]);
                    setProjectPointDrafts({});
                  }}
                >
                  Clear All
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setProjects((prev) => [...prev, { label: '', url: '', description: '' }])
                }
              >
                <Plus className="mr-1 h-3.5 w-3.5" />
                Add Project
              </Button>
            </div>
          </div>
          {projects.map((proj, idx) => {
            const points = parseProjectPoints(proj.description);
            const updatePoints = (nextPoints: string[]) => {
              setProjects((prev) =>
                prev.map((item, i) =>
                  i === idx ? { ...item, description: serializeProjectPoints(nextPoints) } : item,
                ),
              );
            };
            const addPointFromText = (rawText: string) => {
              const newPoints = parseProjectPoints(rawText);
              if (newPoints.length === 0) return;
              updatePoints([...points, ...newPoints]);
              setProjectPointDrafts((prev) => ({ ...prev, [idx]: '' }));
            };

            return (
              <div
                key={idx}
                className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-4"
              >
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <Input
                      placeholder="Project Name (e.g. RightPath AI Assessment Platform)"
                      value={proj.label}
                      onChange={(e) =>
                        setProjects((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, label: e.target.value, url: '' } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label="Remove project"
                    onClick={() => {
                      setProjects((prev) => prev.filter((_, i) => i !== idx));
                      setProjectPointDrafts({});
                    }}
                  >
                    <Trash2 className="h-4 w-4 text-[var(--error)]" />
                  </Button>
                </div>

                {/* Point-by-point list matching how it displays on the public showcase */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                      Key Points ({points.length})
                    </span>
                    <span className="text-[11px] text-[var(--textTertiary)]">
                      Each point displays as a bullet on the public showcase
                    </span>
                  </div>

                  {points.length > 0 && (
                    <ul className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5">
                      {points.map((point, pIdx) => (
                        <li key={pIdx} className="flex items-start gap-2">
                          <span className="mt-2.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[var(--primary)]" />
                          <input
                            type="text"
                            value={point}
                            onChange={(e) => {
                              const next = [...points];
                              next[pIdx] = e.target.value;
                              updatePoints(next);
                            }}
                            className="flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-sm text-[var(--text)] hover:border-[var(--border)] focus:border-[var(--primary)] focus:bg-[var(--surface1)] focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label="Remove point"
                            onClick={() => updatePoints(points.filter((_, i) => i !== pIdx))}
                            className="mt-1.5 rounded p-0.5 text-[var(--textTertiary)] hover:text-[var(--error)]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="flex items-center gap-2">
                    <Input
                      placeholder="Add a point (or paste bullet/paragraph text to auto-split)..."
                      value={projectPointDrafts[idx] ?? ''}
                      onChange={(e) =>
                        setProjectPointDrafts((prev) => ({ ...prev, [idx]: e.target.value }))
                      }
                      onPaste={(e) => {
                        const pasted = e.clipboardData.getData('text');
                        const split = parseProjectPoints(pasted);
                        if (split.length > 1 || pasted.includes('\n')) {
                          e.preventDefault();
                          addPointFromText(pasted);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addPointFromText(projectPointDrafts[idx] ?? '');
                        }
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => addPointFromText(projectPointDrafts[idx] ?? '')}
                      aria-label="Add project point"
                      className="h-11 shrink-0 px-3.5"
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Custom Sections */}
        <div className="space-y-3 border-t border-[var(--border)] pt-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text)]">Custom Profile Sections</h3>
              <p className="text-xs text-[var(--textSecondary)]">
                Add extra sections such as Certifications, Languages, or Achievements.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setCustomSections((prev) => [...prev, { title: '', items: [''] }])
              }
            >
              <Plus className="mr-1 h-3.5 w-3.5" />
              Add Section
            </Button>
          </div>

          {customSections.map((section, sIdx) => (
            <div
              key={sIdx}
              className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-4"
            >
              <div className="flex items-center gap-2">
                <Input
                  placeholder="Section Title (e.g. Certifications)"
                  value={section.title}
                  onChange={(e) =>
                    setCustomSections((prev) =>
                      prev.map((sec, i) => (i === sIdx ? { ...sec, title: e.target.value } : sec)),
                    )
                  }
                />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setCustomSections((prev) => prev.filter((_, i) => i !== sIdx))
                  }
                >
                  <Trash2 className="h-4 w-4 text-[var(--error)]" />
                </Button>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[var(--textSecondary)]">
                  Items (one per line)
                </label>
                <textarea
                  rows={3}
                  value={section.items.join('\n')}
                  onChange={(e) =>
                    setCustomSections((prev) =>
                      prev.map((sec, i) =>
                        i === sIdx ? { ...sec, items: e.target.value.split('\n') } : sec,
                      ),
                    )
                  }
                  placeholder="AWS Certified Cloud Practitioner&#10;Oracle Java SE 17 Developer"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                />
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end pt-2">
          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving Showcase...
              </>
            ) : (
              <>
                <Save className="mr-2 h-4 w-4" />
                Save Showcase Details
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
