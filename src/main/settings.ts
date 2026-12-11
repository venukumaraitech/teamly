import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { userInfo } from 'node:os'
import { join } from 'node:path'
import type { SecretName, Settings, SettingsPatch } from '@shared/types'

export const NIM_BASE_URL = 'https://integrate.api.nvidia.com/v1'
export const DEFAULT_MODEL = 'moonshotai/kimi-k3.1-pro'

/** Encrypts secrets at rest. In the app this wraps Electron's safeStorage (OS keychain). */
export interface SecretBox {
  encrypt(plain: string): string
  decrypt(cipher: string): string
}

interface StoredSettings {
  nimBaseUrl: string
  defaultModel: string
  memoryMode: 'local' | 'platform'
  apiPort: number
  onboarded: boolean
  responseLanguage: string
  selfEvolve: boolean
  launchAtLogin: boolean
  keepAwake: boolean
  userName: string
}

/** The computer's login name, shown until the person sets their own. */
function osUser(): string {
  try {
    const n = userInfo().username
    return n.charAt(0).toUpperCase() + n.slice(1)
  } catch {
    return 'You'
  }
}

const DEFAULTS: StoredSettings = {
  nimBaseUrl: NIM_BASE_URL,
  defaultModel: DEFAULT_MODEL,
  memoryMode: 'local',
  apiPort: 4517,
  onboarded: false,
  responseLanguage: 'auto',
  selfEvolve: true,
  launchAtLogin: false,
  keepAwake: true,
  userName: ''
}

/**
 * Settings live in <workspace>/settings.json. Secrets (BYOK keys) live in
 * <workspace>/secrets.json, each value encrypted with the OS keychain.
 */
export class SettingsStore {
  private data: StoredSettings
  private secrets: Partial<Record<SecretName, string>>

  constructor(
    readonly workspaceDir: string,
    readonly box: SecretBox
  ) {
    mkdirSync(workspaceDir, { recursive: true })
    this.data = { ...DEFAULTS, ...this.read<StoredSettings>('settings.json', DEFAULTS) }
    this.secrets = this.read('secrets.json', {})
  }

  private read<T>(file: string, fallback: T): T {
    const p = join(this.workspaceDir, file)
    if (!existsSync(p)) return fallback
    try {
      return JSON.parse(readFileSync(p, 'utf8')) as T
    } catch {
      return fallback
    }
  }

  private write(file: string, value: unknown, mode?: number): void {
    writeFileSync(join(this.workspaceDir, file), JSON.stringify(value, null, 2), { encoding: 'utf8', mode })
  }

  get(): StoredSettings {
    return { ...this.data }
  }

  secret(name: SecretName): string | null {
    const c = this.secrets[name]
    if (!c) return null
    try {
      return this.box.decrypt(c)
    } catch {
      return null
    }
  }

  setSecret(name: SecretName, value: string): void {
    if (value) this.secrets[name] = this.box.encrypt(value)
    else delete this.secrets[name]
    this.write('secrets.json', this.secrets, 0o600)
  }

  update(patch: SettingsPatch): void {
    const { secrets, ...rest } = patch
    this.data = { ...this.data, ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)) }
    this.write('settings.json', this.data)
    if (secrets) {
      for (const [k, v] of Object.entries(secrets)) {
        if (v !== undefined) this.setSecret(k as SecretName, v.trim())
      }
    }
  }

  /** The view sent to the UI: never includes secret values. */
  view(): Settings {
    const has = (n: SecretName): boolean => !!this.secrets[n]
    return {
      workspaceDir: this.workspaceDir,
      nimBaseUrl: this.data.nimBaseUrl,
      defaultModel: this.data.defaultModel,
      memoryMode: this.data.memoryMode,
      apiPort: this.data.apiPort,
      onboarded: this.data.onboarded,
      responseLanguage: this.data.responseLanguage,
      selfEvolve: this.data.selfEvolve,
      launchAtLogin: this.data.launchAtLogin,
      keepAwake: this.data.keepAwake,
      userName: this.data.userName || osUser(),
      hasNimKey: has('nimKey'),
      hasSlackBotToken: has('slackBotToken'),
      hasSlackAppToken: has('slackAppToken'),
      hasGithubToken: has('githubToken'),
      hasMem0Key: has('mem0Key'),
      hasApiToken: has('apiToken')
    }
  }
}
