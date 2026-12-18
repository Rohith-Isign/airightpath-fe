import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  GraduationCap,
  Loader2,
  MapPin,
  Search,
  User as UserIcon,
  Video,
} from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { showcaseService } from '@/services/showcase.service';
import isigntechLogo from '@/assets/isigntech-logo.png';
import type { ShowcaseProfile } from '@/types/showcase.types';

/**
 * Standalone Public Candidate Directory (`/showcase`).
 *
 * Business Rules:
 * - No login required and zero navigation to the rest of the RightPath app.
 * - Lists ONLY candidates whose profiles were published (`isPublic = true`) by an Admin / SuperAdmin.
 * - Clicking any candidate opens `/showcase/:slug` with their full profile, intro video, and skills.
 */
export function PublicShowcaseListPage() {
  const [profiles, setProfiles] = useState<ShowcaseProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    showcaseService
      .listPublicShowcases()
      .then((list) => {
        if (!cancelled) setProfiles(list);
      })
      .catch(() => {
        if (!cancelled) {
          setProfiles([]);
          setLoadError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => {
      const fullName = `${p.firstName ?? ''} ${p.lastName ?? ''}`.toLowerCase();
      const city = (p.city ?? '').toLowerCase();
      const headline = (p.headline ?? '').toLowerCase();
      const skills = (p.technicalSkills ?? []).join(' ').toLowerCase();
      return (
        fullName.includes(q) ||
        city.includes(q) ||
        headline.includes(q) ||
        skills.includes(q)
      );
    });
  }, [profiles, search]);

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-8 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Standalone Header (no app navigation or login links) */}
        <header className="flex flex-col gap-4 rounded-2xl bg-black px-6 py-5 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-4">
            <img
              src={isigntechLogo}
              alt="iSignTech"
              className="h-11 w-auto object-contain"
            />
            <div className="space-y-0.5">
              <h1 className="text-xl font-bold tracking-tight">Public Candidate Profiles</h1>
              <p className="text-xs text-slate-300">
                iSignTech Talent Showcase · <a href="mailto:info@isigntech.com" className="text-emerald-400 hover:underline">info@isigntech.com</a>
              </p>
            </div>
          </div>
          <span className="inline-flex items-center self-start rounded-full bg-emerald-500/20 px-3.5 py-1.5 text-xs font-semibold text-emerald-300 sm:self-center">
            {profiles.length} Published {profiles.length === 1 ? 'Profile' : 'Profiles'}
          </span>
        </header>

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, skill, role, or city..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 shadow-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>

        {/* Directory Grid */}
        {loading ? (
          <div className="flex min-h-[260px] items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
          </div>
        ) : loadError ? (
          <div className="rounded-2xl border border-red-200 bg-white p-12 text-center shadow-sm">
            <p className="text-base font-semibold text-slate-800">
              Unable to Load Public Profiles
            </p>
            <p className="mt-1 text-sm text-slate-500">
              The Showcase API could not be reached on this environment. Please verify the backend
              is deployed and up to date.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-base font-semibold text-slate-800">No Public Profiles Found</p>
            <p className="mt-1 text-sm text-slate-500">
              {profiles.length === 0
                ? 'No candidate profiles have been published by an administrator yet.'
                : 'Try clearing or adjusting your search filter.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((candidate) => {
              const fullName =
                `${candidate.firstName ?? ''} ${candidate.lastName ?? ''}`.trim() || 'Candidate';
              const photoSrc = candidate.hasPhoto
                ? showcaseService.resolveMediaUrl(candidate.photoUrl)
                : null;
              const skills = candidate.technicalSkills ?? [];

              return (
                <Link
                  key={candidate.publicSlug}
                  to={ROUTES.PUBLIC.publicProfile(candidate.publicSlug)}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-md"
                >
                  <div className="space-y-4">
                    <div className="flex items-center gap-3.5">
                      {photoSrc ? (
                        <img
                          src={photoSrc}
                          alt={fullName}
                          className="h-16 w-16 flex-shrink-0 rounded-full border-2 border-emerald-200 object-cover"
                        />
                      ) : (
                        <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                          <UserIcon className="h-7 w-7" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <h2 className="truncate text-lg font-bold text-slate-900 group-hover:text-emerald-700">
                          {fullName}
                        </h2>
                        {candidate.headline && (
                          <p className="truncate text-xs font-medium text-slate-600">
                            {candidate.headline}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-600">
                      {candidate.highestEducation && (
                        <p className="flex items-center gap-1.5">
                          <GraduationCap className="h-3.5 w-3.5 text-emerald-600" />
                          <span className="truncate">{candidate.highestEducation}</span>
                        </p>
                      )}
                      {candidate.city && (
                        <p className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                          <span>{candidate.city}</span>
                        </p>
                      )}
                      {candidate.hasVideo && (
                        <p className="flex items-center gap-1.5 font-medium text-amber-700">
                          <Video className="h-3.5 w-3.5" />
                          <span>Includes Intro Video</span>
                        </p>
                      )}
                    </div>

                    {skills.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {skills.slice(0, 5).map((skill, idx) => (
                          <span
                            key={`${skill}-${idx}`}
                            className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            {skill}
                          </span>
                        ))}
                        {skills.length > 5 && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                            +{skills.length - 5} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold text-emerald-700">
                    <span>View Full Profile</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
