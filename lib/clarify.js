/**
 * Pre-flight clarification pass for the standalone CLI.
 *
 * The master prompt's Phase 0 is written to run live inside a conversation
 * (the Claude Code / Claude Desktop paths, which naturally pause and wait for
 * a reply). The CLI has no such mid-run turn once the agentic build loop in
 * runner.js starts — that loop fires one message and then only sees tool
 * results until a docx appears. So the CLI does clarification as a separate,
 * lightweight (non-agentic, no tools) call first: ask Claude to generate the
 * Phase 0 questions, print them, collect one free-text answer block, and hand
 * the transcript to runner.js to embed in the main prompt.
 *
 * This is intentionally exactly one round — see references/master-prompt.md,
 * which instructs the agent to state any still-unresolved ambiguity as an
 * explicit assumption in the Reality Check rather than blocking indefinitely.
 */

import Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { extractResumeText } from './tools.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROMPT_PATH = join(__dirname, '..', 'references', 'master-prompt.md');

function extractPhase0(masterPrompt) {
  const start = masterPrompt.indexOf('PHASE 0 — CLARIFICATION');
  const end = masterPrompt.indexOf('WHAT YOU WILL PRODUCE:');
  if (start === -1 || end === -1) {
    throw new Error('Could not locate Phase 0 in references/master-prompt.md — file may have been edited unexpectedly.');
  }
  return masterPrompt.slice(start, end).trim();
}

export async function clarify({ resume, ambition, timeline, model, useUv = false }) {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const masterPrompt = readFileSync(PROMPT_PATH, 'utf8');
  const phase0Instructions = extractPhase0(masterPrompt);
  const resumeText = extractResumeText(resume, useUv);

  const userMessage = `${phase0Instructions}

---

THE PERSON'S BACKGROUND:
${resumeText}

THE AMBITION:
${ambition}

THE TIMELINE:
${timeline}

Generate the Phase 0 clarification questions now: at most five questions
total, covering only what is genuinely unresolved and highest-impact,
grouped under whichever of the four category headers actually apply. Output
only the questions — no preamble, no commentary before or after.`;

  console.log('\n  Reviewing your background, ambition, and timeline for gaps to close before planning…\n');

  const response = await client.messages.create({
    model,
    max_tokens: 2000,
    messages: [{ role: 'user', content: userMessage }],
  });

  const questions = (response.content.find(b => b.type === 'text')?.text || '').trim();

  console.log('┌──────────────────────────────────────────────────────────┐');
  console.log('│  Before I can build a realistic plan, a few questions:    │');
  console.log('└──────────────────────────────────────────────────────────┘\n');
  console.log(questions);
  console.log('\n── Your answers ─────────────────────────────────────────────');
  console.log('Answer in any order, in your own words. Press Enter twice when done.\n');

  const rl = readline.createInterface({ input, output });
  const lines = [];
  let blanks = 0;
  process.stdout.write('> ');
  for await (const line of rl) {
    if (line === '') { blanks++; if (blanks >= 2) break; lines.push(''); }
    else { blanks = 0; lines.push(line); }
  }
  rl.close();

  const answers = lines.join('\n').trim();

  if (!answers) {
    console.log('\n  No answers given — proceeding with what was already provided.');
    console.log('  The plan will flag resulting gaps as explicit assumptions.\n');
  } else {
    console.log('\n  Got it. Building your realistic roadmap now — this takes 15-25 minutes.\n');
  }

  const transcript = `QUESTIONS ASKED:\n${questions}\n\nPERSON'S ANSWERS:\n${
    answers || '(no answers given — treat unresolved points as explicit assumptions in the Reality Check)'
  }`;

  return { resumeText, transcript };
}
