import { normalizeText } from './matcher/normalizer';
import { validatePlainPattern, validateRulePattern } from './matcher/validator';
import { rulesItem, settingsItem } from './storage-items';
import {
  ACTIVE_MUTE_SCOPES,
  ALL_MUTE_SCOPES,
  CURRENT_EXPORT_SCHEMA_VERSION,
  DURATION_PRESET_MS,
  type DurationPreset,
  type ExportPayload,
  type ExtensionSettings,
  type HideMode,
  MAX_IMPORT_BYTES,
  MAX_REGEX_RULES,
  MAX_RULES,
  type MuteRule,
  type MuteScope,
  QUICK_ADD_DEFAULTS,
  type RuleStatus,
  type ValidationErrorCode,
} from './types';

export { rulesItem, settingsItem };

export type RuleMutationErrorCode =
  | ValidationErrorCode
  | 'EMPTY_SCOPES'
  | 'DUPLICATE_RULE'
  | 'MAX_RULES_EXCEEDED'
  | 'MAX_REGEX_RULES_EXCEEDED'
  | 'RULE_NOT_FOUND';

export type RuleMutationResult =
  | { readonly ok: true; readonly rule: MuteRule; readonly action?: 'created' | 'reactivated' }
  | { readonly ok: false; readonly code: RuleMutationErrorCode; readonly message: string };

export interface RuleInput {
  readonly pattern: string;
  readonly isRegex: boolean;
  readonly matchWholeWord: boolean;
  readonly caseSensitive: boolean;
  readonly scopes: readonly MuteScope[];
  readonly expiresAt: number | null;
  readonly enabled?: boolean;
}

export type ImportMode = 'merge' | 'replace';

export type ImportErrorCode =
  | 'FILE_TOO_LARGE'
  | 'INVALID_JSON'
  | 'INVALID_SCHEMA'
  | 'UNSUPPORTED_SCHEMA_VERSION'
  | 'INVALID_RULE'
  | 'MAX_RULES_EXCEEDED'
  | 'MAX_REGEX_RULES_EXCEEDED';

export type ParsedImportResult =
  | { readonly ok: true; readonly payload: ExportPayload }
  | { readonly ok: false; readonly code: ImportErrorCode; readonly message: string };

export type ImportResult =
  | {
      readonly ok: true;
      readonly importedCount: number;
      readonly skippedDuplicates: number;
      readonly regeneratedIds: number;
      readonly appliedHideMode: HideMode | null;
    }
  | { readonly ok: false; readonly code: ImportErrorCode; readonly message: string };

export async function getRules(): Promise<MuteRule[]> {
  return rulesItem.getValue();
}

export async function getSettings(): Promise<ExtensionSettings> {
  return settingsItem.getValue();
}

export async function saveSettings(
  partial: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next: ExtensionSettings = {
    globalEnabled: partial.globalEnabled ?? current.globalEnabled,
    hideMode: partial.hideMode ?? current.hideMode,
  };
  await settingsItem.setValue(next);
  return next;
}

export function computeExpiresAt(preset: DurationPreset, now = Date.now()): number | null {
  const delta = DURATION_PRESET_MS[preset];
  return delta === null ? null : now + delta;
}

export function isRuleExpired(rule: Pick<MuteRule, 'expiresAt'>, now = Date.now()): boolean {
  return rule.expiresAt !== null && rule.expiresAt <= now;
}

export function getRuleStatus(
  rule: Pick<MuteRule, 'enabled' | 'expiresAt'>,
  now = Date.now(),
): RuleStatus {
  if (isRuleExpired(rule, now)) {
    return 'expired';
  }
  return rule.enabled ? 'active' : 'disabled';
}

export function hasActiveScope(scopes: readonly MuteScope[]): boolean {
  return scopes.some((scope) => scope !== 'comments');
}

