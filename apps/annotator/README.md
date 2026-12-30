# Transcript workbench (preview)

The first consumer of the shared parser/model. Read-only for now.

From repo root, with Python installed:

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open **http://127.0.0.1:8000/apps/annotator/** in a modern browser. No npm install or API key is required to run the preview.

- Choose an original synthetic example or open a local v0.2 transcript file.
- Select events on the eight independent tracks; the inspector shows time, text, review state, raw attributes and links. Speech / lines gives each observed speaker a fixed, labeled slice across the entire timeline (including audience speech); simultaneous observations of the same speaker can stack within that slice.
- The scrubber and red playhead share the annotation tracks’ time axis, including when the timeline scrolls. Active spoken lines highlight simultaneously in both the timeline and synchronized Transcript panel, independently of the currently inspected (selected) annotation. Speaker colors match across views. Click a timed line to seek and inspect it; untimed/invalid lines can be inspected without seeking. Omitted and partial text stay distinct from a gap in documented speech. Turn off Follow playhead to browse independently.
- Compare Calendar A/B, inspect the narrative callback, or examine the overlapping speakers, explicit absence and capture gaps in Dialogue. Untimed observations also remain available beneath the timeline.
- Optionally attach a local audio/video file. Playback time moves the cursor; selecting a timed observation seeks if within media duration. The file stays local and its identity is not verified against the edition. None of the synthetic examples has an associated recording.
- No source URLs are fetched, no remote upload occurs and no metrics or rights decisions are made. XML parsing is not full validation: use `python tools/validate.py path/to/transcript.jml` before trusting validity.

Current limitations: not yet an editor, no saving from the preview, no machine suggestions, no validation integration, and no assurance that attached media is the cited source. Source identity and rights are the user's responsibility. Browser media codec support varies.

Review layout and interaction using original/authorized recordings before making the workflow permanent.
