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
- [ ] Parser and validator
- [ ] Renderer-neutral event compiler
- [ ] Speech and emotion adapters

## Milestone 3: Consumers
- [ ] Optional Pumpkin Theater integration
- [ ] Rehearsal takes and performance comparisons


## Proposed v0.2 path (guided review complete; draft pending merge)

See [JEP — documenting comedy performances](../proposals/transcript-analysis-v02.md) and [Issue #7](https://github.com/bryceglass/joke-markup-language/issues/7). Two document types: routine and transcript. Analytical tools consume JML; no analysis root in v0.2.

### 1. Usable language
- [x] Review the conceptual direction, including performance/recording context, references, coverage/absence, capture integrity, credit and purpose-specific permissions.
- [ ] Draft grammar, schema and migration/compatibility (#1, #2); preserve v0.1.
- [ ] Implement parser, validator and portable AST (#3, #4); preserve overlap, unknowns and separate script instructions from transcript observations.
- [ ] Original Rosetta Stone examples and corresponding valid/invalid tests; coordinate attribution, rights and licensing (#5, #6).

### 2. Machine-assisted annotation
- [ ] Build a small media-synchronized editor/CLI with suggested speech, timings, events, structural labels and references; human accepts, corrects or rejects suggestions.
- [ ] Use whole-performance context to suggest earlier themes and later callbacks, with independent link certainty; track machine suggestion vs human review.
- [ ] Surface capture-integrity and coverage tracks, partial/omitted speech, negative observations and unresolved rights; test with original or authorized recordings.
- [ ] Improve the evolving specification by using it; prioritize practical usability before freezing the grammar.

### 3. Performance exploration
- [ ] Independent comparative timeline, payoff-aligned views, reference graphs and measures; show methods, evidence, comparable scope, missingness and capture limitations.
- [ ] Broader AI assistance and multi-artist studies on appropriately authorized sources; optional Pumpkin Theater study/performance workflows with purpose-specific rights checks.

Repeat: **specify → annotate → visualize → refine**.
