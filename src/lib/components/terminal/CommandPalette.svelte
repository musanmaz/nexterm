<script lang="ts">
  let { open = $bindable(false), actions = [] }: {
    open: boolean;
    actions: { id: string; label: string; hint?: string; run: () => void }[];
  } = $props();

  let query = $state('');
  let index = $state(0);
  const filtered = $derived(
    actions.filter((a) => a.label.toLowerCase().includes(query.trim().toLowerCase())),
  );

  $effect(() => {
    if (open) {
      query = '';
      index = 0;
    }
  });

  function choose(i: number) {
    const action = filtered[i];
    if (!action) return;
    open = false;
    action.run();
  }

  function onKey(e: KeyboardEvent) {
    if (!open) return;
    if (e.key === 'Escape') { open = false; e.preventDefault(); }
    else if (e.key === 'ArrowDown') { index = Math.min(filtered.length - 1, index + 1); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { index = Math.max(0, index - 1); e.preventDefault(); }
    else if (e.key === 'Enter') { choose(index); e.preventDefault(); }
  }
</script>

<svelte:window onkeydown={onKey} />

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div style="position:fixed;inset:0;z-index:80;background:rgba(0,0,0,0.45);display:flex;justify-content:center;padding-top:12vh;" onclick={() => open = false} role="presentation">
    <!-- svelte-ignore a11y_click_events_have_key_events a11y_interactive_supports_focus -->
    <div tabindex="-1" style="width:min(560px,92vw);background:var(--color-bg-secondary);border:1px solid var(--color-primary);box-shadow:0 12px 40px rgba(0,0,0,0.45);" onclick={(e) => e.stopPropagation()} role="dialog" aria-label="Command palette">
      <input
        bind:value={query}
        placeholder="Type a command"
        style="width:100%;box-sizing:border-box;background:transparent;border:none;border-bottom:1px solid var(--color-border);color:var(--color-text-bright);font-size:13px;padding:12px;outline:none;"
      />
      <div style="max-height:320px;overflow-y:auto;">
        {#each filtered as action, i}
          <button
            type="button"
            style="width:100%;display:flex;justify-content:space-between;gap:12px;text-align:left;padding:8px 12px;border:none;cursor:pointer;background:{i === index ? 'var(--color-bg-panel)' : 'transparent'};color:var(--color-text-bright);font-size:12px;"
            onclick={() => choose(i)}
            onmouseenter={() => index = i}
          >
            <span>{action.label}</span>
            {#if action.hint}<span style="color:var(--color-text);opacity:0.45;font-size:10px;">{action.hint}</span>{/if}
          </button>
        {:else}
          <div style="padding:16px;font-size:11px;color:var(--color-text);opacity:0.5;">No matching commands</div>
        {/each}
      </div>
    </div>
  </div>
{/if}
