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

<div class="flex flex-col gap-6">
  <section aria-labelledby="lbh-export-heading" class="border border-[#000c2d] bg-[#f5f7fc] p-4 sm:p-5">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 id="lbh-export-heading" class="m-0 text-[14px] font-bold text-[#0b1636]">
          Export JSON backup
        </h2>
        <p class="mt-1 text-[12px] text-[#3b4a6b]">
          Download all {currentRuleCount === 1 ? '1 saved rule' : `${currentRuleCount} saved rules`}
          and your current feed hide mode ({formatHideModeLabel(currentHideMode)}) as a versioned
          schema v{CURRENT_EXPORT_SCHEMA_VERSION} JSON file.
        </p>
      </div>
      <button
        type="button"
        disabled={isExporting}
        onclick={handleExport}
        class="min-h-[36px] shrink-0 cursor-pointer rounded-none border border-[#000c2d] bg-[#25348c] px-4 py-2 text-[12px] font-bold text-white transition-colors duration-150 hover:bg-[#3244a2] active:bg-[#1c2870] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isExporting ? 'Exporting...' : 'Export JSON'}
      </button>
    </div>
  </section>

  <section aria-labelledby="lbh-import-heading" class="border border-[#000c2d] bg-white p-4 sm:p-5">
    <h2 id="lbh-import-heading" class="m-0 text-[14px] font-bold text-[#0b1636]">
      Import JSON backup
    </h2>
    <p class="mt-1 text-[12px] text-[#3b4a6b]">
      Files are validated atomically (max 1 MB, schema v{CURRENT_EXPORT_SCHEMA_VERSION}, up to
      {MAX_RULES} rules and {MAX_REGEX_RULES} regex rules) before any data changes.
    </p>

    <div class="mt-4 flex flex-col gap-4">
      <div class="flex flex-col gap-1.5">
        <label for="lbh-import-file" class="text-[12px] font-bold text-[#0b1636]">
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
          class="block w-full cursor-pointer rounded-none border border-[#000c2d] bg-[#f5f7fc] px-2.5 py-2 text-[12px] text-[#0b1636] file:mr-3 file:cursor-pointer file:rounded-none file:border file:border-[#000c2d] file:bg-[#25348c] file:px-3 file:py-1.5 file:text-[12px] file:font-bold file:text-white hover:file:bg-[#3244a2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a] disabled:cursor-not-allowed disabled:opacity-60"
        />
        {#if fileError}
          <p
            id="lbh-import-file-feedback"
            role="alert"
            class="border border-[#991b1b] bg-[#fff1f2] px-3 py-2 text-[12px] font-bold text-[#991b1b]"
          >
            {fileError}
          </p>
        {:else}
          <p id="lbh-import-file-feedback" class="text-[11px] text-[#3b4a6b]">
            Invalid JSON, unsupported future schema versions, or unsafe regex patterns are rejected
            without modifying your saved rules.
          </p>
        {/if}
      </div>

      {#if pendingBackup}
        <div
          role="status"
          class="flex flex-wrap items-center justify-between gap-3 border border-[#166534] bg-[#eaf6ec] px-3.5 py-2.5 text-[12px] text-[#14532d]"
        >
          <div class="min-w-0">
            <div class="wrap-anywhere font-bold">Ready to import: {pendingBackup.filename}</div>
            <div class="mt-0.5 text-[11.5px] tabular-nums">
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
            class="min-h-[28px] shrink-0 cursor-pointer rounded-none border border-[#166534] bg-white px-2.5 py-1 text-[11.5px] font-bold text-[#14532d] hover:bg-[#ddf0e0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a]"
          >
            Clear file
          </button>
        </div>
      {/if}

      <fieldset class="m-0 border border-[#000c2d]/25 bg-[#f5f7fc] p-3.5">
        <legend class="px-1 text-[12px] font-bold text-[#0b1636]">Import mode</legend>
        <div class="mt-1.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label
            class="flex cursor-pointer items-start gap-2.5 border p-3 transition-colors duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#00309a] {importMode ===
            'merge'
              ? 'border-[#26873e] bg-[#eaf6ec]'
              : 'border-[#000c2d]/30 bg-white hover:bg-[#eef2ff]'}"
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
              class="mt-0.5 h-4 w-4 cursor-pointer accent-[#26873e]"
            />
            <span class="flex flex-col">
              <span class="text-[12.5px] font-bold text-[#0b1636]">Merge (Default)</span>
              <span class="mt-0.5 text-[11.5px] leading-snug text-[#3b4a6b]">
                Adds non-duplicate rules and keeps your local feed hide mode.
              </span>
            </span>
          </label>

          <label
            class="flex cursor-pointer items-start gap-2.5 border p-3 transition-colors duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#00309a] {importMode ===
            'replace'
              ? 'border-[#991b1b] bg-[#fff1f2]'
              : 'border-[#000c2d]/30 bg-white hover:bg-[#eef2ff]'}"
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
              class="mt-0.5 h-4 w-4 cursor-pointer accent-[#991b1b]"
            />
            <span class="flex flex-col">
              <span class="text-[12.5px] font-bold text-[#0b1636]">Replace all</span>
              <span class="mt-0.5 text-[11.5px] leading-snug text-[#3b4a6b]">
                Overwrites existing rules and restores the backup hide mode if present.
              </span>
            </span>
          </label>
        </div>
      </fieldset>

      {#if confirmingReplace && pendingBackup}
        <section
          aria-labelledby="lbh-replace-confirm-heading"
          class="border border-[#856b00] bg-[#fffeda] p-4 text-[#1a1600]"
        >
          <h3 id="lbh-replace-confirm-heading" class="m-0 text-[13px] font-bold">
            Confirm replacing all existing rules
          </h3>
          <p class="mt-1 text-[12px] leading-snug">
            This will overwrite your current
            {currentRuleCount === 1 ? '1 rule' : `${currentRuleCount} rules`} with
            {pendingBackup.payload.rules.length === 1
              ? '1 imported rule'
              : `${pendingBackup.payload.rules.length} imported rules`}.{#if pendingBackup.payload.settings}{' '}Feed hide mode will also be set to
              {formatHideModeLabel(pendingBackup.payload.settings.hideMode)}.{/if}
          </p>
          <div class="mt-3 flex flex-wrap items-center justify-end gap-2">
            <button
              bind:this={cancelConfirmBtn}
              type="button"
              disabled={isImporting}
              onclick={() => {
                confirmingReplace = false;
              }}
              class="min-h-[34px] cursor-pointer rounded-none border border-[#000c2d] bg-white px-4 py-1.5 text-[12px] font-bold text-[#0b1636] hover:bg-[#eef2ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isImporting}
              onclick={() => void executeImport('replace')}
              class="min-h-[34px] cursor-pointer rounded-none border border-[#7f1d1d] bg-[#991b1b] px-4 py-1.5 text-[12px] font-bold text-white hover:bg-[#7f1d1d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a] disabled:cursor-not-allowed disabled:opacity-60"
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
            class="min-h-[36px] cursor-pointer rounded-none border border-[#000c2d] bg-[#25348c] px-5 py-2 text-[12px] font-bold text-white transition-colors duration-150 hover:bg-[#3244a2] active:bg-[#1c2870] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a] disabled:cursor-not-allowed disabled:opacity-50"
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
