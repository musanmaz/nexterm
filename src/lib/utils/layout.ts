export interface SavedTab {
  title: string;
  cwd?: string;
  profileId?: string;
  shell?: string;
  startupCommand?: string;
}

export interface SavedLayout {
  tabs: SavedTab[];
  split: { direction: 'horizontal' | 'vertical'; primary: number; index: number; ratio: number } | null;
}

const KEY = 'nexterm-layout';

export function loadLayout(): SavedLayout | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedLayout;
    if (!parsed || !Array.isArray(parsed.tabs)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLayout(layout: SavedLayout) {
  try {
    localStorage.setItem(KEY, JSON.stringify(layout));
  } catch { /* noop */ }
}
