import { useEffect, useState, type ReactNode } from 'react';
import {
  Briefcase,
  Clock,
  Globe,
  HelpCircle,
  Loader2,
  MessageSquareText,
  Phone,
  Send,
  Users,
  Video,
  FileText,
  Compass,
  Mic,
  CheckCircle2,
  UserCheck,
  Plus,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useToast } from '@/components/ui/Toast';
import { LearningServiceError, learningService } from '@/services/learning.service';
import {
  SUPPORT_CATEGORY_LABEL,
  type CareerSupportRequest,
  type SupportCategory,
  type SupportStatus,
} from '@/types/learning.types';
import { parseMentorRequestMessage } from '@/utils/mentor-request';

interface ConnectMentorPanelProps {
  jobPrefix: string | null;
  jobTitle?: string | null;
}

type ConnectionMode = 'Text Support' | 'Call Support' | 'Video Call';

const PURPOSE_OPTIONS: {
  value: SupportCategory;
  label: string;
  hint: string;
  icon: ReactNode;
}[] = [
  {
    value: 'CAREER_GUIDANCE',
    label: 'Career guidance',
    hint: 'Roadmap, role fit, or growth plan',
    icon: <Compass size={16} />,
  },
  {
    value: 'MOCK_INTERVIEW',
    label: 'Mock interview',
    hint: 'Practice interviews & get feedback',
    icon: <Mic size={16} />,
  },
  {
    value: 'RESUME_REVIEW',
    label: 'Resume review',
    hint: 'Improve resume & project bullets',
    icon: <FileText size={16} />,
  },
  {
    value: 'JOB_REFERRAL',
    label: 'Job referral',
    hint: 'Guidance on openings & referrals',
    icon: <Briefcase size={16} />,
  },
  {
    value: 'OTHER',
    label: 'Other',
    hint: 'Technical doubt or general help',
    icon: <HelpCircle size={16} />,
  },
];

const MODE_OPTIONS: {
  value: ConnectionMode;
  label: string;
  hint: string;
  icon: ReactNode;
}[] = [
  {
    value: 'Text Support',
    label: 'Text Support',
    hint: 'Written chat or reply here',
    icon: <MessageSquareText size={16} />,
  },
  {
    value: 'Call Support',
    label: 'Call Support',
    hint: '1-on-1 phone / voice call',
    icon: <Phone size={16} />,
  },
  {
    value: 'Video Call',
    label: 'Video Call',
    hint: 'Live video mentoring session',
    icon: <Video size={16} />,
  },
];

const LANGUAGES = [
  'English',
  'Telugu',
  'Hindi',
  'Tamil',
  'Kannada',
  'Malayalam',
  'Bengali',
  'Marathi',
  'Other',
];

const TIME_SLOTS = [
  'Anytime',
  'Morning (9 AM – 12 PM)',
  'Afternoon (12 PM – 4 PM)',
  'Evening (4 PM – 8 PM)',
];

const STATUS_BADGE: Record<SupportStatus, { label: string; variant: 'info' | 'warning' | 'success' }> = {
  OPEN: { label: 'Pending Review', variant: 'info' },
  ASSIGNED: { label: 'Mentor Assigned', variant: 'warning' },
  IN_PROGRESS: { label: 'In Progress', variant: 'warning' },
  RESOLVED: { label: 'Resolved', variant: 'success' },
};

const MAX_DETAILS = 3200;

/**
 * Connect With Mentor form, booking confirmation, & request tracker on the Career page.
 * Saves requests through the existing `/career/support` endpoints so admins can review
 * all requests in Admin → Mentor Requests and assign a mentor without backend changes.
 */
