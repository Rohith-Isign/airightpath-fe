/**
 * The text last copied or cut inside the interview notepad.
 *
 * Pasting into the notepad is refused so an answer written elsewhere (by an AI tool, for instance) cannot be dropped
 * in. That also stopped a candidate pasting back their own line after copying or cutting it. Remembering what the
 * notepad itself last put on the clipboard lets exactly that text back in, and nothing else.
 */
let lastNotepadClip = '';

export function setNotepadClip(text: string) {
  lastNotepadClip = text;
}

/** Whether pasted text is what the candidate copied or cut from the notepad (line endings aside). */
export function isOwnNotepadText(pasted: string): boolean {
  const norm = (value: string) => value.replace(/\r\n/g, '\n');
  return lastNotepadClip !== '' && norm(pasted) === norm(lastNotepadClip);
}
