<script lang="ts">
  import { tick } from 'svelte';
  import { countRulesByStatus } from '../../lib/options-rules';
  import {
    addRule,
    clearExpiredRules,
    deleteRule,
    getRules,
    getSettings,
    isRuleExpired,
    type RuleInput,
    type RuleMutationResult,
    rulesItem,
    saveSettings,
    settingsItem,
    toggleRuleEnabled,
    updateRule,
  } from '../../lib/storage';
  import {
    DEFAULT_EXTENSION_SETTINGS,
    type ExtensionSettings,
    type HideMode,
    MAX_REGEX_RULES,
    MAX_RULES,
    type MuteRule,
  } from '../../lib/types';
  import BackupRestore from './components/BackupRestore.svelte';
  import DisplaySettings from './components/DisplaySettings.svelte';
  import RuleEditor from './components/RuleEditor.svelte';
  import RuleList from './components/RuleList.svelte';

  type OptionsTab = 'rules' | 'display' | 'backup';

  const TAB_ORDER: readonly OptionsTab[] = ['rules', 'display', 'backup'];

  interface NoticeState {
    readonly tone: 'success' | 'error';
    readonly message: string;
  }

  let rules = $state<MuteRule[]>([]);
  let settings = $state<ExtensionSettings>({ ...DEFAULT_EXTENSION_SETTINGS });
  let isLoading = $state(true);
  let activeTab = $state<OptionsTab>('rules');
  let editorOpen = $state(false);
  let editingRuleId = $state<string | undefined>(undefined);
  let isSavingSettings = $state(false);
  let notice = $state<NoticeState | null>(null);
  let now = $state(Date.now());

  let rulesTabEl = $state<HTMLButtonElement | null>(null);
  let displayTabEl = $state<HTMLButtonElement | null>(null);
  let backupTabEl = $state<HTMLButtonElement | null>(null);
  let addRuleBtnEl = $state<HTMLButtonElement | null>(null);

  const counts = $derived(countRulesByStatus(rules, now));
  const editingRule = $derived(
    editingRuleId ? rules.find((rule) => rule.id === editingRuleId) : undefined,
  );

  $effect(() => {
    let active = true;

    const loadInitial = async () => {
      try {
        const [storedRules, storedSettings] = await Promise.all([getRules(), getSettings()]);
        if (!active) {
          return;
        }
        rules = storedRules;
        settings = storedSettings;
        now = Date.now();
      } catch {
        if (active) {
          notice = { tone: 'error', message: 'Could not load extension settings.' };
        }
      } finally {
        if (active) {
          isLoading = false;
        }
      }
    };

    void loadInitial();

    const unwatchRules = rulesItem.watch((next) => {
      if (active) {
        rules = next;
        now = Date.now();
      }
    });

    const unwatchSettings = settingsItem.watch((next) => {
      if (active) {
        settings = next;
      }
    });

    const timer = window.setInterval(() => {
      if (active) {
        now = Date.now();
      }
    }, 30_000);

    return () => {
      active = false;
      unwatchRules();
      unwatchSettings();
      window.clearInterval(timer);
    };
  });

  function switchTab(next: OptionsTab, focusTab = false) {
    activeTab = next;
    if (focusTab) {
      if (next === 'rules') {
        rulesTabEl?.focus();
      } else if (next === 'display') {
        displayTabEl?.focus();
      } else {
        backupTabEl?.focus();
      }
    }
  }

  function handleTabKeydown(event: KeyboardEvent) {
    const currentIndex = TAB_ORDER.indexOf(activeTab);
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      const next = TAB_ORDER[(currentIndex + 1) % TAB_ORDER.length] ?? 'rules';
      switchTab(next, true);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const prev = TAB_ORDER[(currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length] ?? 'rules';
      switchTab(prev, true);
    } else if (event.key === 'Home') {
      event.preventDefault();
      switchTab('rules', true);
    } else if (event.key === 'End') {
      event.preventDefault();
      switchTab('backup', true);
    }
  }

  function openAddEditor() {
    notice = null;
    editingRuleId = undefined;
    editorOpen = true;
  }

  function openEditEditor(rule: MuteRule) {
    notice = null;
    editingRuleId = rule.id;
    editorOpen = true;
  }

  async function closeEditor(restoreFocus = false) {
    editorOpen = false;
    editingRuleId = undefined;
    if (restoreFocus) {
      await tick();
      addRuleBtnEl?.focus();
    }
  }

  function handleBackupNotify(tone: 'success' | 'error', message: string) {
    notice = { tone, message };
  }

  function handleBackupImportComplete() {
    editorOpen = false;
    editingRuleId = undefined;
    now = Date.now();
  }

  async function handleSaveRule(
    input: RuleInput,
    targetId?: string,
  ): Promise<RuleMutationResult> {
    const currentNow = Date.now();
    const result = targetId
      ? await updateRule(targetId, input, currentNow)
      : await addRule(input, currentNow);
    now = currentNow;
    if (result.ok) {
      closeEditor();
      notice = {
        tone: 'success',
        message: targetId
          ? `Updated "${result.rule.pattern}".`
          : `Added "${result.rule.pattern}".`,
      };
    }
    return result;
  }

  async function handleToggleRule(rule: MuteRule, nextEnabled: boolean) {
    notice = null;
    const currentNow = Date.now();
    const result = await toggleRuleEnabled(rule.id, nextEnabled, currentNow);
    now = currentNow;
    if (!result.ok) {
      notice = { tone: 'error', message: result.message };
    }
  }

  async function handleDeleteRule(rule: MuteRule) {
    notice = null;
    const removed = await deleteRule(rule.id);
    if (removed) {
      if (editingRuleId === rule.id) {
        closeEditor();
      }
      notice = { tone: 'success', message: `Deleted "${rule.pattern}".` };
    }
  }

  async function handleClearExpired() {
    notice = null;
    const currentNow = Date.now();
    const removed = await clearExpiredRules(currentNow);
    now = currentNow;
    if (removed > 0) {
      if (editingRule && isRuleExpired(editingRule, currentNow)) {
        closeEditor();
      }
      notice = {
        tone: 'success',
        message:
          removed === 1 ? 'Cleared 1 expired rule.' : `Cleared ${removed} expired rules.`,
      };
    }
  }

  async function handleToggleGlobal(nextEnabled: boolean) {
    if (isSavingSettings) {
      return;
    }
    isSavingSettings = true;
    notice = null;
    try {
      const saved = await saveSettings({ globalEnabled: nextEnabled });
      settings = saved;
      notice = {
        tone: 'success',
        message: saved.globalEnabled ? 'Filtering enabled.' : 'Filtering paused.',
      };
    } catch {
      notice = { tone: 'error', message: 'Could not update filtering status.' };
    } finally {
      isSavingSettings = false;
    }
  }

  async function handleChangeHideMode(mode: HideMode) {
    if (isSavingSettings || settings.hideMode === mode) {
      return;
    }
    isSavingSettings = true;
    notice = null;
    try {
      const saved = await saveSettings({ hideMode: mode });
      settings = saved;
      notice = {
        tone: 'success',
        message:
          mode === 'hide'
            ? 'Feed hide mode set to Complete Hide.'
            : 'Feed hide mode set to Placeholder Banner.',
      };
    } catch {
      notice = { tone: 'error', message: 'Could not update hide mode.' };
    } finally {
      isSavingSettings = false;
    }
  }
