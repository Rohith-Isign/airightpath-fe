/** Mirrors the backend's explicit written-answer detector for streamed/legacy replies. */
export function detectWrittenAnswer(text: string): { cleanText: string; isCoding: boolean } {
  const tagged = /\[\s*CODING\s*\]/i.test(text);
  const cleanText = text.replace(/\[\s*(?:CODING|THEORY|NON-TECH)\s*\]\s*/gi, '').trim();
  const request = /(?:^|[.!?]\s+|[,;:]\s+|\b(?:please|now|then)\s+)(?:(?:could|can|would|will)\s+you\s+(?:please\s+)?)?(?:write|implement|code up|create|develop|fix|correct|rewrite|debug|type|enter|provide|submit|draft|complete|fill in)\b[^.!?\n]{0,100}\b(?:function|program|method|class|script|query|algorithm|snippet|code|logic|pseudo[ -]?code|solution|expression|output|input|test cases?|configuration|json|sql)\b/i;
  const notepad = /(?:^|[.!?]\s+|[,;:]\s+|\b(?:please|now|then)\s+)(?:(?:could|can|would|will)\s+you\s+(?:please\s+)?)?(?:write|type|enter|put|fill|complete|submit)\b[^.!?\n]{0,100}\b(?:in|into|using)\s+(?:the\s+|your\s+)?(?:notepad|editor|text box)\b/i;
  const openNotepad = /(?:^|[.!?]\s+|\bplease\s+)(?:(?:could|can|would)\s+you\s+)?(?:use|open)\s+(?:the\s+|your\s+)?(?:notepad|editor)\b/i;
  return { cleanText, isCoding: tagged || request.test(cleanText) || notepad.test(cleanText) || openNotepad.test(cleanText) };
}
