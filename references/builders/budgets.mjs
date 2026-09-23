/**
 * PlanRight length budgets.
 *
 * The master prompt has always said "bullets over prose", but nothing enforced
 * a length, so bullets drifted into paragraphs: the pre-budget reference output
 * ran 10,357 words across 31 pages, with single fields (Plan B, sequencing
 * logic, the closing) exceeding 250 words each.
 *
 * These budgets are the machine-checkable half of that rule. The same numbers
 * appear in references/master-prompt.md's LENGTH BUDGETS section and as
 * `maxLength` hints in schema/docx-input.schema.json; if you change one, change
 * all three.
 *
 * checkBudgets() throws a single error listing every offender at once, so the
 * caller gets one actionable report rather than discovering violations one
 * rebuild at a time.
 */

/** Word budgets, in words. Keyed by a readable path for the error report. */
export const BUDGETS = {
  "preface.intro": 60,
  "preface.howToRead[].text": 25,
  "preface.willWont[].text": 25,

  "realityCheck.framingParagraph": 50,
  "realityCheck.evidence[].text": 25,
  "realityCheck.winningParagraph": 70,

  "gapAnalysis.intro": 35,
  "gapAnalysis.rows[].assessment": 20,
  "gapAnalysis.briefings[].blunt": 30,
  "gapAnalysis.briefings[].closingSteps[]": 20,
  "gapAnalysis.briefings[].fallback": 25,
  "gapAnalysis.overallVerdict": 60,

  "researchBrief.intro": 35,
  "researchBrief.summaryRows[].detail": 20,
  "researchBrief.sections[].bullets[]": 25,

  "roadmap.milestoneRows[].objective": 18,
  "roadmap.milestoneRows[].keyActivities": 22,
  "roadmap.milestoneRows[].checkpoint": 20,
  "roadmap.phases[].objective": 30,
  "roadmap.phases[].dailySchedule.note": 25,
  "roadmap.phases[].dailySchedule.rows[].cover": 22,
  "roadmap.phases[].dailySchedule.rows[].output": 16,
  "roadmap.phases[].weekly": 30,
  "roadmap.phases[].checkpoints[]": 18,
  "roadmap.phases[].correction[]": 20,
  "roadmap.sequencingLogic[]": 25,

  "risk.rows[].risk": 22,
  "risk.rows[].warningSign": 25,
  "risk.rows[].mitigation": 30,
  "risk.priorityNote": 30,
  "risk.planB.framing": 35,
  "risk.planB.points[]": 25,

  "accountability.checkInCadence[].text": 25,
  "accountability.metricsPerPhase[].text": 25,
  "accountability.trackingStructure[].text": 25,
  "accountability.checkInActions[].text": 25,

  "closing": 120,

  "glance.verdictLine": 30,
  "glance.phases[].detail": 18,
  "glance.topRisks[].detail": 30,
  "glance.thisWeek": 30,
};

/** Maximum item counts, where an unbounded list is itself a verbosity leak. */
export const MAX_ITEMS = {
  "realityCheck.evidence": 7,
  "researchBrief.sections[].bullets": 5,
  "roadmap.phases[].checkpoints": 5,
  "roadmap.phases[].correction": 3,
  "roadmap.phases[].dailySchedule.rows": 16,
  "roadmap.sequencingLogic": 5,
  "risk.planB.points": 5,
};

export function wordCount(text) {
  if (typeof text !== "string") return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Resolves a budget path against the input object, yielding {label, value}
 * for every element the path reaches. "[]" walks an array; a trailing "[]"
 * means the array's items are themselves the strings being measured.
 */
function* resolve(obj, path, prefix = "") {
  const dot = path.indexOf(".");
  const bracket = path.indexOf("[]");

  // Next segment is an array hop before any further dotted access.
  if (bracket !== -1 && (dot === -1 || bracket < dot)) {
    const key = path.slice(0, bracket);
    const rest = path.slice(bracket + 2).replace(/^\./, "");
    const arr = key ? obj?.[key] : obj;
    if (!Array.isArray(arr)) return;
    for (let i = 0; i < arr.length; i++) {
      const label = `${prefix}${key}[${i}]`;
      if (!rest) yield { label, value: arr[i] };
      else yield* resolve(arr[i], rest, `${label}.`);
    }
    return;
  }

  if (dot !== -1) {
    const key = path.slice(0, dot);
    const next = obj?.[key];
    if (next === undefined || next === null) return;
    yield* resolve(next, path.slice(dot + 1), `${prefix}${key}.`);
    return;
  }

  const value = obj?.[path];
  if (value !== undefined && value !== null) yield { label: `${prefix}${path}`, value };
}

/**
 * Checks every budget and throws once with the complete list of violations.
 * Called by doc_model.buildModel(), so both renderers enforce identically.
 */
export function checkBudgets(d) {
  const violations = [];

  for (const [path, limit] of Object.entries(BUDGETS)) {
    for (const { label, value } of resolve(d, path)) {
      const words = wordCount(value);
      if (words > limit) {
        violations.push(`  ${label}: ${words} words, budget is ${limit}. "${String(value).slice(0, 70)}..."`);
      }
    }
  }

  for (const [path, limit] of Object.entries(MAX_ITEMS)) {
    for (const { label, value } of resolve(d, path)) {
      if (Array.isArray(value) && value.length > limit) {
        violations.push(`  ${label}: ${value.length} items, maximum is ${limit}.`);
      }
    }
  }

  if (violations.length) {
    throw new Error(
      `Content exceeds the PlanRight length budgets in ${violations.length} place(s). ` +
      `Trim these fields and rebuild. Budgets are listed in master-prompt.md's LENGTH BUDGETS ` +
      `section and enforced by references/builders/budgets.mjs.\n\n${violations.join("\n")}\n`
    );
  }
}
