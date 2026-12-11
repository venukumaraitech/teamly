/** Asset path that works on GitHub Pages (served under /teamly/). */
export const A = (p) => import.meta.env.BASE_URL + p

export const GH = 'https://github.com/venukumaraitech/teamly'
export const DOWNLOAD = `${GH}/releases/latest`

/** The nine Talent Market roles that ship with Teamly. */
export const TEAM = [
  { name: 'Ada', role: 'Software engineer', bg: '#dcdcf7', on: '09:02' },
  { name: 'Milo', role: 'Product manager', bg: '#f8d3d4', on: '09:05' },
  { name: 'Iris', role: 'Research analyst', bg: '#cdeee9', on: '08:48' },
  { name: 'Kai', role: 'DevOps engineer', bg: '#d4e8ff', on: '08:30' },
  { name: 'Nova', role: 'UI designer', bg: '#f6d6f6', on: '09:20' },
  { name: 'Tess', role: 'QA engineer', bg: '#d3f0df', on: '09:41' },
  { name: 'Pip', role: 'Q&A specialist', bg: '#ffdcc4', on: '08:55' },
  { name: 'Quinn', role: 'Data analyst', bg: '#f5d79a', on: '09:01' },
  { name: 'Wren', role: 'Technical writer', bg: '#cdeee9', on: '09:15' }
]
export const who = (n) => TEAM.find((t) => t.name === n)
export const face = (n) => A(`img/${n.toLowerCase()}.svg`)

/** Simple Icons (CC0) by slug; tiles fall back to a letter if a logo can't load. */
export const icon = (slug, color) => `https://cdn.simpleicons.org/${slug}/${color}`

export const SKILLS = [
  { n: 'pptx', d: 'Decks with charts and notes', c: '#D2570F' },
  { n: 'xlsx', d: 'Sheets with live formulas', c: '#1D7044' },
  { n: 'docx', d: 'Reports and letters', c: '#2B5797' },
  { n: 'pdf', d: 'Read, fill and make PDFs', c: '#C4302B' },
  { n: 'desk-research', d: 'Sources checked, cited', c: '#0f766e' },
  { n: 'issue-triage', d: 'Label, dedupe, assign', c: '#6d28d9' },
  { n: 'change-review', d: 'Review a diff like a lead', c: '#334155' },
  { n: 'daily-digest', d: 'One note, every morning', c: '#b45309' }
]

export const PLUGINS = [
  { n: 'GitHub', s: 'github', c: '181717', d: 'issues · PRs · code' },
  { n: 'Linear', s: 'linear', c: '5E6AD2', d: 'tickets · cycles' },
  { n: 'Notion', s: 'notion', c: '000000', d: 'pages · databases' },
  { n: 'Figma', s: 'figma', c: 'F24E1E', d: 'files · comments' },
  { n: 'Sentry', s: 'sentry', c: '362D59', d: 'errors · releases' },
  { n: 'Stripe', s: 'stripe', c: '635BFF', d: 'payments · refunds' },
  { n: 'Supabase', s: 'supabase', c: '3FCF8E', d: 'database · auth' },
  { n: 'Vercel', s: 'vercel', c: '000000', d: 'deploys · logs' }
]

export const CONNECTORS = [
  { n: 'Google Drive', s: 'googledrive', c: '4285F4', d: 'remote · HTTP' },
  { n: 'PostgreSQL', s: 'postgresql', c: '4169E1', d: 'local · stdio' },
  { n: 'Jira', s: 'jira', c: '0052CC', d: 'remote · OAuth' },
  { n: 'Playwright', s: 'playwright', c: '2EAD33', d: 'local · browser' },
  { n: 'Hugging Face', s: 'huggingface', c: 'FFD21E', d: 'remote · HTTP' },
  { n: 'Your own', s: '', c: '', d: 'any MCP server' }
]

/** Built-in tools every teammate can be given; amber ones always ask first. */
export const TOOLS = [
  ['remember'], ['recall'], ['search_knowledge'], ['read_file'], ['write_file'], ['create_presentation'], ['create_spreadsheet'],
  ['create_document'], ['create_pdf'], ['convert_file'], ['fetch_url'], ['replay_recording'], ['github_open_pull_request'],
  ['slack_post_message'], ['run_command', true]
]

export const BOARD = [
  ['Quinn', [[0.0, '09:00', 'Q3 deck + sheet'], [4.2, '13:10', 'Cohort analysis']]],
  ['Ada', [[0.8, '09:45', 'Fix flaky login test'], [3.1, '12:05', 'PR #212 opened'], [6.2, '15:10', 'Release notes']]],
  ['Kai', [[1.2, '10:10', 'Cert renewed'], [4.7, '13:42', 'API restart, approved']]],
  ['Iris', [[1.6, '10:35', 'Competitor brief'], [5.0, '14:00', '18 sources checked']]],
  ['Pip', [[0.3, '09:20', '23 tickets answered'], [3.8, '12:50', 'FAQ updated']]],
  ['Wren', [[2.4, '11:25', 'Launch announcement'], [6.9, '15:55', 'End-of-day note', true]]]
]

/** The chapters of the day; the nav clock follows them as you scroll. */
export const CHAPTERS = [
  { id: 'hero', time: '09:00', label: 'Monday, first task' },
  { id: 'hire', time: '09:05', label: '01 · Hire' },
  { id: 'equip', time: '09:10', label: '02 · Equip' },
  { id: 'handoff', time: '09:15', label: '03 · Hand off' },
  { id: 'work', time: '09:16', label: '04 · The work' },
  { id: 'together', time: '11:00', label: '05 · Together' },
  { id: 'asks', time: '13:42', label: '06 · Asks first' },
  { id: 'learns', time: '15:00', label: '07 · Learns' },
  { id: 'board', time: '17:00', label: '08 · Wrap-up' },
  { id: 'trust', time: '17:20', label: '09 · Yours' },
  { id: 'download', time: '17:30', label: 'Your turn' }
]
