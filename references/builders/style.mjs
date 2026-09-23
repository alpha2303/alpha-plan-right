/**
 * PlanRight shared design tokens.
 *
 * Single source of truth for the navy/gold scheme, typography, page geometry,
 * and table column widths described in references/master-prompt.md's VISUALS
 * REQUIREMENTS and DOCUMENT REQUIREMENTS sections.
 *
 * Units follow the OOXML conventions the docx renderer uses natively:
 *   - font size  : half-points  (22 = 11pt)
 *   - spacing    : twips        (20 = 1pt)
 *   - indent     : twips
 *   - page size  : DXA          (12240 x 15840 = US Letter)
 * Renderers that work in points (the PDF renderer) divide: pt = size / 2 for
 * fonts, pt = twips / 20 for spacing and indents.
 */

export const COLORS = {
  NAVY: "1F3864",
  NAVY_DARK: "13233F",
  GOLD: "C9A84C",
  GOLD_TEXT: "8A6D1F",
  WHITE: "FFFFFF",
  LIGHT_GRAY: "F2F2F2",
  RED: "B22222",
  TEXT: "222222",
  MUTED: "666666",
  HEADER_GRAY: "888888",
  BORDER: "CCCCCC",
  BORDER_INNER: "DDDDDD",
  GREEN_FILL: "C6EFCE", GREEN_TEXT: "006100",
  AMBER_FILL: "FFEB9C", AMBER_TEXT: "9C6500",
  RED_FILL: "FFC7CE", RED_TEXT: "9C0006",
};

export const FONT = "Arial";

/** Half-point font sizes, by role. */
export const SIZES = {
  body: 22,          // 11pt
  small: 20,         // 10pt, table cells
  tiny: 19,          // 9.5pt, cover subtitle
  runningHeader: 16, // 8pt
  h1: 30,            // 15pt
  h2: 26,            // 13pt
  h3: 23,            // 11.5pt
  coverName: 56,     // 28pt
  coverAmbition: 25,
  coverWordmark: 22,
  verdict: 34,       // 17pt
  verdictLabel: 18,
  glanceTitle: 36,
  glanceHeading: 22,
  glanceBody: 20,
};

export const PAGE = {
  width: 12240,
  height: 15840,
  margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 },
};

/** Border weights, in eighths of a point (OOXML `sz`). */
export const BORDERS = {
  accent: 24,   // 3pt, callout left borders and h1/h2 accents
  h2Rule: 12,   // 1.5pt, gold underline on H2
  hairline: 2,  // 0.25pt, table grid
};

/** Column width percentages, per table. Shared so both renderers agree. */
export const TABLE_WIDTHS = {
  gapScoring: [26, 62, 12],
  researchSummary: [22, 56, 22],
  milestones: [17, 24, 27, 22, 10],
  dailySchedule: [18, 42, 30, 10],
  riskRegister: [30, 12, 28, 30],
};

/** Chart image dimensions, in inches. */
export const IMAGES = {
  radar: { width: 6.2, height: 6.0 },
  gantt: { width: 6.7, height: 2.9 },
};

/**
 * Gap Analysis scoring rule: >=8 green, 5-7 amber, <5 red. Lives here rather
 * than in a renderer because both output formats must band scores identically.
 */
export function scoreBand(score) {
  if (score >= 8) return { fill: COLORS.GREEN_FILL, color: COLORS.GREEN_TEXT };
  if (score >= 5) return { fill: COLORS.AMBER_FILL, color: COLORS.AMBER_TEXT };
  return { fill: COLORS.RED_FILL, color: COLORS.RED_TEXT };
}
