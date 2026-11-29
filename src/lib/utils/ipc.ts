import type {
  PtySessionInfo,
  PtyOutput,
  CpuInfo,
  MemoryInfo,
  NetworkInfo,
  ProcessInfo,
  DiskInfo,
  FileEntry,
  ContainerInfo,
  ImageInfo,
  GitBranch,
  GitCommit,
  GitStatus,
  FileDiff,
  SSHProfile,
  PluginInfo,
  AIRequest,
  AIResponse,
  K8sContext,
  K8sPod,
  K8sDeployment,
  K8sService,
  K8sNamespace,
  K8sEvent,
} from '$lib/types';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { listen as tauriListen } from '@tauri-apps/api/event';

function hasTauri(): boolean {
  return typeof window !== 'undefined' &&
    typeof (window as any).__TAURI_INTERNALS__ !== 'undefined';
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!hasTauri()) throw new Error(`Not running in Tauri`);
  return tauriInvoke<T>(cmd, args);
}

async function listen<T>(event: string, handler: (ev: { payload: T }) => void): Promise<() => void> {
  if (!hasTauri()) return () => {};
  return tauriListen<T>(event, handler);
}

// PTY Commands
export const ptySpawn = (
  rows: number,
  cols: number,
  shell?: string,
  cwd?: string,
  env?: Record<string, string>,
) => invoke<PtySessionInfo>('pty_spawn', {
  rows,
  cols,
  shell: shell || null,
  cwd: cwd || null,
  env: env || null,
});

export const ptyWrite = (sessionId: string, data: string) =>
  invoke<void>('pty_write', { sessionId, data });

export const ptyResize = (sessionId: string, rows: number, cols: number) =>
  invoke<void>('pty_resize', { sessionId, rows, cols });

export const ptyKill = (sessionId: string) =>
  invoke<void>('pty_kill', { sessionId });

export const getDefaultShell = () =>
  invoke<string>('get_default_shell_cmd');

export const ptyGetCwd = (sessionId: string) =>
  invoke<string>('pty_get_cwd', { sessionId });

export const onPtyOutput = (callback: (data: PtyOutput) => void) =>
  listen<PtyOutput>('pty-output', (event) => callback(event.payload));

export const onPtyExit = (callback: (sessionId: string) => void) =>
  listen<string>('pty-exit', (event) => callback(event.payload));

// System Commands
export const getCpuInfo = () => invoke<CpuInfo>('get_cpu_info');
export const getMemoryInfo = () => invoke<MemoryInfo>('get_memory_info');
export const getNetworkInfo = () => invoke<NetworkInfo>('get_network_info');
export const getProcesses = () => invoke<ProcessInfo[]>('get_processes');
export const getDiskInfo = () => invoke<DiskInfo[]>('get_disk_info');
export const getHostname = () => invoke<string>('get_hostname');
export const getOsInfo = () => invoke<string>('get_os_info');
export const getUptime = () => invoke<number>('get_uptime');
export const listDirectory = (path: string) => invoke<FileEntry[]>('list_directory', { path });
export const getHomeDir = () => invoke<string>('get_home_dir');

// Docker Commands
export const dockerListContainers = (all: boolean) =>
  invoke<ContainerInfo[]>('docker_list_containers', { all });
export const dockerStartContainer = (containerId: string) =>
  invoke<void>('docker_start_container', { containerId });
export const dockerStopContainer = (containerId: string) =>
  invoke<void>('docker_stop_container', { containerId });
export const dockerRestartContainer = (containerId: string) =>
  invoke<void>('docker_restart_container', { containerId });
export const dockerRemoveContainer = (containerId: string, force: boolean) =>
  invoke<void>('docker_remove_container', { containerId, force });
export const dockerIsAvailable = () => invoke<boolean>('docker_is_available');
export const dockerContainerLogs = (containerId: string, tail?: string) =>
  invoke<string>('docker_container_logs', { containerId, tail });
export const dockerListImages = () => invoke<ImageInfo[]>('docker_list_images');
export const dockerRemoveImage = (imageId: string, force: boolean) =>
  invoke<void>('docker_remove_image', { imageId, force });
export const dockerPrune = () => invoke<string>('docker_prune');

// Git Commands
export const gitGetBranches = (path: string) =>
  invoke<GitBranch[]>('git_get_branches', { path });
export const gitGetLog = (path: string, maxCount: number) =>
  invoke<GitCommit[]>('git_get_log', { path, maxCount });
export const gitGetStatus = (path: string) =>
  invoke<GitStatus>('git_get_status', { path });
export const gitGetDiff = (path: string, staged: boolean) =>
  invoke<FileDiff[]>('git_get_diff', { path, staged });
export const gitStageFile = (path: string, file: string) =>
  invoke<void>('git_stage_file', { path, file });
