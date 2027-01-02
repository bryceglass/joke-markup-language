import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readdirSync, readFileSync } from "node:fs";
import { parseJml, serializeJml } from "../../packages/parser/index.js";
import { timeOf, extractLines, projectTranscript } from "../../packages/model/index.js";
import { speechGroups, layoutTimedItems, timeAtPosition, playerTime } from "../../apps/annotator/timeline-layout.js";
import { transcriptRows, activeLineKeys } from "../../apps/annotator/transcript-view.js";

test("player time shows completed seconds, including minute and hour boundaries", () => {
  for (const [ms, expected] of [[0,"0:00"], [59999,"0:59"], [60000,"1:00"],
    [83875,"1:23"], [3599999,"59:59"], [3600000,"1:00:00"], [3723000,"1:02:03"]]) {
    assert.equal(playerTime(ms), expected);
  }
});

const root=new URL("../../",import.meta.url);
const fixtureRoot="proposals/examples/transcript-analysis/";
const xml=path=>readFileSync(new URL(path,root),"utf8");

// Test-only adapter implementing the narrow native DOM interface used by
// parseJml. Native browser integration is exercised separately by Playwright.
class TestDOMParser {
  parseFromString(source) {
    const data=JSON.parse(execFileSync(process.env.PYTHON || "python",[
      fileURLToPath(new URL("minidom-adapter.py",import.meta.url))
    ],{input:source,encoding:"utf8",maxBuffer:30*1024*1024}));
    if(!data.ok) throw new Error(data.message);
    function hydrate(n) {
      n.childNodes.forEach(hydrate);
      if(n.nodeType===1) n.getAttribute=key=>n.attributes.find(a=>a.name===key)?.value??null;
    }
    data.childNodes.forEach(hydrate);
    return {
      documentElement:data.childNodes.find(n=>n.nodeType===1),
      doctype:data.childNodes.find(n=>n.nodeType===10)??null,
      childNodes:data.childNodes,
      getElementsByTagNameNS:()=>[],
    };
  }
}
const parse=text=>parseJml(text,{DOMParser:TestDOMParser});
const view=path=>projectTranscript(parse(xml(fixtureRoot+path+".jml")));
const track=(data,id)=>data.tracks.find(t=>t.id===id).items;

