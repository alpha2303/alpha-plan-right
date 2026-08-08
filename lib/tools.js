/**
 * Tool definitions and execution handlers for the planright agentic loop.
 *
 * Claude uses four tools:
 *   bash        — run shell commands (installs, chart scripts, docx builder)
 *   web_fetch   — fetch a URL (research on the target ambition's domain)
 *   write_file  — write a script file before executing it with bash
 *   read_file   — read an uploaded resume file (PDF text via pdfminer, DOCX via python-docx)
 */

import { execSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// ── Tool Definitions ──────────────────────────────────────────────────────────

export const TOOL_DEFINITIONS = [
  {
    name: 'bash',
    description:
      'Execute a shell command in the working directory. Use for: invoking the ' +
      'standardized chart and docx builder scripts (see the invocation commands ' +
      'provided elsewhere in this prompt — do not write new versions of these ' +
      'scripts, they already exist), extracting text from PDF/DOCX resume files, ' +
      'and verifying output files exist.',
    input_schema: {
      type: 'object',
      properties: {
        command:         { type: 'string', description: 'Shell command to run.' },
        timeout_seconds: { type: 'number', description: 'Timeout in seconds. Default 120.' },
      },
      required: ['command'],
    },
  },
  {
    name: 'web_fetch',
    description:
      'Fetch the text content of a URL. Use for: researching the target ambition\'s ' +
      'domain — typical career paths, market/demand data, credential requirements, ' +
      'base rates, and community accounts of realistic timelines. Returns stripped page text.',
    input_schema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The URL to fetch.' },
      },
      required: ['url'],
    },
  },
  {
    name: 'write_file',
    description:
      'Write text to a file path relative to the working directory. Use for saving ' +
      'the small JSON data files (docx input, gantt chart input, radar chart input) ' +
      'that get passed to the standardized builder and chart scripts. Do not write ' +
      'new docx-builder or chart-generation code — those scripts already exist and ' +
      'are invoked via bash.',
    input_schema: {
      type: 'object',
      properties: {
        path:    { type: 'string', description: 'Relative file path, e.g. "charts/radar.py".' },
        content: { type: 'string', description: 'Full file content.' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'read_file',
    description:
      'Read a file from an absolute path on the user\'s machine. Use this to read ' +
      'the resume file when it is a PDF or DOCX — extract the text and return it. ' +
      'For PDFs use pdfminer.six; for DOCX use python-docx.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to the file.' },
        extract_text: {
          type: 'boolean',
          description: 'If true, extract text from PDF/DOCX rather than returning raw bytes.',
        },
      },
      required: ['path'],
    },
  },
];

// ── Tool Execution ────────────────────────────────────────────────────────────

export async function executeTool(name, input, workDir, useUv = false) {
  switch (name) {
    case 'bash':       return runBash(input, workDir);
    case 'web_fetch':  return fetchUrl(input);
    case 'write_file': return writeFile(input, workDir);
    case 'read_file':  return readFileTool(input, useUv);
    default:           return { error: `Unknown tool: ${name}` };
  }
}

// ── Shared helper ─────────────────────────────────────────────────────────────

/**
 * Builds the shell invocation for a one-off Python snippet. Direct `python`
 * is the default so the CLI works for anyone with Python already on PATH;
 * `useUv` opts into `uv run --with`, which resolves the listed packages on
 * the fly without requiring them to be pre-installed.
 */
function pythonCommand(packages, script, useUv) {
  const prefix = useUv
    ? `uv run ${packages.map(p => `--with ${p}`).join(' ')} python`
    : 'python';
  return `${prefix} -c "\n${script}\n"`;
}

/**
 * Resolves `resume` (an absolute file path or already-extracted raw text) to
 * plain text. Used outside the agentic loop (the pre-flight clarification
 * call) as well as by the loop itself, so both stages see identical resume
 * content. Cross-platform absolute-path detection via existsSync rather than
 * a unix-only `startsWith('/')` check.
 */
export function extractResumeText(resume, useUv = false) {
  if (!resume) return '';
  const abs = resolve(resume);
  if (!existsSync(abs)) return resume; // not a file on disk — already raw text

  const ext = abs.split('.').pop().toLowerCase();
  if (ext === 'txt') return readFileSync(abs, 'utf8').trim();

  if (ext === 'pdf') {
    const result = runBash({
      command: pythonCommand(['pdfminer.six'], `from pdfminer.high_level import extract_text
print(extract_text('${abs}'))`, useUv),
    }, dirname(abs));
    if (result.exit_code !== 0) throw new Error(`Failed to extract PDF text: ${result.stderr}`);
    return result.stdout.trim();
  }

  if (ext === 'docx') {
    const result = runBash({
      command: pythonCommand(['python-docx'], `import docx, sys
doc = docx.Document('${abs}')
print('\\n'.join(p.text for p in doc.paragraphs if p.text.strip()))`, useUv),
    }, dirname(abs));
    if (result.exit_code !== 0) throw new Error(`Failed to extract DOCX text: ${result.stderr}`);
    return result.stdout.trim();
  }

  return readFileSync(abs, 'utf8').trim();
}

// ── Implementations ───────────────────────────────────────────────────────────

export function runBash({ command, timeout_seconds = 120 }, workDir) {
  try {
    const stdout = execSync(command, {
      cwd: workDir,
      timeout: timeout_seconds * 1000,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return { stdout, stderr: '', exit_code: 0 };
  } catch (err) {
    return {
      stdout:    err.stdout || '',
      stderr:    err.stderr || err.message,
      exit_code: err.status ?? 1,
    };
  }
}

async function fetchUrl({ url }) {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
      },
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) return { url, error: `HTTP ${res.status}`, text: '' };

    const html = await res.text();
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();

    return { url, text: text.slice(0, 50_000), truncated: text.length > 50_000 };
  } catch (err) {
    return { url, error: err.message, text: '' };
  }
}

function writeFile({ path: filePath, content }, workDir) {
  try {
    const abs = resolve(workDir, filePath);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, 'utf8');
    return { success: true, path: filePath };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function readFileTool({ path: filePath, extract_text }, useUv = false) {
  const abs = resolve(filePath);
  if (!existsSync(abs)) return { error: `File not found: ${abs}` };

  const ext = abs.split('.').pop().toLowerCase();

  if (!extract_text || ext === 'txt') {
    try {
      return { path: abs, text: readFileSync(abs, 'utf8') };
    } catch (err) {
      return { error: err.message };
    }
  }

  // For PDF/DOCX, trigger extraction via bash (handled by the bash tool)
  if (ext === 'pdf') {
    return runBash({
      command: pythonCommand(['pdfminer.six'], `from pdfminer.high_level import extract_text
print(extract_text('${abs}'))`, useUv),
    }, dirname(abs));
  }

  if (ext === 'docx') {
    return runBash({
      command: pythonCommand(['python-docx'], `import docx, sys
doc = docx.Document('${abs}')
print('\\n'.join(p.text for p in doc.paragraphs if p.text.strip()))`, useUv),
    }, dirname(abs));
  }

  return { error: `Unsupported file type: .${ext}` };
}
