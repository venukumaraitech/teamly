# Teamly

AI teammates for your team, on your desktop.

Teamly is a desktop app (macOS, Windows, Linux) where you create AI teammates with a name, a role, their own tools and their own limits. They pick up work when you chat with them, when someone mentions them in Slack, on a schedule, or when another system calls a webhook. They remember what matters, and they stop and ask you before doing anything risky.

Everything is stored in a folder on your computer (`~/Teamly` by default). The embedding model runs locally. The only thing that leaves your machine is what you send to your AI model, using your own key.

## What's in this version

| Area | What it does |
| --- | --- |
| **Teammates** | Create from a template (engineer, product manager, researcher) or from scratch. Set the role, instructions, boundaries, model, tools and skills. |
| **Chat** | Talk to a teammate in the app. Replies stream in, and every tool step is shown and can be expanded. |
| **AI layer** | NVIDIA NIM through its OpenAI-compatible API, bring your own key. The model list is loaded live from NIM. Any OpenAI-compatible base URL works, including a self-hosted NIM. |
| **Approvals** | Risky actions (posting to Slack, opening issues or pull requests, commenting) wait in an Approvals inbox. Approve or reject with a note; the teammate then carries on. You choose per teammate and per tool what needs approval. |
| **Autonomous work** | Schedule triggers (cron) and webhook triggers per teammate, plus "Run now". |
| **Memory** | Mem0. Local mode runs Mem0 inside the app with the bundled embedder and SQLite in your workspace folder. Platform mode uses your Mem0 API key. Each teammate has its own memory, which you can view, add to, edit and delete. Teammates learn from each finished task. |
| **Knowledge base** | Add text, Markdown, CSV, JSON or code files. They're chunked and embedded locally and stored with sqlite-vec. Teammates search it with `search_knowledge`. |
| **Skills** | Open `SKILL.md` format. Install free skills from the Skill Market (the skills.sh directory), upload a skill folder, or write your own. Teammates see each skill's name and description and load the full skill (and its bundled files) only when a task needs it. With self-evolving skills on, a teammate turns a long, successful task into a reusable skill. |
| **Connectors (MCP)** | A catalogue of 55 connectors (Notion, Linear, Atlassian, ClickUp, Sentry, Stripe, Supabase, Neon, Vercel, Cloudflare, Figma, Zapier, Attio, Apollo and more), each pointing at the service's own official MCP server. Remote ones sign in through your browser (OAuth with PKCE); tokens are encrypted with the OS keychain. DeepWiki, Context7, Hugging Face and Cloudflare Docs are added on first run. You can also search the official MCP Registry or add any local command or URL. |
| **Plugins** | The Plugin Market lists the 300+ plugins in the open Claude Code plugin marketplace. Installing one adds its skills and commands as skills and its MCP servers as connectors. |
| **Included skills** | 14 Apache-2.0 skills from `anthropics/skills` ship in `resources/default-skills` (pdf, docx, xlsx, pptx, skill-creator, frontend-design, webapp-testing, mcp-builder and more). Refresh them with `node scripts/fetch-default-skills.mjs`. |
| **Work folder and shell** | Point a teammate at a project folder. File tools and `run_command` (PowerShell on Windows, sh elsewhere) work there. Risky commands (deleting, admin rights, download-and-run, killing processes, SSH keys…) pause for approval when "Confirm risky commands" is on. |
| **Slack** | Socket Mode, so no public URL is needed. Mention the bot, optionally with a teammate's name (`@Teamly milo, turn this into a plan`). The teammate reads the thread and replies in it. |
| **GitHub** | List and read issues, read files, open issues, comment, and open pull requests (branch + commit + PR), with your own token. |
| **Local API** | `POST /api/teammates/:name/tasks` and `GET /api/tasks/:id` on `127.0.0.1`, with a bearer token shown in Settings. |
| **Activity log** | Every step is recorded. Tasks interrupted by a crash or quit are marked failed on the next start. |
| **Tray** | Closing the window keeps Teamly in the tray so schedules, webhooks and Slack keep running. |

## Run it

```bash
npm install          # also rebuilds native modules for Electron
npm run fetch-model  # downloads the local embedding model (bge-small-en-v1.5, ~35 MB) into resources/models
npm run dev
```

On first launch Teamly asks where to keep its data, for your NVIDIA NIM key (get one at https://build.nvidia.com), and which teammates to start with.

Build installers for your platform:

```bash
npm run dist         # fetches the model, builds, and packages into dist/
```

## Develop

```bash
npm run typecheck
npm test             # runs under Electron's Node if native modules were built for Electron
```

`src/main` is the engine (`core.ts` wires it together, `agent.ts` is the tool-calling loop, `tools.ts` the tools, `memory.ts` Mem0, `knowledge.ts` the local vector search, `triggers.ts` schedules and the local API, `slack.ts`, `github.ts`). `src/renderer` is the React UI. `src/preload` is the bridge between them.

### Workspace folder layout

```
~/Teamly/
  teamly.db              teammates, chats, tasks, approvals, activity, knowledge vectors
  memory/mem0-*.db       Mem0 vectors and history (local mode)
  teammates/<id>/files/  each teammate's working files
  settings.json
  secrets.json           your keys, encrypted with the OS keychain
```

## Slack setup

1. Create a Slack app, turn on **Socket Mode**, and create an app-level token with `connections:write` (`xapp-…`).
2. Bot token scopes: `app_mentions:read`, `chat:write`, `chat:write.customize`, `channels:history`, `groups:history`, `im:history`, `reactions:write`.
3. Subscribe to bot events `app_mention` and `message.im`, install the app, and invite the bot to your channels.
4. Paste both tokens in Teamly → Settings → Slack.

## Credits
Portraits use the [Notionists](https://www.dicebear.com/styles/notionists/) design by Zoish (CC0 1.0), rendered with [DiceBear](https://www.dicebear.com/) (MIT).

## License

MIT © Venu Kumar Mutyala. See [LICENSE](LICENSE).
