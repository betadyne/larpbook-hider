import { normalizeText, truncateCodePoints } from '../matcher/normalizer';
import { MAX_SCAN_CODE_POINTS } from '../types';
import { decodeQueryComponent, resolveUrlScope } from './scope';

const EXCLUDED_TAGS = new Set([
  'FORM',
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'SVG',
]);

const BLOCK_TAGS = new Set([
  'DIV',
  'P',
  'LI',
  'UL',
  'OL',
  'BLOCKQUOTE',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'SECTION',
  'ARTICLE',
  'HEADER',
  'FOOTER',
  'ASIDE',
  'MAIN',
  'NAV',
  'TR',
  'TD',
  'TH',
  'BR',
  'HR',
  'PRE',
]);

const EMOJI_PICTOGRAPH_RE = /\p{Extended_Pictographic}/u;
const TRACKING_PARAM_PREFIXES = ['__cft__', '__tn__', 'ref', 'mibextid', 'comment_id'] as const;

const RAW_SCAN_CHAR_LIMIT = MAX_SCAN_CODE_POINTS * 4;

function isExcludedElement(el: Element, root: Element): boolean {
  if (el === root) {
    return false;
  }
  if (EXCLUDED_TAGS.has(el.tagName)) {
    return true;
  }
  if (el.hasAttribute('data-lbh-ui')) {
    return true;
  }
  return el.getAttribute('role') === 'article';
}

export function extractPostText(container: Element): string {
  const parts: string[] = [];
  let collectedChars = 0;

  const pushSpace = () => {
    const last = parts[parts.length - 1];
    if (last !== undefined && last !== ' ' && !last.endsWith(' ')) {
      parts.push(' ');
      collectedChars += 1;
    }
  };

  const walk = (node: Node) => {
    if (collectedChars >= RAW_SCAN_CHAR_LIMIT) {
      return;
    }

    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.nodeValue;
      if (text && text.length > 0) {
        parts.push(text);
        collectedChars += text.length;
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return;
    }

    const el = node as Element;
    if (isExcludedElement(el, container)) {
      return;
    }

    if (el.tagName === 'IMG') {
      const alt = el.getAttribute('alt');
      if (alt && EMOJI_PICTOGRAPH_RE.test(alt)) {
        parts.push(alt);
        collectedChars += alt.length;
      }
      return;
    }

    const isBlock = BLOCK_TAGS.has(el.tagName);
    if (isBlock && el !== container) {
      pushSpace();
    }

    for (let child = el.firstChild; child !== null; child = child.nextSibling) {
      walk(child);
      if (collectedChars >= RAW_SCAN_CHAR_LIMIT) {
        break;
      }
    }

    if (isBlock && el !== container) {
      pushSpace();
    }
  };

  walk(container);

  const normalized = normalizeText(parts.join(''));
  return truncateCodePoints(normalized, MAX_SCAN_CODE_POINTS);
}

export function computeTextSignature(normalizedText: string): number {
  if (normalizedText.length === 0) {
    return 0;
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalizedText.length; i += 1) {
    hash ^= normalizedText.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const combined = ((hash >>> 0) ^ normalizedText.length) >>> 0;
  return combined === 0 ? 1 : combined;
}

function canonicalizePermalink(rawHref: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawHref, 'https://www.facebook.com');
  } catch {
    // Ignore malformed href attributes on post anchors.
    return null;
  }

  if (
    (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
    resolveUrlScope(parsed.href) !== 'direct'
  ) {
    return null;
  }

  const rawSearch = parsed.search.startsWith('?') ? parsed.search.slice(1) : parsed.search;
  if (rawSearch.length === 0) {
    return parsed.pathname;
  }

  const keptPairs: string[] = [];
  const pairs = rawSearch.split('&');
  for (let i = 0; i < pairs.length; i += 1) {
    const pair = pairs[i];
    if (!pair) {
      continue;
    }
    const eqIndex = pair.indexOf('=');
    const rawKey = eqIndex === -1 ? pair : pair.slice(0, eqIndex);
    const rawValue = eqIndex === -1 ? '' : pair.slice(eqIndex + 1);
    const key = decodeQueryComponent(rawKey);
    const isTracking = TRACKING_PARAM_PREFIXES.some(
      (prefix) => key === prefix || key.startsWith(`${prefix}[`),
    );
    if (!isTracking) {
      const value = decodeQueryComponent(rawValue);
      keptPairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
    }
  }

  return keptPairs.length > 0 ? `${parsed.pathname}?${keptPairs.join('&')}` : parsed.pathname;
}

export function getPostIdentityKey(
  container: Element,
  normalizedText: string,
  signature: number,
): string {
  const anchors = container.querySelectorAll('a[href]');
  for (let i = 0; i < anchors.length; i += 1) {
    const anchor = anchors[i];
    if (!anchor || anchor.closest('[data-lbh-ui]') !== null) {
      continue;
    }
    const ownerArticle = anchor.closest('[role="article"]');
    if (ownerArticle !== null && ownerArticle !== container) {
      continue;
    }
    const href = anchor.getAttribute('href');
    if (!href) {
      continue;
    }
    const canonical = canonicalizePermalink(href);
    if (canonical !== null) {
      return `url:${canonical}`;
    }
  }

  return `sig:${signature}:${normalizedText.slice(0, 48)}`;
}