test("all nine original/migrated/valid fixtures preserve the full logical XML tree and JSON round trip",()=>{
  const names=attr=>readdirSync(new URL(attr,root)).filter(p=>p.endsWith(".jml")).map(p=>attr+p);
  const paths=[...names(fixtureRoot),...names("tests/fixtures/v02/valid/"),"examples/v0.2/smart-porch.jml"];
  assert.equal(paths.length,9);
  for(const path of paths) {
    const ast=parse(xml(path));
    assert.deepEqual(JSON.parse(JSON.stringify(ast)),ast,path);
    assert.deepEqual(parse(serializeJml(ast)),ast,path);
  }
});
test("mixed dialogue, entities, CDATA, tails, and document comments/PIs survive; metadata not spoken",()=>{
  const ast=parse('<?xml version="1.0"?><?note before?><routine id="r" version="0.2"><line character="c">Before &amp; <setup>middle<delivery pace="slow"> words</delivery></setup><!--test--><![CDATA[ <ok> ]]><pause ms="500"/><punch>after<reference target="#x" type="internal"/> tail</punch>.</line></routine><!--after-->');
  assert.deepEqual(parse(serializeJml(ast)),ast);
  assert.equal(ast.beforeRoot[0].type,"pi");
  assert.equal(ast.afterRoot[0].type,"comment");
  assert.equal(extractLines(ast)[0].text,"Before & middle words <ok> after tail.");
});
test("DTD/namespace/malformed XML/version gates are separate from schema checks",()=>{
  for(const [source,code] of [
    ['<routine id="r" version="0.2"><line></routine>',"XML"],
    ['<!DOCTYPE routine [<!ENTITY x SYSTEM "https://example.invalid/x">]><routine id="r" version="0.2"/>',"DOCTYPE"],
    ['<routine xmlns="urn:test" id="r" version="0.2"/>',"NAMESPACE"],
    ['<routine id="r" version="0.2"><line xmlns:z="urn:test" z:external="x"/></routine>',"NAMESPACE"],
    ['<routine id="r" version="0.1"/>',"VERSION"],
    ['<analysis version="0.2"/>',"ROOT"],
    ['<?xml version="1.1"?><routine id="r" version="0.2"/>',"XML_VERSION"],
    ['<routine id="r" version="0.2"><line character="c">&notDefined;</line></routine>',"XML"],
  ]) assert.throws(()=>parse(source),{code},source);
  const ast=parse('<routine id="r" version="0.2"><unknown unrecognized="retained"/></routine>');
  assert.equal(ast.root.children[0].attributes.unrecognized,"retained");
  const literal=parse('<routine version="0.2" id="r"><!-- <!DOCTYPE routine> --><line character="c"><![CDATA[<!DOCTYPE routine>]]></line></routine>');
  assert.equal(extractLines(literal)[0].text,"<!DOCTYPE routine>");
});
test("routine does not become a transcript timeline",()=>{
  const script=parse(xml(fixtureRoot+"calendar-script.jml"));
  assert.equal(extractLines(script)[0].profile,"routine");
  assert.throws(()=>projectTranscript(script),/requires a transcript/);
  assert.equal(extractLines(script)[0].attributes["start-ms"],undefined);
});
test("two observed takes retain separate timing and optional audience linkage",()=>{
  const a=view("calendar-a"),b=view("calendar-b");
  assert.equal(a.source.durationMs,6500);
  assert.equal(a.materialRef,b.materialRef);
  assert.deepEqual(track(a,"timing")[0].time,{kind:"interval",startMs:1800,endMs:2350});
  assert.deepEqual(track(b,"timing")[0].time,{kind:"interval",startMs:1800,endMs:2850});
  assert.equal(track(a,"audience")[0].status,"present");
  assert.equal(track(a,"audience")[0].references[0].resolution,"local");
  assert.equal(track(a,"audience")[0].references[0].certainty,null);
  assert.equal(track(b,"audience")[0].references.length,0);
  assert.equal(track(a,"audience")[0].reviewStatus,"unspecified");
});
test("independent callback link certainty and capture track survive",()=>{
  const v=view("package"),item=track(v,"structure").find(i=>i.id==="cb");
  assert.deepEqual(item.references.map(r=>[r.target,r.certainty,r.pending,r.resolution]),[
    ["#phrase","high",false,"local"],["#tag1","low",true,"local"]
  ]);
  assert.equal(track(v,"physical")[0].label,"prop-interaction");
  assert.equal(track(v,"capture")[0].attributes.channel,"visual");
  assert.equal(track(v,"capture")[0].status,"unavailable");
});
test("speech overlap, explicit absence, omitted/partial words, coverage, edit point and unknown permissions",()=>{
  const v=view("duo");
  assert.equal(track(v,"speech")[0].time.endMs,2000);
  assert.equal(track(v,"speech")[1].time.startMs,1800);
  assert.equal(track(v,"speech").find(i=>i.id==="heckle").text,null);
  assert.equal(track(v,"speech").find(i=>i.id==="l5").textStatus,"partial");
  assert.deepEqual(track(v,"speech").find(i=>i.id==="l5").time,{kind:"untimed"});
  assert.equal(track(v,"audience").find(i=>i.id==="no-laugh").status,"absent");
  assert.equal(track(v,"coverage").find(i=>i.id==="visual-review").status,"unavailable");
  assert.deepEqual(track(v,"capture").find(i=>i.id==="edit").time,{kind:"point",atMs:8100});
  assert.equal(v.usage[0].permissions[0].status,"unknown");
});
test("inherit provenance without borrowing label certainty; ambiguity and unresolved/remote links remain explicit",()=>{
  const ast=parse('<transcript id="t" version="0.2" certainty="medium" review-status="suggested"><participants><participant id="c" role="performer"/></participants><line id="dup" character="c">A</line><line id="dup" character="c">B</line><line character="c" review-status="reviewed"><callback certainty="high">Again<reference type="internal" target="#dup"/><reference type="contextual" target="https://example.invalid/source"/><reference type="internal" target="#missing"/></callback></line></transcript>');
  const v=projectTranscript(ast);
  assert.deepEqual(v.links.map(r=>[r.resolution,r.certainty,r.pending]),[
    ["ambiguous","medium",true],["external","medium",true],["unresolved","medium",true]
  ]);
  assert.equal(v.diagnostics[0].code,"AMBIGUOUS_ID");
  assert.equal(track(v,"speech")[2].pending,true);
});
test("no invented or coerced timing",()=>{
  assert.deepEqual(timeOf({}),{kind:"untimed"});
  for(const a of [{"start-ms":"0"},{"start-ms":"0","end-ms":""},{"start-ms":"0","end-ms":"0"},{"start-ms":"0","end-ms":"9007199254740992"},{"start-ms":"0","end-ms":"1e3"},{"at-ms":"1","end-ms":"2"}]) {
    assert.deepEqual(timeOf(a),{kind:"invalid"},JSON.stringify(a));
  }
  assert.deepEqual(timeOf({"at-ms":"0"}),{kind:"point",atMs:0});
});
test("serializer escapes changed content and rejects invalid names",()=>{
  const ast=parse('<routine id="r" version="0.2"><line character="c">First</line></routine>');
  const line=ast.root.children[0];
  line.children[0].value='A < B & "C"\r';
  line.attributes.character='c" &\t\n';
  const decoded=parse(serializeJml(ast));
  assert.equal(decoded.root.children[0].children[0].value,'A < B & "C"\r');
  assert.equal(decoded.root.children[0].attributes.character,'c" &\t\n');
  line.name='line><fake';
  assert.throws(()=>serializeJml(ast),{code:"XML_NAME"});
});

