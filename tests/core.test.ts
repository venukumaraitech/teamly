import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { TeamlyCore } from '../src/main/core'
import { chunkText } from '../src/main/knowledge'
import { TEMPLATES } from '../src/main/presets'
import { routeSlackText } from '../src/main/slack'
import { safePath } from '../src/main/tools'
import { makeCore, waitFor } from './helpers'

const cores: TeamlyCore[] = []
const setup = (...args: Parameters<typeof makeCore>) => {
  const r = makeCore(...args)
  cores.push(r.core)
  return r
}
afterEach(async () => {
  while (cores.length) await cores.pop()!.stop().catch(() => undefined)
})

const engineer = () => {
  const { templateId: _t, blurb: _b, ...input } = TEMPLATES[0]
  return input
}

describe('agent loop', () => {
  it('chats, runs a safe tool and writes a file in the teammate folder', async () => {
    const { core, nim } = setup([
      { toolCalls: [{ name: 'write_file', args: { path: 'notes/plan.md', content: '# Plan' } }] },
      { content: 'Saved the plan to notes/plan.md.' }
    ])
    const t = core.createTeammate(engineer())
    const convId = await core.sendMessage(t.id, null, 'Write a plan')
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'done'))

    const file = join(core.filesDir(t.id), 'notes', 'plan.md')
    expect(readFileSync(file, 'utf8')).toBe('# Plan')
    const msgs = core.store.listMessages(convId)
    expect(msgs.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant'])
    expect(msgs.at(-1)!.content).toBe('Saved the plan to notes/plan.md.')

    const req = nim.requests[1] as { model: string; messages: { role: string }[]; tools: unknown[] }
    expect(req.model).toBe('moonshotai/kimi-k3.1-pro')
    expect(req.messages[0].role).toBe('system')
    expect(req.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool'])
    expect(req.tools.length).toBe(t.tools.length)
    expect(core.store.getTeammate(t.id)!.status).toBe('idle')
  })

  it('queues risky tools for approval and runs them only after approval', async () => {
    const { core } = setup([
      { toolCalls: [{ name: 'slack_post_message', args: { channel: 'C1', text: 'hi team' } }] },
      { content: 'Waiting for your approval to post.' },
      { content: 'Posted.' }
    ])
    const t = core.createTeammate({ ...engineer(), tools: ['slack_post_message'], approvalTools: ['slack_post_message'] })
    await core.sendMessage(t.id, null, 'Tell the team hi')
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'waiting_approval'))

    const [approval] = core.store.listApprovals('pending')
    expect(approval.summary).toContain('Post to Slack C1')
    expect(core.store.getTeammate(t.id)!.status).toBe('waiting')

    // Slack isn't connected in tests, so the approved action fails cleanly and the teammate is told.
    const decided = await core.agent.decide(approval.id, true)
    expect(decided.status).toBe('approved')
    expect(decided.result).toMatch(/Slack is not connected/)
    await waitFor(() => core.store.listTasks().length === 2 && core.store.listTasks().every((x) => x.status === 'done'))
  })

  it('rejects a queued action without running it', async () => {
    const { core } = setup([
      { toolCalls: [{ name: 'github_create_issue', args: { repo: 'a/b', title: 'x', body: 'y' } }] },
      { content: 'Queued.' },
      { content: 'Understood.' }
    ])
    const t = core.createTeammate(engineer())
    await core.sendMessage(t.id, null, 'File an issue')
    await waitFor(() => core.store.listApprovals('pending').length === 1)
    const a = core.store.listApprovals('pending')[0]
    const r = await core.agent.decide(a.id, false, 'not now')
    expect(r.status).toBe('rejected')
    expect(r.result).toBe('not now')
  })

  it('refuses tools the teammate does not have and invalid arguments', async () => {
    const { core } = setup([
      { toolCalls: [{ name: 'github_open_pull_request', args: {} }, { name: 'read_file', args: { nope: 1 } }] },
      { content: 'ok' }
    ])
    const t = core.createTeammate({ ...engineer(), tools: ['read_file'], approvalTools: [] })
    const conv = await core.sendMessage(t.id, null, 'go')
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'done'))
    const tools = core.store.listMessages(conv).filter((m) => m.role === 'tool')
    expect(tools[0].content).toMatch(/not available/)
    expect(tools[1].content).toMatch(/invalid arguments/)
  })

  it('fails the task with a clear message when no NIM key is set', async () => {
    const { core } = setup([])
    core.settings.update({ secrets: { nimKey: '' } })
    const t = core.createTeammate(engineer())
    await core.sendMessage(t.id, null, 'hello')
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'failed'))
    expect(core.store.listTasks()[0].error).toMatch(/NIM API key/)
  })

  it('marks tasks left running by a crash as failed on start', async () => {
    const { core } = setup([])
    const t = core.createTeammate(engineer())
    const conv = core.store.createConversation(t.id, 'x', 'app')
    core.store.createTask(t.id, conv.id, 'stuck', 'app')
    expect(core.store.recoverInterruptedTasks()).toBe(1)
    expect(core.store.listTasks()[0].status).toBe('failed')
  })
})

