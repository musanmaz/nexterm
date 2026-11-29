<script lang="ts">
  import { untrack } from 'svelte';
  import BranchGraph from './BranchGraph.svelte';
  import DiffViewer from './DiffViewer.svelte';
  import Panel from '$lib/components/shared/Panel.svelte';
  import type { GitBranch, GitCommit, GitStatus, FileDiff } from '$lib/types';

  let { branches = [], commits = [], status = null, diffs = [], isRepo = false, currentPath = '', onrefresh, onpathchange, onloaddiff, onstage, onunstage, oncommit, oncheckout, onask }: {
    branches?: GitBranch[];
    commits?: GitCommit[];
    status?: GitStatus | null;
    diffs?: FileDiff[];
    isRepo?: boolean;
    currentPath?: string;
    onrefresh?: () => void;
    onpathchange?: (path: string) => void;
    onloaddiff?: (staged: boolean) => void;
    onstage?: (file: string) => void;
    onunstage?: (file: string) => void;
    oncommit?: (message: string) => void;
    oncheckout?: (branch: string) => void;
    onask?: (prompt: string) => void;
  } = $props();

  let activeTab = $state<'status' | 'log' | 'branches' | 'diff'>('status');
  let commitMessage = $state('');
  let diffStaged = $state(false);
  let pathInput = $state('');

  $effect(() => {
    if (currentPath) {
      const prev = untrack(() => pathInput);
      if (prev !== currentPath) {
        pathInput = currentPath;
      }
    }
  });

  function submitPath() {
    const trimmed = pathInput.trim();
    if (trimmed && trimmed !== currentPath) {
      onpathchange?.(trimmed);
    }
  }
</script>

