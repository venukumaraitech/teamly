import type { MarketConnector } from '@shared/types'

/**
 * The Connector Market catalogue. Each entry points at the service's own official MCP server, so nothing goes
 * through a middleman. Remote servers marked 'oauth' sign in through the browser; 'none' needs nothing.
 */
type Auth = 'oauth' | 'none'
type Remote = [id: string, name: string, category: string, description: string, url: string, auth: Auth, site: string]

const REMOTE: Remote[] = [
  // Coding and developer tools
  ['context7', 'Context7', 'Coding', 'Up-to-date, version-matched docs and code examples for any library or framework.', 'https://mcp.context7.com/mcp', 'none', 'https://context7.com'],
  ['deepwiki', 'DeepWiki', 'Coding', 'Ask questions about any public GitHub repository and read its generated docs.', 'https://mcp.deepwiki.com/mcp', 'none', 'https://deepwiki.com'],
  ['huggingface', 'Hugging Face', 'Coding', 'Search models, datasets, papers and Spaces on the Hugging Face Hub.', 'https://huggingface.co/mcp', 'none', 'https://huggingface.co'],
  ['postman', 'Postman', 'Coding', 'Work with Postman collections, environments and APIs.', 'https://mcp.postman.com/minimal', 'oauth', 'https://www.postman.com'],
  ['sentry', 'Sentry', 'Security & Testing', 'Search, query and debug errors and issues in Sentry.', 'https://mcp.sentry.dev/mcp', 'oauth', 'https://sentry.io'],
  ['semgrep', 'Semgrep', 'Security & Testing', 'Scan code for security issues with Semgrep.', 'https://mcp.semgrep.ai/mcp', 'none', 'https://semgrep.dev'],
  ['circleci', 'CircleCI', 'DevOps', 'Manage pipelines, read job logs and debug failed builds.', 'https://mcp.circleci.com/v1/mcp', 'oauth', 'https://circleci.com'],
  ['apify', 'Apify', 'Coding', 'Extract data from any website with thousands of ready-made scrapers.', 'https://mcp.apify.com/', 'oauth', 'https://apify.com'],
  // DevOps and hosting
  ['cloudflare', 'Cloudflare', 'DevOps', 'Workers, KV, R2, D1 and more on the Cloudflare developer platform.', 'https://bindings.mcp.cloudflare.com/mcp', 'oauth', 'https://cloudflare.com'],
  ['cloudflare-docs', 'Cloudflare Docs', 'DevOps', 'Search the Cloudflare documentation.', 'https://docs.mcp.cloudflare.com/mcp', 'none', 'https://developers.cloudflare.com'],
  ['vercel', 'Vercel', 'DevOps', 'Projects, deployments, logs and docs on Vercel.', 'https://mcp.vercel.com/', 'oauth', 'https://vercel.com'],
  ['netlify', 'Netlify', 'DevOps', 'Create, deploy and manage sites on Netlify.', 'https://mcp.netlify.com/mcp', 'oauth', 'https://netlify.com'],
  ['grafana', 'Grafana Cloud', 'DevOps', 'Query metrics, logs and traces; manage dashboards and alerts.', 'https://mcp.grafana.com/mcp', 'oauth', 'https://grafana.com'],
  // Databases and analytics
  ['supabase', 'Supabase', 'Database & Analytics', 'Manage Supabase projects, databases, auth and storage.', 'https://mcp.supabase.com/mcp', 'oauth', 'https://supabase.com'],
  ['neon', 'Neon', 'Database & Analytics', 'Serverless Postgres: projects, branches, migrations and queries.', 'https://mcp.neon.tech/mcp', 'oauth', 'https://neon.tech'],
  ['clickhouse', 'ClickHouse', 'Database & Analytics', 'Query and explore ClickHouse Cloud data.', 'https://mcp.clickhouse.cloud/mcp', 'oauth', 'https://clickhouse.com'],
  ['posthog', 'PostHog', 'Database & Analytics', 'Query product analytics, insights, feature flags and experiments.', 'https://mcp.posthog.com/mcp', 'oauth', 'https://posthog.com'],
  ['contentsquare', 'Contentsquare', 'Database & Analytics', 'Experience analytics: errors, funnels and conversions.', 'https://api.contentsquare.com/mcp', 'oauth', 'https://contentsquare.com'],
  // Productivity and project management
  ['notion', 'Notion', 'Productivity', 'Search, read and update Notion pages and databases.', 'https://mcp.notion.com/mcp', 'oauth', 'https://notion.so'],
  ['linear', 'Linear', 'Product Management', 'Issues, projects, cycles and comments in Linear.', 'https://mcp.linear.app/mcp', 'oauth', 'https://linear.app'],
  ['atlassian', 'Atlassian', 'Product Management', 'Jira, Confluence and other Atlassian apps.', 'https://mcp.atlassian.com/v2/mcp', 'oauth', 'https://atlassian.com'],
  ['clickup', 'ClickUp', 'Product Management', 'Tasks, docs, chat and time tracking in ClickUp.', 'https://mcp.clickup.com/mcp', 'oauth', 'https://clickup.com'],
  ['miro', 'Miro', 'Product Management', 'Read and create content on Miro boards.', 'https://mcp.miro.com/', 'oauth', 'https://miro.com'],
  ['todoist', 'Todoist', 'Productivity', 'Search, add and complete tasks in Todoist.', 'https://ai.todoist.net/mcp', 'oauth', 'https://todoist.com'],
  ['airtable', 'Airtable', 'Productivity', 'Bases, tables and records in Airtable.', 'https://mcp.airtable.com/mcp', 'oauth', 'https://airtable.com'],
  ['calendly', 'Calendly', 'Productivity', 'Event types, availability and scheduled meetings.', 'https://mcp.calendly.com/', 'oauth', 'https://calendly.com'],
  // Meetings
  ['granola', 'Granola', 'Productivity', 'Meeting notes and transcripts from Granola.', 'https://mcp.granola.ai/mcp', 'oauth', 'https://granola.ai'],
  ['fireflies', 'Fireflies.ai', 'Productivity', 'Meeting transcripts and summaries from Fireflies.', 'https://api.fireflies.ai/mcp', 'oauth', 'https://fireflies.ai'],
  ['otter', 'Otter.ai', 'Productivity', 'Search and read Otter meeting notes.', 'https://mcp.otter.ai/mcp', 'oauth', 'https://otter.ai'],
  ['circleback', 'Circleback', 'Productivity', 'Meetings, transcripts, calendar and email context.', 'https://circleback.ai/api/mcp', 'oauth', 'https://circleback.ai'],
  // Automation
  ['zapier', 'Zapier', 'Workflow', 'Run actions and build automations across 8,000+ apps.', 'https://mcp.zapier.com/api/v1/connect', 'oauth', 'https://zapier.com'],
  ['make', 'Make', 'Workflow', 'Build and run Make scenarios.', 'https://mcp.make.com/', 'oauth', 'https://make.com'],
  // Sales and marketing
  ['attio', 'Attio', 'Marketing & Sales', 'Records, notes and tasks in the Attio CRM.', 'https://mcp.attio.com/mcp', 'oauth', 'https://attio.com'],
  ['apollo', 'Apollo.io', 'Marketing & Sales', 'Find and enrich leads; manage outreach sequences.', 'https://mcp.apollo.io/mcp', 'oauth', 'https://apollo.io'],
  ['clay', 'Clay', 'Marketing & Sales', 'Find prospects, research accounts and enrich contacts.', 'https://api.clay.com/v3/mcp', 'oauth', 'https://clay.com'],
  ['common-room', 'Common Room', 'Marketing & Sales', 'Community and go-to-market signals.', 'https://mcp.commonroom.io/mcp', 'oauth', 'https://commonroom.io'],
  ['crossbeam', 'Crossbeam', 'Marketing & Sales', 'Partner overlaps and ecosystem insights.', 'https://mcp.crossbeam.com/', 'oauth', 'https://crossbeam.com'],
  ['bitly', 'Bitly', 'Marketing & Sales', 'Shorten links, make QR codes and track clicks.', 'https://api-ssl.bitly.com/v4/mcp', 'oauth', 'https://bitly.com'],
  // Finance
  ['stripe', 'Stripe', 'Finance', 'Customers, payments, invoices and Stripe docs.', 'https://mcp.stripe.com/', 'oauth', 'https://stripe.com'],
  ['paypal', 'PayPal', 'Finance', 'Products, invoices, orders and disputes on PayPal.', 'https://mcp.paypal.com/mcp', 'oauth', 'https://paypal.com'],
  ['carta', 'Carta', 'Finance', 'Cap tables and private-capital data on Carta.', 'https://mcp.app.carta.com/mcp', 'oauth', 'https://carta.com'],
  // Design and content
  ['figma', 'Figma', 'Design', 'Design context, screenshots and variables from Figma files.', 'https://mcp.figma.com/mcp', 'oauth', 'https://figma.com'],
  ['webflow', 'Webflow', 'Design', 'Design pages, manage CMS content and publish Webflow sites.', 'https://mcp.webflow.com/mcp', 'oauth', 'https://webflow.com'],
  ['wix', 'Wix', 'Design', 'Build and manage Wix sites and stores.', 'https://mcp.wix.com/mcp', 'oauth', 'https://wix.com'],
  ['sanity', 'Sanity', 'Content Creation', 'Create, query and manage structured content in Sanity.', 'https://mcp.sanity.io/', 'oauth', 'https://sanity.io'],
  ['cloudinary', 'Cloudinary', 'Content Creation', 'Upload, transform and deliver images and videos.', 'https://asset-management.mcp.cloudinary.com/sse', 'oauth', 'https://cloudinary.com'],
  ['hyperframes', 'HeyGen HyperFrames', 'Content Creation', 'Build animated slides and motion graphics with HTML.', 'https://mcp.heygen.com/mcp/hyperframes', 'oauth', 'https://heygen.com']
]

