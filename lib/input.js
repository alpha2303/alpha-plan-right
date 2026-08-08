/**
 * Gathers the resume (file or raw text), ambition, and timeline interactively
 * when not supplied as CLI flags.
 */

import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, extname } from 'node:path';

export async function gatherInputs({ resumePath, resumeText, ambitionText, timelineText }) {
  const rl = readline.createInterface({ input, output });
  let resume = resumeText || null; // may be pre-supplied as raw text
  let ambition = ambitionText || null;
  let timeline = timelineText || null;

  try {
    // ── Resume ────────────────────────────────────────────────────────────
    if (!resume && !resumePath) {
      console.log('\n── Resume ───────────────────────────────────────────────────');
      const raw = (await rl.question(
        'Path to your resume file (.pdf, .docx, or .txt),\nor paste resume text and press Enter twice:\n> '
      )).trim();

      const maybeFile = resolve(raw);
      if (existsSync(maybeFile)) {
        resumePath = maybeFile;
      } else if (raw.length > 80) {
        // Treat as inline text — collect remaining lines
        const lines = [raw];
        let blanks = 0;
        for await (const line of rl) {
          if (line === '') { blanks++; if (blanks >= 2) break; lines.push(''); }
          else { blanks = 0; lines.push(line); }
        }
        resume = lines.join('\n').trim();
      } else {
        console.error(`\nError: Resume file not found: ${maybeFile}`);
        process.exit(1);
      }
    }

    // If resumePath was given (from CLI flag or prompt), read/extract it
    if (resumePath && !resume) {
      const absResume = resolve(resumePath);
      if (!existsSync(absResume)) {
        console.error(`\nError: Resume file not found: ${absResume}`);
        process.exit(1);
      }
      const ext = extname(absResume).toLowerCase();
      if (ext === '.txt') {
        resume = readFileSync(absResume, 'utf8').trim();
      } else {
        // PDF/DOCX: pass the path; runner extracts text via Python
        resume = absResume;
      }
    }

    // ── Ambition ──────────────────────────────────────────────────────────
    if (!ambition) {
      console.log('\n── Ambition ─────────────────────────────────────────────────');
      ambition = (await rl.question(
        'What do you want to achieve? Describe it in your own words:\n> '
      )).trim();
      if (!ambition) {
        console.error('\nError: An ambition is required.');
        process.exit(1);
      }
    }

    // ── Timeline ──────────────────────────────────────────────────────────
    if (!timeline) {
      console.log('\n── Timeline ─────────────────────────────────────────────────');
      timeline = (await rl.question(
        'What timeline are you working with (e.g. "6 months", "by end of 2027", "no hard deadline")?\n> '
      )).trim();
      if (!timeline) {
        console.error('\nError: A timeline is required.');
        process.exit(1);
      }
    }

    return {
      resume,             // extracted text or file path (for PDF/DOCX)
      resumePath: resumePath ? resolve(resumePath) : null,
      ambition,
      timeline,
    };
  } finally {
    rl.close();
  }
}
