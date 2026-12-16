<script lang="ts">
  import {
    buildBackupFilename,
    formatHideModeLabel,
    formatImportSummary,
    validateSelectedFileSize,
  } from '../../../lib/options-backup';
  import {
    exportBackupJson,
    type ImportMode,
    importBackupJson,
    parseAndValidateImport,
  } from '../../../lib/storage';
  import {
    CURRENT_EXPORT_SCHEMA_VERSION,
    type ExportPayload,
    type HideMode,
    MAX_REGEX_RULES,
    MAX_RULES,
  } from '../../../lib/types';

  interface Props {
    currentRuleCount: number;
    currentHideMode: HideMode;
    onNotify: (tone: 'success' | 'error', message: string) => void;
    onImportComplete: () => void;
  }

  interface PendingBackup {
    readonly filename: string;
    readonly rawJson: string;
    readonly payload: ExportPayload;
    readonly regexCount: number;
  }

  let { currentRuleCount, currentHideMode, onNotify, onImportComplete }: Props = $props();

  let importMode = $state<ImportMode>('merge');
  let pendingBackup = $state<PendingBackup | null>(null);
  let fileError = $state<string | null>(null);
  let confirmingReplace = $state(false);
  let isExporting = $state(false);
  let isImporting = $state(false);
  let fileInputEl = $state<HTMLInputElement | null>(null);
  let cancelConfirmBtn = $state<HTMLButtonElement | null>(null);

  $effect(() => {
    if (confirmingReplace) {
      cancelConfirmBtn?.focus();
    }
  });

  async function handleExport() {
    if (isExporting) {
      return;
    }
    isExporting = true;
    try {
      const now = Date.now();
      const json = await exportBackupJson(now);
      const filename = buildBackupFilename(now);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 0);
      const ruleLabel = currentRuleCount === 1 ? '1 rule' : `${currentRuleCount} rules`;
      onNotify('success', `Exported ${ruleLabel} to ${filename}.`);
    } catch {
      onNotify('error', 'Could not export backup file.');
    } finally {
      isExporting = false;
    }
  }

  async function handleFileChange(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    confirmingReplace = false;
    fileError = null;
    pendingBackup = null;

    if (!file) {
      return;
    }

    const sizeError = validateSelectedFileSize(file.size);
    if (sizeError) {
      fileError = sizeError;
      input.value = '';
      return;
    }

    try {
      const rawJson = await file.text();
      const parsed = parseAndValidateImport(rawJson);
      if (!parsed.ok) {
        fileError = parsed.message;
        input.value = '';
        return;
      }

      const regexCount = parsed.payload.rules.filter((rule) => rule.isRegex).length;
      pendingBackup = {
        filename: file.name,
        rawJson,
        payload: parsed.payload,
        regexCount,
      };
    } catch {
      fileError = 'Could not read the selected file.';
      input.value = '';
    }
  }

  function clearSelectedFile() {
    pendingBackup = null;
    fileError = null;
    confirmingReplace = false;
    if (fileInputEl) {
      fileInputEl.value = '';
    }
  }

  async function executeImport(mode: ImportMode) {
    if (!pendingBackup || isImporting) {
      return;
    }
    isImporting = true;
    fileError = null;
    try {
      const result = await importBackupJson(pendingBackup.rawJson, mode);
      if (!result.ok) {
        fileError = result.message;
        confirmingReplace = false;
        return;
      }
      const message = formatImportSummary(result, mode);
      clearSelectedFile();
      onImportComplete();
      onNotify('success', message);
    } catch {
      fileError = 'Could not import backup file.';
    } finally {
      isImporting = false;
    }
  }

  function handleImportAction() {
    if (!pendingBackup || isImporting) {
      return;
    }
    if (importMode === 'replace') {
      confirmingReplace = true;
      return;
    }
    void executeImport('merge');
  }

  function handleConfirmKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && confirmingReplace) {
      event.preventDefault();
      confirmingReplace = false;
    }
  }
</script>

<svelte:window onkeydown={handleConfirmKeydown} />

