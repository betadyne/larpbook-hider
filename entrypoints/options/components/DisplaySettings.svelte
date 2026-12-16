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

<div class="flex flex-col gap-7">
  <section aria-labelledby="lbh-master-heading" class="flex flex-col gap-3">
    <h2
      id="lbh-master-heading"
      class="m-0 text-[12px] font-bold uppercase tracking-[0.08em] text-white"
    >
      Extension filtering
    </h2>
    <div
      class="flex items-center justify-between gap-4 rounded-[4px] bg-[#162c58] px-5 py-4"
    >
      <div>
        <div class="text-[14px] font-semibold text-white">
          {settings.globalEnabled ? 'Filtering active' : 'Filtering paused'}
        </div>
        <p class="mt-1 max-w-[58ch] text-[13px] leading-relaxed text-[#b8cbeb]">
          Pause filtering temporarily without deleting saved rules. Hidden posts restore immediately
          on open Facebook tabs.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={settings.globalEnabled}
        aria-label="Toggle Larpbook Hider filtering"
        disabled={isSaving}
        onclick={() => onToggleGlobal(!settings.globalEnabled)}
        class="inline-flex min-h-[28px] shrink-0 cursor-pointer items-center gap-2.5 border-0 bg-transparent py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-wait disabled:opacity-60"
      >
        <span
          class="min-w-[24px] text-right font-mono text-[11.5px] font-medium uppercase leading-none tracking-wide text-[#dce8ff]"
          aria-hidden="true"
        >
          {settings.globalEnabled ? 'On' : 'Off'}
        </span>
        <span class="lbh-switch" data-checked={settings.globalEnabled ? 'true' : 'false'}>
          <span class="lbh-switch-thumb"></span>
        </span>
      </button>
    </div>
  </section>

  <fieldset class="m-0 border-0 p-0">
    <legend class="text-[12px] font-bold uppercase tracking-[0.08em] text-white">
      Feed hide mode
    </legend>
    <p class="mt-1 text-[13px] text-[#b8cbeb]">
      Choose how matching posts are hidden on Home Feed, Groups, and Search pages. Changes apply
      live without reloading Facebook.
    </p>

    <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
      <label
        class="flex cursor-pointer flex-col gap-3 rounded-[4px] border-2 bg-[#162c58] p-4 transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white {settings.hideMode ===
        'hide'
          ? 'border-white'
          : 'border-transparent hover:bg-[#1b3568]'}"
      >
        <div class="flex items-center gap-2.5">
          <input
            type="radio"
            name="lbh-hide-mode"
            value="hide"
            checked={settings.hideMode === 'hide'}
            disabled={isSaving}
            onchange={() => onChangeHideMode('hide')}
            class="h-4 w-4 shrink-0 cursor-pointer accent-white"
          />
          <span class="text-[14px] font-semibold leading-none text-white">Complete Hide</span>
        </div>

        <svg
          aria-hidden="true"
          viewBox="0 0 220 92"
          fill="none"
          class="w-full rounded-[3px] bg-[#102246]"
        >
          <rect x="14" y="10" width="192" height="30" rx="2" fill="#1b3568" />
          <rect x="24" y="18" width="76" height="5" rx="1" fill="#dce8ff" />
          <rect x="24" y="28" width="140" height="4" rx="1" fill="#6e8bc2" />
          <line
            x1="14"
            y1="46"
            x2="206"
            y2="46"
            stroke="#9cc0ff"
            stroke-width="1.5"
            stroke-dasharray="4 3"
          />
          <rect x="14" y="52" width="192" height="30" rx="2" fill="#1b3568" />
          <rect x="24" y="60" width="90" height="5" rx="1" fill="#dce8ff" />
          <rect x="24" y="70" width="128" height="4" rx="1" fill="#6e8bc2" />
        </svg>

        <p class="m-0 text-[12.5px] leading-relaxed text-[#b8cbeb]">
          Removes matching feed posts completely from view so your feed stays uninterrupted.
        </p>

        <div class="mt-auto font-mono text-[11.5px] text-[#dce8ff]">
          {#if settings.hideMode === 'hide'}
            default &middot; active
          {:else}
            <span class="text-[#8faad6]">default</span>
          {/if}
        </div>
      </label>

      <label
        class="flex cursor-pointer flex-col gap-3 rounded-[4px] border-2 bg-[#162c58] p-4 transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white {settings.hideMode ===
        'placeholder'
          ? 'border-white'
          : 'border-transparent hover:bg-[#1b3568]'}"
      >
        <div class="flex items-center gap-2.5">
          <input
            type="radio"
            name="lbh-hide-mode"
            value="placeholder"
            checked={settings.hideMode === 'placeholder'}
            disabled={isSaving}
            onchange={() => onChangeHideMode('placeholder')}
            class="h-4 w-4 shrink-0 cursor-pointer accent-white"
          />
          <span class="text-[14px] font-semibold leading-none text-white">Placeholder Banner</span>
        </div>

        <svg
          aria-hidden="true"
          viewBox="0 0 220 92"
          fill="none"
          class="w-full rounded-[3px] bg-[#102246]"
        >
          <rect x="14" y="10" width="192" height="20" rx="2" fill="#1b3568" />
          <rect x="24" y="18" width="92" height="4" rx="1" fill="#dce8ff" />
          <rect x="14" y="36" width="192" height="20" rx="2" fill="#24427e" />
          <rect x="22" y="44" width="118" height="4" rx="1" fill="#e3eeff" />
          <rect x="166" y="40" width="32" height="12" rx="2" fill="#ffffff" />
          <rect x="174" y="44.75" width="16" height="2.5" rx="1" fill="#162c58" />
          <rect x="14" y="62" width="192" height="20" rx="2" fill="#1b3568" />
          <rect x="24" y="70" width="84" height="4" rx="1" fill="#dce8ff" />
        </svg>

        <p class="m-0 text-[12.5px] leading-relaxed text-[#b8cbeb]">
          Replaces matching posts with a compact inline banner showing the matched rule and a Show
          button.
        </p>

        <div class="mt-auto font-mono text-[11.5px] text-[#dce8ff]">
          {#if settings.hideMode === 'placeholder'}
            active
          {:else}
            <span class="text-[#8faad6]">inline banner</span>
          {/if}
        </div>
      </label>
    </div>

    <p class="mt-4 text-[12.5px] leading-relaxed text-[#b8cbeb]">
      Direct post links and tagged post modals always display a safe overlay card with a
      <span class="font-mono text-white">See anyway</span> button.
    </p>
  </fieldset>
</div>
