import { MAX_PATTERN_CODE_POINTS, type PatternValidationResult } from '../types';
import { countCodePoints, normalizeText } from './normalizer';

const MAX_QUANTIFIER_BOUND = 100;
const MAX_UNBOUNDED_WILDCARDS = 2;

interface QuantifierInfo {
  readonly nextIndex: number;
  readonly repeating: boolean;
  readonly unbounded: boolean;
  readonly excessiveBound: boolean;
}

interface GroupFrame {
  hasAlternation: boolean;
  hasInnerRepeat: boolean;
}

function skipEscape(source: string, slashIndex: number): { nextIndex: number; isBackref: boolean } {
  const next = slashIndex + 1;
  if (next >= source.length) {
    return { nextIndex: source.length, isBackref: false };
  }
  const ch = source[next];
  if (ch === undefined) {
    return { nextIndex: source.length, isBackref: false };
  }
  if (ch >= '1' && ch <= '9') {
    return { nextIndex: next + 1, isBackref: true };
  }
  if (ch === 'k' && source[next + 1] === '<') {
    const end = source.indexOf('>', next + 2);
    return {
      nextIndex: end === -1 ? next + 2 : end + 1,
      isBackref: true,
    };
  }
  if ((ch === 'p' || ch === 'P' || ch === 'u') && source[next + 1] === '{') {
    const end = source.indexOf('}', next + 2);
    return {
      nextIndex: end === -1 ? next + 2 : end + 1,
      isBackref: false,
    };
  }
  if (ch === 'u') {
    return { nextIndex: Math.min(source.length, next + 5), isBackref: false };
  }
  if (ch === 'x' || ch === 'c') {
    return {
      nextIndex: Math.min(source.length, next + (ch === 'x' ? 3 : 2)),
      isBackref: false,
    };
  }
  const code = source.codePointAt(next) ?? 0;
  return { nextIndex: next + (code > 0xffff ? 2 : 1), isBackref: false };
}

function skipCharClass(
  source: string,
  openIndex: number,
): { nextIndex: number; isWildcard: boolean } {
  let i = openIndex + 1;
  const contentStart = i;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '\\') {
      i = skipEscape(source, i).nextIndex;
      continue;
    }
    if (ch === ']') {
      const body = source.slice(contentStart, i);
      const isWildcard =
        body === '^' ||
        body === '\\s\\S' ||
        body === '\\S\\s' ||
        body === '\\w\\W' ||
        body === '\\W\\w' ||
        body === '\\d\\D' ||
        body === '\\D\\d';
      return { nextIndex: i + 1, isWildcard };
    }
    i += 1;
  }
  return { nextIndex: source.length, isWildcard: false };
}

function skipGroupHeader(source: string, openIndex: number): number {
  const afterParen = openIndex + 1;
  if (source[afterParen] !== '?') {
    return afterParen;
  }
  if (
    source[afterParen + 1] === ':' ||
    source[afterParen + 1] === '=' ||
    source[afterParen + 1] === '!'
  ) {
    return afterParen + 2;
  }
  if (source[afterParen + 1] === '<') {
    const third = source[afterParen + 2];
    if (third === '=' || third === '!') {
      return afterParen + 3;
    }
    const closeAngle = source.indexOf('>', afterParen + 2);
    return closeAngle === -1 ? afterParen + 2 : closeAngle + 1;
  }
  return afterParen + 1;
}

function isAsciiDigit(ch: string | undefined): ch is string {
  return ch !== undefined && ch >= '0' && ch <= '9';
}

function parseBracedQuantifier(source: string, startIndex: number): QuantifierInfo | null {
  let i = startIndex + 1;
  let minStr = '';
  while (i < source.length && isAsciiDigit(source[i])) {
    minStr += source[i];
    i += 1;
  }
  if (minStr.length === 0) {
    return null;
  }
  const min = Number(minStr);
  let max: number | null = min;
  if (source[i] === ',') {
    i += 1;
    let maxStr = '';
    while (i < source.length && isAsciiDigit(source[i])) {
      maxStr += source[i];
      i += 1;
    }
    max = maxStr.length === 0 ? null : Number(maxStr);
  }
  if (source[i] !== '}') {
    return null;
  }
  i += 1;
  if (source[i] === '?') {
    i += 1;
  }
  const excessiveBound = min > MAX_QUANTIFIER_BOUND || (max !== null && max > MAX_QUANTIFIER_BOUND);
  const unbounded = max === null;
  const repeating = max === null || max > 1;
  return { nextIndex: i, repeating, unbounded, excessiveBound };
}

function parseQuantifier(source: string, index: number): QuantifierInfo | null {
  if (index >= source.length) {
    return null;
  }
  const ch = source[index];
  if (ch === '*' || ch === '+' || ch === '?') {
    const next = source[index + 1] === '?' ? index + 2 : index + 1;
    return {
      nextIndex: next,
      repeating: ch === '*' || ch === '+',
      unbounded: ch === '*' || ch === '+',
      excessiveBound: false,
    };
  }
  if (ch === '{') {
    return parseBracedQuantifier(source, index);
  }
  return null;
}

