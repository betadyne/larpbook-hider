<script lang="ts">
  import { browser } from 'wxt/browser';
  import { countCodePoints } from '../../lib/matcher/normalizer';
  import {
    type ActiveTabStats,
    parseTabCountUpdate,
    resolveActiveTabStats,
  } from '../../lib/popup-tab';
  import {
    getRuleStatus,
    getRules,
    getSettings,
    quickAddRule,
    rulesItem,
    saveSettings,
    settingsItem,
  } from '../../lib/storage';
  import { MAX_PATTERN_CODE_POINTS, type MuteRule } from '../../lib/types';

  type TabStatusState = { readonly status: 'loading' } | ActiveTabStats;

  interface FeedbackState {
    readonly tone: 'success' | 'error';
    readonly message: string;
  }

  let globalEnabled = $state(true);
  let rules = $state<MuteRule[]>([]);
  let tabStats = $state<TabStatusState>({ status: 'loading' });
  let activeTabId = $state<number | null>(null);
  let pattern = $state('');
  let feedback = $state<FeedbackState | null>(null);
  let isToggling = $state(false);
  let isSubmitting = $state(false);

  const activeRuleCount = $derived(
    rules.filter((rule) => getRuleStatus(rule) === 'active').length,
  );
  const trimmedCodePoints = $derived(countCodePoints(pattern.trim()));
  const showCharCounter = $derived(trimmedCodePoints > 160);
  const isOverLimit = $derived(trimmedCodePoints > MAX_PATTERN_CODE_POINTS);

  $effect(() => {
    let active = true;

    const loadInitialState = async () => {
      const [settings, storedRules, stats] = await Promise.all([
        getSettings(),
        getRules(),
        resolveActiveTabStats(),
      ]);
      if (!active) {
        return;
      }
      globalEnabled = settings.globalEnabled;
      rules = storedRules;
      activeTabId = stats.tabId;
      tabStats = stats;
    };

    void loadInitialState();

    const unwatchSettings = settingsItem.watch((next) => {
      if (active) {
        globalEnabled = next.globalEnabled;
      }
    });

    const unwatchRules = rulesItem.watch((next) => {
      if (active) {
        rules = next;
      }
    });

    const handleRuntimeMessage = (
      message: unknown,
      sender: { readonly tab?: { readonly id?: number } },
    ) => {
      const count = parseTabCountUpdate(message, sender.tab?.id, activeTabId);
      if (active && count !== null && activeTabId !== null) {
        tabStats = { status: 'connected', tabId: activeTabId, count };
      }
    };

    browser.runtime.onMessage.addListener(handleRuntimeMessage);

    return () => {
      active = false;
      unwatchSettings();
      unwatchRules();
      browser.runtime.onMessage.removeListener(handleRuntimeMessage);
    };
  });

  async function handleToggleGlobal() {
    if (isToggling) {
      return;
    }
    isToggling = true;
    const nextEnabled = !globalEnabled;
    try {
      const saved = await saveSettings({ globalEnabled: nextEnabled });
      globalEnabled = saved.globalEnabled;
    } catch {
      feedback = { tone: 'error', message: 'Could not update filtering state.' };
    } finally {
      isToggling = false;
    }
  }

  function handlePatternInput() {
    if (feedback !== null) {
      feedback = null;
    }
  }

  async function handleQuickAdd(event: SubmitEvent) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    isSubmitting = true;
    try {
      const result = await quickAddRule(pattern);
      if (result.ok) {
        pattern = '';
        feedback = {
          tone: 'success',
          message:
            result.action === 'reactivated'
              ? 'Reactivated existing rule'
              : `Added "${result.rule.pattern}"`,
        };
      } else {
        feedback = { tone: 'error', message: result.message };
      }
    } catch {
      feedback = { tone: 'error', message: 'Could not save keyword rule.' };
    } finally {
      isSubmitting = false;
    }
  }

  async function handleOpenOptions() {
    try {
      await browser.runtime.openOptionsPage();
    } catch {
      feedback = { tone: 'error', message: 'Could not open settings page.' };
    }
  }
</script>