test("Dialogue speakers retain fixed, separately labeled slices throughout the performance",()=>{
  const v=view("duo");
  const groups=speechGroups(track(v,"speech"),v.participants);
  assert.deepEqual(groups.map(g=>[g.character,g.label]),[
    ["a","a · First comic"],["b","b · Second comic"],["crowd","crowd"]
  ]);
  assert.deepEqual(groups.map(g=>g.items.map(i=>i.id)),[["l1","l3","l5"],["l2","l4"],["heckle"]]);
  const layouts=groups.map(g=>layoutTimedItems(g.items,v.source.durationMs,{speech:true}));
  assert.deepEqual(layouts.map(l=>l.placements.map(p=>[p.item.id,p.line,p.start,p.end])),[
    [["l1",0,400,2000],["l3",0,3400,4200]],
    [["l2",0,1800,3300],["l4",0,4400,5700]],
    [["heckle",0,6000,6500]]
  ]);
});
test("speaker layout handles many speakers, untimed lines, duplicate display names and missing declarations",()=>{
  const make=(character,id,startMs,endMs)=>({character,id,time:startMs==null?{kind:"untimed"}:{kind:"interval",startMs,endMs}});
  const observations=[
    make("b","b1",0,100),make("x","x1",5,20),make(null,"u",10,50),
    make("a","a1",100,200),make("b","b2",110,200),make("z","z1",null,null)
  ];
  const groups=speechGroups(observations,[{id:"a",name:"Same"},{id:"b",name:"Same"},{id:"silent"}]);
  assert.deepEqual(groups.map(g=>g.character),["a","b","x","z",null]);
  assert.deepEqual(groups.map(g=>g.label),["a · Same","b · Same","x","z","Unspecified speaker"]);
  assert.equal(groups.flatMap(g=>g.items).length,observations.length);
  assert.equal(layoutTimedItems(groups[3].items,200,{speech:true}).rowCount,0);
  // Adjacent, very short observations must not change a speaker's lane.
  const adjacent=[make("a","short1",0,1),make("a","short2",1,2)];
  assert.deepEqual(layoutTimedItems(adjacent,1000,{speech:true}).placements.map(p=>p.line),[0,0]);
});
test("overlapping observations from one speaker can stack locally, not displace other speakers",()=>{
  const line=(character,id,startMs,endMs)=>({character,id,time:{kind:"interval",startMs,endMs}});
  const observations=[line("a","a1",0,80),line("a","a2",20,50),line("b","b1",25,90),line("b","b2",100,120)];
  const groups=speechGroups(observations,[{id:"a"},{id:"b"}]);
  assert.deepEqual(groups.map(g=>layoutTimedItems(g.items,120,{speech:true}).placements.map(p=>p.line)),[[0,1],[0,0]]);
  assert.deepEqual(groups.map(g=>layoutTimedItems(g.items,120,{speech:true}).rowCount),[2,1]);
});

