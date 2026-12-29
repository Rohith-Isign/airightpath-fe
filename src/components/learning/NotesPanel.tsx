import { useEffect, useRef, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { LearningServiceError, learningService } from '@/services/learning.service';

/**
 * The candidate's own notes on a topic, saved to their learning profile so they
 * are there after signing in on any device.
 *
 * Saves on the button, and quietly two seconds after typing stops, so a closed
 * tab loses at most a moment of typing.
 */
export function NotesPanel({ topicId }: { topicId: string }) {
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  // Latest typed and saved text, read by the unmount flush below.
  const latest = useRef({ content: '', saved: '' });
  latest.current = { content, saved: savedContent };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    learningService
      .getNote(topicId)
      .then((n) => {
        if (cancelled) return;
        setContent(n.content ?? '');
        setSavedContent(n.content ?? '');
        setUpdatedAt(n.updatedAt ?? null);
      })
      .catch((err) => !cancelled && setError(err instanceof LearningServiceError ? err.message : 'Could not load notes.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
      window.clearTimeout(timer.current);
      // Leaving the topic (or the tab) inside the debounce window: save what was typed.
      const { content: unsaved, saved } = latest.current;
      if (unsaved !== saved) void learningService.saveNote(topicId, unsaved).catch(() => undefined);
    };
  }, [topicId]);

  const save = async (text: string) => {
    setSaving(true);
    setError(null);
    try {
      const saved = await learningService.saveNote(topicId, text);
      setSavedContent(saved.content);
      setUpdatedAt(saved.updatedAt ?? null);
    } catch (err) {
      setError(err instanceof LearningServiceError ? err.message : 'Could not save your note.');
    } finally {
      setSaving(false);
    }
  };

  const onChange = (text: string) => {
    setContent(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(text), 2000);
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12" role="status" aria-label="Loading notes">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  const dirty = content !== savedContent;
  return (
    <div className="space-y-3">
      <textarea
        aria-label="Your notes for this topic"
        rows={14}
        maxLength={20000}
        value={content}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Write what you learned, questions to revisit, or examples in your own words…"
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 font-mono text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-[var(--textSecondary)]">
          {error ? (
            <span className="text-[var(--error)]">{error}</span>
          ) : saving ? (
            'Saving…'
          ) : dirty ? (
            'Unsaved changes'
          ) : updatedAt ? (
            `Saved ${new Date(updatedAt).toLocaleString()}`
          ) : (
            'Not saved yet'
          )}
        </span>
        <Button size="sm" leftIcon={<Save size={14} />} isLoading={saving} disabled={!dirty} onClick={() => save(content)}>
          Save note
        </Button>
      </div>
      <p className="text-xs text-[var(--textSecondary)]">Your administrator can see your notes.</p>
    </div>
  );
}