function hasUnsafeRegexConstruct(source: string): boolean {
  const groupStack: GroupFrame[] = [];
  let unboundedWildcards = 0;
  let i = 0;

  const markRepeatInCurrentGroup = () => {
    const top = groupStack[groupStack.length - 1];
    if (top) {
      top.hasInnerRepeat = true;
    }
  };

  while (i < source.length) {
    const ch = source[i];

    if (ch === '\\') {
      const esc = skipEscape(source, i);
      if (esc.isBackref) {
        return true;
      }
      i = esc.nextIndex;
    } else if (ch === '[') {
      const cls = skipCharClass(source, i);
      i = cls.nextIndex;
      const q = parseQuantifier(source, i);
      if (q) {
        if (q.excessiveBound) {
          return true;
        }
        if (q.repeating) {
          markRepeatInCurrentGroup();
          if (cls.isWildcard && q.unbounded) {
            unboundedWildcards += 1;
            if (unboundedWildcards > MAX_UNBOUNDED_WILDCARDS) {
              return true;
            }
          }
        }
        i = q.nextIndex;
      }
      continue;
    } else if (ch === '(') {
      groupStack.push({ hasAlternation: false, hasInnerRepeat: false });
      i = skipGroupHeader(source, i);
      continue;
    } else if (ch === '|') {
      const top = groupStack[groupStack.length - 1];
      if (top) {
        top.hasAlternation = true;
      }
      i += 1;
      continue;
    } else if (ch === ')') {
      const frame = groupStack.pop();
      i += 1;
      const q = parseQuantifier(source, i);
      const propagateFrameToParent = () => {
        const parent = groupStack[groupStack.length - 1];
        if (!parent || !frame) {
          return;
        }
        if (frame.hasInnerRepeat) {
          parent.hasInnerRepeat = true;
        }
        if (frame.hasAlternation) {
          parent.hasAlternation = true;
        }
      };
      if (q) {
        if (q.excessiveBound) {
          return true;
        }
        if (q.repeating && frame) {
          if (frame.hasInnerRepeat || frame.hasAlternation) {
            return true;
          }
          markRepeatInCurrentGroup();
        } else {
          propagateFrameToParent();
        }
        i = q.nextIndex;
      } else {
        propagateFrameToParent();
      }
      continue;
    } else {
      const code = source.codePointAt(i) ?? 0;
      i += code > 0xffff ? 2 : 1;
    }

    const q = parseQuantifier(source, i);
    if (q) {
      if (q.excessiveBound) {
        return true;
      }
      if (q.repeating) {
        markRepeatInCurrentGroup();
        if (ch === '.' && q.unbounded) {
          unboundedWildcards += 1;
          if (unboundedWildcards > MAX_UNBOUNDED_WILDCARDS) {
            return true;
          }
        }
      }
      i = q.nextIndex;
    }
  }

  return false;
}

export function validatePlainPattern(pattern: string): PatternValidationResult {
  const trimmed = pattern.trim();
  if (trimmed.length === 0 || normalizeText(trimmed).length === 0) {
    return {
      ok: false,
      code: 'EMPTY_PATTERN',
      message: 'Pattern cannot be empty.',
    };
  }
  if (countCodePoints(trimmed) > MAX_PATTERN_CODE_POINTS) {
    return {
      ok: false,
      code: 'PATTERN_TOO_LONG',
      message: `Pattern must be ${MAX_PATTERN_CODE_POINTS} characters or fewer.`,
    };
  }
  return { ok: true };
}

export function validateRegexPattern(
  pattern: string,
  caseSensitive = false,
): PatternValidationResult {
  const trimmed = pattern.trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      code: 'EMPTY_PATTERN',
      message: 'Pattern cannot be empty.',
    };
  }
  if (countCodePoints(trimmed) > MAX_PATTERN_CODE_POINTS) {
    return {
      ok: false,
      code: 'PATTERN_TOO_LONG',
      message: `Pattern must be ${MAX_PATTERN_CODE_POINTS} characters or fewer.`,
    };
  }

  let compiled: RegExp;
  try {
    compiled = new RegExp(trimmed, caseSensitive ? 'u' : 'iu');
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Invalid regular expression syntax.';
    return {
      ok: false,
      code: 'INVALID_REGEX_SYNTAX',
      message: detail,
    };
  }

  if (hasUnsafeRegexConstruct(trimmed)) {
    return {
      ok: false,
      code: 'UNSAFE_REGEX_REDOS',
      message:
        'Regex uses nested quantifiers, quantified alternations, backreferences, or excessive wildcards.',
    };
  }

  if (compiled.test('')) {
    return {
      ok: false,
      code: 'MATCHES_EMPTY_STRING',
      message: 'Regex pattern cannot match an empty string or every post.',
    };
  }

  return { ok: true };
}

export function validateRulePattern(
  pattern: string,
  isRegex: boolean,
  caseSensitive = false,
): PatternValidationResult {
  return isRegex ? validateRegexPattern(pattern, caseSensitive) : validatePlainPattern(pattern);
}
