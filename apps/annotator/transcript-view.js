/** Presentation state for the transcript; the source document remains unchanged. */
import { speechGroups } from "./timeline-layout.js";

export function transcriptRows(speechItems, participants) {
  const speakers = new Map();
  speechGroups(speechItems, participants).forEach((group, index) => {
    // Color is redundant with the speaker label; a finite palette may repeat.
    speakers.set(group.character, { label: group.label, color: index % 6 });
  });
  const rows = speechItems.map(item => {
    const speaker = speakers.get(item.character || null);
    const omitted = item.textStatus === "omitted";
    return {
      item,
      speaker,
      text: omitted ? null : item.text,
      textNote: omitted ? "Spoken text omitted" : !item.text?.trim() ? "No text supplied" : null,
      partial: item.textStatus === "partial",
      seekable: item.time.kind === "interval",
    };
  });
  return { rows, speakers };
}

/** Keep simultaneous lines active; an interval is half-open, not inclusive at end. */
export function activeLineKeys(rows, ms) {
  return new Set(rows.filter(({ item, seekable }) => seekable
    && item.time.startMs <= ms && ms < item.time.endMs).map(({ item }) => item.key));
}
