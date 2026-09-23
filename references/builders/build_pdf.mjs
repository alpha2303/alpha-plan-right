#!/usr/bin/env node
/**
 * PlanRight standardized PDF renderer.
 *
 * Usage: node build_pdf.mjs <input.json> <output.pdf>
 *
 * Renders the same block model as build_docx.mjs, natively, with no
 * LibreOffice or Word conversion step. Page order, section content, score
 * banding, and risk highlighting come from doc_model.mjs and the navy/gold
 * tokens from style.mjs, so the two formats cannot diverge structurally.
 *
 * Font: PDF's built-in Helvetica stands in for Arial. The two are metrically
 * compatible, so line breaks land in the same places as the .docx and no font
 * file has to ship with the skill.
 *
 * Unit note: style.mjs stores OOXML units. Font sizes are half-points and
 * spacing/indents are twips, so this file divides by 2 and by 20 respectively
 * to reach the points PDFKit works in.
 */

import PDFDocument from "pdfkit";
import { createWriteStream, readFileSync } from "node:fs";
import { buildModel } from "./doc_model.mjs";
import { COLORS, SIZES, PAGE, BORDERS } from "./style.mjs";

const pt = (twips) => twips / 20;
const fs = (halfPoints) => halfPoints / 2;
const hex = (c) => `#${c}`;

const MARGIN = { top: pt(PAGE.margin.top), bottom: pt(PAGE.margin.bottom), left: pt(PAGE.margin.left), right: pt(PAGE.margin.right) };
const PAGE_W = pt(PAGE.width);
const PAGE_H = pt(PAGE.height);
const CONTENT_W = PAGE_W - MARGIN.left - MARGIN.right;
const BOTTOM = PAGE_H - MARGIN.bottom;

/** Cell padding, matching the docx builder's table cell margins. */
const CELL = { x: pt(120), y: pt(80) };

const fontFor = (run) =>
  run.bold && run.italics ? "Helvetica-BoldOblique"
  : run.bold ? "Helvetica-Bold"
  : run.italics ? "Helvetica-Oblique"
  : "Helvetica";

// ── Main ───────────────────────────────────────────────────────────────────

const [, , inputPath, outputPath] = process.argv;
if (!inputPath || !outputPath) {
  console.error("Usage: node build_pdf.mjs <input.json> <output.pdf>");
  process.exit(1);
}

const { runningHeaderText, blocks } = buildModel(JSON.parse(readFileSync(inputPath, "utf8")));

const doc = new PDFDocument({
  size: [PAGE_W, PAGE_H],
  margins: MARGIN,
  autoFirstPage: false,
  bufferPages: true,
});
const stream = doc.pipe(createWriteStream(outputPath));

/** True once anything has been drawn on the current page, so an explicit
 *  page break never emits a blank page. */
let pageDirty = false;

function newPage() {
  doc.addPage();
  doc.y = MARGIN.top;
  pageDirty = false;
}

/** Adds a page if `height` will not fit in what remains of this one. */
function ensureSpace(height) {
  if (doc.y + height > BOTTOM) newPage();
}

/**
 * Writes a run sequence as one flowing paragraph and returns the ending y.
 * PDFKit's `continued` chaining keeps the runs on the same line until the
 * text wraps, which is what mixed bold/regular inline formatting needs.
 */
function writeRuns(runs, x, y, width, align = "left") {
  if (!runs || runs.length === 0) return y;
  doc.y = y;
  runs.forEach((run, i) => {
    doc.font(fontFor(run)).fontSize(fs(run.size ?? SIZES.body)).fillColor(hex(run.color ?? COLORS.TEXT));
    const last = i === runs.length - 1;
    if (i === 0) doc.text(run.text, x, y, { width, align, continued: !last });
    else doc.text(run.text, { width, align, continued: !last });
  });
  pageDirty = true;
  return doc.y;
}

/**
 * Height of a run sequence, measured with the paragraph's largest size and
 * with the bold face if any run is bold. Bold is the wider face, so this
 * never underestimates, and a shaded block sized from it never clips its
 * own text.
 */
function measureRuns(runs, width, align = "left") {
  if (!runs || runs.length === 0) return 0;
  const size = Math.max(...runs.map((r) => r.size ?? SIZES.body));
  const anyBold = runs.some((r) => r.bold);
  doc.font(anyBold ? "Helvetica-Bold" : "Helvetica").fontSize(fs(size));
  return doc.heightOfString(runs.map((r) => r.text).join(""), { width, align });
}

// ── Block renderers ────────────────────────────────────────────────────────

const BULLET_INDENT = pt(220);
/** How far a left callout rule extends past its last line, in points. Sized
 *  to the inter-line spacing inside a callout so consecutive lines join. */
