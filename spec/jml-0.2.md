# JML v0.2 — Working draft (pilot 1)

**Status:** Implementable but provisional. [v0.1](jml-0.1.md) remains unchanged. The [design proposal](../proposals/transcript-analysis-v02.md) explains why we chose this direction. This draft, [schema](../schema/jml-0.2.xsd) and [validator](../tools/validate.py) describe the first testable subset; they are not a release or a settled standard.

## Two documents, one language

A routine describes what to perform. A transcript describes what was observed. They can stand alone or share an absolute `material-ref` identifier. A transcript is never a set of playback instructions.

```xml
<routine id="calendar" version="0.2">
  <line character="comic">
    <setup>I bought a calendar with no dates.</setup>
    <pause ms="800"/>
    <punch>My schedule is wide open.</punch>
  </line>
</routine>
```

```xml
<transcript id="take-a" version="0.2">
  <source id="media" uri="urn:jml:synthetic:calendar-a"
          edition="fixture-a" duration-ms="6500"/>
  <participants>
    <participant id="comic" role="performer"/>
    <participant id="crowd" role="audience"/>
  </participants>
  <line character="comic" start-ms="0" end-ms="3500">
    <setup start-ms="0" end-ms="1800">I bought a calendar with no dates.</setup>
    <punch id="payoff" start-ms="2350" end-ms="3500">My schedule is wide open.</punch>
  </line>
  <events>
    <pause character="comic" start-ms="1800" end-ms="2350"/>
    <audience-response character="crowd" type="laughter" refers-to="#payoff"
                       start-ms="3650" end-ms="6100"/>
  </events>
</transcript>
```

The example text is original and the observations are synthetic. No recording exists for the source URN.

## 1. Common syntax

- XML 1.0, UTF-8 recommended, unqualified element names for this pilot. Root `id` and `version="0.2"` are required. DTDs/entities and foreign extensions are not supported; a permanent namespace policy is deferred.
- IDs are document-wide unique XML IDs. Local references use `#id`; source/material/external identifiers are absolute URIs (including URNs), never automatically fetched. Relative file paths are not identifiers.
- Authors may omit any structural wrappers. Reading order is document order, not necessarily the timeline. Metadata and empty cues are never spoken. Only `line` and its inline semantic/delivery wrappers contain spoken text; preserve text and tails around child tags.
- Optional root metadata (`participants`, `references`, `citation`, `credit`, `usage`) can be placed in any order with material; all singular blocks (except individual credits/citations/coverage records) appear at most once. The parser must resolve references across the whole document.
- Use strict XML/schema validation for this pilot: unknown elements/attributes and illegal nesting are errors, not silently discarded. The XSD lists exact legal attributes and datatypes.

| Parent | Material children (plus optional references/credits where allowed) |
| --- | --- |
| routine or transcript | scene, bit, joke, beat, line |
| scene | bit, joke, beat, line |
| bit | joke, beat, line |
| joke | beat, line |
| beat | line |
| line | text, semantic spans, attitude, delivery |
| Semantic span | text, attitude, delivery |
| attitude or delivery | text, semantic spans, attitude, delivery |

Semantic spans: `premise`, `setup`, `misdirect`, `punch`, `tag`, `topper`, `callback`, `button`. Do not nest one semantic span inside another, even through a delivery wrapper. A **beat** is a meaningful unit; it is not a timed pause. `bit` may have premise/arc attributes; `joke` may have form/intent/target; beat and spans may carry intent. IDs are optional except root and named declarations.

A `line` requires `character`. Transcript participants must be explicitly declared; a lightweight routine may use implicit character names when no participants block exists. If a routine declares participants, all its character references must resolve. No character profiles or particular renderer are required.

## 2. Script timing and delivery

In a routine, `pause ms="800"` is an instruction. It can occur inline, in a span or between lines. Stage cues (`react`, `emote`, `sfx`, `look`, `hold`) sit outside spoken text; cue anchors use `after="payoff.end"` or `.start` and optional nonnegative millisecond delay (`400ms`). The validator checks anchor targets and explicit dependency cycles, not a complete compiled timeline. `sfx` uses an `asset` attribute separate from its optional document ID.

Preserve the v0.1 default sequential speech and property-wise inheritance intent. Exact character defaults, cue/parallel scheduling, measured utterance lengths and transitive timing semantics remain #2 work; no full scheduler is claimed. `attitude` and `delivery` retain v0.1 properties; descriptive values are open during the pilot, while attitude ire/energy/confidence must lie in [0,1]. Renderer capability is independent of language validity.

No observed event timestamps are accepted in a routine. No executable cue tags or `pause/@ms` are accepted in a transcript.

## 3. Transcript observations

A transcript may contain untimed material or annotations without words. Timed observations need one `source` with required ID, URI and edition; duration is optional. Time is always integer milliseconds, zero-based in that exact source edition. Intervals are half-open, positive, and within known duration; both start and end are required together. A capture edit is a point (`at-ms`). Timed children must fit any timed ancestors. Untimed parents need not acquire invented timestamps.