<div style="height:100%;display:flex;flex-direction:column;">
  <!-- Path input -->
  <div style="padding:8px;border-bottom:1px solid var(--color-border);">
    <div style="font-size:9px;color:var(--color-text);opacity:0.5;margin-bottom:4px;letter-spacing:1px;">REPO PATH</div>
    <div style="display:flex;gap:4px;">
      <input
        type="text"
        bind:value={pathInput}
        placeholder="/path/to/repo"
        onkeydown={(e) => e.key === 'Enter' && submitPath()}
        style="flex:1;background:var(--color-bg-primary);border:1px solid var(--color-border);color:var(--color-text);font-size:10px;padding:4px 8px;font-family:var(--font-mono);outline:none;"
      />
      <button
        type="button"
        style="padding:4px 8px;font-size:10px;background:var(--color-primary);color:var(--color-bg-primary);border:none;cursor:pointer;"
        onclick={submitPath}
      >SET</button>
    </div>
  </div>

  {#if !isRepo}
    <div style="flex:1;display:flex;align-items:center;justify-content:center;">
      <div style="text-align:center;">
        <span style="font-size:24px;display:block;margin-bottom:8px;opacity:0.3;">⎇</span>
        <span style="font-size:11px;color:var(--color-text);opacity:0.5;">Not a git repository</span>
        <div style="font-size:9px;color:var(--color-text);opacity:0.3;margin-top:4px;">Enter a repo path above</div>
      </div>
    </div>
  {:else}
    <div style="display:flex;gap:8px;padding:8px;border-bottom:1px solid var(--color-border);">
      {#each [['status', 'STATUS'], ['log', 'LOG'], ['branches', 'BRANCHES'], ['diff', 'DIFF']] as [tab, label]}
        <button
          type="button"
          style="
            padding:4px 12px;font-size:10px;letter-spacing:1px;cursor:pointer;transition:all 0.2s;
            background:{activeTab === tab ? 'var(--color-primary)' : 'transparent'};
            color:{activeTab === tab ? 'var(--color-bg-primary)' : 'var(--color-text)'};
            border:1px solid {activeTab === tab ? 'var(--color-primary)' : 'var(--color-border)'};
          "
          onclick={() => { activeTab = tab as typeof activeTab; if (tab === 'diff') onloaddiff?.(diffStaged); }}
        >{label}</button>
      {/each}
      <div style="flex:1;"></div>
      <button
        type="button"
        style="padding:4px 8px;font-size:10px;color:var(--color-text);background:transparent;border:1px solid var(--color-border);cursor:pointer;"
        onclick={onrefresh}
      >↻</button>
    </div>

    <div style="flex:1;overflow-y:auto;padding:8px;">
      {#if activeTab === 'status' && status}
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;align-items:center;gap:8px;font-size:12px;">
            <span style="color:var(--color-text);opacity:0.6;">BRANCH</span>
            <span class="glow-text" style="font-weight:bold;">{status.branch}</span>
          </div>

          {#if status.staged.length > 0}
            <div>
              <div style="font-size:10px;color:var(--color-success);margin-bottom:4px;letter-spacing:1px;">STAGED ({status.staged.length})</div>
              {#each status.staged as file}
                <div style="display:flex;justify-content:space-between;gap:6px;font-size:10px;color:var(--color-text);padding-left:8px;">
                  <span>+ {file}</span>
                  <button type="button" style="font-size:8px;border:none;background:transparent;color:var(--color-text);cursor:pointer;" onclick={() => onunstage?.(file)}>UNSTAGE</button>
                </div>
              {/each}
              <div style="display:flex;gap:4px;margin-top:6px;">
                <input bind:value={commitMessage} placeholder="Commit message" style="flex:1;background:var(--color-bg-primary);border:1px solid var(--color-border);color:var(--color-text);font-size:10px;padding:4px;outline:none;" />
                <button type="button" style="font-size:9px;padding:4px 6px;background:var(--color-success);color:#000;border:none;cursor:pointer;" onclick={() => { if (commitMessage.trim()) { oncommit?.(commitMessage.trim()); commitMessage = ''; } }}>COMMIT</button>
              </div>
            </div>
          {/if}

          {#if status.unstaged.length > 0}
            <div>
              <div style="font-size:10px;color:var(--color-warning);margin-bottom:4px;letter-spacing:1px;">MODIFIED ({status.unstaged.length})</div>
              {#each status.unstaged as file}
                <div style="display:flex;justify-content:space-between;gap:6px;font-size:10px;color:var(--color-text);padding-left:8px;">
                  <span>~ {file}</span>
                  <button type="button" style="font-size:8px;border:none;background:transparent;color:var(--color-primary);cursor:pointer;" onclick={() => onstage?.(file)}>STAGE</button>
                </div>
              {/each}
            </div>
          {/if}

          {#if status.untracked.length > 0}
            <div>
              <div style="font-size:10px;color:var(--color-text);opacity:0.6;margin-bottom:4px;letter-spacing:1px;">UNTRACKED ({status.untracked.length})</div>
              {#each status.untracked as file}
                <div style="display:flex;justify-content:space-between;gap:6px;font-size:10px;color:var(--color-text);opacity:0.7;padding-left:8px;">
                  <span>? {file}</span>
                  <button type="button" style="font-size:8px;border:none;background:transparent;color:var(--color-primary);cursor:pointer;" onclick={() => onstage?.(file)}>STAGE</button>
                </div>
              {/each}
            </div>
          {/if}

          {#if status.staged.length === 0 && status.unstaged.length === 0 && status.untracked.length === 0}
            <div style="font-size:10px;color:var(--color-success);">Working tree clean</div>
          {/if}
          <button type="button" style="align-self:flex-start;font-size:9px;padding:4px 8px;background:transparent;color:var(--color-primary);border:1px solid var(--color-border);cursor:pointer;" onclick={() => onask?.(`Explain the git status of ${currentPath}. Branch ${status.branch}. Staged: ${status.staged.join(', ') || 'none'}. Modified: ${status.unstaged.join(', ') || 'none'}. Suggest a commit message if there is anything to commit.`)}>ASK AI</button>
        </div>
      {:else if activeTab === 'log'}
        <BranchGraph {commits} />
      {:else if activeTab === 'branches'}
        <div style="display:flex;flex-direction:column;gap:4px;">
          {#each branches as branch}
            <div style="display:flex;align-items:center;gap:8px;font-size:10px;padding:4px 8px;">
              <span style="width:8px;height:8px;border-radius:50%;background:{branch.is_head ? 'var(--color-success)' : 'var(--color-border)'};"></span>
              <span style="color:{branch.is_head ? 'var(--color-text-bright)' : 'var(--color-text)'};">
                {branch.name}
              </span>
              {#if branch.is_remote}
                <span style="font-size:9px;color:var(--color-text);opacity:0.4;">remote</span>
              {/if}
              {#if branch.is_head}
                <span style="font-size:9px;color:var(--color-primary);">HEAD</span>
              {:else if !branch.is_remote}
                <button type="button" style="font-size:8px;padding:2px 6px;background:transparent;color:var(--color-primary);border:1px solid var(--color-border);cursor:pointer;" onclick={() => oncheckout?.(branch.name)}>CHECKOUT</button>
              {/if}
            </div>
          {/each}
        </div>
      {:else if activeTab === 'diff'}
        <div style="display:flex;gap:8px;margin-bottom:8px;">
          <button
            type="button"
            style="
              padding:3px 10px;font-size:9px;letter-spacing:1px;cursor:pointer;transition:all 0.2s;
              background:{!diffStaged ? 'var(--color-warning)' : 'transparent'};
              color:{!diffStaged ? 'var(--color-bg-primary)' : 'var(--color-text)'};
              border:1px solid {!diffStaged ? 'var(--color-warning)' : 'var(--color-border)'};
            "
            onclick={() => { diffStaged = false; onloaddiff?.(false); }}
          >UNSTAGED</button>
          <button
            type="button"
            style="
              padding:3px 10px;font-size:9px;letter-spacing:1px;cursor:pointer;transition:all 0.2s;
              background:{diffStaged ? 'var(--color-success)' : 'transparent'};
              color:{diffStaged ? 'var(--color-bg-primary)' : 'var(--color-text)'};
              border:1px solid {diffStaged ? 'var(--color-success)' : 'var(--color-border)'};
            "
            onclick={() => { diffStaged = true; onloaddiff?.(true); }}
          >STAGED</button>
        </div>
        <DiffViewer {diffs} />
      {/if}
    </div>
  {/if}
</div>
