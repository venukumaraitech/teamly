import Hero3D from './Hero3D.jsx'
import { useEffect, useState } from 'react'
import { A, DOWNLOAD, GH } from '../data'

/** The Teamly mark: a white glass tile. Same drawing as build/logo.svg. */
export function Logo({ size = 28 }) {
  return <img className="logo" src={A('logo.svg')} width={size} height={size} alt="" />
}

function useOS() {
  const [os, setOS] = useState('Windows')
  useEffect(() => {
    const p = `${navigator.userAgentData?.platform ?? ''} ${navigator.userAgent}`
    if (/Mac/i.test(p)) setOS('macOS')
    else if (/Linux|X11/i.test(p) && !/Android/i.test(p)) setOS('Linux')
  }, [])
  return os
}

/** Adds .in to every .reveal the first time it scrolls into view. */
function useReveal() {
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add('in'), io.unobserve(e.target))), { threshold: 0.15 })
    document.querySelectorAll('.reveal').forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])
}

const Arrow = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
)
const Check = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden><path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
)
const Dash = () => <span className="dash" aria-hidden />
const GitHubIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" /></svg>
)

function Nav({ os }) {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  return (
    <header className={`nav${scrolled ? ' scrolled' : ''}`}>
      <div className="wrap nav-in">
        <a className="brand" href="#top"><Logo size={30} />Teamly</a>
        <nav className="links">
          <a href="#product">Product</a>
          <a href="#how">How it works</a>
          <a href="#compare">Compare</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="nav-cta">
          <a className="btn ghost sm" href={GH} target="_blank" rel="noopener"><GitHubIcon />GitHub</a>
          <a className="btn primary sm" href={DOWNLOAD} target="_blank" rel="noopener">Download</a>
        </div>
      </div>
    </header>
  )
}

function Hero({ os }) {
  return (
    <section className="hero" id="top">
      <Hero3D />
      <div className="wrap center hero-copy">
        <a className="eyebrow" href={GH} target="_blank" rel="noopener">
          <span className="pill">New</span>Free and open source under MIT<Arrow />
        </a>
        <h1>Hand off the work.<br /><span className="accent">Get the finished file.</span></h1>
        <p className="lede">
          Teamly gives you AI teammates that run on your own computer. Describe a task in a sentence, and a teammate reads your files, does the work and hands back the deck, spreadsheet or report. No account needed.
        </p>
        <div className="ctas">
          <a className="btn primary" href={DOWNLOAD} target="_blank" rel="noopener">Download for {os}</a>
          <a className="btn ghost" href="#how">See how it works</a>
        </div>
        <p className="fine">Windows, macOS and Linux · Works with a free NVIDIA NIM key</p>
      </div>
      <div className="wrap shot-wrap">
        <div className="glow" aria-hidden><i className="g1" /><i className="g2" /><i className="g3" /></div>
        <figure className="window">
          <div className="bar"><i /><i /><i /><span>Teamly</span></div>
          <img src={A('img/app-tasks.webp')} alt="The Teamly task board: a task waiting for approval, two running, and recently delivered work" width="2160" height="1350" />
        </figure>
      </div>
    </section>
  )
}

function Difference() {
  return (
    <section className="section" id="product">
      <div className="wrap">
        <div className="head reveal">
          <p className="kicker">The difference</p>
          <h2>A chat gives you an answer.<br /><span className="muted">A teammate gives you the file.</span></h2>
          <p className="sub">Most AI tools stop at text you still have to turn into work. Teamly teammates use real tools on your computer and finish the deliverable.</p>
        </div>
        <div className="diff reveal">
          <div className="card diff-chat">
            <div className="card-label">Typical AI chat</div>
            <div className="bubble me">Turn Q3 numbers into a board deck.</div>
            <div className="bubble ai">
              Here is a suggested outline for your deck:
              <ol><li>Title slide</li><li>Revenue overview</li><li>Churn and retention</li><li>Next quarter</li></ol>
              Copy these into PowerPoint and add your charts.
            </div>
            <ul className="left">
              <li>Open the spreadsheet yourself</li>
              <li>Build the charts</li>
              <li>Make and format the slides</li>
            </ul>
          </div>
          <div className="card diff-mate">
            <div className="card-label green">Teamly teammate</div>
            <img src={A('img/chat-full.webp')} alt="Quinn, a data analyst teammate, reads the report, builds q3-numbers.xlsx and q3-results.pptx, and summarises the results" loading="lazy" />
          </div>
        </div>
      </div>
    </section>
  )
}

