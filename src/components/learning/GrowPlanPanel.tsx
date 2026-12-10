import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  Play,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AIAvatar } from '@/components/interview/AIAvatar';
import { RichText } from '@/components/learning/RichText';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useToast } from '@/components/ui/Toast';
import { useSpeechSynthesis } from '@/hooks/useSpeechSynthesis';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type {
  LearningPlan,
  LearningTopic,
  ProfessorSession,
  UnderstandingLevel,
} from '@/types/learning.types';

const UNDERSTANDING_BADGE: Record<
  UnderstandingLevel,
  { label: string; variant: 'success' | 'warning' | 'error' }
> = {
  STRONG: { label: 'Strong Understanding', variant: 'success' },
  DEVELOPING: { label: 'Developing', variant: 'warning' },
  NEEDS_REVIEW: { label: 'Needs Review', variant: 'error' },
};

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface GrowPlanPanelProps {
  plan: LearningPlan | null;
  onSwitchToCareer?: () => void;
}

/**
 * Grow — one-to-one coaching with the AI Professor, by voice or text.
 *
 * Business rules (server-side):
 * - Needs the GROW plan.
 * - Each answer is judged STRONG / DEVELOPING / NEEDS_REVIEW and the professor
 *   adapts: simpler re-explanation for a weak answer, a harder question for a
 *   strong one.
 * - Starting a topic with a session already open resumes it.
 * - The mastery score is the average of those judgements, set when the session ends.
 */