- Material and speech: same structure as routines; optional timestamps, `text-status="partial|omitted|complete"` on lines. Omitted lines may contain empty structural annotations but no text; don't derive word counts from partial/omitted text. Unmarked text is a supplied transcription, not proof of completeness.
- Vocal delivery: inline attitude/delivery describes, not directs; no inheritance of performance defaults. A line interval is an utterance envelope, not proof every instant contains voiced speech.
- Physical delivery/stagecraft: `events/action` with character, type and interval, optional description (e.g. gesture, expression, look, movement, act-out, prop-interaction).
- Timing: `events/pause` with character and interval. It is that person's pause, not necessarily room silence. Speech/event tracks may overlap, including simultaneous speakers.
- Audience interaction: `events/audience-response` with character, type, interval, optional reference (e.g. laughter, applause, heckle, groan); speech by an audience member may also appear in a line.
- `performance-context` describes venue, audience, amplification, conditions and production cues; `recording-context` describes capture format, equipment, edits and production notes. Use open descriptive fields, not an exhaustive taxonomy. Formats: audio, video (visual only), audio-video, text, unknown.

## 4. Linking material and context

Write `refers-to="#first #second"` for local internal links with unspecified certainty. For per-link detail, use child references instead:

```xml
<callback id="cb">A little detour, again.
  <reference target="#phrase" type="internal" certainty="high"/>
  <reference target="#tag1" type="internal" certainty="low" review-status="suggested"/>
</callback>
```

An internal link targets distinct local material, and a callback links to earlier material in reading order (and earlier start if both timestamps exist). No automatic nearest or original antecedent. Contextual/intertextual links target a declared `references/subject` (ID, type, label; optional URI/citation) or an external absolute URI. External links are preserved and warned on, not resolved over the network. Don't use both shorthand and detailed forms on one element. Link certainty is qualitative and independent; it isn't performer confidence or a calibrated probability.

## 5. Absence, coverage and capture

Missing annotations mean unknown. `coverage` requires a channel, interval and `complete|partial|unavailable` status; optional type and character narrow scope. Channels: speech, audience, visual, vocal-delivery, structure, timing. Types are open labels; e.g. type="laughter" does not imply review of applause. Complete means exhaustively reviewed for the stated scope, not an assertion that every part was observable.

`audience-response` and `action` default to present; explicitly mark `status="absent"` to claim a specific observable event did not occur in the stated interval. A negative event is not a positive count. A reliable explicit observation need not imply overall coverage.

`events/capture-issue` requires a type, channel and status. Degraded/unavailable intervals have start/end; discontinuous edits have only at-ms. Channels: speech (including any participant's speech), audience (response track), visual, audio (speech + audience), all; optional character narrows scope. An audio-only source cannot establish physical observations. A visual-only source cannot establish acoustic observations. An edit supplies no duration of missing live time.

Consumers must separate coverage from capture: intersect reviewed intervals with usable capture, handle type/participant scope, exclude unreliable evidence, disclose missingness. No inference of absence from degraded/unavailable intervals. Validator rejects conflicting confirmed positive/negative events and negatives overlapping recorded impairment; captures that impair a timed line envelope warn (an envelope can include a gap). Pending conflicting suggestions warn and are not confirmed evidence. Degraded positives warn; crossing an edit warns. No metric calculation is part of the language or validation.

## 6. Credit, provenance and rights

Optional `method`, `annotator`, `review-status="suggested|reviewed|unreviewed"` and `certainty="low|medium|high"` annotate observations or detailed links. Document-level values act as defaults for transcript annotations; local values override except that a suggested ancestor keeps its descendants pending. Missing review status is unspecified, not reviewed. Never include pending suggestions in confirmed-only results. Suggested claims of capture impairment are not confirmed exclusions either; surface the uncertainty.

Use `credit` for author, performer, publisher, annotator, other; name is required for known credit, status may be unknown/disputed. Multiple credit records are allowed; optional target (#id) or nesting scopes a credit. `citation` separately identifies evidence (ID, URI/title/edition/locator/description). Credit citation may reference a local citation record.

`usage/@intent` describes purpose; `permission` records an action and status (granted, unknown, not-granted). Scope is material, recording or annotation, optionally narrowed by local target. Actions include analyze, publish-aggregates, redistribute, redistribute-text, redistribute-media, adapt, synthesize, public-performance. A grant needs explicit scope and nonempty evidence; optional conditions and validity dates are descriptive for now. Missing, unknown, and conflicting rights are never automatic authorization. The validator checks record shape, not legal validity or evidence authenticity.

## 7. Compatibility, validation and next work

Run locally (Python and lxml are only a draft validation harness; they do not constrain the eventual JS/TS parser):

```sh
python -m pip install -r requirements-dev.txt
python tools/validate.py proposals/examples/transcript-analysis/*.jml
python -m unittest discover -s tests -v
```

Validation has three layers: XML, XSD, semantic checks. Errors reject a document; warnings preserve questionable evidence for review. JSON diagnostics via `--json` include code, severity, line and message. The validator is deliberately offline and is not a rights engine, renderer, timeline compiler, or measure calculator.

v0.1 is **not** retroactively schema-invalid. It simply has no final schema and is not checked under 0.2. To migrate, explicitly change version, declare participants if desired, and separate SFX asset from ID where necessary. See the [migrated Smart Porch](../examples/v0.2/smart-porch.jml) and the unchanged [v0.1 original](../examples/smart-porch.jml). More old scripts must be tried before compatibility can be guaranteed.

Remaining work: portable lossless AST and text extraction (#3/#4), complete routine timing and inheritance (#2), permanent namespace/extensions (#1), rights/governance (#5/#6), richer coverage consistency and validation of overlapping evidence, and annotation of real original/authorized recordings (#7). In particular, a valid document can still have incomplete, disputed or inaccurate annotations. Try real use before freezing this schema.
