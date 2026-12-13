# AGENTS.md - Spec-Driven Development Guidelines

This document is the mandatory guide for AI coding agents and contributors developing **Larpbook Hider** (`larpbook-hider`).

---

## 1. Spec-Driven Development (SDD) Workflow

1. **Read the Specs First:** Before writing any code, refer to `PRD.md` (what to build), `ARCHITECTURE.md` (how it is structured), `TASKS.md` (ordered tasks and checkpoints), and `docs/decisions/` (architectural rationales).
2. **Do Not Exceed Scope:** Never add features outside `PRD.md` (such as GraphQL interception, keep/allowlists, Topic Packs, Reels/Marketplace filtering, or cloud sync) without explicit approval. Park new ideas under Out of Scope (Deferred).
3. **Test-First for Core Logic:** Every change to `lib/matcher/`, `lib/dom/`, or `lib/storage.ts` must include Vitest unit tests (`*.test.ts`) that pass 100%. Write failing tests before implementing behavior changes.
4. **Update Living Docs and Task Status:** When an architectural decision changes, update the relevant spec/ADR first. Check off completed tasks and checkpoints in `TASKS.md`.

---

## 2. Tech Stack and Canonical Identifiers

- **Display Name:** `Larpbook Hider`
- **Package / Repo Slug:** `larpbook-hider`
- **DOM / CSS Prefix:** `lbh` (e.g., `data-lbh`, `data-lbh-ui`, `.lbh-banner`, `.lbh-overlay`)
- **Stack:** WXT (`0.21.x`), Vanilla TypeScript (content script), Svelte 5 Runes + Tailwind CSS v4 (`@tailwindcss/vite`, strictly scoped to `popup` and `options`), `@wxt-dev/storage`, Biome, Vitest (`WxtVitest` + `happy-dom`), `svelte-check`.
- **Target Platforms:** Chrome MV3 and Firefox MV3 (`wxt build -b firefox --mv3`, conditional `gecko` block with `strict_min_version: "140.0"` and `data_collection_permissions: { required: ["none"] }`).
- **Least-Privilege Scope:** `permissions: ["storage", "alarms", "activeTab"]`; content script `matches: ["*://www.facebook.com/*", "*://web.facebook.com/*"]` (`runAt: "document_idle"`).

---

## 3. Boundaries (Three-Tier Quality Contract)

### Always Do
- Run the full verification suite before marking any task or phase complete.
- Validate untrusted inputs (code-point length `<= 200`, `/u` regex syntax + empty/match-all + static ReDoS guard, JSON import schema/version/size/count limits, non-empty trimmed patterns, `scopes.length >= 1`).
- Use `wxt/browser` (`browser.*`) instead of `chrome.*` for Chrome and Firefox MV3 parity.
- Keep `entrypoints/background.ts` stateless across MV3 service worker restarts, and clean up observers/timers/listeners inside `ctx.onInvalidated` in `entrypoints/content/index.ts`.
- Keep `entrypoints/content/*` gzipped bundle size strictly `< 15 KB` on both Chrome MV3 and Firefox MV3 builds.

### Ask First
- Adding new runtime dependencies or manifest permissions.
- Changing storage keys or breaking the `storage.defineItem` / `ExportPayload` data model.
- Modifying `PRD.md` MVP scope or relaxing any performance, capacity, or bundle threshold.

### Never Do (Quality Floor)
- Never add `@ts-ignore`, `@ts-expect-error`, or `biome-ignore` suppressions to silence legitimate errors without explicit approval and an inline justification.
- Never skip (`.skip`), weaken, or delete tests to make a check pass.
- Never leave unimplemented stubs (`throw new Error("Not implemented")`) or silent empty `catch {}` blocks (if a catch is intentionally ignored, e.g., messaging an unattached or non-Facebook tab, document why inline).
- Never use `innerHTML` or `outerHTML` to render user-configured rule patterns or dynamic strings into Facebook DOM (always use `textContent` to prevent DOM XSS).

---

## 4. Hard Constraints

### Language and Typography
- **STRICTLY ENGLISH UI:** All user-facing UI text (labels, buttons, tooltips, placeholders, error messages, banners, overlays, and notifications) **must** be written strictly in English.
- **NO EM/EN DASHES ALLOWED:** Never use em dashes (`\u2014`) or en dashes (`\u2013`) anywhere in UI copy, code comments, or documentation. Use standard hyphens (`-`), colons (`:`), or commas (`,`) instead.