describe('groups', () => {
  it('lets the leader hand work to a member and combine the result', async () => {
    const { core, nim } = setup([
      { toolCalls: [{ name: 'delegate_to_teammate', args: { teammate: 'Iris', task: 'Find the release date of v2' } }] },
      { content: 'v2 ships on March 3.' },
      { content: 'Iris found it: v2 ships on March 3.' }
    ])
    const lead = core.createTeammate(engineer())
    const iris = core.createTeammate({ ...engineer(), name: 'Iris', role: 'Research analyst' })
    const g = core.saveGroup({ name: 'Launch room', description: 'Ships v2', leaderId: lead.id, memberIds: [iris.id], slackChannel: null })
    const conv = await core.sendGroupMessage(g.id, null, 'When does v2 ship?')
    await waitFor(() => core.store.listTasks().filter((t) => t.status === 'done').length === 2)

    const leaderReq = nim.requests[0] as { tools: { function: { name: string } }[]; messages: { content: string }[] }
    expect(leaderReq.tools.map((t) => t.function.name)).toContain('delegate_to_teammate')
    expect(leaderReq.messages[0].content).toContain('Iris: Research analyst')
    const memberReq = nim.requests[1] as { tools: { function: { name: string } }[] }
    expect(memberReq.tools.map((t) => t.function.name)).not.toContain('delegate_to_teammate')

    const msgs = core.store.listMessages(conv)
    expect(msgs.find((m) => m.role === 'tool')!.content).toContain('Iris replied:')
    expect(msgs.at(-1)!.content).toBe('Iris found it: v2 ships on March 3.')
    expect(core.store.listTasks({ groupId: g.id }).length).toBe(2)
    expect(core.store.listGroupConversations(g.id).map((c) => c.id)).toEqual([conv])
  })

  it('removes a deleted teammate from groups', () => {
    const { core } = setup()
    const a = core.createTeammate(engineer())
    const b = core.createTeammate({ ...engineer(), name: 'Bo' })
    const g = core.saveGroup({ name: 'G', description: '', leaderId: a.id, memberIds: [b.id], slackChannel: 'C1' })
    expect(core.store.findGroupByChannel('C1')!.memberIds).toEqual([a.id, b.id])
    core.store.deleteTeammate(b.id)
    expect(core.store.getGroup(g.id)!.memberIds).toEqual([a.id])
    core.store.deleteTeammate(a.id)
    expect(core.store.getGroup(g.id)).toBeNull()
  })
})

