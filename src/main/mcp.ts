import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { join } from 'node:path'
import { UnauthorizedError, type OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { OAuthClientInformationMixed, OAuthClientMetadata, OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js'
import type { MarketConnector, McpServer, McpServerInput, McpStatus, McpTool, Teammate } from '@shared/types'
import type { SecretBox } from './settings'
import type { Store } from './store'
import { CATALOG } from './catalog'
import { newId, truncate } from './util'

/** The official, free MCP Registry. No key needed. */
const REGISTRY_API = 'https://registry.modelcontextprotocol.io/v0.1/servers'

/** A teammate is given a whole connector with this entry in its tools list; the same entry in approvalTools gates its write tools. */
export const connectorKey = (serverId: string): string => `mcp:${serverId}`

/** Browser sign-in for remote connectors comes back to this fixed local address, so registrations stay valid. */
const OAUTH_PORT = 47821
const REDIRECT_URL = `http://127.0.0.1:${OAUTH_PORT}/oauth/callback`
const SIGN_IN_TIMEOUT_MS = 5 * 60_000

interface OAuthState {
  client?: OAuthClientInformationMixed
  tokens?: OAuthTokens
  verifier?: string
}

/** Keeps one connector's OAuth client registration, tokens and PKCE verifier, encrypted, in connectors.json. */
class SignIn implements OAuthClientProvider {
  authUrl: URL | null = null
  constructor(
    private readonly read: () => OAuthState,
    private readonly write: (s: OAuthState) => void,
    private readonly stateToken: string
  ) {}
  get redirectUrl(): string {
    return REDIRECT_URL
  }
  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: 'Teamly',
      redirect_uris: [REDIRECT_URL],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none'
    }
  }
  state(): string {
    return this.stateToken
  }
  clientInformation(): OAuthClientInformationMixed | undefined {
    return this.read().client
  }
  saveClientInformation(client: OAuthClientInformationMixed): void {
    this.write({ ...this.read(), client })
  }
  tokens(): OAuthTokens | undefined {
    return this.read().tokens
  }
  saveTokens(tokens: OAuthTokens): void {
    this.write({ ...this.read(), tokens })
  }
  redirectToAuthorization(url: URL): void {
    // Opened only when the user presses "Sign in", never on startup.
    this.authUrl = url
  }
  saveCodeVerifier(verifier: string): void {
    this.write({ ...this.read(), verifier })
  }
  codeVerifier(): string {
    const v = this.read().verifier
    if (!v) throw new Error('Sign-in was not started.')
    return v
  }
  invalidateCredentials(scope: 'all' | 'client' | 'tokens' | 'verifier' | 'discovery'): void {
    const cur = { ...this.read() }
    if (scope === 'all') return this.write({})
    if (scope === 'client') delete cur.client
    if (scope === 'tokens') delete cur.tokens
    if (scope === 'verifier') delete cur.verifier
    this.write(cur)
  }
}

type HttpTransport = StreamableHTTPClientTransport | SSEClientTransport

interface StoredServer extends Omit<McpServer, 'secretKeys' | 'signedIn'> {
  /** Encrypted env vars (stdio) or headers (http). */
  secrets: Record<string, string>
  /** Encrypted OAuthState JSON for connectors that sign in through the browser. */
  oauth?: string
}

interface Live {
  client: Client | null
  status: McpStatus
  /** Each tool's JSON input schema, passed to the model as-is. */
  schemas: Map<string, Record<string, unknown>>
}

interface RegistryEntry {
  server: {
    name: string
    title?: string
    description?: string
    version?: string
    websiteUrl?: string
    repository?: { url?: string }
    remotes?: { type: string; url: string; headers?: { name: string; description?: string; isRequired?: boolean; isSecret?: boolean }[] }[]
    packages?: {
      registryType: string
      identifier: string
      version?: string
      runtimeHint?: string
      transport?: { type: string }
      environmentVariables?: { name: string; description?: string; isRequired?: boolean; isSecret?: boolean }[]
    }[]
  }
}

/** Makes a function name the model can call: mcp__<server>__<tool>, letters/digits/_/- only, 64 chars max. */
function toolFnName(server: string, tool: string): string {
  const clean = (s: string): string => s.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '')
  return `mcp__${clean(server).slice(0, 20)}__${clean(tool)}`.slice(0, 64)
}