### Performance and Content Script
- **NO UI FRAMEWORK IN CONTENT SCRIPT:** Do not import Svelte, React, Tailwind CSS, or any heavy UI library into `entrypoints/content/*` or `lib/dom/*`.
- **NO `innerText` OR FORCED REFLOWS:** Never read `innerText`, `offsetHeight`, `getBoundingClientRect`, or `getComputedStyle` inside observers or text extractors. Always use `textContent` / DOM `childNodes` traversal.
- **NO OBFUSCATED CLASSES:** Never create CSS selectors targeting Facebook's obfuscated class names (e.g., `.x1lliihq`, `.x193iq5w`). Rely exclusively on semantic or accessibility attributes (`[role="feed"]`, `[role="article"]`, `[role="dialog"]`, `aria-label`, `aria-posinset`, `data-pagelet`) and Facebook's semantic CSS variables (`--card-background`, `--primary-text`, etc.) with `light-dark()` fallbacks.
- **MEMORY SAFETY:** Use `WeakMap` (`processedSignatures`, `hiddenMatches`, `revealedPosts`) to track DOM elements so garbage collection is never blocked when Facebook virtualizes feed items.
- **ISOLATED-WORLD SAFE SPA TRACKING:** Use WXT `ctx.addEventListener(window, 'wxt:locationchange', ...)` instead of monkey-patching `history.pushState` in the content script.
- **REACT-SAFE DOM UPDATES:** Mount placeholder banners and direct overlays inside the post container (never as stray siblings inside React-managed `[role="feed"]`), and ignore `[data-lbh-ui]` mutations in `MutationObserver`.

### Code Quality and UI Framework
- Keep TypeScript `strict: true` everywhere. Avoid `any` unless strictly unavoidable (must include an inline comment explaining why).
- Use **Svelte 5 Runes** (`$state`, `$derived`, `$effect`, `$props`) for all UI components in `entrypoints/popup/` and `entrypoints/options/`. Never use legacy Svelte 4 syntax (`export let`, `$:`).
- Ensure injected buttons (`Show`, `See anyway`) are semantic `<button type="button">` elements styled cleanly for both Facebook Light Mode and Dark Mode.

---

## 5. Code Style and Patterns

```ts
// Vanilla TS (lib/dom/hider.ts): XSS-safe DOM creation, zero innerHTML
export function createPlaceholderBanner(pattern: string, onShow: () => void): HTMLElement {
  const banner = document.createElement('div');
  banner.dataset.lbhUi = 'banner';
  banner.className = 'lbh-banner';

  const label = document.createElement('span');
  label.textContent = `Post hidden (matched: ${pattern})`;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'lbh-btn';
  button.textContent = 'Show';
  button.addEventListener('click', onShow, { once: true });

  banner.append(label, button);
  return banner;
}
```

```svelte
<!-- Svelte 5 Runes (entrypoints/popup/App.svelte): no export let or $: -->
<script lang="ts">
  let pattern = $state('');
  const trimmedPattern = $derived(pattern.trim());
  const canSubmit = $derived(trimmedPattern.length > 0 && [...trimmedPattern].length <= 200);
</script>
```

---

## 6. Verification Commands (Definition of Done)

Before considering any task complete, run and ensure all applicable commands pass without errors:

```bash
# 1. Type checking (WXT types + TypeScript + Svelte 5 components)
pnpm run typecheck

# 2. Linting and formatting (Biome)
pnpm run check

# 3. Unit tests (Vitest + WxtVitest + happy-dom)
pnpm run test

# 4. Build Chrome MV3 and Firefox MV3 (must include --mv3 for Firefox)
pnpm run build
pnpm run build:firefox
```

For Phase 4+ and before release, also verify:
- Content script gzipped bundle size is `< 15 KB` (JS + CSS in both `.output/chrome-mv3/content-scripts/` and `.output/firefox-mv3/content-scripts/`).
- Zero em dashes (`\u2014`) or en dashes (`\u2013`) in source files and documentation.

---

## 7. Commit and Naming Conventions

- Use Conventional Commits: `feat:`, `fix:`, `perf:`, `refactor:`, `test:`, `docs:`, `chore:`.
- File names in `lib/` must consistently use `camelCase.ts` or `kebab-case.ts` with colocated `*.test.ts` unit tests; Svelte components must use `PascalCase.svelte`.
