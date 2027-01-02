import { indexDocument, timeOf } from "../../packages/model/index.js";

function requireField(ok, message) {
  if (!ok) throw new Error(message);
}

function append(parent, name, attributes = {}) {
  const node = { type: "element", name, attributes, children: [] };
  parent.children.push(node);
  return node;
}

function container(root, name) {
  const matches = root.children.filter(child => child.name === name);
  requireField(matches.length <= 1, "Resolve duplicate " + name + " before editing.");
  return matches[0] ?? append(root, name);
}

export function editable(node) {
  return node.name === "line" || node.name === "audience-response" ||
    (node.name === "capture-issue" && node.attributes.type === "edit" && "at-ms" in node.attributes);
}

export function simpleLine(node) {
  return node.name === "line" && node.children.every(child => child.type === "text");
}

function milliseconds(value, limit) {
  requireField(/^\d+$/.test(value) && Number.isSafeInteger(Number(value)), "Enter whole milliseconds of zero or more.");
  requireField(limit == null || Number(value) <= limit, "Time exceeds the recording duration.");
  return String(Number(value));
}

// Work on a private copy. Failed operations never mutate the current revision.
export function changeDocument(ast, draft, limit) {
  const next = structuredClone(ast);
  const { root } = next;
  const { byKey, byId, records } = indexDocument(next);
  function unique(prefix) {
    let i = 1;
    while (byId.has(prefix + i)) i++;
    return prefix + i;
  }
  const record = byKey.get(draft.key);
  let node = record?.node;
  if (draft.key) requireField(node && editable(node), "Select an editable observation.");
  if (draft.remove) {
    requireField(node, "Select an observation first.");
    const inside = r => r === record || r.ancestors.includes(record);
    const ids = new Set(records.filter(inside).map(r => r.node.attributes.id).filter(Boolean));
    for (const r of records.filter(r => !inside(r))) {
      for (const value of Object.values(r.node.attributes)) {
        requireField(!value.split(/\s+/).some(v => v.startsWith("#") && ids.has(v.slice(1))),
          "Another observation references this selection. Remove the reference first.");
      }
    }
    const parent = byKey.get(record.parentKey).node;
    parent.children.splice(parent.children.indexOf(node), 1);
    return { ast: next, key: null };
  }
  const sources = root.children.filter(child => child.name === "source");
  requireField(sources.length === 1 && sources[0].attributes.edition?.trim() && sources[0].attributes.uri,
    "Timed observations require a single cited source edition.");
  limit ??= sources[0].attributes["duration-ms"];
  if (!node) {
    requireField(["line","audience-response","capture-issue"].includes(draft.kind), "Choose an observation.");
    const parent = draft.kind === "line" ? root : container(root, "events");
    node = append(parent, draft.kind, { id: unique("obs-"), method: "manual" });
    if (draft.kind === "capture-issue") Object.assign(node.attributes, { type: "edit", channel: "all", status: "discontinuous" });
  }
  const a = node.attributes;
  const start = milliseconds(draft.start, limit);
  if (node.name === "capture-issue") {
    a["at-ms"] = start;
    if (draft.description?.trim()) a.description = draft.description.trim();
    else delete a.description;
  } else {
    const end = milliseconds(draft.end, limit);
    requireField(+start < +end, "Mark out must be later than mark in.");
    if (record) {
      for (const r of records) {
        const time = timeOf(r.node.attributes);
        if (time.kind !== "interval") continue;
        if (record.ancestors.includes(r)) requireField(time.startMs <= +start && +end <= time.endMs,
          "Keep this interval inside its parent.");
        if (r.ancestors.includes(record)) requireField(+start <= time.startMs && time.endMs <= +end,
          "Keep the inline annotations inside this interval.");
      }
    }
    a["start-ms"] = start;
    a["end-ms"] = end;
    if (draft.character) {
      const matches = byId.get(draft.character);
      requireField(matches?.length === 1 && matches[0].node.name === "participant", "Choose a unique participant.");
      a.character = draft.character;
    } else {
      const name = draft.name?.trim();
      requireField(name, "Enter a new participant name or choose an existing one.");
      a.character = unique("person-");
      append(container(root, "participants"), "participant", { id: a.character, name, role: draft.role === "audience" ? "audience" : "performer" });
    }
    if (node.name === "audience-response") {
      requireField(draft.response?.trim(), "Enter a response type.");
      a.type = draft.response.trim();
    } else if (simpleLine(node)) {
      requireField(draft.omitted || draft.text?.trim(), "Enter speech or mark the words omitted.");
      if (draft.omitted) a["text-status"] = "omitted";
      else if (a["text-status"] === "omitted") delete a["text-status"];
      node.children = draft.omitted ? [] : [{ type: "text", value: draft.text }];
    }
  }
  return { ast: next, key: indexDocument(next).records.find(r => r.node === node).key };
}

export class History {
  constructor(ast) {
    this.current = { ast, key: null };
    this.saved = ast;
    this.past = [];
    this.future = [];
  }
  get dirty() { return this.current.ast !== this.saved; }
  commit(next) {
    this.past.push(this.current);
    if (this.past.length > 50) this.past.shift();
    this.current = next;
    this.future = [];
  }
  move(redo) {
    const [from, to] = redo ? [this.future, this.past] : [this.past, this.future];
    if (!from.length) return;
    to.push(this.current);
    this.current = from.pop();
  }
}