function normalizeScopes(
  scopes: readonly MuteScope[],
  preserveCommentsFrom?: readonly MuteScope[],
): MuteScope[] {
  const allowed = new Set<MuteScope>(scopes);
  if (preserveCommentsFrom?.includes('comments')) {
    allowed.add('comments');
  }
  return ALL_MUTE_SCOPES.filter((scope) => allowed.has(scope));
}

function hasOverlappingActiveScope(
  left: readonly MuteScope[],
  right: readonly MuteScope[],
): boolean {
  for (const scope of left) {
    if (scope !== 'comments' && right.includes(scope)) {
      return true;
    }
  }
  return false;
}

export function getRuleMatchSignature(
  rule: Pick<MuteRule, 'pattern' | 'isRegex' | 'matchWholeWord' | 'caseSensitive'>,
): string {
  const trimmed = rule.pattern.trim();
  if (rule.isRegex) {
    return `r:${rule.caseSensitive ? '1' : '0'}:0:${trimmed}`;
  }
  const normalized = normalizeText(trimmed);
  const key = rule.caseSensitive ? normalized : normalized.toLowerCase();
  return `p:${rule.caseSensitive ? '1' : '0'}:${rule.matchWholeWord ? '1' : '0'}:${key}`;
}

export function findDuplicateRule(
  candidate: Pick<MuteRule, 'pattern' | 'isRegex' | 'matchWholeWord' | 'caseSensitive' | 'scopes'>,
  rules: readonly MuteRule[],
  now = Date.now(),
  excludeRuleId?: string,
): MuteRule | undefined {
  const sig = getRuleMatchSignature(candidate);
  return rules.find(
    (rule) =>
      rule.id !== excludeRuleId &&
      !isRuleExpired(rule, now) &&
      getRuleMatchSignature(rule) === sig &&
      hasOverlappingActiveScope(rule.scopes, candidate.scopes),
  );
}

function validateRuleBounds(
  rules: readonly MuteRule[],
  addingRegex: boolean,
): RuleMutationResult | null {
  if (rules.length >= MAX_RULES) {
    return {
      ok: false,
      code: 'MAX_RULES_EXCEEDED',
      message: `Maximum rule limit (${MAX_RULES}) reached.`,
    };
  }
  if (addingRegex) {
    const regexCount = rules.filter((rule) => rule.isRegex).length;
    if (regexCount >= MAX_REGEX_RULES) {
      return {
        ok: false,
        code: 'MAX_REGEX_RULES_EXCEEDED',
        message: `Maximum regex rule limit (${MAX_REGEX_RULES}) reached.`,
      };
    }
  }
  return null;
}

export async function addRule(input: RuleInput, now = Date.now()): Promise<RuleMutationResult> {
  const patternCheck = validateRulePattern(input.pattern, input.isRegex, input.caseSensitive);
  if (!patternCheck.ok) {
    return patternCheck;
  }
  if (!hasActiveScope(input.scopes)) {
    return {
      ok: false,
      code: 'EMPTY_SCOPES',
      message: 'Select at least one active scope.',
    };
  }

  const rules = await getRules();
  const limitError = validateRuleBounds(rules, input.isRegex);
  if (limitError) {
    return limitError;
  }

  const normalizedRule: MuteRule = {
    id: crypto.randomUUID(),
    pattern: input.pattern.trim(),
    isRegex: input.isRegex,
    matchWholeWord: input.isRegex ? false : input.matchWholeWord,
    caseSensitive: input.caseSensitive,
    enabled: input.enabled ?? true,
    scopes: normalizeScopes(input.scopes),
    expiresAt: input.expiresAt,
    createdAt: now,
  };

  if (findDuplicateRule(normalizedRule, rules, now)) {
    return {
      ok: false,
      code: 'DUPLICATE_RULE',
      message: 'An equivalent active or disabled rule already exists for the selected scopes.',
    };
  }

  await rulesItem.setValue([...rules, normalizedRule]);
  return { ok: true, rule: normalizedRule, action: 'created' };
}

