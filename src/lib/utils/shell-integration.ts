/** One-shot zsh/bash hooks that emit OSC 133 prompt and exit markers. */
export const SHELL_INTEGRATION_LINE =
  `if [ -n "$ZSH_VERSION" ]; then nexterm_preexec(){ printf '\\033]133;C\\007'; }; nexterm_precmd(){ printf '\\033]133;D;%s\\007\\033]133;A\\007' "$?"; }; autoload -Uz add-zsh-hook 2>/dev/null; add-zsh-hook preexec nexterm_preexec; add-zsh-hook precmd nexterm_precmd; elif [ -n "$BASH_VERSION" ]; then nexterm_prompt(){ printf '\\033]133;D;%s\\007\\033]133;A\\007' "$?"; }; PROMPT_COMMAND="nexterm_prompt\${PROMPT_COMMAND:+;\$PROMPT_COMMAND}"; fi`;

const DANGEROUS = /\brm\s+(-[^\s]*f[^\s]*|-rf|--force)|kubectl\s+delete|docker\s+(rm|system\s+prune)|git\s+push\b[^\n]*--force|git\s+reset\s+--hard|mkfs\b|dd\s+if=|shutdown\b|reboot\b|DROP\s+TABLE|truncate\s+|chmod\s+-R\s+777|:\(\)\s*\{/i;

export function isDangerousCommand(cmd: string): boolean {
  return DANGEROUS.test(cmd);
}
