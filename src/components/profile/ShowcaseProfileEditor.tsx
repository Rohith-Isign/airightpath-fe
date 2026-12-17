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
  const [skillsText, setSkillsText] = useState('');
  const [strengthsText, setStrengthsText] = useState('');
  const [projects, setProjects] = useState<ProjectSocialLink[]>([]);
  const [customSections, setCustomSections] = useState<CustomShowcaseSection[]>([]);

  const hydrateForm = useCallback((data: ShowcaseProfile) => {
    setProfile(data);
    setHeadline(data.headline ?? '');
    setDateOfBirth(data.dateOfBirth ?? '');
    setHighestEducation(data.highestEducation ?? '');
    setCity(data.city ?? '');
    setSkillsText((data.technicalSkills ?? []).join(', '));
    setStrengthsText((data.strengths ?? []).join(', '));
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

  const parseCommaList = (raw: string): string[] =>
    raw
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {
        headline: headline.trim(),
        dateOfBirth: dateOfBirth.trim(),
        highestEducation: highestEducation.trim(),
        city: city.trim(),
        technicalSkills: parseCommaList(skillsText),
        strengths: parseCommaList(strengthsText),
        projectsAndSocial: projects.filter((p) => p.label.trim() || p.url.trim()),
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
            placeholder="e.g. Full-Stack Java & React Developer"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
          />
          <Input
            label="Highest Education"
            placeholder="e.g. Bachelors of Engineering"
            value={highestEducation}
            onChange={(e) => setHighestEducation(e.target.value)}
          />
          <Input
            label="City"
            placeholder="e.g. Hyderabad"
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
          <Input
            label="Date of Birth"
            type="date"
            value={dateOfBirth}
            onChange={(e) => setDateOfBirth(e.target.value)}
          />
        </div>

        {/* Skills & Strengths */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-[var(--text)]">
              Technical Skills (comma-separated)
            </label>
            <textarea
              rows={3}
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              placeholder="React JS, Core Java, Spring Boot, HTML5, CSS3, MySQL"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-[var(--text)]">
              Strengths (comma-separated)
            </label>
            <textarea
              rows={3}
              value={strengthsText}
              onChange={(e) => setStrengthsText(e.target.value)}
              placeholder="Problem Solving, Team Collaboration, Effective Communication, Adaptability"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
            />
          </div>
        </div>

        {/* Intro Video Upload */}
        <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface1)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Video className="h-4 w-4 text-[var(--primary)]" />
              <span className="text-sm font-semibold text-[var(--text)]">
                Self-Introduction Video (Myself)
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

        {/* Projects & Social Links */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text)]">
              Projects
            </h3>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setProjects((prev) => [...prev, { label: '', url: '' }])}
            >
              <Plus className="mr-1 h-3.5 w-3.5" />
              Add Link
            </Button>
          </div>
          {projects.map((proj, idx) => (
            <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <Input
                  placeholder="Label (e.g. GitHub Project 1 / LinkedIn)"
                  value={proj.label}
                  onChange={(e) =>
                    setProjects((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)),
                    )
                  }
                />
              </div>
              <div className="sm:col-span-6">
                <Input
                  placeholder="https://..."
                  value={proj.url}
                  onChange={(e) =>
                    setProjects((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, url: e.target.value } : item)),
                    )
                  }
                />
              </div>
              <div className="flex items-center sm:col-span-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setProjects((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Trash2 className="h-4 w-4 text-[var(--error)]" />
                </Button>
              </div>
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
