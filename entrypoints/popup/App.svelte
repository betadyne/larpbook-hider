<script lang="ts">
  let enabled = $state(true);
</script>

<main class="w-80 bg-slate-950 p-4 text-slate-100">
  <div class="flex items-center justify-between">
    <h1 class="text-base font-semibold tracking-tight">Larpbook Hider</h1>
    <button
      type="button"
      class="rounded-md bg-sky-500 px-2.5 py-1 text-xs font-medium text-slate-950"
      onclick={() => {
        enabled = !enabled;
      }}
    >
      {enabled ? 'Enabled' : 'Paused'}
    </button>
  </div>
  <p class="mt-2 text-xs text-slate-400">
    Keyword filtering and active tab statistics will appear here.
  </p>
</main>
