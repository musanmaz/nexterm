import type { AppSettings, AIProvider } from '$lib/types';
import { secretGet, secretSet } from '$lib/utils/ipc';

const defaultSettings: AppSettings = {
  theme: 'tron',
  keyboardLayout: 'qwerty',
  audioEnabled: true,
  audioVolume: 0.5,
  fontSize: 14,
  shell: '',
  aiProvider: '',
  aiApiKey: '',
  aiModel: '',
  litellmBaseUrl: '',
  litellmApiKey: '',
  litellmModel: '',
  aiProviders: [],
  activeProviderId: '',
  terminalProfiles: [],
  shellIntegration: false,
  mcpCommand: '',
};

let settings = $state<AppSettings>({ ...defaultSettings });

export function getSettingsStore() {
  function update(partial: Partial<AppSettings>) {
    settings = { ...settings, ...partial };
    save();
  }

  function save() {
    const snapshot = JSON.parse(JSON.stringify(settings)) as AppSettings;
    try {
      localStorage.setItem('nexterm-settings', JSON.stringify(snapshot));
    } catch { /* noop */ }
    void moveKeysToKeychain(snapshot);
  }

  async function moveKeysToKeychain(snapshot: AppSettings) {
    let changed = false;
    const nextProviders: AIProvider[] = [];
    for (const provider of snapshot.aiProviders || []) {
      const key = provider.apiKey || '';
      if (key && !key.startsWith('keyring:')) {
        const account = `ai:${provider.id}`;
        try {
          await secretSet(account, key);
          nextProviders.push({ ...provider, apiKey: `keyring:${account}` });
          changed = true;
          continue;
        } catch { /* keep the key in local storage when the keychain is unavailable */ }
      }
      nextProviders.push(provider);
    }
    for (const field of ['aiApiKey', 'litellmApiKey'] as const) {
      const key = snapshot[field] || '';
      if (key && !key.startsWith('keyring:')) {
        const account = `legacy:${field}`;
        try {
          await secretSet(account, key);
          snapshot[field] = `keyring:${account}`;
          changed = true;
        } catch { /* plaintext fallback */ }
      }
    }
    if (!changed) return;
    snapshot.aiProviders = nextProviders;
    try {
      localStorage.setItem('nexterm-settings', JSON.stringify(snapshot));
    } catch { /* noop */ }
  }

  async function hydrateSecrets() {
    const providers: AIProvider[] = [];
    for (const provider of settings.aiProviders || []) {
      const key = provider.apiKey || '';
      if (key.startsWith('keyring:')) {
        try {
          const secret = await secretGet(key.slice('keyring:'.length));
          providers.push({ ...provider, apiKey: secret });
          continue;
        } catch { /* leave the reference in place */ }
      }
      providers.push(provider);
    }
    const next = { ...settings, aiProviders: providers };
    for (const field of ['aiApiKey', 'litellmApiKey'] as const) {
      const key = next[field] || '';
      if (key.startsWith('keyring:')) {
        try { next[field] = await secretGet(key.slice('keyring:'.length)); } catch { /* keep ref */ }
      }
    }
    settings = next;
  }

  function load() {
    try {
      const stored = localStorage.getItem('nexterm-settings');
      if (stored) {
        settings = { ...defaultSettings, ...JSON.parse(stored) };
      }
    } catch { /* noop */ }
  }

  function reset() {
    settings = { ...defaultSettings };
    save();
  }

  return {
    get current() { return settings; },
    update,
    load,
    save,
    reset,
    hydrateSecrets,
  };
}
