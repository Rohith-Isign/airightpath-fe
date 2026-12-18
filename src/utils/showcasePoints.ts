/**
 * Parses a raw project description into clean bullet points.
 *
 * Handles:
 * - Explicit bullet lists (lines starting with `-`, `•`, or `*`)
 * - PDF/resume copy-pastes that wrap mid-sentence across newlines
 * - Multi-sentence pastes when a single block has no explicit bullets
 */
export function parseProjectPoints(raw: string | null | undefined): string[] {
  if (!raw || !raw.trim()) return [];

  const normalized = raw.replace(/\r\n/g, '\n').trim();
  const rawLines = normalized
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (rawLines.length === 0) return [];

  const bulletPattern = /^[-•*]\s+/;
  const allExplicitBullets = rawLines.every((line) => bulletPattern.test(line));

  if (allExplicitBullets) {
    return rawLines
      .map((line) => line.replace(bulletPattern, '').trim())
      .filter(Boolean);
  }

  // Merge hard-wrapped lines from PDF/resume copy-paste where a sentence
  // continues onto the next line without ending punctuation.
  const mergedLines: string[] = [];
  for (const line of rawLines) {
    const startsWithBullet = bulletPattern.test(line);
    const cleanLine = line.replace(bulletPattern, '').trim();
    if (!cleanLine) continue;

    if (mergedLines.length === 0 || startsWithBullet) {
      mergedLines.push(cleanLine);
      continue;
    }

    const prev = mergedLines[mergedLines.length - 1];
    const prevEndedSentence = /[.!?]$/.test(prev);
    const nextStartsLowerOrDigit = /^[a-z0-9,(]/.test(cleanLine);

    if (!prevEndedSentence || nextStartsLowerOrDigit) {
      // Preserve hyphenated words like "50-\nmeter" -> "50-meter"
      if (prev.endsWith('-')) {
        mergedLines[mergedLines.length - 1] = `${prev}${cleanLine}`;
      } else {
        mergedLines[mergedLines.length - 1] = `${prev} ${cleanLine}`;
      }
    } else {
      mergedLines.push(cleanLine);
    }
  }

  // If the result is still a single multi-sentence paragraph, split at sentence boundaries.
  if (mergedLines.length === 1) {
    const sentences = mergedLines[0]
      .split(/(?<=[.!?])\s+(?=[A-Z])/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length > 1) {
      return sentences;
    }
  }

  return mergedLines;
}

export function serializeProjectPoints(points: string[]): string {
  return points
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `• ${p}`)
    .join('\n');
}
