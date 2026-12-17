import { browser } from 'wxt/browser';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { compileMatcher } from '../matcher/compiler';
import { rulesItem, settingsItem } from '../storage-items';
import {
  DEFAULT_EXTENSION_SETTINGS,
  type ExtensionSettings,
  type MatchResult,
  type MuteRule,
  type PopupToContentMessage,
} from '../types';
import { computeTextSignature, extractPostText, getPostIdentityKey } from './extractor';
import {
  applyDirectOverlay,
  applyFeedHide,
  countHiddenContainers,
  restoreAllHidden,
  restoreContainer,
  updateFeedHideMode,
} from './hider';
import {
  findPostContainers,
  isElementNode,
  resolveElementScope,
  resolvePostContainer,
} from './scope';

const MAX_TIMEOUT_MS = 2_147_483_647;

function isGetCountMessage(value: unknown): value is PopupToContentMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { type?: unknown }).type === 'GET_COUNT'
  );
}

function isUiElement(node: Node): boolean {
  return (
    isElementNode(node) &&
    (node.hasAttribute('data-lbh-ui') || node.closest('[data-lbh-ui]') !== null)
  );
}

function removedHiddenContainer(node: Node): boolean {
  if (!isElementNode(node)) {
    return false;
  }
  return node.hasAttribute('data-lbh') || node.querySelector('[data-lbh]') !== null;
}

function extractLocationHref(event: Event): string {
  const candidate = (event as { readonly newUrl?: { readonly href?: unknown } }).newUrl?.href;
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : window.location.href;
}

