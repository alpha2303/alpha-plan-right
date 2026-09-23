/**
 * Core agentic runner for planright.
 *
 * Flow:
 *   1. Run the Phase 0 clarification pass (lib/clarify.js) — blocking, exactly
 *      one round for the CLI path.
 *   2. Load master prompt, inject resume + ambition + timeline + the
 *      clarification transcript.
 *   3. Run agentic Claude API loop — tool calls executed locally.
 *   4. Detect the generated .docx and .pdf, render the PDF here if the model
 *      skipped it, and copy both to the user's output path.
 */

import Anthropic from '@anthropic-ai/sdk';
import { readFileSync, copyFileSync, existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOL_DEFINITIONS, executeTool, runBash } from './tools.js';
import { clarify } from './clarify.js';

const __dirname  = dirname(fileURLToPath(import.meta.url));
const PROMPT_PATH = join(__dirname, '..', 'references', 'master-prompt.md');

const BUILDER_DIR   = join(__dirname, '..', 'references', 'builders');
const DOCX_BUILDER  = join(BUILDER_DIR, 'build_docx.mjs');
const PDF_BUILDER   = join(BUILDER_DIR, 'build_pdf.mjs');
const CHART_GANTT   = join(BUILDER_DIR, 'chart_gantt.py');
const CHART_RADAR   = join(BUILDER_DIR, 'chart_radar.py');
const SCHEMA_DIR    = join(BUILDER_DIR, 'schema');

function builderAddendum(useUv) {
  const gantt = useUv
    ? `uv run --with matplotlib "${CHART_GANTT}" <gantt-input.json> <output.png>`
    : `python "${CHART_GANTT}" <gantt-input.json> <output.png>`;
  const radar = useUv
    ? `uv run --with matplotlib --with numpy "${CHART_RADAR}" <radar-input.json> <output.png>`
    : `python "${CHART_RADAR}" <radar-input.json> <output.png>`;
  // The npm side needs no install here: the CLI ships docx and pdfkit as its
  // own dependencies, so they resolve from the installed package.
  const depsNote = useUv
    ? 'No "npm install" or "pip install matplotlib" step is needed — the ' +
      'document renderers resolve their dependencies from this package, and ' +
      '"uv run --with" installs matplotlib/numpy on the fly for that one command.'
    : 'No "npm install" step is needed — the document renderers resolve ' +
      'their dependencies from this package. The chart scripts require ' +
      'matplotlib and numpy to already be installed in the active Python ' +
      'environment; if a chart command fails with a ModuleNotFoundError, run ' +
      '"python -m pip install matplotlib numpy" once and retry.';

  return `
---
STANDARDIZED BUILD TOOLS — use these, do not write new document-builder or
chart-generation code. The navy/gold styling, page layout, table formats,
and callout formats described above are already implemented in these
scripts; your job is only to produce the JSON content they read.

  Docx renderer : node "${DOCX_BUILDER}" <docx-input.json> <output.docx>
  PDF renderer  : node "${PDF_BUILDER}" <docx-input.json> <output.pdf>
  Gantt chart   : ${gantt}
  Radar chart   : ${radar}

Schemas for these three JSON inputs are at: ${SCHEMA_DIR}

Write only the JSON data files (via write_file), generate the two chart
PNGs first, then build the document last, referencing the chart PNG paths
in the docx JSON's gapAnalysis.radarChartImage / roadmap.ganttChartImage
fields.

Run BOTH renderers against the same JSON file: they share a document model,
so the .docx and .pdf match by construction. Do not convert one into the
other, and do not invoke LibreOffice or Word — the PDF renderer is native
and needs neither. ${depsNote}
`;
}

const QUICK_ADDENDUM = `
---
QUICK MODE: Produce a 10-14 page abbreviated roadmap covering only:
  1. Reality Check verdict box (full — this cannot be cut)
  2. Gap Analysis scoring table + Gap Briefings for the top 3 gaps only
  3. The Roadmap: milestone table plus every phase's daily schedule table,
     with the surrounding detail condensed to the objective, one checkpoint,
     and one course-correction bullet per phase. The daily schedule tables
     stay: they are the plan. Use weekly-template mode throughout so each
     phase costs one short table rather than a calendar.
  4. Risk Register limited to the top 3 risks, with the Plan B trimmed to
     its framing sentence plus two evidence bullets
  5. Roadmap at a Glance (still mandatory, one page)
Skip all charts except the Roadmap Timeline Chart. Fold the Research Brief
into 2-3 sentences inside the Reality Check instead of a separate section
with its own summary table. Fold Accountability and Tracking into the
Roadmap at a Glance instead of a separate section.
Mark the cover page "Quick Plan Edition".
`;

