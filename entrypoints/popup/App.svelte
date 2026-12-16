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

<div class="lbh-popup-bg w-[340px] text-white">
  <header
    class="flex items-center justify-between gap-3 border-b border-[#000c2d] bg-[#2c45c1] px-4 py-3"
  >
    <div class="flex min-w-0 items-center gap-2.5">
      <img src="/icon/48.png" alt="" width="32" height="32" class="h-8 w-8 shrink-0" />
      <div class="min-w-0">
        <h1 class="truncate text-[14px] font-bold leading-tight text-white">Larpbook Hider</h1>
        <p class="mt-0.5 text-[11px] leading-tight text-[#c8d9ff]">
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
        class="text-[11px] font-bold uppercase tracking-wide text-[#e3ecff]"
        aria-hidden="true"
      >
        {globalEnabled ? 'On' : 'Off'}
      </span>
      <span class="lbh-switch" data-checked={globalEnabled ? 'true' : 'false'}>
        <span class="lbh-switch-thumb"></span>
      </span>
    </button>
  </header>

  <main class="flex flex-col gap-3.5 px-4 py-3.5">
    <section aria-label="Active tab statistics">
      {#if tabStats.status === 'loading'}
        <div
          aria-busy="true"
          class="flex min-h-[46px] items-center border border-[#000c2d] bg-[#00144d]/50 px-3 py-2.5 text-[12px] text-[#c8d9ff]"
        >
          Checking active tab...
        </div>
      {:else if tabStats.status === 'connected'}
        <div
          class="flex items-center justify-between gap-3 border border-[#000c2d] bg-[#00144d]/65 px-3 py-2.5"
        >
          <span class="text-[12px] font-bold leading-snug text-white">
            {globalEnabled ? 'Hidden on this tab' : 'Paused on this tab'}
          </span>
          <output
            aria-live="polite"
            aria-label={`${tabStats.count} ${tabStats.count === 1 ? 'post' : 'posts'} hidden on this tab`}
            class="shrink-0 text-[22px] font-bold leading-none tabular-nums {globalEnabled
              ? 'text-white'
              : 'text-[#9cb6f0]'}"
          >
            {tabStats.count}
          </output>
        </div>
      {:else if tabStats.status === 'reload_required'}
        <div
          role="status"
          class="flex items-start gap-2 border border-[#e8e146] bg-[#fffeda] px-3 py-2.5 text-[12px] leading-snug text-[#1a1600]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            class="mt-0.5 h-4 w-4 shrink-0 stroke-current"
            stroke-width="1.75"
            stroke-linecap="square"
            stroke-linejoin="miter"
          >
            <path d="M8 2.25 14.25 13.5H1.75L8 2.25Z" />
            <path d="M8 6.25v3.25" />
            <circle cx="8" cy="11.5" r="0.65" fill="currentColor" stroke="none" />
          </svg>
          <span>Reload this Facebook tab to activate filtering</span>
        </div>
      {:else}
        <div
          class="border border-[#000c2d] bg-[#00144d]/40 px-3 py-2.5 text-[12px] leading-snug text-[#d6e3ff]"
        >
          Open Facebook to view active tab stats
        </div>
      {/if}
    </section>

    <form onsubmit={handleQuickAdd} novalidate class="flex flex-col gap-1.5">
      <label for="lbh-quick-add" class="text-[12px] font-bold leading-tight text-white">
        Quick-add muted keyword
      </label>
      <div class="flex items-stretch">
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
          class="min-w-0 flex-1 rounded-none border border-[#000c2d] bg-white px-2.5 py-2 text-[12.5px] leading-tight text-[#0b1636] caret-[#00309a] placeholder:text-[#4f5d7d] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#00309a]"
        />
        <button
          type="submit"
          disabled={isSubmitting}
          class="shrink-0 cursor-pointer rounded-none border border-l-0 border-[#000c2d] bg-[#25348c] px-4 py-2 text-[12px] font-bold leading-tight text-white transition-colors duration-150 hover:bg-[#3244a2] active:bg-[#1c2870] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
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
            class="wrap-anywhere border border-[#5bd178] bg-[#104724] px-2.5 py-1.5 text-[11.5px] leading-snug text-[#ebffef]"
          >
            {feedback.message}
          </p>
        {:else}
          <p
            id="lbh-quick-add-note"
            role="alert"
            aria-live="assertive"
            class="wrap-anywhere border border-[#ff8a80] bg-[#5c1218] px-2.5 py-1.5 text-[11.5px] leading-snug text-[#ffeceb]"
          >
            {feedback.message}
          </p>
        {/if}
      {:else if showCharCounter}
        <p
          id="lbh-quick-add-note"
          class="text-[11px] leading-snug tabular-nums {isOverLimit
            ? 'font-bold text-[#fffeda]'
            : 'text-[#c8d9ff]'}"
        >
          {trimmedCodePoints} / {MAX_PATTERN_CODE_POINTS} characters
        </p>
      {:else}
        <p id="lbh-quick-add-note" class="text-[11px] leading-snug text-[#c8d9ff]">
          Applies to Home, Groups, Search, and Direct views.
        </p>
      {/if}
    </form>

    <button
      type="button"
      onclick={handleOpenOptions}
      class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-none border border-[#000c2d] bg-[#25348c] px-3 py-2.5 text-left text-[12px] font-bold leading-tight text-white transition-colors duration-150 hover:bg-[#3244a2] active:bg-[#1c2870] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    >
      <span>Manage rules &amp; settings</span>
      <span class="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-normal text-[#c8d9ff] tabular-nums">
        <span>{activeRuleCount === 1 ? '1 active' : `${activeRuleCount} active`}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          class="h-3.5 w-3.5 stroke-current"
          stroke-width="1.75"
          stroke-linecap="square"
          stroke-linejoin="miter"
        >
          <path d="M5.5 3.25 10.25 8 5.5 12.75" />
        </svg>
      </span>
    </button>
  </main>
</div>
