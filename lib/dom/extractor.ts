import { normalizeText, truncateCodePoints } from '../matcher/normalizer';
import { MAX_SCAN_CODE_POINTS } from '../types';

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
const PERMALINK_HREF_RE =
  /\/(?:posts|permalink|permalink\.php|story\.php|photo(?:\.php)?|share\/[pv])\b|[?&](?:story_fbid|fbid|pfbid|multi_permalinks)=/i;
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
  if (!PERMALINK_HREF_RE.test(rawHref)) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawHref, 'https://www.facebook.com');
  } catch {
    // Ignore malformed href attributes on post anchors.
    return null;
  }

  const keptParams = new URLSearchParams();
  for (const [key, value] of parsed.searchParams.entries()) {
    const isTracking = TRACKING_PARAM_PREFIXES.some(
      (prefix) => key === prefix || key.startsWith(`${prefix}[`),
    );
    if (!isTracking) {
      keptParams.append(key, value);
    }
  }

  const query = keptParams.toString();
  return query.length > 0 ? `${parsed.pathname}?${query}` : parsed.pathname;
}

export function getPostIdentityKey(
  container: Element,
  normalizedText: string,
  signature: number,
): string {
  const anchors = container.querySelectorAll('a[href]');
  for (const anchor of anchors) {
    if (anchor.closest('[data-lbh-ui]') !== null) {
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