export const gitUnstageFile = (path: string, file: string) =>
  invoke<void>('git_unstage_file', { path, file });
export const gitCommit = (path: string, message: string) =>
  invoke<string>('git_commit', { path, message });
export const gitCheckoutBranch = (path: string, branch: string) =>
  invoke<void>('git_checkout_branch', { path, branch });

// SSH Commands
export const sshSaveProfile = (profile: SSHProfile) =>
  invoke<void>('ssh_save_profile', { profile });
export const sshGetProfiles = () => invoke<SSHProfile[]>('ssh_get_profiles');
export const sshDeleteProfile = (profileId: string) =>
  invoke<void>('ssh_delete_profile', { profileId });
export const sshImportConfig = () => invoke<SSHProfile[]>('ssh_import_config');

// Plugin Commands
export const pluginList = () => invoke<PluginInfo[]>('plugin_list');
export const pluginToggle = (pluginId: string, enabled: boolean) =>
  invoke<void>('plugin_toggle', { pluginId, enabled });
export const pluginScan = () => invoke<PluginInfo[]>('plugin_scan');

// AI Commands
export const aiQuery = (request: AIRequest) =>
  invoke<AIResponse>('ai_query', { request });
export const aiTranslateCommand = (
  prompt: string, provider: string, model: string, apiKey: string, shell: string
) => invoke<string>('ai_translate_command', { prompt, provider, model, apiKey, shell });
export const aiExplainCommand = (
  command: string, provider: string, model: string, apiKey: string
) => invoke<string>('ai_explain_command', { command, provider, model, apiKey });
export const aiAnalyzeError = (
  errorOutput: string, command: string, provider: string, model: string, apiKey: string
) => invoke<string>('ai_analyze_error', { errorOutput, command, provider, model, apiKey });

// Kubernetes Commands
export const k8sIsAvailable = () => invoke<boolean>('k8s_is_available');
export const k8sGetContexts = (kubeconfig?: string) =>
  invoke<K8sContext[]>('k8s_get_contexts', { kubeconfig: kubeconfig || null });
export const k8sSwitchContext = (contextName: string, kubeconfig?: string) =>
  invoke<void>('k8s_switch_context', { contextName, kubeconfig: kubeconfig || null });
export const k8sGetNamespaces = (kubeconfig?: string) =>
  invoke<K8sNamespace[]>('k8s_get_namespaces', { kubeconfig: kubeconfig || null });
export const k8sGetPods = (namespace: string, kubeconfig?: string) =>
  invoke<K8sPod[]>('k8s_get_pods', { namespace, kubeconfig: kubeconfig || null });
export const k8sGetDeployments = (namespace: string, kubeconfig?: string) =>
  invoke<K8sDeployment[]>('k8s_get_deployments', { namespace, kubeconfig: kubeconfig || null });
export const k8sGetServices = (namespace: string, kubeconfig?: string) =>
  invoke<K8sService[]>('k8s_get_services', { namespace, kubeconfig: kubeconfig || null });
export const k8sScaleDeployment = (namespace: string, name: string, replicas: number, kubeconfig?: string) =>
  invoke<void>('k8s_scale_deployment', { namespace, name, replicas, kubeconfig: kubeconfig || null });
export const k8sRestartDeployment = (namespace: string, name: string, kubeconfig?: string) =>
  invoke<void>('k8s_restart_deployment', { namespace, name, kubeconfig: kubeconfig || null });
export const k8sDeletePod = (namespace: string, name: string, kubeconfig?: string) =>
  invoke<void>('k8s_delete_pod', { namespace, name, kubeconfig: kubeconfig || null });
export const k8sOcLogin = (apiUrl: string, username: string, password: string, insecureSkipTls: boolean) =>
  invoke<string>('k8s_oc_login', { apiUrl, username, password, insecureSkipTls });
export const k8sOcIsAvailable = () => invoke<boolean>('k8s_oc_is_available');
export const k8sGetContextsForKubeconfig = (kubeconfigPath: string) =>
  invoke<K8sContext[]>('k8s_get_contexts_for_kubeconfig', { kubeconfigPath });
export const k8sGetEvents = (namespace: string, kubeconfig?: string) =>
  invoke<K8sEvent[]>('k8s_get_events', { namespace, kubeconfig: kubeconfig || null });

export const secretSet = (account: string, secret: string) =>
  invoke<void>('secret_set', { account, secret });
export const secretGet = (account: string) =>
  invoke<string>('secret_get', { account });
export const secretDelete = (account: string) =>
  invoke<void>('secret_delete', { account });
export const mcpListTools = (command: string) =>
  invoke<string[]>('mcp_list_tools', { command });

// Updater Commands
export const downloadUpdate = (url: string, filename: string) =>
  invoke<string>('download_update', { url, filename });
export const installAndRestart = (dmgPath: string) =>
  invoke<void>('install_and_restart', { dmgPath });