describe('pausing', () => {
  it('a paused teammate does not run and stays paused', async () => {
    const { core, nim } = setup([{ content: 'hi' }])
    const t = core.createTeammate(engineer())
    core.setPaused(t.id, true)
    await core.sendMessage(t.id, null, 'hello')
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'failed'))
    expect(nim.requests.length).toBe(0)
    expect(core.store.getTeammate(t.id)!.status).toBe('paused')
    core.setPaused(t.id, false)
    expect(core.store.getTeammate(t.id)!.status).toBe('idle')
  })
})

describe('knowledge base', () => {
  it('indexes text locally and finds the right passage', async () => {
    const { core } = setup()
    await core.knowledge.addText('Deploys', 'Production deploys happen every Tuesday after the release review.')
    await core.knowledge.addText('Lunch', 'The office lunch order goes out at noon on Fridays.')
    const hits = await core.knowledge.search('when do production deploys happen')
    expect(hits[0].title).toBe('Deploys')
    const doc = core.store.listDocs().find((d) => d.title === 'Lunch')!
    core.knowledge.deleteDoc(doc.id)
    expect(core.store.listDocs().map((d) => d.title)).toEqual(['Deploys'])
  })

  it('chunks long text with overlap', () => {
    const text = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} is here.`).join(' ')
    const chunks = chunkText(text, 200, 40)
    expect(chunks.length).toBeGreaterThan(3)
    expect(chunks.every((c) => c.length <= 200)).toBe(true)
  })
})

describe('memory (Mem0, local mode)', () => {
  it('stores, lists, edits and deletes memories per teammate', async () => {
    const { core } = setup()
    core.status.embedder = 'ready'
    core.settings.update({ secrets: { nimKey: '' } }) // no LLM: Mem0 stores text as-is
    const a = core.createTeammate(engineer())
    const b = core.createTeammate({ ...engineer(), name: 'Bo' })
    await core.addMemory(a.id, 'The team ships on Tuesdays')
    await core.addMemory(b.id, 'Bo prefers short summaries')
    const listA = await core.listMemories(a.id)
    expect(listA.map((m) => m.memory)).toEqual(['The team ships on Tuesdays'])
    await core.updateMemory(a.id, listA[0].id, 'The team ships on Wednesdays')
    expect((await core.listMemories(a.id))[0].memory).toBe('The team ships on Wednesdays')
    const found = await core.memory()!.search(a.id, 'when does the team ship')
    expect(found[0].memory).toContain('Wednesdays')
    await core.deleteMemory(a.id, listA[0].id)
    expect(await core.listMemories(a.id)).toEqual([])
    expect((await core.listMemories(b.id)).length).toBe(1)
    expect(existsSync(join(core.settings.workspaceDir, 'memory', 'mem0-vectors.db'))).toBe(true)
  }, 20000)
})

describe('settings', () => {
  it('keeps secrets encrypted on disk and out of the UI view', () => {
    const { core, dir } = setup()
    core.settings.update({ secrets: { githubToken: 'ghp_secret' } })
    const raw = readFileSync(join(dir, 'secrets.json'), 'utf8')
    expect(raw).not.toContain('"ghp_secret"')
    expect(core.settings.secret('githubToken')).toBe('ghp_secret')
    const view = core.settings.view()
    expect(view.hasGithubToken).toBe(true)
    expect(JSON.stringify(view)).not.toContain('ghp_secret')
  })

  it('lists chat models from NIM and hides embedding and safety models', async () => {
    const { core } = setup()
    expect(await core.listModels()).toEqual(['moonshotai/kimi-k3.1-pro', 'nvidia/nemotron-3-ultra-550b-a55b'])
  })
})

describe('local API and webhooks', () => {
  it('fires a webhook trigger with its token and rejects a bad one', async () => {
    const { core } = setup([{ content: 'Triaged.' }])
    const port = 47000 + Math.floor(Math.random() * 1000)
    await core.updateSettings({ apiPort: port })
    await core.start()
    const t = core.createTeammate(engineer())
    const trig = core.saveTrigger({ teammateId: t.id, name: 'New bug', kind: 'webhook', schedule: null, prompt: 'Triage this bug', enabled: true })

    const bad = await fetch(`http://127.0.0.1:${port}/hooks/${trig.id}?token=wrong`, { method: 'POST', body: '{}' })
    expect(bad.status).toBe(404)
    const ok = await fetch(`http://127.0.0.1:${port}/hooks/${trig.id}?token=${trig.token}`, { method: 'POST', body: '{"title":"crash"}' })
    expect(ok.status).toBe(202)
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'done'))
    const conv = core.store.listConversations(t.id)[0]
    expect(conv.source).toBe('trigger')
    expect(core.store.listMessages(conv.id)[0].content).toContain('"title":"crash"')
  })

  it('creates tasks over the API only with the bearer token', async () => {
    const { core } = setup([{ content: 'On it.' }])
    const port = 48000 + Math.floor(Math.random() * 1000)
    await core.updateSettings({ apiPort: port })
    await core.start()
    const t = core.createTeammate(engineer())
    const url = `http://127.0.0.1:${port}/api/teammates/${encodeURIComponent(t.name)}/tasks`
    expect((await fetch(url, { method: 'POST', body: '{"text":"hi"}' })).status).toBe(401)
    const res = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${core.apiInfo().token}` },
      body: JSON.stringify({ text: 'Summarise open issues' })
    })
    expect(res.status).toBe(202)
    const { taskId } = (await res.json()) as { taskId: string }
    await waitFor(() => core.store.getTask(taskId)?.status === 'done')
    const status = await fetch(`http://127.0.0.1:${port}/api/tasks/${taskId}`, { headers: { authorization: `Bearer ${core.apiInfo().token}` } })
    expect(((await status.json()) as { result: string }).result).toBe('On it.')
  })

  it('validates cron schedules', () => {
    const { core } = setup()
    const t = core.createTeammate(engineer())
    expect(() => core.saveTrigger({ teammateId: t.id, name: 'x', kind: 'schedule', schedule: 'nope', prompt: 'p', enabled: true })).toThrow(/cron/)
    expect(core.saveTrigger({ teammateId: t.id, name: 'Daily', kind: 'schedule', schedule: '0 9 * * 1-5', prompt: 'p', enabled: true }).id).toBeTruthy()
  })
})

