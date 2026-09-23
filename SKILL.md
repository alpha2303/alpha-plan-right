---
name: planright
description: >
  Builds a realistic, research-grounded roadmap to help someone achieve a stated
  ambition within a stated timeline, delivered as a richly formatted document in
  both Word (.docx) and PDF. Invoke with: /planright with your resume attached
  (or pasted) and your ambition and timeline described in the message.
  Use this skill whenever the user types /planright, describes a career or life goal
  and asks for a plan, asks "how do I get from here to X", wants an honest read on
  whether their goal and timeline are realistic, or says anything like "help me plan
  my path to become X", "is my timeline realistic", "I want to achieve X by [date],
  what should I do", or "build me a roadmap for Y". Always ask clarifying questions
  about ambiguity, constraints, and risk tolerance before building any plan — this
  skill must never skip that step, even if the user seems to want an instant answer.
  The output is a detailed roadmap document with an honest feasibility verdict, a
  gap analysis, phased milestones scaled to the stated timeline, a risk register with
  a fallback plan, and a one-page reference card for ongoing check-ins.
---

# PlanRight — Realistic Roadmap Builder

> **Packaging note for maintainers:** this skill's document and chart
> generation depends on `references/builders/` (the standardized renderers,
> the shared document model, and their JSON schemas), not just
> `references/master-prompt.md`. Whatever process packages this skill into a
> `.skill` file must include the entire `references/` tree, including the
> `builders/` subfolder, or Step 5 below will have nothing to invoke.
> `build_docx.mjs` and `build_pdf.mjs` both import `doc_model.mjs`,
> `style.mjs`, and `budgets.mjs` from the same directory, so a partial copy
> fails at import time rather than degrading.

## Invocation

Users trigger this skill with a slash command. Three supported input modes:

**Mode 1 — Resume attached + ambition/timeline described inline**
```
/planright
I want to become an ML engineer within 18 months.
[attached: resume.pdf  or  resume.docx]
```

**Mode 2 — Resume text pasted + ambition/timeline described inline**
```
/planright
Ambition: start a company in the climate tech space. Timeline: 2 years.
[pasted resume text]
```

**Mode 3 — Partial information**
If the resume, the ambition, or the timeline is missing from the message,
ask for whichever is missing before doing anything else. This is separate
from — and comes before — the deeper Phase 0 clarification in the master
prompt, which digs into ambiguity and constraints once all three basic
inputs exist.

---

## Step 1: Extract Inputs

**Resume — from attached file or inline text:**

If the user attached a file, read it. Claude can read PDF files natively.
For DOCX files, use the bash tool to extract text. Use plain `python`
(requires `python-docx` already installed) unless the user has said to use
`uv` instead, in which case prefix with `uv run --with python-docx`:

```bash
python -c "
import docx, sys
doc = docx.Document(sys.argv[1])
print('\n'.join(p.text for p in doc.paragraphs if p.text.strip()))
" /path/to/resume.docx
```

If the user pasted resume text directly, use it as-is.

If no resume is provided at all, ask: "Please attach your resume as a PDF or
Word doc (or paste the text) and I'll get started."

**Ambition and timeline — from the message text:**

Read the message for what the person wants to achieve and by when. If either
is genuinely absent (not just informally phrased), ask for it directly.
Do not guess a timeline that was never stated.

---

## Step 2: Do Not Begin Immediately — Ask First

This is the opposite of a "start right away" skill. Read the full master
prompt from `references/master-prompt.md` and follow its Phase 0 exactly:
infer as much as you reasonably can from the resume, ambition, and timeline
first, then identify what is genuinely unresolved across the four category
headers the master prompt specifies (Ambition clarity, Constraints and
resources, Risk tolerance and non-negotiables, Success definition and
stakes). Ask at most five questions total, covering only the
highest-impact unknowns — do not pad the list to cover every category, and
do not ask anything you could reasonably infer.

Then stop. Wait for the user's reply in a subsequent turn. Do not simulate
their answers. Do not continue to research or drafting in the same turn you
ask these questions — that defeats the entire point of asking.

This is the only round of questions. Whatever the user's reply leaves
unresolved, do not go back and ask again — make the most reasonable
inference and carry it forward as an explicit, labeled assumption in the
Reality Check section. Confirm you're proceeding and move to Step 3:

> "Got it — building your roadmap now. I'll research the space live and give
> you an honest read on whether this ambition and timeline are realistic,
> then the specific plan to get there. This takes 15-25 minutes."

---

## Step 3: Execute the Master Prompt

Replace the placeholders in `references/master-prompt.md` with the content
gathered so far:

```
THE PERSON'S BACKGROUND:
[extracted resume text]

THE AMBITION:
[the person's stated ambition]

THE TIMELINE:
[the person's stated timeline]

CLARIFICATION STATUS:
COMPLETE

[the full question-and-answer transcript from Step 2]
```

Follow every remaining phase (1 through 6) in the master prompt in sequence.
Do not skip or abbreviate any phase, including the mandatory live web
research in Phase 1 and Phase 2. Every phase builds on the previous one.

