#!/usr/bin/env node
/**
 * Maintainer smoke test for the standardized builders. Not run by the
 * published CLI or by any surface at request time — run manually (or wired
 * into a "validate:builders" npm script) whenever master-prompt.md's
 * VISUALS/WORD DOCUMENT REQUIREMENTS, SKILL.md's Step 4/5, or a schema
 * under references/builders/schema/ changes.
 *
 * Runs the three standardized scripts against the fixtures in
 * references/builders/fixtures/ and asserts:
 *   - both chart scripts produce non-empty PNGs
 *   - the docx builder produces a non-empty .docx
 *   - the docx's section headers appear, in the exact page order mandated
 *     by master-prompt.md's WORD DOCUMENT REQUIREMENTS
 *   - the Risk Register's priority row actually got the gold-border
 *     highlight (confirms the riskTable()->makeTable() consolidation)
 *
 * Uses JSZip to read the .docx (a zip archive) — not a new dependency: it
 * ships as a dependency of the `docx` package already listed in
 * package.json, so it's always present once `npm install` has run here.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DOCX_BUILDER = join(__dirname, "build_docx.mjs");
const CHART_GANTT = join(__dirname, "chart_gantt.py");
const CHART_RADAR = join(__dirname, "chart_radar.py");
const FIXTURES = join(__dirname, "fixtures");

const CANONICAL_SECTION_ORDER = [
  "Preface",
  "Reality Check",
  "Gap Analysis",
  "Research Brief",
  "The Roadmap",
  "Risk and Contingency Planning",
  "Accountability and Tracking",
  "Closing",
  "ROADMAP AT A GLANCE",
];

let failures = 0;
function check(label, condition) {
  if (condition) {
    console.log(`  ✓ ${label}`);
  } else {
    console.error(`  ✗ ${label}`);
    failures++;
  }
}

function nonEmptyFile(path) {
  try { return statSync(path).size > 0; } catch { return false; }
}

const tmpDir = mkdtempSync(join(tmpdir(), "planright-validate-"));
console.log(`Working directory: ${tmpDir}\n`);

try {
  console.log("Charts");
  const ganttPng = join(tmpDir, "chart_gantt.png");
  const radarPng = join(tmpDir, "chart_radar.png");

  execFileSync("uv", ["run", "--with", "matplotlib", CHART_GANTT, join(FIXTURES, "sample-gantt-input.json"), ganttPng], { stdio: "pipe" });
  check("chart_gantt.py produced a non-empty PNG", nonEmptyFile(ganttPng));

  execFileSync("uv", ["run", "--with", "matplotlib", "--with", "numpy", CHART_RADAR, join(FIXTURES, "sample-radar-input.json"), radarPng], { stdio: "pipe" });
  check("chart_radar.py produced a non-empty PNG", nonEmptyFile(radarPng));

  console.log("\ndocx builder");
  const docxPath = join(tmpDir, "roadmap.docx");
  // cwd: tmpDir so the fixture's relative image paths ("chart_gantt.png",
  // "chart_radar.png") resolve against the two PNGs just generated there.
  execFileSync("node", [DOCX_BUILDER, join(FIXTURES, "sample-docx-input.json"), docxPath], { cwd: tmpDir, stdio: "pipe" });
  check("build_docx.mjs produced a non-empty .docx", nonEmptyFile(docxPath));

  const zip = await JSZip.loadAsync(readFileSync(docxPath));
  const documentXml = await zip.file("word/document.xml").async("string");

  const positions = CANONICAL_SECTION_ORDER.map((label) => ({ label, index: documentXml.indexOf(`>${label}<`) }));
  positions.forEach(({ label, index }) => check(`section header present: "${label}"`, index !== -1));

  const found = positions.filter((p) => p.index !== -1);
  const inOrder = found.every((p, i) => i === 0 || p.index > found[i - 1].index);
  check("section headers appear in WORD DOCUMENT REQUIREMENTS page order", inOrder);

  // Confirm the priority risk row actually got the gold-border highlight
  // (riskTable() -> makeTable() consolidation didn't drop the behavior).
  const fixture = JSON.parse(readFileSync(join(FIXTURES, "sample-docx-input.json"), "utf8"));
  const priorityRisk = fixture.risk.rows.find((r) => r.priority);
  check("fixture defines exactly one priority risk row", !!priorityRisk);
  if (priorityRisk) {
    const riskIndex = documentXml.indexOf(priorityRisk.risk);
    check(`priority risk text found in document.xml: "${priorityRisk.risk.slice(0, 40)}..."`, riskIndex !== -1);
    if (riskIndex !== -1) {
      // The gold border is set on the table cell (tcPr), which precedes the
      // run text (w:t) in OOXML — look a bounded distance before the match.
      const windowStart = Math.max(0, riskIndex - 3000);
      const nearby = documentXml.slice(windowStart, riskIndex);
      check("gold border color (C9A84C) present near the priority risk row", nearby.includes("C9A84C"));
    }
  }
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`\n${failures === 0 ? "All checks passed." : `${failures} check(s) failed.`}`);
process.exit(failures === 0 ? 0 : 1);
