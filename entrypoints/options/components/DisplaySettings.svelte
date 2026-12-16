<script lang="ts">
  import type { ExtensionSettings, HideMode } from '../../../lib/types';

  interface Props {
    settings: ExtensionSettings;
    isSaving: boolean;
    onToggleGlobal: (nextEnabled: boolean) => Promise<void>;
    onChangeHideMode: (mode: HideMode) => Promise<void>;
  }

  let { settings, isSaving, onToggleGlobal, onChangeHideMode }: Props = $props();
</script>

<div class="flex flex-col gap-6">
  <section aria-labelledby="lbh-master-heading" class="flex flex-col gap-2">
    <h2 id="lbh-master-heading" class="text-[14px] font-bold text-[#0b1636]">
      Extension filtering
    </h2>
    <div
      class="flex items-center justify-between gap-4 border border-[#000c2d] px-4 py-3.5 transition-colors duration-150 {settings.globalEnabled
        ? 'bg-[#eaf6ec]'
        : 'bg-[#f5f7fc]'}"
    >
      <div>
        <div class="text-[13px] font-bold text-[#0b1636]">
          {settings.globalEnabled ? 'Filtering active' : 'Filtering paused'}
        </div>
        <p class="mt-0.5 text-[12px] text-[#3b4a6b]">
          Pause filtering temporarily without deleting any saved rules. Turning it off restores
          hidden posts immediately on open Facebook tabs.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={settings.globalEnabled}
        aria-label="Toggle Larpbook Hider filtering"
        disabled={isSaving}
        onclick={() => onToggleGlobal(!settings.globalEnabled)}
        class="inline-flex min-h-[28px] shrink-0 cursor-pointer items-center gap-2 border-0 bg-transparent py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00309a] disabled:cursor-wait disabled:opacity-60"
      >
        <span class="text-[11px] font-bold uppercase text-[#0b1636]" aria-hidden="true">
          {settings.globalEnabled ? 'On' : 'Off'}
        </span>
        <span class="lbh-switch" data-checked={settings.globalEnabled ? 'true' : 'false'}>
          <span class="lbh-switch-thumb"></span>
        </span>
      </button>
    </div>
  </section>

  <fieldset class="m-0 border-0 p-0">
    <legend class="text-[14px] font-bold text-[#0b1636]">Feed hide mode</legend>
    <p class="mt-1 text-[12px] text-[#3b4a6b]">
      Choose how matching posts are hidden on Home Feed, Groups, and Search pages. Changes apply
      live without reloading Facebook.
    </p>

    <div class="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
      <label
        class="flex cursor-pointer flex-col gap-3 border p-4 transition-colors duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#00309a] {settings.hideMode ===
        'hide'
          ? 'border-2 border-[#26873e] bg-[#eaf6ec]'
          : 'border-[#000c2d]/45 bg-[#f5f7fc] hover:bg-[#eaeffb]'}"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <input
              type="radio"
              name="lbh-hide-mode"
              value="hide"
              checked={settings.hideMode === 'hide'}
              disabled={isSaving}
              onchange={() => onChangeHideMode('hide')}
              class="h-4 w-4 cursor-pointer accent-[#26873e]"
            />
            <span class="text-[13px] font-bold text-[#0b1636]">Complete Hide</span>
          </div>
          <span
            class="border border-[#000c2d]/30 bg-white px-1.5 py-0.5 text-[10.5px] font-bold uppercase text-[#0b1636]"
          >
            Default
          </span>
        </div>

        <svg
          aria-hidden="true"
          viewBox="0 0 220 92"
          fill="none"
          class="w-full border border-[#000c2d]/25 bg-white"
        >
          <rect x="14" y="10" width="192" height="30" fill="#eef2ff" stroke="#000c2d" stroke-opacity="0.25" />
          <rect x="24" y="18" width="76" height="5" fill="#3b4a6b" />
          <rect x="24" y="28" width="140" height="4" fill="#94a3b8" />
          <line x1="14" y1="46" x2="206" y2="46" stroke="#26873e" stroke-width="1.5" stroke-dasharray="4 3" />
          <rect x="14" y="52" width="192" height="30" fill="#eef2ff" stroke="#000c2d" stroke-opacity="0.25" />
          <rect x="24" y="60" width="90" height="5" fill="#3b4a6b" />
          <rect x="24" y="70" width="128" height="4" fill="#94a3b8" />
        </svg>

        <p class="m-0 text-[12px] leading-snug text-[#3b4a6b]">
          Removes matching feed posts completely from view so your feed stays uninterrupted.
        </p>
      </label>

      <label
        class="flex cursor-pointer flex-col gap-3 border p-4 transition-colors duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#00309a] {settings.hideMode ===
        'placeholder'
          ? 'border-2 border-[#26873e] bg-[#eaf6ec]'
          : 'border-[#000c2d]/45 bg-[#f5f7fc] hover:bg-[#eaeffb]'}"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <input
              type="radio"
              name="lbh-hide-mode"
              value="placeholder"
              checked={settings.hideMode === 'placeholder'}
              disabled={isSaving}
              onchange={() => onChangeHideMode('placeholder')}
              class="h-4 w-4 cursor-pointer accent-[#26873e]"
            />
            <span class="text-[13px] font-bold text-[#0b1636]">Placeholder Banner</span>
          </div>
          {#if settings.hideMode === 'placeholder'}
            <span
              class="border border-[#166534] bg-white px-1.5 py-0.5 text-[10.5px] font-bold uppercase text-[#14532d]"
            >
              Active
            </span>
          {/if}
        </div>

        <svg
          aria-hidden="true"
          viewBox="0 0 220 92"
          fill="none"
          class="w-full border border-[#000c2d]/25 bg-white"
        >
          <rect x="14" y="8" width="192" height="22" fill="#eef2ff" stroke="#000c2d" stroke-opacity="0.25" />
          <rect x="24" y="16" width="92" height="5" fill="#3b4a6b" />
          <rect x="14" y="36" width="192" height="20" fill="#fffeda" stroke="#856b00" />
          <rect x="22" y="44" width="118" height="4" fill="#5c4a00" />
          <rect x="166" y="40" width="32" height="12" fill="#25348c" />
          <rect x="174" y="45" width="16" height="2.5" fill="#ffffff" />
          <rect x="14" y="62" width="192" height="22" fill="#eef2ff" stroke="#000c2d" stroke-opacity="0.25" />
          <rect x="24" y="70" width="84" height="5" fill="#3b4a6b" />
        </svg>

        <p class="m-0 text-[12px] leading-snug text-[#3b4a6b]">
          Replaces matching feed posts with a compact banner showing the matched rule and a Show
          button.
        </p>
      </label>
    </div>

    <div class="mt-4 border border-[#e8e146] bg-[#fffeda] px-3.5 py-2.5 text-[12px] text-[#1a1600]">
      Direct post links and tagged post modals always display a safe overlay card with a See anyway
      button.
    </div>
  </fieldset>
</div>
