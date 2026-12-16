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
  class="rounded-[4px] bg-[#162c58] p-4 sm:p-5"
>
  <div class="flex items-center justify-between gap-3 border-b border-[#2a457c] pb-3">
    <h2
      id="lbh-editor-heading"
      class="m-0 text-[12px] font-bold uppercase tracking-[0.08em] text-white"
    >
      {editingRule ? 'Edit mute rule' : 'Add mute rule'}
    </h2>
    <button
      type="button"
      onclick={onCancel}
      class="inline-flex min-h-[28px] cursor-pointer items-center border-0 bg-transparent px-0 py-1 text-[12.5px] leading-none text-[#dce8ff] underline decoration-[#7b99d1] underline-offset-4 transition-colors duration-150 hover:text-white hover:decoration-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    >
      Close
    </button>
  </div>

  <form onsubmit={handleSubmit} novalidate class="mt-4 flex flex-col gap-4">
    <div class="flex flex-col gap-1.5">
      <div class="flex items-baseline justify-between gap-2">
        <label for="lbh-rule-pattern" class="text-[12.5px] font-semibold text-white">
          {isRegex ? 'Regular expression pattern' : 'Keyword or phrase'}
        </label>
        <span
          class="font-mono text-[11.5px] tabular-nums {live.isOverLength
            ? 'font-semibold text-[#f7d774]'
            : 'text-[#b8cbeb]'}"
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
        placeholder={isRegex
          ? 'e.g. spoiler\\s+alert|ending\\s+explained'
          : 'e.g. spoiler, #politics, C++'}
        autocomplete="off"
        spellcheck="false"
        aria-invalid={showEmptyError || live.patternError !== null ? 'true' : 'false'}
        aria-describedby="lbh-pattern-feedback"
        class="w-full rounded-[4px] border border-[#4a68a2] bg-[#102246] px-3 py-2 text-[13px] text-white caret-white placeholder:text-[#8faad6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white {isRegex
          ? 'font-mono text-[#d6c8ff]'
          : ''}"
      />

      {#if showEmptyError}
        <p id="lbh-pattern-feedback" role="alert" class="text-[12px] font-medium text-[#ffb4b4]">
          Pattern cannot be empty.
        </p>
      {:else if live.patternError}
        <p id="lbh-pattern-feedback" role="alert" class="text-[12px] font-medium text-[#ffb4b4]">
          {live.patternError}
        </p>
      {:else if isRegex}
        <p id="lbh-pattern-feedback" class="text-[12px] text-[#b8cbeb]">
          Validated with JavaScript /u mode. Empty matches and unsafe backtracking are blocked.
        </p>
      {:else}
        <p id="lbh-pattern-feedback" class="text-[12px] text-[#b8cbeb]">
          Supports words, phrases, punctuation, Unicode text, and emojis.
        </p>
      {/if}
    </div>

    <div class="grid grid-cols-1 gap-5 pt-1 sm:grid-cols-2">
      <fieldset class="m-0 border-0 p-0">
        <legend class="text-[12.5px] font-semibold text-white">Where to apply</legend>
        <div class="mt-2.5 grid grid-cols-2 gap-2.5">
          {#each ACTIVE_MUTE_SCOPES as scope}
            <label
              class="flex cursor-pointer items-center gap-2 text-[12.5px] leading-none text-white select-none"
            >
              <input
                type="checkbox"
                checked={scopes.includes(scope)}
                onchange={() => toggleScope(scope)}
                class="h-4 w-4 shrink-0 cursor-pointer accent-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              />
              <span>{SCOPE_LABELS[scope]}</span>
            </label>
          {/each}
        </div>
        {#if live.scopesError}
          <p role="alert" class="mt-2 text-[12px] font-medium text-[#ffb4b4]">
            {live.scopesError}
          </p>
        {/if}
        {#if initialDraft.hasReservedCommentsScope}
          <p class="mt-2 text-[11.5px] text-[#b8cbeb]">
            Reserved comments scope on this rule will be preserved.
          </p>
        {/if}
      </fieldset>

      <fieldset class="m-0 flex flex-col gap-2 border-0 p-0">
        <legend class="text-[12.5px] font-semibold text-white">Mute duration</legend>
        <div class="mt-2.5 flex flex-col gap-1.5">
          <label for="lbh-rule-duration" class="sr-only">Mute duration</label>
          <select
            id="lbh-rule-duration"
            bind:value={duration}
            onchange={() => {
              submitError = null;
            }}
            class="w-full cursor-pointer rounded-[4px] border border-[#4a68a2] bg-[#102246] px-2.5 py-2 text-[12.5px] text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {#if showKeepOption && editingRule}
              <option value="keep" class="bg-[#102246] text-white">
                {editingWasExpired
                  ? 'Keep expired'
                  : `Keep current expiration (${formatExpirationLabel(editingRule, now)})`}
              </option>
            {/if}
            {#each DURATION_PRESETS as preset}
              <option value={preset} class="bg-[#102246] text-white">
                {DURATION_PRESET_LABELS[preset]}
              </option>
            {/each}
          </select>
        </div>
        <p class="text-[11.5px] leading-snug text-[#b8cbeb]">
          {#if editingWasExpired && duration !== 'keep'}
            Picking a new duration re-enables this expired rule immediately.
          {:else}
            Expired rules stop matching immediately and stay listed under Expired.
          {/if}
        </p>
      </fieldset>
    </div>

    <fieldset class="m-0 border-0 border-t border-[#2a457c] pt-4">
      <legend class="text-[12.5px] font-semibold text-white">Matching options</legend>
      <div class="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label
          class="flex items-start gap-2.5 text-[12.5px] select-none {isRegex
            ? 'cursor-not-allowed text-[#8faad6]'
            : 'cursor-pointer text-white'}"
        >
          <input
            type="checkbox"
            checked={isRegex ? false : matchWholeWord}
            disabled={isRegex}
            onchange={(event) => {
              matchWholeWord = event.currentTarget.checked;
              submitError = null;
            }}
            class="mt-[1px] h-4 w-4 shrink-0 accent-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed"
          />
          <span class="flex flex-col gap-0.5">
            <span class="font-semibold leading-[18px]">Whole word</span>
            <span class="text-[11.5px] leading-snug text-[#b8cbeb]">
              {isRegex ? 'Plain text only (disabled in regex)' : 'Match full words only'}
            </span>
          </span>
        </label>

        <label class="flex cursor-pointer items-start gap-2.5 text-[12.5px] text-white select-none">
          <input
            type="checkbox"
            bind:checked={caseSensitive}
            onchange={() => {
              submitError = null;
            }}
            class="mt-[1px] h-4 w-4 shrink-0 cursor-pointer accent-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          />
          <span class="flex flex-col gap-0.5">
            <span class="font-semibold leading-[18px]">Case sensitive</span>
            <span class="text-[11.5px] leading-snug text-[#b8cbeb]">
              Distinguish uppercase and lowercase
            </span>
          </span>
        </label>

        <label class="flex cursor-pointer items-start gap-2.5 text-[12.5px] text-white select-none">
          <input
            type="checkbox"
            bind:checked={isRegex}
            onchange={() => {
              submitError = null;
            }}
            class="mt-[1px] h-4 w-4 shrink-0 cursor-pointer accent-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          />
          <span class="flex flex-col gap-0.5">
            <span class="font-semibold leading-[18px]">Regex mode</span>
            <span class="font-mono text-[11.5px] leading-snug tabular-nums text-[#b8cbeb]">
              {regexCount} / {MAX_REGEX_RULES} regex rules used
            </span>
          </span>
        </label>
      </div>
    </fieldset>

    {#if live.duplicateError || live.capacityError || submitError}
      <div
        role="alert"
        class="rounded-[4px] border border-[#d97777] bg-[#4a1a2c] px-3.5 py-2.5 text-[12.5px] font-medium text-[#ffb4b4]"
      >
        {submitError ?? live.duplicateError ?? live.capacityError}
      </div>
    {/if}

    <div class="flex flex-wrap items-center justify-end gap-4 pt-1">
      <button
        type="button"
        onclick={onCancel}
        class="inline-flex min-h-[34px] cursor-pointer items-center border-0 bg-transparent px-0 py-1 text-[13px] leading-none text-[#dce8ff] underline decoration-[#7b99d1] underline-offset-4 transition-colors duration-150 hover:text-white hover:decoration-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={isSubmitting}
        class="min-h-[36px] cursor-pointer rounded-[4px] border-0 bg-white px-5 py-2 text-[13px] font-semibold text-[#162c58] transition-colors duration-150 hover:bg-[#e8f0ff] active:bg-[#d6e4ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? 'Saving...' : editingRule ? 'Save changes' : 'Add rule'}
      </button>
    </div>
  </form>
</section>
