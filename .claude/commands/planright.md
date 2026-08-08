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

If a file is attached to this message, read it. Claude reads PDFs natively. For DOCX:

```bash
pip install python-docx --break-system-packages -q 2>/dev/null
python3 -c "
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

## Step 5 — Deliver

Save the final .docx to the outputs folder and share it with the user via a file link.