const STEPS = [
  { n: '01', t: 'Hire a teammate', d: 'Pick a ready-made role like data analyst, engineer or writer, or build your own. Each one has its own tools, memory and model.', img: 'crop-talent.webp', alt: 'The Talent Market with ready-made teammate roles' },
  { n: '02', t: 'Hand off the task', d: 'Say what you need in plain words and attach files if you like. Your teammate plans the job and works through it step by step.', img: 'crop-tasks.webp', alt: 'Handing off a task on the task board' },
  { n: '03', t: 'Get the file back', d: 'The finished deck, spreadsheet, document or PDF lands in your folder, ready to open. Ask for changes the way you would ask a colleague.', img: 'crop-chat.webp', alt: 'A finished spreadsheet and deck in the chat' }
]

function How() {
  return (
    <section className="section tint" id="how">
      <div className="wrap">
        <div className="head reveal">
          <p className="kicker">How it works</p>
          <h2>From one sentence to a finished file.</h2>
        </div>
        <div className="steps">
          {STEPS.map((s, i) => (
            <article className="card step reveal" key={s.n} style={{ transitionDelay: `${i * 80}ms` }}>
              <div className="step-img"><img src={A(`img/${s.img}`)} alt={s.alt} loading="lazy" /></div>
              <div className="step-body">
                <span className="num">{s.n}</span>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

const FILES = [
  { ext: 'PPTX', c: '#d2570f', t: 'Decks' },
  { ext: 'XLSX', c: '#1d7044', t: 'Spreadsheets' },
  { ext: 'DOCX', c: '#2b5797', t: 'Documents' },
  { ext: 'PDF', c: '#c4302b', t: 'PDFs' }
]

function Features() {
  return (
    <section className="section">
      <div className="wrap">
        <div className="head reveal">
          <p className="kicker">What you get</p>
          <h2>Built for real work,<br /><span className="muted">not just conversation.</span></h2>
        </div>
        <div className="bento">
          <article className="card tile span4 reveal">
            <div className="tile-text">
              <h3>Work that runs without you</h3>
              <p>Put a teammate on a schedule, or start it from a webhook or Slack. The Monday report is ready before you sit down.</p>
            </div>
            <div className="tile-img"><img src={A('img/crop-autonomous.webp')} alt="Autonomous work: scheduled and webhook automations" loading="lazy" /></div>
          </article>
          <article className="card tile span2 reveal">
            <div className="tile-text">
              <h3>Real files, not text</h3>
              <p>Teammates create Office documents and PDFs you can open, edit and send straight away.</p>
            </div>
            <div className="files">
              {FILES.map((f) => (
                <div className="file" key={f.ext}><span className="ext" style={{ background: f.c }}>{f.ext}</span>{f.t}</div>
              ))}
            </div>
          </article>
          <article className="card tile span2 reveal">
            <div className="tile-text">
              <h3>You approve the risky steps</h3>
              <p>Deleting files, running sensitive commands or posting for you waits for your Approve. Everything else just gets done.</p>
            </div>
            <div className="approve">
              <div className="ap-row"><span className="ap-dot" />Kai wants to run <code>kubectl rollout restart</code></div>
              <div className="ap-btns"><span className="btn ghost xs">Reject</span><span className="btn primary xs">Approve</span></div>
            </div>
          </article>
          <article className="card tile span4 reveal">
            <div className="tile-text">
              <h3>Skills and connectors</h3>
              <p>Teach a teammate your playbooks with skills, and connect GitHub, Notion, Linear, databases or any MCP server.</p>
            </div>
            <div className="tile-img"><img src={A('img/crop-skills.webp')} alt="Skills a teammate can use" loading="lazy" /></div>
          </article>
          <article className="card tile third reveal">
            <h3>Private by default</h3>
            <p>Your files and history stay on your computer. Your API key is stored in your system keychain.</p>
          </article>
          <article className="card tile third reveal">
            <h3>A team, not a bot</h3>
            <p>Group teammates so a lead can split a job and hand parts to the right people.</p>
          </article>
          <article className="card tile third reveal">
            <h3>Any model you like</h3>
            <p>Start free with NVIDIA NIM, or point Teamly at any OpenAI-compatible endpoint, including your own.</p>
          </article>
        </div>
      </div>
    </section>
  )
}

const ROWS = [
  ['Hands back finished files (decks, sheets, docs, PDFs)', true, false],
  ['Works with the files on your computer', true, false],
  ['Runs on a schedule or from a webhook', true, false],
  ['Asks before risky actions', true, false],
  ['Separate teammates with their own memory and tools', true, false],
  ['Answers questions in a chat', true, true]
]

function Compare() {
  return (
    <section className="section tint" id="compare">
      <div className="wrap narrow">
        <div className="head reveal">
          <p className="kicker">Compare</p>
          <h2>Same AI. Different job.</h2>
        </div>
        <div className="card table reveal">
          <div className="tr th"><span /><span className="col-t"><Logo size={20} />Teamly</span><span>Typical AI chat</span></div>
          {ROWS.map(([label, a, b]) => (
            <div className="tr" key={label}>
              <span>{label}</span>
              <span className="cell yes">{a ? <Check /> : <Dash />}</span>
              <span className={`cell ${b ? 'yes dim' : ''}`}>{b ? <Check /> : <Dash />}</span>
            </div>
          ))}
          <div className="tr">
            <span>Price</span>
            <span className="cell strong">Free, open source</span>
            <span className="cell muted">Usually a monthly plan</span>
          </div>
        </div>
      </div>
    </section>
  )
}

const FAQ = [
  ['Is Teamly really free?', 'Yes. Teamly is open source under the MIT license and needs no account. You bring your own AI key; NVIDIA offers a free key to get started.'],
  ['Where does my data go?', 'Your files, teammates and history are stored on your computer. Only the text of a task goes to the AI model you choose, such as NVIDIA NIM or your own endpoint.'],
  ['What can a teammate actually do?', 'Read and write files in its work folder, create decks, spreadsheets, documents and PDFs, search the web, use your connectors and skills, and run commands. Risky actions wait for your approval.'],
  ['Which computers does it run on?', 'Windows, macOS and Linux. Download the installer for your system from the GitHub releases page.'],
  ['Windows warned me about the installer. Is that normal?', 'The installer is not code-signed yet, so Windows SmartScreen may show a warning. Choose More info, then Run anyway. The full source is on GitHub if you want to check it or build it yourself.']
]

function Faq() {
  return (
    <section className="section" id="faq">
      <div className="wrap narrow">
        <div className="head reveal">
          <p className="kicker">FAQ</p>
          <h2>Questions, answered.</h2>
        </div>
        <div className="faq reveal">
          {FAQ.map(([q, a], i) => (
            <details key={q} open={i === 0}>
              <summary>{q}<span className="plus" aria-hidden /></summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}

function Final({ os }) {
  return (
    <section className="section final-wrap">
      <div className="wrap">
        <div className="final reveal">
          <Logo size={84} />
          <h2>Hand off your first task today.</h2>
          <p className="sub">Download Teamly, add a free key and hire your first teammate. It takes about three minutes.</p>
          <div className="ctas">
            <a className="btn primary" href={DOWNLOAD} target="_blank" rel="noopener">Download for {os}</a>
            <a className="btn ghost" href={GH} target="_blank" rel="noopener"><GitHubIcon />Star on GitHub</a>
          </div>
        </div>
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="footer">
      <div className="wrap foot-in">
        <div className="brand"><Logo size={24} />Teamly</div>
        <p>Built by <strong>Venu Kumar Mutyala</strong> · <a href={`${GH}/blob/main/LICENSE`} target="_blank" rel="noopener">MIT License</a> · <a href={GH} target="_blank" rel="noopener">GitHub</a></p>
      </div>
    </footer>
  )
}

export default function Page() {
  const os = useOS()
  useReveal()
  return (
    <>
      <Nav os={os} />
      <main>
        <Hero os={os} />
        <Difference />
        <How />
        <Features />
        <Compare />
        <Faq />
        <Final os={os} />
      </main>
      <Footer />
    </>
  )
}
