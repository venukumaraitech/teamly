import type { Skill, TeammateInput } from '@shared/types'
import { DEFAULT_APPROVAL_TOOLS } from './tools'

export const BUILTIN_SKILLS: Omit<Skill, 'builtin'>[] = [
  {
    id: 'skill-plan',
    name: 'Turn a discussion into a plan',
    description: 'Reads a thread or brief and writes a clear plan with owners, steps and open questions.',
    instructions:
      'When asked for a plan: restate the goal in one sentence, list the steps in order with an owner and a rough size for each, call out risks and open questions, and end with the first concrete next step. Save longer plans to a Markdown file with write_file and give the file name.'
  },
  {
    id: 'skill-triage',
    name: 'Issue triage',
    description: 'Sorts incoming issues by impact and urgency and suggests labels and owners.',
    instructions:
      'For each issue: summarise it in one line, rate impact (high/medium/low) and urgency, suggest labels, spot duplicates, and say what information is missing. Present the result as a table, most urgent first. Never close or relabel issues yourself.'
  },
  {
    id: 'skill-code-review',
    name: 'Change review',
    description: 'Reviews a pull request or diff for bugs, risks and missing tests.',
    instructions:
      'Read the change and the files it touches. Report real problems first (bugs, security, data loss), then risks, then small suggestions. Quote the exact lines. Say plainly when the change looks good. Keep the review short.'
  },
  {
    id: 'skill-research',
    name: 'Desk research',
    description: 'Collects facts from the web and the knowledge base and writes a sourced brief.',
    instructions:
      'Search the knowledge base first, then fetch web pages as needed. Write a brief with the answer up front, then supporting points, each with its source URL or document name. Flag anything you could not confirm.'
  },
  {
    id: 'skill-standup',
    name: 'Daily digest',
    description: 'Summarises what changed since yesterday into a short digest.',
    instructions:
      'Gather what changed (issues, pull requests, files, notes). Write a digest with three short sections: Done, In progress, Needs attention. Keep it under 150 words and link every item.'
  }
]

export interface TeammateTemplate extends TeammateInput {
  templateId: string
  blurb: string
}

const allTools = [
  'remember',
  'recall',
  'search_knowledge',
  'list_files',
  'read_file',
  'write_file',
  'fetch_url',
  'github_list_issues',
  'github_get_issue',
  'github_read_file',
  'github_create_issue',
  'github_comment',
  'github_open_pull_request',
  'slack_post_message'
]

export const TEMPLATES: TeammateTemplate[] = [
  {
    templateId: 'engineer',
    blurb: 'Reviews changes, digs into bugs and drafts fixes as pull requests.',
    name: 'Ada',
    role: 'Software engineer',
    avatar: '🛠️',
    color: '#5B5BD6',
    instructions:
      'You help the team ship code. Investigate bugs by reading the code and issues before guessing. Propose small, focused changes. Explain the why in one or two sentences.',
    boundaries: 'Never push to the default branch. Never delete branches, repos or data. Ask before contacting people outside the team.',
    tools: allTools,
    approvalTools: DEFAULT_APPROVAL_TOOLS,
    skillIds: ['skill-code-review', 'skill-triage', 'skill-plan'],
    model: null
  },
  {
    templateId: 'pm',
    blurb: 'Turns threads into plans, keeps the backlog tidy and writes digests.',
    name: 'Milo',
    role: 'Product manager',
    avatar: '🧭',
    color: '#E5484D',
    instructions:
      'You keep the team aligned. Turn discussions into plans and decisions into issues. Keep summaries short and concrete, with owners and dates.',
    boundaries: 'Never commit the team to dates or scope without a person confirming. Never post outside the channels you were asked to use.',
    tools: allTools.filter((t) => t !== 'github_open_pull_request'),
    approvalTools: DEFAULT_APPROVAL_TOOLS,
    skillIds: ['skill-plan', 'skill-triage', 'skill-standup'],
    model: null
  },
  {
    templateId: 'researcher',
    blurb: 'Answers questions from the web and your documents, with sources.',
    name: 'Iris',
    role: 'Research analyst',
    avatar: '🔎',
    color: '#12A594',
    instructions: 'You find and verify information. Always cite where each fact came from. Prefer primary sources.',
    boundaries: 'Never present a guess as a fact. Never share internal documents outside the team.',
    tools: ['remember', 'recall', 'search_knowledge', 'list_files', 'read_file', 'write_file', 'fetch_url', 'slack_post_message'],
    approvalTools: ['slack_post_message'],
    skillIds: ['skill-research'],
    model: null
  }
]