const BORDER_BLEED = pt(90);

function renderParagraph(b) {
  const spacing = b.spacing || {};
  const indentL = pt(b.indent?.left || 0);
  const indentR = pt(b.indent?.right || 0);
  let x = MARGIN.left + indentL;
  let width = CONTENT_W - indentL - indentR;

  if (b.bullet) {
    x += BULLET_INDENT;
    width -= BULLET_INDENT;
  }

  if (b.runs.length === 0) {
    doc.y += pt(spacing.before || 0) + pt(spacing.after || 0);
    return;
  }

  if (b.shading) {
    // Word draws paragraph shading over the paragraph's own before/after
    // spacing, so consecutive shaded paragraphs read as one solid block
    // rather than as bands separated by white. Matching that means the
    // spacing goes inside the filled rect, not around it. The height also
    // has to be measured up front, since a fill drawn after its text would
    // cover it.
    const before = Math.max(pt(spacing.before || 0), CELL.y);
    const after = Math.max(pt(spacing.after || 0), CELL.y);
    const height = measureRuns(b.runs, width, b.align);
    const total = before + height + after;
    ensureSpace(total);
    const top = doc.y;
    doc.rect(MARGIN.left, top, CONTENT_W, total).fill(hex(b.shading));
    writeRuns(b.runs, x, top + before, width, b.align);
    doc.y = top + total;
    pageDirty = true;
    return;
  }

  {
    doc.y += pt(spacing.before || 0);
    ensureSpace(fs(SIZES.body) * 2);
    const top = doc.y;
    const end = writeRuns(b.runs, x, top, width, b.align);

    if (b.bullet) {
      // Drawn after the text so the glyph sits on the line the text started.
      doc.font("Helvetica").fontSize(fs(SIZES.body)).fillColor(hex(COLORS.TEXT))
        .text("•", MARGIN.left + indentL + pt(80), top, { width: BULLET_INDENT, lineBreak: false });
    }
    if (b.borderLeft) {
      // A left rule sits beside the text, not behind it, so it can be drawn
      // afterwards from the exact rendered height. The small bleed past the
      // last line closes the gap to the next paragraph of the same callout,
      // so a multi-line callout reads as one continuous rule the way Word
      // renders it, rather than as a stack of dashes.
      const w = pt(b.borderLeft.size * 2.5);
      const bleed = Math.min(pt(spacing.after || 0), BORDER_BLEED);
      doc.rect(MARGIN.left + indentL - w - pt(b.borderLeft.space || 0), top, w, end - top + bleed).fill(hex(b.borderLeft.color));
    }
    doc.y = end;
  }

  doc.y += pt(spacing.after ?? 0);
  pageDirty = true;
}

function renderHeading(b) {
  if (b.level === 1) {
    doc.y += pt(240);
    const runs = [{ text: b.text, size: SIZES.h1, bold: true, color: COLORS.WHITE }];
    const height = measureRuns(runs, CONTENT_W - pt(180), "left");
    ensureSpace(height + 2 * CELL.y + pt(240));
    const top = doc.y;
    const bar = pt(BORDERS.accent * 2.5);
    doc.rect(MARGIN.left, top, CONTENT_W, height + 2 * CELL.y).fill(hex(COLORS.NAVY));
    doc.rect(MARGIN.left, top, bar, height + 2 * CELL.y).fill(hex(COLORS.GOLD));
    writeRuns(runs, MARGIN.left + bar + CELL.x, top + CELL.y, CONTENT_W - bar - 2 * CELL.x);
    doc.y = top + height + 2 * CELL.y + pt(240);
  } else if (b.level === 2) {
    doc.y += pt(320);
    const runs = [{ text: b.text, size: SIZES.h2, bold: true, color: COLORS.NAVY }];
    ensureSpace(measureRuns(runs, CONTENT_W) + pt(220));
    const end = writeRuns(runs, MARGIN.left, doc.y, CONTENT_W);
    const rule = end + pt(40);
    doc.rect(MARGIN.left, rule, CONTENT_W, pt(BORDERS.h2Rule * 2.5)).fill(hex(COLORS.GOLD));
    doc.y = rule + pt(BORDERS.h2Rule * 2.5) + pt(160);
  } else {
    doc.y += pt(260);
    const runs = [{ text: b.text, size: SIZES.h3, bold: true, color: COLORS.NAVY }];
    ensureSpace(measureRuns(runs, CONTENT_W) + pt(120));
    doc.y = writeRuns(runs, MARGIN.left, doc.y, CONTENT_W) + pt(120);
  }
  pageDirty = true;
}

