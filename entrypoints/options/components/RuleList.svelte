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
</script>

<section aria-label="Saved mute rules" class="flex flex-col gap-3">
  <div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
    <div class="relative flex-1">
      <label for="lbh-rule-search" class="sr-only">Search mute rules</label>
      <input
        id="lbh-rule-search"
        type="search"
        bind:value={searchQuery}
        placeholder="Search rules by keyword or pattern..."
        autocomplete="off"
        class="w-full rounded-none border border-[#000c2d] bg-white px-3 py-2 text-[12.5px] text-[#0b1636] caret-[#00309a] placeholder:text-[#5b6987] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#00309a]"
      />
    </div>

    {#if counts.expired > 0}
      <button
        type="button"
        disabled={isClearingExpired}
        onclick={handleClearExpired}
        class="shrink-0 cursor-pointer rounded-none border border-[#991b1b] bg-white px-3 py-2 text-[12px] font-bold text-[#991b1b] transition-colors duration-150 hover:bg-[#991b1b] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isClearingExpired ? 'Clearing...' : `Clear expired (${counts.expired})`}
      </button>
    {/if}
  </div>

  <fieldset class="m-0 flex flex-wrap gap-1.5 border-0 p-0">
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
        class="cursor-pointer rounded-none border px-3 py-1.5 text-[12px] font-bold tabular-nums transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a] {selected
          ? 'border-[#000c2d] bg-[#25348c] text-white'
          : 'border-[#000c2d]/45 bg-[#eef2ff] text-[#0b1636] hover:bg-[#dce4ff]'}"
      >
        {item.label} ({count})
      </button>
    {/each}
  </fieldset>

  {#if rules.length === 0}
    <div
      role="status"
      class="border border-[#000c2d]/30 bg-[#f5f7fc] px-5 py-8 text-center"
    >
      <p class="text-[13.5px] font-bold text-[#0b1636]">No mute rules yet</p>
      <p class="mt-1 text-[12px] text-[#3b4a6b]">
        Add keywords, phrases, or regular expressions to hide matching Facebook posts automatically.
      </p>
      <button
        type="button"
        onclick={onStartAdd}
        class="mt-4 cursor-pointer rounded-none border border-[#000c2d] bg-[#25348c] px-4 py-2 text-[12px] font-bold text-white transition-colors duration-150 hover:bg-[#3244a2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a]"
      >
        Add your first rule
      </button>
    </div>
  {:else if visibleRules.length === 0}
    <div
      role="status"
      class="border border-[#000c2d]/30 bg-[#f5f7fc] px-5 py-7 text-center"
    >
      <p class="text-[13px] font-bold text-[#0b1636]">No rules match your current filter</p>
      <p class="mt-1 text-[12px] text-[#3b4a6b]">
        Try a different keyword or switch back to all rules.
      </p>
      {#if hasFilters}
        <button
          type="button"
          onclick={resetFilters}
          class="mt-3 cursor-pointer rounded-none border border-[#000c2d] bg-white px-3.5 py-1.5 text-[12px] font-bold text-[#0b1636] transition-colors duration-150 hover:bg-[#eef2ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a]"
        >
          Reset filters
        </button>
      {/if}
    </div>
  {:else}
    <ul class="m-0 list-none divide-y divide-[#000c2d]/20 border border-[#000c2d] p-0">
      {#each visibleRules as rule (rule.id)}
        {@const status = getRuleStatus(rule, now)}
        {@const isActive = status === 'active'}
        {@const isBusy = busyRuleId === rule.id}
        {@const isBeingEdited = editingRuleId === rule.id}
        <li
          class="flex flex-col gap-3 px-4 py-3.5 transition-colors duration-150 sm:flex-row sm:items-start sm:justify-between {status ===
          'active'
            ? 'bg-[#eaf6ec] hover:bg-[#dff1e2]'
            : status === 'expired'
              ? 'bg-[#fffeda] hover:bg-[#fcf8be]'
              : 'bg-[#f5f7fc] hover:bg-[#eaeffb]'} {isBeingEdited
            ? 'outline-2 outline-offset-[-2px] outline-[#25348c]'
            : ''}"
        >
          <div class="flex min-w-0 flex-1 items-start gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={isActive}
              aria-label={isActive
                ? `Disable rule ${rule.pattern}`
                : status === 'expired'
                  ? `Re-enable expired rule ${rule.pattern} as Forever`
                  : `Enable rule ${rule.pattern}`}
              title={status === 'expired' ? 'Re-enable as Forever' : isActive ? 'Disable rule' : 'Enable rule'}
              disabled={isBusy}
              onclick={() => handleToggle(rule, !isActive)}
              class="inline-flex min-h-[28px] shrink-0 cursor-pointer items-center border-0 bg-transparent py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a] disabled:cursor-wait disabled:opacity-60"
            >
              <span class="lbh-switch" data-checked={isActive ? 'true' : 'false'}>
                <span class="lbh-switch-thumb"></span>
              </span>
            </button>

            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span
                  class="wrap-anywhere text-[13px] font-bold leading-snug text-[#0b1636] {rule.isRegex
                    ? 'font-mono'
                    : ''}"
                >
                  {rule.pattern}
                </span>
                <span
                  class="inline-block border px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide {status ===
                  'active'
                    ? 'border-[#166534] bg-white text-[#14532d]'
                    : status === 'expired'
                      ? 'border-[#856b00] bg-white text-[#5c4a00]'
                      : 'border-[#3b4a6b] bg-white text-[#1e3a8a]'}"
                >
                  {status}
                </span>
              </div>

              <div class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#3b4a6b]">
                <span>{activeScopesOf(rule).map((scope) => SCOPE_LABELS[scope]).join(', ')}</span>
                <span aria-hidden="true">|</span>
                <span>{formatExpirationLabel(rule, now)}</span>
                {#if rule.isRegex}
                  <span class="border border-[#000c2d]/30 bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-[#0b1636]">
                    Regex
                  </span>
                {:else if rule.matchWholeWord}
                  <span class="border border-[#000c2d]/30 bg-white px-1.5 py-0.5 text-[10.5px] text-[#0b1636]">
                    Whole word
                  </span>
                {/if}
                {#if rule.caseSensitive}
                  <span class="border border-[#000c2d]/30 bg-white px-1.5 py-0.5 text-[10.5px] text-[#0b1636]">
                    Case sensitive
                  </span>
                {/if}
              </div>
            </div>
          </div>

          <div class="flex shrink-0 items-center gap-1.5 self-end sm:self-start">
            <button
              type="button"
              disabled={isBusy}
              onclick={() => onEdit(rule)}
              class="min-h-[28px] cursor-pointer rounded-none border border-[#000c2d] bg-white px-2.5 py-1 text-[11.5px] font-bold text-[#0b1636] transition-colors duration-150 hover:bg-[#eef2ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Edit
            </button>
            <button
              type="button"
              disabled={isBusy}
              onclick={() => handleDelete(rule)}
              class="min-h-[28px] cursor-pointer rounded-none border border-[#991b1b] bg-white px-2.5 py-1 text-[11.5px] font-bold text-[#991b1b] transition-colors duration-150 hover:bg-[#991b1b] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Delete
            </button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>
