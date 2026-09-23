# PlanRight

**A realistic roadmap to your ambition — from your resume, your goal, and your timeline.**

Describe what you want to achieve and by when, attach your resume, and get a
detailed document, in both Word and PDF, that tells you honestly whether your ambition and
timeline are achievable, exactly where your gaps are, and the specific,
phased plan to get there. Before any of that, PlanRight asks you questions —
it will not build a plan on assumptions it never checked with you.

> Built on the same architecture pattern as [RoleFit / PrepRight](https://github.com/yeluru/prep-right) by Ravi Yeluru, adapted for ambition planning instead of interview prep.

---

## Quick Start

| How you work | What to do |
|---|---|
| Claude Code (terminal) | Install the slash command — one curl, then `/planright` |
| Claude desktop app (Cowork) | Install the `.skill` file, then `/planright` |
| Terminal without Claude | `npx planright --resume resume.pdf --ambition "..." --timeline "..."` |

---

## Install — Claude Code (terminal slash command)

Run this one command in your terminal (replace the URL with your own repo once published):

```bash
mkdir -p ~/.claude/commands/planright-lib && \
  curl -fsSL https://raw.githubusercontent.com/YOUR-USERNAME/plan-right/main/.claude/commands/planright.md \
    -o ~/.claude/commands/planright.md && \
  curl -fsSL https://raw.githubusercontent.com/YOUR-USERNAME/plan-right/main/references/master-prompt.md \
    -o ~/.claude/commands/planright-prompt.md && \
  for f in build_docx.mjs build_pdf.mjs doc_model.mjs style.mjs budgets.mjs chart_gantt.py chart_radar.py; do \
    curl -fsSL "https://raw.githubusercontent.com/YOUR-USERNAME/plan-right/main/references/builders/$f" \
      -o ~/.claude/commands/planright-lib/$f; \
  done && \
  npm install --prefix ~/.claude/commands/planright-lib docx pdfkit
```

`planright.md` and `planright-prompt.md` are the content and reasoning; the
files in `planright-lib/` are the standardized, pre-built document and chart
generators — the agent fills in JSON content, it never writes new
generation code.

Two things that command sets up, both required:

- **All five `.mjs` files together.** `build_docx.mjs` and `build_pdf.mjs`
  share `doc_model.mjs`, `style.mjs`, and `budgets.mjs`, so a partial copy
  fails at import time.
- **`npm install --prefix`, not a plain `npm install`.** Node resolves a
  script's imports from the script's own directory, so `docx` and `pdfkit`
  have to live in `planright-lib/node_modules/`. Installing them anywhere
  else, including the directory you happen to run Claude from, will not be
  found. If a build fails with `ERR_MODULE_NOT_FOUND`, re-run just that
  `npm install --prefix` line.

The PDF is rendered natively, so nothing here needs LibreOffice or Word.
By default the chart scripts run under plain `python`, so you'll need
`python` on PATH with `matplotlib` and `numpy` installed. If you'd
rather not manage that yourself, tell Claude to use [uv](https://docs.astral.sh/uv/)
instead (e.g. "use uv for the Python commands") — `uv run --with` installs
matplotlib/numpy on the fly with no pre-install needed.

Restart Claude Code, then use it from any directory:

```
/planright
I want to become an ML engineer within 18 months.
```
*(attach your resume.pdf to the same message)*

No API key needed. Claude Code handles all authentication.

---

## Install — Claude Desktop App (Cowork skill)

**Step 1 — Download the skill file**

```bash
curl -L https://github.com/YOUR-USERNAME/plan-right/releases/latest/download/planright.skill \
  -o planright.skill
```

Or download it manually from the Releases page.

**Step 2 — Install in Claude**

- Open the Claude desktop app
- Go to **Settings → Skills**
- Click **Install skill from file**
- Select the `planright.skill` file
- Click **Install**

**Step 3 — Use it**

```
/planright
Ambition: start a company in climate tech. Timeline: 2 years.
```
Attach your resume file (PDF or DOCX) to the same message. No API key needed.

---

## Install — npx (no Claude required)

For users who don't have Claude Code or the Claude desktop app. Requires Node.js 18+ and an Anthropic API key.

**Step 1 — Get an API key**

Sign up at [console.anthropic.com](https://console.anthropic.com). A full guide run costs roughly $1.50–3.00 in API credits.

**Step 2 — Run**

```bash
npx planright --resume resume.pdf --ambition "become an ML engineer" --timeline "18 months"
```

If `ANTHROPIC_API_KEY` is not set, you will be prompted to enter it interactively.

To set it permanently:
```bash
echo 'export ANTHROPIC_API_KEY=sk-ant-api03-...' >> ~/.zshrc && source ~/.zshrc
```

---

## All CLI Options

```
npx planright [options]

  -r, --resume <file|text>   Resume file (.pdf, .docx, .txt) or pasted text
  -a, --ambition <text>      What you want to achieve, in your own words
  -t, --timeline <text>      How long you have or want to take
  -o, --out <file>           Output .docx path; the .pdf lands beside it
                               [default: ./planright-roadmap.docx]
  -q, --quick                10-14 page essential roadmap (faster, lower cost)
  -m, --model <id>           Claude model  [default: claude-opus-4-6]
      --uv                   Run Python via `uv run --with` (auto-installs
                                deps). Default is direct `python` on PATH —
                                have matplotlib, numpy, pdfminer.six, and
                                python-docx installed yourself, or pass --uv.
  -h, --help                 Show this help
```

**Examples:**

```bash
# Resume file + ambition + timeline
npx planright --resume resume.pdf --ambition "become a Staff Engineer" --timeline "3 years"

# Pasted resume text
npx planright --resume "10 years in backend engineering..." --ambition "found a startup" --timeline "1 year"

# Quick version
npx planright --resume resume.pdf --ambition "..." --timeline "..." --quick --out quick-plan.docx

# Interactive mode — prompts for everything
npx planright
```

---

## What Happens Before You Get a Plan

PlanRight will not start researching or drafting the moment it has your
resume, ambition, and timeline. It infers as much as it reasonably can from
what you gave it, then asks about whatever is genuinely still unresolved —
what "success" actually means to you, what constraints shape what's
possible (time, money, location, risk tolerance), what's non-negotiable —
and waits for your answers. Only once that's resolved does it move on to
research and planning.

This happens exactly once, and it's capped at five questions so it never
turns into an interrogation. Whatever is still unclear after you answer
gets carried forward as an explicit, labeled assumption in the Reality
Check rather than triggering another round of questions. This is true
across all three surfaces: in Claude Code and Claude Desktop it's one
message you reply to in the conversation; in the standalone `npx` CLI it's
one blocking question-and-answer prompt in the terminal before the build
starts.

---

## What You Get

The same document in two formats, a `.docx` and a `.pdf`, both rendered natively from one source so they match page for page. No LibreOffice or Word conversion step is involved. Contents:

| Section | What It Contains |
|---|---|
| Cover Page | Ambition (adjusted, if applicable), original ambition, date |
| Preface | Plain-English explanation of how to read the document |
| Reality Check | A direct verdict: is this ambition achievable in this timeline, grounded in live research — not encouragement |
| Gap Analysis | Scoring table + Closing Plan blocks for every requirement scored 7 or below |
| Research Brief | The evidence behind the Reality Check: typical paths, base rates, market context, gatekeepers |
| The Roadmap | Phases scaled to your actual timeline, each with a day-by-day schedule table, milestones, and weekly time estimates |
| Risk & Contingency | A risk register with early warning signs, mitigations, and a credible Plan B |
| Accountability & Tracking | Check-in cadence, metrics, and a self-maintainable tracking format |
| Closing | An honest close — confidence grounded in preparation, not hype |
| Roadmap at a Glance | One page. Dark navy. The whole plan at a glance for ongoing check-ins. |

9 visual elements, populated fresh with your data every run from a standardized, pre-built template (not regenerated code): a Reality Check verdict box, a color-coded gap scoring table, a skill-gap radar chart, a roadmap timeline (Gantt-style) chart scaled to your actual timeline, a milestone table, a daily schedule table inside every phase, a risk register table, a research summary table, and the final reference card.

Every field in the document is written to a hard word budget, enforced by the builder, so the plan stays scannable instead of drifting into pages of prose you will not reread.

**Estimated run time:** 15-25 minutes (plus the time you spend answering the clarifying questions).

---

## What Makes the Reality Check Different

Most AI planning tools take your goal at face value and hand you a plan.
PlanRight does not.

Before it plans anything, it researches your target domain live: typical
timelines, base rates for competitive or high-failure paths, market demand,
and what's actually required versus commonly assumed to be required. Then
it gives you one of four direct verdicts:

- **Realistic as stated** — the plan proceeds on your original ambition and timeline.
- **Realistic with an adjusted timeline** — the ambition holds, the clock doesn't; here's the timeline that actually works.
- **Realistic with an adjusted scope** — the timeline holds, the ambition as framed is too big for it; here's the version that fits.
- **Not realistic as framed** — neither holds, even with strong effort; here's a concrete alternative that gets you most of what you actually wanted.

Every gap between where you are and what the ambition requires gets a
**Closing Plan**: a blunt assessment of what's missing, a sequenced plan to
close it inside your timeline, and an honest fallback if it can't be fully
closed.

---

## Requirements

| | Claude Code | Claude Desktop | npx |
|---|---|---|---|
| API key needed | No | No | Yes |
| Node.js needed | No | No | 18+ |
| LibreOffice or Word needed for the PDF | No | No | No |
| Python needed (for charts) | matplotlib, numpy on PATH — or [uv](https://docs.astral.sh/uv/) | matplotlib, numpy on PATH — or [uv](https://docs.astral.sh/uv/) | Direct `python` by default (install matplotlib, numpy, pdfminer.six, python-docx yourself), or pass `--uv` to auto-install via [uv](https://docs.astral.sh/uv/) |
| Install step | 1 curl command | .skill file | none |

---

## For Maintainers — Publishing

**Keep the prompt, schema, and builder trio in sync.** `references/master-prompt.md`'s VISUALS REQUIREMENTS and DOCUMENT REQUIREMENTS sections, `references/builders/schema/*.json`, and `references/builders/{doc_model.mjs,build_docx.mjs,chart_gantt.py,chart_radar.py}` describe the same contract three ways (prose, schema, implementation). Page order and section content live in `doc_model.mjs`; the renderers only draw blocks. Word budgets live in `budgets.mjs` and are restated in the master prompt's LENGTH BUDGETS section. Changing one without the others is how the prompt and the generated document drift apart. After any change to that contract, run `node references/builders/validate.mjs` before committing — see [CONTRIBUTING.md](./CONTRIBUTING.md).

**Update the slash command (Claude Code users):**
```bash
# After editing .claude/commands/planright.md, references/master-prompt.md,
# or references/builders/:
git add .claude/commands/planright.md references/master-prompt.md references/builders/
git commit -m "feat: update planright slash command"
git push
# Users re-run the install curl to get the update
```

**Publish to npm:**
```bash
npm version patch
git push --follow-tags
npm publish --access public
```

**Publish a GitHub Release (for .skill file):**
1. Tag the release and attach `planright.skill` as a release asset
2. Users download it from the Releases page or via the curl command above

---

## Contributing

Found a case where the Reality Check was too soft, or a roadmap that came
out generic? Open an issue. See [CONTRIBUTING.md](./CONTRIBUTING.md) for
guidelines.

---

## License

MIT — use it, fork it, build on it.
