export interface ParsedMentorRequest {
  meta: { label: string; value: string }[];
  metaMap: Record<string, string>;
  details: string;
}

const META_KEYS = [
  'Connection mode',
  'Preferred language',
  'Preferred time',
  'Contact',
  'Target role',
];

/**
 * Parses structured mentor request fields stored inside `CareerSupportRequest.message`.
 * Falls back gracefully to plain text for older support requests.
 */
export function parseMentorRequestMessage(raw: string): ParsedMentorRequest {
  const separator = '\n\nDetails:\n';
  const idx = raw.indexOf(separator);
  if (idx === -1) {
    return { meta: [], metaMap: {}, details: raw };
  }
  const headerLines = raw.slice(0, idx).split('\n');
  const meta: { label: string; value: string }[] = [];
  const metaMap: Record<string, string> = {};
  for (const line of headerLines) {
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const label = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (META_KEYS.includes(label) && value) {
      meta.push({ label, value });
      metaMap[label] = value;
    }
  }
  const details = raw.slice(idx + separator.length).trim();
  return meta.length > 0 ? { meta, metaMap, details } : { meta: [], metaMap: {}, details: raw };
}