type Local = Omit<MarketConnector, 'installed' | 'featured' | 'install'> & { command: string; args: string[] }

const LOCAL: Local[] = [
  {
    id: 'browser',
    name: 'Browser',
    category: 'Recommended',
    description: 'Let teammates drive a real browser (Playwright): open pages, click, fill forms, take snapshots.',
    websiteUrl: 'https://github.com/microsoft/playwright-mcp',
    command: 'npx',
    args: ['-y', '@playwright/mcp@latest'],
    inputs: []
  },
  {
    id: 'filesystem',
    name: 'Filesystem',
    category: 'Productivity',
    description: 'Read, write and search files in a folder you choose.',
    websiteUrl: 'https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem', '{FOLDER}'],
    inputs: [{ name: '{FOLDER}', description: 'Folder the connector may access.', required: true, secret: false, placeholder: 'C:\\Users\\you\\Documents' }]
  },
  {
    id: 'thinking',
    name: 'Sequential Thinking',
    category: 'Recommended',
    description: 'A structured, step-by-step thinking tool for hard problems.',
    websiteUrl: 'https://github.com/modelcontextprotocol/servers/tree/main/src/sequentialthinking',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-sequential-thinking'],
    inputs: []
  },
  {
    id: 'fetch',
    name: 'Web Fetch',
    category: 'Recommended',
    description: 'Fetch any web page and read it as Markdown.',
    websiteUrl: 'https://github.com/modelcontextprotocol/servers/tree/main/src/fetch',
    command: 'uvx',
    args: ['mcp-server-fetch'],
    inputs: []
  },
  {
    id: 'brave',
    name: 'Brave Search',
    category: 'Research',
    description: 'Web, news and local search with the Brave Search API.',
    websiteUrl: 'https://brave.com/search/api/',
    command: 'npx',
    args: ['-y', '@brave/brave-search-mcp-server'],
    inputs: [{ name: 'BRAVE_API_KEY', description: 'Free key from brave.com/search/api.', required: true, secret: true }]
  },
  {
    id: 'postgres',
    name: 'PostgreSQL',
    category: 'Database & Analytics',
    description: 'Inspect schemas and run read-only SQL against a Postgres database.',
    websiteUrl: 'https://github.com/crystaldba/postgres-mcp',
    command: 'uvx',
    args: ['postgres-mcp', '--access-mode=restricted'],
    inputs: [{ name: 'DATABASE_URI', description: 'Connection string.', required: true, secret: true, placeholder: 'postgresql://user:pass@host:5432/db' }]
  },
  {
    id: 'memory',
    name: 'Knowledge Graph Memory',
    category: 'Knowledge',
    description: 'A local knowledge graph teammates can write facts to and query.',
    websiteUrl: 'https://github.com/modelcontextprotocol/servers/tree/main/src/memory',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-memory'],
    inputs: []
  }
]

