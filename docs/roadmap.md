# Roadmap

## Milestone 0: Foundation
- [x] Independent public repository
- [x] Experimental language draft
- [x] Design principles, prior art, and sample
- [ ] Formal grammar and namespace policy
- [ ] Confirm documentation and code licensing

## Milestone 1: Specification
- [ ] Schema and semantic validation
- [ ] Formalize inheritance, timing, IDs and references
- [ ] Valid/invalid conformance fixtures

## Milestone 2: Tools
- [ ] Parser and validator (first draft implementations exist; integration/further conformance pending)
- [ ] Renderer-neutral event compiler
- [ ] Speech and emotion adapters

## Milestone 3: Consumers
- [ ] Optional Pumpkin Theater integration
- [ ] Rehearsal takes and performance comparisons


## v0.2 path (guided design proposal merged; pilot grammar drafted)

See [JEP — documenting comedy performances](../proposals/transcript-analysis-v02.md) and [Issue #7](https://github.com/bryceglass/joke-markup-language/issues/7). Two document types: routine and transcript. Analytical tools consume JML; no analysis root in v0.2.

### 1. Usable language
- [x] Review the conceptual direction, including performance/recording context, references, coverage/absence, capture integrity, credit and purpose-specific permissions.
- [x] First provisional [grammar and schema](../spec/jml-0.2.md), migrated Smart Porch example, and explicit validation boundary; preserve v0.1.
- [ ] Refine grammar and namespace policy from pilot use; complete timing/inheritance and migration coverage (#1, #2).
- [x] First offline XSD + semantic validation harness and regression tests.
- [x] Browser-first XML parser, logical XML round-trip and portable JSON AST; pure transcript projection preserves mixed content, overlap, unknowns and independent tracks (#3, #4).
- [ ] Native browser integration verification, source spans/Node backend as needed; full renderer-neutral routine compiler and scheduling (#2, #4).
- [x] Validate original synthetic Rosetta Stone examples and add valid/invalid fixtures.
- [ ] Refine attribution, rights, licensing and governance (#5, #6).

### 2. Machine-assisted annotation
- [x] Implement first read-only [transcript workbench preview](../apps/annotator/README.md) consuming shared model, with timeline, synchronized transcript, inspector and optional local media. Automated browser integration verification still pending.
- [ ] Verify the synchronized transcript in a native browser.
- [x] Add optional visible YouTube playback, edition confirmation and source-only JML download (#12).
- [x] Manually verify YouTube playback, random seeking, sync and dual time display (#12).
- [ ] Verify pause, source switching and blocked embed recovery (#12).
- [x] Implement manual speech, audience responses, edit points, undo/redo and JML download (#16).
- [ ] Verify authoring and round trips on authorized material in a native browser (#16).
- [ ] Integrate full validation feedback in the workbench.
- [ ] Add suggestions for speech, timings, events, structural labels and references; human accepts, corrects or rejects suggestions.
- [ ] Use whole-performance context to suggest earlier themes and later callbacks, with independent link certainty; track machine suggestion vs human review.
- [ ] Surface capture-integrity and coverage tracks, partial/omitted speech, negative observations and unresolved rights; test with original or authorized recordings.
- [ ] Improve the evolving specification by using it; prioritize practical usability before freezing the grammar.

### 3. Performance exploration
- [ ] Independent comparative timeline, payoff-aligned views, reference graphs and measures; show methods, evidence, comparable scope, missingness and capture limitations.
- [ ] Broader AI assistance and multi-artist studies on appropriately authorized sources; optional Pumpkin Theater study/performance workflows with purpose-specific rights checks.

Academic collaboration: [Issue #9](https://github.com/bryceglass/joke-markup-language/issues/9) (BGSU classroom pilot exploration) remains non-blocking.

Repeat: **specify → annotate → visualize → refine**.
