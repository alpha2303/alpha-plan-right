# Contributing to PlanRight

PlanRight improves with real-world testing across different ambitions, industries, career stages, and timelines. Here is how to help.

---

## Ways to Contribute

### Report a Gap or Failure
If you ran the prompt and it produced something missing, incorrect, or significantly weaker than expected, open a GitHub Issue with:
- The type of ambition (career pivot, promotion, founder path, credential, etc.) and rough timeline — you do not need to share your resume
- What you expected the roadmap to produce
- What it actually produced
- The specific phase or section where the output fell short

Be specific. "The reality check was too soft" is less useful than "the reality check accepted a 6-month timeline to Staff Engineer with 1 year of experience without pushing back."

### Suggest a New Section
If you think the roadmap is missing a meaningful planning area, open a pull request that adds it to `references/master-prompt.md`. Your addition should follow the same structure as existing phases: a clear instruction block, specific formatting requirements, and a visual element if applicable.

### Share Test Results
If you tested PlanRight across multiple ambition types, share what you observed in the Discussions tab. Where is the reality check too generous? Where is the roadmap too generic to act on?

---

## What Not to Submit

- Do not submit changes that soften the reality check in exchange for a friendlier tone. The entire point of this tool is to refuse to flatter unrealistic plans.
- Do not submit changes that remove or weaken the clarification gate (Phase 0). Planning must never proceed on unresolved ambiguity.
- Do not submit additions that are not grounded in a real observed gap. The prompt should only grow when a concrete failure case justifies it.
- Do not submit ambition-specific customizations as changes to the main prompt. If you have built a variant for a specific domain (e.g. only for founders, or only for career pivots), share it in Discussions rather than as a PR against the main file.

---

## Pull Request Guidelines

- Keep the change focused. One phase addition or modification per PR.
- Explain the failure case that motivated the change.
- If you change `references/master-prompt.md`'s VISUALS REQUIREMENTS, LENGTH BUDGETS, or DOCUMENT REQUIREMENTS sections, or `SKILL.md`'s Step 4/5, also update the corresponding schema in `references/builders/schema/`, the matching fixture in `references/builders/fixtures/`, and run `node references/builders/validate.mjs` before submitting — the prompt describes the same contract that `references/builders/` implements, and they must not drift apart.
- Know which file owns what before editing `references/builders/`. `doc_model.mjs` owns page order and section content; `style.mjs` owns the navy/gold tokens and column widths; `budgets.mjs` owns the word limits; the `build_*.mjs` renderers only draw the blocks the model hands them. A change that belongs in the model must not be made in one renderer, or the output formats diverge.
- A word budget exists in three places: `budgets.mjs` (enforced), the master prompt's LENGTH BUDGETS section (what the agent reads), and the schema's `maxLength` and `description` (a coarse backstop). Change all three together.
- Test your change against at least one real resume/ambition/timeline combination before submitting.