<div class="w-[340px] bg-[#1f3a70] text-white">
  <header class="flex items-center justify-between gap-3 border-b border-[#355187] px-4 py-3.5">
    <div class="flex min-w-0 items-center gap-2.5">
      <img src="/icon/48.png" alt="" width="32" height="32" class="h-8 w-8 shrink-0" />
      <div class="min-w-0">
        <h1 class="truncate text-[14.5px] font-bold leading-tight text-white">Larpbook Hider</h1>
        <p class="mt-0.5 text-[11.5px] leading-tight text-[#b8cbeb]">
          {globalEnabled ? 'Filtering active' : 'Filtering paused'}
        </p>
      </div>
    </div>

    <button
      type="button"
      role="switch"
      aria-checked={globalEnabled}
      aria-label="Toggle Larpbook Hider filtering"
      disabled={isToggling}
      onclick={handleToggleGlobal}
      class="inline-flex min-h-[28px] shrink-0 cursor-pointer items-center gap-2 border-0 bg-transparent py-0.5 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-wait disabled:opacity-70"
    >
      <span
        class="min-w-[24px] text-right font-mono text-[11px] font-medium uppercase leading-none tracking-wide text-[#dce8ff]"
        aria-hidden="true"
      >
        {globalEnabled ? 'On' : 'Off'}
      </span>
      <span class="lbh-switch" data-checked={globalEnabled ? 'true' : 'false'}>
        <span class="lbh-switch-thumb"></span>
      </span>
    </button>
  </header>

  <main class="flex flex-col gap-3.5 px-4 py-4">
    <section aria-label="Active tab statistics">
      {#if tabStats.status === 'loading'}
        <div
          aria-busy="true"
          class="flex min-h-[44px] items-center rounded-[4px] bg-[#162c58] px-3.5 py-2.5 text-[12.5px] leading-none text-[#b8cbeb]"
        >
          Checking active tab...
        </div>
      {:else if tabStats.status === 'connected'}
        <div
          class="flex min-h-[44px] items-center justify-between gap-3 rounded-[4px] bg-[#162c58] px-3.5 py-2.5"
        >
          <span class="text-[12.5px] font-medium leading-none text-[#dce8ff]">
            {globalEnabled ? 'Hidden on this tab' : 'Paused on this tab'}
          </span>
          <output
            aria-live="polite"
            aria-label={`${tabStats.count} ${tabStats.count === 1 ? 'post' : 'posts'} hidden on this tab`}
            class="shrink-0 font-mono text-[22px] font-semibold leading-none tabular-nums {globalEnabled
              ? 'text-white'
              : 'text-[#8faad6]'}"
          >
            {tabStats.count}
          </output>
        </div>
      {:else if tabStats.status === 'reload_required'}
        <div
          role="status"
          class="flex min-h-[44px] items-center gap-2.5 rounded-[4px] border border-[#f7d774] bg-[#2a2b20] px-3.5 py-2.5 text-[12px] leading-snug text-[#fff6cf]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            class="h-4 w-4 shrink-0 stroke-[#f7d774]"
            stroke-width="1.75"
            stroke-linecap="square"
            stroke-linejoin="miter"
          >
            <path d="M8 2.25 14.25 13.5H1.75L8 2.25Z" />
            <path d="M8 6.25v3.25" />
            <circle cx="8" cy="11.5" r="0.65" fill="#f7d774" stroke="none" />
          </svg>
          <span>Reload this Facebook tab to activate filtering</span>
        </div>
      {:else}
        <div
          class="flex min-h-[44px] items-center rounded-[4px] bg-[#162c58] px-3.5 py-2.5 text-[12.5px] leading-snug text-[#b8cbeb]"
        >
          Open Facebook to view active tab stats
        </div>
      {/if}
    </section>

    <form onsubmit={handleQuickAdd} novalidate class="flex flex-col gap-1.5">
      <label
        for="lbh-quick-add"
        class="text-[11.5px] font-bold uppercase tracking-[0.06em] text-white"
      >
        Quick-add muted keyword
      </label>
      <div class="flex items-stretch gap-2">
        <input
          id="lbh-quick-add"
          type="text"
          bind:value={pattern}
          oninput={handlePatternInput}
          placeholder="Keyword or phrase..."
          autocomplete="off"
          spellcheck="false"
          aria-invalid={feedback?.tone === 'error' || isOverLimit ? 'true' : 'false'}
          aria-describedby="lbh-quick-add-note"
          class="min-w-0 flex-1 rounded-[4px] border border-[#4a68a2] bg-[#162c58] px-3 py-2 text-[13px] leading-tight text-white caret-white placeholder:text-[#8faad6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        />
        <button
          type="submit"
          disabled={isSubmitting}
          class="min-h-[36px] shrink-0 cursor-pointer rounded-[4px] border-0 bg-white px-4 py-2 text-[12.5px] font-semibold leading-tight text-[#162c58] transition-colors duration-150 hover:bg-[#e8f0ff] active:bg-[#d6e4ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          Add
        </button>
      </div>

      {#if feedback !== null}
        {#if feedback.tone === 'success'}
          <p
            id="lbh-quick-add-note"
            role="status"
            aria-live="polite"
            class="wrap-anywhere rounded-[4px] bg-[#123548] px-3 py-1.5 text-[12px] leading-snug text-[#d1fae5]"
          >
            {feedback.message}
          </p>
        {:else}
          <p
            id="lbh-quick-add-note"
            role="alert"
            aria-live="assertive"
            class="wrap-anywhere rounded-[4px] border border-[#d97777] bg-[#4a1a2c] px-3 py-1.5 text-[12px] leading-snug text-[#ffb4b4]"
          >
            {feedback.message}
          </p>
        {/if}
      {:else if showCharCounter}
        <p
          id="lbh-quick-add-note"
          class="font-mono text-[11.5px] leading-snug tabular-nums {isOverLimit
            ? 'font-semibold text-[#f7d774]'
            : 'text-[#b8cbeb]'}"
        >
          {trimmedCodePoints} / {MAX_PATTERN_CODE_POINTS} characters
        </p>
      {:else}
        <p id="lbh-quick-add-note" class="text-[11.5px] leading-snug text-[#b8cbeb]">
          Applies to Home, Groups, Search, and Direct views.
        </p>
      {/if}
    </form>

    <div class="flex items-center justify-between gap-2 border-t border-[#355187] pt-3">
      <span class="font-mono text-[11.5px] leading-none tabular-nums text-[#b8cbeb]">
        {activeRuleCount === 1 ? '1 active rule' : `${activeRuleCount} active rules`}
      </span>
      <button
        type="button"
        onclick={handleOpenOptions}
        class="group inline-flex min-h-[28px] shrink-0 cursor-pointer items-center gap-1 border-0 bg-transparent px-0 py-1 text-[12.5px] font-medium leading-none text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <span class="underline decoration-[#7b99d1] underline-offset-4 transition-colors duration-150 group-hover:decoration-white">
          Manage rules &amp; settings
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          class="h-3.5 w-3.5 shrink-0 stroke-current"
          stroke-width="1.75"
          stroke-linecap="square"
          stroke-linejoin="miter"
        >
          <path d="M5.5 3.25 10.25 8 5.5 12.75" />
        </svg>
      </button>
    </div>
  </main>
</div>
