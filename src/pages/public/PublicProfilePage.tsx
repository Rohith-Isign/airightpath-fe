import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  Briefcase,
  Building2,
  Code2,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  Video,
} from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { showcaseService } from '@/services/showcase.service';
import isigntechLogo from '@/assets/isigntech-logo.png';
import type { ShowcaseProfile } from '@/types/showcase.types';

/**
 * Standalone Company-Ready Public Candidate Showcase (`/showcase/:slug`).
 *
 * Business Rules:
 * - Zero login required and zero navigation links to the internal RightPath app
 *   (only links back to `/showcase` public directory).
 * - Only renders when an Admin or SuperAdmin has published (`isPublic = true`).
 * - Displays all candidate/admin-managed sections: Profile overview, large 16:9
 *   Intro Video, Technical Skills, Core Strengths, Projects, and Custom Sections.
 */
export function PublicProfilePage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const [profile, setProfile] = useState<ShowcaseProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setUnavailable(false);

    showcaseService
      .getPublicShowcase(slug)
      .then((data) => {
        if (!cancelled) setProfile(data);
      })
      .catch(() => {
        if (!cancelled) setUnavailable(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
          <p className="text-sm font-medium">Loading candidate showcase...</p>
        </div>
      </div>
    );
  }

  if (unavailable || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-500">
            <Lock className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Profile Not Public</h1>
          <p className="mt-2 text-sm text-slate-600">
            This candidate profile is either private or has not been published by an administrator yet.
          </p>
        </div>
      </div>
    );
  }

  const fullName = `${profile.firstName ?? ''} ${profile.lastName ?? ''}`.trim() || 'Candidate';
  const photoSrc = profile.hasPhoto ? showcaseService.resolveMediaUrl(profile.photoUrl) : null;
  const videoSrc = profile.hasVideo ? showcaseService.resolveMediaUrl(profile.videoUrl) : null;

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-4 sm:px-6 lg:h-screen lg:overflow-hidden lg:px-10 lg:py-5">
      <div className="mx-auto flex h-full max-w-[1440px] flex-col gap-5">
        {/* Top Branded Banner (fixed on desktop — zero internal app navigation) */}
        <header className="flex flex-shrink-0 flex-wrap items-center justify-between gap-4 rounded-2xl bg-black px-6 py-3.5 text-white shadow-md">
          <div className="flex items-center gap-4">
            <Link
              to={ROUTES.PUBLIC.PUBLIC_SHOWCASE}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All Public Profiles
            </Link>
            <img
              src={isigntechLogo}
              alt="iSignTech"
              className="h-10 w-auto object-contain"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3.5 py-1.5 text-xs font-semibold text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified Talent Profile
            </span>
          </div>
        </header>

        {/* Main Recruiter Showcase Grid: Left Profile Sticky, Right Video & Skills Scrollable */}
        <div className="grid grid-cols-1 gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-12">
          {/* Left Column: Fixed/Sticky Executive Profile Card */}
          <aside className="lg:col-span-4 lg:h-full lg:overflow-y-auto">
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {/* Top accent */}
              <div className="h-2 bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500" />

              <div className="space-y-4 p-5 sm:p-6">
                {/* Avatar & Identity */}
                <div className="flex flex-col items-center text-center">
                  {photoSrc ? (
                    <img
                      src={photoSrc}
                      alt={fullName}
                      className="h-24 w-24 rounded-full border-4 border-emerald-100 object-cover shadow-md"
                    />
                  ) : (
                    <div className="flex h-24 w-24 items-center justify-center rounded-full border-4 border-emerald-100 bg-emerald-600 text-2xl font-bold text-white shadow-md">
                      <UserIcon className="h-11 w-11" />
                    </div>
                  )}
                  <h1 className="mt-3 text-xl font-bold tracking-tight text-slate-900">
                    {fullName}
                  </h1>
                  {profile.headline && (
                    <p className="mt-0.5 text-xs font-semibold uppercase tracking-wide text-emerald-700">
                      {profile.headline}
                    </p>
                  )}
                </div>

                {/* Quick Metrics for Hiring Companies */}
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-center">
                  <div>
                    <p className="text-base font-bold text-slate-900">
                      {profile.technicalSkills.length}
                    </p>
                    <p className="text-[11px] font-medium text-slate-500">Skills</p>
                  </div>
                  <div className="border-l border-slate-200">
                    <p className="text-base font-bold text-slate-900">
                      {profile.projectsAndSocial.length}
                    </p>
                    <p className="text-[11px] font-medium text-slate-500">Projects</p>
                  </div>
                </div>

                {/* Candidate & Company Details */}
                <dl className="space-y-3 border-t border-slate-100 pt-4 text-sm text-slate-700">
                  <div className="flex items-start gap-3">
                    <UserIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-600" />
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Full Name
                      </dt>
                      <dd className="font-medium text-slate-900">{fullName}</dd>
                    </div>
                  </div>

                  {profile.highestEducation && (
                    <div className="flex items-start gap-3">
                      <GraduationCap className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-600" />
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Highest Education
                        </dt>
                        <dd className="font-medium uppercase text-slate-900">
                          {profile.highestEducation}
                        </dd>
                      </div>
                    </div>
                  )}

                  {profile.city && (
                    <div className="flex items-start gap-3">
                      <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-600" />
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Location
                        </dt>
                        <dd className="font-medium capitalize text-slate-900">{profile.city}</dd>
                      </div>
                    </div>
                  )}

                  <div className="flex items-start gap-3">
                    <Building2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-600" />
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Working at
                      </dt>
                      <dd className="font-semibold text-slate-900">iSignTech</dd>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Mail className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-600" />
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        iSignTech Mail
                      </dt>
                      <dd>
                        <a
                          href="mailto:info@isigntech.com"
                          className="font-semibold text-emerald-700 underline-offset-2 hover:underline"
                        >
                          info@isigntech.com
                        </a>
                      </dd>
                    </div>
                  </div>
                </dl>
              </div>
            </section>
          </aside>

          {/* Right Column: Scrollable Video Hero + Skills, Strengths, Projects & Custom Sections */}
          <div className="space-y-6 lg:col-span-8 lg:h-full lg:overflow-y-auto lg:pr-2">
            {/* Large 16:9 Video Introduction Card (clean dark studio frame) */}
            <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 p-6 text-white shadow-md sm:p-7">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
                    <Video className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold tracking-tight">Video Introduction</h2>
                    <p className="text-xs text-slate-400">
                      Candidate self-introduction &amp; communication showcase
                    </p>
                  </div>
                </div>
                {videoSrc && (
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                    Ready to Play
                  </span>
                )}
              </div>

              {videoSrc ? (
                <video
                  src={videoSrc}
                  controls
                  playsInline
                  preload="metadata"
                  className="aspect-video w-full rounded-xl border border-slate-800 bg-black object-contain shadow-lg"
                />
              ) : (
                <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-900/70 text-sm font-medium text-slate-400">
                  Intro video not uploaded yet
                </div>
              )}
            </section>

            {/* Technical Skills & Core Strengths */}
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* Technical Skills */}
              <section className="min-h-[220px] rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                      <Code2 className="h-5 w-5" />
                    </div>
                    <h2 className="text-xl font-bold text-slate-900">Technical Skills</h2>
                  </div>
                  <span className="text-xs font-semibold text-slate-400">
                    {profile.technicalSkills.length} Skills
                  </span>
                </div>
                {profile.technicalSkills.length > 0 ? (
                  <div className="space-y-3.5">
                    {(() => {
                      const grouped = new Map<string, string[]>();
                      const addToGroup = (category: string, skill: string) => {
                        const existingKey = Array.from(grouped.keys()).find(
                          (k) => k.toLowerCase() === category.toLowerCase(),
                        );
                        const key = existingKey ?? category;
                        const list = grouped.get(key) ?? [];
                        if (!list.some((item) => item.toLowerCase() === skill.toLowerCase())) {
                          list.push(skill);
                        }
                        grouped.set(key, list);
                      };

                      for (const raw of profile.technicalSkills) {
                        const trimmed = raw.trim();
                        if (!trimmed) continue;
                        const colonIdx = trimmed.indexOf(':');
                        if (colonIdx > 0 && colonIdx <= 40) {
                          const category = trimmed.slice(0, colonIdx).trim();
                          const skill = trimmed.slice(colonIdx + 1).trim();
                          if (category && skill) {
                            addToGroup(category, skill);
                            continue;
                          }
                        }
                        addToGroup('Other', trimmed);
                      }

                      const groups = Array.from(grouped.entries()).map(([title, items]) => ({
                        title,
                        items,
                      }));

                      return groups.map((group) => (
                        <div key={group.title} className="space-y-1.5">
                          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                            {group.title}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {group.items.map((skill, idx) => (
                              <span
                                key={`${group.title}-${skill}-${idx}`}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-900"
                              >
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                                {skill}
                              </span>
                            ))}
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">No technical skills added yet.</p>
                )}
              </section>

              {/* Strengths */}
              <section className="min-h-[220px] rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                      <Award className="h-5 w-5" />
                    </div>
                    <h2 className="text-xl font-bold text-slate-900">Core Strengths</h2>
                  </div>
                  <span className="text-xs font-semibold text-slate-400">
                    {profile.strengths.length} Listed
                  </span>
                </div>
                {profile.strengths.length > 0 ? (
                  <ul className="space-y-2.5 text-sm text-slate-700">
                    {profile.strengths.map((strength, idx) => (
                      <li
                        key={`${strength}-${idx}`}
                        className="flex items-center gap-2.5 rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2 font-medium text-slate-800"
                      >
                        <span className="h-2 w-2 flex-shrink-0 rounded-full bg-emerald-500" />
                        <span>{strength}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500">No strengths listed yet.</p>
                )}
              </section>
            </div>

            {/* Projects */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <Briefcase className="h-5 w-5" />
                  </div>
                  <h2 className="text-xl font-bold text-slate-900">Projects</h2>
                </div>
                <span className="text-xs font-semibold text-slate-400">
                  {profile.projectsAndSocial.length} Items
                </span>
              </div>
              {profile.projectsAndSocial.length > 0 ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {profile.projectsAndSocial.map((item, idx) => (
                    <div
                      key={`${item.label}-${idx}`}
                      className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="h-2 w-2 flex-shrink-0 rounded-full bg-emerald-500" />
                        <p className="text-sm font-semibold text-slate-900">
                          {item.label || item.url}
                        </p>
                      </div>
                      {item.description && (() => {
                        const lines = item.description
                          .split(/\r?\n/)
                          .map((line) => line.trim())
                          .filter(Boolean);
                        const hasExplicitBullet = lines.some((l) => /^[-•*]\s+/.test(l));
                        if (lines.length > 1 || hasExplicitBullet) {
                          return (
                            <ul className="space-y-1.5 pl-4.5 text-xs leading-relaxed text-slate-600">
                              {lines.map((line, lineIdx) => (
                                <li key={lineIdx} className="flex items-start gap-2">
                                  <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-slate-400" />
                                  <span>{line.replace(/^[-•*]\s+/, '')}</span>
                                </li>
                              ))}
                            </ul>
                          );
                        }
                        return (
                          <p className="pl-4.5 text-xs leading-relaxed text-slate-600 whitespace-pre-line">
                            {item.description}
                          </p>
                        );
                      })()}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">No projects added yet.</p>
              )}
            </section>

            {/* All Custom Sections added by Candidate or Admin */}
            {profile.customSections.length > 0 && (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {profile.customSections.map((section, idx) => (
                  <section
                    key={`${section.title}-${idx}`}
                    className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7"
                  >
                    <div className="mb-4 flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                        <Sparkles className="h-5 w-5" />
                      </div>
                      <h3 className="text-xl font-bold text-slate-900">{section.title}</h3>
                    </div>
                    <ul className="space-y-2 text-sm text-slate-700">
                      {section.items.map((entry, itemIdx) => (
                        <li
                          key={itemIdx}
                          className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2"
                        >
                          <span className="mt-1.5 h-2 w-2 flex-shrink-0 rounded-full bg-emerald-500" />
                          <span>{entry}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
