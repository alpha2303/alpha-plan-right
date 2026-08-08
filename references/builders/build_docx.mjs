#!/usr/bin/env node
/**
 * PlanRight standardized docx builder.
 *
 * Usage: node build_docx.mjs <input.json> <output.docx>
 *
 * Implements every navy/gold styling rule, table format, callout format, and
 * the fixed 10-page assembly order described in references/master-prompt.md's
 * VISUALS REQUIREMENTS and WORD DOCUMENT REQUIREMENTS sections. This script
 * is the single source of truth for those requirements — it is not
 * regenerated per run. Callers supply only content, matching
 * references/builders/schema/docx-input.schema.json.
 */

import {
  Document, Packer, Paragraph, TextRun, AlignmentType,
  Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType,
  Header, ImageRun, PageBreak, VerticalAlign,
} from "docx";
import { writeFileSync, readFileSync } from "node:fs";

const NAVY = "1F3864";
const NAVY_DARK = "13233F";
const GOLD = "C9A84C";
const WHITE = "FFFFFF";
const LIGHT_GRAY = "F2F2F2";
const RED = "B22222";
const TEXT = "222222";
const GREEN_FILL = "C6EFCE", GREEN_TEXT = "006100";
const AMBER_FILL = "FFEB9C", AMBER_TEXT = "9C6500";
const RED_FILL = "FFC7CE", RED_TEXT = "9C0006";
const FONT = "Arial";

// ── Score -> color band (Gap Analysis scoring rule: >=8 green, 5-7 amber, <5 red) ──
function scoreBand(score) {
  if (score >= 8) return { fill: GREEN_FILL, color: GREEN_TEXT };
  if (score >= 5) return { fill: AMBER_FILL, color: AMBER_TEXT };
  return { fill: RED_FILL, color: RED_TEXT };
}

// ── Component library ──────────────────────────────────────────────────────
function run(text, opts = {}) {
  return new TextRun({ text, font: FONT, size: 22, color: TEXT, ...opts });
}
function para(runsArr, opts = {}) {
  return new Paragraph({ children: Array.isArray(runsArr) ? runsArr : [runsArr], spacing: { after: 160, ...(opts.spacing || {}) }, ...opts });
}
function bullet(leadIn, rest, opts = {}) {
  const c = [];
  if (leadIn) c.push(run(leadIn + (rest ? ": " : ""), { bold: true }));
  if (rest) c.push(run(rest));
  return new Paragraph({ children: c, bullet: { level: 0 }, spacing: { after: 120 }, ...opts });
}
function leadBullets(items) {
  return (items || []).map((b) => bullet(b.lead, b.text));
}
function h1(text) {
  return new Paragraph({
    children: [new TextRun({ text, font: FONT, size: 30, bold: true, color: WHITE })],
    shading: { type: ShadingType.CLEAR, fill: NAVY },
    spacing: { before: 240, after: 240 },
    border: { left: { style: BorderStyle.SINGLE, size: 24, color: GOLD, space: 8 } },
    indent: { left: 60 },
  });
}
function h2(text) {
  return new Paragraph({
    children: [new TextRun({ text, font: FONT, size: 26, bold: true, color: NAVY })],
    spacing: { before: 320, after: 160 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: GOLD, space: 4 } },
  });
}
function h3(text) {
  return new Paragraph({ children: [new TextRun({ text, font: FONT, size: 23, bold: true, color: NAVY })], spacing: { before: 260, after: 120 } });
}
function pageBreak() { return new Paragraph({ children: [new PageBreak()] }); }
function image(filename, widthIn, heightIn) {
  const data = readFileSync(filename);
  return new Paragraph({
    children: [new ImageRun({ data, transformation: { width: Math.round(widthIn * 96), height: Math.round(heightIn * 96) }, type: "png" })],
    alignment: AlignmentType.CENTER,
    spacing: { before: 160, after: 240 },
  });
}
function tableCell(childrenArr, opts = {}) {
  return new TableCell({
    children: Array.isArray(childrenArr) ? childrenArr : [childrenArr],
    shading: opts.fill ? { type: ShadingType.CLEAR, fill: opts.fill } : undefined,
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    width: opts.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
    borders: opts.borders,
  });
}
function headerCell(text, widthPct) {
  return tableCell([para([run(text, { bold: true, color: WHITE, size: 20 })], { spacing: { after: 0 } })], { fill: NAVY, width: widthPct });
}
function bodyCell(text, widthPct, opts = {}) {
  return tableCell([para([run(text, { size: 20, bold: !!opts.bold, color: opts.color || TEXT })], { spacing: { after: 0 } })], { fill: opts.fill, width: widthPct, borders: opts.borders });
}
/**
 * dataRows entries may be either a bare array of cell-defs ({text,fill,color,bold})
 * or { cells: [...cellDefs], highlight: true } to gold-border that row's first cell
 * (used for the Risk Register's highest-priority row). Both shapes share one
 * rendering path so there is only one table-building implementation in this file.
 */
