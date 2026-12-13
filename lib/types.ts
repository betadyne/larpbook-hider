export const MAX_RULES = 1000;
export const MAX_REGEX_RULES = 50;
export const MAX_PATTERN_CODE_POINTS = 200;
export const MAX_IMPORT_BYTES = 1024 * 1024;
export const MAX_SCAN_CODE_POINTS = 16384;
export const CURRENT_EXPORT_SCHEMA_VERSION = 1;

export type MuteScope = 'home' | 'groups' | 'search' | 'direct' | 'comments';
export type ActiveMuteScope = Exclude<MuteScope, 'comments'>;
export type HideMode = 'hide' | 'placeholder';
export type RuleStatus = 'active' | 'disabled' | 'expired';
export type DurationPreset = 'forever' | '24h' | '7d' | '30d';

export const ACTIVE_MUTE_SCOPES: readonly ActiveMuteScope[] = [
  'home',
  'groups',
  'search',
  'direct',
] as const;

export const ALL_MUTE_SCOPES: readonly MuteScope[] = [
  'home',
  'groups',
  'search',
  'direct',
  'comments',
] as const;

export const DURATION_PRESET_MS: Readonly<Record<DurationPreset, number | null>> = {
  forever: null,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};

export interface MuteRule {
  id: string;
  pattern: string;
  isRegex: boolean;
  matchWholeWord: boolean;
  caseSensitive: boolean;
  enabled: boolean;
  scopes: MuteScope[];
  expiresAt: number | null;
  createdAt: number;
}

export interface ExtensionSettings {
  globalEnabled: boolean;
  hideMode: HideMode;
}

export const DEFAULT_EXTENSION_SETTINGS: Readonly<ExtensionSettings> = {
  globalEnabled: true,
  hideMode: 'hide',
};

export interface QuickAddDefaults {
  readonly scopes: readonly ActiveMuteScope[];
  readonly matchWholeWord: boolean;
  readonly caseSensitive: boolean;
  readonly isRegex: boolean;
  readonly expiresAt: null;
  readonly enabled: boolean;
}

export const QUICK_ADD_DEFAULTS: QuickAddDefaults = {
  scopes: ACTIVE_MUTE_SCOPES,
  matchWholeWord: false,
  caseSensitive: false,
  isRegex: false,
  expiresAt: null,
  enabled: true,
};

export interface MatchResult {
  ruleId: string;
  pattern: string;
}

export interface ExportPayload {
  schemaVersion: number;
  exportedAt: number;
  rules: MuteRule[];
  settings?: Pick<ExtensionSettings, 'hideMode'>;
}

export type CountUpdateMessage = {
  type: 'UPDATE_COUNT';
  count: number;
};

export type PopupToContentMessage = {
  type: 'GET_COUNT';
};

export interface CountResponse {
  count: number;
}

export type ValidationErrorCode =
  | 'EMPTY_PATTERN'
  | 'PATTERN_TOO_LONG'
  | 'INVALID_REGEX_SYNTAX'
  | 'MATCHES_EMPTY_STRING'
  | 'UNSAFE_REGEX_REDOS';

export type PatternValidationResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: ValidationErrorCode;
      readonly message: string;
    };
