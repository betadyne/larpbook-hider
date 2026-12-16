<script lang="ts">
  import {
    countRulesByStatus,
    filterRules,
    formatExpirationLabel,
    SCOPE_LABELS,
    type StatusFilter,
  } from '../../../lib/options-rules';
  import { getRuleStatus } from '../../../lib/storage';
  import type { ActiveMuteScope, MuteRule } from '../../../lib/types';

  interface Props {
    rules: readonly MuteRule[];
    now: number;
    editingRuleId?: string;
    onStartAdd: () => void;
    onEdit: (rule: MuteRule) => void;
    onToggle: (rule: MuteRule, nextEnabled: boolean) => Promise<void>;
    onDelete: (rule: MuteRule) => Promise<void>;
    onClearExpired: () => Promise<void>;
  }

  let {
    rules,
    now,
    editingRuleId,
    onStartAdd,
    onEdit,
    onToggle,
    onDelete,
    onClearExpired,
  }: Props = $props();

  let searchQuery = $state('');
  let statusFilter = $state<StatusFilter>('all');
  let busyRuleId = $state<string | null>(null);
  let isClearingExpired = $state(false);

  const counts = $derived(countRulesByStatus(rules, now));
  const visibleRules = $derived(filterRules(rules, searchQuery, statusFilter, now));
  const hasFilters = $derived(searchQuery.trim().length > 0 || statusFilter !== 'all');

  const FILTER_ITEMS: ReadonlyArray<{ readonly id: StatusFilter; readonly label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'active', label: 'Active' },
    { id: 'disabled', label: 'Disabled' },
    { id: 'expired', label: 'Expired' },
  ];

  async function handleToggle(rule: MuteRule, nextEnabled: boolean) {
    if (busyRuleId !== null) {
      return;
    }
    busyRuleId = rule.id;
    try {
      await onToggle(rule, nextEnabled);
    } finally {
      busyRuleId = null;
    }
  }

  async function handleDelete(rule: MuteRule) {
    if (busyRuleId !== null) {
      return;
    }
    busyRuleId = rule.id;
    try {
      await onDelete(rule);
    } finally {
      busyRuleId = null;
    }
  }

  async function handleClearExpired() {
    if (isClearingExpired) {
      return;
    }
    isClearingExpired = true;
    try {
      await onClearExpired();
    } finally {
      isClearingExpired = false;
    }
  }

  function resetFilters() {
    searchQuery = '';
    statusFilter = 'all';
  }

  function activeScopesOf(rule: MuteRule): ActiveMuteScope[] {
    return rule.scopes.filter((scope): scope is ActiveMuteScope => scope !== 'comments');
  }

  function buildMetaSummary(rule: MuteRule, status: 'active' | 'disabled' | 'expired'): string {
    const parts: string[] = [];
    if (rule.isRegex) {
      parts.push('regex');
    } else if (rule.matchWholeWord) {
      parts.push('whole word');
    }
    if (rule.caseSensitive) {
      parts.push('case sensitive');
    }
    const scopesText = activeScopesOf(rule)
      .map((scope) => SCOPE_LABELS[scope])
      .join(', ');
    if (status === 'expired') {
      parts.push(scopesText);
    } else if (rule.expiresAt !== null) {
      parts.push(formatExpirationLabel(rule, now).toLowerCase());
      parts.push(scopesText);
    } else {
      parts.push(scopesText);
      parts.push('Forever');
    }
    return parts.join(' \u00b7 ');
  }
</script>

