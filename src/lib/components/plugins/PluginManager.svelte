<script lang="ts">
  import type { PluginInfo } from '$lib/types';
  import { pluginToggle, pluginScan, pluginList, mcpListTools } from '$lib/utils/ipc';
  import { onMount } from 'svelte';

  let { mcpCommand = '', onmcpchange }: {
    mcpCommand?: string;
    onmcpchange?: (command: string) => void;
  } = $props();

  let plugins = $state<PluginInfo[]>([]);
  let mcpDraft = $state('');
  let mcpTools = $state<string[]>([]);
  let mcpMsg = $state('');

  $effect(() => {
    mcpDraft = mcpCommand;
  });
  let scanning = $state(false);
  let loading = $state(true);

  onMount(async () => {
    try {
      plugins = await pluginList();
    } catch {
      plugins = [];
    } finally {
      loading = false;
    }
  });

  async function scan() {
    scanning = true;
    try {
      plugins = await pluginScan();
    } catch {
      // scan failed
    } finally {
      scanning = false;
    }
  }

  async function listMcp() {
    mcpMsg = 'Connecting...';
    mcpTools = [];
    onmcpchange?.(mcpDraft.trim());
    try {
      mcpTools = await mcpListTools(mcpDraft.trim());
      mcpMsg = mcpTools.length ? '' : 'Server returned no tools';
    } catch (e) {
      mcpMsg = String(e);
    }
  }

  async function toggle(id: string, enabled: boolean) {
    await pluginToggle(id, enabled);
    try {
      plugins = await pluginList();
    } catch {
      // refresh failed
    }
  }
</script>

<div style="height:100%;display:flex;flex-direction:column;">
  <div style="display:flex;align-items:center;justify-content:space-between;padding:8px;border-bottom:1px solid var(--color-border);">
    <span style="font-size:10px;letter-spacing:2px;color:var(--color-text);">PLUGINS</span>
    <button
      style="padding:4px 12px;font-size:10px;background:var(--color-primary);color:var(--color-bg-primary);border:none;cursor:pointer;letter-spacing:1px;opacity:{scanning ? '0.5' : '1'};"
      onclick={scan}
      disabled={scanning}
    >{scanning ? 'SCANNING...' : 'SCAN'}</button>
  </div>
  <div style="flex:1;overflow-y:auto;padding:4px;">
    {#if loading}
      <div style="text-align:center;font-size:10px;color:var(--color-text);opacity:0.5;padding:32px 0;">Loading plugins...</div>
    {:else}
      {#each plugins as plugin}
        <div style="display:flex;align-items:center;gap:8px;padding:8px;border-bottom:1px solid var(--color-border);">
          <div style="flex:1;min-width:0;">
            <div style="font-size:11px;color:var(--color-text-bright);">{plugin.manifest.name}</div>
            <div style="font-size:9px;color:var(--color-text);opacity:0.6;">{plugin.manifest.description}</div>
            <div style="font-size:8px;color:var(--color-text);opacity:0.4;">v{plugin.manifest.version} by {plugin.manifest.author}</div>
            {#if plugin.manifest.hooks.length > 0}
              <div style="font-size:8px;color:var(--color-text);opacity:0.45;">hooks: {plugin.manifest.hooks.join(', ')} · {plugin.manifest.permissions.join(', ') || 'no permissions'}</div>
            {/if}
          </div>
          <button
            style="
              padding:4px 10px;font-size:9px;cursor:pointer;transition:all 0.2s;
              background:{plugin.enabled ? 'var(--color-success)' : 'transparent'};
              color:{plugin.enabled ? 'var(--color-bg-primary)' : 'var(--color-text)'};
              border:1px solid {plugin.enabled ? 'var(--color-success)' : 'var(--color-border)'};
            "
            onclick={() => toggle(plugin.manifest.id, !plugin.enabled)}
          >
            {plugin.enabled ? 'ON' : 'OFF'}
          </button>
        </div>
      {/each}
      {#if plugins.length === 0}
        <div style="text-align:center;font-size:10px;color:var(--color-text);opacity:0.5;padding:32px 0;">
          <div style="font-size:24px;margin-bottom:8px;opacity:0.3;">⚡</div>
          No plugins installed
        </div>
      {/if}
    {/if}
  </div>
  <div style="border-top:1px solid var(--color-border);padding:8px;display:flex;flex-direction:column;gap:4px;">
    <span style="font-size:9px;letter-spacing:1px;color:var(--color-text);">MCP SERVER (stdio command)</span>
    <input bind:value={mcpDraft} placeholder="npx -y @modelcontextprotocol/server-filesystem /tmp" style="background:var(--color-bg-primary);border:1px solid var(--color-border);color:var(--color-text);font-size:10px;padding:4px;outline:none;" />
    <button type="button" style="font-size:9px;padding:4px;background:var(--color-primary);color:var(--color-bg-primary);border:none;cursor:pointer;" onclick={listMcp}>LIST TOOLS</button>
    {#if mcpMsg}<div style="font-size:9px;color:var(--color-warning);word-break:break-word;">{mcpMsg}</div>{/if}
    {#each mcpTools as tool}
      <div style="font-size:10px;color:var(--color-text-bright);">⚙ {tool}</div>
    {/each}
    <div style="font-size:8px;color:var(--color-text);opacity:0.4;">Enabled state is saved. Plugin code is not executed; there is no sandbox yet.</div>
  </div>
</div>
