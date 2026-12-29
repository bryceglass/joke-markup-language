# JEP — JML v0.2: documenting comedy performances

**Status:** Merged design proposal following guided review; historical examples illustrate the direction. See the separate [v0.2 pilot grammar](../spec/jml-0.2.md) for the implementable draft.  
**Tracking:** [Issue #7](https://github.com/bryceglass/joke-markup-language/issues/7) · [PR #8](https://github.com/bryceglass/joke-markup-language/pull/8)  
**Starting point:** [v0.1](../spec/jml-0.1.md)

## What we're building

JML should let people **write comedy, document how it was performed, and build tools to study it**. Researchers should be able to compare performances without ever rendering a joke or redistributing the original recording.

The guided review settled six design decisions. The proposed syntax below illustrates them; it is not yet the formal grammar.

## 1. Two kinds of JML document

| Document | Represents | Example consumer |
| --- | --- | --- |
| `routine` | Material and performance directions: as intended | Script editor, rehearsal tool, Pumpkin Theater |
| `transcript` | What happened in a particular observed performance | Annotation editor, synchronized timeline, research tool |

A routine can exist without a performance; a transcript can exist without the original script. Different takes may share an optional `material-ref` identifying a joke, bit or routine. We don't assume two takes contain identical words. A transcript has its own ID, recording source/edition, participants and observations.

**No separate analysis document type in v0.2.** JML documents semantic relationships and observable details, including subjective labels such as deadpan or callback. Analysis apps calculate patterns, distributions and hypotheses from those documents. A future analysis interchange format is an extension only if real use warrants it.

Use the existing vocabulary where possible: bit, joke, beat, line, setup, misdirect, punch, tag, callback, button, attitude and delivery. A beat is not necessarily a pause. In a routine, delivery settings are instructions. In a transcript they are descriptions; they must not inherit performance defaults or execute as stage cues. A transcript-to-script conversion is a separate, deliberate operation, not automatic playback.

Keep the published v0.1 draft and example unchanged. The eventual v0.2 routine grammar should preserve v0.1 authoring semantics wherever possible.

## 2. What a transcript can describe

Five performance dimensions, plus the conditions in which the performance happened and was captured:

| Dimension | Examples |
| --- | --- |
| Material and structure | Premise, setup, misdirection, punch, tag, callback, story arc |
| Vocal delivery | Pitch, pace, volume, inflection, emphasis, character voice |
| Physical delivery and stagecraft | Facial expression, gaze, gesture, movement, act-out, prop interaction |
| Timing and rhythm | Pauses, interruptions, overlap, spacing of payoffs |
| Audience interaction | Laughter, applause, groans, heckles, crowd work, performer response |
| Performance context | Venue, audience size if known, setting, occasion, food service/noise, amplification, production cues, date and location |
| Recording context | Exact edition, audio/video availability, microphone/camera arrangement, edits, recording quality and capture issues |

All are optional and progressively enrichable. The last two are different: an applause sign is part of the live circumstances; a later montage or augmented audience audio is part of the recording conditions. Don't infer one from the other. Props belong under physical delivery/stagecraft; don't require a separate prop inventory.

### An illustrative take

```xml
<transcript id="take-a" version="0.2" material-ref="urn:jml:example:calendar">
  <source id="media" uri="urn:jml:synthetic:calendar-a"
          title="Calendar rehearsal A (synthetic)"
          edition="fixture-a" duration-ms="6500"/>
  <participants>
    <participant id="comic" role="performer"/>
    <participant id="crowd" role="audience"/>
  </participants>
  <coverage channel="speech" status="complete" start-ms="0" end-ms="6500"/>
  <coverage channel="audience" type="laughter"
            status="complete" start-ms="0" end-ms="6500"/>
  <joke id="j1">
    <line id="l1" character="comic" start-ms="0" end-ms="3500">
      <setup id="s1" start-ms="0" end-ms="1800">I bought a calendar with no dates.</setup>
      <punch id="p1" start-ms="2350" end-ms="3500">My schedule is wide open.</punch>
    </line>
  </joke>
  <events>
    <pause character="comic" start-ms="1800" end-ms="2350"/>
    <audience-response character="crowd" type="laughter"
                       start-ms="3650" end-ms="6100"/>
  </events>
</transcript>
```

The separate events list is essential: laughter, movement and speech can happen simultaneously. It does not require a specific joke to be their cause.

### Time and text

- Use integer milliseconds relative to the beginning of the **exact cited recording edition**, not wall time or the presumed original performance. Record source identity and edition for timed material; untimed text-only transcripts remain useful when the recording is unknown. Don't automatically retrieve a source URI.
- A timed interval has a start and end, includes the start but not the end, and is positive and within known media duration. Untimed words or structural labels are valid; don't guess either boundary. A line is an utterance envelope and may include pauses. Inline timed spans must fit within a timed containing line.
- Preserve reading order separately from timeline order. A pause is a particular performer's pause, not a promise of room silence. Multiple participants can overlap. Overlap with explicitly timed spoken subspans of the same speaker may be a contradiction to review, not silently repair.
- Retain verbatim text if authorized and available. Allow `text-status="partial|omitted"` on a line, including timing-only annotations of protected or inaudible material. An omitted line contains no spoken text. No invented words; no word counts inferred from omitted/partial text.

## 3. References connect meaningful moments

A callback can link to the original joke, a more recent callback, or multiple antecedents. The annotator identifies the actual reference rather than a tool jumping automatically to the nearest or first mention. A consumer can follow the graph back to its original source and measure patterns.

Also support external references: other creative works/performances (intertextual) and presumed shared knowledge (contextual, e.g. public figures, events, places, social conventions). Preserve the subject and optional citation or external identifier; JML needn't encode the entirety of its history.

Simple shorthand (one or more space-separated target IDs):

```xml
<callback refers-to="#earlier-joke">...</callback>
```

More detailed alternative:

```xml
<callback id="late-callback">
  ...
  <reference target="#earlier-joke" type="internal" certainty="high"/>
  <reference target="#last-callback" type="internal" certainty="low"/>
  <reference target="#current-event" type="contextual" certainty="medium"/>
</callback>
```

A local subject declaration might be `<subject id="current-event" type="event" label="Local election" />`. Subjects can optionally carry a citation or URI. A directly linked external URI (including a document fragment for another performance) can also identify a target. Local targets must exist and be unambiguous; an internal callback targets earlier material, not itself. Warn on unresolved external references without automatic network access. Multiple links can be independently uncertain. No confidence value means unspecified, not certain. High/medium/low are qualitative, not calibrated probabilities. Metadata and reference children are not spoken dialogue.

Treat the shorthand as links with unspecified certainty; use detailed reference elements when per-link classification or confidence matters. Use one form per element to avoid duplicate relationships. Exact attribute names, URI/ID resolution and nesting will be formalized with #1/#6. A graph of links does not assert causal effects. For audience reactions, an optional link identifies the annotated likely referent; no automatic nearest-punch attribution.

## 4. Progressive annotation, explicit absence, and capture integrity

**Missing markup means unknown**, not zero.

An optional coverage declaration tells consumers which dimension or event type was reviewed, in which interval, and whether the review was complete, partial or unavailable. Candidate coverage channels include speech, audience, visual, vocal delivery and structure; the optional type narrows what was exhaustively labeled (e.g. laughter or callback). For example, complete coverage of audible laughter does not imply complete coverage of gestures or every other kind of audience response. No declaration means unknown; complete review concerns observable events in that specific recording, not everything that really happened off-camera.

Explicit absence is also useful, especially when a performer expects a response that never comes:

```xml
<audience-response character="crowd" type="laughter" status="absent"
                   refers-to="#payoff" start-ms="12400" end-ms="15200"/>
```

This asserts that no audible laughter was observed in that interval. A present event is the default; an absent event is not a positive event and must never be counted as laughter. Absence can be established by a reliable explicit negative observation **or** comprehensive review of the relevant event type over an observable interval. An unreliable or unavailable capture cannot establish absence.

### Capture integrity is not the performance

Record off-camera periods, camera obstruction, dropouts, interference, room noise, edits and missing sections independently from the performance itself. One channel can fail while another remains usable; the performer can continue off-camera. Do not turn those gaps into silence, stillness, lack of laughter or missed gestures.

```xml
<capture-issue id="lost-view" type="off-camera" channel="visual"
               character="comic" status="unavailable"
               start-ms="42000" end-ms="68000"/>
<capture-issue id="drop" type="audio-dropout" channel="audio"
               status="unavailable" start-ms="81000" end-ms="83500"/>
<capture-issue id="noise" type="background-noise" channel="audience"
               status="degraded" start-ms="90000" end-ms="95000"/>
<capture-issue id="edit" type="edit" channel="all"
               status="discontinuous" at-ms="120000"/>
```

- Channels: `speech`, `audience`, `visual`, `audio` (speech and audience), or `all`. Optional participant scope matters when only one performer is off-camera. Other track mappings can wait for the pilot.
- `degraded` means only qualified observations may be reliable; `unavailable` excludes the affected interval for measurements of that channel. Coverage and capture quality are independent: a fully reviewed recording can still contain unusable sections. Consumers must intersect review coverage with usable capture intervals, and report exclusions and missingness.
- A discontinuity is a point in the cited recording's timebase, not a known duration of lost live performance. Never fabricate omitted time at an edit, treat an edit as a comedic pause, or calculate a live-performance interval across that break without an explicit alignment from independent evidence.
- Flag contradictory observations, e.g. an unqualified gesture during unavailable visual capture of that performer, or an absence assertion during an audio dropout. Keep uncertain/degraded observations available for review without treating them as reliable negative evidence.
- Timeline viewers should show capture issues and coverage as separate, visible tracks; metric tools should expose excluded windows, not hide them.

## 5. Attribution, uncertainty and permissions

Keep author, performer, source/recording publisher and annotator distinct. Allow multiple contributors, unknown or disputed authorship and credits at routine, bit or joke scope. Citation records where a claim or source came from; permission records what reuse is authorized or claimed. Neither credit nor a source URL grants permission.

Annotators may record whether a label is manual or machine-suggested, who or what supplied it, and optional certainty/review status. Semantic labels are sometimes subjective even when a timestamp is measurable. An independent application can compare annotations or produce hypotheses; no separate analytical layer is required. Avoid requiring provenance boilerplate on every word; a document-level default with optional local override is a candidate. Machine proposals awaiting review must not masquerade as confirmed observations. For example, a pending link can carry `review-status="suggested"`; accepted or human-created observations can be marked reviewed. Pending suggestions are excluded from confirmed-only results by default. Existing v0.1 `attitude/@confidence` means performer confidence; annotation certainty is a different concept.

### Purpose-specific rights

Distinguish the annotator's purpose from permissions applying to the intended action: study, publish aggregate results, redistribute text or media, adapt, synthesize a new performance, or perform publicly. Rights may apply to specific material, the recording, or the contributed annotation separately. A research purpose is not permission to perform or republish.

```xml
<usage intent="research">
  <permission action="analyze" status="unknown"/>
  <permission action="publish-aggregates" status="unknown"/>
  <permission action="redistribute" status="not-granted"/>
  <permission action="public-performance" status="unknown"/>
</usage>
```

A granted permission requires supporting license/rights-holder evidence plus applicable scope (material/recording/annotation, action, conditions and dates when relevant). Other legal bases may be documented separately, not represented as an unverified grant. Missing/unknown is not granted; not-granted is not a legal determination that every use is prohibited. JML records assertions, not automatic copyright determinations. A consumer may warn or decline to execute actions without suitable verification; JML is not DRM or a substitute for legal review. Coordinate credit, citations and permission vocabulary with #5/#6.

Annotation-only documents and published aggregate visualizations can often avoid reproducing words or recordings. Public fixtures use original material and invented timestamps; actual performance studies require appropriate rights review.

## Candidate vocabulary at a glance

| New or extended item | Why it exists |
| --- | --- |
| `transcript`, `source`, `material-ref`, `participant` | Identify observed take, edition, optional material and people |
| `performance-context`, `recording-context` | Describe setting and capture conditions without inventing unknown details |
| `start-ms/end-ms`, `events`, observed `pause`, `audience-response`, `action` | Retain independent, possibly overlapping timed observations; action types include gesture, expression, movement, look, prop interaction |
| `coverage`, `capture-issue`, `status="absent"` | Distinguish review coverage, recording limitations and explicit absence |
| `refers-to`, `reference`, `subject`, `certainty` | Preserve internal/intertextual/contextual relationships and per-link uncertainty |
| `text-status`, optional observation method/reviewer/review state | Preserve partial/no text, proposed vs reviewed observations |
| `credit`, citation, `usage`, `permission` | Distinguish roles, evidence, intended use and declared permissions |

This is intentionally not a normative element/attribute table. Formal grammar, namespace and extension policy, exact placement of metadata, source identity/credit/permissions and uncertainty semantics remain implementation-stage design work.

## 6. Build something useful, then improve it by using it

| Milestone | Work and exit criteria |
| --- | --- |
| 1 — Usable language | Publish a v0.2 draft, implement parser, schema/semantic validation and a portable AST preserving script vs transcript semantics. Test original one-liner, narrative callbacks and dialogue (Rosetta Stone), unknown/absent data and overlapping/capture-limited tracks. Preserve v0.1 scripts. Don't wait for a perfect spec. |
| 2 — Machine-assisted annotation | Bring a short original or authorized recording into a small editor/CLI, synchronize media and timeline, suggest transcript/timing/event/structural/reference markup, let the human accept/reject/edit suggestions, preserve provenance, coverage and capture limitations. Review full recording when available to suggest long-range themes and retrospectively link callbacks; don't auto-assert causality. Check evidence and timestamp accuracy, not just numerical precision. Export validated JML and iterate the language based on real annotation friction. |
| 3 — Performance exploration | Build comparative timelines, payoff-aligned views, distributions, reference graphs and reproducible metrics in independent consuming tools. Show evidence, sample size, context, method and coverage/capture limitations. Broader AI assistance, performance studies and interoperability follow real pilot needs. No artist-wide claims from single recordings and no universal humor score. |

Repeat **specify → annotate → visualize → refine**. Machine assistance in milestone 2 is part of the design, not deferred until the analysis tool. Use existing playback/workflow where possible and keep JML model/provider-neutral; human annotators make final determinations. A suggestion can point backward from a future callback to an earlier theme seen only in hindsight. It need not invent a new core analytical document.

### What the language enables, not what it computes

Applications can calculate pause duration; audible-laughter coverage and onset; speech/laughter overlap; callback depth and density; performer-relative pitch or gesture distributions once reliable methods exist. A callback link belongs in the ML; a frequency statistic doesn't. See [example consumer checks](examples/transcript-analysis/consumer-checks.md) for simple hand-calculated tests; these are not language syntax or empirical findings.

A future comparative Carlin/Pryor/Murphy study should use multiple authorized sources, selection criteria, consistent review protocol, context and recording-quality checks, and comparative scope. Laughter and other responses are not direct scores of artistic quality.

### Validation and compatibility checklist

- Keep existing v0.1 script examples and authoring rules untouched; test that transcript observations cannot compile as instructions.
- Accept minimal, untimed, partially annotated and timing-only transcripts; accept overlapping independent events and optional context/rights.
- Validate unique IDs, local references, participants, interval bounds, inner-span bounds, coverage type/scope and contradictory observations. Verify source/edition when resolving time. Unknown/missing ≠ absent; complete reviewed capture does not make a damaged interval observable. No calculated values from unavailable data.
- Test possible multiple references, uncertain links and external reference identifiers with no automatic fetching; forbid self-reference for internal callback links.
- Test manual and machine-suggested annotations and distinguish confirmed from pending. Test unknown rights never silently become granted.
- Review all three Rosetta Stone styles in [original synthetic fixtures](examples/transcript-analysis/README.md), then use real original/authorized recordings before finalizing rules.

## Scope and follow-up

One language, two linked document types. We considered a mode attribute and a separate analysis profile; neither is needed for v0.2, given the clear boundary between writing and observing, and between markup and consumer analysis.

Coordinate with #1 (grammar), #2 (timing), #3 (parser/validator), #4 (AST/adapters), #5 (governance) and #6 (attribution/rights). This revised JEP records the guided review; it is not a ratified schema. Keep the core specification small and approachable. Adopt exact syntax only when the working tools and examples confirm it.
