# JEP — JML v0.2: transcripts and performance analysis

**Status:** Draft for discussion, not a ratified language change  
**Tracking:** [Issue #7](https://github.com/bryceglass/joke-markup-language/issues/7)  
**Baseline:** [v0.1 experimental draft](../spec/jml-0.1.md)

## 1. Problem and goal

JML v0.1 already represents a bit, joke, setup, punch, delivery, pause and reactive cues. Its timing and inheritance rules assume someone will perform the directions. To study an existing recording, we need to describe what occurred rather than tell a renderer what to do. Comedy scholars, working comedians, educators and independent analysis tools should be able to use JML without ever synthesizing a voice.

Proposed mission: **An open markup language for authoring, documenting, and analyzing comedic performances.**

Questions a consumer should be able to ask:

- How long does a performer wait before a payoff? How much of a set is spoken?
- When does audible laughter begin and end relative to speech? Does the performer speak over it?
- How are callbacks, tags, act-outs, changes of character and changes of delivery distributed?
- How do different takes of the same material differ? How do selected samples of different artists differ?

Non-goals for this revision: automate transcription or detect every joke; define a universal humor score; recreate a comedian's voice or performance; specify a media ingestion service, animation system, dashboard, copyright determination, or comprehensive phonetic annotation language.

## 2. One language, three document types

| Document | Meaning | Canonical consumer |
| --- | --- | --- |
| `routine` | Material and directions (as intended) | Writer, teleprompter, TTS, performance renderer |
| `transcript` | One observed take, against one particular recording (as performed) | Transcript editor, media-aligned timeline, event extractor |
| `analysis` | Independent interpretations, relationships and derived measures tied to transcript evidence (as interpreted) | Research notebook, comparative visualization, reviewer |

Keep the existing no-namespace `routine version="0.1"` examples unchanged for now. A proposed `version="0.2"` transcript or analysis document has its own root, rather than adding a mode to each nested element. The eventual v0.2 routine grammar should preserve v0.1 authoring where possible, but is not defined by this proposal. Existing routine markup retains its meanings, including `pause/@ms`, `react/@after`, and performance inheritance. All three share the vocabulary for comedy structure (e.g. bit, joke, beat, line, setup, misdirect, punch, tag, callback, button). A **beat is not necessarily a pause**. A transcript's structural labels are human/machine classifications, not objective proof of the author's intention; alternate classifications may appear in analysis.

A transcript is never an executable script. Transcript timing is measured/annotated position, not a scheduling instruction. An inspector may seek to it in a recording; a performance renderer must not silently execute it, apply script defaults, fill gaps, or convert observations to instructions. Any transcript-to-routine conversion is explicit and potentially lossy.

### Entity model

- **Material:** a joke, bit or routine with persistent identity when known. Optional `material-ref` can relate a transcript, bit or joke to an authored work or another shared catalog ID; it does not assert ownership or verbatim equality.
- **Performance / take:** one instance of material being delivered, with its own transcript ID, participants and context. Two takes can refer to one material ID; unrelated works need not be linked.
- **Source:** the exact recording/edition against which coordinates are expressed. An edited special, later upload and original stage recording are not interchangeable clocks. For a later multi-camera/multi-edition extension, align each source explicitly rather than guessing offsets.
- **Participant:** a performer, audience actor/group or other speaker who can be addressed on a given take; persona/character naming and real-world identity are distinct. A performer is not necessarily the author.
- **Observation:** a transcript line, time span, event or coverage statement tied to a take/source.
- **Analysis:** versioned, attributed annotations or derived measures referencing one or more takes; separate documents allow analysts to disagree without overwriting evidence.

Issue #6 must settle the reusable attribution/credit model: authors, adapters, performers, venue/date (if known), citation, exact recording edition, license and permitted use. Source citation is required for a timed take, authorship is optional/unknown, and neither credit nor a URI grants permission. The format need not embed media or full text. Use stable source identifiers/edition metadata and immutable revisions or fingerprints for reproducible research; don't publish copyrighted performance text, audio or video in public fixtures without authorization.

## 3. Candidate transcript syntax

The examples in [transcript-analysis fixtures](examples/transcript-analysis/README.md) are hypothetical, original test data, not reports of recordings or schema-valid release examples.

```xml
<transcript id="take-a" version="0.2" material-ref="urn:jml:example:calendar">
  <source id="media" uri="urn:jml:synthetic:calendar-a"
          title="Calendar rehearsal A (synthetic)" edition="fixture-a"
          duration-ms="6500"/>
  <participants>
    <participant id="comic" role="performer" name="Example comic"/>
    <participant id="crowd" role="audience"/>
  </participants>
  <coverage id="speech-review" channel="speech" status="complete"
            start-ms="0" end-ms="6500" method="synthetic"/>
  <coverage id="audience-review" channel="audience" status="complete"
            start-ms="0" end-ms="6500" method="synthetic"/>
  <joke id="j1">
    <line id="l1" character="comic" start-ms="0" end-ms="3500" method="synthetic">
      <setup id="s1" start-ms="0" end-ms="1800">I bought a calendar with no dates.</setup>
      <punch id="p1" start-ms="2350" end-ms="3500">My schedule is wide open.</punch>
    </line>
  </joke>
  <events>
    <pause id="gap" character="comic" start-ms="1800" end-ms="2350" method="synthetic"/>
    <audience-response id="laugh" character="crowd" type="laughter"
                       start-ms="3650" end-ms="6100" method="synthetic"/>
  </events>
</transcript>
```

### Minimum vocabulary and consumer contract

| Element / attributes | Author/editor purpose | Consumer behavior |
| --- | --- | --- |
| `transcript/@id, @version, @material-ref?` | Identify observed take and optional work | Distinguish from executable routine; join material where explicitly linked |
| `source/@id, @uri, @title, @edition?, @duration-ms?` | Identify exact recording (remote/local URI or opaque stable identifier); title/edition distinguish versions | Resolve timeline origin without fetching media automatically; source duration, if known, constrains intervals |
| `participants/participant/@id, @role, @name?` | Declare local identities without forcing personal names; roles performer/audience/other | Resolve existing character references; separate speaker tracks |
| `coverage/@id, @channel, @status, @start-ms, @end-ms, @method` | Declare which interval has actually been reviewed and for what channel | Distinguish reviewed absence from unknown; restrict metrics to applicable coverage |
| `scene, bit, joke, beat, line` | Optional groupings of observed utterances; transcript may consist of lines only | Preserve structural tree and text order; do not require setup/punch pairs |
| `line/@id, @character, @start-ms?, @end-ms?, @method, @text-status?` | Address observed speech; mark redaction/partial transcription | Preserve mixed content; default text-status verbatim, or partial/omitted; omitted line contains no speech text |
| `setup, misdirect, punch, tag, callback, button` | Reuse semantic speech spans; `id` optional unless referenced; optional paired start/end | Structural labeling, no inference of precise span times from enclosing line |
| `events` | Optional separate observations list after speech structure | Overlay tracks, not a sequential execution list |
| `pause/@id, @character, @start-ms, @end-ms, @method` | Mark an observed speaker-specific pause | Plot actual non-speech interval; not necessarily silence in the room |
| `audience-response/@id, @character, @type, @start-ms, @end-ms, @method` | Capture laughter, applause, groan, boo, cheer, heckle or other audible reaction | Plot independently of speech and without presuming joke causation; optional relation identified in analysis |
| `action/@id, @character, @type, @start-ms, @end-ms, @method, @description?` | Mark visible gesture, expression, movement or look without interpreting internal intent | Plot separate visual track; annotation can assign an act-out or other interpretation later |

Observed events require an ID and timed interval. Line IDs and character references are required; lines may be untimed (both bounds absent). Structural span IDs are required only when referenced. Coverage IDs allow queries to cite the limits of evidence. Proposed attributes apply in transcript context only. An optional `certainty="low|medium|high"` on observed line/event marks annotator confidence in the observation, not the performer's confidence. `method` initially `manual|automatic|mixed|synthetic`; real annotation tools should record annotator/tool identity, version and workflow in companion provenance metadata (exact credit/provenance serialization to be agreed with #6 before ratification). Synthetic is reserved for illustrative fixtures, not real observations. No implied delivery defaults in transcripts: do not infer “normal” pitch, pace or tone from missing data.

Minimal nesting: root metadata in shown order, followed by zero or more optional structural containers/lines, then optional events. Adopt existing mixed spoken content and work with #1 to formalize optional wrappers: scene/bit/joke/beat can group lines or lower-level containers; speech spans occur within lines. A transcript with only events or only words is useful. An inline timed semantic span must have both bounds, and if its containing line is timed, fall within the line interval. Use unmarked speech where no structural judgment is yet available. Non-tree or overlapping labels belong in stand-off analysis, not invalid crossing XML tags. The proposal does not introduce an unrestricted extension tag.

### Time, overlap and incompleteness

- All coordinates are integer milliseconds from zero of the exact cited media edition (not wall time, not relative to the selected clip). A clip retains the source-relative time unless it is explicitly cited as its own distinct edition. Use half-open intervals `[start-ms, end-ms)`; starts are nonnegative, ends greater than starts, and known source duration bounds all timed elements. Durations derive from subtraction. No sample/frame accuracy claims without evidence. Isolated point events and uncertain endpoints can wait for an extension; leave evidence untimed when no reliable interval is available.
- Transcript lines and events may overlap in time: independent participants, audience reactions and visual behavior often coincide. A timed line is an utterance envelope, which may contain an internal pause; it is not automatically continuous voiced speech. Document order preserves the transcript's reading order, not a scheduler. A timeline view sorts known starts and preserves ties, actor identity, and source order; untimed lines stay unplaced. No auto-retiming.
- Observed `pause` refers to an identified performer not speaking during the interval, not room silence. A pause may lie inside a line envelope; only overlap with explicitly marked spoken subspans (as opposed to the envelope alone) is contradictory and should be flagged for review, not silently repaired. Audience laughter can overlap that pause or any speech.
- Coverage is independent by channel (speech, audience, visual); `complete` means reviewed for the profile's supported event types across the declared range, not proof that the recording captured every real-world event. `partial` means gaps/incomplete labeling and `unavailable` means not observable in the source; no declaration means unknown. Coverage is nonoverlapping within a channel in the first version. Absence of a labeled event is not evidence of absence outside complete coverage. Audience coverage means **audible on the recording**; mixing, censoring or edits can invalidate comparisons even with complete review.
- `text-status="partial"` marks line text incomplete; `omitted` permits timestamp-only annotation without redistributing words; `verbatim` means reviewed transcription, not a warranty of perfection. Missing measurements are unknown, not zero. Metrics requiring counts are unavailable if the relevant words are missing. Partial documents remain usable with explicit coverage and scope.
- Speaker-attributed heckles/crowd-work can be lines; an audience-response event can describe their timing independent of whether the words are transcribed. An audience-group participant need not identify individual listeners. Laughter duration does not equal a number of people laughing.

## 4. Candidate analysis syntax

Keep interpretation stand-off (separate from evidence) to support multiple analysts, independent review and comparisons across many takes. Reuse conceptual vocabulary rather than overloading the executable `attitude` and `delivery` tags; names such as `attitude.tone` and `delivery.pace` map directly to the existing terms.

```xml
<analysis id="calendar-study" version="0.2" analyst="Example annotator">
  <input id="a" href="calendar-a.jml" revision="fixture-v1"/>
  <input id="b" href="calendar-b.jml" revision="fixture-v1"/>
  <annotation id="tone1" target="a#p1" kind="attitude.tone"
              value="deadpan" method="example-judgment-v1"
              certainty="medium" evidence="a#p1"/>
  <metric id="pause-a" target="a#j1" name="pre-punch-pause"
          value="550" unit="ms" method="pre-punch-pause-v1" evidence="a#gap a#p1 a#speech-review"/>
  <metric id="pause-b" target="b#j1" name="pre-punch-pause"
          value="1050" unit="ms" method="pre-punch-pause-v1" evidence="b#gap b#p1 b#speech-review"/>
</analysis>
```

- `analysis/@id, @version, @analyst` give attribution to the assertions, not the source performance. `input/@id, @href, @revision` resolve a specific transcript version relative to the document; use an immutable URI, version identifier or content hash that uniquely pins the exact input. Fixture revisions are illustrative tokens, not media digests.
- `annotation/@id, @target, @kind, @method, @evidence, @certainty?` provides a scoped interpretation. Target and evidence references are `input-id#element-id` (evidence is a space-separated list); same-document links use normal unique IDs where defined. Reference resolution must verify version, document identity and element existence locally or through explicit user-authorized retrieval. Use a human-readable `value` for labels; relation kinds use `related-to` reference instead of `value`. Example kinds: `attitude.tone`, `delivery.pace`, `mechanism`, `callback-of`, `reaction-to`. Certainty is optional qualitative confidence, never a calibrated probability. Mark mechanism and reaction attribution as interpretation even if the event is measured. Independent analyses can disagree.
- `metric/@id, @target, @name, @method, @evidence, @value?, @unit?, @status?, @basis?` carries derived data. Target is a bounded observation or document scope; evidence cites relevant observations and coverage. Optional `basis` is a same-document analysis annotation ID (or whitespace-separated IDs) that the calculation relies on; reaction latency requires a `reaction-to` relation, not automatic nearest-event linkage. Default status available requires finite value and unit; unavailable requires no value and a plain-language reason (`reason` attribute). Each metric name/method version defines value, unit, scope, coverage, calculation and missing-data requirements. Do not compare incompatible versions or units. For the first implementation keep metric definitions in an external registry with a small shared initial set, not a language-wide statistics taxonomy. Tool authors may omit metrics and derive them on demand.
- Require method identity/version and evidence for interpretations/measurements; provenance should distinguish manual, algorithmic, reviewed, and synthetic. Exact method registry and contributor identity/metadata rules are approval-stage decisions. A label such as “deadpan” is a listener's interpretation; acoustic observations, such as measured voice pitch, are separate metrics requiring an identified acoustic method and units. Avoid claiming intent, emotion, causality or audience demographics from a recording alone.

## 5. First comparative measures and displays

Ratify calculations before treating them as comparable. Initial candidate definitions:

| Measure | Calculation and required evidence | Visual consumer |
| --- | --- | --- |
| Pre-punch pause (ms) | Duration of an explicitly labeled pause for the same performer ending at punch onset (synthetic examples use exact equality; real tolerance belongs in method version). Require complete speech review over pause and timed punch. No reliable boundary = unavailable. | Distribution and payoff-aligned timelines |
| Audible laughter onset lag (ms) | For an explicitly linked laughter event (cite the reaction-to annotation as basis), signed event start minus punch end. Negative is overlap; do not assume that the nearest laugh belongs to a punch. | Payoff-aligned event overlay |
| Audible laughter coverage (%) | Union of labeled laughter intervals clipped to one fully reviewed audience window divided by window length ×100. Never sum overlapping reactions twice. No coverage = unavailable; reviewed no audible laughs may be zero. | Per-window strip chart |
| Articulation rate (wpm) | Reviewed word count / estimated active speech minutes: union of that performer's timed line envelopes minus union of verified internal pauses within them (never double-count overlaps). Label this as an estimate unless word-level speech activity is measured. Specify tokenization, disfluency and minimum duration rules in method. Require complete verbatim text, timing, speaker identity and internal pause review. | Distribution rather than one mean |
| Speech-over-laughter (ms or %) | Intersection of that performer's timed line envelopes (minus verified internal pauses; an estimate of speech activity) and union of audible laughter intervals in common complete coverage. Define percent denominator explicitly. | Multi-track timelines |
| Callback / tag density | Identified, evidence-backed occurrences per minute of a comparably reviewed structure window. Require declared labeling protocol and review completeness; defer cross-take result until structural coverage is defined. | Callback links and event density |
| Pitch variation / gesture rate | Future domain-specific measurable methods (speaker-relative semitones; per-minute visible gesture count). Require source quality, calibration, visual coverage and documented detector error. | Range/distributions and video-aligned tracks |

Recommended comparison views:
1. Event timeline: shared source-relative axis with performer, audience, and visible action lanes; zoom to a joke or align different takes on a payoff, showing negative/positive offsets.
2. Distribution small multiples: pause duration, delivery pacing and audience reaction latency with sample counts, missingness and comparable scope; compare sets within artists before comparing artists.
3. Structural map: setup/misdirection/punch/tag/callback chains, uncertainty, links back to evidence and source position.
4. Side-by-side take inspector: same material ID, exact recording/edition, timings and audience tracks, with annotation corrections visible.

A future Carlin/Pryor/Murphy study should begin with a selection protocol, multiple rights-cleared recordings per artist, venue/era/recording context, comparable units, explicit coverage, analyst agreement and source quality checks. Test hypotheses about delivery, character shifts and audience interaction; do not assume a stylistic trait or use a single set as an artist-wide fingerprint. Normalize to within-speaker/style baselines when appropriate, report distributions and sample counts, and avoid causal or quality rankings (laughter is affected by audience, edits, venue, mix and material). The tool should support references/timestamps and aggregate non-reproducing analysis without requiring media redistribution or complete copied dialogue. No real artist timings are supplied here.

## 6. Implementation sequence and acceptance gates

| Phase | Deliverable | Gate |
| --- | --- | --- |
| 0 — Design review (this JEP, #7) | Root separation, shared semantic vocabulary, time model, provenance, coverage, rights and examples; align with #1, #2 and #6 | Approve candidate model or revise after annotation exercises; keep v0.1 files intact |
| 1 — Specification | `spec/jml-0.2.md` with separate profile sections, formal grammar/namespace and datatypes (#1), scheduler-vs-observed timing (#2), attribution/provenance (#6), legal nesting and diagnostic rules | Valid/invalid cases; version and migration documentation; no hidden change to v0.1 scripts |
| 2 — Validation & IR | Modular parser and validator (#3), AST with presentation mode, source/version and participant identity, normalized times/coverage, observed events and independent analysis records (#4) | Well-formed XML, schema and semantic tests; existing scripts round-trip; overlap never compiled into directives; unavailable vs zero preserved; no network auto-fetch |
| 3 — Annotation pilot | Annotation editor/CLI for a short original or authorized recording; manual review and correction; test original one-liner, multi-beat callback and dialogue (Rosetta Stone) plus partial transcript | Annotate without changing source words. Measure agreement on event bounds and categories. Record friction points and refine rules before freezing |
| 4 — Comparative prototype | Reproducible metrics and media-aligned timeline, linked evidence, distributions and callback graph across at least two comparable takes; export portable JSON | Show units, method/version, coverage, evidence, counts, missingness, context; compare against hand-calculated expected values |
| 5 — Extended corpus study | Rights-cleared multi-recording studies, optional imports/interoperability (WebVTT/TTML, time-aligned annotation tools, SSML adapter for script only; research before claiming compatibility) | Representative sampling and rights review (#5/#6); publish annotation-only data/aggregates as permitted |

Do not build automated analysis until the model and manual pilot have demonstrated the needed expressiveness. No dependence on Pumpkin Theater; it can later consume the script profile or use the annotation inspector for rehearsals.

### Validation cases

- Valid: v0.1 smart porch remains unchanged; two takes reference same material; observed overlapping speech and laughter; two speakers overlap; untimed line and omitted text; no audience coverage; statement with subjective certainty; callback-of relation across labeled spans; multiple analyses of same take.
- Reject/diagnose: duplicate IDs; unresolved participant/target/evidence or wrong input revision; negative/reversed/out-of-source interval; single missing bound; timed inline span outside timed line; coverage overlap within one channel; metric reported as measured despite missing required data; any script cue/default interpreted as executable in transcript; relation without related-to; unavailable metric with a numeric value. Different sources' time origins cannot be merged without explicit alignment. Contradictory labels can coexist as independent interpretations but contradictory measured intervals should warn.
- Pilot: compare scripted pause to observed pause, support speech continuing through laugh, unknown text/content, unobserved visual channel, ambiguous payoff/callback, and cross-document metric references. Require all three Rosetta Stone forms. The fixture set is a syntax exercise, not empirical validation or normative conformance.

## 7. Alternatives, compatibility, decisions

- **One mode attribute on routine:** less surface syntax but mixes inference/inheritance/timing semantics and risks accidental execution. Reject in favor of distinct roots.
- **Separate languages/specifications:** duplicates semantic vocabulary and parser work; reject. One JML, clearly distinguished profiles.
- **Inline all observations:** ergonomic for simple speech but cannot naturally express crossing spans. Reuse inline structural labels and keep independent time events/interpretation stand-off.
- **All timestamp events as generic JSON:** easy for a timeline, poor writing/reading ergonomics and loses semantic structure. Keep XML as portable interchange and lower into a JSON AST (#4).
- **Adopt a full transcription standard wholesale:** tempting but risks losing comedy-specific structure or burdening writers. Study interoperability and loss reporting instead of prematurely asserting standard conformance.

Approval questions: (1) accept three roots and independent analysis? (2) accept source-relative millisecond intervals and explicit coverage? (3) accept minimal event vocabulary with deferred acoustics and metric registry? (4) require separate author/performer/source credit and immutable input identity in #6? (5) approve a manual, original/authorized recording pilot before schema ratification and comparative tool work?

Namespace, exact recursive grammar, documented migration, representation of uncertain time boundaries, provenance/attribution serialization and metric registry governance remain open. They are explicit phase-1 decisions, not finalized by this JEP.
