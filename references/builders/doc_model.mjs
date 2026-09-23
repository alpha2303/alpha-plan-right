/**
 * PlanRight document model.
 *
 * Turns a docx-input.json object into a flat, renderer-neutral block list.
 * This module owns everything about WHAT the document contains: the fixed
 * 10-page order from master-prompt.md's DOCUMENT REQUIREMENTS, which
 * field lands in which section, score-to-color banding, and risk-row
 * highlighting. Renderers own only HOW a block is drawn.
 *
 * Keeping that split means the .docx and .pdf outputs cannot diverge
 * structurally: both consume the identical block list.
 *
 * Block kinds:
 *   { kind: "pageBreak" }
 *   { kind: "heading",   level: 1|2|3, text }
 *   { kind: "paragraph", runs, align?, shading?, indent?, spacing?,
 *                        borderLeft?, bullet? }
 *   { kind: "table",     header, widths, rows }
 *   { kind: "image",     path, widthIn, heightIn }
 *
 * A run is { text, bold?, italics?, color?, size? }; renderers apply FONT and
 * the body defaults for anything omitted.
 */

import { COLORS, SIZES, TABLE_WIDTHS, IMAGES, scoreBand } from "./style.mjs";
import { checkBudgets } from "./budgets.mjs";

// ── Block constructors ────────────────────────────────────────────────────
const r = (text, opts = {}) => ({ text, ...opts });

function para(runs, opts = {}) {
  return { kind: "paragraph", runs: Array.isArray(runs) ? runs : [runs], spacing: { after: 160, ...(opts.spacing || {}) }, ...opts };
}
function bullet(lead, rest, opts = {}) {
  const runs = [];
  if (lead) runs.push(r(lead + (rest ? ": " : ""), { bold: true }));
  if (rest) runs.push(r(rest));
  return { kind: "paragraph", runs, bullet: true, spacing: { after: 120 }, ...opts };
}
const leadBullets = (items) => (items || []).map((b) => bullet(b.lead, b.text));
const heading = (level, text) => ({ kind: "heading", level, text });
const pageBreak = () => ({ kind: "pageBreak" });
const image = (path, { width, height }) => ({ kind: "image", path, widthIn: width, heightIn: height });
const table = (header, rows, widths) => ({ kind: "table", header, rows, widths });

/**
 * Left-bordered callout, used for the three Gap Briefing block types. Lines
 * are run arrays; the last line carries the trailing gap.
 */
function callout(lines, borderColor) {
  return lines.map((line, i) => ({
    kind: "paragraph",
    runs: Array.isArray(line) ? line : [r(line)],
    borderLeft: { color: borderColor, size: 24, space: 10 },
    indent: { left: 80 },
    spacing: { after: i === lines.length - 1 ? 240 : 90 },
  }));
}

/** Full-width navy paragraph used throughout the Roadmap at a Glance page. */
function glanceLine(runs, opts = {}) {
  return {
    kind: "paragraph",
    runs: Array.isArray(runs) ? runs : [runs],
    shading: COLORS.NAVY_DARK,
    indent: { left: 260, right: 260 },
    spacing: { after: opts.after ?? 90, before: opts.before ?? 0 },
    align: opts.align || "left",
  };
}
const gr = (text, opts = {}) => r(text, { color: COLORS.WHITE, size: SIZES.glanceBody, ...opts });

// ── Section builders ──────────────────────────────────────────────────────

function verdictBox(verdict, adjustedTimeline, adjustedAmbition) {
  const centered = (runs, opts) => ({ kind: "paragraph", runs, shading: COLORS.NAVY_DARK, align: "center", ...opts });
  return [
    centered([r(verdict, { size: SIZES.verdict, bold: true, color: COLORS.GOLD })], { spacing: { before: 240, after: 100 }, indent: { left: 60, right: 60 } }),
    centered([r("ADJUSTED TIMELINE", { size: SIZES.verdictLabel, bold: true, color: COLORS.GOLD })], { spacing: { before: 120, after: 40 } }),
    centered([r(adjustedTimeline, { color: COLORS.WHITE })], { spacing: { after: 120 }, indent: { left: 200, right: 200 } }),
    centered([r("ADJUSTED AMBITION", { size: SIZES.verdictLabel, bold: true, color: COLORS.GOLD })], { spacing: { before: 120, after: 40 } }),
    centered([r(adjustedAmbition, { color: COLORS.WHITE })], { spacing: { after: 260 }, indent: { left: 300, right: 300 } }),
  ];
}

