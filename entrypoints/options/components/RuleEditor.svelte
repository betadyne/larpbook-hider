<script lang="ts">
  import { untrack } from 'svelte';
  import {
    buildRuleDraft,
    DURATION_PRESET_LABELS,
    type DurationChoice,
    formatExpirationLabel,
    resolveDraftSubmission,
    SCOPE_LABELS,
    validateDraftLive,
  } from '../../../lib/options-rules';
  import { isRuleExpired, type RuleInput, type RuleMutationResult } from '../../../lib/storage';
  import {
    ACTIVE_MUTE_SCOPES,
    type ActiveMuteScope,
    type DurationPreset,
    MAX_PATTERN_CODE_POINTS,
    MAX_REGEX_RULES,
    type MuteRule,
  } from '../../../lib/types';

  interface Props {
    rules: readonly MuteRule[];
    editingRule?: MuteRule;
    now: number;
    onSave: (input: RuleInput, editingId?: string) => Promise<RuleMutationResult>;
    onCancel: () => void;
  }

  let { rules, editingRule, now, onSave, onCancel }: Props = $props();

  const initialDraft = untrack(() => buildRuleDraft(editingRule, now));
  let pattern = $state(initialDraft.pattern);
  let isRegex = $state(initialDraft.isRegex);
  let matchWholeWord = $state(initialDraft.matchWholeWord);
  let caseSensitive = $state(initialDraft.caseSensitive);
  let scopes = $state<ActiveMuteScope[]>([...initialDraft.scopes]);
  let duration = $state<DurationChoice>(initialDraft.duration);
  let submitError = $state<string | null>(null);
  let showEmptyError = $state(false);
  let isSubmitting = $state(false);
  let patternInputEl = $state<HTMLInputElement | null>(null);

  const DURATION_PRESETS: readonly DurationPreset[] = ['forever', '24h', '7d', '30d'];

  const currentDraft = $derived({
    pattern,
    isRegex,
    matchWholeWord: isRegex ? false : matchWholeWord,
    caseSensitive,
    scopes,
    duration,
    hasReservedCommentsScope: initialDraft.hasReservedCommentsScope,
  });

  const live = $derived(validateDraftLive(currentDraft, rules, editingRule?.id, now));
  const regexCount = $derived(rules.filter((rule) => rule.isRegex).length);
  const showKeepOption = $derived(editingRule !== undefined && editingRule.expiresAt !== null);
  const editingWasExpired = $derived(
    editingRule !== undefined ? isRuleExpired(editingRule, now) : false,
  );

  $effect(() => {
    patternInputEl?.focus();
  });

  function toggleScope(scope: ActiveMuteScope) {
    submitError = null;
    if (scopes.includes(scope)) {
      scopes = scopes.filter((item) => item !== scope);
    } else {
      scopes = ACTIVE_MUTE_SCOPES.filter((item) => item === scope || scopes.includes(item));
    }
  }

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    submitError = null;
    if (pattern.trim().length === 0) {
      showEmptyError = true;
      patternInputEl?.focus();
      return;
    }
    if (!live.canSubmit) {
      submitError =
        live.patternError ?? live.scopesError ?? live.duplicateError ?? live.capacityError;
      return;
    }

    isSubmitting = true;
    try {
      const input = resolveDraftSubmission(currentDraft, editingRule, Date.now());
      const result = await onSave(input, editingRule?.id);
      if (!result.ok) {
        submitError = result.message;
      }
    } catch {
      submitError = 'Could not save rule. Please try again.';
    } finally {
      isSubmitting = false;
    }
  }
  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<section
  aria-labelledby="lbh-editor-heading"
  class="border border-[#000c2d] bg-[#f5f7fc] p-4 sm:p-5"
