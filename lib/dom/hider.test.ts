import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatchResult } from '../types';
import {
  applyDirectOverlay,
  applyFeedHide,
  countHiddenContainers,
  restoreAllHidden,
  restoreContainer,
  updateFeedHideMode,
} from './hider';

describe('DOM hider and overlays', () => {
  let hiddenMatches: WeakMap<Element, MatchResult>;

  beforeEach(() => {
    document.body.innerHTML = '';
    hiddenMatches = new WeakMap<Element, MatchResult>();
  });

  it('applies feed hide mode cleanly and stores match metadata in WeakMap', () => {
    const post = document.createElement('div');
    post.setAttribute('role', 'article');
    post.textContent = 'Spoiler post';
    document.body.append(post);

    applyFeedHide(post, { ruleId: 'r1', pattern: 'spoiler' }, 'hide', hiddenMatches, () => {});

    expect(post.getAttribute('data-lbh')).toBe('hidden');
    expect(post.querySelector('[data-lbh-ui]')).toBeNull();
    expect(hiddenMatches.get(post)).toEqual({ ruleId: 'r1', pattern: 'spoiler' });
    expect(countHiddenContainers(document)).toBe(1);
  });

  it('mounts placeholder banner inside the container with Show button and zero duplicates', () => {
    const feed = document.createElement('div');
    feed.setAttribute('role', 'feed');
    const post = document.createElement('div');
    post.setAttribute('role', 'article');
    post.textContent = 'Spoiler post';
    feed.append(post);
    document.body.append(feed);

    const onReveal = vi.fn();
    applyFeedHide(
      post,
      { ruleId: 'r1', pattern: 'spoiler' },
      'placeholder',
      hiddenMatches,
      onReveal,
    );

    // Banner is inside the post container, never a stray sibling inside [role="feed"]
    expect(feed.children).toHaveLength(1);
    expect(post.getAttribute('data-lbh')).toBe('placeholder');

    const banner = post.querySelector('[data-lbh-ui="banner"]');
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('Post hidden (matched: spoiler)');

    const button = banner?.querySelector('button[type="button"]') as HTMLButtonElement | null;
    expect(button?.textContent).toBe('Show');

    // Re-applying with an updated pattern updates text without duplicating banners
    applyFeedHide(
      post,
      { ruleId: 'r1', pattern: 'updated' },
      'placeholder',
      hiddenMatches,
      onReveal,
    );
    expect(post.querySelectorAll('[data-lbh-ui="banner"]')).toHaveLength(1);
    expect(post.querySelector('[data-lbh-ui="banner"]')?.textContent).toContain(
      'Post hidden (matched: updated)',
    );

    const activeBtn = post.querySelector('[data-lbh-ui="banner"] button') as HTMLButtonElement;
    activeBtn.click();
    expect(onReveal).toHaveBeenCalledTimes(1);
  });

  it('renders rule patterns via textContent only to prevent DOM XSS', () => {
    const post = document.createElement('div');
    post.setAttribute('role', 'article');
    document.body.append(post);

    const xssPayload = '<img src=x onerror=alert(1)><script>window.pwn=1</script>';
    applyFeedHide(
      post,
      { ruleId: 'xss', pattern: xssPayload },
      'placeholder',
      hiddenMatches,
      () => {},
    );

    const banner = post.querySelector('[data-lbh-ui="banner"]');
    expect(banner?.querySelector('img')).toBeNull();
    expect(banner?.querySelector('script')).toBeNull();
    expect(banner?.textContent).toContain(`Post hidden (matched: ${xssPayload})`);
  });

  it('switches live between hide and placeholder modes cleanly', () => {
    const post = document.createElement('div');
    post.setAttribute('role', 'article');
    document.body.append(post);

    const onReveal = vi.fn();
    applyFeedHide(post, { ruleId: 'r1', pattern: 'spoiler' }, 'hide', hiddenMatches, onReveal);
    expect(post.getAttribute('data-lbh')).toBe('hidden');
    expect(post.querySelector('[data-lbh-ui="banner"]')).toBeNull();

    updateFeedHideMode(document, 'placeholder', hiddenMatches, () => onReveal);
    expect(post.getAttribute('data-lbh')).toBe('placeholder');
    expect(post.querySelectorAll('[data-lbh-ui="banner"]')).toHaveLength(1);
    expect(post.querySelector('[data-lbh-ui="banner"]')?.textContent).toContain(
      'Post hidden (matched: spoiler)',
    );

    updateFeedHideMode(document, 'hide', hiddenMatches, () => onReveal);
    expect(post.getAttribute('data-lbh')).toBe('hidden');
    expect(post.querySelector('[data-lbh-ui="banner"]')).toBeNull();
  });

  it('mounts direct modal overlay inside the post container while keeping outer Close button intact', () => {
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close');

    const post = document.createElement('div');
    post.setAttribute('role', 'article');
    const body = document.createElement('p');
    body.textContent = 'Tagged spoiler content';
    post.append(body);

    dialog.append(closeBtn, post);
    document.body.append(dialog);

    const onReveal = vi.fn();
    applyDirectOverlay(post, { ruleId: 'r1', pattern: 'spoiler' }, hiddenMatches, onReveal);
    applyDirectOverlay(post, { ruleId: 'r1', pattern: 'spoiler' }, hiddenMatches, onReveal);

    expect(dialog.getAttribute('data-lbh')).toBeNull();
    expect(post.getAttribute('data-lbh')).toBe('overlay');
    expect(post.querySelectorAll('[data-lbh-ui="overlay"]')).toHaveLength(1);
    expect(dialog.querySelector('[aria-label="Close"]')).toBe(closeBtn);

    const overlay = post.querySelector('[data-lbh-ui="overlay"]');
    expect(overlay?.textContent).toContain('This post is hidden by the extension');
    const seeAnywayBtn = overlay?.querySelector('button[type="button"]') as HTMLButtonElement;
    expect(seeAnywayBtn.textContent).toBe('See anyway');
    seeAnywayBtn.click();
    expect(onReveal).toHaveBeenCalledTimes(1);
  });

  it('restores individual and all hidden containers and updates live hidden count', () => {
    const post1 = document.createElement('div');
    post1.setAttribute('role', 'article');
    const post2 = document.createElement('div');
    post2.setAttribute('role', 'article');
    const post3 = document.createElement('div');
    post3.setAttribute('role', 'article');
    document.body.append(post1, post2, post3);

    applyFeedHide(post1, { ruleId: 'r1', pattern: 'a' }, 'hide', hiddenMatches, () => {});
    applyFeedHide(post2, { ruleId: 'r2', pattern: 'b' }, 'placeholder', hiddenMatches, () => {});
    applyDirectOverlay(post3, { ruleId: 'r3', pattern: 'c' }, hiddenMatches, () => {});
    expect(countHiddenContainers(document)).toBe(3);

    restoreContainer(post2, hiddenMatches);
    expect(post2.hasAttribute('data-lbh')).toBe(false);
    expect(post2.querySelector('[data-lbh-ui]')).toBeNull();
    expect(hiddenMatches.has(post2)).toBe(false);
    expect(countHiddenContainers(document)).toBe(2);

    restoreAllHidden(document, hiddenMatches);
    expect(countHiddenContainers(document)).toBe(0);
    expect(post1.hasAttribute('data-lbh')).toBe(false);
    expect(post3.hasAttribute('data-lbh')).toBe(false);
    expect(post3.querySelector('[data-lbh-ui]')).toBeNull();
  });
});
