import { Octokit } from '@octokit/rest'

function splitRepo(repo: string): { owner: string; repo: string } {
  const m = repo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').split('/')
  if (m.length < 2 || !m[0] || !m[1]) throw new Error(`Repository must look like "owner/name", got "${repo}"`)
  return { owner: m[0], repo: m[1] }
}

/** GitHub connector, using the person's own token (BYOK). */
export class GitHubService {
  private readonly kit: Octokit

  constructor(token: string) {
    this.kit = new Octokit({ auth: token, userAgent: 'Teamly-desktop' })
  }

  async whoami(): Promise<string> {
    const r = await this.kit.users.getAuthenticated()
    return r.data.login
  }

  async listIssues(repo: string, state: 'open' | 'closed' | 'all' = 'open'): Promise<unknown> {
    const r = await this.kit.issues.listForRepo({ ...splitRepo(repo), state, per_page: 30 })
    return r.data.map((i) => ({
      number: i.number,
      title: i.title,
      state: i.state,
      isPullRequest: !!i.pull_request,
      author: i.user?.login,
      labels: i.labels.map((l) => (typeof l === 'string' ? l : l.name)),
      url: i.html_url
    }))
  }

  async getIssue(repo: string, number: number): Promise<unknown> {
    const r = await this.kit.issues.get({ ...splitRepo(repo), issue_number: number })
    const comments = await this.kit.issues.listComments({ ...splitRepo(repo), issue_number: number, per_page: 30 })
    return {
      number: r.data.number,
      title: r.data.title,
      body: r.data.body,
      state: r.data.state,
      url: r.data.html_url,
      comments: comments.data.map((c) => ({ author: c.user?.login, body: c.body }))
    }
  }

  async readFile(repo: string, path: string, ref?: string): Promise<string> {
    const r = await this.kit.repos.getContent({ ...splitRepo(repo), path, ref })
    if (Array.isArray(r.data)) return JSON.stringify(r.data.map((e) => ({ name: e.name, type: e.type, path: e.path })))
    if (r.data.type !== 'file' || !('content' in r.data)) throw new Error(`${path} is not a file`)
    return Buffer.from(r.data.content, 'base64').toString('utf8')
  }

  async createIssue(repo: string, title: string, body: string): Promise<string> {
    const r = await this.kit.issues.create({ ...splitRepo(repo), title, body })
    return r.data.html_url
  }

  async comment(repo: string, number: number, body: string): Promise<string> {
    const r = await this.kit.issues.createComment({ ...splitRepo(repo), issue_number: number, body })
    return r.data.html_url
  }

  /** Creates a branch from the default branch, commits the given files to it, and opens a pull request. */
  async openPullRequest(
    repo: string,
    branch: string,
    title: string,
    body: string,
    files: { path: string; content: string }[]
  ): Promise<string> {
    const r = splitRepo(repo)
    const info = await this.kit.repos.get(r)
    const base = info.data.default_branch
    const baseRef = await this.kit.git.getRef({ ...r, ref: `heads/${base}` })
    const baseSha = baseRef.data.object.sha
    const baseCommit = await this.kit.git.getCommit({ ...r, commit_sha: baseSha })
    const tree = await this.kit.git.createTree({
      ...r,
      base_tree: baseCommit.data.tree.sha,
      tree: files.map((f) => ({ path: f.path, mode: '100644' as const, type: 'blob' as const, content: f.content }))
    })
    const commit = await this.kit.git.createCommit({ ...r, message: title, tree: tree.data.sha, parents: [baseSha] })
    await this.kit.git.createRef({ ...r, ref: `refs/heads/${branch}`, sha: commit.data.sha })
    const pr = await this.kit.pulls.create({ ...r, head: branch, base, title, body })
    return pr.data.html_url
  }
}
