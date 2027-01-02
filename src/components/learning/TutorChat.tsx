import { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, MessageCircle, Send, X } from 'lucide-react';
import { RichText } from '@/components/learning/RichText';
import { LearningServiceError, learningService } from '@/services/learning.service';
import type { LearnChatMessage, LearningTopic } from '@/types/learning.types';

const MAX_LENGTH = 2000;

type ChatMode = 'assistant' | 'tutor';

/**
 * The AI chatbot in the bottom-right corner of the learning pages and results.
 *
 * Two modes, one bubble:
 * - **Learning assistant** (every plan, Free included): explains the candidate's
 *   own L1–L4 results, weak areas and plan for the selected job, and how to use
 *   the platform. Grounded on the server in their gap report; it never invents
 *   a score.
 * - **Topic tutor** (Learn plan, when a lesson is open): teaches the open topic
 *   from its lesson and the candidate's gap evidence.
 *
 * Business rules (server-side): each conversation is saved and returns on the
 * next visit; a failed reply saves nothing; messages count toward a daily
 * allowance (429 LEARNING_DAILY_LIMIT is shown in place).
 */
export function LearningChatbot({
  jobPrefix,
  jobTitle,
  topic,
  tutorAvailable,
  chapter = null,
}: {
  /** The job whose results the assistant explains; without one only the tutor is offered. */
  jobPrefix?: string | null;
  jobTitle?: string | null;
  /** A Job-ready skills chapter that is open: the tutor answers about it. */
  chapter?: { subjectKey: string; topicKey: string; title: string } | null;
  /** The open lesson's topic, if any. */
  topic?: LearningTopic | null;
  /** True on the Learn plan; the topic tutor needs it. */
  tutorAvailable: boolean;
}) {
  const canTutor = Boolean(chapter || (topic && tutorAvailable));
  const hasAssistant = Boolean(jobPrefix);
  const tutorTitle = chapter?.title ?? topic?.title;
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ChatMode>(canTutor ? 'tutor' : 'assistant');
  const [messages, setMessages] = useState<LearnChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // Opening a lesson switches to its tutor; leaving it falls back to the assistant.
  useEffect(() => {
    setMode(canTutor ? 'tutor' : 'assistant');
  }, [canTutor, topic?.id, chapter?.topicKey]);

  const activeMode: ChatMode = (mode === 'tutor' || !hasAssistant) && canTutor ? 'tutor' : 'assistant';
  const conversationKey =
    activeMode === 'tutor'
      ? chapter
        ? `chapter:${chapter.subjectKey}/${chapter.topicKey}`
        : `tutor:${topic?.id}`
      : `assistant:${jobPrefix}`;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setMessages([]);
    const request =
      activeMode === 'tutor' && chapter
        ? learningService.getChapterChat(chapter.subjectKey, chapter.topicKey)
        : activeMode === 'tutor' && topic
          ? learningService.getChatHistory(topic.id)
          : learningService.getAssistantHistory(jobPrefix ?? '');
    request
      .then((h) => !cancelled && setMessages(h))
      .catch((err) => !cancelled && setError(errorText(err, 'Could not load the chat.')))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // conversationKey captures mode, topic and job.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, conversationKey]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const send = async (text = input) => {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setError(null);
    setInput('');
    // Shown at once; the server's reply is appended when it arrives.
    const pending: LearnChatMessage = {
      id: `pending-${Date.now()}`,
      topicId: topic?.id ?? 'ASSISTANT',
      role: 'candidate',
      content: message,
      createdAt: new Date().toISOString(),
    };
    // The reply grows in place as the AI writes it, then is replaced by the saved message.
    const liveId = `live-${Date.now()}`;
    setMessages((m) => [...m, pending]);
    const onToken = (piece: string) =>
      setMessages((m) => {
        const live = m.find((x) => x.id === liveId);
        if (live) return m.map((x) => (x.id === liveId ? { ...x, content: x.content + piece } : x));
        return [
          ...m,
          {
            id: liveId,
            topicId: pending.topicId,
            role: 'assistant',
            content: piece,
            createdAt: new Date().toISOString(),
          },
        ];
      });
    try {
      const reply =
        activeMode === 'tutor' && chapter
          ? await learningService.streamChapterMessage(chapter.subjectKey, chapter.topicKey, message, onToken)
          : activeMode === 'tutor' && topic
            ? await learningService.streamChatMessage(topic.id, message, onToken)
            : await learningService.streamAssistantMessage(jobPrefix ?? '', message, onToken);
      setMessages((m) => [...m.filter((x) => x.id !== liveId), reply]);
    } catch (err) {
      // Nothing was saved on the server; put the text back so it can be resent.
      setMessages((m) => m.filter((x) => x.id !== pending.id && x.id !== liveId));
      setInput(message);
      setError(errorText(err, 'The assistant could not answer. Please try again.'));
    } finally {
      setSending(false);
    }
  };

  const suggestions =
    activeMode === 'tutor' && tutorTitle
      ? [
          `Explain ${tutorTitle} in simple terms`,
          'Give me another example',
          'What would an interviewer ask about this?',
        ]
      : ['Where am I weakest, and why?', 'Explain my L1 to L4 results', 'What should I study first this week?'];

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-6 right-6 z-40 inline-flex items-center gap-2 rounded-full bg-[var(--primary)] px-5 py-3 text-sm font-semibold text-white shadow-lg transition hover:opacity-90"
        style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
        aria-label="Open the AI learning assistant"
      >
        <MessageCircle size={18} />
        Ask AI
      </button>
    );
  }

  return (
    <div
      className="fixed bottom-4 right-4 z-40 flex h-[min(580px,80vh)] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--cardBg,var(--surface))] shadow-2xl"
      role="dialog"
      aria-label="AI learning assistant"
    >
      <div className="border-b border-[var(--border)] bg-[var(--surfaceHover)] px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
              <Bot size={16} className="text-[var(--primary)]" />
              Ask AI
            </p>
            <p className="truncate text-xs text-[var(--textSecondary)]">
              {activeMode === 'tutor' ? tutorTitle : `Your results · ${jobTitle ?? jobPrefix}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close chat"
            className="rounded p-1 text-[var(--textSecondary)] hover:text-[var(--text)]"
          >
            <X size={18} />
          </button>
        </div>
        {canTutor && hasAssistant && (
          <div className="mt-2 flex gap-1 rounded-lg bg-[var(--surface)] p-1 text-xs" role="tablist">
            {(['tutor', 'assistant'] as ChatMode[]).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={activeMode === m}
                onClick={() => setMode(m)}
                className={`flex-1 rounded-md px-2 py-1 font-medium ${
                  activeMode === m ? 'bg-[var(--primary)] text-white' : 'text-[var(--textSecondary)]'
                }`}
              >
                {m === 'tutor' ? (chapter ? 'This chapter' : 'This topic') : 'My results & plan'}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" />
          </div>
        ) : messages.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--textSecondary)]">
              {activeMode === 'tutor'
                ? chapter
                  ? 'Ask anything about this chapter: concepts, code, errors or interview answers.'
                  : 'Ask anything about this topic. I answer from your lesson and what your interview showed you need.'
                : 'Hi! I can explain your results, where you are weak, and what to learn next. I only use your own results.'}
            </p>
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => send(s)}
                className="block w-full rounded-lg border border-[var(--border)] px-3 py-2 text-left text-sm text-[var(--text)] hover:bg-[var(--surfaceHover)]"
              >
                {s}
              </button>
            ))}
          </div>
        ) : (
          messages.map((m) =>
            m.role === 'candidate' ? (
              <div key={m.id} className="ml-8 rounded-xl bg-[var(--primary)] px-3 py-2 text-sm text-white">
                <p className="whitespace-pre-line">{m.content}</p>
              </div>
            ) : (
              <div key={m.id} className="mr-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                <RichText text={m.content} />
              </div>
            ),
          )
        )}
        {sending && !messages[messages.length - 1]?.id.startsWith('live-') && (
          <div className="flex items-center gap-2 text-xs text-[var(--textSecondary)]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Thinking…
          </div>
        )}
        {error && <p className="text-xs text-[var(--error)]">{error}</p>}
        <div ref={endRef} />
      </div>

      <form
        className="flex items-end gap-2 border-t border-[var(--border)] p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          aria-label="Message"
          rows={2}
          maxLength={MAX_LENGTH}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder={activeMode === 'tutor' ? 'Ask AI about this topic…' : 'Ask AI about your results…'}
          className="flex-1 resize-none rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send"
          className="rounded-lg bg-[var(--primary)] p-2.5 text-white disabled:opacity-50"
        >
          <Send size={16} />
        </button>
      </form>
      <p className="px-3 pb-2 text-center text-[11px] text-[var(--textSecondary)]">
        Your administrator can see these chats.
      </p>
    </div>
  );
}

function errorText(err: unknown, fallback: string) {
  return err instanceof LearningServiceError ? err.message : fallback;
}
