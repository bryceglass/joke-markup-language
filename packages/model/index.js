/** Pure, renderer-neutral views over the JML pilot AST. No DOM or media APIs. */
const SPANS = new Set(["premise", "setup", "misdirect", "punch", "tag", "topper", "callback", "button"]);
const VOCAL = new Set(["attitude", "delivery"]);
const STRUCTURE = new Set(["scene", "bit", "joke", "beat", ...SPANS]);
const TRACK_LABELS = {
  speech: "Speech / lines",
  structure: "Material & structure",
  vocal: "Vocal delivery",
  physical: "Physical delivery & stagecraft",
  timing: "Pauses / rhythm",
  audience: "Audience response",
  coverage: "Review coverage",
  capture: "Capture integrity",
};

export function elements(node) {
  return (node.children || []).filter(child => child.type === "element");
}

/**
 * Paths are snapshot-local, based on element sibling position rather than
 * formatting whitespace. Explicit IDs are the durable identity across edits.
 * Duplicates remain ambiguous: never silently choose a matching ID.
 */
export function indexDocument(ast) {
  const records = [], byKey = new Map(), byId = new Map();
  function walk(node, key, parent) {
    const record = { key, node, parentKey: parent?.key ?? null, ancestors: parent ? [...parent.ancestors, parent] : [] };
    records.push(record);
    byKey.set(key, record);
    const id = node.attributes.id;
    if (id !== undefined) {
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push(record);
    }
    elements(node).forEach((child, i) => walk(child, key + "/" + i, record));
  }
  walk(ast.root, "0", null);
  return { records, byKey, byId };
}
function inherited(record, attribute) {
  for (const item of [record, ...record.ancestors.slice().reverse()]) {
    if (Object.hasOwn(item.node.attributes, attribute)) return item.node.attributes[attribute];
  }
  return null;
}
function pending(record) {
  return [record, ...record.ancestors].some(r => r.node.attributes["review-status"] === "suggested");
}
function provenance(record, { isLink = false } = {}) {
  // Link certainty belongs to the individual link, not the label it decorates.
  const own = record.node.attributes;
  const certainty = isLink
    ? own.certainty ?? record.ancestors[0]?.node.attributes.certainty ?? null
    : inherited(record, "certainty");
  return {
    method: inherited(record, "method"),
    annotator: inherited(record, "annotator"),
    reviewStatus: inherited(record, "review-status") ?? "unspecified",
    pending: pending(record),
    certainty,
  };
}
function recordIdentity(record) {
  return {
    key: record.key, id: record.node.attributes.id ?? null, parentKey: record.parentKey,
    kind: record.node.name, character: inherited(record, "character"),
  };
}
function containedLine(record) {
  return record.node.name === "line" ? record : record.ancestors.slice().reverse().find(r => r.node.name === "line");
}
/**
 * Only known speech wrappers contribute words. References, stage cues,
 * comments and metadata are never read aloud. Preserve whitespace exactly
 * after XML's standard normalization. An omitted line intentionally has no text.
 */
export function spokenText(node) {
  if (node.name === "line" && node.attributes["text-status"] === "omitted") return null;
  if (node.name !== "line" && !SPANS.has(node.name) && !VOCAL.has(node.name)) return "";
  return node.children.map(child => {
    if (child.type === "text" || child.type === "cdata") return child.value;
    if (child.type !== "element") return "";
    return spokenText(child) ?? "";
  }).join("");
}
function textView(record) {
  const line = containedLine(record);
  if (!line || !["line", ...SPANS, ...VOCAL].includes(record.node.name)) {
    return { text: null, textStatus: null };
  }
  const status = line.node.attributes["text-status"] ?? "unspecified";
  return { text: status === "omitted" ? null : spokenText(record.node), textStatus: status };
}
export function extractLines(ast) {
  return indexDocument(ast).records.filter(r => r.node.name === "line").map(r => ({
    ...recordIdentity(r), ...textView(r), profile: ast.root.name,
    attributes: { ...r.node.attributes },
  }));
}

function parseMs(raw) {
  if (typeof raw !== "string" || !/^\+?[0-9]+$/.test(raw.trim())) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}
