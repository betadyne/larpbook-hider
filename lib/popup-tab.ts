import { browser } from 'wxt/browser';
import type { CountResponse, CountUpdateMessage, PopupToContentMessage } from './types';

const SUPPORTED_FACEBOOK_HOSTS = new Set(['www.facebook.com', 'web.facebook.com']);

export type ActiveTabStats =
  | { readonly status: 'connected'; readonly tabId: number; readonly count: number }
  | { readonly status: 'reload_required'; readonly tabId: number }
  | { readonly status: 'non_facebook'; readonly tabId: number | null };

export function isSupportedFacebookUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      SUPPORTED_FACEBOOK_HOSTS.has(parsed.hostname)
    );
  } catch {
    // Non-URL strings such as empty or browser-internal values are treated as unsupported.
    return false;
  }
}

function isNonNegativeFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isCountResponse(value: unknown): value is CountResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return isNonNegativeFiniteNumber((value as { count?: unknown }).count);
}

export function parseTabCountUpdate(
  message: unknown,
  senderTabId: number | undefined,
  activeTabId: number | null,
): number | null {
  if (activeTabId === null || senderTabId !== activeTabId) {
    return null;
  }
  if (typeof message !== 'object' || message === null) {
    return null;
  }
  const candidate = message as Partial<CountUpdateMessage>;
  if (candidate.type !== 'UPDATE_COUNT' || !isNonNegativeFiniteNumber(candidate.count)) {
    return null;
  }
  return Math.floor(candidate.count);
}

export async function resolveActiveTabStats(): Promise<ActiveTabStats> {
  let activeTab: { id?: number; url?: string } | undefined;
  try {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    activeTab = tabs[0];
  } catch {
    // If tab query fails in a restricted window, show the non-Facebook fallback.
    return { status: 'non_facebook', tabId: null };
  }

  if (!activeTab || typeof activeTab.id !== 'number') {
    return { status: 'non_facebook', tabId: null };
  }

  const tabId = activeTab.id;
  const onFacebook = isSupportedFacebookUrl(activeTab.url);
  if (activeTab.url !== undefined && !onFacebook) {
    return { status: 'non_facebook', tabId };
  }

  try {
    const response: unknown = await browser.tabs.sendMessage(tabId, {
      type: 'GET_COUNT',
    } satisfies PopupToContentMessage);
    if (isCountResponse(response)) {
      return { status: 'connected', tabId, count: Math.floor(response.count) };
    }
  } catch {
    // Expected when the content script is not attached yet or the tab is restricted.
  }

  return onFacebook ? { status: 'reload_required', tabId } : { status: 'non_facebook', tabId };
}
