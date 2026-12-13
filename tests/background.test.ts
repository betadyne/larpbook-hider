import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  CLEANUP_ALARM_NAME,
  CLEANUP_PERIOD_MINUTES,
  ensureCleanupAlarm,
  handleBadgeMessage,
  handleCleanupAlarm,
} from '../lib/background';
import { getRules } from '../lib/storage';
import type { MuteRule } from '../lib/types';

function makeRule(overrides: Partial<MuteRule> & { id: string; pattern: string }): MuteRule {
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

describe('background service worker helpers', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.restoreAllMocks();
  });

  it('registers the cleanup alarm idempotently with a 60-minute period', async () => {
    await ensureCleanupAlarm();
    const first = await fakeBrowser.alarms.get(CLEANUP_ALARM_NAME);
    expect(first?.name).toBe(CLEANUP_ALARM_NAME);
    expect(first?.periodInMinutes).toBe(CLEANUP_PERIOD_MINUTES);
    expect(CLEANUP_PERIOD_MINUTES).toBe(60);

    const createSpy = vi.spyOn(fakeBrowser.alarms, 'create');
    await ensureCleanupAlarm();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('disables expired active rules on cleanup alarm without deleting them', async () => {
    const now = 1_700_000_000_000;
    await fakeBrowser.storage.local.set({
      rules: [
        makeRule({ id: 'keep', pattern: 'active', enabled: true, expiresAt: now + 10_000 }),
        makeRule({ id: 'exp', pattern: 'old', enabled: true, expiresAt: now - 100 }),
      ],
    });

    const disabled = await handleCleanupAlarm({ name: CLEANUP_ALARM_NAME }, now);
    expect(disabled).toBe(1);

    const stored = await getRules();
    expect(stored).toHaveLength(2);
    expect(stored.find((r) => r.id === 'exp')?.enabled).toBe(false);
    expect(stored.find((r) => r.id === 'keep')?.enabled).toBe(true);

    expect(await handleCleanupAlarm({ name: 'other-alarm' }, now)).toBe(0);
  });

  it('updates and clears tab action badges statelessly from UPDATE_COUNT messages', async () => {
    const setBadgeSpy = vi.spyOn(fakeBrowser.action, 'setBadgeText').mockResolvedValue(undefined);

    await handleBadgeMessage({ type: 'UPDATE_COUNT', count: 5 }, { tab: { id: 42 } });
    expect(setBadgeSpy).toHaveBeenCalledWith({ tabId: 42, text: '5' });

    await handleBadgeMessage({ type: 'UPDATE_COUNT', count: 0 }, { tab: { id: 42 } });
    expect(setBadgeSpy).toHaveBeenCalledWith({ tabId: 42, text: '' });

    setBadgeSpy.mockClear();
    await handleBadgeMessage({ type: 'GET_COUNT' }, { tab: { id: 42 } });
    await handleBadgeMessage({ type: 'UPDATE_COUNT', count: -1 }, { tab: { id: 42 } });
    await handleBadgeMessage({ type: 'UPDATE_COUNT', count: 3 }, {});
    expect(setBadgeSpy).not.toHaveBeenCalled();
  });
});
