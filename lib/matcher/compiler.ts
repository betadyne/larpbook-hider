import {
  ACTIVE_MUTE_SCOPES,
  type ActiveMuteScope,
  MAX_REGEX_RULES,
  MAX_RULES,
  MAX_SCAN_CODE_POINTS,
  type MatchResult,
  type MuteRule,
} from '../types';
import { AhoCorasickMatcher, type PlainRuleEntry, SCOPE_BITS, scopesToMask } from './aho-corasick';
import { countCodePoints, normalizeText, truncateCodePoints } from './normalizer';
import { validatePlainPattern, validateRegexPattern } from './validator';

interface CompiledRegexRule {
  readonly ruleId: string;
  readonly pattern: string;
  readonly regex: RegExp;
  readonly expiresAt: number | null;
}

export interface CompiledMatcher {
  readonly plainRuleCount: number;
  readonly regexRuleCount: number;
  match(rawText: string, scope: ActiveMuteScope, now?: number): MatchResult | null;
  matchNormalized(normalizedText: string, scope: ActiveMuteScope, now?: number): MatchResult | null;
}

function createEmptyRegexBuckets(): Record<ActiveMuteScope, CompiledRegexRule[]> {
  return {
    home: [],
    groups: [],
    search: [],
    direct: [],
  };
}

export function compileMatcher(rules: readonly MuteRule[]): CompiledMatcher {
  const insensitiveEntries: PlainRuleEntry[] = [];
  const sensitiveEntries: PlainRuleEntry[] = [];
  const regexBuckets = createEmptyRegexBuckets();

  let totalCount = 0;
  let regexCount = 0;

  for (const rule of rules) {
    if (totalCount >= MAX_RULES) {
      break;
    }
    if (!rule.enabled) {
      continue;
    }

    const scopesMask = scopesToMask(rule.scopes);
    if (scopesMask === 0) {
      continue;
    }

    const trimmed = rule.pattern.trim();
    if (trimmed.length === 0 || countCodePoints(trimmed) === 0) {
      continue;
    }

    if (rule.isRegex) {
      if (regexCount >= MAX_REGEX_RULES) {
        continue;
      }
      const validation = validateRegexPattern(trimmed, rule.caseSensitive);
      if (!validation.ok) {
        continue;
      }

      let compiledRegex: RegExp;
      try {
        compiledRegex = new RegExp(trimmed, rule.caseSensitive ? 'u' : 'iu');
      } catch {
        // Invalid regex stored from corrupted input is skipped so other rules still work.
        continue;
      }

      const compiledRule: CompiledRegexRule = {
        ruleId: rule.id,
        pattern: trimmed,
        regex: compiledRegex,
        expiresAt: rule.expiresAt,
      };

      for (const scope of ACTIVE_MUTE_SCOPES) {
        if ((scopesMask & SCOPE_BITS[scope]) !== 0) {
          regexBuckets[scope].push(compiledRule);
        }
      }

      regexCount += 1;
      totalCount += 1;
      continue;
    }

    const plainValidation = validatePlainPattern(trimmed);
    if (!plainValidation.ok) {
      continue;
    }

    const normalizedPattern = normalizeText(trimmed);
    if (normalizedPattern.length === 0) {
      continue;
    }

    const entry: PlainRuleEntry = {
      ruleId: rule.id,
      pattern: trimmed,
      matchKey: rule.caseSensitive ? normalizedPattern : normalizedPattern.toLowerCase(),
      scopesMask,
      expiresAt: rule.expiresAt,
      matchWholeWord: rule.matchWholeWord,
    };

    if (rule.caseSensitive) {
      sensitiveEntries.push(entry);
    } else {
      insensitiveEntries.push(entry);
    }
    totalCount += 1;
  }

  const insensitiveAutomaton = new AhoCorasickMatcher(insensitiveEntries);
  const sensitiveAutomaton = new AhoCorasickMatcher(sensitiveEntries);
  const plainRuleCount = insensitiveEntries.length + sensitiveEntries.length;

  const matchNormalized = (
    normalizedText: string,
    scope: ActiveMuteScope,
    now = Date.now(),
  ): MatchResult | null => {
    if (normalizedText.length === 0 || (plainRuleCount === 0 && regexCount === 0)) {
      return null;
    }

    const boundedText = truncateCodePoints(normalizedText, MAX_SCAN_CODE_POINTS);

    if (insensitiveAutomaton.size > 0) {
      const hit = insensitiveAutomaton.findMatch(boundedText.toLowerCase(), SCOPE_BITS[scope], now);
      if (hit) {
        return hit;
      }
    }

    if (sensitiveAutomaton.size > 0) {
      const hit = sensitiveAutomaton.findMatch(boundedText, SCOPE_BITS[scope], now);
      if (hit) {
        return hit;
      }
    }

    const scopedRegexes = regexBuckets[scope];
    for (const rule of scopedRegexes) {
      if (rule.expiresAt !== null && rule.expiresAt <= now) {
        continue;
      }
      if (rule.regex.test(boundedText)) {
        return {
          ruleId: rule.ruleId,
          pattern: rule.pattern,
        };
      }
    }

    return null;
  };

  return {
    plainRuleCount,
    regexRuleCount: regexCount,
    matchNormalized,
    match: (rawText: string, scope: ActiveMuteScope, now = Date.now()): MatchResult | null =>
      matchNormalized(normalizeText(rawText), scope, now),
  };
}