describe('helpers', () => {
  it('keeps file tools inside the teammate folder', () => {
    expect(safePath('/w/t', 'a/b.md')).toBe('/w/t/a/b.md')
    expect(() => safePath('/w/t', '../x')).toThrow()
    expect(() => safePath('/w/t', '/etc/passwd')).toThrow()
  })

  it('routes Slack mentions to the named teammate', () => {
    const ts = [{ name: 'Ada' }, { name: 'Milo' }] as Parameters<typeof routeSlackText>[1]
    expect(routeSlackText('<@U1> milo, turn this into a plan', ts)).toMatchObject({ teammate: { name: 'Milo' }, text: 'turn this into a plan' })
    expect(routeSlackText('<@U1> what broke?', ts)).toMatchObject({ teammate: { name: 'Ada' }, text: 'what broke?' })
  })
})

describe('avatars', () => {
  it('accepts faces and small photos, rejects anything else', async () => {
    const { checkAvatar } = await import('../src/main/store')
    expect(() => checkAvatar('face:Ada')).not.toThrow()
    expect(() => checkAvatar('buddy:seed=x&hat=cap&outfitColor=6d4cff')).not.toThrow()
    expect(() => checkAvatar('face:seed=x&top=bob&hairColor=2c1b18')).not.toThrow()
    expect(() => checkAvatar('data:image/jpeg;base64,AAAA')).not.toThrow()
    expect(() => checkAvatar('data:text/html;base64,AAAA')).toThrow()
    expect(() => checkAvatar('data:image/svg+xml;base64,AAAA')).toThrow()
    expect(() => checkAvatar('data:image/png;base64,' + 'A'.repeat(500_000))).toThrow()
    expect(() => checkAvatar('<script>')).toThrow()
  })
})
