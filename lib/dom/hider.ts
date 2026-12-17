import type { HideMode, MatchResult } from '../types';

const HIDDEN_SELECTOR = '[data-lbh="hidden"], [data-lbh="placeholder"], [data-lbh="overlay"]';
const FEED_HIDDEN_SELECTOR = '[data-lbh="hidden"], [data-lbh="placeholder"]';

function removeDirectUiNodes(container: Element): void {
  for (let i = container.children.length - 1; i >= 0; i -= 1) {
    const child = container.children[i];
    if (child?.hasAttribute('data-lbh-ui')) {
      child.remove();
    }
  }
}

function createPlaceholderBanner(pattern: string, onReveal: () => void): HTMLElement {
  const banner = document.createElement('div');
  banner.dataset.lbhUi = 'banner';
  banner.className = 'lbh-banner';
  banner.setAttribute('role', 'region');
  banner.setAttribute('aria-label', 'Hidden post');

  const label = document.createElement('span');
  label.className = 'lbh-banner-message';
  label.textContent = `Post hidden (matched: ${pattern})`;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'lbh-btn';
  button.textContent = 'Show';
  button.addEventListener('click', onReveal, { once: true });

  banner.append(label, button);
  return banner;
}

export function applyFeedHide(
  container: Element,
  match: MatchResult,
  hideMode: HideMode,
  hiddenMatches: WeakMap<Element, MatchResult>,
  onReveal: () => void,
): void {
  hiddenMatches.set(container, match);

  if (hideMode === 'hide') {
    removeDirectUiNodes(container);
    container.setAttribute('data-lbh', 'hidden');
    return;
  }

  container.setAttribute('data-lbh', 'placeholder');
  removeDirectUiNodes(container);
  container.append(createPlaceholderBanner(match.pattern, onReveal));
}

export function applyDirectOverlay(
  container: Element,
  match: MatchResult,
  hiddenMatches: WeakMap<Element, MatchResult>,
  onReveal: () => void,
): void {
  hiddenMatches.set(container, match);
  container.setAttribute('data-lbh', 'overlay');
  removeDirectUiNodes(container);

  const overlay = document.createElement('div');
  overlay.dataset.lbhUi = 'overlay';
  overlay.className = 'lbh-overlay';
  overlay.setAttribute('role', 'region');
  overlay.setAttribute('aria-label', 'Hidden post');

  const card = document.createElement('div');
  card.className = 'lbh-overlay-card';

  const message = document.createElement('p');
  message.className = 'lbh-overlay-message';
  message.textContent = 'This post is hidden by the extension';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'lbh-btn lbh-btn-primary';
  button.textContent = 'See anyway';
  button.addEventListener('click', onReveal, { once: true });

  card.append(message, button);
  overlay.append(card);
  container.append(overlay);
}

export function updateFeedHideMode(
  root: ParentNode,
  hideMode: HideMode,
  hiddenMatches: WeakMap<Element, MatchResult>,
  getRevealHandler: (container: Element) => () => void,
): void {
  const containers = root.querySelectorAll(FEED_HIDDEN_SELECTOR);
  for (let i = 0; i < containers.length; i += 1) {
    const container = containers[i];
    if (!container) {
      continue;
    }
    const match = hiddenMatches.get(container);
    if (match) {
      applyFeedHide(container, match, hideMode, hiddenMatches, getRevealHandler(container));
    }
  }
}

export function restoreContainer(
  container: Element,
  hiddenMatches: WeakMap<Element, MatchResult>,
): boolean {
  const hadAttr = container.hasAttribute('data-lbh');
  container.removeAttribute('data-lbh');
  removeDirectUiNodes(container);
  hiddenMatches.delete(container);
  return hadAttr;
}

export function findHiddenContainers(root: ParentNode): Element[] {
  const nodes = root.querySelectorAll(HIDDEN_SELECTOR);
  const result: Element[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (node) {
      result.push(node);
    }
  }
  return result;
}

export function restoreAllHidden(
  root: ParentNode,
  hiddenMatches: WeakMap<Element, MatchResult>,
): number {
  const containers = findHiddenContainers(root);
  let restored = 0;
  for (let i = 0; i < containers.length; i += 1) {
    const container = containers[i];
    if (container && restoreContainer(container, hiddenMatches)) {
      restored += 1;
    }
  }
  return restored;
}

export function countHiddenContainers(root: ParentNode): number {
  return root.querySelectorAll(HIDDEN_SELECTOR).length;
}