export async function startContentEngine(ctx: ContentScriptContext): Promise<void> {
  const [initialRules, initialSettings] = await Promise.all([
    rulesItem.getValue(),
    settingsItem.getValue(),
  ]);

  if (ctx.isInvalid) {
    return;
  }

  let rules: MuteRule[] = initialRules;
  let settings: ExtensionSettings = initialSettings;
  let matcher = compileMatcher(rules);
  let currentUrl = window.location.href;

  let processedSignatures = new WeakMap<Element, number>();
  const hiddenMatches = new WeakMap<Element, MatchResult>();
  let revealedPosts = new WeakMap<Element, string>();

  let lastEmittedCount = -1;
  let expiryTimerId: number | null = null;
  let rafId: number | null = null;
  let needsCountReconcile = false;
  const pendingNodes = new Set<Element>();

  const reconcileCount = () => {
    if (ctx.isInvalid) {
      return;
    }
    const count = countHiddenContainers(document);
    if (count === lastEmittedCount) {
      return;
    }
    lastEmittedCount = count;
    void browser.runtime.sendMessage({ type: 'UPDATE_COUNT', count }).catch(() => {
      // Background worker listener may be absent during unit tests or shutdown.
    });
  };

  const createRevealHandler = (container: Element, identityKey: string) => () => {
    revealedPosts.set(container, identityKey);
    processedSignatures.delete(container);
    restoreContainer(container, hiddenMatches);
    reconcileCount();
  };

  const evaluateContainer = (container: Element) => {
    if (!container.isConnected) {
      return;
    }
    if (!settings.globalEnabled) {
      restoreContainer(container, hiddenMatches);
      return;
    }

    const scope = resolveElementScope(container, currentUrl);
    if (scope === null) {
      restoreContainer(container, hiddenMatches);
      return;
    }

    const normalizedText = extractPostText(container);
    const sig = computeTextSignature(normalizedText);
    const hasRevealRecord = revealedPosts.has(container);

    if (!hasRevealRecord && processedSignatures.get(container) === sig) {
      return;
    }

    let identityKey: string | null = null;
    if (hasRevealRecord) {
      identityKey = getPostIdentityKey(container, normalizedText, sig);
      if (revealedPosts.get(container) === identityKey) {
        restoreContainer(container, hiddenMatches);
        return;
      }
      revealedPosts.delete(container);
    }

    const match = matcher.matchNormalized(normalizedText, scope, Date.now());
    processedSignatures.set(container, sig);

    if (!match) {
      restoreContainer(container, hiddenMatches);
      return;
    }

    const revealKey = identityKey ?? getPostIdentityKey(container, normalizedText, sig);
    const onReveal = createRevealHandler(container, revealKey);
    if (scope === 'direct') {
      applyDirectOverlay(container, match, hiddenMatches, onReveal);
    } else {
      applyFeedHide(container, match, settings.hideMode, hiddenMatches, onReveal);
    }
  };

  const scanAllContainers = () => {
    if (!settings.globalEnabled) {
      restoreAllHidden(document, hiddenMatches);
      reconcileCount();
      return;
    }

    for (const container of findPostContainers(document)) {
      evaluateContainer(container);
    }
    reconcileCount();
  };

  const clearExpiryTimer = () => {
    if (expiryTimerId !== null) {
      window.clearTimeout(expiryTimerId);
      expiryTimerId = null;
    }
  };

  const scheduleNextExpiration = () => {
    clearExpiryTimer();
    if (!settings.globalEnabled || ctx.isInvalid) {
      return;
    }

    const now = Date.now();
    let nearestExpiresAt = Number.POSITIVE_INFINITY;
    for (const rule of rules) {
      if (rule.enabled && rule.expiresAt !== null && rule.expiresAt > now) {
        if (rule.expiresAt < nearestExpiresAt) {
          nearestExpiresAt = rule.expiresAt;
        }
      }
    }

    if (!Number.isFinite(nearestExpiresAt)) {
      return;
    }

    const delay = Math.min(Math.max(0, nearestExpiresAt - now), MAX_TIMEOUT_MS);
    expiryTimerId = ctx.setTimeout(() => {
      expiryTimerId = null;
      processedSignatures = new WeakMap<Element, number>();
      scanAllContainers();
      scheduleNextExpiration();
    }, delay);
  };

  const flushPendingBatch = () => {
    rafId = null;
    if (ctx.isInvalid) {
      pendingNodes.clear();
      return;
    }

    const batch = Array.from(pendingNodes);
    pendingNodes.clear();
    const hadRemovals = needsCountReconcile;
    needsCountReconcile = false;

    const containers = new Set<Element>();
    for (const node of batch) {
      if (!node.isConnected || isUiElement(node)) {
        continue;
      }
      const enclosing = resolvePostContainer(node);
      if (enclosing !== null) {
        containers.add(enclosing);
      }
      for (const childPost of findPostContainers(node)) {
        containers.add(childPost);
      }
    }

    for (const container of containers) {
      evaluateContainer(container);
    }

    if (containers.size > 0 || hadRemovals) {
      reconcileCount();
    }
  };

  const observer = new MutationObserver((mutations) => {
    if (ctx.isInvalid) {
      return;
    }

    for (const mutation of mutations) {
      if (isUiElement(mutation.target)) {
        continue;
      }

      if (mutation.type === 'characterData') {
        const parent = mutation.target.parentElement;
        if (parent !== null && !isUiElement(parent)) {
          pendingNodes.add(parent);
        }
        continue;
      }

      if (mutation.type === 'attributes') {
        if (isElementNode(mutation.target) && !isUiElement(mutation.target)) {
          pendingNodes.add(mutation.target);
        }
        continue;
      }

      for (const removed of mutation.removedNodes) {
        if (removedHiddenContainer(removed)) {
          needsCountReconcile = true;
        }
      }

      let hasNonUiElementAddition = false;
      let hasTextAddition = false;
      for (const added of mutation.addedNodes) {
        if (isElementNode(added) && !isUiElement(added)) {
          pendingNodes.add(added);
          hasNonUiElementAddition = true;
        } else if (added.nodeType === Node.TEXT_NODE) {
          hasTextAddition = true;
        }
      }

      if (
        isElementNode(mutation.target) &&
        (hasTextAddition ||
          (hasNonUiElementAddition && resolvePostContainer(mutation.target) !== null))
      ) {
        pendingNodes.add(mutation.target);
      }
    }

    if ((pendingNodes.size > 0 || needsCountReconcile) && rafId === null) {
      rafId = window.requestAnimationFrame(flushPendingBatch);
    }
  });

  scanAllContainers();
  scheduleNextExpiration();

  const targetRoot = document.body ?? document.documentElement;
  if (targetRoot) {
    observer.observe(targetRoot, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['role'],
    });
  }

  ctx.addEventListener(window, 'wxt:locationchange', (event) => {
    currentUrl = extractLocationHref(event);
    processedSignatures = new WeakMap<Element, number>();
    revealedPosts = new WeakMap<Element, string>();
    scanAllContainers();
  });

  const unwatchRules = rulesItem.watch((nextRules) => {
    rules = nextRules ?? [];
    matcher = compileMatcher(rules);
    processedSignatures = new WeakMap<Element, number>();
    scanAllContainers();
    scheduleNextExpiration();
  });

  const unwatchSettings = settingsItem.watch((nextSettings) => {
    const prev = settings;
    settings = nextSettings ?? { ...DEFAULT_EXTENSION_SETTINGS };

    if (!settings.globalEnabled) {
      clearExpiryTimer();
      restoreAllHidden(document, hiddenMatches);
      reconcileCount();
      return;
    }

    if (!prev.globalEnabled && settings.globalEnabled) {
      processedSignatures = new WeakMap<Element, number>();
      scanAllContainers();
      scheduleNextExpiration();
      return;
    }

    if (prev.hideMode !== settings.hideMode) {
      updateFeedHideMode(document, settings.hideMode, hiddenMatches, (container) => {
        const text = extractPostText(container);
        const sig = computeTextSignature(text);
        const identityKey = getPostIdentityKey(container, text, sig);
        return createRevealHandler(container, identityKey);
      });
    }
  });

  const onMessage: Parameters<typeof browser.runtime.onMessage.addListener>[0] = (
    message,
    _sender,
    sendResponse,
  ) => {
    if (isGetCountMessage(message)) {
      sendResponse({ count: countHiddenContainers(document) });
    }
    return undefined;
  };
  browser.runtime.onMessage.addListener(onMessage);

  ctx.onInvalidated(() => {
    observer.disconnect();
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    clearExpiryTimer();
    unwatchRules();
    unwatchSettings();
    browser.runtime.onMessage.removeListener(onMessage);
    pendingNodes.clear();
  });
}