function makeTable(headerRow, dataRows, widths) {
  const rows = [
    new TableRow({ children: headerRow.map((h, i) => headerCell(h, widths[i])), tableHeader: true }),
    ...dataRows.map((r, idx) => {
      const cells = Array.isArray(r) ? r : r.cells;
      const highlight = !Array.isArray(r) && r.highlight;
      return new TableRow({
        children: cells.map((cellDef, i) => {
          const fill = cellDef.fill || (idx % 2 === 1 ? LIGHT_GRAY : WHITE);
          const borders = highlight && i === 0 ? { left: { style: BorderStyle.SINGLE, size: 24, color: GOLD } } : undefined;
          return bodyCell(cellDef.text, widths[i], { fill, color: cellDef.color, bold: cellDef.bold, borders });
        }),
      });
    }),
  ];
  return new Table({
    rows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 2, color: "CCCCCC" },
      bottom: { style: BorderStyle.SINGLE, size: 2, color: "CCCCCC" },
      left: { style: BorderStyle.SINGLE, size: 2, color: "CCCCCC" },
      right: { style: BorderStyle.SINGLE, size: 2, color: "CCCCCC" },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: "DDDDDD" },
      insideVertical: { style: BorderStyle.SINGLE, size: 2, color: "DDDDDD" },
    },
  });
}
function calloutBlock(lines, borderColor) {
  return lines.map((l, i) =>
    new Paragraph({
      children: Array.isArray(l) ? l : [run(l)],
      border: { left: { style: BorderStyle.SINGLE, size: 24, color: borderColor, space: 10 } },
      indent: { left: 80 },
      spacing: { after: i === lines.length - 1 ? 240 : 90 },
    })
  );
}
function gapBriefing(title, blunt, closingSteps, fallback) {
  const out = [h3(title)];
  out.push(...calloutBlock([[run("Blunt Assessment: ", { bold: true, color: RED }), run(blunt)]], RED));
  const closingLines = [[run("Closing Plan", { bold: true, color: "8A6D1F" })]];
  closingSteps.forEach((s) => closingLines.push([run(s)]));
  out.push(...calloutBlock(closingLines, GOLD));
  out.push(...calloutBlock([[run("Fallback: ", { bold: true, color: NAVY }), run(fallback)]], NAVY));
  return out;
}
function verdictBox(verdict, adjustedTimeline, adjustedAmbition) {
  return [
    new Paragraph({ children: [new TextRun({ text: verdict, font: FONT, size: 34, bold: true, color: GOLD })], shading: { type: ShadingType.CLEAR, fill: NAVY_DARK }, alignment: AlignmentType.CENTER, spacing: { before: 240, after: 100 }, indent: { left: 60, right: 60 } }),
    new Paragraph({ children: [new TextRun({ text: "ADJUSTED TIMELINE", font: FONT, size: 18, bold: true, color: GOLD })], shading: { type: ShadingType.CLEAR, fill: NAVY_DARK }, alignment: AlignmentType.CENTER, spacing: { before: 120, after: 40 } }),
    new Paragraph({ children: [new TextRun({ text: adjustedTimeline, font: FONT, size: 22, color: WHITE })], shading: { type: ShadingType.CLEAR, fill: NAVY_DARK }, alignment: AlignmentType.CENTER, spacing: { after: 120 }, indent: { left: 200, right: 200 } }),
    new Paragraph({ children: [new TextRun({ text: "ADJUSTED AMBITION", font: FONT, size: 18, bold: true, color: GOLD })], shading: { type: ShadingType.CLEAR, fill: NAVY_DARK }, alignment: AlignmentType.CENTER, spacing: { before: 120, after: 40 } }),
    new Paragraph({ children: [new TextRun({ text: adjustedAmbition, font: FONT, size: 22, color: WHITE })], shading: { type: ShadingType.CLEAR, fill: NAVY_DARK }, alignment: AlignmentType.CENTER, spacing: { after: 260 }, indent: { left: 300, right: 300 } }),
  ];
}
function glanceP(runsArr, opts = {}) {
  return new Paragraph({
    children: Array.isArray(runsArr) ? runsArr : [runsArr],
    shading: { type: ShadingType.CLEAR, fill: NAVY_DARK },
    spacing: { after: opts.after ?? 90, before: opts.before ?? 0 },
    alignment: opts.align || AlignmentType.LEFT,
    indent: { left: 260, right: 260 },
  });
}
function gr(text, opts = {}) { return new TextRun({ text, font: FONT, color: opts.color || WHITE, size: opts.size || 20, bold: !!opts.bold }); }