</script>

<div class="lbh-options-shell flex flex-col">
  <header class="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8 sm:py-6">
    <div class="flex items-center gap-3.5">
      <img src="/icon/48.png" alt="" width="44" height="44" class="h-11 w-11 shrink-0" />
      <div>
        <h1 class="m-0 text-[20px] font-bold leading-tight text-white">Larpbook Hider</h1>
        <p class="mt-0.5 text-[13px] text-[#b8cbeb]">
          Keyword, phrase, and regex filtering for Facebook Web
        </p>
      </div>
    </div>

    <div class="font-mono text-[12.5px] tabular-nums text-[#b8cbeb]">
      <span><strong class="font-semibold text-white">{counts.all}</strong> / {MAX_RULES} rules</span>
      <span aria-hidden="true" class="mx-2 text-[#6e8bc2]">&middot;</span>
      <span><strong class="font-semibold text-white">{counts.regex}</strong> / {MAX_REGEX_RULES} regex</span>
    </div>
  </header>

  <nav aria-label="Settings sections" class="border-b border-[#355187] px-5 sm:px-8">
    <div role="tablist" class="-mb-px flex flex-wrap gap-6">
      <button
        bind:this={rulesTabEl}
        id="tab-rules"
        type="button"
        role="tab"
        aria-selected={activeTab === 'rules'}
        aria-controls="panel-rules"
        tabindex={activeTab === 'rules' ? 0 : -1}
        onclick={() => switchTab('rules')}
        onkeydown={handleTabKeydown}
        class="lbh-tab min-h-[42px] cursor-pointer bg-transparent px-0 py-3 text-[13.5px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Mute Rules ({counts.all})
      </button>
      <button
        bind:this={displayTabEl}
        id="tab-display"
        type="button"
        role="tab"
        aria-selected={activeTab === 'display'}
        aria-controls="panel-display"
        tabindex={activeTab === 'display' ? 0 : -1}
        onclick={() => switchTab('display')}
        onkeydown={handleTabKeydown}
        class="lbh-tab min-h-[42px] cursor-pointer bg-transparent px-0 py-3 text-[13.5px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Display &amp; Behavior
      </button>
      <button
        bind:this={backupTabEl}
        id="tab-backup"
        type="button"
        role="tab"
        aria-selected={activeTab === 'backup'}
        aria-controls="panel-backup"
        tabindex={activeTab === 'backup' ? 0 : -1}
        onclick={() => switchTab('backup')}
        onkeydown={handleTabKeydown}
        class="lbh-tab min-h-[42px] cursor-pointer bg-transparent px-0 py-3 text-[13.5px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Backup &amp; Restore
      </button>
    </div>
  </nav>

  <main class="flex flex-1 flex-col gap-6 px-5 py-6 sm:px-8">
    {#if notice !== null}
      <div
        role={notice.tone === 'error' ? 'alert' : 'status'}
        aria-live={notice.tone === 'error' ? 'assertive' : 'polite'}
        class="flex items-center justify-between gap-4 rounded-[4px] px-4 py-3 text-[13px] {notice.tone ===
        'error'
          ? 'border border-[#d97777] bg-[#4a1a2c] text-[#ffb4b4]'
          : 'bg-[#162c58] text-white'}"
      >
        <span class="wrap-anywhere">{notice.message}</span>
        <button
          type="button"
          aria-label="Dismiss notification"
          onclick={() => {
            notice = null;
          }}
          class="inline-flex min-h-[28px] shrink-0 cursor-pointer items-center border-0 bg-transparent px-0 py-1 text-[12.5px] leading-none text-[#dce8ff] underline decoration-[#7b99d1] underline-offset-4 transition-colors duration-150 hover:text-white hover:decoration-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Dismiss
        </button>
      </div>
    {/if}

    {#if isLoading}
      <div
        aria-busy="true"
        class="rounded-[4px] bg-[#162c58] px-4 py-6 text-[13px] text-[#b8cbeb]"
      >
        Loading saved rules and settings...
      </div>
    {:else if activeTab === 'rules'}
      <div id="panel-rules" role="tabpanel" aria-labelledby="tab-rules" class="flex flex-col gap-5">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 class="m-0 text-[12px] font-bold uppercase tracking-[0.08em] text-white">
              Mute Rules
            </h2>
            <p class="mt-1 text-[13px] text-[#b8cbeb]">
              Hide Facebook posts matching any active keyword, phrase, or regex pattern.
            </p>
          </div>

          {#if !editorOpen}
            <button
              bind:this={addRuleBtnEl}
              type="button"
              onclick={openAddEditor}
              class="min-h-[36px] shrink-0 cursor-pointer rounded-[4px] border-0 bg-white px-4 py-2 text-[13px] font-semibold text-[#162c58] transition-colors duration-150 hover:bg-[#e8f0ff] active:bg-[#d6e4ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Add rule
            </button>
          {/if}
        </div>

        {#if editorOpen}
          {#key editingRule?.id ?? 'new'}
            <RuleEditor
              {rules}
              {editingRule}
              {now}
              onSave={handleSaveRule}
              onCancel={() => void closeEditor(true)}
            />
          {/key}
        {/if}

        <RuleList
          {rules}
          {now}
          {editingRuleId}
          onStartAdd={openAddEditor}
          onEdit={openEditEditor}
          onToggle={handleToggleRule}
          onDelete={handleDeleteRule}
          onClearExpired={handleClearExpired}
        />
      </div>
    {:else if activeTab === 'display'}
      <div id="panel-display" role="tabpanel" aria-labelledby="tab-display">
        <DisplaySettings
          {settings}
          isSaving={isSavingSettings}
          onToggleGlobal={handleToggleGlobal}
          onChangeHideMode={handleChangeHideMode}
        />
      </div>
    {:else}
      <div id="panel-backup" role="tabpanel" aria-labelledby="tab-backup">
        <BackupRestore
          currentRuleCount={counts.all}
          currentHideMode={settings.hideMode}
          onNotify={handleBackupNotify}
          onImportComplete={handleBackupImportComplete}
        />
      </div>
    {/if}
  </main>
</div>
