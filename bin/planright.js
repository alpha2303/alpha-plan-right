#!/usr/bin/env node
/**
 * planright CLI
 *
 * Usage:
 *   npx planright                                                     # interactive
 *   npx planright --resume <file|"text"> --ambition "..." --timeline "..."
 *   npx planright --resume resume.pdf --ambition "become an ML engineer" --timeline "18 months"
 *   npx planright --resume cv.docx --ambition "..." --timeline "..." --quick
 *   npx planright --resume resume.pdf --ambition "..." --timeline "..." --out my-roadmap.docx
 */

import { run } from '../lib/runner.js';
import { gatherInputs } from '../lib/input.js';
import { parseArgs } from 'node:util';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';

const { values: args } = parseArgs({
  options: {
    resume:   { type: 'string',  short: 'r' },   // file path (PDF/DOCX/TXT) or raw resume text
    ambition: { type: 'string',  short: 'a' },   // what they want to achieve
    timeline: { type: 'string',  short: 't' },   // how long they have
    out:      { type: 'string',  short: 'o', default: './planright-roadmap.docx' },
    quick:    { type: 'boolean', short: 'q', default: false },
    model:    { type: 'string',  short: 'm', default: 'claude-opus-4-6' },
    uv:       { type: 'boolean',              default: false },
    help:     { type: 'boolean', short: 'h', default: false },
  },
  allowPositionals: false,
  tokens: true,
});

if (args.help) {
  console.log(`
planright — Realistic, research-grounded roadmap builder

USAGE
  npx planright [options]

OPTIONS
  -r, --resume <file|text>     Resume file (.pdf, .docx, or .txt),
                                 or raw resume text pasted inline
  -a, --ambition <text>        What you want to achieve, in your own words
  -t, --timeline <text>        How long you have or want to take
  -o, --out <file>             Output .docx path; the .pdf is written
                                 alongside it  [default: ./planright-roadmap.docx]
  -q, --quick                  Abbreviated 10-14 page roadmap (faster)
  -m, --model <id>             Claude model  [default: claude-opus-4-6]
      --uv                     Run Python (PDF/DOCX extraction, charts) via
                                  "uv run --with", which auto-installs deps
                                  on the fly. Default is direct "python" on
                                  PATH — install matplotlib/numpy/pdfminer.six
                                  /python-docx yourself, or pass --uv instead.
  -h, --help                   Show this help

ENVIRONMENT
  ANTHROPIC_API_KEY            Optional — only needed when running outside the Claude app.
                                If not set, you will be prompted to enter it.

BEFORE IT BUILDS ANYTHING
  planright infers what it can from your resume, ambition, and timeline,
  then asks up to 5 clarifying questions — once — about whatever's still
  unresolved, and waits for your answers. It will tell you directly if your
  timeline or ambition as stated is not realistic, then propose one that is.

EXAMPLES
  npx planright --resume resume.pdf --ambition "become an ML engineer" --timeline "18 months"
  npx planright --resume cv.docx --ambition "start a company" --timeline "2 years" --quick
  npx planright --resume "pasted resume text..." --ambition "make partner" --timeline "5 years"
  npx planright   (interactive — prompts for everything)

SLASH COMMAND (Claude Code / Claude Desktop — no API key needed)
  /planright
  [attach your resume.pdf, describe your ambition and timeline in the message]

WHAT YOU GET
  The same detailed document in both Word (.docx) and PDF, containing:
    • An honest Reality Check verdict on whether your ambition is achievable
      in your timeline, grounded in live research, not encouragement
    • A gap analysis scoring your current position against what the ambition
      actually requires, with a closing plan for every real gap
    • A phased roadmap scaled to your actual timeline, with a day-by-day
      schedule table per phase, milestones, and course-correction checkpoints
    • A risk register with early warning signs and a credible Plan B
    • A one-page "Roadmap at a Glance" reference card for ongoing check-ins
  `);
  process.exit(0);
}

// ── API key handling ─────────────────────────────────────────────────────────
// If running inside Claude Code or the Claude app, the key is never needed —
// use the /planright slash command instead. For standalone CLI use, we prompt.
if (!process.env.ANTHROPIC_API_KEY) {
  const rl = createInterface({ input: process.stdin, output: process.stderr });

  const promptLine = (q) => new Promise(res => rl.question(q, ans => { rl.close(); res(ans.trim()); }));

  console.error('');
  console.error('  ℹ️  Running outside the Claude app.');
  console.error('     If you have Claude Code installed, quit this and run:');
  console.error('       /planright  (attach your resume, describe your ambition and timeline)');
  console.error('');
  console.error('     Otherwise, enter your Anthropic API key to continue.');
  console.error('     Get one free at https://console.anthropic.com');
  console.error('');

  const key = await promptLine('  Anthropic API key (or press Enter to cancel): ');

  if (!key) {
    console.error('\n  Cancelled. No API key provided.\n');
    process.exit(0);
  }

  process.env.ANTHROPIC_API_KEY = key;
  console.error('');
}
// ─────────────────────────────────────────────────────────────────────────────

// Resolve --resume: existing file path → pass through | otherwise → treat as raw text
let resumeText = null;
let resumePath = args.resume || null;
if (args.resume) {
  const p = resolve(args.resume);
  if (!existsSync(p)) {
    resumeText = args.resume.trim();
    resumePath = null;
  }
}

const { resume, ambition, timeline } = await gatherInputs({
  resumePath,
  resumeText,
  ambitionText: args.ambition || null,
  timelineText: args.timeline || null,
});

await run({
  resume,
  ambition,
  timeline,
  outPath: args.out,
  quick: args.quick,
  model: args.model,
  useUv: args.uv,
});