<section aria-label="Saved mute rules" class="flex flex-col gap-4">
  <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div class="w-full sm:max-w-[310px]">
      <label for="lbh-rule-search" class="sr-only">Search mute rules</label>
      <input
        id="lbh-rule-search"
        type="search"
        bind:value={searchQuery}
        placeholder="Search rules by keyword or pattern..."
        autocomplete="off"
        class="w-full rounded-[4px] border border-[#4a68a2] bg-[#162c58] px-3 py-2 text-[13px] text-white caret-white placeholder:text-[#8faad6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      />
    </div>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      <fieldset class="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 border-0 p-0">
        <legend class="sr-only">Filter rules by status</legend>
        {#each FILTER_ITEMS as item}
          {@const count = counts[item.id]}
          {@const selected = statusFilter === item.id}
          <button
            type="button"
            aria-pressed={selected}
            onclick={() => {
              statusFilter = item.id;
            }}
            class="inline-flex min-h-[28px] cursor-pointer items-center border-0 bg-transparent px-0 py-1 text-[13px] leading-none tabular-nums underline underline-offset-[6px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white {selected
              ? 'font-semibold text-white decoration-white decoration-2'
              : 'text-[#c8daf7] decoration-[#6f8ec7] hover:text-white hover:decoration-white'}"
          >
            {item.label} ({count})
          </button>
        {/each}
      </fieldset>

      {#if counts.expired > 0}
        <button
          type="button"
          disabled={isClearingExpired}
          onclick={handleClearExpired}
          class="inline-flex min-h-[28px] cursor-pointer items-center border-0 bg-transparent px-0 py-1 text-[13px] leading-none text-[#f7d774] underline decoration-[#c7ab52] underline-offset-[6px] transition-colors duration-150 hover:text-white hover:decoration-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isClearingExpired ? 'Clearing...' : 'Clear expired'}
        </button>
      {/if}
    </div>
  </div>

  {#if rules.length === 0}
    <div
      role="status"
      class="rounded-[4px] bg-[#162c58] px-6 py-9 text-center"
    >
      <p class="text-[14px] font-semibold text-white">No mute rules yet</p>
      <p class="mt-1 text-[13px] text-[#b8cbeb]">
        Add keywords, phrases, or regular expressions to hide matching Facebook posts automatically.
      </p>
      <button
        type="button"
        onclick={onStartAdd}
        class="mt-4 min-h-[36px] cursor-pointer rounded-[4px] border-0 bg-white px-4 py-2 text-[13px] font-semibold text-[#162c58] transition-colors duration-150 hover:bg-[#e8f0ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Add your first rule
      </button>
    </div>
  {:else if visibleRules.length === 0}
    <div
      role="status"
      class="rounded-[4px] bg-[#162c58] px-6 py-8 text-center"
    >
      <p class="text-[14px] font-semibold text-white">No rules match your current filter</p>
      <p class="mt-1 text-[13px] text-[#b8cbeb]">
        Try a different keyword or switch back to all rules.
      </p>
      {#if hasFilters}
        <button
          type="button"
          onclick={resetFilters}
          class="mt-3 min-h-[32px] cursor-pointer border-0 bg-transparent px-2 py-1 text-[13px] text-white underline decoration-[#7b99d1] underline-offset-4 hover:decoration-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Reset filters
        </button>
      {/if}
    </div>
  {:else}
    <ul
      class="m-0 list-none divide-y divide-[#2a457c] overflow-hidden rounded-[4px] bg-[#162c58] p-0"
    >
      {#each visibleRules as rule (rule.id)}
        {@const status = getRuleStatus(rule, now)}
        {@const isActive = status === 'active'}
        {@const isBusy = busyRuleId === rule.id}
        {@const isBeingEdited = editingRuleId === rule.id}
        <li
          class="flex flex-col gap-3 px-4 py-3.5 transition-colors duration-150 hover:bg-[#1b3568] sm:flex-row sm:items-center sm:justify-between {isBeingEdited
            ? 'bg-[#213d75]'
            : ''}"
        >
          <div class="flex min-w-0 flex-1 items-center gap-3.5">
            <button
              type="button"
              role="switch"
              aria-checked={isActive}
              aria-label={isActive
                ? `Disable rule ${rule.pattern}`
                : status === 'expired'
                  ? `Re-enable expired rule ${rule.pattern} as Forever`
                  : `Enable rule ${rule.pattern}`}
              title={status === 'expired'
                ? 'Re-enable as Forever'
                : isActive
                  ? 'Disable rule'
                  : 'Enable rule'}
              disabled={isBusy}
              onclick={() => handleToggle(rule, !isActive)}
              class="inline-flex min-h-[28px] shrink-0 cursor-pointer items-center border-0 bg-transparent py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-wait disabled:opacity-60"
            >
              <span class="lbh-switch" data-checked={isActive ? 'true' : 'false'}>
                <span class="lbh-switch-thumb"></span>
              </span>
            </button>

            <div class="min-w-0 flex-1">
              <div
                class="wrap-anywhere text-[14px] leading-snug {rule.isRegex ? 'font-mono ' : ''}{status ===
                'active'
                  ? rule.isRegex
                    ? 'font-medium text-[#d6c8ff]'
                    : 'font-medium text-white'
                  : 'text-[#8faad6]'}"
              >
                {rule.pattern}
              </div>

              <div class="mt-1 text-[12px] leading-snug text-[#b8cbeb]">
                {#if status === 'expired'}
                  <span class="font-medium text-[#f7d774]">expired</span>
                  <span aria-hidden="true"> &middot; </span>
                {:else if status === 'disabled'}
                  <span class="text-[#8faad6]">disabled</span>
                  <span aria-hidden="true"> &middot; </span>
                {/if}
                <span>{buildMetaSummary(rule, status)}</span>
              </div>
            </div>
          </div>

          <div class="flex shrink-0 items-center gap-4 self-end sm:self-center">
            <button
              type="button"
              disabled={isBusy}
              onclick={() => onEdit(rule)}
              class="inline-flex min-h-[28px] cursor-pointer items-center border-0 bg-transparent px-0 py-1 text-[13px] leading-none text-[#dce8ff] underline decoration-[#7b99d1] underline-offset-4 transition-colors duration-150 hover:text-white hover:decoration-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Edit
            </button>
            <button
              type="button"
              disabled={isBusy}
              onclick={() => handleDelete(rule)}
              class="inline-flex min-h-[28px] cursor-pointer items-center border-0 bg-transparent px-0 py-1 text-[13px] leading-none text-[#dce8ff] underline decoration-[#7b99d1] underline-offset-4 transition-colors duration-150 hover:text-[#ffb4b4] hover:decoration-[#ffb4b4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Delete
            </button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>
