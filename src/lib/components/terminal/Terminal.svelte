<script lang="ts">
  import { onMount, onDestroy, untrack } from 'svelte';
  import { Terminal as XTerm } from '@xterm/xterm';
  import { FitAddon } from '@xterm/addon-fit';
  import { WebglAddon } from '@xterm/addon-webgl';
  import { WebLinksAddon } from '@xterm/addon-web-links';
  import { SearchAddon } from '@xterm/addon-search';
  import { getTerminalTheme } from '$lib/utils/theme';
  import { ptySpawn, ptyWrite, ptyResize, ptyKill, ptyGetCwd, onPtyOutput, onPtyExit } from '$lib/utils/ipc';
  import { SHELL_INTEGRATION_LINE } from '$lib/utils/shell-integration';
  import type { PtySessionInfo, Theme } from '$lib/types';

  let { theme = null, fontSize = 14, shell = '', initialCwd = '', shellIntegration = false, suggestion = '', searchOpen = false, onsession, oncwd, oncommand, onsuggest, onexitcode }: {
    theme?: Theme | null;
    fontSize?: number;
    shell?: string;
    initialCwd?: string;
    shellIntegration?: boolean;
    suggestion?: string;
    searchOpen?: boolean;
    onsession?: (sessionId: string) => void;
    oncwd?: (path: string) => void;
    oncommand?: (cmd: string) => void;
    onsuggest?: (partial: string) => void;
    onexitcode?: (code: number) => void;
  } = $props();

  let container: HTMLDivElement;
  let xterm: XTerm;
  let fitAddon: FitAddon;

  $effect(() => {
    const t = theme;
    untrack(() => {
      if (xterm && t?.terminal) {
        xterm.options.theme = getTerminalTheme(t);
      }
    });
  });
  let session: PtySessionInfo | null = null;
  let searchAddon: SearchAddon | null = null;
  let searchQuery = $state('');
  let searchInput = $state<HTMLInputElement | undefined>(undefined);
  let typedBuffer = $state('');
  let ghost = '';
  $effect(() => { ghost = suggestion; });
  let suggestTimer: ReturnType<typeof setTimeout> | null = null;

  $effect(() => {
    if (searchOpen) searchInput?.focus();
  });

  function runSearch(forward: boolean) {
    if (!searchAddon || !searchQuery) return;
    const opts = { caseSensitive: false };
    if (forward) searchAddon.findNext(searchQuery, opts);
    else searchAddon.findPrevious(searchQuery, opts);
  }
  let unlistenOutput: (() => void) | null = null;
  let unlistenExit: (() => void) | null = null;
  let resizeObserver: ResizeObserver | null = null;

  onMount(async () => {
    const termTheme = theme?.terminal ? {
      background: theme.terminal.background,
      foreground: theme.terminal.foreground,
      cursor: theme.terminal.cursor,
      selectionBackground: theme.terminal.selectionBackground,
      black: theme.terminal.black,
      red: theme.terminal.red,
      green: theme.terminal.green,
      yellow: theme.terminal.yellow,
      blue: theme.terminal.blue,
      magenta: theme.terminal.magenta,
      cyan: theme.terminal.cyan,
      white: theme.terminal.white,
      brightBlack: theme.terminal.brightBlack,
      brightRed: theme.terminal.brightRed,
      brightGreen: theme.terminal.brightGreen,
      brightYellow: theme.terminal.brightYellow,
      brightBlue: theme.terminal.brightBlue,
      brightMagenta: theme.terminal.brightMagenta,
      brightCyan: theme.terminal.brightCyan,
      brightWhite: theme.terminal.brightWhite,
    } : {
      background: '#091833',
      foreground: '#00d4ff',
      cursor: '#00ffff',
      selectionBackground: 'rgba(0, 212, 255, 0.3)',
    };

    xterm = new XTerm({
      theme: termTheme,
      fontSize,
      fontFamily: "'Fira Code', 'Cascadia Code', 'JetBrains Mono', monospace",
      cursorBlink: true,
      cursorStyle: 'block',
      scrollback: 10000,
      allowTransparency: true,
      drawBoldTextInBrightColors: true,
      macOptionIsMeta: true,
    });

    fitAddon = new FitAddon();
    xterm.loadAddon(fitAddon);
    xterm.loadAddon(new WebLinksAddon());
    searchAddon = new SearchAddon();
    xterm.loadAddon(searchAddon);

    xterm.open(container);

    // OSC 7: shell reports CWD on directory change (zsh/bash on macOS)
    xterm.parser.registerOscHandler(7, (data) => {
      try {
        const url = new URL(data);
        oncwd?.(decodeURIComponent(url.pathname));
      } catch {
        const match = data.match(/file:\/\/[^/]*(\/.*)/);
        if (match) oncwd?.(decodeURIComponent(match[1]));
      }
      return false;
    });

    xterm.parser.registerOscHandler(133, (data) => {
      if (data.startsWith('D')) {
        const raw = data.split(';')[1];
        const code = raw === undefined || raw === '' ? 0 : Number.parseInt(raw, 10);
        if (!Number.isNaN(code)) onexitcode?.(code);
      }
      return true;
    });

    try {
      xterm.loadAddon(new WebglAddon());
    } catch {
      // WebGL not available, fall back to canvas
    }

    fitAddon.fit();

    try {
      session = await ptySpawn(xterm.rows, xterm.cols, shell || undefined, initialCwd || undefined);
      onsession?.(session.id);
      if (shellIntegration && session) {
        const sid = session.id;
        setTimeout(() => { ptyWrite(sid, SHELL_INTEGRATION_LINE + '\n'); }, 500);
      }

      unlistenOutput = await onPtyOutput((data) => {
        if (data.session_id === session?.id) {
          xterm.write(data.data);
        }
      });

      unlistenExit = await onPtyExit((sid) => {
        if (sid === session?.id) {
          xterm.write('\r\n\x1b[31m[Process exited]\x1b[0m\r\n');
        }
      });

      let cwdTimer: ReturnType<typeof setTimeout> | null = null;

      const scheduleSuggest = () => {
        if (suggestTimer) clearTimeout(suggestTimer);
        const partial = typedBuffer;
        if (partial.trim().length < 2) {
          onsuggest?.('');
          return;
        }
        suggestTimer = setTimeout(() => onsuggest?.(partial), 900);
      };

      xterm.onData((data) => {
        if ((data === '\t' || data === '\x1b[C') && ghost && typedBuffer && ghost.startsWith(typedBuffer) && ghost.length > typedBuffer.length) {
          const rest = ghost.slice(typedBuffer.length);
          typedBuffer += rest;
          if (session) ptyWrite(session.id, rest);
          onsuggest?.('');
          return;
        }

        if (data === '\r' || data === '\n') {
          const cmd = typedBuffer.trim();
          if (cmd) oncommand?.(cmd);
          typedBuffer = '';
          onsuggest?.('');
        } else if (data === '\u007f') {
          typedBuffer = typedBuffer.slice(0, -1);
          scheduleSuggest();
        } else if (data === '\u0003') {
          typedBuffer = '';
          onsuggest?.('');
        } else if (data.startsWith('\x1b')) {
          typedBuffer = '';
          onsuggest?.('');
        } else {
          for (const ch of data) {
            if (ch >= ' ' && ch <= '~') typedBuffer += ch;
          }
          scheduleSuggest();
        }

        if (session) {
          ptyWrite(session.id, data);
          // After Enter key, check CWD after a short delay (fallback for no OSC 7)
          if (data === '\r' || data === '\n') {
            if (cwdTimer) clearTimeout(cwdTimer);
            cwdTimer = setTimeout(async () => {
              try {
                if (session) {
                  const cwd = await ptyGetCwd(session.id);
                  if (cwd) oncwd?.(cwd);
                }
              } catch {}
            }, 500);
          }
        }
      });

      xterm.onResize(({ rows, cols }) => {
        if (session) {
          ptyResize(session.id, rows, cols);
        }
      });
    } catch (e) {
      xterm.write(`\x1b[31mFailed to spawn terminal: ${e}\x1b[0m\r\n`);
    }

    resizeObserver = new ResizeObserver(() => {
      fitAddon.fit();
    });
    resizeObserver.observe(container);
  });

  onDestroy(() => {
    if (suggestTimer) clearTimeout(suggestTimer);
    if (session) ptyKill(session.id);
    unlistenOutput?.();
    unlistenExit?.();
    resizeObserver?.disconnect();
    xterm?.dispose();
  });