/** Connectors Teamly sets up on first run: free, no sign-in, useful to every teammate. */
export const DEFAULT_CONNECTORS = ['catalog:deepwiki', 'catalog:context7', 'catalog:huggingface', 'catalog:cloudflare-docs']

/** GitHub's hosted server takes a personal access token instead of a browser sign-in. */
const GITHUB: MarketConnector = {
  id: 'catalog:github',
  name: 'GitHub',
  category: 'Coding',
  description: "Repositories, issues, pull requests, Actions and code search through GitHub's official MCP server.",
  websiteUrl: 'https://github.com/github/github-mcp-server',
  install: { name: 'GitHub', description: "GitHub's official MCP server.", transport: 'http', command: null, args: [], url: 'https://api.githubcopilot.com/mcp/', origin: 'catalog:github' },
  inputs: [{ name: 'Authorization', description: 'A GitHub personal access token, written as "Bearer <token>".', required: true, secret: true, placeholder: 'Bearer github_pat_…' }],
  installed: false,
  featured: true
}

export const CATALOG: MarketConnector[] = [
  GITHUB,
  ...LOCAL.map(({ command, args, ...c }) => ({
    ...c,
    id: `catalog:${c.id}`,
    install: { name: c.name, description: c.description, transport: 'stdio' as const, command, args, url: null, origin: `catalog:${c.id}` },
    installed: false,
    featured: true
  })),
  ...REMOTE.map(([id, name, category, description, url, auth, site]) => ({
    id: `catalog:${id}`,
    name,
    category,
    description,
    websiteUrl: site,
    signIn: auth === 'oauth',
    install: { name, description, transport: 'http' as const, command: null, args: [], url, origin: `catalog:${id}` },
    inputs: [],
    installed: false,
    featured: true
  }))
]
