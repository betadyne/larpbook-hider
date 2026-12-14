import { describe, expect, it } from 'vitest';
import {
  buildRuleDraft,
  countRulesByStatus,
  filterRules,
  formatExpirationLabel,
  resolveDraftSubmission,
  validateDraftLive,
} from './options-rules';
import { ACTIVE_MUTE_SCOPES, MAX_REGEX_RULES, MAX_RULES, type MuteRule } from './types';

const NOW = 1_700_000_000_000;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function makeRule(overrides: Partial<MuteRule> = {}): MuteRule {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    pattern: overrides.pattern ?? 'spoiler',
    isRegex: overrides.isRegex ?? false,
    matchWholeWord: overrides.matchWholeWord ?? false,
    caseSensitive: overrides.caseSensitive ?? false,
    enabled: overrides.enabled ?? true,
    scopes: overrides.scopes ?? [...ACTIVE_MUTE_SCOPES],
    expiresAt: overrides.expiresAt === undefined ? null : overrides.expiresAt,
    createdAt: overrides.createdAt ?? NOW - DAY,
  };
}

describe('lib/options-rules', () => {
  describe('countRulesByStatus & filterRules', () => {
    const activeRule = makeRule({
      id: 'a1',
      pattern: 'Election News',
      enabled: true,
      expiresAt: null,
    });
    const disabledRule = makeRule({ id: 'd1', pattern: 'crypto', enabled: false, expiresAt: null });
    const expiredEnabledRule = makeRule({
      id: 'e1',
      pattern: 'Spoiler Alert',
      enabled: true,
      expiresAt: NOW - 1000,
    });
    const expiredDisabledRule = makeRule({
      id: 'e2',
      pattern: '^promo\\d+$',
      isRegex: true,
      enabled: false,
      expiresAt: NOW - DAY,
    });
    const rules = [activeRule, disabledRule, expiredEnabledRule, expiredDisabledRule];

    it('counts mutually exclusive statuses and regex totals accurately', () => {
      expect(countRulesByStatus(rules, NOW)).toEqual({
        all: 4,
        active: 1,
        disabled: 1,
        expired: 2,
        regex: 1,
      });
    });

    it('filters by mutually exclusive status and case-insensitive search query', () => {
      expect(filterRules(rules, '', 'all', NOW).map((r) => r.id)).toEqual(['a1', 'd1', 'e1', 'e2']);
      expect(filterRules(rules, '', 'active', NOW).map((r) => r.id)).toEqual(['a1']);
      expect(filterRules(rules, '', 'disabled', NOW).map((r) => r.id)).toEqual(['d1']);
      expect(filterRules(rules, '', 'expired', NOW).map((r) => r.id)).toEqual(['e1', 'e2']);
      expect(filterRules(rules, '  spoiler ', 'all', NOW).map((r) => r.id)).toEqual(['e1']);
      expect(filterRules(rules, 'election', 'active', NOW).map((r) => r.id)).toEqual(['a1']);
      expect(filterRules(rules, 'election', 'disabled', NOW)).toEqual([]);
    });
  });

  describe('formatExpirationLabel', () => {
    it('formats permanent, expired, under-an-hour, hours, and days cleanly without em/en dashes', () => {
      expect(formatExpirationLabel(makeRule({ expiresAt: null }), NOW)).toBe('Forever');
      expect(formatExpirationLabel(makeRule({ expiresAt: NOW }), NOW)).toBe('Expired');
      expect(formatExpirationLabel(makeRule({ expiresAt: NOW - 5000 }), NOW)).toBe('Expired');
      expect(formatExpirationLabel(makeRule({ expiresAt: NOW + 20 * 60 * 1000 }), NOW)).toBe(
        'Expires in < 1 hour',
      );
      expect(formatExpirationLabel(makeRule({ expiresAt: NOW + 5 * HOUR }), NOW)).toBe(
        'Expires in 5 hours',
      );
      expect(formatExpirationLabel(makeRule({ expiresAt: NOW + 1 * DAY }), NOW)).toBe(
        'Expires in 1 day',
      );
      expect(formatExpirationLabel(makeRule({ expiresAt: NOW + 6 * DAY + 2 * HOUR }), NOW)).toBe(
        'Expires in 7 days',
      );
    });
  });

  describe('buildRuleDraft & resolveDraftSubmission', () => {
    it('builds default create draft with all active scopes and Forever duration', () => {
      const draft = buildRuleDraft(undefined, NOW);
      expect(draft.pattern).toBe('');
      expect(draft.scopes).toEqual([...ACTIVE_MUTE_SCOPES]);
      expect(draft.duration).toBe('forever');
      expect(draft.isRegex).toBe(false);
      expect(draft.matchWholeWord).toBe(false);
      expect(draft.caseSensitive).toBe(false);
      expect(draft.hasReservedCommentsScope).toBe(false);
    });

    it('preserves remaining expiresAt via keep option when editing an active temporary rule', () => {
      const expiresAt = NOW + 4 * DAY;
      const existing = makeRule({
        id: 'temp-1',
        pattern: 'spoilers',
        scopes: ['home', 'comments'],
        expiresAt,
      });

      const draft = buildRuleDraft(existing, NOW);
      expect(draft.duration).toBe('keep');
      expect(draft.scopes).toEqual(['home']);
      expect(draft.hasReservedCommentsScope).toBe(true);

      const kept = resolveDraftSubmission(draft, existing, NOW);
      expect(kept.expiresAt).toBe(expiresAt);
      expect(kept.enabled).toBe(true);

      const updated = resolveDraftSubmission({ ...draft, duration: '7d' }, existing, NOW);
      expect(updated.expiresAt).toBe(NOW + 7 * DAY);
    });

    it('preserves expired state on keep and reactivates when picking a new duration on an expired rule', () => {
      const expiredAt = NOW - 2 * HOUR;
      const existing = makeRule({
        id: 'exp-1',
        enabled: false,
        expiresAt: expiredAt,
      });

      const draft = buildRuleDraft(existing, NOW);
      expect(draft.duration).toBe('keep');

      const kept = resolveDraftSubmission(draft, existing, NOW);
      expect(kept.expiresAt).toBe(expiredAt);
      expect(kept.enabled).toBe(false);

      const renewed = resolveDraftSubmission({ ...draft, duration: '24h' }, existing, NOW);
      expect(renewed.expiresAt).toBe(NOW + DAY);
      expect(renewed.enabled).toBe(true);
    });

    it('forces matchWholeWord false when isRegex is true', () => {
      const draft = {
        ...buildRuleDraft(undefined, NOW),
        pattern: 'cat|dog',
        isRegex: true,
        matchWholeWord: true,
      };
      const input = resolveDraftSubmission(draft, undefined, NOW);
      expect(input.isRegex).toBe(true);
      expect(input.matchWholeWord).toBe(false);
    });
  });

  describe('validateDraftLive', () => {
    it('flags invalid regex syntax, match-all, and ReDoS live', () => {
      const base = { ...buildRuleDraft(undefined, NOW), isRegex: true };

      expect(
        validateDraftLive({ ...base, pattern: '(unclosed' }, [], undefined, NOW).patternError,
      ).not.toBeNull();
      expect(
        validateDraftLive({ ...base, pattern: 'foo|' }, [], undefined, NOW).patternError,
      ).toContain('empty string');
      expect(
        validateDraftLive({ ...base, pattern: '(a+)+' }, [], undefined, NOW).patternError,
      ).toContain('nested quantifiers');
      expect(
        validateDraftLive({ ...base, pattern: 'spoiler\\s+alert' }, [], undefined, NOW)
          .patternError,
      ).toBeNull();
    });

    it('enforces scopes.length >= 1, duplicate detection, and rule/regex capacity limits', () => {
      const existing = [makeRule({ id: 'r1', pattern: 'spoiler', scopes: ['home'] })];

      const emptyScope = validateDraftLive(
        { ...buildRuleDraft(undefined, NOW), pattern: 'news', scopes: [] },
        existing,
        undefined,
        NOW,
      );
      expect(emptyScope.scopesError).toBe('Select at least one active scope.');
      expect(emptyScope.canSubmit).toBe(false);

      const dup = validateDraftLive(
        { ...buildRuleDraft(undefined, NOW), pattern: 'SPOILER', scopes: ['home', 'groups'] },
        existing,
        undefined,
        NOW,
      );
      expect(dup.duplicateError).not.toBeNull();
      expect(dup.canSubmit).toBe(false);

      const editingSelf = validateDraftLive(
        { ...buildRuleDraft(existing[0], NOW), scopes: ['home', 'groups'] },
        existing,
        'r1',
        NOW,
      );
      expect(editingSelf.duplicateError).toBeNull();
      expect(editingSelf.canSubmit).toBe(true);

      const fullRules = Array.from({ length: MAX_RULES }, (_, i) =>
        makeRule({ id: `r-${i}`, pattern: `word-${i}` }),
      );
      const atMax = validateDraftLive(
        { ...buildRuleDraft(undefined, NOW), pattern: 'extra' },
        fullRules,
        undefined,
        NOW,
      );
      expect(atMax.capacityError).toContain(String(MAX_RULES));
      expect(atMax.canSubmit).toBe(false);

      const fullRegex = Array.from({ length: MAX_REGEX_RULES }, (_, i) =>
        makeRule({ id: `rx-${i}`, pattern: `rx_${i}`, isRegex: true }),
      );
      const atRegexMax = validateDraftLive(
        { ...buildRuleDraft(undefined, NOW), pattern: 'rx_extra', isRegex: true },
        fullRegex,
        undefined,
        NOW,
      );
      expect(atRegexMax.capacityError).toContain(String(MAX_REGEX_RULES));
      expect(atRegexMax.canSubmit).toBe(false);

      const editingExistingRegexAtMax = validateDraftLive(
        { ...buildRuleDraft(fullRegex[0], NOW), pattern: 'rx_updated', isRegex: true },
        fullRegex,
        'rx-0',
        NOW,
      );
      expect(editingExistingRegexAtMax.capacityError).toBeNull();
      expect(editingExistingRegexAtMax.canSubmit).toBe(true);
    });
  });
});