>
  <div class="flex items-center justify-between gap-3 border-b border-[#000c2d]/20 pb-3">
    <h2 id="lbh-editor-heading" class="text-[14px] font-bold leading-snug text-[#0b1636]">
      {editingRule ? 'Edit mute rule' : 'Add mute rule'}
    </h2>
    <button
      type="button"
      onclick={onCancel}
      class="min-h-[28px] cursor-pointer rounded-none border border-[#000c2d] bg-white px-2.5 py-1 text-[11.5px] font-bold text-[#0b1636] transition-colors duration-150 hover:bg-[#eef2ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a]"
    >
      Close
    </button>
  </div>

  <form onsubmit={handleSubmit} novalidate class="mt-4 flex flex-col gap-4">
    <div class="flex flex-col gap-1.5">
      <div class="flex items-baseline justify-between gap-2">
        <label for="lbh-rule-pattern" class="text-[12px] font-bold text-[#0b1636]">
          {isRegex ? 'Regular expression pattern' : 'Keyword or phrase'}
        </label>
        <span
          class="text-[11px] tabular-nums {live.isOverLength
            ? 'font-bold text-[#991b1b]'
            : 'text-[#3b4a6b]'}"
        >
          {live.codePoints} / {MAX_PATTERN_CODE_POINTS}
        </span>
      </div>

      <input
        bind:this={patternInputEl}
        id="lbh-rule-pattern"
        type="text"
        bind:value={pattern}
        oninput={() => {
          showEmptyError = false;
          submitError = null;
        }}
        placeholder={isRegex ? 'e.g. spoiler\\s+alert|ending\\s+explained' : 'e.g. spoiler, #politics, C++'}
        autocomplete="off"
        spellcheck="false"
        aria-invalid={showEmptyError || live.patternError !== null ? 'true' : 'false'}
        aria-describedby="lbh-pattern-feedback"
        class="w-full rounded-none border border-[#000c2d] bg-white px-3 py-2 text-[13px] text-[#0b1636] caret-[#00309a] placeholder:text-[#5b6987] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#00309a] {isRegex
          ? 'font-mono'
          : ''}"
      />

      {#if showEmptyError}
        <p id="lbh-pattern-feedback" role="alert" class="text-[11.5px] font-bold text-[#991b1b]">
          Pattern cannot be empty.
        </p>
      {:else if live.patternError}
        <p id="lbh-pattern-feedback" role="alert" class="text-[11.5px] font-bold text-[#991b1b]">
          {live.patternError}
        </p>
      {:else if isRegex}
        <p id="lbh-pattern-feedback" class="text-[11px] text-[#3b4a6b]">
          Validated with JavaScript /u mode. Empty matches and unsafe backtracking are blocked.
        </p>
      {:else}
        <p id="lbh-pattern-feedback" class="text-[11px] text-[#3b4a6b]">
          Supports words, phrases, punctuation, Unicode text, and emojis.
        </p>
      {/if}
    </div>

    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <fieldset class="m-0 border border-[#000c2d]/25 bg-white p-3">
        <legend class="px-1 text-[12px] font-bold text-[#0b1636]">Where to apply</legend>
        <div class="mt-1.5 grid grid-cols-2 gap-2">
          {#each ACTIVE_MUTE_SCOPES as scope}
            <label
              class="flex cursor-pointer items-center gap-2 text-[12px] text-[#0b1636] select-none"
            >
              <input
                type="checkbox"
                checked={scopes.includes(scope)}
                onchange={() => toggleScope(scope)}
                class="h-4 w-4 cursor-pointer accent-[#25348c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a]"
              />
              <span>{SCOPE_LABELS[scope]}</span>
            </label>
          {/each}
        </div>
        {#if live.scopesError}
          <p role="alert" class="mt-2 text-[11.5px] font-bold text-[#991b1b]">
            {live.scopesError}
          </p>
        {/if}
        {#if initialDraft.hasReservedCommentsScope}
          <p class="mt-2 text-[11px] text-[#3b4a6b]">
            Reserved comments scope on this rule will be preserved.
          </p>
        {/if}
      </fieldset>

      <fieldset class="m-0 flex flex-col justify-between gap-3 border border-[#000c2d]/25 bg-white p-3">
        <legend class="px-1 text-[12px] font-bold text-[#0b1636]">Mute duration</legend>
        <div class="mt-1.5 flex flex-col gap-1.5">
          <label for="lbh-rule-duration" class="sr-only">Mute duration</label>
          <select
            id="lbh-rule-duration"
            bind:value={duration}
            onchange={() => {
              submitError = null;
            }}
            class="w-full cursor-pointer rounded-none border border-[#000c2d] bg-white px-2.5 py-2 text-[12.5px] text-[#0b1636] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#00309a]"
          >
            {#if showKeepOption && editingRule}
              <option value="keep">
                {editingWasExpired
                  ? 'Keep expired'
                  : `Keep current expiration (${formatExpirationLabel(editingRule, now)})`}
              </option>
            {/if}
            {#each DURATION_PRESETS as preset}
              <option value={preset}>{DURATION_PRESET_LABELS[preset]}</option>
            {/each}
          </select>
        </div>
        <p class="text-[11px] leading-snug text-[#3b4a6b]">
          {#if editingWasExpired && duration !== 'keep'}
            Picking a new duration re-enables this expired rule immediately.
          {:else}
            Expired rules stop matching immediately and stay listed under Expired.
          {/if}
        </p>
      </fieldset>
    </div>

    <fieldset class="m-0 border border-[#000c2d]/25 bg-white p-3">
      <legend class="px-1 text-[12px] font-bold text-[#0b1636]">Matching options</legend>
      <div class="mt-1.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label
          class="flex items-start gap-2 text-[12px] select-none {isRegex
            ? 'cursor-not-allowed text-[#5b6987]'
            : 'cursor-pointer text-[#0b1636]'}"
        >
          <input
            type="checkbox"
            checked={isRegex ? false : matchWholeWord}
            disabled={isRegex}
            onchange={(event) => {
              matchWholeWord = event.currentTarget.checked;
              submitError = null;
            }}
            class="mt-0.5 h-4 w-4 accent-[#25348c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a] disabled:cursor-not-allowed"
          />
          <span class="flex flex-col">
            <span class="font-bold">Whole word</span>
            <span class="text-[11px] text-[#3b4a6b]">
              {isRegex ? 'Plain text only (disabled in regex)' : 'Match full words only'}
            </span>
          </span>
        </label>

        <label
          class="flex cursor-pointer items-start gap-2 text-[12px] text-[#0b1636] select-none"
        >
          <input
            type="checkbox"
            bind:checked={caseSensitive}
            onchange={() => {
              submitError = null;
            }}
            class="mt-0.5 h-4 w-4 cursor-pointer accent-[#25348c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a]"
          />
          <span class="flex flex-col">
            <span class="font-bold">Case sensitive</span>
            <span class="text-[11px] text-[#3b4a6b]">Distinguish uppercase and lowercase</span>
          </span>
        </label>

        <label
          class="flex cursor-pointer items-start gap-2 text-[12px] text-[#0b1636] select-none"
        >
          <input
            type="checkbox"
            bind:checked={isRegex}
            onchange={() => {
              submitError = null;
            }}
            class="mt-0.5 h-4 w-4 cursor-pointer accent-[#25348c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a]"
          />
          <span class="flex flex-col">
            <span class="font-bold">Regex mode</span>
            <span class="text-[11px] tabular-nums text-[#3b4a6b]">
              {regexCount} / {MAX_REGEX_RULES} regex rules used
            </span>
          </span>
        </label>
      </div>
    </fieldset>

    {#if live.duplicateError || live.capacityError || submitError}
      <div
        role="alert"
        class="border border-[#991b1b] bg-[#fff1f2] px-3 py-2 text-[12px] font-bold text-[#991b1b]"
      >
        {submitError ?? live.duplicateError ?? live.capacityError}
      </div>
    {/if}

    <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
      <button
        type="button"
        onclick={onCancel}
        class="cursor-pointer rounded-none border border-[#000c2d] bg-white px-4 py-2 text-[12px] font-bold text-[#0b1636] transition-colors duration-150 hover:bg-[#eef2ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a]"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={isSubmitting}
        class="cursor-pointer rounded-none border border-[#000c2d] bg-[#25348c] px-5 py-2 text-[12px] font-bold text-white transition-colors duration-150 hover:bg-[#3244a2] active:bg-[#1c2870] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? 'Saving...' : editingRule ? 'Save changes' : 'Add rule'}
      </button>
    </div>
  </form>
</section>
