import { History, changeDocument, editable, simpleLine } from "./document.js";
import { localSource, youtubeSource, videoId, blankTranscript } from "./playback.js";
import { parseJml, serializeJml } from "../../packages/parser/index.js";
import { projectTranscript, indexDocument } from "../../packages/model/index.js";
import { isPlottable, speechGroups, layoutTimedItems, timeAtPosition, playerTime } from "./timeline-layout.js";
import { transcriptRows, activeLineKeys } from "./transcript-view.js";

const $ = id => document.getElementById(id);
const fixtureBase = "../../proposals/examples/transcript-analysis/";
let snapshot, items, selectedKey = null, cursorMs = 0, extent = 0, playback = null, loadGeneration = 0;
const media = $("media");
let speechRows = [], speakerPresentation = new Map(), lineButtons = new Map(), speechEvents = new Map(), activeKeys = new Set();
const clock = ms => `${(ms / 1000).toFixed(3)} s`;
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function timeText(time) {
  if (time.kind === "interval") return clock(time.startMs) + " – " + clock(time.endMs);
  if (time.kind === "point") return "Edit at " + clock(time.atMs);
  return time.kind === "invalid" ? "Invalid time (not plotted)" : "Untimed";
}
function titleFor(item) {
  return [item.character, item.label, item.status === "absent" ? "absent" : null, item.pending ? "suggested" : null].filter(Boolean).join(" · ");
}
let blankId = null, documentAst, revisions, editing = null, lockedText = false;
let fixtureChoice = "calendar-a";
function detachMedia() {
  playback?.dispose();
  playback = null;
  $("toggle").disabled = true;
  $("media-panel").hidden = true;
  $("media-file").value = "";
  $("confirm").checked = false;
  $("video-error").textContent = "";
}
function openPanel(youtube) {
  detachMedia();
  $("media-panel").hidden = false;
  $("youtube").hidden = !youtube;
  $("local-take").hidden = youtube;
  $("edition").value = "";
  media.hidden = youtube;
  $("media-title").textContent = youtube ? "YouTube" : "Local media";
  $("media-status").textContent = "Loading…";

}
function sync(source) {
  if (playback !== source || !source.ready) return;
  $("toggle").disabled = false;
  const duration = source.durationMs;
  if (source.id && blankId === source.id && duration && !snapshot.source.durationMs) {
    // Late metadata must never replace edits or clear undo history.
    for (const ast of new Set([revisions.saved, ...[...revisions.past, revisions.current, ...revisions.future].map(r => r.ast)])) {
      ast.root.children.find(n => n.name === "source").attributes["duration-ms"] = String(duration);
    }
    refresh();
  } else if (duration && !snapshot.source.durationMs && extent < duration) {
    extent = duration;
    $("scrub").max = String(extent);
    $("scrub").disabled = false;
    $("notice").textContent = "Scale uses player duration. Source metadata unchanged.";
    renderTracks();
    activeKeys.clear();
    updateTranscriptActivity();
  }
  let message = source.id ? "Player status · " + source.state :
    "Local file only. Confirm that it is the exact referenced recording edition. This preview does not verify identity or rights.";
  if (duration && snapshot.source?.durationMs != null && Math.abs(duration - snapshot.source.durationMs) > 100) {
    message += " Duration differs from the cited source. Timing may not match.";
  }
  if ($("media-status").textContent !== message) $("media-status").textContent = message;
  if (cursorMs !== source.currentTimeMs) setCursor(source.currentTimeMs);
}
function setCursor(ms, seek = false) {
  cursorMs = Math.max(0, Math.min(extent, Math.round(ms)));
  $("clock").textContent = clock(cursorMs);
  $("player-time").textContent = playerTime(cursorMs);
  $("scrub").value = String(cursorMs);
  $("scrub").setAttribute("aria-valuetext", clock(cursorMs) + " (" + playerTime(cursorMs) + ")");
  $("timeline").style.setProperty("--cursor", extent ? `${cursorMs / extent * 100}%` : "0%");
  updateTranscriptActivity();
  if (seek && playback?.ready && cursorMs <= (playback.durationMs ?? extent)) playback.seek(cursorMs);
}
function inspect(item) {
  selectedKey = item.key;
  revisions.current.key = selectedKey;
  const panel = $("inspector");
  panel.replaceChildren(el("h2", titleFor(item)), el("p", timeText(item.time), "muted"));
  const text = item.text;
  if (text !== null && text.trim()) panel.append(el("p", text.trim(), "note"));
  else if (item.textStatus === "omitted") panel.append(el("p", "Spoken text omitted.", "muted"));
  const fields = [["ID", item.id ?? "Not assigned"], ["Review", item.pending ? "Suggested (pending)" : item.reviewStatus],
    ["Certainty", item.certainty ?? "Unspecified"], ["Text", item.textStatus], ["Method", item.method], ["Annotator", item.annotator]];
  const dl = el("dl");
  const row = (key, value) => { if (value !== null && value !== undefined) dl.append(el("dt", key), el("dd", String(value))); };
  fields.forEach(([k, v]) => row(k, v));
  panel.append(dl);
  const node = indexDocument(documentAst).byKey.get(item.key).node;
  if (editable(node)) {
    const controls = el("div", undefined, "actions edit-controls");
    const edit = el("button", "Edit annotation");
    const remove = el("button", "Delete");
    edit.onclick = () => begin(item.key);
    remove.onclick = () => {
      if (drafting()) return feedback("Save or cancel the draft first.", true);
      if (confirm("Delete this observation and its contents?")) apply({ key: item.key, remove: true });
    };
    controls.append(edit, remove);
    panel.append(controls);
  }
  if (item.references.length) {
    panel.append(el("h3", "References"));
    for (const link of item.references) {
      const target = items.get(link.targetKey);
      const description = `${link.target} · ${link.kind ?? "unspecified"} · ${link.certainty ?? "uncertain/unspecified"}${link.pending ? " · pending" : ""} · ${link.resolution}`;
      const button = el(target ? "button" : "p", description, target ? "link-button" : "muted");
      if (target) button.addEventListener("click", () => select(target));
      panel.append(button);
    }
  }
  panel.append(el("h3", "Source attributes"));
  const raw = el("dl");
  for (const [k,v] of Object.entries(item.attributes)) raw.append(el("dt", k), el("dd", v));
  panel.append(raw);
  document.querySelectorAll(".event").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.key === selectedKey)));
  for (const [key, button] of lineButtons) button.setAttribute("aria-pressed", String(key === selectedKey));
}
function select(item) {
  inspect(item);
  if (item.time.kind === "interval") setCursor(item.time.startMs, true);
  if (item.time.kind === "point") setCursor(item.time.atMs, true);
  if ($("follow-transcript").checked && lineButtons.has(item.key)) {
    scrollTranscriptRows([lineButtons.get(item.key)]);
  }
}
function scrollTranscriptRows(buttons) {
  if (!buttons.length) return;
  const list = $("transcript-lines");
  const bounds = list.getBoundingClientRect();
  const first = buttons[0].getBoundingClientRect();
  const last = buttons.at(-1).getBoundingClientRect();
  // Scroll the transcript viewport only; never pull the whole page away
  // from the timeline/media. Show the active group when it fits.
  if (last.bottom - first.top > list.clientHeight) {
    if (first.top < bounds.top || first.top >= bounds.bottom) list.scrollTop += first.top - bounds.top;
  } else if (first.top < bounds.top) list.scrollTop += first.top - bounds.top;
  else if (last.bottom > bounds.bottom) list.scrollTop += last.bottom - bounds.bottom;
}
function updateTranscriptActivity({ follow = false } = {}) {
  const next = activeLineKeys(speechRows, cursorMs);
  const changed = next.size !== activeKeys.size || [...next].some(key => !activeKeys.has(key));
  const mark = (key, active) => {
    lineButtons.get(key)?.setAttribute("data-active", String(active));
    speechEvents.get(key)?.setAttribute("data-active", String(active));
  };
  for (const key of activeKeys) if (!next.has(key)) mark(key, false);
  for (const key of next) if (!activeKeys.has(key)) mark(key, true);
  activeKeys = next;
  const status = next.size ? `${next.size} active ${next.size === 1 ? "line" : "lines"}`
    : speechRows.length ? "No timed line at the playhead" : "No spoken lines documented";
  if ($("transcript-status").textContent !== status) $("transcript-status").textContent = status;
  if ($("follow-transcript").checked && (changed || follow)) {
    scrollTranscriptRows(speechRows.filter(({item}) => next.has(item.key)).map(({item}) => lineButtons.get(item.key)));
  }
}
function renderTranscript() {
  const result = transcriptRows(snapshot.tracks.find(track => track.id === "speech")?.items ?? [], snapshot.participants);
  speechRows = result.rows; speakerPresentation = result.speakers;
  lineButtons = new Map(); activeKeys = new Set();
  const list = $("transcript-lines");
  list.replaceChildren(); list.scrollTop = 0;
  for (const row of speechRows) {
    const { item, speaker, text, textNote, partial, seekable } = row;
    const button = el("button", undefined, "transcript-line");
    button.type = "button"; button.dataset.key = item.key; button.dataset.lineId = item.id ?? "";
    button.dataset.speaker = item.character ?? ""; button.dataset.speakerColor = String(speaker.color);
    button.dataset.active = "false"; button.setAttribute("aria-pressed", "false");
    const meta = el("span", undefined, "line-meta");
    meta.append(el("span", speaker.label, "line-speaker"),
      el("span", seekable ? clock(item.time.startMs) : item.time.kind === "untimed" ? "Untimed" : "Invalid time", "line-time"));
    button.append(meta);
    button.append(el("span", textNote ?? text.trim(), textNote ? "line-text text-unavailable" : "line-text"));
    const flags = el("span", undefined, "line-flags");
    if (partial) flags.append(el("span", "Partial text", "line-flag"));
    if (item.pending) flags.append(el("span", "Suggested", "line-flag"));
    flags.append(el("span", "Active", "line-active"), el("span", "Selected", "line-selected"));
    button.append(flags);
    button.title = seekable ? timeText(item.time) + " · Jump to start" : "Inspect without moving playhead";
    button.addEventListener("click", () => seekable ? select(item) : inspect(item));
    list.append(button); lineButtons.set(item.key, button);
  }
}
function renderTrackRow(track, observations, { group, subtrack = false } = {}) {
  const row = el("div", undefined, subtrack ? "track speech-subtrack" : "track");
  const label = el("div", subtrack ? group.label : track.label, "track-label");
  if (group) {
    row.dataset.speaker = group.character ?? "";
    row.dataset.speakerColor = String(speakerPresentation.get(group.character)?.color ?? 0);
    if (!subtrack) label.append(el("small", group.label, "speaker-name"));
  }
  const { placements, rowCount } = layoutTimedItems(observations, extent, { speech: track.id === "speech" });
  const unplotted = observations.length - placements.length;
  label.append(el("small", placements.length + " timed" + (unplotted ? ` · ${unplotted} not plotted` : "")));
  const lane = el("div", undefined, "track-lane");
  for (const { item, start, end, line } of placements) {
    const button = el("button", item.time.kind === "point" ? "" : titleFor(item), "event");
    button.type = "button"; button.dataset.key=item.key; button.dataset.track=track.id;
    button.dataset.pending=String(item.pending); button.dataset.status=item.status ?? "";
    button.dataset.time=item.time.kind;
    if (track.id === "speech") {
      button.dataset.active = "false";
      speechEvents.set(item.key, button);
    }
    button.setAttribute("aria-label", titleFor(item) + " · " + timeText(item.time));
    button.setAttribute("aria-pressed", "false"); button.title=button.getAttribute("aria-label");
    button.style.setProperty("--start", (extent ? start/extent*100 : 0)+"%");
    button.style.setProperty("--width", (extent ? (end-start)/extent*100 : 0)+"%");
    button.style.setProperty("--row", (line*27+5)+"px");
    button.addEventListener("click", ()=>select(item)); lane.append(button);
  }
  lane.style.minHeight=Math.max(32,rowCount*27+10)+"px";
  row.append(label,lane);
  return row;
}
function renderTracks() {
  const timeline = $("timeline-tracks");
  speechEvents.clear();
  timeline.replaceChildren(); $("untimed").replaceChildren();
  const ruler = el("div", undefined, "track ruler");
  ruler.append(el("div", "Source time", "track-label"));
  const ticks = el("div", undefined, "track-lane");
  const dualScale = extent >= 60000;
  ticks.classList.toggle("dual-scale", dualScale);
  for (let n=0;n<=4;n++) {
    const tick = el("span", (extent*n/4000).toFixed(2) + "s", "tick");
    if (dualScale) tick.append(el("span", playerTime(extent * n / 4), "tick-time"));
    tick.style.left = n*25+"%"; ticks.append(tick);
  }
  ruler.append(ticks); timeline.append(ruler);
  let untimedCount=0;
  for (const track of snapshot.tracks) {
    if (track.id === "speech") {
      const groups = speechGroups(track.items, snapshot.participants);
      if (groups.length > 1) {
        const heading = el("div", undefined, "track speech-heading");
        heading.append(el("div", track.label, "track-label"), el("div", undefined, "track-lane"));
        timeline.append(heading);
        for (const group of groups) {
          timeline.append(renderTrackRow(track, group.items, { group, subtrack: true }));
        }
      } else {
        timeline.append(renderTrackRow(track, track.items, { group: groups[0] }));
      }
    } else {
      timeline.append(renderTrackRow(track, track.items));
    }
    for (const item of track.items.filter(item => !isPlottable(item))) {
      untimedCount++;
      const button=el("button", titleFor(item) + " · " + timeText(item.time), "untimed-button");
      button.type="button"; button.addEventListener("click",()=>select(item)); $("untimed").append(button);
    }
  }
  $("untimed-summary").textContent=`Untimed / unplottable annotations (${untimedCount})`;
  $("untimed-panel").hidden=untimedCount===0;
}
function show(xml, label, newVideo = null, keepLocal = false) {
  const ast=parseJml(xml);
  if (ast.root.name !== "transcript") throw new Error("Workbench requires a transcript");
  if ((revisions?.dirty || drafting()) && !confirm("Discard unsaved changes and open another transcript?")) {
    $("fixture").value = fixtureChoice;
    if (newVideo) detachMedia();
    return false;
  }
  resetDraft();
  feedback("");
  revisions = new History(ast);
  fixtureChoice = newVideo || !["calendar-a","calendar-b","package","duo"].includes(label) ? "local" : label;
  $("fixture").value = fixtureChoice;
  if (!newVideo && !keepLocal) detachMedia();
  blankId = newVideo;
  cursorMs = 0;
  refresh();
  return true;
}
function refresh() {
  documentAst = revisions.current.ast;
  snapshot = projectTranscript(documentAst);
  $("undo").disabled = drafting() || !revisions.past.length;
  $("redo").disabled = drafting() || !revisions.future.length;
  $("save-source").disabled = drafting();
  $("revision").textContent = revisions.dirty ? "Unsaved changes" : "";
  items=new Map(snapshot.tracks.flatMap(track=>track.items).map(item=>[item.key,item]));
  const ends=Array.from(items.values(), item=>item.time.kind==="interval"?item.time.endMs:item.time.kind==="point"?item.time.atMs:0);
  let observedEnd=0; for (const end of ends) observedEnd=Math.max(observedEnd,end);
  extent=Math.max(snapshot.source?.durationMs ?? playback?.durationMs ?? 0,observedEnd);
  $("title").textContent=snapshot.source?.title || snapshot.id || "Transcript";
  $("source").textContent=snapshot.source ? `${snapshot.source.uri} · Edition: ${snapshot.source.edition}` : "No unique source edition declared.";
  const ctx = snapshot.performanceContext[0] || {};
  $("context").textContent=[ctx["venue-type"],ctx.setting,ctx.occasion, snapshot.recordingContext[0]?.format].filter(Boolean).join(" · ");
  const flags=[ "Parsing is not schema/semantic validation." ];
  if (snapshot.source?.uri?.startsWith("urn:jml:synthetic:")) flags.push("Synthetic example — no associated recording.");
  if (!extent) flags.push("No source duration or timed observations.");
  else if (snapshot.source?.durationMs == null) flags.push("Scale ends at latest plotted observation, not recording length.");
  else if (observedEnd > snapshot.source.durationMs) flags.push("An annotation exceeds the declared source duration.");
  if(snapshot.diagnostics.length) flags.push(`${snapshot.diagnostics.length} projection warning(s).`);
  $("notice").textContent=flags.join(" ");
  $("scrub").max=String(extent || 1); $("scrub").disabled=!extent;
  $("inspector").replaceChildren(el("p","Select an observation to inspect its details.","muted"));
  selectedKey=null;
  renderTranscript(); renderTracks(); setCursor(cursorMs);
  if (items.has(revisions.current.key)) inspect(items.get(revisions.current.key));
  preview();
}
async function loadFixture(name) {
  const generation=++loadGeneration;
  try {
    const response=await fetch(fixtureBase + name + ".jml");
    if(!response.ok) throw new Error("Unable to load example.");
    const xml=await response.text();
    if(generation===loadGeneration) show(xml,name);
  } catch(error) { if(generation===loadGeneration) $("notice").textContent=`Unable to load: ${error.message}. Previous view retained.`; }
}
$("fixture").addEventListener("change",e=>loadFixture(e.target.value));
$("jml-file").addEventListener("change",async e=>{
  const file=e.target.files[0]; if(!file) return;
  const generation=++loadGeneration;
  if(file.size > 10*1024*1024) { $("notice").textContent="JML file exceeds the 10 MB preview limit."; return; }
  try { const xml=await file.text(); if(generation===loadGeneration) { show(xml,"local"); } }
  catch(error) { if(generation===loadGeneration) $("notice").textContent=`Unable to load: ${error.message}. Previous view retained.`; }
  finally { e.target.value=""; }
});
// Keep native range semantics and keyboard input, but map pointer gestures
// directly to the shared plot bounds, without browser-specific thumb insets.
const scrub = $("scrub");
let scrubPointer = null;
function seekPointer(event) {
  const { left, width } = $("scrub-lane").getBoundingClientRect();
  setCursor(timeAtPosition(event.clientX, left, width, extent), true);
}
scrub.addEventListener("input", e => setCursor(Number(e.target.value), true));
scrub.addEventListener("pointerdown", event => {
  if (scrub.disabled || !event.isPrimary || event.button !== 0) return;
  event.preventDefault();
  scrub.focus({ preventScroll: true });
  scrubPointer = event.pointerId;
  scrub.setPointerCapture(scrubPointer);
  seekPointer(event);
});
scrub.addEventListener("pointermove", event => {
  if (event.pointerId === scrubPointer) seekPointer(event);
});
scrub.addEventListener("pointerup", event => {
  if (event.pointerId !== scrubPointer) return;
  seekPointer(event);
  scrubPointer = null;
});
for (const type of ["pointercancel", "lostpointercapture"]) {
  scrub.addEventListener(type, event => {
    if (event.pointerId === scrubPointer) scrubPointer = null;
  });
}
$("follow-transcript").addEventListener("change",()=>updateTranscriptActivity({ follow: true }));
$("media-file").addEventListener("change",e=>{
  const file=e.target.files[0]; if(!file || !snapshot) return;
  openPanel(false);
  playback = localSource(media, file, sync, message => { $("media-status").textContent = message; });
});
$("connect").addEventListener("input", event => {
  if (event.target !== $("confirm")) $("confirm").checked = false;
  $("video-error").textContent = "";
});
$("connect").addEventListener("submit", event => {
  event.preventDefault();
  const id = videoId($("video-url").value.trim());
  const create = $("mode").value === "new";
  if (!id || (!create && videoId(snapshot?.source?.uri) !== id)) {
    $("video-error").textContent = !id ? "Enter a single HTTPS YouTube video URL without a playlist." :
      "This transcript does not cite that video. Choose a matching edition or create a new transcript.";
    return;
  }
  ++loadGeneration;
  openPanel(true);
  let initializing = true;
  playback = youtubeSource($("youtube"), id, source => {
    if (initializing) {
      initializing = false;
      if (create) {
        if (!show(blankTranscript(id, source.durationMs), id, id)) return;
        $("fixture").value = "local";

      } else if (cursorMs) { source.seek(cursorMs); return; }
    }
    sync(source);
  }, message => { $("media-status").textContent = message; });
});
$("local-take").onsubmit = event => {
  event.preventDefault();
  const edition = value("edition").trim();
  if (!edition || !playback?.durationMs || playback.id) return feedback("Wait for local media and name the edition.", true);
  const id = crypto.randomUUID();
  const ast = parseJml('<transcript version="0.2" id="take-' + id + '"><source id="media" uri="urn:uuid:' + id + '" edition="local"/></transcript>');
  Object.assign(ast.root.children[0].attributes, { edition, "duration-ms": String(playback.durationMs) });
  ++loadGeneration;
  if (show(serializeJml(ast), "local", null, true)) {
    playback.pause();
    playback.seek(0);
    $("local-take").hidden = true;
  }
};
const drafting = () => !$("draft").hidden;
const value = id => $(id).value;
function feedback(message, error = false) {
  $("feedback").classList.toggle("error", error);
  $("feedback").textContent = message;
}
function resetDraft() {
  $("draft").hidden = true;
  $("draft").reset();
  $("range-preview").hidden = true;
  editing = null;
  lockedText = false;
  $("save-source").disabled = !revisions;
  $("undo").disabled = !revisions?.past.length;
  $("redo").disabled = !revisions?.future.length;
}
function preview() {
  const range = $("range-preview");
  range.hidden = !drafting() || !extent || !value("start") || +value("start") > extent;
  if (range.hidden) return;
  const start = Math.max(0, +value("start"));
  const end = value("kind") === "capture-issue" ? start : Math.min(extent, +value("end"));
  range.style.left = start / extent * 100 + "%";
  range.style.width = Math.max(0, end - start) / extent * 100 + "%";
}
function fields() {
  const point = value("kind") === "capture-issue";
  const speech = value("kind") === "line";
  $("start-label").textContent = point ? "At (ms)" : "In (ms)";
  $("end-field").hidden = $("who-field").hidden = point;
  $("new-field").hidden = $("role-field").hidden = point || !!value("who");
  $("response-field").hidden = point || speech;
  $("description-field").hidden = !point;
  $("words").hidden = !speech || lockedText;
  $("protected").hidden = !lockedText;
  $("speech").disabled = $("omitted").checked;
  preview();
}
function begin(key = null, kind = "line") {
  if (drafting()) return feedback("Save or cancel the draft first.", true);
  resetDraft();
  editing = key;
  const node = key && indexDocument(documentAst).byKey.get(key).node;
  const a = node?.attributes ?? {};
  $("draft").hidden = false;
  $("save-source").disabled = $("undo").disabled = $("redo").disabled = true;
  $("kind").value = node?.name ?? kind;
  $("kind").disabled = !!key || kind === "capture-issue";
  $("kind").querySelector('[value="capture-issue"]').disabled = value("kind") !== "capture-issue";
  $("start").value = a["at-ms"] ?? a["start-ms"] ?? "";
  $("end").value = a["end-ms"] ?? "";
  $("description").value = a.description ?? "";
  $("who").replaceChildren(new Option("New participant…", ""));
  for (const person of snapshot.participants) $("who").add(new Option(person.name || person.id, person.id));
  $("who").value = a.character ?? "";

  if (key) {
    playback?.pause();
    lockedText = node.name === "line" && !simpleLine(node);
    $("speech").value = node.children.map(child => child.value ?? "").join("");
    $("omitted").checked = a["text-status"] === "omitted";
    $("response").value = a.type ?? "laughter";
    $("start").focus();
  }
  feedback("");
  fields();
}
$("draft").oninput = fields;
$("kind").onchange = () => {
  const role = value("kind") === "audience-response" ? "audience" : "performer";
  $("role").value = role;
  const candidates = snapshot.participants.filter(p => p.role === role);
  $("who").value = candidates.length === 1 ? candidates[0].id : "";
  fields();
};
function apply(data) {
  try {
    const limit = snapshot.source?.durationMs ?? playback?.durationMs;
    const next = changeDocument(documentAst, data, limit);
    serializeJml(next.ast);
    revisions.commit(next);
    resetDraft();
    refresh();
    feedback(data.remove ? "Deleted. Undo to restore." : "Annotation saved in this session. Download JML to keep it.");
    $("author").focus({ preventScroll: true });
  } catch (error) { feedback(error.message, true); }
}
$("draft").onsubmit = event => {
  event.preventDefault();
  apply({ key: editing, kind: value("kind"), start: value("start"), end: value("end"),
    character: value("who"), name: value("person"), role: value("role"),
    text: value("speech"), omitted: $("omitted").checked, response: value("response"), description: value("description") });
};
$("cancel").onclick = () => {
  resetDraft();
  feedback("Draft canceled.");
  $("author").focus({ preventScroll: true });
};
function mark(action) {
  if (!snapshot) return;
  if (playback && !playback.id && snapshot.source?.uri?.startsWith("urn:jml:synthetic:")) {
    return feedback("Name the local edition and create a new transcript before marking this recording.", true);
  }
  if (playback && (!playback.ready || playback.seeking || playback.state === "buffering")) {
    return feedback("Wait for playback or seeking to settle, or detach the player.", true);
  }
  const ms = playback ? playback.currentTimeMs : cursorMs;
  if (!Number.isSafeInteger(ms) || ms < 0) return feedback("Source time unavailable.", true);
  if (action === "point" && drafting()) return feedback("Save or cancel the draft first.", true);
  if (action === "mark-out" && (!drafting() || !value("start") || value("kind") === "capture-issue")) {
    return feedback("Mark in before marking out.", true);
  }
  if (!drafting()) begin(null, action === "point" ? "capture-issue" : "line");
  if (action !== "mark-in") playback?.pause();
  $(action === "mark-out" ? "end" : "start").value = ms;
  setCursor(ms);
  fields();
  feedback((action === "mark-out" ? "Out" : action === "point" ? "Recording edit" : "In") + " at " + clock(ms));
}
for (const id of ["mark-in", "mark-out", "point"]) $(id).onclick = () => mark(id);
for (const id of ["undo","redo"]) $(id).onclick = () => {
  revisions.move(id === "redo");
  refresh();
  feedback(id === "redo" ? "Change restored." : "Change undone.");
};
$("toggle").onclick = async () => {
  if (!playback?.ready) return;
  try {
    if (["playing","buffering"].includes(playback.state)) playback.pause();
    else await playback.play();
  } catch { feedback("Use the player's controls to resume playback.", true); }
};
$("back").onclick = () => setCursor(cursorMs - 100, true);
$("ahead").onclick = () => setCursor(cursorMs + 100, true);
document.addEventListener("keydown", event => {
  if (event.target === scrub && ["i","o","p"].includes(event.key.toLowerCase()) &&
      !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat && !event.isComposing) {
    event.preventDefault();
    mark(({ i:"mark-in", o:"mark-out", p:"point" })[event.key.toLowerCase()]);
    $("author").focus({ preventScroll:true });
    return;
  }
  if (!snapshot || event.defaultPrevented || event.isComposing || event.altKey ||
      event.target.isContentEditable || event.target.closest("input, textarea, select, video, iframe, summary")) return;
  const key = event.key.toLowerCase();
  const modified = event.ctrlKey || event.metaKey;
  if (modified && key !== "z") return;
  if (event.target.closest("button") && [" ", "enter"].includes(key)) return;
  const id = modified ? (event.shiftKey ? "redo" : "undo") :
    ({ " ": "toggle", i: "mark-in", o: "mark-out", p: "point",
      enter: drafting() && "commit", escape: drafting() && "cancel" })[key];
  if (key === "arrowleft" || key === "arrowright") {
    event.preventDefault();
    setCursor(cursorMs + (key === "arrowleft" ? -1 : 1) * (event.shiftKey ? 1000 : 100), true);
  } else if (id && typeof id === "string") {
    event.preventDefault();
    if (!event.repeat) {
      $(id).click();
      if (id === "mark-in" || id === "mark-out" || id === "point") $("author").focus({ preventScroll:true });
    }
  }
});
$("save-source").onclick = () => {
  try {
    const link = el("a");
    link.href = URL.createObjectURL(new Blob([serializeJml(documentAst)], { type: "application/xml" }));
    link.download = snapshot.id + ".jml";
    try { link.click(); } finally { setTimeout(() => URL.revokeObjectURL(link.href), 1000); }
    revisions.saved = documentAst;
    $("revision").textContent = "";
    feedback("Download requested. Check the file before leaving.");
  } catch (error) { feedback("Download failed. " + error.message, true); }
};
window.addEventListener("beforeunload", event => {
  if (revisions?.dirty || drafting()) { event.preventDefault(); event.returnValue = true; }
});
$("detach").addEventListener("click",detachMedia);
window.addEventListener("pagehide",detachMedia);
loadFixture("calendar-a");