function gapBriefing({ title, blunt, closingSteps, fallback }) {
  return [
    heading(3, title),
    ...callout([[r("Blunt Assessment: ", { bold: true, color: COLORS.RED }), r(blunt)]], COLORS.RED),
    ...callout(
      [[r("Closing Plan", { bold: true, color: COLORS.GOLD_TEXT })], ...closingSteps.map((s) => [r(s)])],
      COLORS.GOLD
    ),
    ...callout([[r("Fallback: ", { bold: true, color: COLORS.NAVY }), r(fallback)]], COLORS.NAVY),
  ];
}

/**
 * Per-phase daily schedule table. Replaces the old free-text action list: the
 * schedule IS the action list, sequenced by day. `mode` controls only the
 * first column's header, since a long phase lists the weekdays of a repeating
 * template rather than calendar days.
 */
function dailyScheduleTable(schedule) {
  const dayHeader = schedule.mode === "weekly-template" ? "Weekday" : "Day";
  const rows = schedule.rows.map((row) => [
    { text: row.day, bold: true }, { text: row.cover }, { text: row.output }, { text: row.hours },
  ]);
  return table([dayHeader, "What to Cover", "Output by End of Day", "Hours"], rows, TABLE_WIDTHS.dailySchedule);
}

function phaseDetail(p) {
  const out = [heading(2, p.title)];
  out.push(para([r("Primary objective: ", { bold: true }), r(p.objective)]));

  out.push(heading(3, "Daily Schedule"));
  if (p.dailySchedule.note) {
    out.push(para([r(p.dailySchedule.note, { italics: true, color: COLORS.MUTED, size: SIZES.small })], { spacing: { after: 120 } }));
  }
  out.push(dailyScheduleTable(p.dailySchedule));

  out.push(para([r("Weekly time investment: ", { bold: true }), r(p.weekly)], { spacing: { before: 240 } }));
  out.push(para([r("Milestone checkpoints:", { bold: true })], { spacing: { after: 60 } }));
  p.checkpoints.forEach((c) => out.push(bullet(null, c)));
  out.push(para([r("Course-correction:", { bold: true })], { spacing: { after: 60 } }));
  p.correction.forEach((c) => out.push(bullet(null, c)));
  return out;
}

// ── Input validation ──────────────────────────────────────────────────────
const REQUIRED_TOP = [
  "person", "cover", "preface", "realityCheck", "gapAnalysis",
  "researchBrief", "roadmap", "risk", "accountability", "closing", "glance",
];

function validateInput(d) {
  const missing = REQUIRED_TOP.filter((k) => d[k] === undefined);
  if (missing.length) {
    throw new Error(`docx input JSON is missing required top-level field(s): ${missing.join(", ")}. See references/builders/schema/docx-input.schema.json.`);
  }

  (d.roadmap?.phases || []).forEach((p, i) => {
    const label = `roadmap.phases[${i}] (${p.title || "untitled"})`;
    if (!Array.isArray(p.dailySchedule?.rows) || p.dailySchedule.rows.length === 0) {
      throw new Error(`${label} is missing dailySchedule.rows. Every phase needs a daily schedule table; see the master prompt's Phase 4 section.`);
    }
    if (!Array.isArray(p.correction)) {
      throw new Error(`${label}.correction must be an array of short bullets, not a string.`);
    }
    if (p.actions !== undefined) {
      throw new Error(`${label} still has an "actions" array. Action items were replaced by dailySchedule; fold them into the daily rows.`);
    }
  });

  if (!Array.isArray(d.roadmap?.sequencingLogic)) {
    throw new Error("roadmap.sequencingLogic must be an array of short bullets, not a string.");
  }
  if (typeof d.risk?.planB !== "object" || !Array.isArray(d.risk?.planB?.points)) {
    throw new Error("risk.planB must be an object shaped { framing, points[] }, not a string.");
  }
}

