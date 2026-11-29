<script lang="ts">
  let { oncommand }: { oncommand?: (cmd: string) => void } = $props();

  interface Runbook { id: string; title: string; body: string; }

  let books = $state<Runbook[]>([]);
  let title = $state('');
  let body = $state('');
  let activeId = $state('');

  const active = $derived(books.find((b) => b.id === activeId) || null);

  function load() {
    try {
      const raw = localStorage.getItem('nexterm-runbooks');
      books = raw ? JSON.parse(raw) : [];
      activeId = books[0]?.id || '';
    } catch { books = []; }
  }
  function persist() {
    localStorage.setItem('nexterm-runbooks', JSON.stringify(books));
  }
  load();

  function add() {
    if (!title.trim() || !body.trim()) return;
    const book: Runbook = { id: crypto.randomUUID?.() || Math.random().toString(36).slice(2), title: title.trim(), body };
    books = [book, ...books];
    activeId = book.id;
    title = '';
    body = '';
    persist();
  }
  function remove(id: string) {
    books = books.filter((b) => b.id !== id);
    if (activeId === id) activeId = books[0]?.id || '';
    persist();
  }
  function commands(text: string): string[] {
    const cmds: string[] = [];
    const re = /```(?:bash|sh|shell|zsh)?\n([\s\S]*?)```/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      for (const line of m[1].split('\n')) {
        const clean = line.replace(/^\$\s*/, '').trim();
        if (clean && !clean.startsWith('#')) cmds.push(clean);
      }
    }
    return cmds;
  }
</script>

<div style="height:100%;display:flex;flex-direction:column;">
  <div style="padding:8px;border-bottom:1px solid var(--color-border);display:flex;flex-direction:column;gap:4px;">
    <span style="font-size:10px;letter-spacing:2px;color:var(--color-text);">RUNBOOKS</span>
    <input bind:value={title} placeholder="Title" style="background:var(--color-bg-primary);border:1px solid var(--color-border);color:var(--color-text);font-size:11px;padding:4px 6px;outline:none;" />
    <textarea bind:value={body} placeholder={"Markdown with ```bash blocks"} style="height:64px;resize:vertical;background:var(--color-bg-primary);border:1px solid var(--color-border);color:var(--color-text);font-size:10px;padding:4px 6px;outline:none;font-family:var(--font-mono);"></textarea>
    <button type="button" style="padding:4px;font-size:10px;letter-spacing:1px;background:var(--color-primary);color:var(--color-bg-primary);border:none;cursor:pointer;" onclick={add}>SAVE RUNBOOK</button>
  </div>
  <div style="flex:1;overflow-y:auto;">
    {#each books as book}
      <div style="border-bottom:1px solid var(--color-border);">
        <button type="button" style="width:100%;text-align:left;padding:6px 8px;background:{book.id === activeId ? 'var(--color-bg-panel)' : 'transparent'};border:none;color:var(--color-text-bright);cursor:pointer;font-size:11px;" onclick={() => activeId = book.id}>{book.title}</button>
      </div>
    {/each}
    {#if active}
      <div style="padding:8px;display:flex;flex-direction:column;gap:6px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:10px;color:var(--color-text);">{commands(active.body).length} commands</span>
          <button type="button" style="font-size:9px;padding:2px 6px;background:var(--color-error);color:#fff;border:none;cursor:pointer;" onclick={() => active && remove(active.id)}>DELETE</button>
        </div>
        <pre style="white-space:pre-wrap;font-size:10px;color:var(--color-text);margin:0;font-family:var(--font-mono);">{active.body}</pre>
        {#each commands(active.body) as cmd}
          <button type="button" style="text-align:left;font-size:10px;padding:4px 6px;background:var(--color-bg-primary);color:var(--color-text-bright);border:1px solid var(--color-border);cursor:pointer;" onclick={() => oncommand?.(cmd)} title={cmd}>▶ {cmd}</button>
        {/each}
      </div>
    {:else}
      <div style="padding:24px;text-align:center;font-size:10px;color:var(--color-text);opacity:0.5;">No runbooks yet</div>
    {/if}
  </div>
</div>
