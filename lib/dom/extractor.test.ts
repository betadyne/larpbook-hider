import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countCodePoints } from '../matcher/normalizer';
import { MAX_SCAN_CODE_POINTS } from '../types';
import { computeTextSignature, extractPostText, getPostIdentityKey } from './extractor';

describe('DOM text extractor', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prunes nested comment articles, forms, scripts, styles, and extension UI subtrees', () => {
    const post = document.createElement('div');
    post.setAttribute('role', 'article');

    const body = document.createElement('div');
    body.textContent = 'Main post about cats';

    const comment = document.createElement('div');
    comment.setAttribute('role', 'article');
    comment.textContent = 'Nested comment containing spoiler';

    const form = document.createElement('form');
    form.textContent = 'Write a comment spoiler';

    const script = document.createElement('script');
    script.textContent = 'const x = "spoiler";';

    const style = document.createElement('style');
    style.textContent = '.spoiler { color: red; }';

    const ui = document.createElement('div');
    ui.setAttribute('data-lbh-ui', 'banner');
    ui.textContent = 'Post hidden (matched: spoiler)';

    post.append(body, comment, form, script, style, ui);

    expect(extractPostText(post)).toBe('Main post about cats');
  });

  it('extracts Facebook img-alt emojis while ignoring non-emoji decorative img alt text', () => {
    const post = document.createElement('div');
    post.setAttribute('role', 'article');

    const avatar = document.createElement('img');
    avatar.setAttribute('alt', 'Alice Profile Picture');

    const text = document.createElement('span');
    text.textContent = 'Big news ';

    const fire = document.createElement('img');
    fire.setAttribute('alt', '🔥');

    const family = document.createElement('img');
    family.setAttribute('alt', '👨‍👩‍👧‍👦');

    post.append(avatar, text, fire, family);

    expect(extractPostText(post)).toBe('Big news 🔥👨‍👩‍👧‍👦');
  });

  it('adds single spaces between block tags while preserving inline spans intact', () => {
    const post = document.createElement('div');
    post.setAttribute('role', 'article');

    const author = document.createElement('div');
    author.textContent = 'Author';

    const content = document.createElement('div');
    const hash = document.createElement('span');
    hash.textContent = '#';
    const word = document.createElement('span');
    word.textContent = 'spoiler';
    const br = document.createElement('br');
    const line2 = document.createElement('span');
    line2.textContent = 'details';

    content.append(hash, word, br, line2);
    post.append(author, content);

    expect(extractPostText(post)).toBe('Author #spoiler details');
  });

  it('applies NFKC normalization and caps output at MAX_SCAN_CODE_POINTS without splitting emojis', () => {
    const post = document.createElement('div');
    post.setAttribute('role', 'article');
    post.textContent = `ＳＰＯＩＬＥＲ ${'😀'.repeat(MAX_SCAN_CODE_POINTS + 50)}`;

    const extracted = extractPostText(post);
    expect(extracted.startsWith('SPOILER 😀')).toBe(true);
    expect(countCodePoints(extracted)).toBe(MAX_SCAN_CODE_POINTS);
  });

  it('computes deterministic text signatures that change when text updates', () => {
    expect(computeTextSignature('')).toBe(0);
    const sig1 = computeTextSignature('Short post');
    const sig2 = computeTextSignature('Short post expanded via see more');
    expect(sig1).not.toBe(0);
    expect(sig2).not.toBe(sig1);
  });

  it('derives stable post identity keys across comment additions and detects DOM recycling', () => {
    const post = document.createElement('div');
    post.setAttribute('role', 'article');

    const link = document.createElement('a');
    link.setAttribute('href', '/groups/123/posts/999/?__cft__[0]=tracking&__tn__=x');
    link.textContent = '2h';

    const body = document.createElement('div');
    body.textContent = 'Original post';

    post.append(link, body);

    const text1 = extractPostText(post);
    const id1 = getPostIdentityKey(post, text1, computeTextSignature(text1));

    const comment = document.createElement('div');
    comment.setAttribute('role', 'article');
    const commentLink = document.createElement('a');
    commentLink.setAttribute('href', '/groups/123/posts/999/?comment_id=555');
    comment.append(commentLink);
    post.append(comment);

    const text2 = extractPostText(post);
    const id2 = getPostIdentityKey(post, text2, computeTextSignature(text2));
    expect(id2).toBe(id1);

    link.setAttribute('href', '/groups/123/posts/1000/');
    body.textContent = 'Different recycled post';
    const text3 = extractPostText(post);
    const id3 = getPostIdentityKey(post, text3, computeTextSignature(text3));
    expect(id3).not.toBe(id1);
  });

  it('ignores non-direct links like /search/posts/ when resolving post identity key', () => {
    const post = document.createElement('div');
    post.setAttribute('role', 'article');
    const searchLink = document.createElement('a');
    searchLink.setAttribute('href', '/search/posts/?q=spoiler');
    searchLink.textContent = 'Search link';
    post.append(searchLink);

    const text = extractPostText(post);
    const sig = computeTextSignature(text);
    expect(getPostIdentityKey(post, text, sig)).toBe(`sig:${sig}:${text.slice(0, 48)}`);
  });

  it('canonicalizes permalinks and strips tracking params without iterating URLSearchParams (Firefox XrayWrapper)', () => {
    const nonIterable = {} as unknown as ReturnType<URLSearchParams['entries']>;
    vi.spyOn(URLSearchParams.prototype, 'entries').mockReturnValue(nonIterable);
    vi.spyOn(URLSearchParams.prototype, 'keys').mockReturnValue(
      {} as unknown as ReturnType<URLSearchParams['keys']>,
    );
    vi.spyOn(URLSearchParams.prototype, 'values').mockReturnValue(
      {} as unknown as ReturnType<URLSearchParams['values']>,
    );
    vi.spyOn(URLSearchParams.prototype, Symbol.iterator).mockImplementation(() => {
      throw new TypeError('searchParams iterator is not accessible across Xray wrapper');
    });

    const post1 = document.createElement('div');
    post1.setAttribute('role', 'article');
    const link1 = document.createElement('a');
    link1.setAttribute(
      'href',
      '/photo/?fbid=12345&set=a.67890&__cft__[0]=abc&__tn__=EH-R&ref=share&mibextid=xyz&comment_id=999',
    );
    link1.textContent = '1h';
    post1.append(link1);

    const post2 = document.createElement('div');
    post2.setAttribute('role', 'article');
    const link2 = document.createElement('a');
    link2.setAttribute(
      'href',
      '/photo/?fbid=12345&set=a.67890&__cft__%5B0%5D=different&ref[0]=feed',
    );
    link2.textContent = '1h';
    post2.append(link2);

    const key1 = getPostIdentityKey(post1, 'Photo post', 42);
    const key2 = getPostIdentityKey(post2, 'Photo post', 42);

    expect(key1).toBe('url:/photo/?fbid=12345&set=a.67890');
    expect(key2).toBe(key1);
  });
});