// ── Main ──────────────────────────────────────────────────────────────────

/**
 * @returns {{ runningHeaderText: string, blocks: object[] }}
 */
export function buildModel(d) {
  validateInput(d);
  checkBudgets(d);

  const B = [];

  // ---------- 1. COVER ----------
  B.push(
    { kind: "paragraph", runs: [], spacing: { before: 2200, after: 0 } },
    { kind: "paragraph", align: "center", runs: [r("P L A N R I G H T", { size: SIZES.coverWordmark, color: COLORS.GOLD, bold: true })], spacing: { after: 500 } },
    { kind: "paragraph", align: "center", runs: [r(d.person, { size: SIZES.coverName, bold: true, color: COLORS.NAVY })], spacing: { after: 320 } },
    { kind: "paragraph", align: "center", shading: COLORS.NAVY, runs: [r(d.cover.adjustedAmbitionLong, { size: SIZES.coverAmbition, color: COLORS.GOLD, bold: true })], spacing: { before: 240, after: 240 }, indent: { left: 800, right: 800 } },
    { kind: "paragraph", align: "center", runs: [r(`Originally stated as: "${d.cover.originalAmbition}"`, { size: SIZES.tiny, italics: true, color: COLORS.MUTED })], spacing: { before: 300, after: 100 } },
    { kind: "paragraph", align: "center", runs: [r(d.cover.dateText, { size: SIZES.small })], spacing: { before: 800, after: 0 } }
  );
  if (d.quickMode) {
    B.push({ kind: "paragraph", align: "center", runs: [r("Quick Plan Edition", { size: SIZES.verdictLabel, italics: true, color: COLORS.MUTED })], spacing: { before: 200, after: 0 } });
  }
  B.push(pageBreak());

  // ---------- 2. PREFACE ----------
  B.push(
    heading(1, "Preface"),
    para([r(d.preface.intro)]),
    heading(2, "How to Read This"),
    ...leadBullets(d.preface.howToRead),
    heading(2, "What This Document Will and Will Not Do"),
    ...leadBullets(d.preface.willWont),
    pageBreak()
  );

  // ---------- 3. REALITY CHECK ----------
  B.push(heading(1, "Reality Check"));
  B.push(...verdictBox(d.realityCheck.verdict, d.realityCheck.adjustedTimeline, d.realityCheck.adjustedAmbitionShort));
  B.push(
    para([r(d.realityCheck.framingParagraph)]),
    heading(2, "The Evidence"),
    ...leadBullets(d.realityCheck.evidence),
    heading(2, "What Winning Looks Like"),
    para([r(d.realityCheck.winningParagraph)]),
    pageBreak()
  );

  // ---------- 4. GAP ANALYSIS ----------
  B.push(heading(1, "Gap Analysis"), para([r(d.gapAnalysis.intro)]));
  B.push(table(
    ["Requirement", "Assessment", "Score"],
    d.gapAnalysis.rows.map((row) => {
      const band = scoreBand(row.score);
      return [
        { text: row.requirement },
        { text: row.assessment },
        { text: String(row.score), fill: band.fill, color: band.color, bold: true },
      ];
    }),
    TABLE_WIDTHS.gapScoring
  ));
  B.push(image(d.gapAnalysis.radarChartImage, IMAGES.radar));
  d.gapAnalysis.briefings.forEach((b) => B.push(...gapBriefing(b)));
  B.push(
    heading(2, "Overall Verdict on Starting Position"),
    para([r(d.gapAnalysis.overallVerdict)]),
    pageBreak()
  );

  // ---------- 5. RESEARCH BRIEF ----------
  B.push(heading(1, "Research Brief"), para([r(d.researchBrief.intro)]));
  B.push(heading(2, "Research Brief Summary"));
  B.push(table(
    ["Fact", "Detail", "Source"],
    d.researchBrief.summaryRows.map((row) => [{ text: row.fact }, { text: row.detail }, { text: row.source }]),
    TABLE_WIDTHS.researchSummary
  ));
  d.researchBrief.sections.forEach((s) => {
    B.push(heading(2, s.heading));
    s.bullets.forEach((b) => B.push(bullet(null, b)));
  });
  B.push(pageBreak());

  // ---------- 6. THE ROADMAP ----------
  B.push(heading(1, "The Roadmap"));
  B.push(image(d.roadmap.ganttChartImage, IMAGES.gantt));
  B.push(table(
    ["Phase & Dates", "Objective", "Key Activities", "Checkpoint", "Weekly Time"],
    d.roadmap.milestoneRows.map((row) => [
      { text: row.phaseAndDates }, { text: row.objective }, { text: row.keyActivities },
      { text: row.checkpoint }, { text: row.weeklyTime },
    ]),
    TABLE_WIDTHS.milestones
  ));
  d.roadmap.phases.forEach((p) => B.push(...phaseDetail(p)));
  B.push(heading(2, "Sequencing Logic"));
  d.roadmap.sequencingLogic.forEach((s) => B.push(bullet(null, s)));
  B.push(pageBreak());

  // ---------- 7. RISK AND CONTINGENCY ----------
  B.push(heading(1, "Risk and Contingency Planning"));
  B.push(table(
    ["Risk", "Category", "Early Warning Sign", "Mitigation"],
    d.risk.rows.map((row) => ({
      cells: [{ text: row.risk }, { text: row.category }, { text: row.warningSign }, { text: row.mitigation }],
      highlight: !!row.priority,
    })),
    TABLE_WIDTHS.riskRegister
  ));
  B.push(para([r("Highest priority to monitor: ", { bold: true, color: COLORS.GOLD_TEXT }), r(d.risk.priorityNote)]));
  B.push(heading(2, "Plan B"));
  B.push(para([r(d.risk.planB.framing)]));
  d.risk.planB.points.forEach((p) => B.push(bullet(null, p)));
  B.push(pageBreak());

  // ---------- 8. ACCOUNTABILITY ----------
  B.push(heading(1, "Accountability and Tracking"));
  B.push(heading(2, "Check-In Cadence"), ...leadBullets(d.accountability.checkInCadence));
  B.push(heading(2, "Metrics to Track Per Phase"), ...leadBullets(d.accountability.metricsPerPhase));
  B.push(heading(2, "A Simple Tracking Structure"), ...leadBullets(d.accountability.trackingStructure));
  B.push(heading(2, "What to Do at Each Check-In"), ...leadBullets(d.accountability.checkInActions));
  B.push(pageBreak());

  // ---------- 9. CLOSING ----------
  B.push(heading(1, "Closing"), para([r(d.closing)]), pageBreak());

  // ---------- 10. ROADMAP AT A GLANCE ----------
  B.push({
    kind: "paragraph",
    runs: [r("ROADMAP AT A GLANCE", { size: SIZES.glanceTitle, bold: true, color: COLORS.GOLD })],
    shading: COLORS.NAVY_DARK,
    spacing: { before: 280, after: 200 },
    indent: { left: 260, right: 260 },
    align: "left",
  });
  B.push(glanceLine([gr(d.glance.verdictLine)], { after: 220 }));

  B.push(glanceLine([gr("THE PHASES", { bold: true, color: COLORS.GOLD, size: SIZES.glanceHeading })], { before: 100, after: 120 }));
  d.glance.phases.forEach(({ label, detail }) => {
    B.push(glanceLine([gr(label + "  —  ", { bold: true }), gr(detail)], { after: 110 }));
  });

  B.push(glanceLine([gr("TOP TWO RISKS TO WATCH", { bold: true, color: COLORS.GOLD, size: SIZES.glanceHeading })], { before: 160, after: 120 }));
  d.glance.topRisks.forEach(({ label, detail }) => {
    B.push(glanceLine([gr(label, { bold: true }), gr("  —  " + detail)], { after: 110 }));
  });

  B.push(glanceLine([gr("THE ONE THING TO DO THIS WEEK", { bold: true, color: COLORS.GOLD, size: SIZES.glanceHeading })], { before: 160, after: 120 }));
  B.push(glanceLine([gr(d.glance.thisWeek, { bold: true, size: SIZES.body })], { after: 280 }));

  return {
    runningHeaderText: d.runningHeaderText || `${d.person}  |  ${d.cover.adjustedAmbitionLong}`,
    blocks: B,
  };
}
