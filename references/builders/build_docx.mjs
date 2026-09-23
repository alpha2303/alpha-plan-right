#!/usr/bin/env node
/**
 * PlanRight standardized docx renderer.
 *
 * Usage: node build_docx.mjs <input.json> <output.docx>
 *
 * This file renders blocks; it does not decide what the document contains.
 * Page order, section content, score banding, and risk highlighting live in
 * doc_model.mjs, and the navy/gold tokens live in style.mjs, so the .docx and
 * .pdf renderers stay structurally identical. Callers supply only content,
 * matching references/builders/schema/docx-input.schema.json.
 */

import {
  Document, Packer, Paragraph, TextRun, AlignmentType,
  Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType,
  Header, ImageRun, PageBreak, VerticalAlign,
} from "docx";
import { writeFileSync, readFileSync } from "node:fs";
import { buildModel } from "./doc_model.mjs";
import { COLORS, FONT, SIZES, PAGE, BORDERS } from "./style.mjs";

const ALIGN = { center: AlignmentType.CENTER, left: AlignmentType.LEFT, right: AlignmentType.RIGHT };

// ── Block renderers ────────────────────────────────────────────────────────

function renderRun(run) {
  return new TextRun({
    text: run.text,
    font: FONT,
    size: run.size ?? SIZES.body,
    color: run.color ?? COLORS.TEXT,
    bold: !!run.bold,
    italics: !!run.italics,
  });
}

function renderParagraph(b) {
  const border = {};
  if (b.borderLeft) {
    border.left = { style: BorderStyle.SINGLE, size: b.borderLeft.size, color: b.borderLeft.color, space: b.borderLeft.space ?? 0 };
  }
  return new Paragraph({
    children: (b.runs || []).map(renderRun),
    alignment: b.align ? ALIGN[b.align] : undefined,
    shading: b.shading ? { type: ShadingType.CLEAR, fill: b.shading } : undefined,
    indent: b.indent,
    spacing: b.spacing,
    bullet: b.bullet ? { level: 0 } : undefined,
    border: Object.keys(border).length ? border : undefined,
  });
}

function renderHeading(b) {
  if (b.level === 1) {
    return new Paragraph({
      children: [new TextRun({ text: b.text, font: FONT, size: SIZES.h1, bold: true, color: COLORS.WHITE })],
      shading: { type: ShadingType.CLEAR, fill: COLORS.NAVY },
      spacing: { before: 240, after: 240 },
      border: { left: { style: BorderStyle.SINGLE, size: BORDERS.accent, color: COLORS.GOLD, space: 8 } },
      indent: { left: 60 },
    });
  }
  if (b.level === 2) {
    return new Paragraph({
      children: [new TextRun({ text: b.text, font: FONT, size: SIZES.h2, bold: true, color: COLORS.NAVY })],
      spacing: { before: 320, after: 160 },
      border: { bottom: { style: BorderStyle.SINGLE, size: BORDERS.h2Rule, color: COLORS.GOLD, space: 4 } },
    });
  }
  return new Paragraph({
    children: [new TextRun({ text: b.text, font: FONT, size: SIZES.h3, bold: true, color: COLORS.NAVY })],
    spacing: { before: 260, after: 120 },
  });
}

function renderImage(b) {
  return new Paragraph({
    children: [new ImageRun({
      data: readFileSync(b.path),
      transformation: { width: Math.round(b.widthIn * 96), height: Math.round(b.heightIn * 96) },
      type: "png",
    })],
    alignment: AlignmentType.CENTER,
    spacing: { before: 160, after: 240 },
  });
}

function cell(text, widthPct, opts = {}) {
  return new TableCell({
    children: [new Paragraph({
      children: [new TextRun({ text, font: FONT, size: SIZES.small, bold: !!opts.bold, color: opts.color || COLORS.TEXT })],
      spacing: { after: 0 },
    })],
    shading: opts.fill ? { type: ShadingType.CLEAR, fill: opts.fill } : undefined,
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    width: widthPct ? { size: widthPct, type: WidthType.PERCENTAGE } : undefined,
    borders: opts.borders,
  });
}

/**
 * Data rows arrive either as a bare array of cell defs or as
 * { cells, highlight } — the latter gold-borders the row's first cell, used
 * for the Risk Register's highest-priority row.
 */
function renderTable(b) {
  const rows = [
    new TableRow({
      children: b.header.map((h, i) => cell(h, b.widths[i], { fill: COLORS.NAVY, bold: true, color: COLORS.WHITE })),
      tableHeader: true,
    }),
    ...b.rows.map((row, idx) => {
      const cells = Array.isArray(row) ? row : row.cells;
      const highlight = !Array.isArray(row) && row.highlight;
      return new TableRow({
        children: cells.map((c, i) => cell(c.text, b.widths[i], {
          fill: c.fill || (idx % 2 === 1 ? COLORS.LIGHT_GRAY : COLORS.WHITE),
          color: c.color,
          bold: c.bold,
          borders: highlight && i === 0
            ? { left: { style: BorderStyle.SINGLE, size: BORDERS.accent, color: COLORS.GOLD } }
            : undefined,
        })),
      });
    }),
  ];

  const hairline = { style: BorderStyle.SINGLE, size: BORDERS.hairline, color: COLORS.BORDER };
  const inner = { style: BorderStyle.SINGLE, size: BORDERS.hairline, color: COLORS.BORDER_INNER };
  return new Table({
    rows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { top: hairline, bottom: hairline, left: hairline, right: hairline, insideHorizontal: inner, insideVertical: inner },
  });
}

function renderBlock(b) {
  switch (b.kind) {
    case "heading":   return renderHeading(b);
    case "paragraph": return renderParagraph(b);
    case "table":     return renderTable(b);
    case "image":     return renderImage(b);
    case "pageBreak": return new Paragraph({ children: [new PageBreak()] });
    default: throw new Error(`Unknown block kind: ${b.kind}`);
  }
}

// ── Main ───────────────────────────────────────────────────────────────────

const [, , inputPath, outputPath] = process.argv;
if (!inputPath || !outputPath) {
  console.error("Usage: node build_docx.mjs <input.json> <output.docx>");
  process.exit(1);
}

const { runningHeaderText, blocks } = buildModel(JSON.parse(readFileSync(inputPath, "utf8")));

const doc = new Document({
  sections: [{
    properties: { page: { size: { width: PAGE.width, height: PAGE.height }, margin: PAGE.margin } },
    headers: {
      default: new Header({
        children: [new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [new TextRun({ text: runningHeaderText, font: FONT, size: SIZES.runningHeader, color: COLORS.HEADER_GRAY })],
        })],
      }),
    },
    children: blocks.map(renderBlock),
  }],
  styles: { default: { document: { run: { font: FONT, size: SIZES.body, color: COLORS.TEXT } } } },
});

writeFileSync(outputPath, await Packer.toBuffer(doc));
console.log(`saved ${outputPath}`);