export async function quickAddRule(
  rawPattern: string,
  now = Date.now(),
): Promise<RuleMutationResult> {
  const patternCheck = validatePlainPattern(rawPattern);
  if (!patternCheck.ok) {
    return patternCheck;
  }

  const trimmed = rawPattern.trim();
  const rules = await getRules();
  const candidate: Omit<MuteRule, 'id'> = {
    pattern: trimmed,
    isRegex: QUICK_ADD_DEFAULTS.isRegex,
    matchWholeWord: QUICK_ADD_DEFAULTS.matchWholeWord,
    caseSensitive: QUICK_ADD_DEFAULTS.caseSensitive,
    enabled: QUICK_ADD_DEFAULTS.enabled,
    scopes: [...QUICK_ADD_DEFAULTS.scopes],
    expiresAt: QUICK_ADD_DEFAULTS.expiresAt,
    createdAt: now,
  };

  const candidateSig = getRuleMatchSignature(candidate);
  const hasActiveMatch = rules.some(
    (rule) => getRuleMatchSignature(rule) === candidateSig && getRuleStatus(rule, now) === 'active',
  );
  if (hasActiveMatch) {
    return {
      ok: false,
      code: 'DUPLICATE_RULE',
      message: 'This keyword is already active.',
    };
  }

  const matchingIndex = rules.findIndex((rule) => getRuleMatchSignature(rule) === candidateSig);
  if (matchingIndex !== -1) {
    const existing = rules[matchingIndex];
    if (existing) {
      const reactivated: MuteRule = {
        ...existing,
        pattern: trimmed,
        enabled: true,
        expiresAt: null,
        scopes: normalizeScopes(ACTIVE_MUTE_SCOPES, existing.scopes),
      };
      const updated = [...rules];
      updated[matchingIndex] = reactivated;
      await rulesItem.setValue(updated);
      return { ok: true, rule: reactivated, action: 'reactivated' };
    }
  }

  const limitError = validateRuleBounds(rules, false);
  if (limitError) {
    return limitError;
  }

  const created: MuteRule = {
    id: crypto.randomUUID(),
    ...candidate,
  };
  await rulesItem.setValue([...rules, created]);
  return { ok: true, rule: created, action: 'created' };
}

export async function updateRule(
  id: string,
  input: RuleInput,
  now = Date.now(),
): Promise<RuleMutationResult> {
  const patternCheck = validateRulePattern(input.pattern, input.isRegex, input.caseSensitive);
  if (!patternCheck.ok) {
    return patternCheck;
  }
  if (!hasActiveScope(input.scopes)) {
    return {
      ok: false,
      code: 'EMPTY_SCOPES',
      message: 'Select at least one active scope.',
    };
  }

  const rules = await getRules();
  const index = rules.findIndex((rule) => rule.id === id);
  if (index === -1) {
    return {
      ok: false,
      code: 'RULE_NOT_FOUND',
      message: 'Rule not found.',
    };
  }

  const current = rules[index];
  if (!current) {
    return {
      ok: false,
      code: 'RULE_NOT_FOUND',
      message: 'Rule not found.',
    };
  }

  if (input.isRegex && !current.isRegex) {
    const regexCount = rules.filter((rule) => rule.isRegex).length;
    if (regexCount >= MAX_REGEX_RULES) {
      return {
        ok: false,
        code: 'MAX_REGEX_RULES_EXCEEDED',
        message: `Maximum regex rule limit (${MAX_REGEX_RULES}) reached.`,
      };
    }
  }

  const nextRule: MuteRule = {
    ...current,
    pattern: input.pattern.trim(),
    isRegex: input.isRegex,
    matchWholeWord: input.isRegex ? false : input.matchWholeWord,
    caseSensitive: input.caseSensitive,
    enabled: input.enabled ?? current.enabled,
    scopes: normalizeScopes(input.scopes, current.scopes),
    expiresAt: input.expiresAt,
  };

  if (findDuplicateRule(nextRule, rules, now, id)) {
    return {
      ok: false,
      code: 'DUPLICATE_RULE',
      message: 'An equivalent rule already exists for the selected scopes.',
    };
  }

  const nextRules = [...rules];
  nextRules[index] = nextRule;
  await rulesItem.setValue(nextRules);
  return { ok: true, rule: nextRule };
}

