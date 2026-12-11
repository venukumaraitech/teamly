import {
  Activity,
  ArrowRightLeft,
  BarChart3,
  Briefcase,
  Cloud,
  FolderOpen,
  KeyRound,
  ListFilter,
  MapPin,
  Newspaper,
  Sigma,
  Wallet,
  Workflow,
  BookOpen,
  Brain,
  Brush,
  Bug,
  Code2,
  Database,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  GitBranch,
  Globe,
  GraduationCap,
  Image,
  Layout,
  Lightbulb,
  ListChecks,
  Mail,
  Megaphone,
  MessageSquare,
  Palette,
  PenLine,
  Plug,
  Presentation,
  Rocket,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  Video,
  Wrench,
  type LucideIcon
} from 'lucide-react'
import { cx } from './ui'

/** The first rule whose words appear in the skill's name or description picks the icon. Order matters. */
const RULES: [RegExp, LucideIcon][] = [
  [/\b(digest|summar|newsletter|news)/, Newspaper],
  [/\b(triage|issues?|inbox|prioriti)/, ListFilter],
  [/\b(aws|azure|gcp|google cloud|cloud|serverless|lambda|kubernetes|k8s|docker|vercel|netlify|cloudflare)\b/, Cloud],
  [/\b(auth|auth0|oauth|identity|sso|login|okta|secrets?)\b/, KeyRound],
  [/\b(pay|payment|payments|stripe|finance|financial|bank|invest|investors|cap table|billing|invoice|accounting|wallet)\b/, Wallet],
  [/\b(crm|sales|salesforce|hubspot|deal|customer|support)\b/, Briefcase],
  [/\b(monitor|monitoring|observability|logs?|tracing|sentry|datadog|alert|incident)\b/, Activity],
  [/\b(location|map|maps|geo)\b/, MapPin],
  [/\b(math|maths|equation|statistics)\b/, Sigma],
  [/\b(migrat|convert|transform)/, ArrowRightLeft],
  [/\b(automation|automate|workflow|zapier|n8n)\b/, Workflow],
  [/\b(box|drive|dropbox|storage|files?)\b/, FolderOpen],
  [/\blsp\b/, Code2],
  [/\bpdf\b/, FileText],
  [/\b(docx|word document|word)\b/, FileText],
  [/\b(xlsx|excel|spreadsheet|csv)\b/, FileSpreadsheet],
  [/\b(pptx|powerpoint|slides?|deck|presentation)\b/, Presentation],
  [/\b(mcp|connector|integration|api)\b/, Plug],
  [/\b(test|testing|playwright|e2e|qa)\b/, FlaskConical],
  [/\b(debug|bug|fix)\b/, Bug],
  [/\b(git|github|commit|pull request|pr)\b/, GitBranch],
  [/\b(security|secure|audit|vulnerab)/, Shield],
  [/\b(sql|database|postgres|supabase|schema)\b/, Database],
  [/\b(data|analytics|chart|dashboard|metrics)\b/, BarChart3],
  [/\b(mobile|ios|android|react native)\b/, Smartphone],
  [/\b(frontend|ui|ux|web design|landing|artifact)\b/, Layout],
  [/\b(theme|brand|style guide|colou?r)\b/, Palette],
  [/\b(art|canvas|design|drawing|illustration|poster)\b/, Brush],
  [/\b(image|photo|picture)\b/, Image],
  [/\b(video|animation|motion|hyperframes)\b/, Video],
  [/\b(browser|scrap|crawl|website)\b/, Globe],
  [/\b(email|mail|newsletter)\b/, Mail],
  [/\b(marketing|seo|ads?|growth|launch)\b/, Megaphone],
  [/\b(comms|communication|announce|slack|chat)\b/, MessageSquare],
  [/\b(writ|copy|blog|essay|edit)/, PenLine],
  [/\b(research|search|investigat)/, Search],
  [/\b(brainstorm|idea|grill)/, Lightbulb],
  [/\b(plan|prd|spec|todo|task)\b/, ListChecks],
  [/\b(docs?|documentation|readme|knowledge)\b/, BookOpen],
  [/\b(deploy|release|ship|devops|ci)\b/, Rocket],
  [/\b(review|refactor|code|codebase|typescript|python|domain)\b/, Code2],
  [/\b(skill|creator|builder|tool)\b/, Wrench],
  [/\b(think|reason|memory|learn)\b/, Brain]
]

/** Plugin Market categories, for plugins whose name and description match no rule. */
const CATEGORY: Record<string, LucideIcon> = {
  security: Shield,
  design: Palette,
  development: Code2,
  productivity: ListChecks,
  database: Database,
  location: MapPin,
  monitoring: Activity,
  migration: ArrowRightLeft,
  deployment: Rocket,
  automation: Workflow,
  learning: GraduationCap,
  testing: FlaskConical,
  math: Sigma
}

const TINTS = [
  'bg-[#eef6ff] text-[#2563eb]',
  'bg-[#effbf3] text-[#16a34a]',
  'bg-[#fff7ed] text-[#ea580c]',
  'bg-[#fdf2f8] text-[#db2777]',
  'bg-[#f5f3ff] text-[#7c3aed]',
  'bg-[#ecfeff] text-[#0891b2]',
  'bg-[#fefce8] text-[#ca8a04]',
  'bg-[#fef2f2] text-[#dc2626]'
]

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

export function skillIconFor(name: string, description = ''): LucideIcon {
  const words = name.replace(/[-_/]+/g, ' ').toLowerCase()
  // The name decides first; the description only when the name says nothing.
  return RULES.find(([re]) => re.test(words))?.[1] ?? RULES.find(([re]) => re.test(description.toLowerCase()))?.[1] ?? Sparkles
}

/** A coloured tile with an icon that fits what the skill does, so skills are told apart at a glance. */
export function SkillIcon({
  name,
  description,
  category,
  learned,
  size = 36
}: {
  name: string
  description?: string
  /** A plugin's category, used when neither the name nor the description says enough. */
  category?: string
  learned?: boolean
  size?: number
}) {
  const picked = skillIconFor(name, description)
  const fromCategory = category ? CATEGORY[category.toLowerCase()] : undefined
  const Icon = learned ? GraduationCap : picked === Sparkles && fromCategory ? fromCategory : picked
  return (
    <span className={cx('flex shrink-0 items-center justify-center rounded-lg', TINTS[hash(name) % TINTS.length])} style={{ width: size, height: size }}>
      <Icon size={Math.round(size * 0.45)} />
    </span>
  )
}
