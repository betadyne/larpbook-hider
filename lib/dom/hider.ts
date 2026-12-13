import type { HideMode, MatchResult } from '../types';

const HIDDEN_SELECTOR = '[data-lbh="hidden"], [data-lbh="placeholder"], [data-lbh="overlay"]';
const FEED_HIDDEN_SELECTOR = '[data-lbh="hidden"], [data-lbh="placeholder"]';

function removeDirectUiNodes(container: Element): void {
  const children = Array.from(container.children);
  for (const child of children) {
    if (child.hasAttribute('data-lbh-ui')) {
      child.remove();
    }
  }
}

function createActionCard(
  uiKind: 'banner' | 'overlay',
  className: string,
  messageText: string,
  buttonText: string,
  buttonClassName: string,
  onReveal: () => void,
): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.dataset.lbhUi = uiKind;
  wrapper.className = className;
  wrapper.setAttribute('role', 'region');
  wrapper.setAttribute('aria-label', 'Hidden post');

  const label = document.createElement('span');
  label.className = uiKind === 'overlay' ? 'lbh-overlay-message' : 'lbh-banner-message';
  label.textContent = messageText;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = buttonClassName;
  button.textContent = buttonText;
  button.addEventListener('click', onReveal, { once: true });

  wrapper.append(label, button);
  return wrapper;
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
  const banner = createActionCard(
    'banner',
    'lbh-banner',
    `Post hidden (matched: ${match.pattern})`,
    'Show',
    'lbh-btn',
    onReveal,
  );
  container.append(banner);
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
  for (const container of containers) {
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

export function restoreAllHidden(
  root: ParentNode,
  hiddenMatches: WeakMap<Element, MatchResult>,
): number {
  const containers = root.querySelectorAll(HIDDEN_SELECTOR);
  let restored = 0;
  for (const container of containers) {
    if (restoreContainer(container, hiddenMatches)) {
      restored += 1;
    }
  }
  return restored;
}

export function countHiddenContainers(root: ParentNode): number {
  return root.querySelectorAll(HIDDEN_SELECTOR).length;
}
