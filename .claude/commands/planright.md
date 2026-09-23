Build a realistic, research-grounded roadmap toward a stated ambition, and generate a personalized plan document.

**Input:** $ARGUMENTS
(Describe your ambition and your timeline in the message, e.g. "become an ML engineer within 18 months." Attach your resume file to this message, or paste it inline.)

---

## Step 1 — Extract ambition and timeline

Read `$ARGUMENTS` for what the person wants to achieve and by when. Do not
force it into a rigid format — people phrase these differently. If either
the ambition or the timeline is genuinely absent from the message, ask for
it directly before continuing.

## Step 2 — Extract the resume

If a file is attached to this message, read it. Claude reads PDFs natively. For DOCX,
use plain `python` (requires `python-docx` already installed) unless the user has
said to use `uv` instead, in which case prefix with `uv run --with python-docx`:

```bash
python -c "
import docx, sys
doc = docx.Document(sys.argv[1])
print('\n'.join(p.text for p in doc.paragraphs if p.text.strip()))
" /path/to/resume.docx
```

If no file is attached and no resume text was pasted, ask: "Please attach your resume as a PDF or Word doc, or paste it as text."

## Step 3 — Ask before planning (do not skip this step)

Read the master prompt:

```bash
cat ~/.claude/commands/planright-prompt.md
```

Follow its Phase 0 exactly: infer as much as you reasonably can from the
resume, ambition, and timeline first, then ask at most five questions total
covering only what is genuinely unresolved and highest-impact, grouped
under whichever of the four category headers the master prompt specifies
actually apply. Then stop and wait for the user's reply in a subsequent
turn — do not simulate their answers, and do not proceed to research or
drafting in the same turn you ask these questions.

This is the only round. Whatever the reply leaves unresolved, do not ask
again — make the most reasonable inference and carry it forward as an
explicit, labeled assumption in the Reality Check section. Confirm and
proceed:

> "Got it — building your roadmap now. I'll research the space live and give you an honest read on whether this ambition and timeline are realistic, then the specific plan to get there. This takes 15-25 minutes."

## Step 4 — Execute the master prompt

Replace the placeholders in the master prompt with the content from Steps 1-3:

```
THE PERSON'S BACKGROUND:
[resume text from Step 2]

THE AMBITION:
[ambition from Step 1]

THE TIMELINE:
[timeline from Step 1]

CLARIFICATION STATUS:
COMPLETE

[the full question-and-answer transcript from Step 3]
```

Follow every phase in the master prompt in sequence, including the
mandatory live web research. Do not skip or abbreviate any phase.

## Step 4b — Use the standardized builder (do not write new docx/chart code)

The navy/gold styling, page layout, table formats, and chart styling
described in the master prompt are already implemented in standardized
scripts installed alongside this command:

```
~/.claude/commands/planright-lib/build_docx.mjs   (entry point, .docx)
~/.claude/commands/planright-lib/build_pdf.mjs    (entry point, .pdf)
~/.claude/commands/planright-lib/doc_model.mjs    (imported by both)
~/.claude/commands/planright-lib/style.mjs        (imported by doc_model)
~/.claude/commands/planright-lib/budgets.mjs      (imported by doc_model)
~/.claude/commands/planright-lib/chart_gantt.py
~/.claude/commands/planright-lib/chart_radar.py
```

Only the two `build_*.mjs` scripts are invoked directly; the other three
`.mjs` files are their shared imports and must sit in the same directory.

If a build fails with `ERR_MODULE_NOT_FOUND`, the install is incomplete. If
the missing name is `docx` or `pdfkit`, the npm packages were never
installed next to the scripts, and this fixes it:

```bash
npm install --prefix ~/.claude/commands/planright-lib docx pdfkit
```

The `--prefix` matters: Node resolves these imports from the script's own
directory, not from the directory you are working in, so installing them
anywhere else will not be found. If the missing name is one of the local
`.mjs` files instead, re-run the full install command from the README.

Follow the master prompt's VISUALS REQUIREMENTS, LENGTH BUDGETS, and
DOCUMENT REQUIREMENTS sections to build the JSON data described there — the
shape is fully specified by those sections' prose (schema files are not
fetched by this install path; infer the JSON shape from the section
descriptions rather than asking the user for a schema file). Two things to
get right the first time, because the builder rejects the file rather than
quietly accepting it:

- Every roadmap phase needs a `dailySchedule` with `mode` and `rows`. There
  is no `actions` field any more; the daily schedule is the action list.
- Every field has a hard word budget. The builder refuses to build and
  lists each field that ran over.

Then run (plain `python`,
requires `matplotlib`/`numpy` already installed; if the user has said to
use `uv` instead, prefix each chart command with `uv run --with matplotlib`
/ `uv run --with matplotlib --with numpy`):

```bash
cd $(mktemp -d)
python ~/.claude/commands/planright-lib/chart_gantt.py gantt.json chart_gantt.png
python ~/.claude/commands/planright-lib/chart_radar.py radar.json chart_radar.png
node ~/.claude/commands/planright-lib/build_docx.mjs docx_input.json roadmap.docx
node ~/.claude/commands/planright-lib/build_pdf.mjs  docx_input.json roadmap.pdf
```

Both renderers read the same `docx_input.json`, so build both from that one
file. Do not convert the .docx to PDF with LibreOffice, Word, or anything
else: `build_pdf.mjs` renders the PDF natively and needs neither installed.
Do not write new document-generation or chart-generation code — write only
the three JSON files above.

## Step 5 — Deliver

Save both the .docx and the .pdf to the outputs folder and share both with the user via file links.