function phaseDetail(title, objective, actions, weekly, checkpoints, correction) {
  const out = [h2(title)];
  out.push(para([run("Primary objective: ", { bold: true }), run(objective)]));
  out.push(para([run("Action items:", { bold: true })], { spacing: { after: 60 } }));
  actions.forEach((a) => out.push(bullet(null, a)));
  out.push(para([run("Weekly time investment: ", { bold: true }), run(weekly)]));
  out.push(para([run("Milestone checkpoints:", { bold: true })], { spacing: { after: 60 } }));
  checkpoints.forEach((cpt) => out.push(bullet(null, cpt)));
  out.push(para([run("Course-correction: ", { bold: true }), run(correction)]));
  return out;
}

// ── Input validation (fail loudly with an actionable message; this is the
//    boundary where an agent-produced JSON file first meets the builder) ──
const REQUIRED_TOP = [
  "person", "cover", "preface", "realityCheck", "gapAnalysis",
  "researchBrief", "roadmap", "risk", "accountability", "closing", "glance",
];
function validateInput(d) {
  const missing = REQUIRED_TOP.filter((k) => d[k] === undefined);
  if (missing.length) {
    throw new Error(`docx input JSON is missing required top-level field(s): ${missing.join(", ")}. See references/builders/schema/docx-input.schema.json.`);
  }
}

// ── Main ─────────────────────────────────────────────────────────────────
const [, , inputPath, outputPath] = process.argv;
if (!inputPath || !outputPath) {
  console.error("Usage: node build_docx.mjs <input.json> <output.docx>");
  process.exit(1);
}

const d = JSON.parse(readFileSync(inputPath, "utf8"));
validateInput(d);

const runningHeaderText = d.runningHeaderText || `${d.person}  |  ${d.cover.adjustedAmbitionLong}`;

const C = [];

// ---------- COVER ----------
C.push(
  new Paragraph({ spacing: { before: 2200 }, children: [] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "P L A N R I G H T", font: FONT, size: 22, color: GOLD, bold: true })], spacing: { after: 500 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: d.person, font: FONT, size: 56, bold: true, color: NAVY })], spacing: { after: 320 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, shading: { type: ShadingType.CLEAR, fill: NAVY }, children: [new TextRun({ text: d.cover.adjustedAmbitionLong, font: FONT, size: 25, color: GOLD, bold: true })], spacing: { before: 240, after: 240 }, indent: { left: 800, right: 800 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `Originally stated as: "${d.cover.originalAmbition}"`, font: FONT, size: 19, italics: true, color: "666666" })], spacing: { before: 300, after: 100 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: d.cover.dateText, font: FONT, size: 20, color: TEXT })], spacing: { before: 800 } }),
  ...(d.quickMode ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Quick Plan Edition", font: FONT, size: 18, italics: true, color: "666666" })], spacing: { before: 200 } })] : []),
  pageBreak()
);

// ---------- PREFACE ----------
C.push(
  h1("Preface"),
  para([run(d.preface.intro)]),
  h2("How to Read This"),
  ...leadBullets(d.preface.howToRead),
  h2("What This Document Will and Will Not Do"),
  ...leadBullets(d.preface.willWont),
  pageBreak()
);

// ---------- REALITY CHECK ----------
C.push(h1("Reality Check"));
C.push(...verdictBox(d.realityCheck.verdict, d.realityCheck.adjustedTimeline, d.realityCheck.adjustedAmbitionShort));
C.push(
  para([run(d.realityCheck.framingParagraph)]),
  h2("The Evidence"),
  ...leadBullets(d.realityCheck.evidence),
  h2("What Winning Looks Like"),
  para([run(d.realityCheck.winningParagraph)]),
  pageBreak()
);

// ---------- GAP ANALYSIS ----------
C.push(h1("Gap Analysis"));
C.push(para([run(d.gapAnalysis.intro)]));

const gapRows = d.gapAnalysis.rows.map((r) => {
  const band = scoreBand(r.score);
  return [
    { text: r.requirement },
    { text: r.assessment },
    { text: String(r.score), fill: band.fill, color: band.color, bold: true },
  ];
});
C.push(makeTable(["Requirement", "Assessment", "Score"], gapRows, [26, 62, 12]));
C.push(image(d.gapAnalysis.radarChartImage, 6.2, 6.0));

d.gapAnalysis.briefings.forEach((b) => {
  C.push(...gapBriefing(b.title, b.blunt, b.closingSteps, b.fallback));
});

C.push(h2("Overall Verdict on Starting Position"));
C.push(para([run(d.gapAnalysis.overallVerdict)]));
C.push(pageBreak());

// ---------- RESEARCH BRIEF ----------
C.push(h1("Research Brief"));
C.push(para([run(d.researchBrief.intro)]));

