import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ContentScriptContext } from 'wxt/utils/content-script-context';
import { startContentEngine } from '../lib/dom/engine';
import { countHiddenContainers } from '../lib/dom/hider';
import type { ExtensionSettings, MuteRule } from '../lib/types';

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

function createFeedPost(text: string, permalink?: string): HTMLElement {
  const post = document.createElement('div');
  post.setAttribute('role', 'article');
  if (permalink) {
    const link = document.createElement('a');
    link.setAttribute('href', permalink);
    link.textContent = '1h';
    post.append(link);
  }
  const body = document.createElement('div');
  body.textContent = text;
  post.append(body);
  return post;
}

async function flushDomAndRaf(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 40));
}

function spyRuntimeSendMessage() {
  return vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValue(undefined);
}

describe('content script engine', () => {
  let ctx: ContentScriptContext;
  let sendMessageSpy: ReturnType<typeof spyRuntimeSendMessage>;

  beforeEach(() => {
    fakeBrowser.reset();
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/');
    ctx = new ContentScriptContext('content');
    sendMessageSpy = spyRuntimeSendMessage();
  });

  afterEach(() => {
    ctx.notifyInvalidated();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('awaits initial storage load, hides matching mounted posts, and emits UPDATE_COUNT', async () => {
    await fakeBrowser.storage.local.set({
      rules: [makeRule({ id: 'r1', pattern: 'spoiler' })],
      settings: { globalEnabled: true, hideMode: 'hide' } satisfies ExtensionSettings,
    });

    const matchPost = createFeedPost('Big spoiler inside');
    const cleanPost = createFeedPost('Friendly cat photo');
    document.body.append(matchPost, cleanPost);

    await startContentEngine(ctx);

    expect(matchPost.getAttribute('data-lbh')).toBe('hidden');
    expect(cleanPost.hasAttribute('data-lbh')).toBe(false);
    expect(countHiddenContainers(document)).toBe(1);
    expect(sendMessageSpy).toHaveBeenCalledWith({ type: 'UPDATE_COUNT', count: 1 });
  });

  it('handles newly added posts, lazy skeletons, characterData updates, and removals', async () => {
    await fakeBrowser.storage.local.set({
      rules: [makeRule({ id: 'r1', pattern: 'spoiler' })],
      settings: { globalEnabled: true, hideMode: 'hide' } satisfies ExtensionSettings,
    });

    const feed = document.createElement('div');
    feed.setAttribute('role', 'feed');
    document.body.append(feed);

    await startContentEngine(ctx);

    const skeleton = document.createElement('div');
    skeleton.setAttribute('role', 'article');
    feed.append(skeleton);
    await flushDomAndRaf();
    expect(skeleton.hasAttribute('data-lbh')).toBe(false);

    const body = document.createElement('div');
    body.textContent = 'Loaded spoiler text';
    skeleton.append(body);
    await flushDomAndRaf();
    expect(skeleton.getAttribute('data-lbh')).toBe('hidden');
    expect(countHiddenContainers(document)).toBe(1);

    const livePost = document.createElement('div');
    livePost.setAttribute('role', 'article');
    const textNode = document.createTextNode('Initial clean text');
    livePost.append(textNode);
    feed.append(livePost);
    await flushDomAndRaf();
    expect(livePost.hasAttribute('data-lbh')).toBe(false);

    textNode.data = 'Updated with spoiler';
    await flushDomAndRaf();
    expect(livePost.getAttribute('data-lbh')).toBe('hidden');
    expect(countHiddenContainers(document)).toBe(2);

    skeleton.remove();
    await flushDomAndRaf();
    expect(countHiddenContainers(document)).toBe(1);
    expect(sendMessageSpy).toHaveBeenLastCalledWith({ type: 'UPDATE_COUNT', count: 1 });
  });

  it('does not re-scan unchanged sibling posts when a new post is appended to the feed', async () => {
    await fakeBrowser.storage.local.set({
      rules: [makeRule({ id: 'r1', pattern: 'spoiler' })],
      settings: { globalEnabled: true, hideMode: 'hide' } satisfies ExtensionSettings,
    });

    const feed = document.createElement('div');
    feed.setAttribute('role', 'feed');
    const existingPost = createFeedPost('Friendly cat photo', '/groups/1/posts/10/');
    feed.append(existingPost);
    document.body.append(feed);

    await startContentEngine(ctx);

    const firstChildSpy = vi.spyOn(existingPost, 'firstChild', 'get');
    const anchorQuerySpy = vi.spyOn(existingPost, 'querySelectorAll');

    feed.append(createFeedPost('Brand new spoiler post', '/groups/1/posts/20/'));
    await flushDomAndRaf();

    expect(firstChildSpy).not.toHaveBeenCalled();
    expect(anchorQuerySpy).not.toHaveBeenCalled();
    expect(countHiddenContainers(document)).toBe(1);
  });

  it('keeps Show and See anyway reveals across comment loads while evaluating recycled DOM nodes', async () => {
    await fakeBrowser.storage.local.set({
      rules: [makeRule({ id: 'r1', pattern: 'spoiler' })],
      settings: { globalEnabled: true, hideMode: 'placeholder' } satisfies ExtensionSettings,
    });

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const modalPost = createFeedPost('Tagged spoiler post', '/groups/1/posts/101/');
    dialog.append(modalPost);
    document.body.append(dialog);

    await startContentEngine(ctx);

    expect(modalPost.getAttribute('data-lbh')).toBe('overlay');
    const seeAnywayBtn = modalPost.querySelector(
      '[data-lbh-ui="overlay"] button',
    ) as HTMLButtonElement;
    seeAnywayBtn.click();

    expect(modalPost.hasAttribute('data-lbh')).toBe(false);
    expect(countHiddenContainers(document)).toBe(0);

    const comment = document.createElement('div');
    comment.setAttribute('role', 'article');
    comment.textContent = 'Comment text';
    modalPost.append(comment);
    await flushDomAndRaf();
    expect(modalPost.hasAttribute('data-lbh')).toBe(false);

    const anchor = modalPost.querySelector('a');
    anchor?.setAttribute('href', '/groups/1/posts/202/');
    const textEl = modalPost.querySelector('div');
    if (textEl) {
      textEl.textContent = 'New recycled post with spoiler';
    }
    await flushDomAndRaf();
    expect(modalPost.getAttribute('data-lbh')).toBe('overlay');
    expect(countHiddenContainers(document)).toBe(1);
  });

  it('re-hides a recycled post with identical text when its permalink changes after reveal', async () => {
    await fakeBrowser.storage.local.set({
      rules: [makeRule({ id: 'r1', pattern: 'spoiler' })],
      settings: { globalEnabled: true, hideMode: 'placeholder' } satisfies ExtensionSettings,
    });

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const modalPost = createFeedPost('Spoiler', '/groups/1/posts/101/');
    dialog.append(modalPost);
    document.body.append(dialog);

    await startContentEngine(ctx);
    const seeAnywayBtn = modalPost.querySelector(
      '[data-lbh-ui="overlay"] button',
    ) as HTMLButtonElement;
    seeAnywayBtn.click();
    expect(modalPost.hasAttribute('data-lbh')).toBe(false);

    const anchor = modalPost.querySelector('a');
    anchor?.setAttribute('href', '/groups/1/posts/202/');
    const marker = document.createElement('span');
    modalPost.append(marker);
    await flushDomAndRaf();

    expect(modalPost.getAttribute('data-lbh')).toBe('overlay');
  });

  it('reacts live to storage changes for rules, globalEnabled, and hideMode', async () => {
    await fakeBrowser.storage.local.set({
      rules: [],
      settings: { globalEnabled: true, hideMode: 'hide' } satisfies ExtensionSettings,
    });

    const post = createFeedPost('Episode 5 spoiler discussion');
    document.body.append(post);
    await startContentEngine(ctx);
    expect(post.hasAttribute('data-lbh')).toBe(false);

    await fakeBrowser.storage.local.set({
      rules: [makeRule({ id: 'r1', pattern: 'spoiler' })],
    });
    await flushDomAndRaf();
    expect(post.getAttribute('data-lbh')).toBe('hidden');

    await fakeBrowser.storage.local.set({
      settings: { globalEnabled: true, hideMode: 'placeholder' } satisfies ExtensionSettings,
    });
    await flushDomAndRaf();
    expect(post.getAttribute('data-lbh')).toBe('placeholder');
    expect(post.querySelectorAll('[data-lbh-ui="banner"]')).toHaveLength(1);

    await fakeBrowser.storage.local.set({
      settings: { globalEnabled: false, hideMode: 'placeholder' } satisfies ExtensionSettings,
    });
    await flushDomAndRaf();
    expect(post.hasAttribute('data-lbh')).toBe(false);
    expect(post.querySelector('[data-lbh-ui]')).toBeNull();
    expect(sendMessageSpy).toHaveBeenLastCalledWith({ type: 'UPDATE_COUNT', count: 0 });
  });

  it('restores already-hidden posts immediately via nearest-expiresAt timer', async () => {
    const expiresAt = Date.now() + 60;
    await fakeBrowser.storage.local.set({
      rules: [makeRule({ id: 'temp', pattern: 'spoiler', expiresAt })],
      settings: { globalEnabled: true, hideMode: 'hide' } satisfies ExtensionSettings,
    });

    const post = createFeedPost('Temporary spoiler post');
    document.body.append(post);
    await startContentEngine(ctx);
    expect(post.getAttribute('data-lbh')).toBe('hidden');

    await new Promise((resolve) => setTimeout(resolve, 90));
    expect(post.hasAttribute('data-lbh')).toBe(false);
    expect(countHiddenContainers(document)).toBe(0);
    expect(sendMessageSpy).toHaveBeenLastCalledWith({ type: 'UPDATE_COUNT', count: 0 });
  });

  it('re-evaluates mounted posts on wxt:locationchange and clears non-MVP routes', async () => {
    vi.useFakeTimers();
    await fakeBrowser.storage.local.set({
      rules: [makeRule({ id: 'home-only', pattern: 'spoiler', scopes: ['home'] })],
      settings: { globalEnabled: true, hideMode: 'hide' } satisfies ExtensionSettings,
    });

    const post = createFeedPost('Home spoiler post');
    document.body.append(post);
    await startContentEngine(ctx);
    expect(post.getAttribute('data-lbh')).toBe('hidden');

    window.history.replaceState(null, '', '/reel/123');
    await vi.advanceTimersByTimeAsync(1100);

    expect(post.hasAttribute('data-lbh')).toBe(false);
    expect(sendMessageSpy).toHaveBeenLastCalledWith({ type: 'UPDATE_COUNT', count: 0 });
  });

  it('responds synchronously to GET_COUNT and cleans up on ctx.onInvalidated', async () => {
    await fakeBrowser.storage.local.set({
      rules: [makeRule({ id: 'r1', pattern: 'spoiler' })],
      settings: { globalEnabled: true, hideMode: 'hide' } satisfies ExtensionSettings,
    });

    document.body.append(createFeedPost('One spoiler'), createFeedPost('Two spoiler'));
    await startContentEngine(ctx);

    let captured: unknown;
    fakeBrowser.runtime.onMessage.trigger({ type: 'GET_COUNT' }, {} as never, (response) => {
      captured = response;
    });
    expect(captured).toEqual({ count: 2 });

    ctx.notifyInvalidated();
    const post3 = createFeedPost('Three spoiler');
    document.body.append(post3);
    await flushDomAndRaf();
    expect(post3.hasAttribute('data-lbh')).toBe(false);
  });

  it('hides dynamically hydrated modals and posts even when instanceof Element is false (Firefox XrayWrapper)', async () => {
    await fakeBrowser.storage.local.set({
      rules: [makeRule({ id: 'r-juara', pattern: 'Juara' })],
      settings: { globalEnabled: true, hideMode: 'hide' } satisfies ExtensionSettings,
    });

    await startContentEngine(ctx);

    const OriginalElement = globalThis.Element;
    class ForeignRealmElement {}
    Object.defineProperty(globalThis, 'Element', {
      value: ForeignRealmElement,
      configurable: true,
      writable: true,
    });

    try {
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      const modalPost = document.createElement('div');
      modalPost.setAttribute('role', 'article');
      const body = document.createElement('div');
      body.textContent = 'Juara di hati rakyat';
      modalPost.append(body);
      dialog.append(modalPost);

      const feedPost = createFeedPost('Kandidat juara musim ini');
      document.body.append(dialog, feedPost);
      await flushDomAndRaf();

      expect(modalPost.getAttribute('data-lbh')).toBe('overlay');
      expect(feedPost.getAttribute('data-lbh')).toBe('hidden');
      expect(sendMessageSpy).toHaveBeenLastCalledWith({ type: 'UPDATE_COUNT', count: 2 });
    } finally {
      Object.defineProperty(globalThis, 'Element', {
        value: OriginalElement,
        configurable: true,
        writable: true,
      });
    }
  });

  it('evaluates containers when role="article" is added via setAttribute after initial mount', async () => {
    await fakeBrowser.storage.local.set({
      rules: [makeRule({ id: 'r-late-role', pattern: 'Juara' })],
      settings: { globalEnabled: true, hideMode: 'hide' } satisfies ExtensionSettings,
    });

    const lateNode = document.createElement('div');
    lateNode.textContent = 'Juara di hati rakyat';
    document.body.append(lateNode);

    await startContentEngine(ctx);
    expect(lateNode.hasAttribute('data-lbh')).toBe(false);

    lateNode.setAttribute('role', 'article');
    await flushDomAndRaf();
    expect(lateNode.getAttribute('data-lbh')).toBe('hidden');
  });
});
