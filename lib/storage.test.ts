import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  addRule,
  clearExpiredRules,
  computeExpiresAt,
  deleteRule,
  disableExpiredRules,
  exportBackupJson,
  getRuleStatus,
  getRules,
  getSettings,
  importBackupJson,
  isRuleExpired,
  parseAndValidateImport,
  quickAddRule,
  saveSettings,
  toggleRuleEnabled,
  updateRule,
} from './storage';
import {
  CURRENT_EXPORT_SCHEMA_VERSION,
  DURATION_PRESET_MS,
  MAX_IMPORT_BYTES,
  MAX_REGEX_RULES,
  MAX_RULES,
  type MuteRule,
} from './types';

function makeStoredRule(overrides: Partial<MuteRule> & { id: string; pattern: string }): MuteRule {
  return {
    isRegex: false,
    matchWholeWord: false,
    caseSensitive: false,
    enabled: true,
    scopes: ['home', 'groups', 'search', 'direct'],
    expiresAt: null,
    createdAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('storage layer', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  describe('defaults and settings', () => {
    it('returns default rules and settings when storage is empty', async () => {
      expect(await getRules()).toEqual([]);
      expect(await getSettings()).toEqual({
        globalEnabled: true,
        hideMode: 'hide',
      });
    });

    it('merges partial settings updates while preserving existing fields', async () => {
      const updated = await saveSettings({ hideMode: 'placeholder' });
      expect(updated).toEqual({
        globalEnabled: true,
        hideMode: 'placeholder',
      });
      expect(await getSettings()).toEqual(updated);
    });
  });

  describe('rule expiration and mutually exclusive status', () => {
    it('computes expiresAt from duration presets cleanly', () => {
      const now = 1_700_000_000_000;
      expect(computeExpiresAt('forever', now)).toBeNull();
      expect(computeExpiresAt('24h', now)).toBe(now + (DURATION_PRESET_MS['24h'] ?? 0));
      expect(computeExpiresAt('7d', now)).toBe(now + (DURATION_PRESET_MS['7d'] ?? 0));
      expect(computeExpiresAt('30d', now)).toBe(now + (DURATION_PRESET_MS['30d'] ?? 0));
    });

    it('classifies active, disabled, and expired as mutually exclusive statuses', () => {
      const now = 1_700_000_000_000;
      expect(getRuleStatus(makeStoredRule({ id: '1', pattern: 'a', enabled: true }), now)).toBe(
        'active',
      );
      expect(getRuleStatus(makeStoredRule({ id: '2', pattern: 'b', enabled: false }), now)).toBe(
        'disabled',
      );
      expect(
        getRuleStatus(
          makeStoredRule({ id: '3', pattern: 'c', enabled: true, expiresAt: now - 1 }),
          now,
        ),
      ).toBe('expired');
      expect(
        getRuleStatus(
          makeStoredRule({ id: '4', pattern: 'd', enabled: true, expiresAt: now }),
          now,
        ),
      ).toBe('expired');
      expect(
        getRuleStatus(
          makeStoredRule({ id: '5', pattern: 'e', enabled: false, expiresAt: now - 1000 }),
          now,
        ),
      ).toBe('expired');
      expect(
        getRuleStatus(
          makeStoredRule({ id: '6', pattern: 'f', enabled: true, expiresAt: now + 1000 }),
          now,
        ),
      ).toBe('active');
      expect(isRuleExpired(makeStoredRule({ id: '7', pattern: 'g', expiresAt: now }), now)).toBe(
        true,
      );
    });
  });

  describe('rule mutations and duplicate handling', () => {
    it('validates patterns and active scopes on addRule and forces matchWholeWord false for regex', async () => {
      expect(
        await addRule({
          pattern: '   ',
          isRegex: false,
          matchWholeWord: false,
          caseSensitive: false,
          scopes: ['home'],
          expiresAt: null,
        }),
      ).toMatchObject({ ok: false, code: 'EMPTY_PATTERN' });

      expect(
        await addRule({
          pattern: '(a+)+',
          isRegex: true,
          matchWholeWord: true,
          caseSensitive: false,
          scopes: ['home'],
          expiresAt: null,
        }),
      ).toMatchObject({ ok: false, code: 'UNSAFE_REGEX_REDOS' });

      expect(
        await addRule({
          pattern: 'spoiler',
          isRegex: false,
          matchWholeWord: false,
          caseSensitive: false,
          scopes: [],
          expiresAt: null,
        }),
      ).toMatchObject({ ok: false, code: 'EMPTY_SCOPES' });

      expect(
        await addRule({
          pattern: 'spoiler',
          isRegex: false,
          matchWholeWord: false,
          caseSensitive: false,
          scopes: ['comments'],
          expiresAt: null,
        }),
      ).toMatchObject({ ok: false, code: 'EMPTY_SCOPES' });

      const regexAdded = await addRule({
        pattern: '  spoilers?  ',
        isRegex: true,
        matchWholeWord: true,
        caseSensitive: false,
        scopes: ['home'],
        expiresAt: null,
      });
      expect(regexAdded.ok).toBe(true);
      if (regexAdded.ok) {
        expect(regexAdded.rule.pattern).toBe('spoilers?');
        expect(regexAdded.rule.matchWholeWord).toBe(false);
      }
    });

    it('detects normalized duplicates on overlapping scopes while allowing disjoint scopes and expired shadows', async () => {
      const now = 1_700_000_000_000;
      const first = await addRule(
        {
          pattern: 'ＳＰＯＩＬＥＲ',
          isRegex: false,
          matchWholeWord: false,
          caseSensitive: false,
          scopes: ['home'],
          expiresAt: null,
        },
        now,
      );
      expect(first.ok).toBe(true);

      const dup = await addRule(
        {
          pattern: 'spoiler',
          isRegex: false,
          matchWholeWord: false,
          caseSensitive: false,
          scopes: ['home', 'groups'],
          expiresAt: null,
        },
        now,
      );
      expect(dup).toMatchObject({ ok: false, code: 'DUPLICATE_RULE' });

      const disjoint = await addRule(
        {
          pattern: 'spoiler',
          isRegex: false,
          matchWholeWord: false,
          caseSensitive: false,
          scopes: ['groups'],
          expiresAt: null,
        },
        now,
      );
      expect(disjoint.ok).toBe(true);

      const expiredRule = await addRule(
        {
          pattern: 'leak',
          isRegex: false,
          matchWholeWord: false,
          caseSensitive: false,
          scopes: ['home'],
          expiresAt: now - 10,
        },
        now - 100,
      );
      expect(expiredRule.ok).toBe(true);

      const shadowActive = await addRule(
        {
          pattern: 'leak',
          isRegex: false,
          matchWholeWord: false,
          caseSensitive: false,
          scopes: ['home'],
          expiresAt: null,
        },
        now,
      );
      expect(shadowActive.ok).toBe(true);
    });

    it('quickAddRule creates defaults, blocks active duplicates, and reactivates disabled or expired rules', async () => {
      const now = 1_700_000_000_000;
      const created = await quickAddRule('  spoiler  ', now);
      expect(created).toMatchObject({
        ok: true,
        action: 'created',
        rule: {
          pattern: 'spoiler',
          isRegex: false,
          matchWholeWord: false,
          caseSensitive: false,
          enabled: true,
          scopes: ['home', 'groups', 'search', 'direct'],
          expiresAt: null,
        },
      });

      const blocked = await quickAddRule('SPOILER', now);
      expect(blocked).toMatchObject({ ok: false, code: 'DUPLICATE_RULE' });

      await fakeBrowser.storage.local.set({
        rules: [
          makeStoredRule({
            id: 'expired-1',
            pattern: 'drama',
            enabled: false,
            scopes: ['home', 'comments'],
            expiresAt: now - 500,
          }),
        ],
      });

      const reactivated = await quickAddRule('DRAMA', now);
      expect(reactivated.ok).toBe(true);
      if (reactivated.ok) {
        expect(reactivated.action).toBe('reactivated');
        expect(reactivated.rule.id).toBe('expired-1');
        expect(reactivated.rule.enabled).toBe(true);
        expect(reactivated.rule.expiresAt).toBeNull();
        expect(reactivated.rule.scopes).toEqual(['home', 'groups', 'search', 'direct', 'comments']);
      }

      await fakeBrowser.storage.local.set({
        rules: [
          makeStoredRule({
            id: 'exp-before-active',
            pattern: 'spoiler',
            enabled: false,
            expiresAt: now - 500,
          }),
          makeStoredRule({
            id: 'active-after-exp',
            pattern: 'spoiler',
            enabled: true,
            expiresAt: null,
          }),
        ],
      });

      const duplicateEvenWithPriorExpired = await quickAddRule('spoiler', now);
      expect(duplicateEvenWithPriorExpired).toMatchObject({ ok: false, code: 'DUPLICATE_RULE' });
      const storedAfterQuickAdd = await getRules();
      expect(storedAfterQuickAdd.filter((r) => r.enabled)).toHaveLength(1);
    });

    it('updates rules without self-duplicate conflict, preserves comments scope, and rejects unknown ids', async () => {
      const now = 1_700_000_000_000;
      await fakeBrowser.storage.local.set({
        rules: [
          makeStoredRule({
            id: 'r-edit',
            pattern: 'spoiler',
            scopes: ['home', 'comments'],
            expiresAt: now + 50_000,
          }),
        ],
      });

      const updated = await updateRule(
        'r-edit',
        {
          pattern: 'spoiler',
          isRegex: false,
          matchWholeWord: true,
          caseSensitive: false,
          scopes: ['home', 'direct'],
          expiresAt: now + 50_000,
        },
        now,
      );
      expect(updated.ok).toBe(true);
      if (updated.ok) {
        expect(updated.rule.matchWholeWord).toBe(true);
        expect(updated.rule.scopes).toEqual(['home', 'direct', 'comments']);
      }

      const missing = await updateRule('missing-id', {
        pattern: 'abc',
        isRegex: false,
        matchWholeWord: false,
        caseSensitive: false,
        scopes: ['home'],
        expiresAt: null,
      });
      expect(missing).toMatchObject({ ok: false, code: 'RULE_NOT_FOUND' });
    });

    it('resets expiresAt to null when re-enabling an expired rule and checks duplicate conflicts', async () => {
      const now = 1_700_000_000_000;
      await fakeBrowser.storage.local.set({
        rules: [
          makeStoredRule({
            id: 'exp-1',
            pattern: 'leak',
            enabled: false,
            expiresAt: now - 100,
          }),
        ],
      });

      const reEnabled = await toggleRuleEnabled('exp-1', true, now);
      expect(reEnabled.ok).toBe(true);
      if (reEnabled.ok) {
        expect(reEnabled.rule.enabled).toBe(true);
        expect(reEnabled.rule.expiresAt).toBeNull();
      }

      await fakeBrowser.storage.local.set({
        rules: [
          makeStoredRule({ id: 'active-1', pattern: 'leak', enabled: true, expiresAt: null }),
          makeStoredRule({
            id: 'exp-2',
            pattern: 'leak',
            enabled: false,
            expiresAt: now - 100,
          }),
        ],
      });

      const conflict = await toggleRuleEnabled('exp-2', true, now);
      expect(conflict).toMatchObject({ ok: false, code: 'DUPLICATE_RULE' });
    });

    it('deletes single rules, disables expired active rules without deleting, and clears expired rules', async () => {
      const now = 1_700_000_000_000;
      await fakeBrowser.storage.local.set({
        rules: [
          makeStoredRule({
            id: 'r1',
            pattern: 'keep-active',
            enabled: true,
            expiresAt: now + 5000,
          }),
          makeStoredRule({ id: 'r2', pattern: 'keep-disabled', enabled: false, expiresAt: null }),
          makeStoredRule({ id: 'r3', pattern: 'exp-active', enabled: true, expiresAt: now - 1 }),
          makeStoredRule({
            id: 'r4',
            pattern: 'exp-disabled',
            enabled: false,
            expiresAt: now - 50,
          }),
        ],
      });

      const disabledCount = await disableExpiredRules(now);
      expect(disabledCount).toBe(1);
      expect(await disableExpiredRules(now)).toBe(0);

      const afterSweep = await getRules();
      expect(afterSweep).toHaveLength(4);
      expect(afterSweep.find((r) => r.id === 'r3')?.enabled).toBe(false);

      const clearedCount = await clearExpiredRules(now);
      expect(clearedCount).toBe(2);
      const afterClear = await getRules();
      expect(afterClear.map((r) => r.id)).toEqual(['r1', 'r2']);

      expect(await deleteRule('r2')).toBe(true);
      expect(await deleteRule('missing')).toBe(false);
      expect((await getRules()).map((r) => r.id)).toEqual(['r1']);
    });

    it('enforces MAX_RULES and MAX_REGEX_RULES limits on mutations', async () => {
      const fullRules = Array.from({ length: MAX_RULES }, (_, i) =>
        makeStoredRule({ id: `r-${i}`, pattern: `kw${i}x` }),
      );
      await fakeBrowser.storage.local.set({ rules: fullRules });

      const overTotal = await quickAddRule('onemore');
      expect(overTotal).toMatchObject({ ok: false, code: 'MAX_RULES_EXCEEDED' });

      const fullRegex = Array.from({ length: MAX_REGEX_RULES }, (_, i) =>
        makeStoredRule({ id: `rx-${i}`, pattern: `rx${i}x`, isRegex: true }),
      );
      await fakeBrowser.storage.local.set({ rules: fullRegex });

      const overRegex = await addRule({
        pattern: 'extra\\d+',
        isRegex: true,
        matchWholeWord: false,
        caseSensitive: false,
        scopes: ['home'],
        expiresAt: null,
      });
      expect(overRegex).toMatchObject({ ok: false, code: 'MAX_REGEX_RULES_EXCEEDED' });
    });
  });

  describe('JSON export and atomic import', () => {
    it('exports versioned payload JSON with rules and settings.hideMode', async () => {
      await fakeBrowser.storage.local.set({
        rules: [makeStoredRule({ id: 'r1', pattern: 'spoiler' })],
        settings: { globalEnabled: false, hideMode: 'placeholder' },
      });

      const json = await exportBackupJson(1_700_000_123_000);
      const parsed = JSON.parse(json) as {
        schemaVersion: number;
        exportedAt: number;
        rules: MuteRule[];
        settings?: { hideMode: string };
      };
      expect(parsed.schemaVersion).toBe(CURRENT_EXPORT_SCHEMA_VERSION);
      expect(parsed.exportedAt).toBe(1_700_000_123_000);
      expect(parsed.rules).toHaveLength(1);
      expect(parsed.settings).toEqual({ hideMode: 'placeholder' });
    });

    it('rejects oversized, malformed, future-version, and invalid-rule imports atomically', async () => {
      const initialRule = makeStoredRule({ id: 'keep-me', pattern: 'original' });
      await fakeBrowser.storage.local.set({ rules: [initialRule] });

      const huge = ' '.repeat(MAX_IMPORT_BYTES + 1);
      expect(parseAndValidateImport(huge)).toMatchObject({ ok: false, code: 'FILE_TOO_LARGE' });

      expect(await importBackupJson('{bad json', 'replace')).toMatchObject({
        ok: false,
        code: 'INVALID_JSON',
      });
      expect(
        await importBackupJson(
          JSON.stringify({ schemaVersion: 2, exportedAt: 1, rules: [] }),
          'replace',
        ),
      ).toMatchObject({ ok: false, code: 'UNSUPPORTED_SCHEMA_VERSION' });
      expect(
        await importBackupJson(
          JSON.stringify({
            schemaVersion: 1,
            exportedAt: 1,
            rules: [makeStoredRule({ id: 'bad', pattern: '(a+)+', isRegex: true })],
          }),
          'replace',
        ),
      ).toMatchObject({ ok: false, code: 'INVALID_RULE' });

      expect(await getRules()).toEqual([initialRule]);
    });

    it('imports in merge mode deduplicating rules, regenerating colliding IDs, and preserving local hideMode', async () => {
      await fakeBrowser.storage.local.set({
        rules: [makeStoredRule({ id: 'shared-id', pattern: 'existing' })],
        settings: { globalEnabled: true, hideMode: 'hide' },
      });

      const payload = JSON.stringify({
        schemaVersion: 1,
        exportedAt: 1_700_000_000_000,
        settings: { hideMode: 'placeholder' },
        rules: [
          makeStoredRule({ id: 'dup-id', pattern: 'EXISTING' }),
          makeStoredRule({
            id: 'shared-id',
            pattern: 'imported-new',
            scopes: ['home', 'comments'],
          }),
        ],
      });

      const result = await importBackupJson(payload, 'merge');
      expect(result).toEqual({
        ok: true,
        importedCount: 1,
        skippedDuplicates: 1,
        regeneratedIds: 1,
        appliedHideMode: null,
      });

      const rules = await getRules();
      expect(rules).toHaveLength(2);
      expect(rules[0]?.id).toBe('shared-id');
      expect(rules[1]?.id).not.toBe('shared-id');
      expect(rules[1]?.scopes).toEqual(['home', 'comments']);
      expect((await getSettings()).hideMode).toBe('hide');
    });

    it('imports in replace mode regenerating internal duplicate IDs and applying imported hideMode', async () => {
      await fakeBrowser.storage.local.set({
        rules: [makeStoredRule({ id: 'old', pattern: 'oldrule' })],
        settings: { globalEnabled: false, hideMode: 'hide' },
      });

      const payload = JSON.stringify({
        schemaVersion: 1,
        exportedAt: 1_700_000_000_000,
        settings: { hideMode: 'placeholder' },
        rules: [
          makeStoredRule({ id: 'same', pattern: 'alpha' }),
          makeStoredRule({ id: 'same', pattern: 'beta' }),
        ],
      });

      const result = await importBackupJson(payload, 'replace');
      expect(result).toEqual({
        ok: true,
        importedCount: 2,
        skippedDuplicates: 0,
        regeneratedIds: 1,
        appliedHideMode: 'placeholder',
      });

      const rules = await getRules();
      expect(rules).toHaveLength(2);
      expect(rules[0]?.id).toBe('same');
      expect(rules[1]?.id).not.toBe('same');
      expect(await getSettings()).toEqual({
        globalEnabled: false,
        hideMode: 'placeholder',
      });
    });

    it('atomically rejects merge imports that exceed capacity limits', async () => {
      const existing = Array.from({ length: MAX_RULES }, (_, i) =>
        makeStoredRule({ id: `ex-${i}`, pattern: `exword${i}z` }),
      );
      await fakeBrowser.storage.local.set({ rules: existing });

      const payload = JSON.stringify({
        schemaVersion: 1,
        exportedAt: 1_700_000_000_000,
        rules: [makeStoredRule({ id: 'new-1', pattern: 'overflow' })],
      });

      const result = await importBackupJson(payload, 'merge');
      expect(result).toMatchObject({ ok: false, code: 'MAX_RULES_EXCEEDED' });
      expect(await getRules()).toHaveLength(MAX_RULES);
    });

    it('skips duplicate expired rules when merging the same backup twice', async () => {
      const now = 1_700_000_000_000;
      const payload = JSON.stringify({
        schemaVersion: 1,
        exportedAt: now,
        rules: [
          makeStoredRule({
            id: 'exp-backup',
            pattern: 'old-drama',
            enabled: false,
            expiresAt: now - 1000,
          }),
        ],
      });

      const first = await importBackupJson(payload, 'merge', now);
      expect(first).toMatchObject({ ok: true, importedCount: 1, skippedDuplicates: 0 });

      const second = await importBackupJson(payload, 'merge', now);
      expect(second).toMatchObject({ ok: true, importedCount: 0, skippedDuplicates: 1 });
      expect(await getRules()).toHaveLength(1);
    });
  });
});