/**
 * Connects Teamly to MCP servers ("connectors") and hands their tools to teammates.
 * Config lives in <workspace>/connectors.json; header and env values are encrypted with the OS keychain.
 */
export class McpManager {
  private servers: StoredServer[] = []
  private live = new Map<string, Live>()
  private fnIndex = new Map<string, { serverId: string; tool: string }>()
  /** Connectors waiting for the user to sign in: the transport that will finish it and where to send the browser. */
  private pending = new Map<string, { transport: HttpTransport; url: URL; state: string }>()
  private callbackServer: Server | null = null
  private waiters = new Map<string, (r: { code?: string; error?: string }) => void>()

  constructor(
    private readonly workspaceDir: string,
    private readonly box: SecretBox,
    private readonly store: Store,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly openUrl: (url: string) => void = () => undefined
  ) {
    const p = this.file()
    if (existsSync(p)) {
      try {
        this.servers = JSON.parse(readFileSync(p, 'utf8')) as StoredServer[]
      } catch {
        this.servers = []
      }
    }
  }

  private file(): string {
    return join(this.workspaceDir, 'connectors.json')
  }

  private save(): void {
    writeFileSync(this.file(), JSON.stringify(this.servers, null, 2), { encoding: 'utf8', mode: 0o600 })
  }

  private view(s: StoredServer): McpServer {
    const { secrets, oauth, ...rest } = s
    return { ...rest, secretKeys: Object.keys(secrets), signedIn: !!oauth && !!this.readOAuth(s).tokens }
  }

  private readOAuth(s: StoredServer): OAuthState {
    if (!s.oauth) return {}
    try {
      return JSON.parse(this.box.decrypt(s.oauth)) as OAuthState
    } catch {
      return {}
    }
  }

  private writeOAuth(id: string, state: OAuthState): void {
    const s = this.servers.find((x) => x.id === id)
    if (!s) return
    s.oauth = Object.keys(state).length ? this.box.encrypt(JSON.stringify(state)) : undefined
    this.save()
  }

  list(): McpServer[] {
    return this.servers.map((s) => this.view(s))
  }

  status(id: string): McpStatus {
    return this.live.get(id)?.status ?? { state: 'off', tools: [] }
  }

  statuses(): Record<string, McpStatus> {
    return Object.fromEntries(this.servers.map((s) => [s.id, this.status(s.id)]))
  }

  private setStatus(id: string, status: McpStatus, client: Client | null = null, schemas = new Map<string, Record<string, unknown>>()): void {
    this.live.set(id, { client, status, schemas })
    this.rebuildIndex()
    this.store.emit({ type: 'mcp', id, status })
  }

  private rebuildIndex(): void {
    this.fnIndex.clear()
    for (const s of this.servers) {
      for (const t of this.status(s.id).tools) this.fnIndex.set(toolFnName(s.name, t.name), { serverId: s.id, tool: t.name })
    }
  }