export async function toggleRuleEnabled(
  id: string,
  enabled: boolean,
  now = Date.now(),
): Promise<RuleMutationResult> {
  const rules = await getRules();
  const index = rules.findIndex((rule) => rule.id === id);
  const current = index === -1 ? undefined : rules[index];
  if (!current) {
    return {
      ok: false,
      code: 'RULE_NOT_FOUND',
      message: 'Rule not found.',
    };
  }

  const wasExpired = isRuleExpired(current, now);
  const nextRule: MuteRule = {
    ...current,
    enabled,
    expiresAt: enabled && wasExpired ? null : current.expiresAt,
  };

  if (enabled && !isRuleExpired(nextRule, now) && findDuplicateRule(nextRule, rules, now, id)) {
    return {
      ok: false,
      code: 'DUPLICATE_RULE',
      message: 'An equivalent active rule already exists for the selected scopes.',
    };
  }

  const nextRules = [...rules];
  nextRules[index] = nextRule;
  await rulesItem.setValue(nextRules);
  return { ok: true, rule: nextRule };
}

export async function deleteRule(id: string): Promise<boolean> {
  const rules = await getRules();
  const nextRules = rules.filter((rule) => rule.id !== id);
  if (nextRules.length === rules.length) {
    return false;
  }
  await rulesItem.setValue(nextRules);
  return true;
}

export async function clearExpiredRules(now = Date.now()): Promise<number> {
  const rules = await getRules();
  const kept = rules.filter((rule) => !isRuleExpired(rule, now));
  const removed = rules.length - kept.length;
  if (removed > 0) {
    await rulesItem.setValue(kept);
  }
  return removed;
}

export async function disableExpiredRules(now = Date.now()): Promise<number> {
  const initialRules = await getRules();
  const expiredIds = new Set(
    initialRules.filter((rule) => rule.enabled && isRuleExpired(rule, now)).map((rule) => rule.id),
  );
  if (expiredIds.size === 0) {
    return 0;
  }

  // Re-read immediately before writing to reduce races with concurrent UI edits.
  const latestRules = await getRules();
  let disabledCount = 0;
  const nextRules = latestRules.map((rule) => {
    if (expiredIds.has(rule.id) && rule.enabled && isRuleExpired(rule, now)) {
      disabledCount += 1;
      return { ...rule, enabled: false };
    }
    return rule;
  });

  if (disabledCount > 0) {
    await rulesItem.setValue(nextRules);
  }
  return disabledCount;
}

export async function exportBackupPayload(now = Date.now()): Promise<ExportPayload> {
  const [rules, settings] = await Promise.all([getRules(), getSettings()]);
  return {
    schemaVersion: CURRENT_EXPORT_SCHEMA_VERSION,
    exportedAt: now,
    rules,
    settings: {
      hideMode: settings.hideMode,
    },
  };
}