test("synchronized transcript preserves overlapping lines, document reading order and speaker colors",()=>{
  const v=view("duo");
  const speech=track(v,"speech");
  const {rows,speakers}=transcriptRows(speech,v.participants);
  assert.deepEqual(rows.map(r=>r.item.id),["l1","l2","l3","l4","heckle","l5"]);
  assert.deepEqual(rows.map(r=>r.speaker.color),[0,1,0,1,2,0]);
  assert.equal(speakers.get("b").label,"b · Second comic");
  const active=ms=>rows.filter(r=>activeLineKeys(rows,ms).has(r.item.key)).map(r=>r.item.id);
  assert.deepEqual(active(0),[]);
  assert.deepEqual(active(400),["l1"]);
  assert.deepEqual(active(1800),["l1","l2"]);
  assert.deepEqual(active(1999),["l1","l2"]);
  assert.deepEqual(active(2000),["l2"]);
  assert.deepEqual(active(3300),[]);
  assert.deepEqual(active(6000),["heckle"]);
  assert.deepEqual(active(6500),[]);
  assert.deepEqual(active(8400),[]);
});
test("transcript text status and seekability are independent of whether a line has words",()=>{
  const v=view("duo");
  const {rows}=transcriptRows(track(v,"speech"),v.participants);
  const omitted=rows.find(r=>r.item.id==="heckle");
  assert.equal(omitted.text,null);
  assert.equal(omitted.textNote,"Spoken text omitted");
  assert.equal(omitted.seekable,true);
  const partial=rows.find(r=>r.item.id==="l5");
  assert.equal(partial.partial,true);
  assert.match(partial.text,/That's one way/);
  assert.equal(partial.seekable,false);
  const blank={key:"blank",character:null,text:"",textStatus:"unspecified",time:{kind:"invalid"}};
  const invalid=transcriptRows([blank],[]).rows[0];
  assert.equal(invalid.textNote,"No text supplied");
  assert.equal(invalid.seekable,false);
  assert.equal(invalid.speaker.label,"Unspecified speaker");
  assert.equal(activeLineKeys([invalid],0).size,0);
  // A line with omitted text never leaks text into the display.
  assert.equal(transcriptRows([{...blank,text:"hidden",textStatus:"omitted"}],[]).rows[0].text,null);
});


test("scrubber maps pointer positions onto the plot axis, including bounds and resized or scrolled plots", () => {
  assert.equal(timeAtPosition(153, 153, 400, 12000), 0);
  assert.equal(timeAtPosition(353, 153, 400, 12000), 6000);
  assert.equal(timeAtPosition(553, 153, 400, 12000), 12000);
  assert.equal(timeAtPosition(100, 153, 400, 12000), 0);
  assert.equal(timeAtPosition(700, 153, 400, 12000), 12000);
  assert.equal(timeAtPosition(356, 156, 800, 12000), 3000);
  assert.equal(timeAtPosition(100, -100, 400, 12000), 6000);
  assert.equal(timeAtPosition(1, 0, 3, 1000), 333);
  assert.equal(timeAtPosition(100, 100, 0, 12000), 0);
  assert.equal(timeAtPosition(200, 100, 200, 0), 0);
});

import { videoId, blankTranscript, youtubeSource } from "../../apps/annotator/playback.js";

test("YouTube links normalize to one video and emit a source-only transcript", () => {
  const id = "TwcfDa0gEPQ";
  for (const path of ["youtu.be/", "www.youtube.com/watch?v=", "m.youtube.com/shorts/", "youtube.com/embed/"]) {
    assert.equal(videoId("https://" + path + id), id);
  }
  for (const path of ["youtu.be/short", "youtube.com.evil.org/watch?v="+id, "x@youtu.be/"+id,
    "youtu.be/"+id+"?list=abc", "youtube.com/watch?v="+id+"&v="+id, "youtu.be/"+id+"/extra"]) {
    assert.equal(videoId("https://" + path), null);
  }
  assert.throws(() => blankTranscript('bad"', 123));
  for (const duration of [null, 12345]) {
    const model = projectTranscript(parse(serializeJml(parse(blankTranscript(id, duration)))));
    assert.equal(model.source.durationMs, duration);
    assert.equal(model.source.uri, "https://www.youtube.com/watch?v=" + id);
    assert.equal(model.source.edition, "youtube:" + id);
    assert.equal(model.tracks.flatMap(t => t.items).length, 0);
  }
});

test("player readiness, clock, pending seek, errors, timeout and stale events", async t => {
  const container = { replaceChildren() {} };
  globalThis.document = { createElement: () => ({}) };
  globalThis.location = { origin: "http://localhost" };
  t.after(() => { delete globalThis.document; delete globalThis.location; });
  let events, seconds = 1.8002, target, destroyed = 0, last, error;
  class Player {
    constructor(node, options) {
      events = options.events;
      assert.equal(options.playerVars.autoplay, 0);
    }
    getDuration() { return 8.1; }
    getCurrentTime() { return seconds; }
    seekTo(ms) { target = ms; }
    destroy() { destroyed++; }
  }
  const connect = timeout => youtubeSource(container, "TwcfDa0gEPQ", s => { last = s.currentTimeMs; },
    message => { error = message; }, async () => ({ Player }), timeout);
  const source = connect();
  t.after(() => source.dispose());
  await Promise.resolve();
  assert.equal(source.ready, false);
  events.onReady();
  assert.equal(last, 1800);
  assert.equal(source.durationMs, 8100);
  source.seek(3000);
  assert.equal(target, 3);
  seconds = 2;
  events.onStateChange({ data: 3 });
  assert.equal(source.state, "buffering");
  assert.equal(last, 1800);
  seconds = 3;
  events.onStateChange({ data: 2 });
  assert.equal(last, 3000);
  events.onError({ data: 150 });
  assert.match(error, /Embedding disabled/);
  source.dispose();
  events.onReady();
  assert.equal(source.ready, false);
  assert.equal(destroyed, 1);
  connect(1);
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.match(error, /timed out/);
  assert.equal(destroyed, 2);
  connect().dispose();
  await Promise.resolve();
  assert.equal(destroyed, 2);
});

import { changeDocument, History } from "../../apps/annotator/document.js";

test("manual overlap, participant creation, omission and edit points round-trip", () => {
  const history = new History(parse(blankTranscript("TwcfDa0gEPQ", 8400)));
  const commit = draft => history.commit(changeDocument(history.current.ast, draft, 8400));
  commit({ kind:"line", name:"A", start:400, end:2000, text:"One & two" });
  commit({ kind:"line", name:"B", start:1800, end:3300, omitted:true });
  commit({ kind:"audience-response", name:"Crowd", role:"audience", response:"laughter", start:3300, end:4100 });
  for (const start of [0,8100]) commit({ kind:"capture-issue", start });
  const output = serializeJml(history.current.ast);
  const model = projectTranscript(parse(output));
  assert.equal(model.participants.length, 3);
  assert.equal(track(model,"speech")[1].textStatus,"omitted");
  const rows = transcriptRows(track(model,"speech"),model.participants).rows;
  assert.equal(activeLineKeys(rows,1800).size, 2);
  assert.equal(activeLineKeys(rows,2000).size, 1);
  assert.deepEqual(track(model,"capture").map(i=>i.time), [{kind:"point",atMs:0},{kind:"point",atMs:8100}]);
  assert.equal(model.diagnostics.length, 0);
  assert.equal(history.dirty, true);
  history.saved = history.current.ast;
  commit({ key:history.current.key, start:8000 });
  assert.match(serializeJml(history.current.ast), /at-ms="8000"/);
  history.move(false);
  assert.equal(history.dirty, false);
  assert.equal(serializeJml(history.current.ast), output);
  history.move(true);
  commit({ key:history.current.key, remove:true });
  assert.equal(track(projectTranscript(history.current.ast),"capture").length, 1);
  history.move(false);
  assert.equal(track(projectTranscript(history.current.ast),"capture").length, 2);
});

test("invalid changes are atomic, links are protected and retiming keeps markup", () => {
  const ast = parse(xml(fixtureRoot+"duo.jml"));
  const before = serializeJml(ast);
  const lines = track(projectTranscript(ast),"speech");
  for (const [start,end] of [[0,0],[3,1],[-1,2],[1,8401],["",2],[0,undefined],[1.2,2]]) {
    assert.throws(()=>changeDocument(ast, {kind:"line",name:"A",text:"Hi",start,end},8400));
  }
  assert.throws(()=>changeDocument(ast, {key:lines[1].key,remove:true}),/references/);
  const retimed = changeDocument(ast, {key:lines[0].key,character:"a",start:350,end:2000,text:"replace"},8400);
  assert.equal(serializeJml(retimed.ast),before.replace('start-ms="400"','start-ms="350"'));
  assert.equal(serializeJml(ast),before);
});
