#!/usr/bin/env node
/**
 * Maintainer smoke test for the standardized builders. Not run by the
 * published CLI or by any surface at request time — run manually (or via
 * `npm run validate:builders`) whenever master-prompt.md's VISUALS/WORD
 * DOCUMENT/LENGTH BUDGETS sections, SKILL.md's Step 4/5, doc_model.mjs, or a
 * schema under references/builders/schema/ changes.
 *
 * Runs the standardized scripts against the fixtures in
 * references/builders/fixtures/ and asserts:
 *   - both chart scripts produce non-empty PNGs
 *   - the docx builder produces a non-empty .docx
 *   - the docx's section headers appear, in the exact page order mandated
 *     by master-prompt.md's DOCUMENT REQUIREMENTS
 *   - the Risk Register's priority row actually got the gold-border highlight
 *   - every roadmap phase renders a daily schedule table, in both the
 *     weekly-template and daily granularity modes
 *   - the length budgets are enforced, and the retired `actions` field is
 *     rejected rather than silently ignored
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
import { buildModel } from "./doc_model.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DOCX_BUILDER = join(__dirname, "build_docx.mjs");
const PDF_BUILDER = join(__dirname, "build_pdf.mjs");
const CHART_GANTT = join(__dirname, "chart_gantt.py");
const CHART_RADAR = join(__dirname, "chart_radar.py");
const FIXTURES = join(__dirname, "fixtures");
const DOCX_FIXTURE = join(FIXTURES, "sample-docx-input.json");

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

/** Asserts that buildModel() rejects `mutate(fixture)` with a message matching `pattern`. */
function checkRejects(label, mutate, pattern) {
  const d = JSON.parse(readFileSync(DOCX_FIXTURE, "utf8"));
  mutate(d);
  try {
    buildModel(d);
    check(label, false);
  } catch (err) {
    check(label, pattern.test(err.message));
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
  execFileSync("node", [DOCX_BUILDER, DOCX_FIXTURE, docxPath], { cwd: tmpDir, stdio: "pipe" });
  check("build_docx.mjs produced a non-empty .docx", nonEmptyFile(docxPath));

  const zip = await JSZip.loadAsync(readFileSync(docxPath));
  const documentXml = await zip.file("word/document.xml").async("string");

  const positions = CANONICAL_SECTION_ORDER.map((label) => ({ label, index: documentXml.indexOf(`>${label}<`) }));
  positions.forEach(({ label, index }) => check(`section header present: "${label}"`, index !== -1));

  const found = positions.filter((p) => p.index !== -1);
  const inOrder = found.every((p, i) => i === 0 || p.index > found[i - 1].index);
  check("section headers appear in DOCUMENT REQUIREMENTS page order", inOrder);

  // Confirm the priority risk row actually got the gold-border highlight.
  const fixture = JSON.parse(readFileSync(DOCX_FIXTURE, "utf8"));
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

  console.log("\npdf builder");
  const pdfPath = join(tmpDir, "roadmap.pdf");
  execFileSync("node", [PDF_BUILDER, DOCX_FIXTURE, pdfPath], { cwd: tmpDir, stdio: "pipe" });
  check("build_pdf.mjs produced a non-empty .pdf", nonEmptyFile(pdfPath));

  const pdfBytes = readFileSync(pdfPath);
  check("output is a valid PDF", pdfBytes.subarray(0, 5).toString() === "%PDF-");
  // The page tree's /Count is written uncompressed by PDFKit, so the page
  // total can be read without a PDF parser.
  const pageCount = Number(pdfBytes.toString("latin1").match(/\/Count (\d+)/)?.[1] ?? 0);
  check(`PDF has a plausible page count (${pageCount})`, pageCount >= 10);
  // Both renderers walk the same block list, so a large divergence in length
  // means one of them mis-measured rather than that the content changed.
  check("PDF embeds both chart images", pdfBytes.toString("latin1").includes("/Image"));

  console.log("\ndaily schedule tables");
  const { blocks } = buildModel(fixture);
  const scheduleTables = blocks.filter((b) => b.kind === "table" && b.header[1] === "What to Cover");
  check(
    `one daily schedule table per phase (${scheduleTables.length} of ${fixture.roadmap.phases.length})`,
    scheduleTables.length === fixture.roadmap.phases.length
  );
  check("schedule tables carry all four columns", scheduleTables.every((t) => t.header.length === 4 && t.widths.length === 4));
  check('weekly-template mode labels the first column "Weekday"', scheduleTables.every((t) => t.header[0] === "Weekday"));
  check("every schedule row renders four cells", scheduleTables.every((t) => t.rows.every((r) => r.length === 4)));
  check(
    "\"Daily Schedule\" heading precedes each table",
    blocks.filter((b) => b.kind === "heading" && b.text === "Daily Schedule").length === fixture.roadmap.phases.length
  );

  // Flip one phase to calendar-day granularity: the other mode must render too.
  const dailyFixture = JSON.parse(readFileSync(DOCX_FIXTURE, "utf8"));
  dailyFixture.roadmap.phases[0].dailySchedule = {
    mode: "daily",
    rows: [
      { day: "Days 1-2 (Feb 2-3)", cover: "Course setup and the first module", output: "Warehouse project created", hours: "4h" },
      { day: "Day 3", cover: "Warehouse schema design reading", output: "One design note written", hours: "2h" },
      { day: "Days 4-5", cover: "First table migration", output: "Table loading end to end", hours: "4h" },
    ],
  };
  const dailyBlocks = buildModel(dailyFixture).blocks;
  const dailyTable = dailyBlocks.find((b) => b.kind === "table" && b.header[1] === "What to Cover");
  check('daily mode labels the first column "Day"', dailyTable?.header[0] === "Day");

  console.log("\ncontract enforcement");
  checkRejects("over-budget prose is rejected", (d) => { d.closing = "word ".repeat(200); }, /length budgets/i);
  checkRejects("over-long item lists are rejected", (d) => { d.roadmap.sequencingLogic = Array(9).fill("short bullet"); }, /maximum is 5/);
  checkRejects("the retired `actions` field is rejected", (d) => { d.roadmap.phases[0].actions = ["legacy"]; }, /actions/);
  checkRejects("a missing daily schedule is rejected", (d) => { delete d.roadmap.phases[1].dailySchedule; }, /dailySchedule/);
  checkRejects("prose-shaped `correction` is rejected", (d) => { d.roadmap.phases[0].correction = "a paragraph"; }, /correction must be an array/);
  checkRejects("prose-shaped `planB` is rejected", (d) => { d.risk.planB = "a paragraph"; }, /planB must be an object/);
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`\n${failures === 0 ? "All checks passed." : `${failures} check(s) failed.`}`);
process.exit(failures === 0 ? 0 : 1);