export async function exportBackupJson(now = Date.now()): Promise<string> {
  const payload = await exportBackupPayload(now);
  return JSON.stringify(payload, null, 2);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMuteScope(value: unknown): value is MuteScope {
  return typeof value === 'string' && ALL_MUTE_SCOPES.includes(value as MuteScope);
}

function parseRawRule(raw: unknown, index: number): MuteRule | string {
  if (!isRecord(raw)) {
    return `Rule at index ${index} must be an object.`;
  }
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0) {
    return `Rule at index ${index} has an invalid id.`;
  }
  if (typeof raw.pattern !== 'string') {
    return `Rule at index ${index} has a non-string pattern.`;
  }
  if (
    typeof raw.isRegex !== 'boolean' ||
    typeof raw.matchWholeWord !== 'boolean' ||
    typeof raw.caseSensitive !== 'boolean' ||
    typeof raw.enabled !== 'boolean'
  ) {
    return `Rule at index ${index} has invalid boolean flags.`;
  }
  if (!Array.isArray(raw.scopes) || !raw.scopes.every(isMuteScope)) {
    return `Rule at index ${index} has invalid scopes.`;
  }
  const normalizedScopes = normalizeScopes(raw.scopes);
  if (!hasActiveScope(normalizedScopes)) {
    return `Rule at index ${index} must include at least one active scope.`;
  }
  if (
    raw.expiresAt !== null &&
    (typeof raw.expiresAt !== 'number' || !Number.isFinite(raw.expiresAt))
  ) {
    return `Rule at index ${index} has an invalid expiresAt timestamp.`;
  }
  if (typeof raw.createdAt !== 'number' || !Number.isFinite(raw.createdAt)) {
    return `Rule at index ${index} has an invalid createdAt timestamp.`;
  }

  const patternCheck = validateRulePattern(raw.pattern, raw.isRegex, raw.caseSensitive);
  if (!patternCheck.ok) {
    return `Rule at index ${index}: ${patternCheck.message}`;
  }

  return {
    id: raw.id.trim(),
    pattern: raw.pattern.trim(),
    isRegex: raw.isRegex,
    matchWholeWord: raw.isRegex ? false : raw.matchWholeWord,
    caseSensitive: raw.caseSensitive,
    enabled: raw.enabled,
    scopes: normalizedScopes,
    expiresAt: raw.expiresAt,
    createdAt: raw.createdAt,
  };
}

export function parseAndValidateImport(rawJson: string): ParsedImportResult {
  const byteSize = new TextEncoder().encode(rawJson).byteLength;
  if (byteSize > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      message: 'Import file exceeds the 1 MB maximum size limit.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      code: 'INVALID_JSON',
      message: 'File is not valid JSON.',
    };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      code: 'INVALID_SCHEMA',
      message: 'Backup root must be a JSON object.',
    };
  }

  if (typeof parsed.schemaVersion !== 'number' || !Number.isInteger(parsed.schemaVersion)) {
    return {
      ok: false,
      code: 'INVALID_SCHEMA',
      message: 'Missing or invalid schemaVersion.',
    };
  }
  if (parsed.schemaVersion < 1 || parsed.schemaVersion > CURRENT_EXPORT_SCHEMA_VERSION) {
    return {
      ok: false,
      code: 'UNSUPPORTED_SCHEMA_VERSION',
      message: `Unsupported backup schemaVersion: ${parsed.schemaVersion}.`,
    };
  }

  if (typeof parsed.exportedAt !== 'number' || !Number.isFinite(parsed.exportedAt)) {
    return {
      ok: false,
      code: 'INVALID_SCHEMA',
      message: 'Missing or invalid exportedAt timestamp.',
    };
  }

  if (!Array.isArray(parsed.rules)) {
    return {
      ok: false,
      code: 'INVALID_SCHEMA',
      message: 'Backup payload must contain a rules array.',
    };
  }

  if (parsed.rules.length > MAX_RULES) {
    return {
      ok: false,
      code: 'MAX_RULES_EXCEEDED',
      message: `Backup contains more than ${MAX_RULES} rules.`,
    };
  }

  let validatedSettings: Pick<ExtensionSettings, 'hideMode'> | undefined;
  if (parsed.settings !== undefined) {
    if (
      !isRecord(parsed.settings) ||
      (parsed.settings.hideMode !== 'hide' && parsed.settings.hideMode !== 'placeholder')
    ) {
      return {
        ok: false,
        code: 'INVALID_SCHEMA',
        message: 'Backup settings.hideMode must be "hide" or "placeholder".',
      };
    }
    validatedSettings = { hideMode: parsed.settings.hideMode };
  }

  const validatedRules: MuteRule[] = [];
  let regexCount = 0;

  for (let i = 0; i < parsed.rules.length; i += 1) {
    const entry = parseRawRule(parsed.rules[i], i);
    if (typeof entry === 'string') {
      return {
        ok: false,
        code: 'INVALID_RULE',
        message: entry,
      };
    }
    if (entry.isRegex) {
      regexCount += 1;
      if (regexCount > MAX_REGEX_RULES) {
        return {
          ok: false,
          code: 'MAX_REGEX_RULES_EXCEEDED',
          message: `Backup contains more than ${MAX_REGEX_RULES} regex rules.`,
        };
      }
    }
    validatedRules.push(entry);
  }

  return {
    ok: true,
    payload: {
      schemaVersion: parsed.schemaVersion,
      exportedAt: parsed.exportedAt,
      rules: validatedRules,
      ...(validatedSettings ? { settings: validatedSettings } : {}),
    },
  };
}

