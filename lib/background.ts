import { browser } from 'wxt/browser';
import { disableExpiredRules } from './storage';
import type { CountUpdateMessage } from './types';

export const CLEANUP_ALARM_NAME = 'cleanup-expired-rules';
export const CLEANUP_PERIOD_MINUTES = 60;

export interface MessageSenderLike {
  readonly tab?: {
    readonly id?: number;
  };
}

function isCountUpdateMessage(value: unknown): value is CountUpdateMessage {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as { type?: unknown; count?: unknown };
  return (
    candidate.type === 'UPDATE_COUNT' &&
    typeof candidate.count === 'number' &&
    Number.isFinite(candidate.count) &&
    candidate.count >= 0
  );
}

export async function ensureCleanupAlarm(): Promise<void> {
  const existing = await browser.alarms.get(CLEANUP_ALARM_NAME);
  if (!existing) {
    await browser.alarms.create(CLEANUP_ALARM_NAME, {
      periodInMinutes: CLEANUP_PERIOD_MINUTES,
    });
  }
}

export async function handleCleanupAlarm(
  alarm: { readonly name?: string },
  now = Date.now(),
): Promise<number> {
  if (alarm.name !== CLEANUP_ALARM_NAME) {
    return 0;
  }
  return disableExpiredRules(now);
}

export async function handleBadgeMessage(
  message: unknown,
  sender: MessageSenderLike,
): Promise<void> {
  if (!isCountUpdateMessage(message)) {
    return;
  }
  const tabId = sender.tab?.id;
  if (typeof tabId !== 'number') {
    return;
  }
  const count = Math.floor(message.count);
  const text = count > 0 ? String(count) : '';
  try {
    await browser.action.setBadgeText({ tabId, text });
  } catch {
    // Tab may have closed before the async badge update resolved.
  }
}
