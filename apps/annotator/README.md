# Transcript workbench (preview)

Manual annotation for JML v0.2 transcripts using the shared parser and model.

From the repository root with Node.js and npm installed, run

```sh
npm run preview
```

Open **http://127.0.0.1:8000/apps/annotator/** in a modern browser. You can also use `npm run dev`. Both commands start the same local server. Stop it with Ctrl+C. The preview needs no Python, dependency installation or API key. Python is still used for offline validation and the core test suite.

- Choose an original synthetic example or open a local v0.2 transcript file.
- Select events on the eight independent tracks; the inspector shows time, text, review state, raw attributes and links. Speech / lines gives each observed speaker a fixed, labeled slice across the entire timeline (including audience speech); simultaneous observations of the same speaker can stack within that slice.
- The scrubber and red playhead share the annotation tracks’ time axis, including when the timeline scrolls. Active spoken lines highlight simultaneously in both the timeline and synchronized Transcript panel, independently of the currently inspected (selected) annotation. Speaker colors match across views. Click a timed line to seek and inspect it; untimed/invalid lines can be inspected without seeking. Omitted and partial text stay distinct from a gap in documented speech. Turn off Follow playhead to browse independently.
- The Timeline header shows precise seconds and elapsed player time side by side. For timelines of a minute or longer, the ruler also shows both formats. JML timing stays in milliseconds.
- Compare Calendar A/B, inspect the narrative callback, or examine the overlapping speakers, explicit absence and capture gaps in Dialogue. Untimed observations also remain available beneath the timeline.
- Optionally attach a local audio/video file. Playback time moves the cursor; selecting a timed observation seeks if within media duration. The file stays local and its identity is not verified against the edition. None of the synthetic examples has an associated recording.
- Opening a document never retrieves its source URL. The workbench does not upload files or decide rights. XML parsing is not full validation: use `python tools/validate.py path/to/transcript.jml` before trusting validity.

The editor checks fields and timing. Use the offline validator for schema and semantic checks. Source identity and rights are the user's responsibility. Browser media codec support varies.

Review layout and interaction using original/authorized recordings before making the workflow permanent.

## YouTube playback

1. Open **Use a YouTube video**. Paste a single HTTPS watch, youtu.be, Shorts or embed URL. Remove playlist parameters. Sharing offsets are ignored so zero is the beginning of the video.
2. Choose **Create new empty transcript** to replace the preview once the player is ready, or **Attach to current transcript** for a document citing the same video. Check the actual edition, including edits, and confirm. The video ID alone cannot prove the cut is identical.
3. **Load YouTube player** contacts YouTube and loads its official IFrame API in the workbench page. Use native controls to play or pause. Scrub the timeline or select a timed line to seek. The player can land near a keyframe. If blocked, check embedding permissions, network and referrer settings or use authorized local media.
4. Use **Download JML** to keep the transcript. Duration is omitted until known, so play briefly first if needed. Reopen the file and attach the same URL to resume. The file contains source metadata and annotations, with no video or audio. Validate with the command above.

Use only material you are permitted to study. An embed grants no redistribution rights. No media or captions are extracted. For live review, try [the Carson example](https://www.youtube.com/watch?v=TwcfDa0gEPQ) if available. Check pause, seek, replay, detach and switching back to a local file. Automated tests use a mock player.

## Make a first annotation

1. Load YouTube as above or attach authorized local media. For a new local recording, name its exact edition and click **Create new transcript**. The workbench assigns a local identifier and leaves the file on your computer. For existing work, open the JML first and attach its matching recording. To practice offline, pick Dialogue without attaching a file.
2. Start playback. Click **Mark in** at the beginning of a line and **Mark out** at its end. The player pauses. Check the highlighted range and adjust the millisecond fields as needed.
3. Choose **Speech**, select or name a participant and enter the words or check **Words omitted**. Choose **Audience response** for events such as laughter or applause. Save one observation at a time. Rewind for simultaneous speech and mark the second speaker independently.
4. Use **Edit point** for a cut in the recording. This creates a capture issue at an instant without inventing a duration.
5. Select an observation to edit or delete it in the inspector. Inline markup is preserved when retiming. Text editing is restricted to plain lines. A referenced target cannot be deleted.
6. **Save annotation** commits a change in memory. **Download JML** writes a local copy. Confirm the download before leaving. Browser download cancellation cannot be detected. There is no autosave or server storage. Reopen with **Open JML**.

| Shortcut | Action |
| --- | --- |
| Space | Play or pause |
| Left / Right | Seek 100 ms, or 1 second with Shift |
| I / O | Mark in / mark out |
| P | Draft a recording edit |
| Enter / Escape | Save / cancel draft |
| Ctrl or Cmd + Z | Undo up to 50 changes |
| Ctrl or Cmd + Shift + Z | Redo |

Click the toolbar background to return focus after using the embedded player. Typing fields, sliders and player controls retain native keys. When the player is buffering or seeking, wait for it to settle before marking.
