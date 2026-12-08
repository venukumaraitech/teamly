import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { z } from 'zod'
import type { Teammate, ToolInfo } from '@shared/types'
import type { GitHubService } from './github'
import type { KnowledgeBase } from './knowledge'
import type { MemoryBackend } from './memory'
import { truncate } from './util'

/** Everything a tool may touch while it runs for one teammate. */
export interface ToolContext {
  teammate: Teammate
  /** The teammate's own folder inside the workspace. File tools can't leave it. */
  filesDir: string
  memory: () => MemoryBackend | null
  knowledge: KnowledgeBase | null
  github: () => GitHubService | null
  slackPost: ((channel: string, text: string, threadTs?: string) => Promise<string>) | null
  fetch: typeof fetch
}

export interface ToolDef<S extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string
  description: string
  group: 'Memory' | 'Knowledge' | 'Files' | 'Web' | 'GitHub' | 'Slack'
  /** Risky tools need approval by default when a teammate is created. */
  risky: boolean
  schema: S
  parameters: Record<string, unknown>
  /** One line shown in the approval inbox. */
  summarize: (input: z.infer<S>) => string
  run: (ctx: ToolContext, input: z.infer<S>) => Promise<string>
}

function def<S extends z.ZodTypeAny>(d: ToolDef<S>): ToolDef {
  return d as unknown as ToolDef
}

const str = (description: string): Record<string, unknown> => ({ type: 'string', description })
const obj = (properties: Record<string, unknown>, required: string[]): Record<string, unknown> => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false
})

/** Resolves a path inside the teammate's folder and refuses anything that escapes it. */
export function safePath(root: string, p: string): string {
  const target = resolve(root, p)
  const rel = relative(root, target)
  if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) {
    throw new Error('Path is outside this teammate\'s folder.')
  }
  return target
}

const needGithub = (ctx: ToolContext): GitHubService => {
  const g = ctx.github()
  if (!g) throw new Error('GitHub is not connected. Add a GitHub token in Settings → Connectors.')
  return g
}

const needMemory = (ctx: ToolContext): MemoryBackend => {
  const m = ctx.memory()
  if (!m) throw new Error('Memory is not available yet.')
  return m
}

