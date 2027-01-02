/** Workbench display layout only: does not change observations or the JML model. */
export function playerTime(ms) {
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const pad = n => String(n).padStart(2, "0");
  return (hours ? hours + ":" + pad(minutes) : minutes) + ":" + pad(total % 60);
}

export function isPlottable(item) {
  return ["interval", "point"].includes(item.time.kind);
}

/**
 * Give every observed speaker one continuous slice, including speakers with
 * only untimed lines. Declaration order wins; undeclared speaker IDs follow in
 * first document appearance; unattributed lines occupy their own final slice.
 * IDs, not display names, determine identity.
 */
export function speechGroups(items, participants = []) {
  const groups = new Map();
  for (const item of items) {
    const character = item.character || null;
    if (!groups.has(character)) groups.set(character, []);
    groups.get(character).push(item);
  }
  const ordered = [];
  const take = (character, name) => {
    if (!groups.has(character)) return;
    const label = character === null ? "Unspecified speaker"
      : name && name !== character ? character + " · " + name : character;
    ordered.push({ character, label, items: groups.get(character) });
    groups.delete(character);
  };
  for (const participant of participants) {
    if (participant.id) take(participant.id, participant.name);
  }
  for (const character of groups.keys()) {
    if (character !== null) take(character);
  }
  take(null);
  return ordered;
}

/**
 * Pack overlapping items inside a single display row group. Speech groups
 * call this independently, so different speakers never compete for a row.
 * Speech uses actual intervals (adjacent lines stay on the same row);
 * other tracks retain the existing small visual spacing for short marks.
 */
export function layoutTimedItems(items, extent, { speech = false } = {}) {
  const startOf = item => item.time.kind === "point" ? item.time.atMs : item.time.startMs;
  const endOf = item => item.time.kind === "point" ? item.time.atMs : item.time.endMs;
  const laneEnds = [];
  const placements = [];
  for (const item of items.filter(isPlottable).sort((a, b) => startOf(a) - startOf(b))) {
    const start = startOf(item), end = endOf(item);
    const visualEnd = speech && item.time.kind === "interval" ? end : Math.max(end, start + extent * .012);
    let line = laneEnds.findIndex(value => value <= start);
    if (line < 0) line = laneEnds.length;
    laneEnds[line] = visualEnd;
    placements.push({ item, start, end, line });
  }
  return { placements, rowCount: laneEnds.length };
}


/** Map a pointer to the same source-time axis used by every track. */
export function timeAtPosition(clientX, left, width, extent) {
  if (![clientX, left, width, extent].every(Number.isFinite) || width <= 0 || extent <= 0) return 0;
  return Math.round(Math.max(0, Math.min(1, (clientX - left) / width)) * extent);
}
