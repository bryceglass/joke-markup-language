# Reference tools: one repo, separable pieces

JML is the format, not a particular application. Keep the language and its reference tools together while the grammar evolves, and keep the tools independent of Pumpkin Theater and any specific AI provider.

| Location | Responsibility |
| --- | --- |
| `spec/`, `schema/` | Language and machine-readable grammar, independent of implementation |
| `tools/validate.py` | Existing offline reference validator (XSD + semantics) |
| `packages/parser/` | XML parsing and serialization of a portable JSON tree |
| `packages/model/` | Pure shared document indexing, text extraction, links and transcript views |
| `apps/annotator/` | First browser workbench, synchronized timeline, manual transcript editor and JML download |
| `examples/`, `proposals/examples/`, `tests/` | Shared examples and conformance evidence |

A future editor, performance explorer and renderer should consume the shared packages rather than inventing competing meanings for JML. Pumpkin Theater is a separate consumer. Large recording/annotation corpora are separate, appropriately governed data, not bundled into this repo.

## Data flow

XML → native XML parser → JSON document tree → shared view of events/links → application.

The JSON tree is the editable source of truth; a projected timeline is disposable and regenerated after editing. Export the tree as JML, not the timeline. A line is a text envelope, not a claim that every instant contains speech. There is no script-to-performance scheduler here. The existing full validator remains separate; parsing and projecting a document does not prove it conforms.

## Tree format (pilot AST 0.1, independent of language version)

```js
{
  astVersion: "0.1",
  beforeRoot: [],
  root: {
    type: "element", name: "line",
    attributes: { character: "comic" },
    children: [
      { type: "text", value: "I bought " },
      { type: "element", name: "setup", attributes: {},
        children: [{ type: "text", value: "a calendar." }] }
    ]
  },
  afterRoot: []
}
```

The snippet illustrates a tree node; an actual document root is routine/transcript.

- Ordered children preserve mixed text, semantic wrappers, metadata, whitespace, CDATA, comments and processing instructions. Attribute values remain XML strings: no guessed defaults or numbers in the tree.
- Serializing and parsing again preserves the logical tree for valid pilot XML. This is **not** a byte-for-byte archival format; lexical entity spelling, quote styles, XML declaration, outside-root whitespace, and empty-element spelling may normalize. Retain the original source file if exact lexical fidelity matters. Source character offsets/line spans are deferred.
- A parsed tree can still be schema-invalid; retain unqualified unknown attributes/elements for review rather than silently deleting them. Unsafe document type declarations, malformed XML, unsupported roots/versions and namespaces are rejected at parsing. Browser-side schema/semantic diagnostics remain future work.
- Explicit IDs are durable document identities. Element paths such as `0/2/1` identify anonymous elements within one snapshot; not stable across structural edits. Local links resolve only unique IDs. Ambiguous or missing IDs and external identifiers aren't silently resolved or fetched.

`parseJml(xml)` and `serializeJml(ast)` live in the parser package. Parsing defaults to a standard browser DOMParser; a compatible constructor may be injected. Model functions are pure ES modules and run in Node/browser without DOM or network access. There is no runtime package dependency for the browser. A native Node XML backend is not yet provided.

## Transcript view

`projectTranscript(ast)` returns a JSON-serializable snapshot:
- source edition, declared duration or null, participants, context and permission **declarations**;
- eight independent tracks: speech, material/structure, vocal delivery, physical delivery/stagecraft, pauses, audience response, review coverage, capture integrity;
- source keys, optional IDs, actor, text/text status and raw attributes for each plotted or untimed item;
- intervals, discontinuity points, invalid/untimed states, never guessed zero durations;
- links (shorthand or detailed, each with resolution and provenance); a detailed link's certainty is explicit or document-default, not inherited from its owning semantic label. Shorthand certainty remains unspecified;
- independent review status, pending ancestry, absence, coverage status and capture status. No inference from missing annotations and no automatic rights grants.

This is a display projection, not a new JML document type, not a validity indicator and not a metric engine. The view does not calculate coverage exclusions, establish causality, or derive scores. Routine input is rejected by the transcript projection; routines may still be parsed and their lines extracted.

## Playback in the annotator

The local video element and the optional YouTube IFrame player expose readiness, state, integer currentTimeMs, nullable durationMs, play, pause, seek and disposal through `apps/annotator/playback.js`. Native events or samples of the actual player clock drive the same cursor. A pending seek suppresses stale samples briefly. Detach tears down the player and callbacks. The SDK is loaded on explicit request and shared until page unload.

An imported URI is inert. Attaching YouTube requires matching the video ID and confirming the edition. Creating a new take initializes a separate source-only AST. Download serializes the current document tree. Imported documents keep their metadata even when player duration differs.

## Manual authoring

The workbench keeps the parser AST as the document. Each committed operation in `apps/annotator/document.js` clones it, checks timing and references, and returns a revision with its own selection key. Undo and redo swap revisions and rebuild the projection. The last downloaded revision determines dirty state. The 50-step history lives in memory. Download requests cannot confirm that the user actually retained a file.

Timing drafts and player state stay outside the document. Lines belong to the transcript and audience responses and recording edits belong to events. A point uses at-ms alone. A new local take receives a UUID source URI and an explicit edition. No media path or player URL for a local blob is exported.

## Local tests

```sh
# No browser binary needed for the core contracts (uses stdlib Python
# as a test-only XML DOM adapter). Python must be on PATH.
npm test
python -m unittest discover -s tests -v
# Native browser integration, optional dev dependency:
npm install
npx playwright install chromium
npm run test:browser
```

The browser tests exercise native DOMParser, preview import and timeline selection, and a silent generated test WAV for seeking. The core contract suite tests the same XML-to-tree/model functions using a test-only Python DOM bridge. It is not a substitute for running the browser suite.

## Next incremental work

1. Verify synchronized playback in a real browser on authorized local material and a live YouTube embed.
2. Verify manual authoring in a browser and integrate full validation feedback and review controls.
3. Add suggested annotations from the full available recording, with human confirmation.
4. Broader analysis tools later; no new analysis root.

Preserve compatibility with the provisional grammar and the v0.1 draft. Refine the grammar from usage, not from hypothetical feature demands.
