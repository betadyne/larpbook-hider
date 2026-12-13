const OBFUSCATION_CHARS_RE = /[\u200B\u200C\uFEFF\u00AD\u2060]/gu;
const LETTER_FLANKED_ZWJ_RE = /(?<=[\p{L}\p{N}])\u200D+(?=[\p{L}\p{N}])/gu;
const COLLAPSE_WHITESPACE_RE = /\s+/gu;

export function countCodePoints(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; ) {
    const code = text.codePointAt(i) ?? 0;
    count += 1;
    i += code > 0xffff ? 2 : 1;
  }
  return count;
}

export function truncateCodePoints(text: string, maxCodePoints: number): string {
  if (maxCodePoints <= 0) {
    return '';
  }
  let count = 0;
  let i = 0;
  while (i < text.length) {
    if (count >= maxCodePoints) {
      return text.slice(0, i);
    }
    const code = text.codePointAt(i) ?? 0;
    count += 1;
    i += code > 0xffff ? 2 : 1;
  }
  return text;
}

export function normalizeText(text: string): string {
  if (text.length === 0) {
    return '';
  }
  return text
    .normalize('NFKC')
    .replace(OBFUSCATION_CHARS_RE, '')
    .replace(LETTER_FLANKED_ZWJ_RE, '')
    .replace(COLLAPSE_WHITESPACE_RE, ' ')
    .trim();
}