const SPINNER = ['⠋','⠙','⠹','⠸','⠼','⠴','⠦','⠧','⠇','⠏'];

class Progress {
  #i = 0; #t = null; #msg = '';
  start(msg) {
    this.#msg = msg;
    process.stdout.write('\n');
    this.#t = setInterval(() => {
      process.stdout.write(`\r  ${SPINNER[this.#i++ % SPINNER.length]}  ${this.#msg}   `);
    }, 80);
  }
  set(msg) { this.#msg = msg; }
  tool(name, input) {
    const preview = (
      name === 'bash'       ? input.command :
      name === 'web_fetch'  ? input.url :
      name === 'write_file' ? input.path :
      name === 'read_file'  ? input.path : ''
    ) || '';
    this.set(`[${name}] ${preview.slice(0, 72)}${preview.length > 72 ? '…' : ''}`);
  }
  done() {
    clearInterval(this.#t);
    process.stdout.write(`\r  ✓  ${this.#msg}                              \n`);
  }
}

export async function run({ resume, ambition, timeline, outPath, quick = false, model = 'claude-opus-4-6', useUv = false }) {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  let masterPrompt;
  try { masterPrompt = readFileSync(PROMPT_PATH, 'utf8'); }
  catch { console.error('\nCould not load references/master-prompt.md — reinstall with: npx planright\n'); process.exit(1); }

  console.log('\n┌──────────────────────────────────────────────┐');
  console.log('│  PlanRight — Realistic Roadmap Builder        │');
  console.log('└──────────────────────────────────────────────┘');
  console.log(`\n  Model    : ${model}`);
  console.log(`  Mode     : ${quick ? 'Quick (10-14 page)' : 'Full (detailed roadmap)'}`);
  console.log(`  Ambition : ${ambition}`);
  console.log(`  Timeline : ${timeline}`);
  console.log(`  Output   : ${resolve(outPath)}`);
  console.log(`  Python   : ${useUv ? 'uv run --with (auto-installs deps)' : 'direct python (--uv to switch)'}`);

  // ── Phase 0: clarification — blocking, exactly one round for the CLI ─────
  const { resumeText, transcript } = await clarify({ resume, ambition, timeline, model, useUv });

  // Function-form replacements avoid Node treating $&, $1, etc. inside the
  // injected text as special String.replace patterns.
  const userMessage = masterPrompt
    .replace('[Paste resume here]', () => resumeText)
    .replace("[Paste the ambition here, in the person's own words]", () => ambition)
    .replace('[Paste the stated timeline here]', () => timeline)
    .replace('[PENDING]', () => `COMPLETE\n\n${transcript}`)
    + builderAddendum(useUv)
    + (quick ? QUICK_ADDENDUM : '');

  const workDir = mkdtempSync(join(tmpdir(), 'planright-'));

  const progress = new Progress();
  progress.start('Getting started…');

  const messages = [{ role: 'user', content: userMessage }];
  let docxPath = null;
  let pdfPath = null;
  let docxInputJson = null;
  let iter = 0;
  const MAX = 80;

  while (iter++ < MAX) {
    const response = await client.messages.create({
      model, max_tokens: 16000, tools: TOOL_DEFINITIONS, messages,
    });

    messages.push({ role: 'assistant', content: response.content });

    // Hint progress from Claude's narration
    const txt = (response.content.find(b => b.type === 'text')?.text || '').toLowerCase();
    if (txt.includes('reality check') || txt.includes('feasib')) progress.set('Assessing feasibility…');
    else if (txt.includes('research') || txt.includes('fetching')) progress.set('Researching the target domain…');
    else if (txt.includes('gap analysis') || txt.includes('gap briefing')) progress.set('Scoring gaps…');
    else if (txt.includes('risk') || txt.includes('contingency')) progress.set('Mapping risks and contingencies…');
    else if (txt.includes('roadmap') || txt.includes('phase')) progress.set('Building the roadmap…');
    else if (txt.includes('chart') || txt.includes('matplotlib')) progress.set('Generating charts…');
    else if (txt.includes('docx') || txt.includes('pdf') || txt.includes('building document')) progress.set('Building the document…');

    if (response.stop_reason === 'end_turn') {
      progress.done();
      const finalText = response.content.find(b => b.type === 'text')?.text || '';
      docxPath = docxPath || sniffOutput(finalText, workDir, 'docx');
      pdfPath = pdfPath || sniffOutput(finalText, workDir, 'pdf');
      break;
    }

    const toolBlocks = response.content.filter(b => b.type === 'tool_use');
    if (!toolBlocks.length) { progress.done(); break; }

    const results = [];
    for (const block of toolBlocks) {
      progress.tool(block.name, block.input);
      const result = await executeTool(block.name, block.input, workDir, useUv);

      // Track the built files, and the JSON they were built from, out of the
      // bash traffic. The JSON matters because it lets us render a missing
      // format ourselves below rather than failing the run.
      if (block.name === 'bash') {
        const command = block.input.command || '';
        const combined = (result.stdout || '') + command;
        for (const [ext, assign] of [['docx', p => { docxPath = p; }], ['pdf', p => { pdfPath = p; }]]) {
          const m = combined.match(new RegExp(`([^\\s\`"'\\n]+\\.${ext})`, 'i'));
          if (m) { const c = resolve(workDir, m[1]); if (existsSync(c)) assign(c); }
        }
        const j = command.match(/build_(?:docx|pdf)\.mjs["']?\s+["']?([^\s`"'\n]+\.json)/i);
        if (j) { const c = resolve(workDir, j[1]); if (existsSync(c)) docxInputJson = c; }
      }

      results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result) });
    }

    messages.push({ role: 'user', content: results });
  }

  if (iter >= MAX) console.warn('\n  Warning: reached iteration limit — roadmap may be incomplete.');

  const docxSrc = docxPath || scanDir(workDir, 'docx');
  if (!docxSrc || !existsSync(docxSrc)) {
    console.error(`\n  Error: .docx not found. Working dir preserved at: ${workDir}\n`);
    process.exit(1);
  }

  // Both formats are part of the deliverable. If the model skipped the PDF,
  // render it here from the same JSON rather than shipping half the output.
  let pdfSrc = pdfPath || scanDir(workDir, 'pdf');
  if ((!pdfSrc || !existsSync(pdfSrc)) && docxInputJson) {
    pdfSrc = join(workDir, 'planright-roadmap.pdf');
    const built = runBash({ command: `node "${PDF_BUILDER}" "${docxInputJson}" "${pdfSrc}"` }, workDir);
    if (built.exit_code !== 0) pdfSrc = null;
  }

  const docxOut = resolve(outPath);
  copyFileSync(docxSrc, docxOut);
  const pdfOut = docxOut.replace(/\.docx$/i, '.pdf');
  if (pdfSrc && existsSync(pdfSrc)) copyFileSync(pdfSrc, pdfOut);

  console.log('\n  ✅ Your PlanRight roadmap is ready:');
  console.log(`     ${docxOut}`);
  if (pdfSrc && existsSync(pdfSrc)) {
    console.log(`     ${pdfOut}\n`);
  } else {
    console.log(`\n  Note: the PDF could not be rendered. Working dir preserved at: ${workDir}\n`);
  }
  console.log('  Open in Word, Google Docs, or any PDF reader.');
  console.log('  Start with the Reality Check. Keep the last page handy for check-ins.\n');
}

function sniffOutput(text, dir, ext) {
  const m = text.match(new RegExp(`([^\\s\`"'\\n]+\\.${ext})`, 'i'));
  if (!m) return null;
  const c = resolve(dir, m[1]);
  return existsSync(c) ? c : null;
}

function scanDir(dir, ext) {
  try {
    const f = readdirSync(dir).find(f => f.toLowerCase().endsWith(`.${ext}`));
    return f ? join(dir, f) : null;
  } catch { return null; }
}
