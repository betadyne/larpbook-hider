import type { ActiveMuteScope } from '../types';

const NON_MVP_PREFIXES = [
  '/reel',
  '/reels',
  '/marketplace',
  '/messages',
  '/settings',
  '/notifications',
  '/friends',
  '/gaming',
  '/events',
  '/bookmarks',
  '/memories',
  '/saved',
  '/watch',
] as const;

const GROUP_ADMIN_QUEUE_RE =
  /^\/groups\/[^/]+\/(?:pending|reported|spam|scheduled|moderation|member-reported|admin_activities|queue)(?:\/|$)/i;

const DIRECT_PATH_PATTERNS = [
  /^\/groups\/[^/]+\/(?:posts|permalink)\/[^/]+(?:\/|$)/i,
  /^\/[^/]+\/posts\/[^/]+(?:\/|$)/i,
  /^\/(?:permalink\.php|story\.php|photo(?:\.php)?)$/i,
  /^\/share\/(?:p|v)\/[^/]+$/i,
] as const;

const DIRECT_QUERY_PARAMS = ['story_fbid', 'fbid', 'pfbid', 'multi_permalinks'] as const;

const COMPOSER_ARIA_RE = /\b(?:(?:create|edit)\s+post|(?:buat|edit)\s+postingan)\b/i;
const COMPOSER_HEADING_RE = /^(?:(?:create|edit)\s+post|(?:buat|edit)\s+postingan)$/i;
const COMPOSER_TEXTBOX_RE =
  /what['\u2019]s on your mind|write a post|create a public post|apa yang anda pikirkan|tulis postingan|buat postingan publik/i;
const COMMENT_ARIA_RE = /^(?:(?:comment|reply)\s+by|(?:komentar|balasan)\s+oleh)\b/i;

export function isElementNode(node: Node | null | undefined): node is Element {
  return node !== null && node !== undefined && node.nodeType === Node.ELEMENT_NODE;
}

function normalizePathname(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname || '/';
}

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function resolveUrlScope(rawUrl: string): ActiveMuteScope | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl, 'https://www.facebook.com');
  } catch {
    // Malformed URLs cannot be scoped reliably.
    return null;
  }

  const pathname = normalizePathname(parsed.pathname);

  for (const prefix of NON_MVP_PREFIXES) {
    if (matchesPrefix(pathname, prefix)) {
      return null;
    }
  }

  if (GROUP_ADMIN_QUEUE_RE.test(pathname)) {
    return null;
  }

  if (matchesPrefix(pathname, '/search')) {
    return 'search';
  }

  for (const param of DIRECT_QUERY_PARAMS) {
    if (parsed.searchParams.has(param)) {
      return 'direct';
    }
  }

  for (const pattern of DIRECT_PATH_PATTERNS) {
    if (pattern.test(pathname)) {
      return 'direct';
    }
  }

  if (matchesPrefix(pathname, '/groups')) {
    return 'groups';
  }

  if (pathname === '/' || pathname === '/home.php' || matchesPrefix(pathname, '/feeds')) {
    return 'home';
  }

  return null;
}

export function isComposerDialog(dialog: Element): boolean {
  const ariaLabel = dialog.getAttribute('aria-label') ?? '';
  if (COMPOSER_ARIA_RE.test(ariaLabel)) {
    return true;
  }

  const headings = dialog.querySelectorAll('h1, h2, h3, [role="heading"]');
  for (const heading of headings) {
    const text = heading.textContent?.trim() ?? '';
    if (COMPOSER_HEADING_RE.test(text)) {
      return true;
    }
  }

  const textboxes = dialog.querySelectorAll('[contenteditable="true"][role="textbox"]');
  for (const box of textboxes) {
    const label = box.getAttribute('aria-label') ?? '';
    const placeholder = box.getAttribute('aria-placeholder') ?? '';
    if (COMPOSER_TEXTBOX_RE.test(label) || COMPOSER_TEXTBOX_RE.test(placeholder)) {
      return true;
    }
  }

  return false;
}

export function isCommentArticle(article: Element): boolean {
  if (article.parentElement?.closest('[role="article"]')) {
    return true;
  }
  const ariaLabel = article.getAttribute('aria-label')?.trim() ?? '';
  return COMMENT_ARIA_RE.test(ariaLabel);
}

export function isTopLevelPostContainer(element: Element): boolean {
  return element.getAttribute('role') === 'article' && !isCommentArticle(element);
}

export function isQualifyingPostModal(dialog: Element): boolean {
  if (dialog.getAttribute('role') !== 'dialog' || isComposerDialog(dialog)) {
    return false;
  }
  const articles = dialog.querySelectorAll('[role="article"]');
  for (const article of articles) {
    if (isTopLevelPostContainer(article)) {
      return true;
    }
  }
  return false;
}

export function resolvePostContainer(node: Node): Element | null {
  const start = isElementNode(node) ? node : node.parentElement;
  if (!start) {
    return null;
  }

  let current = start.closest('[role="article"]');
  while (current !== null) {
    if (isTopLevelPostContainer(current)) {
      return current;
    }
    const parentArticle = current.parentElement?.closest('[role="article"]') ?? null;
    if (parentArticle === null) {
      return null;
    }
    current = parentArticle;
  }

  return null;
}

export function resolveElementScope(element: Element, rawUrl: string): ActiveMuteScope | null {
  const dialog = element.closest('[role="dialog"]');
  if (dialog !== null) {
    return isQualifyingPostModal(dialog) ? 'direct' : null;
  }
  return resolveUrlScope(rawUrl);
}

export function findPostContainers(root: ParentNode): Element[] {
  const result: Element[] = [];
  const articles = root.querySelectorAll('[role="article"]');
  for (const article of articles) {
    if (isTopLevelPostContainer(article)) {
      result.push(article);
    }
  }
  return result;
}