---

## Step 4: Output — What You Are Building

Two files, a .docx and a .pdf, both rendered from the same content in this
exact page order:

1. Cover page — ambition (adjusted form), original ambition in smaller text, date
2. Preface — how to read the document, what it will and won't do
3. Reality Check — the verdict box: is this achievable in this timeline
4. Gap Analysis — scoring table, skill-gap radar chart, Gap Briefing blocks for every score 7 or below
5. Research Brief — the evidence behind the Reality Check verdict
6. The Roadmap — timeline chart scaled to the actual stated timeline, milestone table, phase-by-phase detail with a daily schedule table inside every phase
7. Risk and Contingency Planning — risk register table, Plan B
8. Accountability and Tracking — check-in cadence, metrics, tracking format
9. Closing paragraph addressed directly to the person
10. Roadmap at a Glance — final page, one page only, dark navy design

This must match `references/master-prompt.md`'s DOCUMENT REQUIREMENTS
page order exactly; if you edit one, edit both.

9 mandatory visual elements — reality check verdict box, color-coded gap
scoring table, skill-gap radar chart, roadmap timeline (Gantt-style) chart,
milestone table, a daily schedule table per roadmap phase, risk register
table, research summary table, and the final reference card. These are
already implemented by the standardized builder and chart scripts in
`references/builders/` — produce the JSON data described in
`references/master-prompt.md`'s VISUALS REQUIREMENTS section, then run the
standardized scripts per Step 5. Do not write new document-generation or
chart-generation code, and do not convert the .docx to PDF with LibreOffice,
Word, or any other tool: `build_pdf.mjs` renders the PDF natively from the
same content.

The daily schedule table replaces the old free-text action list: it is the
phase's action list, sequenced by day, so do not write both. Its
granularity rule and 16-row cap are in the master prompt's Phase 4.

Document spec: navy (#1F3864) and gold (#C9A84C), Arial 11pt, US Letter,
1-inch margins, running headers — all implemented by the standardized
builders. The PDF substitutes Helvetica, which is metrically compatible
with Arial, so both formats break lines in the same places.

---

## Step 5: Build Workflow

1. Write `gantt_input.json` and `radar_input.json` matching
   `references/builders/schema/{gantt,radar}-input.schema.json`
2. Run (plain `python`, requires `matplotlib`/`numpy` already installed;
   if the user has said to use `uv` instead, prefix each command with
   `uv run --with matplotlib` / `uv run --with matplotlib --with numpy`):
   ```bash
   python references/builders/chart_gantt.py gantt_input.json chart_gantt.png
   python references/builders/chart_radar.py radar_input.json chart_radar.png
   ```
3. Write `docx_input.json` matching
   `references/builders/schema/docx-input.schema.json`, referencing the two
   PNG paths above in its `gapAnalysis.radarChartImage` /
   `roadmap.ganttChartImage` fields
4. Build both formats from that one JSON file:
   ```bash
   node references/builders/build_docx.mjs docx_input.json <output>.docx
   node references/builders/build_pdf.mjs  docx_input.json <output>.pdf
   ```
   Both read the same input and render the same document model, so they
   cannot disagree. Neither needs LibreOffice or Word: the PDF is rendered
   natively, not converted.
5. Verify both files were created — debug the JSON and rerun if either
   script errors. A length-budget failure prints every over-long field at
   once, so fix them all before rerunning rather than one per cycle. If a
   renderer instead fails with `ERR_MODULE_NOT_FOUND` for `docx` or
   `pdfkit`, its npm dependencies are not installed next to the scripts;
   run this once and retry:
   ```bash
   npm install --prefix references/builders docx pdfkit
   ```
   The `--prefix` is required: Node resolves these imports from the
   renderer's own directory, not from the working directory.
6. Save both to the outputs folder and share both with the user

This must match `references/master-prompt.md`'s DOCUMENT REQUIREMENTS
page order exactly; if you edit one, edit both.

---

## Quality Bar

- Grounded, not encouraging. If the ambition or timeline as stated is not
  realistic, say so plainly in the Reality Check and give an adjusted path
  instead of softening the verdict.
- Never skip Phase 0. A plan built on unresolved ambiguity is worse than no
  plan at all — it gives false confidence.
- Specific to this person and this ambition. If a sentence could appear in
  any generic "how to achieve your goals" article, rewrite it until it could
  only appear in this one.
- Bullets over prose by default, for scannability. Reserve flowing
  paragraphs for the verdict framing, the Preface opener, and the Closing;
  everywhere else (research findings, gap assessments, phase detail) use
  short, labeled bullets instead of meaty paragraphs.
- Write to the length budgets the first time. Every field has a hard word
  limit, listed in `references/master-prompt.md`'s LENGTH BUDGETS section
  and enforced by `references/builders/budgets.mjs`. The builder refuses to
  produce the document if anything runs over and prints every offender, so
  an over-long draft costs a full rebuild cycle.
- No em dashes. Commas, colons, or periods only.
- Navy (#1F3864) and gold (#C9A84C) throughout. Arial, 11pt, US Letter.
