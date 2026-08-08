/**
 * Core agentic runner for planright.
 *
 * Flow:
 *   1. Run the Phase 0 clarification pass (lib/clarify.js) — blocking, exactly
 *      one round for the CLI path.
 *   2. Load master prompt, inject resume + ambition + timeline + the
 *      clarification transcript.
 *   3. Run agentic Claude API loop — tool calls executed locally.
 *   4. Detect generated .docx, copy to user's output path.
 */

import Anthropic from '@anthropic-ai/sdk';
import { readFileSync, copyFileSync, existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOL_DEFINITIONS, executeTool } from './tools.js';
import { clarify } from './clarify.js';

const __dirname  = dirname(fileURLToPath(import.meta.url));
const PROMPT_PATH = join(__dirname, '..', 'references', 'master-prompt.md');

const BUILDER_DIR   = join(__dirname, '..', 'references', 'builders');
const DOCX_BUILDER  = join(BUILDER_DIR, 'build_docx.mjs');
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
  const depsNote = useUv
    ? 'No "npm install docx" or "pip install matplotlib" step is needed — ' +
      'the docx builder resolves its own dependency, and "uv run --with" ' +
      'installs matplotlib/numpy on the fly for that one command.'
    : 'No "npm install docx" step is needed — the docx builder resolves its ' +
      'own dependency. The chart scripts require matplotlib and numpy to ' +
      'already be installed in the active Python environment; if a chart ' +
      'command fails with a ModuleNotFoundError, run ' +
      '"python -m pip install matplotlib numpy" once and retry.';

  return `
---
STANDARDIZED BUILD TOOLS — use these, do not write new docx-builder or
chart-generation code. The navy/gold styling, page layout, table formats,
and callout formats described above are already implemented in these
scripts; your job is only to produce the JSON content they read.

  Docx builder : node "${DOCX_BUILDER}" <docx-input.json> <output.docx>
  Gantt chart  : ${gantt}
  Radar chart  : ${radar}

Schemas for these three JSON inputs are at: ${SCHEMA_DIR}

Write only the JSON data files (via write_file), generate the two chart
PNGs first, then build the docx last, referencing the chart PNG paths in
the docx JSON's gapAnalysis.radarChartImage / roadmap.ganttChartImage
fields. ${depsNote}
`;
}

const QUICK_ADDENDUM = `
---
QUICK MODE: Produce a 10-14 page abbreviated roadmap covering only:
  1. Reality Check verdict box (full — this cannot be cut)
  2. Gap Analysis scoring table + Gap Briefings for the top 3 gaps only
  3. The Roadmap: milestone table plus phase-by-phase bullets for every phase,
     condensed to 3-4 bullets per phase instead of the full detail
  4. Risk Register limited to the top 3 risks, with the Plan B folded into
     the mitigation column instead of a separate paragraph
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
    else if (txt.includes('docx') || txt.includes('building document')) progress.set('Building Word document…');

    if (response.stop_reason === 'end_turn') {
      progress.done();
      docxPath = sniffDocx(response.content.find(b => b.type === 'text')?.text || '', workDir);
      break;
    }

    const toolBlocks = response.content.filter(b => b.type === 'tool_use');
    if (!toolBlocks.length) { progress.done(); break; }

    const results = [];
    for (const block of toolBlocks) {
      progress.tool(block.name, block.input);
      const result = await executeTool(block.name, block.input, workDir, useUv);

      // Track docx from bash output
      if (block.name === 'bash') {
        const combined = (result.stdout || '') + (block.input.command || '');
        const m = combined.match(/([^\s`"'\n]+\.docx)/i);
        if (m) { const c = resolve(workDir, m[1]); if (existsSync(c)) docxPath = c; }
      }

      results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result) });
    }

    messages.push({ role: 'user', content: results });
  }

  if (iter >= MAX) console.warn('\n  Warning: reached iteration limit — roadmap may be incomplete.');

  const src = docxPath || scanDir(workDir);
  if (!src || !existsSync(src)) {
    console.error(`\n  Error: .docx not found. Working dir preserved at: ${workDir}\n`);
    process.exit(1);
  }

  copyFileSync(src, resolve(outPath));
  console.log('\n  ✅ Your PlanRight roadmap is ready:');
  console.log(`     ${resolve(outPath)}\n`);
  console.log('  Open in Word or Google Docs.');
  console.log('  Start with the Reality Check. Keep the last page handy for check-ins.\n');
}

function sniffDocx(text, dir) {
  const m = text.match(/([^\s`"'\n]+\.docx)/i);
  if (!m) return null;
  const c = resolve(dir, m[1]);
  return existsSync(c) ? c : null;
}

function scanDir(dir) {
  try {
    const f = readdirSync(dir).find(f => f.endsWith('.docx'));
    return f ? join(dir, f) : null;
  } catch { return null; }
}