</script>

<div style="position:relative;width:100%;height:100%;">
  <div bind:this={container} class="w-full h-full"></div>
  {#if searchOpen}
    <div style="position:absolute;top:8px;right:8px;display:flex;gap:4px;z-index:5;background:var(--color-bg-secondary);border:1px solid var(--color-primary);padding:4px;">
      <input
        bind:this={searchInput}
        bind:value={searchQuery}
        placeholder="Search"
        onkeydown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); runSearch(!e.shiftKey); }
          e.stopPropagation();
        }}
        style="width:180px;background:var(--color-bg-primary);border:1px solid var(--color-border);color:var(--color-text-bright);font-size:11px;padding:3px 6px;outline:none;"
      />
      <button type="button" style="font-size:10px;padding:2px 6px;background:var(--color-primary);color:var(--color-bg-primary);border:none;cursor:pointer;" onclick={() => runSearch(false)}>↑</button>
      <button type="button" style="font-size:10px;padding:2px 6px;background:var(--color-primary);color:var(--color-bg-primary);border:none;cursor:pointer;" onclick={() => runSearch(true)}>↓</button>
    </div>
  {/if}
  {#if suggestion && typedBuffer && suggestion.startsWith(typedBuffer) && suggestion !== typedBuffer}
    <div style="position:absolute;left:8px;bottom:8px;max-width:80%;z-index:5;background:var(--color-bg-secondary);border:1px solid var(--color-border);color:var(--color-text);font-size:11px;padding:3px 8px;opacity:0.9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
      <span style="opacity:0.45;">{typedBuffer}</span><span style="color:var(--color-text-bright);">{suggestion.slice(typedBuffer.length)}</span>
      <span style="margin-left:8px;font-size:9px;letter-spacing:1px;color:var(--color-primary);">TAB</span>
    </div>
  {/if}
</div>

<style>
  :global(.xterm) {
    padding: 4px;
    height: 100%;
  }
  :global(.xterm-viewport) {
    overflow-y: auto !important;
  }
  :global(.xterm-viewport::-webkit-scrollbar) {
    width: 4px;
  }
  :global(.xterm-viewport::-webkit-scrollbar-thumb) {
    background: var(--color-border);
    border-radius: 2px;
  }
</style>
