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
  <header
    class="flex flex-wrap items-center justify-between gap-4 bg-[#2c45c1] px-5 py-4 text-white sm:px-6"
  >
    <div class="flex items-center gap-3.5">
      <img src="/icon/48.png" alt="" width="44" height="44" class="h-11 w-11 shrink-0" />
      <div>
        <h1 class="m-0 text-[20px] font-bold leading-tight text-white">Larpbook Hider</h1>
        <p class="mt-0.5 text-[12px] text-[#c8d9ff]">
          Keyword, phrase, and regex filtering for Facebook Web
        </p>
      </div>
    </div>

    <div
      class="flex items-center gap-3 border border-[#000c2d] bg-[#00165b]/45 px-3 py-2 text-[11.5px] tabular-nums text-[#e3ecff]"
    >
      <span><strong>{counts.all}</strong> / {MAX_RULES} rules</span>
      <span aria-hidden="true" class="text-[#9cb6f0]">|</span>
      <span><strong>{counts.regex}</strong> / {MAX_REGEX_RULES} regex</span>
    </div>
  </header>

  <nav aria-label="Settings sections" class="lbh-tabbar">
    <div role="tablist" class="flex flex-wrap">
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
        class="lbh-tab cursor-pointer border-0 border-r border-[#000c2d] px-5 py-3 text-[13px] font-bold focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white"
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
        class="lbh-tab cursor-pointer border-0 border-r border-[#000c2d] px-5 py-3 text-[13px] font-bold focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white"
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
        class="lbh-tab cursor-pointer border-0 border-r border-[#000c2d] px-5 py-3 text-[13px] font-bold focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white"
      >
        Backup &amp; Restore
      </button>
    </div>
  </nav>

  <main class="flex flex-1 flex-col gap-5 bg-white p-5 sm:p-6">
    {#if notice !== null}
      <div
        role={notice.tone === 'error' ? 'alert' : 'status'}
        aria-live={notice.tone === 'error' ? 'assertive' : 'polite'}
        class="flex items-center justify-between gap-3 border px-3.5 py-2.5 text-[12px] font-bold {notice.tone ===
        'error'
          ? 'border-[#991b1b] bg-[#fff1f2] text-[#991b1b]'
          : 'border-[#166534] bg-[#eaf6ec] text-[#14532d]'}"
      >
        <span class="wrap-anywhere">{notice.message}</span>
        <button
          type="button"
          aria-label="Dismiss notification"
          onclick={() => {
            notice = null;
          }}
          class="min-h-[28px] shrink-0 cursor-pointer border border-current bg-white px-2.5 py-1 text-[11px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a]"
        >
          Dismiss
        </button>
      </div>
    {/if}

    {#if isLoading}
      <div
        aria-busy="true"
        class="border border-[#000c2d]/25 bg-[#f5f7fc] px-4 py-6 text-[12.5px] text-[#3b4a6b]"
      >
        Loading saved rules and settings...
      </div>
    {:else if activeTab === 'rules'}
      <div id="panel-rules" role="tabpanel" aria-labelledby="tab-rules" class="flex flex-col gap-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="m-0 text-[15px] font-bold text-[#0b1636]">Mute Rules</h2>
            <p class="mt-0.5 text-[12px] text-[#3b4a6b]">
              Hide Facebook posts matching any active keyword, phrase, or regex pattern.
            </p>
          </div>

          {#if !editorOpen}
            <button
              bind:this={addRuleBtnEl}
              type="button"
              onclick={openAddEditor}
              class="min-h-[36px] shrink-0 cursor-pointer rounded-none border border-[#000c2d] bg-[#25348c] px-4 py-2 text-[12px] font-bold text-white transition-colors duration-150 hover:bg-[#3244a2] active:bg-[#1c2870] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a]"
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