  async startAll(): Promise<void> {
    // Skip ones already connecting (e.g. just added on first run).
    await Promise.all(this.servers.filter((s) => s.enabled && !this.live.has(s.id)).map((s) => this.connect(s.id)))
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.live.values()].map((l) => l.client?.close().catch(() => undefined)))
    this.live.clear()
    for (const w of this.waiters.values()) w({ error: 'Teamly is closing.' })
    this.callbackServer?.close()
    this.callbackServer = null
  }

  async connect(id: string): Promise<void> {
    const s = this.servers.find((x) => x.id === id)
    if (!s) return
    await this.disconnect(id)
    if (!s.enabled) return
    this.setStatus(id, { state: 'connecting', tools: [] })
    const secrets = Object.fromEntries(Object.entries(s.secrets).map(([k, v]) => [k, this.box.decrypt(v)]))
    let signIn: SignIn | null = null
    let transport: HttpTransport | null = null
    try {
      const client = new Client({ name: 'teamly', version: '0.1.0' })
      if (s.transport === 'http') {
        if (!s.url) throw new Error('No URL set')
        // A connector given an Authorization header uses that; otherwise it can sign in through the browser.
        const hasAuthHeader = Object.keys(secrets).some((k) => k.toLowerCase() === 'authorization')
        if (!hasAuthHeader) signIn = new SignIn(() => this.readOAuth(s), (st) => this.writeOAuth(s.id, st), newId())
        const opts = { requestInit: { headers: secrets }, ...(signIn ? { authProvider: signIn } : {}) }
        const url = new URL(s.url)
        transport = /\/sse\/?$/.test(url.pathname) ? new SSEClientTransport(url, opts) : new StreamableHTTPClientTransport(url, opts)
        await client.connect(transport)
      } else {
        if (!s.command) throw new Error('No command set')
        // Placeholders like {FOLDER} in args are filled from the connector's settings.
        const args = s.args.map((a) => a.replace(/\{([A-Z_]+)\}/g, (m, k: string) => secrets[`{${k}}`] ?? m))
        const env = Object.fromEntries(Object.entries(secrets).filter(([k]) => !k.startsWith('{')))
        await client.connect(new StdioClientTransport({ command: s.command, args, env: { ...(process.env as Record<string, string>), ...env }, stderr: 'ignore' }))
      }
      const listed = await client.listTools()
      const tools: McpTool[] = listed.tools.map((t) => ({
        name: t.name,
        description: truncate(t.description ?? '', 900),
        readOnly: t.annotations?.readOnlyHint === true
      }))
      const schemas = new Map(listed.tools.map((t) => [t.name, t.inputSchema as Record<string, unknown>]))
      this.setStatus(id, { state: 'connected', tools }, client, schemas)
      this.store.log('connector.connected', `Connector "${s.name}" connected with ${tools.length} tool(s)`)
    } catch (err) {
      if (signIn?.authUrl && transport && (err instanceof UnauthorizedError || /unauthori[sz]ed|401/i.test((err as Error).message))) {
        this.pending.set(id, { transport, url: signIn.authUrl, state: signIn.state() })
        this.setStatus(id, { state: 'auth', error: `Sign in to ${s.name} to connect.`, tools: [] })
        return
      }
      this.setStatus(id, { state: 'error', error: (err as Error).message, tools: [] })
      this.store.log('connector.error', `Connector "${s.name}" failed: ${(err as Error).message}`)
    }
  }

  /** Opens the service's sign-in page in the browser, waits for it to come back, then connects. */
  async signIn(id: string): Promise<void> {
    if (!this.pending.has(id)) await this.connect(id)
    const p = this.pending.get(id)
    if (!p) return // connected without needing a sign-in
    await this.ensureCallbackServer()
    const result = await new Promise<{ code?: string; error?: string }>((resolve) => {
      const timer = setTimeout(() => resolve({ error: 'Sign-in timed out. Try again.' }), SIGN_IN_TIMEOUT_MS)
      this.waiters.set(p.state, (r) => {
        clearTimeout(timer)
        resolve(r)
      })
      this.openUrl(p.url.toString())
    })
    this.waiters.delete(p.state)
    this.pending.delete(id)
    if (!result.code) {
      this.setStatus(id, { state: 'auth', error: result.error ?? 'Sign-in was cancelled.', tools: [] })
      throw new Error(result.error ?? 'Sign-in was cancelled.')
    }
    await p.transport.finishAuth(result.code)
    await this.connect(id)
  }

  /** Forgets a connector's sign-in. */
  async signOut(id: string): Promise<void> {
    this.writeOAuth(id, {})
    await this.connect(id)
  }

  private ensureCallbackServer(): Promise<void> {
    if (this.callbackServer) return Promise.resolve()
    return new Promise((resolve, reject) => {
      const server = createServer((req, res) => {
        const u = new URL(req.url ?? '/', REDIRECT_URL)
        if (u.pathname !== '/oauth/callback') {
          res.writeHead(404).end()
          return
        }
        const state = u.searchParams.get('state') ?? ''
        const code = u.searchParams.get('code') ?? undefined
        const error = u.searchParams.get('error_description') ?? u.searchParams.get('error') ?? undefined
        const waiter = this.waiters.get(state)
        const ok = !!waiter && !!code
        res.writeHead(ok ? 200 : 400, { 'content-type': 'text/html; charset=utf-8' })
        res.end(
          `<!doctype html><meta charset="utf-8"><title>Teamly</title><body style="font:15px system-ui;display:grid;place-items:center;height:90vh;color:#111">` +
            `<div style="text-align:center"><h2>${ok ? 'Connected to Teamly' : 'Sign-in did not finish'}</h2><p>${ok ? 'You can close this tab and go back to Teamly.' : 'Go back to Teamly and try again.'}</p></div>`
        )
        waiter?.(code ? { code } : { error: error ?? 'Sign-in was cancelled.' })
        if (this.waiters.size <= 1) setTimeout(() => this.waiters.size === 0 && this.closeCallbackServer(), 1000)
      })
      server.once('error', (e) => reject(new Error(`Could not open the sign-in callback on port ${OAUTH_PORT}: ${e.message}`)))
      server.listen(OAUTH_PORT, '127.0.0.1', () => {
        this.callbackServer = server
        resolve()
      })
    })
  }

  private closeCallbackServer(): void {
    this.callbackServer?.close()
    this.callbackServer = null
  }

  async disconnect(id: string): Promise<void> {
    const l = this.live.get(id)
    if (l?.client) await l.client.close().catch(() => undefined)
    this.live.delete(id)
    this.rebuildIndex()
  }

  async saveServer(input: McpServerInput): Promise<McpServer> {
    if (!input.name.trim()) throw new Error('Give the connector a name.')
    if (input.transport === 'http' && !/^https?:\/\//.test(input.url ?? '')) throw new Error('Enter an http(s) URL.')
    if (input.transport === 'stdio' && !input.command?.trim()) throw new Error('Enter the command that starts the server.')
    const cur = input.id ? this.servers.find((s) => s.id === input.id) : undefined
    const secrets = { ...(cur?.secrets ?? {}) }
    for (const [k, v] of Object.entries(input.secrets)) {
      if (v === '') delete secrets[k]
      else secrets[k] = this.box.encrypt(v)
    }
    const next: StoredServer = {
      id: cur?.id ?? newId(),
      name: input.name.trim(),
      description: input.description,
      transport: input.transport,
      command: input.transport === 'stdio' ? input.command!.trim() : null,
      args: input.transport === 'stdio' ? input.args.filter(Boolean) : [],
      url: input.transport === 'http' ? input.url!.trim() : null,
      enabled: input.enabled,
      origin: input.origin,
      secrets,
      // Keep the browser sign-in unless the connector now points somewhere else.
      ...(cur?.oauth && cur.url === (input.url ?? '').trim() ? { oauth: cur.oauth } : {})
    }
    this.servers = cur ? this.servers.map((s) => (s.id === cur.id ? next : s)) : [...this.servers, next]
    this.save()
    void this.connect(next.id)
    return this.view(next)
  }

  async remove(id: string): Promise<void> {
    await this.disconnect(id)
    this.servers = this.servers.filter((s) => s.id !== id)
    this.save()
    const key = connectorKey(id)
    for (const t of this.store.listTeammates()) {
      if (t.tools.includes(key) || t.approvalTools.includes(key))
        this.store.updateTeammate(t.id, { tools: t.tools.filter((x) => x !== key), approvalTools: t.approvalTools.filter((x) => x !== key) })
    }
    this.store.emit({ type: 'mcp', id, status: { state: 'off', tools: [] } })
  }

  async setEnabled(id: string, enabled: boolean): Promise<void> {
    const s = this.servers.find((x) => x.id === id)
    if (!s) return
    s.enabled = enabled
    this.save()
    if (enabled) await this.connect(id)
    else {
      await this.disconnect(id)
      this.setStatus(id, { state: 'off', tools: [] })
    }
  }

  // ---------- for the agent ----------
  /** The function tools a teammate gets from its connectors. */
  toolsFor(t: Teammate): { name: string; description: string; parameters: Record<string, unknown> }[] {
    const out: { name: string; description: string; parameters: Record<string, unknown> }[] = []
    for (const s of this.servers) {
      if (!t.tools.includes(connectorKey(s.id))) continue
      const l = this.live.get(s.id)
      if (!l || l.status.state !== 'connected') continue
      for (const tool of l.status.tools) {
        out.push({
          name: toolFnName(s.name, tool.name),
          description: `[${s.name}] ${tool.description}`.slice(0, 1000),
          parameters: l.schemas.get(tool.name) ?? { type: 'object', properties: {} }
        })
      }
    }
    return out
  }

  /** Looks up a connector tool by the function name the model called. */
  lookup(fnName: string): { serverId: string; serverName: string; tool: McpTool } | null {
    const hit = this.fnIndex.get(fnName)
    if (!hit) return null
    const s = this.servers.find((x) => x.id === hit.serverId)
    const tool = this.status(hit.serverId).tools.find((x) => x.name === hit.tool)
    return s && tool ? { serverId: s.id, serverName: s.name, tool } : null
  }

  async call(serverId: string, tool: string, args: Record<string, unknown>): Promise<string> {
    const l = this.live.get(serverId)
    if (!l?.client || l.status.state !== 'connected') throw new Error('That connector is not connected.')
    const res = (await l.client.callTool({ name: tool, arguments: args })) as { content?: { type: string; text?: string; resource?: { text?: string } }[]; isError?: boolean }
    const text = (res.content ?? [])
      .map((c) => (c.type === 'text' ? c.text : c.type === 'resource' ? c.resource?.text : `[${c.type} content]`))
      .filter(Boolean)
      .join('\n')
    if (res.isError) throw new Error(text || 'The connector reported an error.')
    return text || '(no output)'
  }

  // ---------- Connector Market ----------
  private installedOrigins(): Set<string> {
    return new Set(this.servers.map((s) => s.origin).filter((x): x is string => !!x))
  }

  featured(): MarketConnector[] {
    const have = this.installedOrigins()
    return CATALOG.map((c) => ({ ...c, installed: have.has(c.id) }))
  }

  /** Adds catalogue connectors by id (used on first run). Skips ones already added. */
  async installCatalog(ids: string[]): Promise<McpServer[]> {
    const have = this.installedOrigins()
    const out: McpServer[] = []
    for (const id of ids) {
      const c = CATALOG.find((x) => x.id === id)
      if (!c?.install || have.has(id)) continue
      out.push(await this.saveServer({ ...c.install, secrets: {}, enabled: true }))
    }
    return out
  }

  /** Searches the official MCP Registry and keeps what Teamly can run (remote servers, npm and PyPI packages). */
  async searchRegistry(query: string): Promise<MarketConnector[]> {
    const q = query.trim()
    const url = `${REGISTRY_API}?limit=60&version=latest${q ? `&search=${encodeURIComponent(q)}` : ''}`
    const res = await this.fetchImpl(url, { headers: { 'user-agent': 'Teamly-desktop' } })
    if (!res.ok) throw new Error(`MCP Registry search failed (HTTP ${res.status})`)
    const data = (await res.json()) as { servers?: RegistryEntry[] }
    const have = this.installedOrigins()
    const seen = new Set<string>()
    const out: MarketConnector[] = []
    for (const { server: s } of data.servers ?? []) {
      if (seen.has(s.name)) continue
      seen.add(s.name)
      const title = s.title || s.name.split('/').pop()!.replace(/[-_]/g, ' ')
      const base = { name: title, description: s.description ?? '', origin: `registry:${s.name}` }
      let install: MarketConnector['install'] = null
      let inputs: MarketConnector['inputs'] = []
      const remote = s.remotes?.find((r) => r.type === 'streamable-http')
      const pkg = s.packages?.find((p) => (p.registryType === 'npm' || p.registryType === 'pypi') && (p.transport?.type ?? 'stdio') === 'stdio')
      if (remote) {
        install = { ...base, transport: 'http', command: null, args: [], url: remote.url }
        inputs = (remote.headers ?? []).map((h) => ({ name: h.name, description: h.description ?? '', required: !!h.isRequired, secret: !!h.isSecret }))
      } else if (pkg) {
        const id = pkg.version ? `${pkg.identifier}${pkg.registryType === 'npm' ? '@' : '=='}${pkg.version}` : pkg.identifier
        install =
          pkg.registryType === 'npm'
            ? { ...base, transport: 'stdio', command: 'npx', args: ['-y', id], url: null }
            : { ...base, transport: 'stdio', command: 'uvx', args: [id], url: null }
        inputs = (pkg.environmentVariables ?? []).map((e) => ({ name: e.name, description: e.description ?? '', required: !!e.isRequired, secret: !!e.isSecret }))
      }
      out.push({
        id: `registry:${s.name}`,
        name: title,
        description: s.description ?? '',
        category: 'MCP Registry',
        websiteUrl: s.websiteUrl ?? s.repository?.url ?? null,
        install,
        inputs,
        installed: have.has(`registry:${s.name}`),
        featured: false
      })
    }
    return out
  }
}
