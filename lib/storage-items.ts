import { storage } from '@wxt-dev/storage';
import { DEFAULT_EXTENSION_SETTINGS, type ExtensionSettings, type MuteRule } from './types';

export const rulesItem = storage.defineItem<MuteRule[]>('local:rules', {
  fallback: [],
  version: 1,
});

export const settingsItem = storage.defineItem<ExtensionSettings>('local:settings', {
  fallback: { ...DEFAULT_EXTENSION_SETTINGS },
  version: 1,
});
