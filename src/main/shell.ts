import { spawn } from 'node:child_process'
import { truncate } from './util'

export interface RiskRule {
  id: string
  category: 'Destructive' | 'System' | 'Code execution' | 'Network' | 'Sensitive files' | 'Privilege'
  level: 'critical' | 'high'
  label: string
  pattern: RegExp
}

/**
 * Commands that pause for a person's approval when a teammate's risky-command check is on.
 * They cover POSIX shells and PowerShell/cmd, since teammates run on Windows, macOS and Linux.
 */
export const RISK_RULES: RiskRule[] = [
  { id: 'fs_destruction', category: 'Destructive', level: 'critical', label: 'Formats or wipes a disk', pattern: /\b(mkfs(\.\w+)?|diskpart|format-volume|clear-disk|wipefs|shred)\b|\bdd\s+[^|]*\bof=\/dev\/|\bformat\s+[a-z]:|\bcipher\s+\/w/i },
  { id: 'delete', category: 'Destructive', level: 'high', label: 'Deletes files or folders', pattern: /(^|[;&|(]\s*|\s)(rm|rmdir|rd|del|erase|remove-item|ri)\s/i },
  { id: 'move', category: 'Destructive', level: 'high', label: 'Moves or overwrites files', pattern: /(^|[;&|(]\s*|\s)(mv|move|move-item|ren|rename-item)\s/i },
  { id: 'git_rewrite', category: 'Destructive', level: 'high', label: 'Rewrites or discards git history', pattern: /\bgit\s+(push\s+[^;&|]*(--force|-f\b)|reset\s+--hard|clean\s+-[a-z]*f|branch\s+-D)/i },
  { id: 'fork_bomb', category: 'System', level: 'critical', label: 'Fork bomb or mass process kill', pattern: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}|\bkill\s+-9\s+-1\b/ },
  { id: 'reboot', category: 'System', level: 'critical', label: 'Shuts down or restarts the computer', pattern: /\b(shutdown|reboot|poweroff|halt|restart-computer|stop-computer)\b/i },
  { id: 'service', category: 'System', level: 'high', label: 'Stops or changes system services', pattern: /\bsystemctl\s+(stop|restart|disable|mask)|\bservice\s+\S+\s+(stop|restart)|\bsc(\.exe)?\s+(stop|delete|config)\b|\b(stop|restart|set)-service\b|\blaunchctl\s+(unload|remove|bootout)/i },
  { id: 'process_kill', category: 'System', level: 'high', label: 'Kills processes', pattern: /\b(kill|killall|pkill|taskkill|stop-process)\b/i },
  { id: 'pipe_to_shell', category: 'Code execution', level: 'critical', label: 'Downloads and runs code in one step', pattern: /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^\n]*\|\s*(sudo\s+)?(ba|z|da)?sh\b|\b(iex|invoke-expression)\b/i },
  { id: 'obfuscated', category: 'Code execution', level: 'high', label: 'Runs encoded or hidden commands', pattern: /base64\s+(-d|--decode)[^\n]*\|\s*(ba|z)?sh|-enc(odedcommand)?\s+[a-z0-9+/=]{16,}|frombase64string/i },
  { id: 'control_chars', category: 'Code execution', level: 'critical', label: 'Contains hidden control characters', pattern: /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u200b-\u200f\u2028\u2029]/ },
  { id: 'reverse_shell', category: 'Network', level: 'critical', label: 'Opens a reverse shell or tunnel', pattern: /\/dev\/tcp\/|\bnc(at)?\s+[^\n]*\s-[a-z]*e\b|\bbash\s+-i\s*>&|\bsocat\b[^\n]*exec:/i },
  { id: 'metadata', category: 'Network', level: 'high', label: 'Reaches cloud metadata or loopback services', pattern: /169\.254\.169\.254|metadata\.google\.internal/i },
  { id: 'system_files', category: 'Sensitive files', level: 'high', label: 'Touches SSH keys, sudoers, cron or the registry', pattern: /(\.ssh[\\/]|authorized_keys|id_rsa|id_ed25519|\/etc\/(sudoers|shadow|passwd)|\bcrontab\b|\bschtasks\s+\/(create|delete|change)|\breg(\.exe)?\s+(add|delete|import)|\b(set|new|remove)-itemproperty\b)/i },
  { id: 'env_secrets', category: 'Sensitive files', level: 'high', label: 'Reads environment secrets of other processes', pattern: /\/proc\/[^/\s]+\/environ/i },
  { id: 'privilege', category: 'Privilege', level: 'critical', label: 'Asks for admin or root rights', pattern: /(^|[;&|(]\s*|\s)(sudo|su|doas|pkexec|runas)(\s|$)|-verb\s+runas/i },
  { id: 'permissions', category: 'Privilege', level: 'high', label: 'Opens up file permissions', pattern: /\bchmod\s+(-R\s+)?0?777\b|\bchattr\s+\+i\b|\bicacls\b[^\n]*\/grant\s+everyone/i }
]

/** Returns the rules a command trips, most severe first. */
export function detectRisk(command: string): RiskRule[] {
  const hits = RISK_RULES.filter((r) => r.pattern.test(command))
  return hits.sort((a, b) => (a.level === b.level ? 0 : a.level === 'critical' ? -1 : 1))
}

export interface CommandResult {
  code: number | null
  output: string
  timedOut: boolean
}

/** Runs a command in the system shell (PowerShell on Windows, sh elsewhere) and returns combined output. */
export function runCommand(command: string, cwd: string, timeoutSec = 120): Promise<CommandResult> {
  const isWin = process.platform === 'win32'
  const [bin, args] = isWin
    ? ['powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command]]
    : ['/bin/sh', ['-c', command]]
  return new Promise((resolve) => {
    let out = ''
    let timedOut = false
    const child = spawn(bin, args, { cwd, env: process.env, windowsHide: true })
    const add = (b: Buffer): void => {
      if (out.length < 200_000) out += b.toString('utf8')
    }
    child.stdout.on('data', add)
    child.stderr.on('data', add)
    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
    }, Math.min(Math.max(timeoutSec, 1), 600) * 1000)
    child.on('error', (err) => {
      clearTimeout(timer)
      resolve({ code: null, output: err.message, timedOut })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code, output: truncate(out, 30_000), timedOut })
    })
  })
}
