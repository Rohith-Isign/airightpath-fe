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
import type {
  CustomShowcaseSection,
  ProjectSocialLink,
  ShowcaseProfile,
} from '@/types/showcase.types';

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
  const [saving, setSaving] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [togglingPublish, setTogglingPublish] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [profile, setProfile] = useState<ShowcaseProfile | null>(null);
  const [headline, setHeadline] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [highestEducation, setHighestEducation] = useState('');
  const [city, setCity] = useState('');
  const [frontendSkills, setFrontendSkills] = useState<string[]>([]);
  const [frontendDraft, setFrontendDraft] = useState('');
  const [backendSkills, setBackendSkills] = useState<string[]>([]);
  const [backendDraft, setBackendDraft] = useState('');
  const [databaseSkills, setDatabaseSkills] = useState<string[]>([]);
  const [databaseDraft, setDatabaseDraft] = useState('');
  const [strengths, setStrengths] = useState<string[]>([]);
  const [strengthDraft, setStrengthDraft] = useState('');
  const [projects, setProjects] = useState<ProjectSocialLink[]>([]);
  const [customSections, setCustomSections] = useState<CustomShowcaseSection[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const hydrateForm = useCallback((data: ShowcaseProfile) => {
    setProfile(data);
    setHeadline(data.headline ?? '');
    setDateOfBirth(data.dateOfBirth ?? '');
    setHighestEducation(data.highestEducation ?? '');
    setCity(data.city ?? '');
    const nextFrontend: string[] = [];
    const nextBackend: string[] = [];
    const nextDatabase: string[] = [];
    for (const raw of data.technicalSkills ?? []) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      if (/^frontend\s*:/i.test(trimmed)) {
        nextFrontend.push(trimmed.replace(/^frontend\s*:\s*/i, ''));
      } else if (/^backend\s*:/i.test(trimmed)) {
        nextBackend.push(trimmed.replace(/^backend\s*:\s*/i, ''));
      } else if (/^database\s*:/i.test(trimmed)) {
        nextDatabase.push(trimmed.replace(/^database\s*:\s*/i, ''));
      } else {
        // Legacy uncategorized skill defaults into Frontend or Backend based on common keywords
        if (/^(java|spring|node|python|django|express|c#|go|php)/i.test(trimmed)) {
          nextBackend.push(trimmed);
        } else if (/^(mysql|postgres|sql|mongo|redis|oracle|sqlite|mariadb)/i.test(trimmed)) {
          nextDatabase.push(trimmed);
        } else {
          nextFrontend.push(trimmed);
        }
      }
    }
    setFrontendSkills(nextFrontend);
    setBackendSkills(nextBackend);
    setDatabaseSkills(nextDatabase);
    setFrontendDraft('');
    setBackendDraft('');
    setDatabaseDraft('');
    setStrengths(data.strengths ?? []);
    setStrengthDraft('');
    setProjects(data.projectsAndSocial ?? []);
    setCustomSections(data.customSections ?? []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const request =
      mode === 'admin' && targetEmail
        ? showcaseService.getAdminShowcase(targetEmail)
        : showcaseService.getMyShowcase();

    request
      .then((data) => {
        if (!cancelled) hydrateForm(data);
      })
      .catch(() => {
        if (!cancelled) showToast('Could not load public showcase details.', 'error');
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

  const handleSave = async () => {
    // Include any pending text typed into inputs even if + wasn't clicked yet
    const finalFrontend = frontendDraft.trim()
      ? Array.from(new Set([...frontendSkills, frontendDraft.trim()]))
      : frontendSkills;
    const finalBackend = backendDraft.trim()
      ? Array.from(new Set([...backendSkills, backendDraft.trim()]))
      : backendSkills;
    const finalDatabase = databaseDraft.trim()
      ? Array.from(new Set([...databaseSkills, databaseDraft.trim()]))
      : databaseSkills;

    const combinedTechnicalSkills = [
      ...finalFrontend.map((s) => `Frontend: ${s}`),
      ...finalBackend.map((s) => `Backend: ${s}`),
      ...finalDatabase.map((s) => `Database: ${s}`),
    ];

    const finalStrengths = strengthDraft.trim()
      ? Array.from(new Set([...strengths, strengthDraft.trim()]))
      : strengths;

    const errors: Record<string, string> = {};

    if (!headline.trim()) errors.headline = 'Headline / Role Title is required.';
    if (!highestEducation.trim()) errors.highestEducation = 'Highest Education is required.';
    if (!city.trim()) errors.city = 'City is required.';
    if (!dateOfBirth.trim()) errors.dateOfBirth = 'Date of Birth is required.';
    if (combinedTechnicalSkills.length === 0) {
      errors.skills = 'Please add at least one skill (Frontend, Backend, or Database).';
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
        dateOfBirth: dateOfBirth.trim(),
        highestEducation: highestEducation.trim(),
        city: city.trim(),
        technicalSkills: combinedTechnicalSkills,
        strengths: finalStrengths,
        projectsAndSocial: projects
          .filter((p) => p.label.trim())
          .map((p) => ({
            label: p.label.trim(),
            url: '',
            description: p.description?.trim() ?? '',
          })),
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
                      ? 'Unpublish Profile'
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
        {/* Core Showcase Info */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input
            label="Headline / Role Title"
            required
            placeholder="e.g. Full-Stack Java & React Developer"
            value={headline}
            error={fieldErrors.headline}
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
            onChange={(e) => {
              setCity(e.target.value);
              if (fieldErrors.city) setFieldErrors((prev) => ({ ...prev, city: '' }));
            }}
          />
          <Input
            label="Date of Birth"
            required
            type="date"
            value={dateOfBirth}
            error={fieldErrors.dateOfBirth}
            onChange={(e) => {
              setDateOfBirth(e.target.value);
              if (fieldErrors.dateOfBirth) {
                setFieldErrors((prev) => ({ ...prev, dateOfBirth: '' }));
              }
            }}
          />
        </div>

        {/* Categorized Technical Skills (Frontend, Backend, Database) with + Add Buttons */}
        <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[var(--text)]">
              Technical Skills<span className="text-[var(--error)] ml-0.5">*</span>
            </span>
            <span className="text-xs text-[var(--textSecondary)]">
              Add one skill at a time with +
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[
              {
                label: 'Frontend',
                placeholder: 'e.g. React JS',
                draft: frontendDraft,
                setDraft: setFrontendDraft,
                list: frontendSkills,
                setList: setFrontendSkills,
              },
              {
                label: 'Backend',
                placeholder: 'e.g. Spring Boot',
                draft: backendDraft,
                setDraft: setBackendDraft,
                list: backendSkills,
                setList: setBackendSkills,
              },
              {
                label: 'Database',
                placeholder: 'e.g. MySQL',
                draft: databaseDraft,
                setDraft: setDatabaseDraft,
                list: databaseSkills,
                setList: setDatabaseSkills,
              },
            ].map((group) => (
              <div key={group.label} className="space-y-2">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                  {group.label}
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    placeholder={group.placeholder}
                    value={group.draft}
                    onChange={(e) => group.setDraft(e.target.value.replace(/,/g, ''))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addToList(group.draft, group.setDraft, group.list, group.setList, 'skills');
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() =>
                      addToList(group.draft, group.setDraft, group.list, group.setList, 'skills')
                    }
                    aria-label={`Add ${group.label} skill`}
                    className="h-11 px-3.5"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                {group.list.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {group.list.map((skill, idx) => (
                      <span
                        key={`${skill}-${idx}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
                      >
                        <span>{skill}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${skill}`}
                          onClick={() =>
                            group.setList((prev) => prev.filter((_, i) => i !== idx))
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
            ))}
          </div>

          {fieldErrors.skills && (
            <p className="text-xs text-[var(--error)]">{fieldErrors.skills}</p>
          )}
        </div>

        {/* Strengths with + Add Button */}
        <div className="space-y-2">
          <label className="block text-sm font-medium text-[var(--text)]">
            Strengths<span className="text-[var(--error)] ml-0.5">*</span>
          </label>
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
            <div>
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
                disabled={uploadingVideo}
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
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text)]">
              Projects
            </h3>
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
          {projects.map((proj, idx) => (
            <div
              key={idx}
              className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-3.5"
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
                  onClick={() => setProjects((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Trash2 className="h-4 w-4 text-[var(--error)]" />
                </Button>
              </div>
              <textarea
                rows={2}
                placeholder="Project Description (what you built, tech stack, and key impact)..."
                value={proj.description ?? ''}
                onChange={(e) =>
                  setProjects((prev) =>
                    prev.map((item, i) =>
                      i === idx ? { ...item, description: e.target.value } : item,
                    ),
                  )
                }
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
              />
            </div>
          ))}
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