export function GrowPlanPanel({ plan, onSwitchToCareer }: GrowPlanPanelProps) {
  const { showToast } = useToast();
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(
    () => plan?.topics[0]?.id ?? null,
  );
  const [session, setSession] = useState<ProfessorSession | null>(null);
  const [startingSession, setStartingSession] = useState(false);
  const [submittingTurn, setSubmittingTurn] = useState(false);
  const [endingSession, setEndingSession] = useState(false);
  const [answerInput, setAnswerInput] = useState('');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const { isSpeaking, speak, stop } = useSpeechSynthesis();
  /** Past and open sessions, newest first: the coaching history the candidate can reopen. */
  const [history, setHistory] = useState<ProfessorSession[]>([]);

  const refreshHistory = useCallback(() => {
    learningService
      .getGrowSessions()
      .then(setHistory)
      .catch(() => undefined); // history is secondary; the session itself still works
  }, []);

  useEffect(() => {
    refreshHistory();
  }, [refreshHistory]);

  const openPastSession = async (sessionId: string) => {
    stop();
    try {
      const loaded = await learningService.getGrowSession(sessionId);
      setSession(loaded);
      setSelectedTopicId(loaded.topicId);
    } catch (err) {
      handleError(err, 'Could not open that session.');
    }
  };

  useEffect(() => {
    if (plan?.topics.length && !selectedTopicId) {
      setSelectedTopicId(plan.topics[0].id);
    }
  }, [plan, selectedTopicId]);

  useEffect(() => {
    return () => {
      stop();
      recognitionRef.current?.stop();
    };
  }, [stop]);

  const selectedTopic: LearningTopic | null = useMemo(() => {
    if (!plan || !selectedTopicId) return null;
    return plan.topics.find((t) => t.id === selectedTopicId) ?? null;
  }, [plan, selectedTopicId]);

  const handleError = useCallback(
    (err: unknown, fallback: string) => {
      const msg = err instanceof LearningServiceError ? err.message : fallback;
      showToast(msg, 'error');
    },
    [showToast],
  );

  const speakProfessorText = useCallback(
    (text: string) => {
      if (!voiceEnabled || !text.trim()) return;
      stop();
      speak(text);
    },
    [speak, stop, voiceEnabled],
  );

  const handleStartSession = async (topicId: string) => {
    setStartingSession(true);
    try {
      stop();
      const started = await learningService.startGrowSession(topicId);
      setSession(started);
      refreshHistory();
      const lastProfTurn = [...started.turns].reverse().find((t) => t.role === 'professor');
      if (lastProfTurn) speakProfessorText(lastProfTurn.content);
    } catch (err) {
      handleError(err, 'Could not start AI Professor session.');
    } finally {
      setStartingSession(false);
    }
  };

  const handleSubmitAnswer = async () => {
    if (!session || !answerInput.trim() || submittingTurn) return;
    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
    }
    const text = answerInput.trim();
    setSubmittingTurn(true);
    setAnswerInput('');
    try {
      const updated = await learningService.respondGrowSession(session.sessionId, text);
      setSession(updated);
      const lastProfTurn = [...updated.turns].reverse().find((t) => t.role === 'professor');
      if (lastProfTurn) speakProfessorText(lastProfTurn.content);
    } catch (err) {
      setAnswerInput(text);
      handleError(err, 'Could not submit explanation to AI Professor.');
    } finally {
      setSubmittingTurn(false);
    }
  };

  const handleEndSession = async () => {
    if (!session || endingSession) return;
    setEndingSession(true);
    stop();
    try {
      const completed = await learningService.endGrowSession(session.sessionId);
      setSession(completed);
      refreshHistory();
      showToast('Session complete. Your mastery score and summary are saved.', 'success');
    } catch (err) {
      handleError(err, 'Could not complete AI Professor session.');
    } finally {
      setEndingSession(false);
    }
  };

  const toggleVoiceInput = () => {
    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Browser voice input is unavailable; please type your explanation below.', 'warning');
      return;
    }

    const recognition = new SpeechRec();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setAnswerInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => {
      setIsRecording(false);
      showToast('Voice capture stopped. You can continue typing your response.', 'warning');
    };
    recognition.onend = () => setIsRecording(false);
    recognitionRef.current = recognition;
    setIsRecording(true);
    recognition.start();
  };

  const latestProfessorTurn = useMemo(() => {
    if (!session) return null;
    return [...session.turns].reverse().find((t) => t.role === 'professor') ?? null;
  }, [session]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--textSecondary)]">
          Practice explaining concepts aloud with Prof. Aria for real-time coaching.
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (isSpeaking) stop();
              setVoiceEnabled((prev) => !prev);
            }}
          >
            {voiceEnabled ? (
              <>
                <Volume2 className="mr-1.5 h-4 w-4" />
                Voice On
              </>
            ) : (
              <>
                <VolumeX className="mr-1.5 h-4 w-4" />
                Muted
              </>
            )}
          </Button>
          {onSwitchToCareer && (
            <Button variant="outline" size="sm" onClick={onSwitchToCareer}>
              Continue to Career Plan
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Topic selector */}
        <div className="space-y-4 lg:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-[var(--primary)]" />
                Select Concept to Practice
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {plan && plan.topics.length > 0 ? (
                plan.topics.map((topic) => {
                  const isSelected = selectedTopic?.id === topic.id;
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => {
                        setSelectedTopicId(topic.id);
                        setSession(null);
                        stop();
                      }}
                      className={`w-full rounded-lg border p-3 text-left transition ${
                        isSelected
                          ? 'border-[var(--primary)] bg-[var(--surfaceHover)]'
                          : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surfaceHover)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--text)]">
                          {topic.title}
                        </span>
                        <Badge variant="info" size="sm">
                          {topic.skillName}
                        </Badge>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-[var(--textSecondary)]">
                        {topic.conceptSummary || topic.objectives[0]}
                      </p>
                    </button>
                  );
                })
              ) : (
                <p className="text-sm text-[var(--textSecondary)]">
                  Generate your roadmap in the Learn plan first to practice topics here.
                </p>
              )}

              {selectedTopic && (
                <Button
                  className="w-full"
                  disabled={startingSession}
                  onClick={() => handleStartSession(selectedTopic.id)}
                >
                  {startingSession ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Connecting to AI Professor...
                    </>
                  ) : (
                    <>
                      <Play className="mr-2 h-4 w-4" />
                      {session && session.topicId === selectedTopic.id
                        ? 'Continue Session'
                        : 'Start or Resume Session'}
                    </>
                  )}
                </Button>
              )}
            </CardContent>
          </Card>

          {history.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Session history</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {history.slice(0, 8).map((h) => (
                  <button
                    key={h.sessionId}
                    type="button"
                    onClick={() => openPastSession(h.sessionId)}
                    className="w-full rounded-lg border border-[var(--border)] p-2.5 text-left transition hover:bg-[var(--surfaceHover)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-[var(--text)]">{h.topicTitle}</span>
                      <Badge variant={h.status === 'ACTIVE' ? 'warning' : 'success'} size="sm">
                        {h.status === 'ACTIVE' ? 'Open' : h.masteryScore != null ? `${h.masteryScore}%` : 'Done'}
                      </Badge>
                    </div>
                    {h.startedAt && (
                      <p className="text-xs text-[var(--textSecondary)]">{new Date(h.startedAt).toLocaleString()}</p>
                    )}
                  </button>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right: AI Professor Stage + Coaching Dialogue */}
        <div className="space-y-4 lg:col-span-8">
          <Card>
            <CardContent className="space-y-5 p-5">
              <div className="flex flex-col items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--surfaceHover)] p-4">
                <AIAvatar
                  size="lg"
                  layout="stacked"
                  interviewerName="Prof. Aria"
                  roundLabel="Grow · AI Professor"
                  isSpeaking={isSpeaking}
                  isThinking={submittingTurn || startingSession}
                  isListening={isRecording}
                  statusLabel={
                    isSpeaking
                      ? 'Explaining concept'
                      : isRecording
                        ? 'Listening to your explanation'
                        : session
                          ? 'Ready for your answer'
                          : 'Select a concept to begin'
                  }
                  statusHint={
                    session
                      ? `Topic: ${session.topicTitle}`
                      : 'Human-like interactive coaching for deeper mastery'
                  }
                />

                {latestProfessorTurn && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => speakProfessorText(latestProfessorTurn.content)}
                    >
                      <Volume2 className="mr-1.5 h-4 w-4" />
                      Hear Again
                    </Button>
                    {session?.status === 'ACTIVE' && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={endingSession}
                        onClick={handleEndSession}
                      >
                        <Square className="mr-1.5 h-3.5 w-3.5" />
                        {endingSession ? 'Completing...' : 'Finish & Score Mastery'}
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {session?.status === 'COMPLETED' && (
                <div className="rounded-xl border border-[var(--success)] bg-[var(--surface)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Award className="h-5 w-5 text-[var(--success)]" />
                      <h3 className="text-sm font-semibold text-[var(--text)]">
                        Session Mastery Summary
                      </h3>
                    </div>
                    <Badge variant="success" size="sm">
                      Mastery: {session.masteryScore != null ? `${session.masteryScore}%` : '—'}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-[var(--textSecondary)]">{session.summary}</p>
                </div>
              )}

              <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
                {!session ? (
                  <div className="rounded-lg border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--textSecondary)]">
                    Choose a topic on the left and click{' '}
                    <span className="font-semibold text-[var(--text)]">
                      Start or Resume Session
                    </span>{' '}
                    to begin your 1-on-1 coaching session with Prof. Aria.
                  </div>
                ) : (
                  session.turns.map((turn) => (
                    <div
                      key={turn.id}
                      className={`rounded-xl border p-3.5 ${
                        turn.role === 'professor'
                          ? 'border-[var(--border)] bg-[var(--surface)]'
                          : 'ml-6 border-[var(--primary)] bg-[var(--surfaceHover)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--textSecondary)]">
                          {turn.role === 'professor' ? 'Prof. Aria (AI Professor)' : 'Your Explanation'}
                        </span>
                        {turn.understandingLevel && (
                          <Badge
                            variant={UNDERSTANDING_BADGE[turn.understandingLevel].variant}
                            size="sm"
                          >
                            {UNDERSTANDING_BADGE[turn.understandingLevel].label}
                          </Badge>
                        )}
                      </div>
                      <RichText text={turn.content} className="mt-1.5" />
                      {turn.coachingTip && (
                        <div className="mt-2 flex items-start gap-2 rounded-lg bg-[var(--surfaceHover)] p-2.5 text-xs text-[var(--textSecondary)]">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[var(--primary)]" />
                          <span>
                            <strong className="text-[var(--text)]">Coaching Tip:</strong>{' '}
                            {turn.coachingTip}
                          </span>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {session && session.status === 'ACTIVE' && (
                <div className="space-y-2 border-t border-[var(--border)] pt-4">
                  <label className="block text-xs font-medium text-[var(--textSecondary)]">
                    Explain your understanding to Prof. Aria (speak or type)
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <textarea
                      rows={2}
                      value={answerInput}
                      onChange={(e) => setAnswerInput(e.target.value)}
                      placeholder="Explain the concept in your own words with an example or trade-off..."
                      className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                    />
                    <div className="flex gap-2 sm:flex-col">
                      <Button
                        type="button"
                        variant={isRecording ? 'danger' : 'outline'}
                        size="sm"
                        onClick={toggleVoiceInput}
                      >
                        {isRecording ? (
                          <>
                            <MicOff className="mr-1.5 h-4 w-4" />
                            Stop Mic
                          </>
                        ) : (
                          <>
                            <Mic className="mr-1.5 h-4 w-4" />
                            Speak
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={submittingTurn || !answerInput.trim()}
                        onClick={handleSubmitAnswer}
                      >
                        {submittingTurn ? (
                          <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="mr-1.5 h-4 w-4" />
                        )}
                        Submit
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
