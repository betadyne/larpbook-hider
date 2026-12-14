import { countCodePoints } from './matcher/normalizer';
import { validateRulePattern } from './matcher/validator';
import {
  computeExpiresAt,
  findDuplicateRule,
  getRuleStatus,
  isRuleExpired,
  type RuleInput,
} from './storage';
import {
  ACTIVE_MUTE_SCOPES,
  type ActiveMuteScope,
  type DurationPreset,
  MAX_PATTERN_CODE_POINTS,
  MAX_REGEX_RULES,
  MAX_RULES,
  type MuteRule,
  type RuleStatus,
} from './types';

export type StatusFilter = 'all' | RuleStatus;
export type DurationChoice = DurationPreset | 'keep';

export interface RuleStatusCounts {
  readonly all: number;
  readonly active: number;
  readonly disabled: number;
  readonly expired: number;
  readonly regex: number;
}

export interface RuleDraft {
  readonly pattern: string;
  readonly isRegex: boolean;
  readonly matchWholeWord: boolean;
  readonly caseSensitive: boolean;
  readonly scopes: ActiveMuteScope[];
  readonly duration: DurationChoice;
  readonly hasReservedCommentsScope: boolean;
}

export interface LiveDraftValidation {
  readonly codePoints: number;
  readonly isOverLength: boolean;
  readonly patternError: string | null;
  readonly scopesError: string | null;
  readonly duplicateError: string | null;
  readonly capacityError: string | null;
  readonly canSubmit: boolean;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const SCOPE_LABELS: Readonly<Record<ActiveMuteScope, string>> = {
  home: 'Home Feed',
  groups: 'Groups',
  search: 'Search',
  direct: 'Direct / Tagged',
};

export const DURATION_PRESET_LABELS: Readonly<Record<DurationPreset, string>> = {
  forever: 'Forever',
  '24h': '24 Hours',
  '7d': '7 Days',
  '30d': '30 Days',
};

export function countRulesByStatus(rules: readonly MuteRule[], now = Date.now()): RuleStatusCounts {
  let active = 0;
  let disabled = 0;
  let expired = 0;
  let regex = 0;

  for (const rule of rules) {
    const status = getRuleStatus(rule, now);
    if (status === 'active') {
      active += 1;
    } else if (status === 'disabled') {
      disabled += 1;
    } else {
      expired += 1;
    }
    if (rule.isRegex) {
      regex += 1;
    }
  }

  return {
    all: rules.length,
    active,
    disabled,
    expired,
    regex,
  };
}

export function filterRules(
  rules: readonly MuteRule[],
  query: string,
  statusFilter: StatusFilter,
  now = Date.now(),
): MuteRule[] {
  const needle = query.trim().toLowerCase();
  return rules.filter((rule) => {
    if (statusFilter !== 'all' && getRuleStatus(rule, now) !== statusFilter) {
      return false;
    }
    if (needle.length > 0 && !rule.pattern.toLowerCase().includes(needle)) {
      return false;
    }
    return true;
  });
}

export function formatExpirationLabel(rule: Pick<MuteRule, 'expiresAt'>, now = Date.now()): string {
  if (rule.expiresAt === null) {
    return 'Forever';
  }
  const remaining = rule.expiresAt - now;
  if (remaining <= 0) {
    return 'Expired';
  }
  if (remaining < HOUR_MS) {
    return 'Expires in < 1 hour';
  }
  if (remaining < DAY_MS) {
    const hours = Math.ceil(remaining / HOUR_MS);
    return hours === 1 ? 'Expires in 1 hour' : `Expires in ${hours} hours`;
  }
  const days = Math.ceil(remaining / DAY_MS);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

export function buildRuleDraft(rule?: MuteRule, _now = Date.now()): RuleDraft {
  if (!rule) {
    return {
      pattern: '',
      isRegex: false,
      matchWholeWord: false,
      caseSensitive: false,
      scopes: [...ACTIVE_MUTE_SCOPES],
      duration: 'forever',
      hasReservedCommentsScope: false,
    };
  }

  const activeScopes = rule.scopes.filter(
    (scope): scope is ActiveMuteScope => scope !== 'comments',
  );
  return {
    pattern: rule.pattern,
    isRegex: rule.isRegex,
    matchWholeWord: rule.isRegex ? false : rule.matchWholeWord,
    caseSensitive: rule.caseSensitive,
    scopes: activeScopes.length > 0 ? activeScopes : [...ACTIVE_MUTE_SCOPES],
    duration: rule.expiresAt !== null ? 'keep' : 'forever',
    hasReservedCommentsScope: rule.scopes.includes('comments'),
  };
}

export function resolveDraftSubmission(
  draft: RuleDraft,
  editingRule: MuteRule | undefined,
  now = Date.now(),
): RuleInput {
  let expiresAt: number | null;
  let enabled: boolean;

  if (draft.duration === 'keep' && editingRule) {
    expiresAt = editingRule.expiresAt;
    enabled = editingRule.enabled;
  } else {
    const preset: DurationPreset = draft.duration === 'keep' ? 'forever' : draft.duration;
    expiresAt = computeExpiresAt(preset, now);
    enabled = editingRule ? (isRuleExpired(editingRule, now) ? true : editingRule.enabled) : true;
  }

  return {
    pattern: draft.pattern,
    isRegex: draft.isRegex,
    matchWholeWord: draft.isRegex ? false : draft.matchWholeWord,
    caseSensitive: draft.caseSensitive,
    scopes: [...draft.scopes],
    expiresAt,
    enabled,
  };
}

export function validateDraftLive(
  draft: RuleDraft,
  rules: readonly MuteRule[],
  editingRuleId: string | undefined,
  now = Date.now(),
): LiveDraftValidation {
  const trimmed = draft.pattern.trim();
  const codePoints = countCodePoints(trimmed);
  const isOverLength = codePoints > MAX_PATTERN_CODE_POINTS;

  let patternError: string | null = null;
  if (trimmed.length > 0) {
    const patternCheck = validateRulePattern(draft.pattern, draft.isRegex, draft.caseSensitive);
    if (!patternCheck.ok) {
      patternError = patternCheck.message;
    }
  }

  const scopesError = draft.scopes.length === 0 ? 'Select at least one active scope.' : null;

  const editingRule = editingRuleId ? rules.find((rule) => rule.id === editingRuleId) : undefined;

  let capacityError: string | null = null;
  if (!editingRule && rules.length >= MAX_RULES) {
    capacityError = `Maximum rule limit (${MAX_RULES}) reached.`;
  } else if (draft.isRegex && !(editingRule?.isRegex ?? false)) {
    const regexCount = rules.filter((rule) => rule.isRegex).length;
    if (regexCount >= MAX_REGEX_RULES) {
      capacityError = `Maximum regex rule limit (${MAX_REGEX_RULES}) reached.`;
    }
  }

  let duplicateError: string | null = null;
  if (trimmed.length > 0 && patternError === null && scopesError === null) {
    const duplicate = findDuplicateRule(
      {
        pattern: trimmed,
        isRegex: draft.isRegex,
        matchWholeWord: draft.isRegex ? false : draft.matchWholeWord,
        caseSensitive: draft.caseSensitive,
        scopes: draft.scopes,
      },
      rules,
      now,
      editingRuleId,
    );
    if (duplicate) {
      duplicateError =
        'An equivalent active or disabled rule already exists for the selected scopes.';
    }
  }

  const canSubmit =
    trimmed.length > 0 &&
    patternError === null &&
    scopesError === null &&
    duplicateError === null &&
    capacityError === null;

  return {
    codePoints,
    isOverLength,
    patternError,
    scopesError,
    duplicateError,
    capacityError,
    canSubmit,
  };
}
