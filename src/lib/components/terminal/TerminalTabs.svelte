<script lang="ts">
  import type { TerminalProfile, TerminalTab } from '$lib/types';

  let { tabs = [], activeTabId = '', exits = {}, profiles = [], onselect, onclose, onadd, onrename, onaddprofile }: {
    tabs: TerminalTab[];
    activeTabId: string;
    exits?: Record<string, number>;
    profiles?: TerminalProfile[];
    onselect: (id: string) => void;
    onclose: (id: string) => void;
    onadd: () => void;
    onrename?: (id: string, title: string) => void;
    onaddprofile?: (profile: TerminalProfile) => void;
  } = $props();

  let profileMenu = $state(false);

  let editingId = $state<string | null>(null);
  let editValue = $state('');

  function startEdit(tab: TerminalTab) {
    editingId = tab.id;
    editValue = tab.title;
  }

  function finishEdit() {
    if (editingId && editValue.trim()) {
      onrename?.(editingId, editValue.trim());
    }
    editingId = null;
  }

  function handleEditKey(e: KeyboardEvent) {
    if (e.key === 'Enter') finishEdit();
    if (e.key === 'Escape') { editingId = null; }
  }
</script>

<div style="display:flex;align-items:center;height:32px;background:var(--color-bg-secondary);border-bottom:1px solid var(--color-border);position:relative;">
  {#each tabs as tab}
    <button
      type="button"
      style="
        display:flex;align-items:center;gap:8px;padding:0 16px;height:100%;
        font-size:12px;letter-spacing:1px;border:none;border-right:1px solid var(--color-border);
        cursor:pointer;transition:all 0.2s;
        background:{tab.id === activeTabId ? 'var(--color-bg-panel)' : 'transparent'};
        color:{tab.id === activeTabId ? 'var(--color-text-bright)' : 'var(--color-text)'};
        {tab.id === activeTabId ? 'border-top:2px solid var(--color-primary);' : ''}
      "
      onclick={() => onselect(tab.id)}
      ondblclick={(e) => { e.preventDefault(); startEdit(tab); }}
    >
      <span style="font-size:10px;opacity:0.5;">⬡</span>
      {#if editingId === tab.id}
        <!-- svelte-ignore a11y_autofocus -->
        <input
          type="text"
          bind:value={editValue}
          onblur={finishEdit}
          onkeydown={handleEditKey}
          autofocus
          style="
            width:80px;background:var(--color-bg-primary);border:1px solid var(--color-primary);
            color:var(--color-text-bright);font-size:11px;padding:1px 4px;outline:none;
            font-family:inherit;letter-spacing:1px;
          "
          onclick={(e) => e.stopPropagation()}
        />
      {:else}
        <span>{tab.title}</span>
        {#if exits[tab.id] !== undefined}
          <span style="font-size:9px;color:{exits[tab.id] === 0 ? 'var(--color-success)' : 'var(--color-error)'};">{exits[tab.id]}</span>
        {/if}
      {/if}
      {#if tabs.length > 1}
        <span
          style="margin-left:8px;opacity:0.4;font-size:10px;cursor:pointer;"
          onclick={(e) => { e.stopPropagation(); onclose(tab.id); }}
          onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); onclose(tab.id); } }}
          role="button"
          tabindex="-1"
        >✕</span>
      {/if}
    </button>
  {/each}

  {#if tabs.length < 10}
    <button
      type="button"
      style="padding:0 12px;height:100%;color:var(--color-text);font-size:14px;cursor:pointer;background:transparent;border:none;"
      onclick={onadd}
      title="New Tab (Ctrl+Shift+T)"
    >+</button>
    {#if profiles.length > 0}
      <button type="button" style="padding:0 8px;height:100%;color:var(--color-text);font-size:10px;cursor:pointer;background:transparent;border:none;" onclick={() => profileMenu = !profileMenu} title="New tab from profile">▾</button>
    {/if}
  {/if}
  {#if profileMenu}
    <div style="position:absolute;top:32px;left:8px;z-index:20;background:var(--color-bg-secondary);border:1px solid var(--color-border);min-width:180px;">
      {#each profiles as profile}
        <button type="button" style="display:block;width:100%;text-align:left;padding:6px 10px;font-size:11px;background:transparent;border:none;color:var(--color-text-bright);cursor:pointer;" onclick={() => { profileMenu = false; onaddprofile?.(profile); }}>{profile.name}</button>
      {/each}
    </div>
  {/if}

  <div style="flex:1;"></div>
</div>