C.push(h2("Research Brief Summary"));
const briefRows = d.researchBrief.summaryRows.map((r) => [{ text: r.fact }, { text: r.detail }, { text: r.source }]);
C.push(makeTable(["Fact", "Detail", "Source"], briefRows, [22, 56, 22]));

d.researchBrief.sections.forEach((s) => {
  C.push(h2(s.heading));
  s.bullets.forEach((b) => C.push(bullet(null, b)));
});
C.push(pageBreak());

// ---------- ROADMAP ----------
C.push(h1("The Roadmap"));
C.push(image(d.roadmap.ganttChartImage, 6.7, 2.9));

const phaseRows = d.roadmap.milestoneRows.map((r) => [
  { text: r.phaseAndDates }, { text: r.objective }, { text: r.keyActivities }, { text: r.checkpoint }, { text: r.weeklyTime },
]);
C.push(makeTable(["Phase & Dates", "Objective", "Key Activities", "Checkpoint", "Weekly Time"], phaseRows, [17, 24, 27, 22, 10]));

d.roadmap.phases.forEach((p) => {
  C.push(...phaseDetail(p.title, p.objective, p.actions, p.weekly, p.checkpoints, p.correction));
});

C.push(h2("Sequencing Logic"));
C.push(para([run(d.roadmap.sequencingLogic)]));
C.push(pageBreak());

// ---------- RISK ----------
C.push(h1("Risk and Contingency Planning"));
const riskRows = d.risk.rows.map((r) => ({
  cells: [{ text: r.risk }, { text: r.category }, { text: r.warningSign }, { text: r.mitigation }],
  highlight: !!r.priority,
}));
C.push(makeTable(["Risk", "Category", "Early Warning Sign", "Mitigation"], riskRows, [30, 12, 28, 30]));
C.push(para([run("Highest priority to monitor: ", { bold: true, color: "8A6D1F" }), run(d.risk.priorityNote)]));

C.push(h2("Plan B"));
C.push(para([run(d.risk.planB)]));
C.push(pageBreak());

// ---------- ACCOUNTABILITY ----------
C.push(h1("Accountability and Tracking"));
C.push(h2("Check-In Cadence"));
C.push(...leadBullets(d.accountability.checkInCadence));
C.push(h2("Metrics to Track Per Phase"));
C.push(...leadBullets(d.accountability.metricsPerPhase));
C.push(h2("A Simple Tracking Structure"));
C.push(...leadBullets(d.accountability.trackingStructure));
C.push(h2("What to Do at Each Check-In"));
C.push(...leadBullets(d.accountability.checkInActions));
C.push(pageBreak());

// ---------- CLOSING ----------
C.push(h1("Closing"));
C.push(para([run(d.closing)]));
C.push(pageBreak());

// ---------- ROADMAP AT A GLANCE ----------
C.push(new Paragraph({ children: [new TextRun({ text: "ROADMAP AT A GLANCE", font: FONT, size: 36, bold: true, color: GOLD })], shading: { type: ShadingType.CLEAR, fill: NAVY_DARK }, spacing: { before: 280, after: 200 }, indent: { left: 260, right: 260 }, alignment: AlignmentType.LEFT }));
C.push(glanceP([gr(d.glance.verdictLine)], { after: 220 }));

C.push(glanceP([gr("THE PHASES", { bold: true, color: GOLD, size: 22 })], { before: 100, after: 120 }));
d.glance.phases.forEach(({ label, detail }) => {
  C.push(glanceP([gr(label + "  —  ", { bold: true }), gr(detail)], { after: 110 }));
});

C.push(glanceP([gr("TOP TWO RISKS TO WATCH", { bold: true, color: GOLD, size: 22 })], { before: 160, after: 120 }));
d.glance.topRisks.forEach(({ label, detail }) => {
  C.push(glanceP([gr(label, { bold: true }), gr("  —  " + detail)], { after: 110 }));
});

C.push(glanceP([gr("THE ONE THING TO DO THIS WEEK", { bold: true, color: GOLD, size: 22 })], { before: 160, after: 120 }));
C.push(glanceP([gr(d.glance.thisWeek, { bold: true, size: 22 })], { after: 280 }));

// ═══════════════════════════════════════════════════════════════════════

const doc = new Document({
  sections: [{
    properties: {
      page: {
        size: { width: 12240, height: 15840 },
        margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 },
      },
    },
    headers: {
      default: new Header({
        children: [new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [new TextRun({ text: runningHeaderText, font: FONT, size: 16, color: "888888" })],
        })],
      }),
    },
    children: C,
  }],
  styles: {
    default: {
      document: { run: { font: FONT, size: 22, color: TEXT } },
    },
  },
});

const buf = await Packer.toBuffer(doc);
writeFileSync(outputPath, buf);
console.log(`saved ${outputPath}`);
