import { beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { isSupportedFacebookUrl, parseTabCountUpdate, resolveActiveTabStats } from './popup-tab';

interface TabsApiMockTarget {
  query: (queryInfo: unknown) => Promise<ReadonlyArray<{ id?: number; url?: string }>>;
  sendMessage: (tabId: number, message: unknown) => Promise<unknown>;
}

const tabsApi = browser.tabs as unknown as TabsApiMockTarget;

function mockActiveTabs(tabs: ReadonlyArray<{ id?: number; url?: string }>) {
  return vi.spyOn(tabsApi, 'query').mockResolvedValue(tabs);
}

function spyTabsSendMessage() {
  return vi.spyOn(tabsApi, 'sendMessage');
}

describe('lib/popup-tab', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.restoreAllMocks();
  });

  describe('isSupportedFacebookUrl', () => {
    it('accepts www.facebook.com and web.facebook.com over http/https', () => {
      expect(isSupportedFacebookUrl('https://www.facebook.com/')).toBe(true);
      expect(isSupportedFacebookUrl('https://web.facebook.com/groups/123')).toBe(true);
      expect(isSupportedFacebookUrl('http://www.facebook.com/search/posts/?q=test')).toBe(true);
    });

    it('rejects non-Facebook hosts, other Facebook subdomains, and invalid URLs', () => {
      expect(isSupportedFacebookUrl(undefined)).toBe(false);
      expect(isSupportedFacebookUrl('')).toBe(false);
      expect(isSupportedFacebookUrl('chrome://extensions')).toBe(false);
      expect(isSupportedFacebookUrl('https://github.com/betadyne/larpbook-hider')).toBe(false);
      expect(isSupportedFacebookUrl('https://developers.facebook.com/docs')).toBe(false);
      expect(isSupportedFacebookUrl('https://m.facebook.com/')).toBe(false);
      expect(isSupportedFacebookUrl('ftp://www.facebook.com/')).toBe(false);
    });
  });

  describe('parseTabCountUpdate', () => {
    it('returns floored count only when message is valid and sender matches active tab', () => {
      expect(parseTabCountUpdate({ type: 'UPDATE_COUNT', count: 7 }, 42, 42)).toBe(7);
      expect(parseTabCountUpdate({ type: 'UPDATE_COUNT', count: 0 }, 42, 42)).toBe(0);
      expect(parseTabCountUpdate({ type: 'UPDATE_COUNT', count: 3.9 }, 42, 42)).toBe(3);
    });

    it('ignores updates from other tabs, missing tab ids, or invalid payloads', () => {
      expect(parseTabCountUpdate({ type: 'UPDATE_COUNT', count: 5 }, 99, 42)).toBeNull();
      expect(parseTabCountUpdate({ type: 'UPDATE_COUNT', count: 5 }, undefined, 42)).toBeNull();
      expect(parseTabCountUpdate({ type: 'UPDATE_COUNT', count: 5 }, 42, null)).toBeNull();
      expect(parseTabCountUpdate({ type: 'UPDATE_COUNT', count: -1 }, 42, 42)).toBeNull();
      expect(parseTabCountUpdate({ type: 'UPDATE_COUNT', count: Number.NaN }, 42, 42)).toBeNull();
      expect(parseTabCountUpdate({ type: 'GET_COUNT' }, 42, 42)).toBeNull();
      expect(parseTabCountUpdate(null, 42, 42)).toBeNull();
    });
  });

  describe('resolveActiveTabStats', () => {
    it('returns non_facebook without sending GET_COUNT on non-Facebook URLs', async () => {
      mockActiveTabs([{ id: 10, url: 'https://example.com/' }]);
      const sendSpy = spyTabsSendMessage();

      const stats = await resolveActiveTabStats();

      expect(stats).toEqual({ status: 'non_facebook', tabId: 10 });
      expect(sendSpy).not.toHaveBeenCalled();
    });

    it('returns non_facebook when no active tab is found', async () => {
      mockActiveTabs([]);

      const stats = await resolveActiveTabStats();

      expect(stats).toEqual({ status: 'non_facebook', tabId: null });
    });

    it('returns connected with live count when Facebook content script responds', async () => {
      mockActiveTabs([{ id: 25, url: 'https://www.facebook.com/' }]);
      const sendSpy = spyTabsSendMessage().mockResolvedValue({ count: 14 });

      const stats = await resolveActiveTabStats();

      expect(sendSpy).toHaveBeenCalledWith(25, { type: 'GET_COUNT' });
      expect(stats).toEqual({ status: 'connected', tabId: 25, count: 14 });
    });

    it('returns reload_required when Facebook tab has no attached content script', async () => {
      mockActiveTabs([{ id: 31, url: 'https://web.facebook.com/groups/tech' }]);
      spyTabsSendMessage().mockRejectedValue(
        new Error('Could not establish connection. Receiving end does not exist.'),
      );

      const stats = await resolveActiveTabStats();

      expect(stats).toEqual({ status: 'reload_required', tabId: 31 });
    });

    it('falls back to non_facebook when active tab url is unavailable and no script replies', async () => {
      mockActiveTabs([{ id: 50 }]);
      spyTabsSendMessage().mockRejectedValue(new Error('No receiver'));

      const stats = await resolveActiveTabStats();

      expect(stats).toEqual({ status: 'non_facebook', tabId: 50 });
    });
  });
});