export async function importBackupJson(
  rawJson: string,
  mode: ImportMode,
  now = Date.now(),
): Promise<ImportResult> {
  const parsed = parseAndValidateImport(rawJson);
  if (!parsed.ok) {
    return parsed;
  }

  const { payload } = parsed;

  if (mode === 'replace') {
    const seenIds = new Set<string>();
    let regeneratedIds = 0;
    const nextRules = payload.rules.map((rule) => {
      if (seenIds.has(rule.id)) {
        regeneratedIds += 1;
        let nextId = crypto.randomUUID();
        while (seenIds.has(nextId)) {
          nextId = crypto.randomUUID();
        }
        seenIds.add(nextId);
        return { ...rule, id: nextId };
      }
      seenIds.add(rule.id);
      return rule;
    });

    await rulesItem.setValue(nextRules);
    let appliedHideMode: HideMode | null = null;
    if (payload.settings) {
      await saveSettings({ hideMode: payload.settings.hideMode });
      appliedHideMode = payload.settings.hideMode;
    }

    return {
      ok: true,
      importedCount: nextRules.length,
      skippedDuplicates: 0,
      regeneratedIds,
      appliedHideMode,
    };
  }

  const existing = await getRules();
  const seenIds = new Set(existing.map((rule) => rule.id));
  const merged = [...existing];
  let importedCount = 0;
  let skippedDuplicates = 0;
  let regeneratedIds = 0;

  for (const rule of payload.rules) {
    const incomingSig = getRuleMatchSignature(rule);
    const isDuplicateExpired =
      isRuleExpired(rule, now) &&
      merged.some(
        (existingRule) =>
          isRuleExpired(existingRule, now) &&
          getRuleMatchSignature(existingRule) === incomingSig &&
          hasOverlappingActiveScope(existingRule.scopes, rule.scopes),
      );
    if (findDuplicateRule(rule, merged, now) || isDuplicateExpired) {
      skippedDuplicates += 1;
      continue;
    }

    let finalRule = rule;
    if (seenIds.has(rule.id)) {
      regeneratedIds += 1;
      let nextId = crypto.randomUUID();
      while (seenIds.has(nextId)) {
        nextId = crypto.randomUUID();
      }
      finalRule = { ...rule, id: nextId };
    }
    seenIds.add(finalRule.id);
    merged.push(finalRule);
    importedCount += 1;
  }

  if (merged.length > MAX_RULES) {
    return {
      ok: false,
      code: 'MAX_RULES_EXCEEDED',
      message: `Merging would exceed the ${MAX_RULES}-rule capacity limit.`,
    };
  }

  const totalRegex = merged.filter((rule) => rule.isRegex).length;
  if (totalRegex > MAX_REGEX_RULES) {
    return {
      ok: false,
      code: 'MAX_REGEX_RULES_EXCEEDED',
      message: `Merging would exceed the ${MAX_REGEX_RULES}-regex limit.`,
    };
  }

  await rulesItem.setValue(merged);
  return {
    ok: true,
    importedCount,
    skippedDuplicates,
    regeneratedIds,
    appliedHideMode: null,
  };
}