<div class="flex flex-col gap-7">
  <section aria-labelledby="lbh-export-heading" class="flex flex-col gap-3">
    <h2
      id="lbh-export-heading"
      class="m-0 text-[12px] font-bold uppercase tracking-[0.08em] text-white"
    >
      Export JSON backup
    </h2>
    <div
      class="flex flex-col gap-4 rounded-[4px] bg-[#162c58] p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <p class="m-0 text-[13px] leading-relaxed text-[#b8cbeb]">
        Download all {currentRuleCount === 1 ? '1 saved rule' : `${currentRuleCount} saved rules`}
        and your current feed hide mode (<span class="text-white"
          >{formatHideModeLabel(currentHideMode)}</span
        >) as a versioned schema <span class="font-mono text-white">v{CURRENT_EXPORT_SCHEMA_VERSION}</span>
        JSON file.
      </p>
      <button
        type="button"
        disabled={isExporting}
        onclick={handleExport}
        class="min-h-[36px] shrink-0 cursor-pointer rounded-[4px] border-0 bg-white px-4 py-2 text-[13px] font-semibold text-[#162c58] transition-colors duration-150 hover:bg-[#e8f0ff] active:bg-[#d6e4ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isExporting ? 'Exporting...' : 'Export JSON'}
      </button>
    </div>
  </section>

  <section aria-labelledby="lbh-import-heading" class="flex flex-col gap-3">
    <div>
      <h2
        id="lbh-import-heading"
        class="m-0 text-[12px] font-bold uppercase tracking-[0.08em] text-white"
      >
        Import JSON backup
      </h2>
      <p class="mt-1 text-[13px] text-[#b8cbeb]">
        Files are validated atomically (max 1 MB, schema v{CURRENT_EXPORT_SCHEMA_VERSION}, up to
        {MAX_RULES} rules and {MAX_REGEX_RULES} regex rules) before any data changes.
      </p>
    </div>

    <div class="flex flex-col gap-4 rounded-[4px] bg-[#162c58] p-5">
      <div class="flex flex-col gap-1.5">
        <label for="lbh-import-file" class="text-[12.5px] font-semibold text-white">
          Backup file (.json)
        </label>
        <input
          bind:this={fileInputEl}
          id="lbh-import-file"
          type="file"
          accept=".json,application/json"
          disabled={isImporting}
          onchange={handleFileChange}
          aria-describedby="lbh-import-file-feedback"
          class="block w-full cursor-pointer rounded-[4px] border border-[#4a68a2] bg-[#102246] p-2 text-[12.5px] text-[#dce8ff] file:mr-3 file:cursor-pointer file:rounded-[3px] file:border-0 file:bg-white file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-[#162c58] hover:file:bg-[#e8f0ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
        />
        {#if fileError}
          <p
            id="lbh-import-file-feedback"
            role="alert"
            class="rounded-[4px] border border-[#d97777] bg-[#4a1a2c] px-3 py-2 text-[12.5px] font-medium text-[#ffb4b4]"
          >
            {fileError}
          </p>
        {:else}
          <p id="lbh-import-file-feedback" class="text-[12px] text-[#b8cbeb]">
            Invalid JSON, unsupported future schema versions, or unsafe regex patterns are rejected
            without modifying your saved rules.
          </p>
        {/if}
      </div>

      {#if pendingBackup}
        <div
          role="status"
          class="flex flex-wrap items-center justify-between gap-3 rounded-[4px] bg-[#123548] px-4 py-3 text-[12.5px] text-[#d1fae5]"
        >
          <div class="min-w-0">
            <div class="wrap-anywhere font-semibold text-white">
              Ready to import: <span class="font-mono">{pendingBackup.filename}</span>
            </div>
            <div class="mt-0.5 font-mono text-[11.5px] tabular-nums text-[#b6f4d8]">
              {pendingBackup.payload.rules.length === 1
                ? '1 rule'
                : `${pendingBackup.payload.rules.length} rules`}
              ({pendingBackup.regexCount} regex), schema v{pendingBackup.payload.schemaVersion}{#if pendingBackup.payload.settings},
                backup hide mode: {formatHideModeLabel(pendingBackup.payload.settings.hideMode)}{/if}
            </div>
          </div>
          <button
            type="button"
            onclick={clearSelectedFile}
            class="inline-flex min-h-[28px] shrink-0 cursor-pointer items-center border-0 bg-transparent px-0 py-1 text-[12.5px] leading-none text-[#d1fae5] underline decoration-[#6ee7b7] underline-offset-4 hover:text-white hover:decoration-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Clear file
          </button>
        </div>
      {/if}

      <fieldset class="m-0 border-0 p-0">
        <legend class="text-[12.5px] font-semibold text-white">Import mode</legend>
        <div class="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label
            class="flex cursor-pointer items-start gap-2.5 rounded-[4px] border-2 bg-[#102246] p-3.5 transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white {importMode ===
            'merge'
              ? 'border-white'
              : 'border-transparent hover:bg-[#132954]'}"
          >
            <input
              type="radio"
              name="lbh-import-mode"
              value="merge"
              checked={importMode === 'merge'}
              onchange={() => {
                importMode = 'merge';
                confirmingReplace = false;
              }}
              class="mt-[1px] h-4 w-4 shrink-0 cursor-pointer accent-white"
            />
            <span class="flex flex-col gap-0.5">
              <span class="text-[13px] font-semibold leading-[18px] text-white">
                Merge (Default)
              </span>
              <span class="text-[12px] leading-snug text-[#b8cbeb]">
                Adds non-duplicate rules and keeps your local feed hide mode.
              </span>
            </span>
          </label>

          <label
            class="flex cursor-pointer items-start gap-2.5 rounded-[4px] border-2 bg-[#102246] p-3.5 transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white {importMode ===
            'replace'
              ? 'border-[#f7d774]'
              : 'border-transparent hover:bg-[#132954]'}"
          >
            <input
              type="radio"
              name="lbh-import-mode"
              value="replace"
              checked={importMode === 'replace'}
              onchange={() => {
                importMode = 'replace';
                confirmingReplace = false;
              }}
              class="mt-[1px] h-4 w-4 shrink-0 cursor-pointer accent-[#f7d774]"
            />
            <span class="flex flex-col gap-0.5">
              <span class="text-[13px] font-semibold leading-[18px] text-white">Replace all</span>
              <span class="text-[12px] leading-snug text-[#b8cbeb]">
                Overwrites existing rules and restores the backup hide mode if present.
              </span>
            </span>
          </label>
        </div>
      </fieldset>

      {#if confirmingReplace && pendingBackup}
        <section
          aria-labelledby="lbh-replace-confirm-heading"
          class="rounded-[4px] border border-[#f7d774] bg-[#2a2b20] p-4 text-[#fff6cf]"
        >
          <h3 id="lbh-replace-confirm-heading" class="m-0 text-[13px] font-bold text-[#f7d774]">
            Confirm replacing all existing rules
          </h3>
          <p class="mt-1 text-[12.5px] leading-relaxed">
            This will overwrite your current
            {currentRuleCount === 1 ? '1 rule' : `${currentRuleCount} rules`} with
            {pendingBackup.payload.rules.length === 1
              ? '1 imported rule'
              : `${pendingBackup.payload.rules.length} imported rules`}.{#if pendingBackup.payload.settings}{' '}Feed hide mode will also be set to
              {formatHideModeLabel(pendingBackup.payload.settings.hideMode)}.{/if}
          </p>
          <div class="mt-3 flex flex-wrap items-center justify-end gap-4">
            <button
              bind:this={cancelConfirmBtn}
              type="button"
              disabled={isImporting}
              onclick={() => {
                confirmingReplace = false;
              }}
              class="inline-flex min-h-[34px] cursor-pointer items-center border-0 bg-transparent px-0 py-1 text-[13px] leading-none text-[#fff6cf] underline decoration-[#c7ab52] underline-offset-4 hover:text-white hover:decoration-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isImporting}
              onclick={() => void executeImport('replace')}
              class="min-h-[34px] cursor-pointer rounded-[4px] border-0 bg-[#b92b2b] px-4 py-1.5 text-[12.5px] font-semibold text-white transition-colors duration-150 hover:bg-[#9e2222] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isImporting ? 'Replacing...' : 'Confirm replace'}
            </button>
          </div>
        </section>
      {:else}
        <div class="flex items-center justify-end">
          <button
            type="button"
            disabled={!pendingBackup || isImporting}
            onclick={handleImportAction}
            class="min-h-[36px] cursor-pointer rounded-[4px] border-0 bg-white px-5 py-2 text-[13px] font-semibold text-[#162c58] transition-colors duration-150 hover:bg-[#e8f0ff] active:bg-[#d6e4ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            {#if isImporting}
              Importing...
            {:else if importMode === 'replace'}
              Replace rules from backup...
            {:else}
              Merge backup
            {/if}
          </button>
        </div>
      {/if}
    </div>
  </section>
</div>
