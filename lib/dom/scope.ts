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

const DIRECT_PHOTO_PATH_RE = /^\/photo(?:\.php)?$/i;
const DIRECT_QUERY_PARAMS = ['story_fbid', 'fbid', 'pfbid', 'multi_permalinks'] as const;
const DIRECT_QUERY_PARAM_SET = new Set<string>(DIRECT_QUERY_PARAMS);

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

export function decodeQueryComponent(segment: string): string {
  try {
    return decodeURIComponent(segment.replace(/\+/g, ' '));
  } catch {
    // Preserve malformed percent-encoded query segments safely.
    return segment;
  }
}

function hasDirectQueryParam(search: string): boolean {
  const raw = search.startsWith('?') ? search.slice(1) : search;
  if (raw.length === 0) {
    return false;
  }
  const pairs = raw.split('&');
  for (let i = 0; i < pairs.length; i += 1) {
    const pair = pairs[i];
    if (!pair) {
      continue;
    }
    const eqIndex = pair.indexOf('=');
    const rawKey = eqIndex === -1 ? pair : pair.slice(0, eqIndex);
    if (DIRECT_QUERY_PARAM_SET.has(decodeQueryComponent(rawKey))) {
      return true;
    }
  }
  return false;
}

export function isDirectPhotoUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl, 'https://www.facebook.com');
  } catch {
    // Malformed URLs cannot match direct photo routes.
    return false;
  }
  return DIRECT_PHOTO_PATH_RE.test(normalizePathname(parsed.pathname));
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

  if (hasDirectQueryParam(parsed.search)) {
    return 'direct';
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
  for (let i = 0; i < headings.length; i += 1) {
    const heading = headings[i];
    const text = heading?.textContent?.trim() ?? '';
    if (COMPOSER_HEADING_RE.test(text)) {
      return true;
    }
  }

  const textboxes = dialog.querySelectorAll('[contenteditable="true"][role="textbox"]');
  for (let i = 0; i < textboxes.length; i += 1) {
    const box = textboxes[i];
    if (!box) {
      continue;
    }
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

function isTopLevelPostArticleForUrl(article: Element, rawUrl?: string): boolean {
  if (!isTopLevelPostContainer(article)) {
    return false;
  }
  if (
    rawUrl !== undefined &&
    isDirectPhotoUrl(rawUrl) &&
    article.closest('[role="complementary"]') !== null
  ) {
    return false;
  }
  return true;
}

function getViewRoot(root: ParentNode): ParentNode {
  const node = root as Node;
  if (node.isConnected && node.ownerDocument !== null) {
    return node.ownerDocument;
  }
  return root;
}

function hasTopLevelPostArticle(root: ParentNode, rawUrl?: string): boolean {
  const articles = root.querySelectorAll('[role="article"]');
  for (let i = 0; i < articles.length; i += 1) {
    const article = articles[i];
    if (article && isTopLevelPostArticleForUrl(article, rawUrl)) {
      return true;
    }
  }
  return false;
}

function isDedicatedPhotoWrapper(
  parent: Element | null,
  complementary: Element,
): parent is Element {
  if (parent === null || parent.tagName !== 'DIV') {
    return false;
  }
  let hasMain = false;
  let hasComplementary = false;
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children[i];
    if (!child || child.hasAttribute('data-lbh-ui')) {
      continue;
    }
    if (child.getAttribute('role') === 'main') {
      hasMain = true;
      continue;
    }
    if (child === complementary) {
      hasComplementary = true;
      continue;
    }
    return false;
  }
  return hasMain && hasComplementary;
}

function findDirectChildComplementary(parent: Element): Element | null {
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children[i];
    if (child?.getAttribute('role') === 'complementary') {
      return child;
    }
  }
  return null;
}

function resolvePhotoContainerFromComplementary(complementary: Element): Element | null {
  const dialog = complementary.closest('[role="dialog"]');
  if (dialog !== null) {
    if (isComposerDialog(dialog) || dialog.querySelector('[role="main"]') === null) {
      return null;
    }
  }
  const parent = complementary.parentElement;
  if (isDedicatedPhotoWrapper(parent, complementary)) {
    return parent;
  }
  return complementary;
}

function resolveDirectPhotoContainer(start: Element, rawUrl: string): Element | null {
  let complementary = start.closest('[role="complementary"]');
  if (complementary === null) {
    const directComp = findDirectChildComplementary(start);
    if (directComp !== null && isDedicatedPhotoWrapper(start, directComp)) {
      complementary = directComp;
    }
  }
  if (complementary === null) {
    return null;
  }
  if (hasTopLevelPostArticle(getViewRoot(complementary), rawUrl)) {
    return null;
  }
  return resolvePhotoContainerFromComplementary(complementary);
}

export function isQualifyingPostModal(dialog: Element): boolean {
  if (dialog.getAttribute('role') !== 'dialog' || isComposerDialog(dialog)) {
    return false;
  }
  const articles = dialog.querySelectorAll('[role="article"]');
  for (let i = 0; i < articles.length; i += 1) {
    const article = articles[i];
    if (article && isTopLevelPostContainer(article)) {
      return true;
    }
  }
  return false;
}

export function resolvePostContainer(node: Node, rawUrl?: string): Element | null {
  const start = isElementNode(node) ? node : node.parentElement;
  if (!start) {
    return null;
  }

  let current = start.closest('[role="article"]');
  while (current !== null) {
    if (isTopLevelPostArticleForUrl(current, rawUrl)) {
      return current;
    }
    const parentArticle = current.parentElement?.closest('[role="article"]') ?? null;
    if (parentArticle === null) {
      break;
    }
    current = parentArticle;
  }

  if (rawUrl !== undefined && isDirectPhotoUrl(rawUrl)) {
    return resolveDirectPhotoContainer(start, rawUrl);
  }

  return null;
}

export function resolveElementScope(element: Element, rawUrl: string): ActiveMuteScope | null {
  const dialog = element.closest('[role="dialog"]');
  if (dialog !== null) {
    if (isQualifyingPostModal(dialog)) {
      return 'direct';
    }
    if (
      isDirectPhotoUrl(rawUrl) &&
      !isComposerDialog(dialog) &&
      resolveDirectPhotoContainer(element, rawUrl) === element
    ) {
      return 'direct';
    }
    return null;
  }
  return resolveUrlScope(rawUrl);
}

export function findPostContainers(root: ParentNode, rawUrl?: string): Element[] {
  const result: Element[] = [];
  const articles = root.querySelectorAll('[role="article"]');
  for (let i = 0; i < articles.length; i += 1) {
    const article = articles[i];
    if (article && isTopLevelPostArticleForUrl(article, rawUrl)) {
      result.push(article);
    }
  }

  if (result.length > 0 || rawUrl === undefined || !isDirectPhotoUrl(rawUrl)) {
    return result;
  }

  if (hasTopLevelPostArticle(getViewRoot(root), rawUrl)) {
    return result;
  }

  const seen = new Set<Element>();
  const maybeAddFromComplementary = (complementary: Element) => {
    const container = resolvePhotoContainerFromComplementary(complementary);
    if (container !== null && !seen.has(container)) {
      seen.add(container);
      result.push(container);
    }
  };

  if (isElementNode(root as Node) && (root as Element).getAttribute('role') === 'complementary') {
    maybeAddFromComplementary(root as Element);
  }

  const complementaries = root.querySelectorAll('[role="complementary"]');
  for (let i = 0; i < complementaries.length; i += 1) {
    const complementary = complementaries[i];
    if (complementary) {
      maybeAddFromComplementary(complementary);
    }
  }

  return result;
}
