<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import Sidebar from '$lib/components/sidebar/Sidebar.svelte';
  import Globe from '$lib/components/sidebar/Globe.svelte';
  import SystemMonitor from '$lib/components/system/SystemMonitor.svelte';
  import ProcessList from '$lib/components/system/ProcessList.svelte';
  import NetworkMonitor from '$lib/components/system/NetworkMonitor.svelte';
  import Terminal from '$lib/components/terminal/Terminal.svelte';
  import TerminalTabs from '$lib/components/terminal/TerminalTabs.svelte';
  import AIAssistant from '$lib/components/terminal/AIAssistant.svelte';
  import FileExplorer from '$lib/components/filesystem/FileExplorer.svelte';
  import CommandHistory from '$lib/components/terminal/CommandHistory.svelte';
  import DockerPanel from '$lib/components/docker/DockerPanel.svelte';
  import GitPanel from '$lib/components/git/GitPanel.svelte';
  import SSHManager from '$lib/components/ssh/SSHManager.svelte';
  import PluginManager from '$lib/components/plugins/PluginManager.svelte';
  import KubernetesPanel from '$lib/components/kubernetes/KubernetesPanel.svelte';
  import SettingsModal from '$lib/components/settings/SettingsModal.svelte';
  import UpdateBanner from '$lib/components/shared/UpdateBanner.svelte';
  import Panel from '$lib/components/shared/Panel.svelte';
  import FuzzyFinder from '$lib/components/filesystem/FuzzyFinder.svelte';
  import ThemeEditor from '$lib/components/settings/ThemeEditor.svelte';
  import CommandPalette from '$lib/components/terminal/CommandPalette.svelte';
  import RunbookPanel from '$lib/components/terminal/RunbookPanel.svelte';

  import { getThemeStore } from '$lib/stores/theme.svelte';
  import { getSettingsStore } from '$lib/stores/settings.svelte';
  import { getTerminalStore } from '$lib/stores/terminal.svelte';
  import { getSystemStore } from '$lib/stores/system.svelte';
  import { getDockerStore } from '$lib/stores/docker.svelte';
  import { getGitStore } from '$lib/stores/git.svelte';
  import { getSSHStore } from '$lib/stores/ssh.svelte';
  import { getKubernetesStore } from '$lib/stores/kubernetes.svelte';
  import { keybindings } from '$lib/utils/keybindings';
  import { audio } from '$lib/utils/audio';
  import { getHostname, getOsInfo, getUptime, getHomeDir, ptyWrite, gitStageFile, gitUnstageFile, gitCommit, gitCheckoutBranch } from '$lib/utils/ipc';
  import { getCommandSuggestion } from '$lib/utils/ai-chat';
  import { loadLayout, saveLayout } from '$lib/utils/layout';

  import type { TerminalProfile, TerminalTab } from '$lib/types';

  const themeStore = getThemeStore();
  const settingsStore = getSettingsStore();
  const terminalStore = getTerminalStore();
  const systemStore = getSystemStore();
  const dockerStore = getDockerStore();
  const gitStore = getGitStore();
  const sshStore = getSSHStore();
  const k8sStore = getKubernetesStore();

  let activePanel = $state('system');
  let settingsOpen = $state(false);
  let rightCollapsed = $state(false);
  let tabSessions = $state<Record<string, string>>({});
  let pendingCommands = $state<Record<string, string>>({});
  let commandFeed = $state<string[]>([]);
  let initError = $state('');
  let cmdHistoryRef: CommandHistory;
  let fuzzyOpen = $state(false);
  let themeEditorOpen = $state(false);
  let searchOpen = $state(false);
  let paletteOpen = $state(false);
  let splitPrimaryId = $state<string | null>(null);
  let splitSecondaryId = $state<string | null>(null);
  let splitDirection = $state<'horizontal' | 'vertical'>('horizontal');
  let splitRatio = $state(50);
  let splitDrag = $state(false);
  let terminalGrid = $state<HTMLDivElement | undefined>(undefined);
  let tabCwds = $state<Record<string, string>>({});
  let suggestion = $state('');
  let suggestToken = 0;
  let promptRequest = $state<{ id: number; text: string } | null>(null);
  let tabExits = $state<Record<string, number>>({});
  let lastCommand = $state<{ cmd: string; exitCode?: number } | null>(null);

  let activeSessionId = $derived(tabSessions[terminalStore.activeTabId] || '');
  let uptimeInterval: ReturnType<typeof setInterval> | null = null;

  onMount(() => {
    settingsStore.load();
    initApp().catch(e => {
      initError = String(e);
      if ((window as any).__dbgLog) (window as any).__dbgLog('initApp FAILED: ' + e, '#f00');
    });
  });

  onDestroy(() => {
    systemStore.stopPolling();
    if (uptimeInterval) clearInterval(uptimeInterval);
  });

  function makeTab(title: string, extra: Partial<TerminalTab> = {}): TerminalTab {
    return {
      id: crypto.randomUUID?.() || Math.random().toString(36).slice(2),
      title,
      sessionId: null,
      isActive: true,
      ...extra,
    };
  }

  function persistLayout() {
    const tabs = terminalStore.tabs;
    const splitIndex = splitSecondaryId ? tabs.findIndex((t) => t.id === splitSecondaryId) : -1;
    const primaryIndex = splitPrimaryId ? tabs.findIndex((t) => t.id === splitPrimaryId) : -1;
    saveLayout({
      tabs: tabs.map((t) => ({
        title: t.title,
        cwd: tabCwds[t.id] || t.cwd,
        profileId: t.profileId,
        shell: t.shell,
        startupCommand: t.startupCommand,
      })),
      split: splitIndex >= 0 && primaryIndex >= 0
        ? { direction: splitDirection, primary: primaryIndex, index: splitIndex, ratio: splitRatio }
        : null,
    });
  }

  async function initApp() {
    try { await settingsStore.hydrateSecrets(); } catch { /* keychain unavailable */ }
    try {
      await themeStore.setTheme(settingsStore.current.theme);
    } catch (e) {
      console.error('Theme load error:', e);
    }

    const layout = loadLayout();
    const restored = (layout?.tabs || []).slice(0, 10).map((t) => makeTab(t.title || 'Terminal', {
      cwd: t.cwd,
      profileId: t.profileId,
      shell: t.shell,
      startupCommand: t.startupCommand,
    }));
    const initial = restored.length > 0 ? restored : [makeTab('Terminal 1')];
    for (const tab of initial) terminalStore.addTab(tab);
    if (layout?.split && initial[layout.split.primary ?? 0] && initial[layout.split.index]) {
      splitPrimaryId = initial[layout.split.primary ?? 0].id;
      splitSecondaryId = initial[layout.split.index].id;
      splitDirection = layout.split.direction;
      splitRatio = layout.split.ratio || 50;
    }

    systemStore.startPolling(2000);

    try { systemStore.setHostname(await getHostname()); } catch {}
    try { systemStore.setOsInfo(await getOsInfo()); } catch {}
    try { systemStore.setUptime(await getUptime()); } catch {}

    try {
      await dockerStore.checkAvailability();
      if (dockerStore.available) {
        dockerStore.refreshContainers();
        dockerStore.refreshImages();
      }
    } catch {}

    try {
      const home = await getHomeDir();
      gitStore.setPath(home);
    } catch {}

    try { sshStore.load(); } catch {}

    k8sStore.init().catch(() => {});

    try {
      audio.init();
      audio.setEnabled(settingsStore.current.audioEnabled);
      audio.setVolume(settingsStore.current.audioVolume);
    } catch {}

    keybindings.init();
    keybindings.register({
      key: 't', ctrl: true, shift: true,
      handler: addNewTab,
      description: 'New terminal tab',
    });
    keybindings.register({
      key: ',', ctrl: true,
      handler: () => { settingsOpen = true; },
      description: 'Open settings',
    });
    keybindings.register({
      key: 'p', ctrl: true,
      handler: () => { fuzzyOpen = true; },
      description: 'Fuzzy file finder',
    });
    keybindings.register({
      key: 'e', ctrl: true, shift: true,
      handler: () => { themeEditorOpen = true; },
      description: 'Open theme editor',
    });
    keybindings.register({
      key: 'p', ctrl: true, shift: true,
      handler: () => { paletteOpen = !paletteOpen; },
      description: 'Command palette',
    });
    keybindings.register({
      key: 'f', ctrl: true, shift: true,
      handler: () => { searchOpen = !searchOpen; },
      description: 'Search terminal',
    });
    keybindings.register({
      key: 'd', ctrl: true, shift: true,
      handler: () => toggleSplit('horizontal'),
      description: 'Split terminal right',
    });
    keybindings.register({
      key: 'd', ctrl: true, alt: true,
      handler: () => toggleSplit('vertical'),
      description: 'Split terminal down',
    });

    uptimeInterval = setInterval(async () => {
      try { systemStore.setUptime(await getUptime()); } catch {}
    }, 60000);
  }

  function addNewTab() {
    const tab = makeTab(`Terminal ${terminalStore.tabs.length + 1}`);
    terminalStore.addTab(tab);
    persistLayout();
  }

  function addProfileTab(profile: TerminalProfile) {
    const tab = makeTab(profile.name, {
      profileId: profile.id,
      shell: profile.shell,
      cwd: profile.cwd,
      startupCommand: profile.startupCommand,
    });
    if (profile.startupCommand) pendingCommands[tab.id] = profile.startupCommand;
    terminalStore.addTab(tab);
    persistLayout();
  }

  function toggleSplit(direction: 'horizontal' | 'vertical') {
    if (splitSecondaryId && splitDirection === direction) {
      splitPrimaryId = null;
      splitSecondaryId = null;
      persistLayout();
      return;
    }
    splitDirection = direction;
    splitPrimaryId = terminalStore.activeTabId || terminalStore.tabs[0]?.id || null;
    if (!splitSecondaryId || !terminalStore.tabs.some((t) => t.id === splitSecondaryId)) {
      const tab = makeTab(`Split ${terminalStore.tabs.length + 1}`);
      terminalStore.addTab(tab);
      splitSecondaryId = tab.id;
      if (splitPrimaryId) terminalStore.setActive(splitPrimaryId);
    }
    persistLayout();
  }

  function askAi(text: string) {
    promptRequest = { id: Date.now(), text };
  }

  async function handleSuggest(tabId: string, partial: string) {
    if (tabId !== terminalStore.activeTabId) return;
    const token = ++suggestToken;
    suggestion = '';
    const provider = (settingsStore.current.aiProviders || []).find((p) => p.id === settingsStore.current.activeProviderId);
    if (!provider || partial.trim().length < 2) return;
    try {
      const text = await getCommandSuggestion(partial, provider, {
        cwd: terminalCwd,
        os: systemStore.osInfo,
        recentCommands: commandFeed.slice(0, 8),
      });
      if (token !== suggestToken) return;
      const line = text.trim().split('\n')[0].replace(/^`+|`+$/g, '').trim();
      if (line.startsWith(partial.trim())) suggestion = line;
    } catch {
      if (token === suggestToken) suggestion = '';
    }
  }

  function handleExitCode(tabId: string, code: number) {
    tabExits = { ...tabExits, [tabId]: code };
    if (tabId === terminalStore.activeTabId && lastCommand && lastCommand.exitCode === undefined) {
      lastCommand = { ...lastCommand, exitCode: code };
    }
  }

  function exportCommandLog() {
    const lines = [...commandFeed].reverse().map((cmd) => `- \`${cmd.replace(/`/g, '')}\``);
    const blob = new Blob([`# NEXTERM command log\n\n${lines.join('\n')}\n`], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'nexterm-session.md';
    link.click();
    URL.revokeObjectURL(url);
  }

  function onSplitMove(e: MouseEvent) {
    if (!splitDrag || !terminalGrid) return;
    const rect = terminalGrid.getBoundingClientRect();
    const raw = splitDirection === 'horizontal'
      ? ((e.clientX - rect.left) / rect.width) * 100
      : ((e.clientY - rect.top) / rect.height) * 100;
    splitRatio = Math.max(20, Math.min(80, raw));
  }

  function stopSplitDrag() {
    if (!splitDrag) return;
    splitDrag = false;
    persistLayout();
  }

  function addTabWithCommand(title: string, command: string) {
    const tabId = crypto.randomUUID?.() || Math.random().toString(36).slice(2);
    const tab: TerminalTab = {
      id: tabId,
      title,
      sessionId: null,
      isActive: true,
    };
    pendingCommands[tabId] = command;
    terminalStore.addTab(tab);
  }

  function handleSession(tabId: string, sessionId: string) {
    tabSessions[tabId] = sessionId;
    const cmd = pendingCommands[tabId];
    if (cmd) {
      setTimeout(() => {
        ptyWrite(sessionId, cmd + '\n');
      }, 300);
      delete pendingCommands[tabId];
    }
  }

  function closeTab(id: string) {
    terminalStore.removeTab(id);
    delete tabSessions[id];
    delete pendingCommands[id];
    if (splitSecondaryId === id || splitPrimaryId === id) {
      splitPrimaryId = null;
      splitSecondaryId = null;
    }
    persistLayout();
  }

  let terminalCwd = $state('');

  function handleCwd(tabId: string, path: string) {
    tabCwds = { ...tabCwds, [tabId]: path };
    if (tabId === terminalStore.activeTabId) {
      terminalCwd = path;
      gitStore.setPath(path);
    }
    persistLayout();
  }

  function runCommand(cmd: string) {
    if (activeSessionId) {
      ptyWrite(activeSessionId, cmd + '\n');
      recordCommand(cmd);
    }
  }

  function recordCommand(cmd: string) {
    const clean = cmd.trim();
    if (!clean) return;
    commandFeed = [clean, ...commandFeed.filter(c => c !== clean)].slice(0, 120);
    lastCommand = { cmd: clean };
    cmdHistoryRef?.addToHistory(clean);
  }

  async function handleSettingsUpdate(partial: Record<string, any>) {
    if (partial._openThemeEditor) {
      themeEditorOpen = true;
      return;
    }
    settingsStore.update(partial);
    if (partial.theme) await themeStore.setTheme(partial.theme);
    if (partial.audioEnabled !== undefined) audio.setEnabled(partial.audioEnabled);
    if (partial.audioVolume !== undefined) audio.setVolume(partial.audioVolume);
  }

  function handlePanelChange(panel: string) {
    activePanel = panel;
    if (panel === 'kubernetes' && k8sStore.available) {
      k8sStore.refreshContexts();
      k8sStore.refreshAll();
    }
  }

  function handleSettingsClick() {
    settingsOpen = true;
  }

  function handleToggleRight() {
    rightCollapsed = !rightCollapsed;
  }

  let gridCols = $derived(`220px 1fr ${rightCollapsed ? '0px' : '280px'}`);

  function paneStyle(tabId: string): string {
    const hidden = 'display:none;';
    const shown = 'min-width:0;min-height:0;overflow:hidden;';
    if (!splitSecondaryId || !splitPrimaryId) {
      return tabId === terminalStore.activeTabId ? `grid-column:1;grid-row:1;${shown}` : hidden;
    }
    const horizontal = splitDirection === 'horizontal';
    if (tabId === splitPrimaryId) {
      return horizontal ? `grid-column:1;grid-row:1;${shown}` : `grid-column:1;grid-row:1;${shown}`;
    }
    if (tabId === splitSecondaryId) {
      return horizontal ? `grid-column:3;grid-row:1;${shown}` : `grid-column:1;grid-row:3;${shown}`;
    }
    return hidden;
  }

  const paletteActions = $derived([
    { id: 'tab', label: 'New terminal tab', hint: 'Ctrl+Shift+T', run: addNewTab },
    { id: 'split-h', label: 'Split terminal right', hint: 'Ctrl+Shift+D', run: () => toggleSplit('horizontal') },
    { id: 'split-v', label: 'Split terminal down', hint: 'Ctrl+Alt+D', run: () => toggleSplit('vertical') },
    { id: 'unsplit', label: 'Close split', run: () => { splitPrimaryId = null; splitSecondaryId = null; persistLayout(); } },
    { id: 'search', label: 'Search in terminal', hint: 'Ctrl+Shift+F', run: () => { searchOpen = !searchOpen; } },
    { id: 'settings', label: 'Open settings', hint: 'Ctrl+,', run: () => { settingsOpen = true; } },
    { id: 'theme', label: 'Theme editor', hint: 'Ctrl+Shift+E', run: () => { themeEditorOpen = true; } },
    { id: 'files', label: 'Fuzzy file finder', hint: 'Ctrl+P', run: () => { fuzzyOpen = true; } },
    { id: 'export', label: 'Export command log', run: exportCommandLog },
    { id: 'analyze', label: 'Analyze last failed command', run: () => {
      if (lastCommand && lastCommand.exitCode) askAi(`The command failed with exit code ${lastCommand.exitCode}.\nCommand: ${lastCommand.cmd}\nWorking directory: ${terminalCwd}\nExplain the cause and suggest a safe fix. Put commands in bash blocks.`);
    }},
    ...['system', 'docker', 'kubernetes', 'git', 'ssh', 'runbooks', 'plugins'].map((panel) => ({
      id: `panel-${panel}`,
      label: `Open ${panel} panel`,
      run: () => { rightCollapsed = false; handlePanelChange(panel); },
    })),
  ]);