export function ConnectMentorPanel({ jobPrefix, jobTitle }: ConnectMentorPanelProps) {
  const { showToast } = useToast();

  const [category, setCategory] = useState<SupportCategory>('CAREER_GUIDANCE');
  const [mode, setMode] = useState<ConnectionMode>('Text Support');
  const [language, setLanguage] = useState('English');
  const [customLanguage, setCustomLanguage] = useState('');
  const [timeSlot, setTimeSlot] = useState('Anytime');
  const [contact, setContact] = useState('');
  const [details, setDetails] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [confirmedRequest, setConfirmedRequest] = useState<CareerSupportRequest | null>(null);

  const [requests, setRequests] = useState<CareerSupportRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(true);

  const needsContact = mode === 'Call Support' || mode === 'Video Call';

  useEffect(() => {
    setLoadingRequests(true);
    learningService
      .getMySupportRequests()
      .then(setRequests)
      .catch(() => undefined)
      .finally(() => setLoadingRequests(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const resolvedLanguage = language === 'Other' ? customLanguage.trim() : language;
    if (!resolvedLanguage) {
      setError('Please enter your preferred language.');
      return;
    }
    if (needsContact && !contact.trim()) {
      setError(`Please provide a phone or WhatsApp number for ${mode.toLowerCase()}.`);
      return;
    }
    if (details.trim().length < 10) {
      setError('Please share a brief reason (at least 10 characters) for connecting with a mentor.');
      return;
    }

    const lines = [
      `Connection mode: ${mode}`,
      `Preferred language: ${resolvedLanguage}`,
      `Preferred time: ${timeSlot}`,
      ...(contact.trim() ? [`Contact: ${contact.trim()}`] : []),
      ...(jobTitle || jobPrefix ? [`Target role: ${jobTitle ?? jobPrefix}`] : []),
    ];
    const formattedMessage = `${lines.join('\n')}\n\nDetails:\n${details.trim()}`;

    setSending(true);
    try {
      const created = await learningService.createSupportRequest(
        category,
        formattedMessage,
        jobPrefix ?? undefined,
      );
      setRequests((prev) => [created, ...prev]);
      setDetails('');
      setContact('');
      setCustomLanguage('');
      setConfirmedRequest(created);
      showToast('Mentor request confirmed! Our admin team will assign a mentor shortly.', 'success');
    } catch (err) {
      const msg = err instanceof LearningServiceError ? err.message : 'Could not send your mentor request.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSending(false);
    }
  };

  const confirmedParsed = confirmedRequest ? parseMentorRequestMessage(confirmedRequest.message) : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Confirmation View or Request Form */}
      <Card className="lg:col-span-7">
        {confirmedRequest && confirmedParsed ? (
          <CardContent className="space-y-5 p-6">
            <div className="flex flex-col items-center rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/5 px-5 py-7 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--success)]/15 text-[var(--success)]">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h2 className="mt-4 text-xl font-bold text-[var(--text)]">Mentor Request Confirmed!</h2>
              <p className="mt-1 max-w-md text-sm text-[var(--textSecondary)]">
                Your booking has been received with reference{' '}
                <span className="font-semibold text-[var(--text)]">#{confirmedRequest.id}</span>.
              </p>
              <div className="mt-3">
                <Badge variant="info" size="sm">
                  Pending Admin Review
                </Badge>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                Booking Summary
              </h3>
              <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-[var(--textTertiary)]">Purpose</dt>
                  <dd className="font-semibold text-[var(--text)]">
                    {SUPPORT_CATEGORY_LABEL[confirmedRequest.category] ?? confirmedRequest.category}
                  </dd>
                </div>
                {confirmedParsed.meta.map((m) => (
                  <div key={m.label}>
                    <dt className="text-xs text-[var(--textTertiary)]">{m.label}</dt>
                    <dd className="font-semibold text-[var(--text)]">{m.value}</dd>
                  </div>
                ))}
              </dl>
              <div className="border-t border-[var(--border)] pt-3">
                <p className="text-xs text-[var(--textTertiary)]">Your Reason &amp; Details</p>
                <p className="mt-1 whitespace-pre-line text-sm text-[var(--text)]">{confirmedParsed.details}</p>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--primary)]/25 bg-[var(--primary)]/5 p-4 text-sm text-[var(--text)]">
              <p className="font-semibold text-[var(--primary)]">What happens next?</p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--textSecondary)]">
                Our admin team will review your request and assign the right mentor based on availability, expertise, and your preferred language. Once assigned, you will see your mentor&apos;s name and reply in{' '}
                <strong className="text-[var(--text)]">Your Mentor Requests</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                leftIcon={<Plus size={15} />}
                onClick={() => setConfirmedRequest(null)}
              >
                Book another session
              </Button>
            </div>
          </CardContent>
        ) : (
          <>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4 text-[var(--primary)]" />
                Request a Mentor Session
              </CardTitle>
              <p className="mt-1 text-xs text-[var(--textSecondary)]">
                Tell us why you want to connect, how you prefer to talk, and your preferred language so our team can assign the right mentor.
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-5">
                {error && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 p-3 text-sm text-[var(--error)]"
              >
                {error}
              </div>
            )}

            {/* 1. Purpose */}
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-[var(--text)]">
                Purpose of connecting <span className="text-[var(--error)]">*</span>
              </legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {PURPOSE_OPTIONS.map((opt) => {
                  const selected = category === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setCategory(opt.value)}
                      className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                        selected
                          ? 'border-[var(--primary)] bg-[var(--primary)]/5 text-[var(--text)]'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--textSecondary)] hover:bg-[var(--surfaceHover)]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 shrink-0 ${
                          selected ? 'text-[var(--primary)]' : 'text-[var(--textTertiary)]'
                        }`}
                      >
                        {opt.icon}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-[var(--text)]">{opt.label}</span>
                        <span className="block text-xs text-[var(--textSecondary)]">{opt.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* 2. Mode of connection */}
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-[var(--text)]">
                How would you like to connect? <span className="text-[var(--error)]">*</span>
              </legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {MODE_OPTIONS.map((opt) => {
                  const selected = mode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setMode(opt.value);
                        setError(null);
                      }}
                      className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition ${
                        selected
                          ? 'border-[var(--primary)] bg-[var(--primary)]/5'
                          : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surfaceHover)]'
                      }`}
                    >
                      <span
                        className={`flex items-center gap-1.5 text-sm font-semibold ${
                          selected ? 'text-[var(--primary)]' : 'text-[var(--text)]'
                        }`}
                      >
                        {opt.icon}
                        {opt.label}
                      </span>
                      <span className="text-xs text-[var(--textSecondary)]">{opt.hint}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* 3. Language & Time */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="mentor-language"
                  className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]"
                >
                  <Globe size={14} className="text-[var(--primary)]" />
                  Preferred language <span className="text-[var(--error)]">*</span>
                </label>
                <select
                  id="mentor-language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
                {language === 'Other' && (
                  <input
                    type="text"
                    value={customLanguage}
                    onChange={(e) => setCustomLanguage(e.target.value)}
                    placeholder="Enter your preferred language"
                    maxLength={60}
                    className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="mentor-time"
                  className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]"
                >
                  <Clock size={14} className="text-[var(--primary)]" />
                  Preferred time slot
                </label>
                <select
                  id="mentor-time"
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                >
                  {TIME_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 4. Contact number */}
            <div className="space-y-1.5">
              <label htmlFor="mentor-contact" className="block text-sm font-semibold text-[var(--text)]">
                Phone / WhatsApp number{' '}
                {needsContact ? (
                  <span className="text-[var(--error)]">*</span>
                ) : (
                  <span className="text-xs font-normal text-[var(--textSecondary)]">(optional)</span>
                )}
              </label>
              <input
                id="mentor-contact"
                type="tel"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="e.g. +91 98765 43210"
                maxLength={30}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
              />
            </div>

            {/* 5. Reason / Details */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="mentor-details" className="text-sm font-semibold text-[var(--text)]">
                  Why do you want to connect with a mentor? <span className="text-[var(--error)]">*</span>
                </label>
                <span className="text-xs text-[var(--textTertiary)]">
                  {details.length}/{MAX_DETAILS}
                </span>
              </div>
              <textarea
                id="mentor-details"
                rows={4}
                maxLength={MAX_DETAILS}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Describe your goal, the topics or challenges you want help with, and any questions you'd like to discuss..."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-[var(--textSecondary)]">
                {jobTitle ? `Linked role: ${jobTitle}` : 'Admin will review and assign a mentor based on availability & expertise.'}
              </p>
              <Button type="submit" isLoading={sending} leftIcon={<Send size={15} />}>
                Confirm &amp; Request Mentor
              </Button>
            </div>
              </form>
            </CardContent>
          </>
        )}
      </Card>

      {/* Right: Past Requests */}
      <Card className="lg:col-span-5">
        <CardHeader>
          <CardTitle className="text-base">Your Mentor Requests</CardTitle>
          <p className="mt-1 text-xs text-[var(--textSecondary)]">
            Track submitted requests and mentor replies here.
          </p>
        </CardHeader>
        <CardContent>
          {loadingRequests ? (
            <div className="flex justify-center py-10" role="status" aria-label="Loading mentor requests">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
            </div>
          ) : requests.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center">
              <Users className="mx-auto h-8 w-8 text-[var(--textTertiary)]" />
              <p className="mt-2 text-sm font-medium text-[var(--text)]">No requests yet</p>
              <p className="mt-1 text-xs text-[var(--textSecondary)]">
                Fill in the form to request text, call, or video support from a mentor in your preferred language.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {requests.map((r) => {
                const parsed = parseMentorRequestMessage(r.message);
                const statusInfo = STATUS_BADGE[r.status] ?? { label: r.status.replace('_', ' '), variant: 'info' as const };
                return (
                  <div key={r.id} className="space-y-2 rounded-xl border border-[var(--border)] p-3.5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-[var(--surfaceHover)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--textSecondary)]">
                          #{r.id}
                        </span>
                        <span className="font-semibold text-[var(--text)]">
                          {SUPPORT_CATEGORY_LABEL[r.category] ?? r.category}
                        </span>
                      </div>
                      <Badge variant={statusInfo.variant} size="sm">
                        {statusInfo.label}
                      </Badge>
                    </div>

                    {r.assignedTo && (
                      <div className="flex items-center gap-1.5 rounded-lg border border-[var(--success)]/30 bg-[var(--success)]/10 px-2.5 py-1.5 text-xs font-medium text-[var(--text)]">
                        <UserCheck size={13} className="shrink-0 text-[var(--success)]" />
                        <span>
                          Assigned mentor: <strong>{r.assignedTo}</strong>
                        </span>
                      </div>
                    )}

                    {parsed.meta.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {parsed.meta.map((m) => (
                          <span
                            key={`${r.id}-${m.label}`}
                            className="rounded-md bg-[var(--surfaceHover)] px-2 py-0.5 text-[11px] font-medium text-[var(--textSecondary)]"
                          >
                            {m.label}: <span className="text-[var(--text)]">{m.value}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    <p className="whitespace-pre-line text-xs leading-relaxed text-[var(--textSecondary)]">
                      {parsed.details}
                    </p>

                    <p className="text-[11px] text-[var(--textTertiary)]">
                      {new Date(r.createdAt).toLocaleString()}
                    </p>

                    {r.followUp && (
                      <div className="rounded-lg bg-[var(--primary)]/5 p-2.5 text-xs text-[var(--text)]">
                        <span className="font-semibold text-[var(--primary)]">Mentor reply: </span>
                        {r.followUp}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