export const TOOLS: ToolDef[] = [
  def({
    name: 'remember',
    description: 'Save a durable fact, preference or rule to your long-term memory so you can use it in later tasks.',
    group: 'Memory',
    risky: false,
    schema: z.object({ fact: z.string().min(1) }),
    parameters: obj({ fact: str('The fact to remember, written as a full sentence.') }, ['fact']),
    summarize: (i) => `Remember: ${truncate(i.fact, 120)}`,
    run: async (ctx, i) => {
      const items = await needMemory(ctx).add(ctx.teammate.id, i.fact)
      return items.length ? `Saved ${items.length} memory item(s).` : 'Nothing new to save; it was already known.'
    }
  }),
  def({
    name: 'recall',
    description: 'Search your long-term memory for facts, preferences and past decisions related to a query.',
    group: 'Memory',
    risky: false,
    schema: z.object({ query: z.string().min(1) }),
    parameters: obj({ query: str('What to look for.') }, ['query']),
    summarize: (i) => `Recall: ${i.query}`,
    run: async (ctx, i) => {
      const hits = await needMemory(ctx).search(ctx.teammate.id, i.query, 8)
      return hits.length ? hits.map((h) => `- ${h.memory}`).join('\n') : 'No related memories.'
    }
  }),
  def({
    name: 'search_knowledge',
    description: 'Search the team knowledge base (documents added in Teamly) for passages relevant to a question.',
    group: 'Knowledge',
    risky: false,
    schema: z.object({ query: z.string().min(1) }),
    parameters: obj({ query: str('The question or keywords.') }, ['query']),
    summarize: (i) => `Search knowledge: ${i.query}`,
    run: async (ctx, i) => {
      if (!ctx.knowledge) return 'The knowledge base is not ready.'
      const hits = await ctx.knowledge.search(i.query, 5)
      if (!hits.length) return 'No matching passages.'
      return hits.map((h, n) => `[${n + 1}] ${h.title} (score ${h.score.toFixed(2)})\n${h.text}`).join('\n\n')
    }
  }),
  def({
    name: 'list_files',
    description: 'List files in your working folder (or a subfolder of it).',
    group: 'Files',
    risky: false,
    schema: z.object({ path: z.string().optional() }),
    parameters: obj({ path: str('Subfolder, relative to your working folder. Optional.') }, []),
    summarize: (i) => `List files in ${i.path || '/'}`,
    run: async (ctx, i) => {
      const dir = safePath(ctx.filesDir, i.path || '.')
      await mkdir(dir, { recursive: true })
      const entries = await readdir(dir, { withFileTypes: true })
      return entries.length ? entries.map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).join('\n') : '(empty)'
    }
  }),
  def({
    name: 'read_file',
    description: 'Read a text file from your working folder.',
    group: 'Files',
    risky: false,
    schema: z.object({ path: z.string().min(1) }),
    parameters: obj({ path: str('File path relative to your working folder.') }, ['path']),
    summarize: (i) => `Read ${i.path}`,
    run: async (ctx, i) => truncate(await readFile(safePath(ctx.filesDir, i.path), 'utf8'), 60_000)
  }),
  def({
    name: 'write_file',
    description: 'Create or overwrite a text file in your working folder. Use it for reports, drafts and other deliverables.',
    group: 'Files',
    risky: false,
    schema: z.object({ path: z.string().min(1), content: z.string() }),
    parameters: obj({ path: str('File path relative to your working folder.'), content: str('Full file contents.') }, ['path', 'content']),
    summarize: (i) => `Write ${i.path} (${i.content.length} chars)`,
    run: async (ctx, i) => {
      const p = safePath(ctx.filesDir, i.path)
      await mkdir(dirname(p), { recursive: true })
      await writeFile(p, i.content, 'utf8')
      return `Wrote ${i.path}`
    }
  }),
  def({
    name: 'fetch_url',
    description: 'Fetch a web page or API URL (GET) and return its text.',
    group: 'Web',
    risky: false,
    schema: z.object({ url: z.string().url() }),
    parameters: obj({ url: str('An http(s) URL.') }, ['url']),
    summarize: (i) => `Fetch ${i.url}`,
    run: async (ctx, i) => {
      if (!/^https?:\/\//.test(i.url)) throw new Error('Only http and https URLs are allowed.')
      const res = await ctx.fetch(i.url, { headers: { 'user-agent': 'Teamly-desktop' } })
      const text = await res.text()
      const plain = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
      return `HTTP ${res.status}\n${truncate(plain, 30_000)}`
    }
  }),
  def({
    name: 'github_list_issues',
    description: 'List issues and pull requests in a GitHub repository.',
    group: 'GitHub',
    risky: false,
    schema: z.object({ repo: z.string(), state: z.enum(['open', 'closed', 'all']).optional() }),
    parameters: obj({ repo: str('owner/name'), state: { type: 'string', enum: ['open', 'closed', 'all'] } }, ['repo']),
    summarize: (i) => `List ${i.state ?? 'open'} issues in ${i.repo}`,
    run: async (ctx, i) => JSON.stringify(await needGithub(ctx).listIssues(i.repo, i.state ?? 'open'), null, 1)
  }),
  def({
    name: 'github_get_issue',
    description: 'Read one GitHub issue or pull request with its comments.',
    group: 'GitHub',
    risky: false,
    schema: z.object({ repo: z.string(), number: z.number().int() }),
    parameters: obj({ repo: str('owner/name'), number: { type: 'integer' } }, ['repo', 'number']),
    summarize: (i) => `Read ${i.repo}#${i.number}`,
    run: async (ctx, i) => JSON.stringify(await needGithub(ctx).getIssue(i.repo, i.number), null, 1)
  }),
  def({
    name: 'github_read_file',
    description: 'Read a file (or list a folder) from a GitHub repository.',
    group: 'GitHub',
    risky: false,
    schema: z.object({ repo: z.string(), path: z.string(), ref: z.string().optional() }),
    parameters: obj({ repo: str('owner/name'), path: str('Path in the repo; empty string for the root.'), ref: str('Branch or commit. Optional.') }, ['repo', 'path']),
    summarize: (i) => `Read ${i.repo}/${i.path}`,
    run: async (ctx, i) => truncate(await needGithub(ctx).readFile(i.repo, i.path, i.ref), 60_000)
  }),
  def({
    name: 'github_create_issue',
    description: 'Open a new issue in a GitHub repository.',
    group: 'GitHub',
    risky: true,
    schema: z.object({ repo: z.string(), title: z.string().min(1), body: z.string() }),
    parameters: obj({ repo: str('owner/name'), title: str('Issue title'), body: str('Issue body in Markdown') }, ['repo', 'title', 'body']),
    summarize: (i) => `Open issue in ${i.repo}: "${truncate(i.title, 80)}"`,
    run: async (ctx, i) => `Created ${await needGithub(ctx).createIssue(i.repo, i.title, i.body)}`
  }),
  def({
    name: 'github_comment',
    description: 'Post a comment on a GitHub issue or pull request.',
    group: 'GitHub',
    risky: true,
    schema: z.object({ repo: z.string(), number: z.number().int(), body: z.string().min(1) }),
    parameters: obj({ repo: str('owner/name'), number: { type: 'integer' }, body: str('Comment in Markdown') }, ['repo', 'number', 'body']),
    summarize: (i) => `Comment on ${i.repo}#${i.number}: "${truncate(i.body, 80)}"`,
    run: async (ctx, i) => `Commented: ${await needGithub(ctx).comment(i.repo, i.number, i.body)}`
  }),
  def({
    name: 'github_open_pull_request',
    description: 'Create a new branch with the given file changes and open a pull request against the default branch.',
    group: 'GitHub',
    risky: true,
    schema: z.object({
      repo: z.string(),
      branch: z.string().min(1),
      title: z.string().min(1),
      body: z.string(),
      files: z.array(z.object({ path: z.string().min(1), content: z.string() })).min(1)
    }),
    parameters: obj(
      {
        repo: str('owner/name'),
        branch: str('New branch name, e.g. teamly/fix-typo'),
        title: str('PR title'),
        body: str('PR description in Markdown'),
        files: {
          type: 'array',
          items: obj({ path: str('File path in the repo'), content: str('Full new file contents') }, ['path', 'content'])
        }
      },
      ['repo', 'branch', 'title', 'body', 'files']
    ),
    summarize: (i) => `Open PR in ${i.repo} from ${i.branch}: "${truncate(i.title, 80)}" (${i.files.length} file(s))`,
    run: async (ctx, i) => `Opened ${await needGithub(ctx).openPullRequest(i.repo, i.branch, i.title, i.body, i.files)}`
  }),
  def({
    name: 'slack_post_message',
    description: 'Post a message to a Slack channel (or a thread in it).',
    group: 'Slack',
    risky: true,
    schema: z.object({ channel: z.string().min(1), text: z.string().min(1), thread_ts: z.string().optional() }),
    parameters: obj({ channel: str('Channel ID, e.g. C0123456'), text: str('Message text (Slack mrkdwn)'), thread_ts: str('Thread timestamp to reply in. Optional.') }, ['channel', 'text']),
    summarize: (i) => `Post to Slack ${i.channel}: "${truncate(i.text, 80)}"`,
    run: async (ctx, i) => {
      if (!ctx.slackPost) throw new Error('Slack is not connected. Add Slack tokens in Settings → Connectors.')
      return `Posted message ${await ctx.slackPost(i.channel, i.text, i.thread_ts)}`
    }
  })
]

export const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]))

export const toolInfo = (): ToolInfo[] =>
  TOOLS.map((t) => ({ name: t.name, description: t.description, group: t.group, risky: t.risky }))

export const DEFAULT_TOOLS = TOOLS.map((t) => t.name)
export const DEFAULT_APPROVAL_TOOLS = TOOLS.filter((t) => t.risky).map((t) => t.name)

export const filesDirFor = (workspaceDir: string, teammateId: string): string => join(workspaceDir, 'teammates', teammateId, 'files')