function renderImage(b) {
  const w = b.widthIn * 72;
  const h = b.heightIn * 72;
  doc.y += pt(160);
  ensureSpace(h + pt(240));
  doc.image(b.path, MARGIN.left + (CONTENT_W - w) / 2, doc.y, { width: w, height: h });
  doc.y += h + pt(240);
  pageDirty = true;
}

// ── Tables ─────────────────────────────────────────────────────────────────

const colWidths = (widths) => widths.map((pct) => (pct / 100) * CONTENT_W);

function measureRow(cells, cols) {
  return Math.max(...cells.map((c, i) => {
    doc.font(c.bold ? "Helvetica-Bold" : "Helvetica").fontSize(fs(SIZES.small));
    return doc.heightOfString(String(c.text), { width: cols[i] - 2 * CELL.x });
  })) + 2 * CELL.y;
}

/**
 * Draws one row at an explicit top, then restores the cursor to just below
 * it. Restoring matters: doc.text() advances doc.y as a side effect, so a
 * row whose tallest cell wrapped would otherwise push every later row down
 * by the height it already accounted for.
 */
function drawRow(cells, cols, top, height, opts = {}) {
  let x = MARGIN.left;
  cells.forEach((c, i) => {
    const w = cols[i];
    const fill = c.fill || opts.defaultFill;
    if (fill) doc.rect(x, top, w, height).fill(hex(fill));

    doc.font(c.bold ? "Helvetica-Bold" : "Helvetica").fontSize(fs(SIZES.small)).fillColor(hex(c.color || COLORS.TEXT));
    const textH = doc.heightOfString(String(c.text), { width: w - 2 * CELL.x });
    doc.text(String(c.text), x + CELL.x, top + (height - textH) / 2, { width: w - 2 * CELL.x });

    // Inner grid: every cell draws its right edge except the last.
    doc.lineWidth(0.5).strokeColor(hex(COLORS.BORDER_INNER));
    if (i < cells.length - 1) doc.moveTo(x + w, top).lineTo(x + w, top + height).stroke();
    doc.moveTo(x, top + height).lineTo(x + w, top + height).stroke();

    if (opts.highlight && i === 0) {
      const bw = pt(BORDERS.accent * 2.5);
      doc.rect(x, top, bw, height).fill(hex(COLORS.GOLD));
    }
    x += w;
  });

  doc.lineWidth(0.5).strokeColor(hex(COLORS.BORDER));
  doc.rect(MARGIN.left, top, CONTENT_W, height).stroke();
  doc.y = top + height;
}

function renderTable(b) {
  const cols = colWidths(b.widths);
  const headerCells = b.header.map((h) => ({ text: h, bold: true, color: COLORS.WHITE, fill: COLORS.NAVY }));
  const headerH = measureRow(headerCells, cols);

  const drawHeader = () => {
    ensureSpace(headerH);
    drawRow(headerCells, cols, doc.y, headerH);
  };
  drawHeader();

  b.rows.forEach((row, idx) => {
    const cells = Array.isArray(row) ? row : row.cells;
    const highlight = !Array.isArray(row) && row.highlight;
    const height = measureRow(cells, cols);

    // A row that will not fit starts a fresh page under a repeated header,
    // so a table split across pages stays readable.
    if (doc.y + height > BOTTOM) {
      newPage();
      drawHeader();
    }
    drawRow(cells, cols, doc.y, height, {
      defaultFill: idx % 2 === 1 ? COLORS.LIGHT_GRAY : COLORS.WHITE,
      highlight,
    });
  });

  doc.y += pt(160);
  pageDirty = true;
}

// ── Render ─────────────────────────────────────────────────────────────────

newPage();
for (const block of blocks) {
  switch (block.kind) {
    case "heading":   renderHeading(block); break;
    case "paragraph": renderParagraph(block); break;
    case "table":     renderTable(block); break;
    case "image":     renderImage(block); break;
    case "pageBreak": if (pageDirty) newPage(); break;
    default: throw new Error(`Unknown block kind: ${block.kind}`);
  }
}

// Running header, applied to every page once the page count is known.
const range = doc.bufferedPageRange();
for (let i = range.start; i < range.start + range.count; i++) {
  doc.switchToPage(i);
  doc.font("Helvetica").fontSize(fs(SIZES.runningHeader)).fillColor(hex(COLORS.HEADER_GRAY))
    .text(runningHeaderText, MARGIN.left, MARGIN.top / 2, { width: CONTENT_W, align: "right", lineBreak: false });
}

doc.end();
await new Promise((resolve, reject) => {
  stream.on("finish", resolve);
  stream.on("error", reject);
});
console.log(`saved ${outputPath}`);