</script>

<svelte:window onmousemove={onSplitMove} onmouseup={stopSplitDrag} />

<UpdateBanner />

{#if initError}
  <div style="position:fixed;top:0;left:0;right:0;background:#f00;color:#fff;padding:8px;z-index:99999;font:12px monospace;">
    INIT ERROR: {initError}
  </div>
{/if}

<div
  style="width:100%;height:100%;display:grid;grid-template-columns:{gridCols};grid-template-rows:1fr 180px;"
>
  <!-- Left Sidebar -->
  <div style="grid-row:1/3;grid-column:1;border-right:1px solid var(--color-border);overflow:hidden;display:flex;flex-direction:column;">
    <Sidebar
      hostname={systemStore.hostname}
      osInfo={systemStore.osInfo}
      uptime={systemStore.uptime}
      {activePanel}
      {rightCollapsed}
      onpanelchange={handlePanelChange}
      onsettings={handleSettingsClick}
      ontoggleright={handleToggleRight}
    />
  </div>

  <!-- Main Terminal Area -->
  <div style="grid-row:1;grid-column:2;display:flex;flex-direction:column;overflow:hidden;">
    <TerminalTabs
      tabs={terminalStore.tabs}
      activeTabId={terminalStore.activeTabId}
      exits={tabExits}
      profiles={settingsStore.current.terminalProfiles || []}
      onselect={(id) => { terminalStore.setActive(id); suggestion = ''; if (tabCwds[id]) { terminalCwd = tabCwds[id]; gitStore.setPath(tabCwds[id]); } }}
      onclose={closeTab}
      onadd={addNewTab}
      onaddprofile={addProfileTab}
      onrename={(id, title) => { terminalStore.updateTitle(id, title); persistLayout(); }}
    />
    {#if lastCommand}
      <div style="display:flex;align-items:center;gap:8px;height:22px;padding:0 8px;border-bottom:1px solid var(--color-border);font-size:10px;">
        <span style="opacity:0.45;letter-spacing:1px;">LAST</span>
        <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--color-text-bright);">{lastCommand.cmd}</span>
        {#if lastCommand.exitCode !== undefined}
          <span style="color:{lastCommand.exitCode === 0 ? 'var(--color-success)' : 'var(--color-error)'};">{lastCommand.exitCode}</span>
        {/if}
        {#if lastCommand.exitCode}
          <button type="button" style="font-size:9px;padding:1px 6px;background:var(--color-error);color:#fff;border:none;cursor:pointer;" onclick={() => askAi(`The command failed with exit code ${lastCommand?.exitCode}.\nCommand: ${lastCommand?.cmd}\nWorking directory: ${terminalCwd}\nExplain the cause and suggest a safe fix. Put commands in bash blocks.`)}>AI ANALYZE</button>
        {/if}
      </div>
    {/if}
    <div
      bind:this={terminalGrid}
      style="flex:1;display:grid;min-height:0;{splitSecondaryId
        ? (splitDirection === 'horizontal'
          ? `grid-template-columns:${splitRatio}fr 4px ${100 - splitRatio}fr;grid-template-rows:1fr;`
          : `grid-template-rows:${splitRatio}fr 4px ${100 - splitRatio}fr;grid-template-columns:1fr;`)
        : 'grid-template-columns:1fr;grid-template-rows:1fr;'}"
    >
      {#each terminalStore.tabs as tab (tab.id)}
        <div style={paneStyle(tab.id)}>
          <Terminal
            theme={themeStore.current}
            fontSize={settingsStore.current.fontSize}
            shell={tab.shell || settingsStore.current.shell}
            initialCwd={tab.cwd || ''}
            shellIntegration={settingsStore.current.shellIntegration === true}
            suggestion={tab.id === terminalStore.activeTabId ? suggestion : ''}
            searchOpen={searchOpen && tab.id === terminalStore.activeTabId}
            onsession={(sid) => handleSession(tab.id, sid)}
            oncwd={(path) => handleCwd(tab.id, path)}
            oncommand={recordCommand}
            onsuggest={(partial) => handleSuggest(tab.id, partial)}
            onexitcode={(code) => handleExitCode(tab.id, code)}
          />
        </div>
      {/each}
      {#if splitSecondaryId}
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <div
          role="separator"
          tabindex="-1"
          style="background:var(--color-border);cursor:{splitDirection === 'horizontal' ? 'col-resize' : 'row-resize'};{splitDirection === 'horizontal' ? 'grid-column:2;grid-row:1;' : 'grid-column:1;grid-row:2;'}"
          onmousedown={() => splitDrag = true}
        ></div>
      {/if}
    </div>
    <AIAssistant
      provider={settingsStore.current.aiProvider}
      model={settingsStore.current.aiModel}
      apiKey={settingsStore.current.aiApiKey}
      litellmBaseUrl={settingsStore.current.litellmBaseUrl}
      litellmApiKey={settingsStore.current.litellmApiKey}
      litellmModel={settingsStore.current.litellmModel}
      providers={settingsStore.current.aiProviders || []}
      activeProviderId={settingsStore.current.activeProviderId || ''}
      cwd={terminalCwd}
      osInfo={systemStore.osInfo}
      recentCommands={commandFeed.slice(0, 15)}
      oncommand={runCommand}
      promptRequest={promptRequest}
      onpromptconsumed={() => promptRequest = null}
      onchangeprovider={(id) => settingsStore.update({ activeProviderId: id })}
      onchangemodel={(providerId, newModel) => {
        const provs = [...(settingsStore.current.aiProviders || [])];
        const idx = provs.findIndex(p => p.id === providerId);
        if (idx >= 0) {
          provs[idx] = { ...provs[idx], model: newModel };
          settingsStore.update({ aiProviders: provs });
        }
      }}
    />
  </div>

  <!-- Right Panel -->
  {#if !rightCollapsed}
    <div style="grid-row:1/3;grid-column:3;border-left:1px solid var(--color-border);overflow:hidden;display:flex;flex-direction:column;">
      {#if activePanel === 'system'}
        <div style="flex:1;display:flex;flex-direction:column;gap:8px;padding:8px;overflow-y:auto;">
          <SystemMonitor
            cpu={systemStore.cpu}
            memory={systemStore.memory}
            disks={systemStore.disks}
          />
          <Panel title="NETWORK" collapsible>
            <NetworkMonitor network={systemStore.network} />
          </Panel>
          <Panel title="TOP PROCESSES" collapsible>
            <ProcessList processes={systemStore.processes} />
          </Panel>
          <Panel title="INTEL HUB" collapsible>
            <div style="height:260px;">
              <Globe
                baseColor={themeStore.current?.globe?.baseColor}
                markerColor={themeStore.current?.globe?.markerColor}
                commands={commandFeed}
                network={systemStore.network}
                processes={systemStore.processes}
              />
            </div>
          </Panel>
          <Panel title="DISKS" collapsible>
            <div style="display:flex;flex-direction:column;gap:4px;">
              {#if systemStore.disks && systemStore.disks.length > 0}
                {#each systemStore.disks as disk}
                  <div style="display:flex;align-items:center;justify-content:space-between;font-size:10px;">
                    <span style="color:var(--color-text);max-width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">{disk.mount_point}</span>
                    <div style="flex:1;margin:0 8px;height:4px;background:var(--color-bg-primary);border-radius:2px;overflow:hidden;">
                      <div
                        style="height:100%;border-radius:2px;transition:all 0.5s;width:{disk.usage_percent}%;background:{disk.usage_percent >= 90 ? 'var(--color-error)' : disk.usage_percent >= 70 ? 'var(--color-warning)' : 'var(--color-success)'};"
                      ></div>
                    </div>
                    <span style="color:var(--color-text-bright);width:40px;text-align:right;">{disk.usage_percent.toFixed(0)}%</span>
                  </div>
                {/each}
              {:else}
                <span style="font-size:10px;color:var(--color-text);opacity:0.5;">No disk data</span>
              {/if}
            </div>
          </Panel>
        </div>
      {:else if activePanel === 'docker'}
        <DockerPanel
          containers={dockerStore.containers}
          images={dockerStore.images}
          available={dockerStore.available}
          onrefresh={() => {
            dockerStore.refreshContainers();
            dockerStore.refreshImages();
          }}
          onexec={(name, id) => addTabWithCommand(`🐳 ${name}`, `docker exec -it ${id} /bin/sh`)}
          onask={askAi}
        />
      {:else if activePanel === 'kubernetes'}
        <KubernetesPanel
          available={k8sStore.available}
          ocAvailable={k8sStore.ocAvailable}
          contexts={k8sStore.contexts}
          namespaces={k8sStore.namespaces}
          currentNamespace={k8sStore.currentNamespace}
          pods={k8sStore.pods}
          deployments={k8sStore.deployments}
          services={k8sStore.services}
          loading={k8sStore.loading}
          error={k8sStore.error}
          clusterProfiles={k8sStore.clusterProfiles}
          activeClusterId={k8sStore.activeClusterId}
          kubeconfig={k8sStore.kubeconfig}
          onrefresh={() => k8sStore.refreshAll()}
          onswitchcontext={(name) => k8sStore.switchContext(name)}
          onsetnamespace={(ns) => k8sStore.setNamespace(ns)}
          onexec={(pod, ns, container) => {
            const kc = k8sStore.kubeconfig ? `--kubeconfig=${k8sStore.kubeconfig} ` : '';
            const c = container ? `-c ${container} ` : '';
            addTabWithCommand(`☸ ${pod}`, `kubectl ${kc}exec -it ${pod} -n ${ns} ${c}-- /bin/sh`);
          }}
          onlogs={(pod, ns, container) => {
            const kc = k8sStore.kubeconfig ? `--kubeconfig=${k8sStore.kubeconfig} ` : '';
            const c = container ? `-c ${container} ` : '';
            addTabWithCommand(`📋 ${pod}`, `kubectl ${kc}logs -f ${pod} -n ${ns} ${c}`);
          }}
          onaddcluster={(profile) => { k8sStore.addCluster(profile); k8sStore.activateCluster(profile.id); }}
          onremovecluster={(id) => k8sStore.removeCluster(id)}
          onactivatecluster={(id) => k8sStore.activateCluster(id)}
          onask={askAi}
          onportforward={(ns, pod, ports) => {
            const kc = k8sStore.kubeconfig ? `--kubeconfig=${k8sStore.kubeconfig} ` : '';
            addTabWithCommand(`⇄ ${pod}`, `kubectl ${kc}port-forward -n ${ns} pod/${pod} ${ports}`);
          }}
        />
      {:else if activePanel === 'git'}
        <GitPanel
          branches={gitStore.branches}
          commits={gitStore.commits}
          status={gitStore.status}
          diffs={gitStore.diffs}
          isRepo={gitStore.isRepo}
          currentPath={gitStore.currentPath}
          onrefresh={() => gitStore.refresh()}
          onpathchange={(path) => gitStore.setPath(path)}
          onloaddiff={(staged) => gitStore.loadDiff(staged)}
          onstage={async (file) => { await gitStageFile(gitStore.currentPath, file); gitStore.refresh(); }}
          onunstage={async (file) => { await gitUnstageFile(gitStore.currentPath, file); gitStore.refresh(); }}
          oncommit={async (message) => { await gitCommit(gitStore.currentPath, message); gitStore.refresh(); }}
          oncheckout={async (branch) => { await gitCheckoutBranch(gitStore.currentPath, branch); gitStore.refresh(); }}
          onask={askAi}
        />
      {:else if activePanel === 'ssh'}
        <SSHManager
          profiles={sshStore.profiles}
          onsave={(p) => sshStore.save(p)}
          ondelete={(id) => sshStore.remove(id)}
          onconnect={(p) => {
            let cmd = `ssh ${p.username}@${p.host} -p ${p.port}`;
            if (p.auth_method === 'PrivateKey' && p.private_key_path) {
              cmd = `ssh -i ${p.private_key_path} ${p.username}@${p.host} -p ${p.port}`;
            }
            addTabWithCommand(`⇋ ${p.name}`, cmd);
          }}
          onbroadcast={(cmd) => {
            for (const sid of Object.values(tabSessions)) ptyWrite(sid, cmd + '\n');
          }}
        />
      {:else if activePanel === 'runbooks'}
        <RunbookPanel oncommand={runCommand} />
      {:else if activePanel === 'plugins'}
        <PluginManager
          mcpCommand={settingsStore.current.mcpCommand || ''}
          onmcpchange={(command) => settingsStore.update({ mcpCommand: command })}
        />
      {/if}
    </div>
  {/if}

  <!-- Bottom: File Explorer + Command History -->
  <div style="grid-row:2;grid-column:2{rightCollapsed ? '/4' : ''};border-top:1px solid var(--color-border);display:flex;overflow:hidden;">
    <div style="width:280px;border-right:1px solid var(--color-border);overflow:hidden;">
      <FileExplorer onfileclick={(name) => {
        if (activeSessionId) ptyWrite(activeSessionId, name + ' ');
      }} />
    </div>
    <div style="flex:1;overflow:hidden;">
      <CommandHistory bind:this={cmdHistoryRef} oncommand={runCommand} />
    </div>
  </div>
</div>

<SettingsModal
  bind:open={settingsOpen}
  settings={settingsStore.current}
  onupdate={handleSettingsUpdate}
/>

<CommandPalette bind:open={paletteOpen} actions={paletteActions} />

<FuzzyFinder
  bind:open={fuzzyOpen}
  basePath={terminalCwd || '/'}
  onselect={(path) => {
    if (activeSessionId) ptyWrite(activeSessionId, path + ' ');
  }}
/>

<ThemeEditor
  bind:open={themeEditorOpen}
  theme={themeStore.current}
  onsave={async (customTheme) => {
    try {
      localStorage.setItem('nexterm-custom-theme', JSON.stringify(customTheme));
      themeStore.applyTheme(customTheme);
    } catch {}
  }}
/>