export function timeOf(attributes) {
  const start = attributes["start-ms"], end = attributes["end-ms"], at = attributes["at-ms"];
  if (at !== undefined) {
    const pointMs = parseMs(at);
    if (start !== undefined || end !== undefined || pointMs === null) return { kind: "invalid" };
    return { kind: "point", atMs: pointMs };
  }
  if (start === undefined && end === undefined) return { kind: "untimed" };
  const startMs = parseMs(start), endMs = parseMs(end);
  if (startMs === null || endMs === null || startMs >= endMs) return { kind: "invalid" };
  return { kind: "interval", startMs, endMs };
}
function resolution(target, index) {
  if (target.startsWith("#")) {
    const matches = index.byId.get(target.slice(1)) || [];
    if (matches.length === 1) return { resolution: "local", targetKey: matches[0].key };
    return { resolution: matches.length ? "ambiguous" : "unresolved", targetKey: null };
  }
  return { resolution: /^[A-Za-z][A-Za-z0-9+.-]*:[^\s]+$/.test(target) ? "external" : "unresolved", targetKey: null };
}
export function extractReferences(ast, index = indexDocument(ast)) {
  const links = [];
  for (const record of index.records) {
    const { node, key } = record;
    if (node.attributes["refers-to"] !== undefined) {
      for (const target of node.attributes["refers-to"].trim().split(/\s+/).filter(Boolean)) {
        links.push({ originKey: key, referenceKey: null, target, kind: "internal",
          ...provenance(record), certainty: null, ...resolution(target, index) });
      }
    }
    for (const ref of elements(node).filter(child => child.name === "reference")) {
      const position = elements(node).indexOf(ref);
      const refRecord = index.byKey.get(key + "/" + position);
      const target = ref.attributes.target ?? "";
      links.push({ originKey: key, referenceKey: refRecord.key, target,
        kind: ref.attributes.type ?? null, ...provenance(refRecord, { isLink: true }), ...resolution(target, index) });
    }
  }
  return links;
}
const ROOT_METADATA = new Set(["source", "performance-context", "recording-context", "usage", "participants", "references", "citation", "credit"]);
function trackOf(record) {
  const name = record.node.name;
  if (name === "coverage" && record.parentKey === "0") return "coverage";
  if (record.ancestors.at(-1)?.node.name === "events") {
    if (name === "pause") return "timing";
    if (name === "action") return "physical";
    if (name === "audience-response") return "audience";
    if (name === "capture-issue") return "capture";
  }
  if (record.ancestors.some(r => ROOT_METADATA.has(r.node.name) || r.node.name === "events")) return null;
  if (name === "line") return "speech";
  if (STRUCTURE.has(name)) return "structure";
  if (VOCAL.has(name)) return "vocal";
  return null;
}
function directMetadata(ast, name) {
  return elements(ast.root).filter(n => n.name === name).map(n => n.attributes);
}

/**
 * A snapshot for a transcript timeline; NOT a scheduler or analysis engine.
 * Items retain source keys, independent intervals and pending/absence flags.
 * Untimed observations are not assigned invented timestamps.
 */
export function projectTranscript(ast) {
  if (ast?.root?.name !== "transcript") {
    throw new TypeError("A timeline of observed performance requires a transcript, not a routine.");
  }
  const index = indexDocument(ast);
  const links = extractReferences(ast, index);
  const byOrigin = new Map();
  for (const link of links) {
    if (!byOrigin.has(link.originKey)) byOrigin.set(link.originKey, []);
    byOrigin.get(link.originKey).push(link);
  }
  const tracks = Object.entries(TRACK_LABELS).map(([id, label]) => ({ id, label, items: [] }));
  const byTrack = new Map(tracks.map(track => [track.id, track]));
  const diagnostics = [];
  for (const [id, matches] of index.byId) {
    if (matches.length > 1) diagnostics.push({ code: "AMBIGUOUS_ID", id, keys: matches.map(r => r.key) });
  }
  for (const record of index.records) {
    const track = trackOf(record);
    if (!track) continue;
    const a = record.node.attributes;
    const time = timeOf(a);
    if (time.kind === "invalid") diagnostics.push({ code: "INVALID_TIME", key: record.key });
    const status = a.status ?? (["action", "audience-response"].includes(record.node.name) ? "present" : null);
    const item = {
      ...recordIdentity(record), track, time, status,
      ...textView(record), ...provenance(record),
      label: a.type || record.node.name,
      attributes: { ...a }, references: byOrigin.get(record.key) ?? [],
    };
    byTrack.get(track).items.push(item);
  }
  const sources = directMetadata(ast, "source");
  if (sources.length > 1) diagnostics.push({ code: "AMBIGUOUS_SOURCE", count: sources.length });
  const source = sources.length === 1 ? { ...sources[0], durationMs: parseMs(sources[0]["duration-ms"]) } : null;
  const participants = elements(ast.root).filter(n => n.name === "participants")
    .flatMap(n => elements(n).filter(n => n.name === "participant").map(n => ({ ...n.attributes })));
  const usage = elements(ast.root).filter(n => n.name === "usage").map(n => ({
    intent: n.attributes.intent ?? null,
    // Declarations only; a grant is never inferred or verified by projection.
    permissions: elements(n).filter(n => n.name === "permission").map(n => ({ ...n.attributes })),
  }));
  return {
    documentType: "transcript", id: ast.root.attributes.id ?? null,
    version: ast.root.attributes.version, materialRef: ast.root.attributes["material-ref"] ?? null,
    source, participants, performanceContext: directMetadata(ast, "performance-context"),
    recordingContext: directMetadata(ast, "recording-context"), usage,
    tracks, links, diagnostics,
  };
}
