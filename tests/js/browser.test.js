import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { timeOf, extractLines, projectTranscript } from "../../packages/model/index.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const examples = "proposals/examples/transcript-analysis";
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".jml": "application/xml" };
let server, browser, page, base;
const requestLog = [];
before(async () => {
  server = createServer(async (req,res)=>{
    try {
      const path=resolve(root,"."+decodeURIComponent(new URL(req.url,"http://localhost").pathname));
      if (!path.startsWith(resolve(root)+sep)) {res.writeHead(403).end();return;}
      const bytes=await readFile(path);
      res.writeHead(200,{"content-type":mime[extname(path)]||"text/plain"}).end(bytes);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  base=`http://127.0.0.1:${server.address().port}`;
  browser=await chromium.launch({headless:true, ...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {})});
  page=await browser.newPage();
  page.on("request",request=>requestLog.push(request.url()));
  await page.goto(base+"/apps/annotator/index.html");
  await page.waitForSelector(".event");
  await page.evaluate(async()=>{
    window.parser=await import("/packages/parser/index.js");
    window.model=await import("/packages/model/index.js");
  });
});
after(async()=>{
  if(browser) await browser.close();
  if(server) await new Promise(resolve=>server.close(resolve));
});

async function xml(path) { return readFile(resolve(root,path),"utf8"); }
async function parse(source) {
  return page.evaluate(source=>window.parser.parseJml(source),source);
}
async function browserRoundtrip(source) {
  return page.evaluate(source=>{
    const ast=window.parser.parseJml(source);
    const serialized=window.parser.serializeJml(ast);
    return {ast,roundtrip:window.parser.parseJml(serialized),serialized};
  },source);
}
test("Rosetta Stone, migrated routine, and valid fixtures round-trip structurally through native XML",async()=>{
  const fixtureNames=await readdir(resolve(root,"tests/fixtures/v02/valid"));
  const paths=[...(await readdir(resolve(root,examples))).filter(p=>p.endsWith(".jml")).map(p=>examples+"/"+p),
    "examples/v0.2/smart-porch.jml",...fixtureNames.filter(p=>p.endsWith(".jml")).map(p=>"tests/fixtures/v02/valid/"+p)];
  assert.equal(paths.length,9);
  for(const path of paths) {
    const {ast,roundtrip}=await browserRoundtrip(await xml(path));
    assert.deepEqual(roundtrip,ast,path);
    assert.deepEqual(JSON.parse(JSON.stringify(ast)),ast,path+" portable JSON");
  }
});
test("mixed text, tails, entities, CDATA, comments and PIs preserve order; reference and cue markup is not spoken",async()=>{
  const source='<\?xml version="1.0"\?><\?note before\?><routine id="r" version="0.2"><line character="c">Before &amp; <setup>middle<delivery pace="slow"> words</delivery></setup><!--test--><![CDATA[ <ok> ]]><pause ms="500"/><punch>after<reference target="#x" type="internal"/> tail</punch>.</line></routine><!--after-->';
  const {ast,roundtrip,serialized}=await browserRoundtrip(source);
  assert.deepEqual(ast,roundtrip);
  assert.equal(ast.beforeRoot[0].type,"pi");
  assert.equal(ast.afterRoot[0].type,"comment");
  assert.ok(serialized.includes("&amp;"));
  assert.equal(extractLines(ast)[0].text,"Before & middle words <ok> after tail.");
});
test("XML syntax, unsafe declarations, unsupported versions and namespaces rejected distinctly from schema checks",async()=>{
  const input=[
    ['<routine id="r" version="0.2"><line></routine>',"XML"],
    ['<!DOCTYPE routine [<!ENTITY x SYSTEM "https://example.invalid/x">]><routine id="r" version="0.2"/>',"DOCTYPE"],
    ['<routine xmlns="urn:test" id="r" version="0.2"/>',"NAMESPACE"],
    ['<routine id="r" version="0.2"><line xmlns:z="urn:test" z:external="x"/></routine>',"NAMESPACE"],
    ['<routine id="r" version="0.1"/>',"VERSION"],
    ['<analysis version="0.2"/>',"ROOT"],
    ['<?xml version="1.1"?><routine id="r" version="0.2"/>',"XML_VERSION"],
    ['<routine id="r" version="0.2"><line character="c">&notDefined;</line></routine>',"XML"],
  ];
  for(const [source,code] of input) {
    const result=await page.evaluate(source=>{try{window.parser.parseJml(source);return "no error";}catch(e){return e.code;}},source);
    assert.equal(result,code,source);
  }
  const ast=await parse('<routine id="r" version="0.2"><unknown unrecognized="retained"/></routine>');
  assert.equal(ast.root.children[0].attributes.unrecognized,"retained");
  assert.ok(!requestLog.some(url=>url.includes("example.invalid")));
  const literal=await parse('<routine version="0.2" id="r"><!-- <!DOCTYPE routine> --><line character="c"><![CDATA[<!DOCTYPE routine>]]></line></routine>');
  assert.equal(extractLines(literal)[0].text,"<!DOCTYPE routine>");
});
test("authored script is not turned into observed timing",async()=>{
  const script=await parse(await xml(examples+"/calendar-script.jml"));
  assert.equal(extractLines(script)[0].profile,"routine");
  assert.throws(()=>projectTranscript(script),/requires a transcript/);
  assert.equal(extractLines(script)[0].attributes["start-ms"],undefined);
});
test("takes preserve actual source-relative pauses, independent audience track and local links",async()=>{
  const a=projectTranscript(await parse(await xml(examples+"/calendar-a.jml")));
  const b=projectTranscript(await parse(await xml(examples+"/calendar-b.jml")));
  const track=(view,id)=>view.tracks.find(track=>track.id===id).items;
  assert.equal(a.source.durationMs,6500);
  assert.equal(a.materialRef,b.materialRef);
  assert.deepEqual(track(a,"timing")[0].time,{kind:"interval",startMs:1800,endMs:2350});
  assert.deepEqual(track(b,"timing")[0].time,{kind:"interval",startMs:1800,endMs:2850});
  const laughter=track(a,"audience")[0];
  assert.equal(laughter.status,"present");
  assert.equal(laughter.references[0].resolution,"local");
  assert.equal(track(b,"audience")[0].references.length,0);
  assert.equal(laughter.references[0].certainty,null);
  assert.equal(laughter.reviewStatus,"unspecified");
});
test("callback links are separately resolved with own certainty/pending status",async()=>{
  const view=projectTranscript(await parse(await xml(examples+"/package.jml")));
  const item=view.tracks.find(t=>t.id==="structure").items.find(i=>i.id==="cb");
  assert.deepEqual(item.references.map(r=>[r.target,r.certainty,r.pending,r.resolution]),[
    ["#phrase","high",false,"local"],["#tag1","low",true,"local"]
  ]);
  assert.equal(view.tracks.find(t=>t.id==="physical").items[0].label,"prop-interaction");
  const capture=view.tracks.find(t=>t.id==="capture").items[0];
  assert.equal(capture.attributes.channel,"visual");
  assert.equal(capture.status,"unavailable");
});
test("overlap, absence, omitted/partial text, coverage, edit points and uncertain permission survive projection",async()=>{
  const view=projectTranscript(await parse(await xml(examples+"/duo.jml")));
  const track=id=>view.tracks.find(t=>t.id===id).items;
  assert.equal(track("speech")[0].time.endMs,2000);
  assert.equal(track("speech")[1].time.startMs,1800);
  assert.equal(track("speech").find(i=>i.id==="heckle").text,null);
  assert.equal(track("speech").find(i=>i.id==="l5").textStatus,"partial");
  assert.deepEqual(track("speech").find(i=>i.id==="l5").time,{kind:"untimed"});
  assert.equal(track("audience").find(i=>i.id==="no-laugh").status,"absent");
  assert.equal(track("coverage").find(i=>i.id==="visual-review").status,"unavailable");
  assert.deepEqual(track("capture").find(i=>i.id==="edit").time,{kind:"point",atMs:8100});
  assert.equal(view.usage[0].permissions[0].status,"unknown");
});
test("pending ancestry, reference defaults, ambiguous and external identifiers never silently resolved",async()=>{
  const ast=await parse('<transcript id="t" version="0.2" certainty="medium" review-status="suggested"><participants><participant id="c" role="performer"/></participants><line id="dup" character="c">A</line><line id="dup" character="c">B</line><line character="c" review-status="reviewed"><callback certainty="high">Again<reference type="internal" target="#dup"/><reference type="contextual" target="https://example.invalid/source"/><reference type="internal" target="#missing"/></callback></line></transcript>');
  const view=projectTranscript(ast);
  assert.deepEqual(view.links.map(r=>[r.resolution,r.certainty,r.pending]),[["ambiguous","medium",true],["external","medium",true],["unresolved","medium",true]]);
  assert.equal(view.diagnostics[0].code,"AMBIGUOUS_ID");
  assert.equal(view.tracks.find(t=>t.id==="speech").items[2].pending,true);
  assert.ok(!requestLog.some(url=>url.includes("example.invalid")));
});
test("time conversion never coerces unknown or malformed evidence into a zero interval",()=>{
  assert.deepEqual(timeOf({}),{kind:"untimed"});
  for(const a of [{"start-ms":"0"},{"start-ms":"0","end-ms":""},{"start-ms":"0","end-ms":"0"},
    {"start-ms":"0","end-ms":"9007199254740992"},{"start-ms":"0","end-ms":"1e3"},{"at-ms":"1","end-ms":"2"}]) {
    assert.deepEqual(timeOf(a),{kind:"invalid"},JSON.stringify(a));
  }
  assert.deepEqual(timeOf({"at-ms":"0"}),{kind:"point",atMs:0});
});
test("serializer escapes edits and rejects malformed names/comments instead of injecting XML",async()=>{
  const result=await page.evaluate(()=>{
    const ast=window.parser.parseJml('<routine id="r" version="0.2"><line character="c">First</line></routine>');
    const line=ast.root.children[0];
    line.children[0].value='A < B & "C"\r';
    line.attributes.character='c" &\t\n';
    const decoded=window.parser.parseJml(window.parser.serializeJml(ast));
    line.name='line><fake';
    let code;try{window.parser.serializeJml(ast);}catch(e){code=e.code;}
    return {text:decoded.root.children[0].children[0].value,character:decoded.root.children[0].attributes.character,code};
  });
  assert.deepEqual(result,{text:'A < B & "C"\r',character:'c" &\t\n',code:"XML_NAME"});
});
test("preview loads local example, preserves overlapping lanes and exposes absent/capture/untimed observations",async()=>{
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.selectOption("#fixture","duo");
  await page.waitForFunction(()=>document.querySelector("#title")?.textContent.includes("Dialogue exchange"));
  const lines=page.locator('.event[data-track="speech"]');
  assert.equal(await lines.count(),5);
  const slices=page.locator(".speech-subtrack");
  assert.deepEqual(await slices.evaluateAll(rows=>rows.map(row=>row.dataset.speaker)),["a","b","crowd"]);
  assert.match(await slices.nth(0).innerText(),/First comic/);
  assert.match(await slices.nth(1).innerText(),/Second comic/);
  const positions=await lines.evaluateAll(nodes=>nodes.map(n=>({
    speaker:n.closest("[data-speaker]").dataset.speaker,
    top:n.getBoundingClientRect().top,
  })));
  const a=positions.filter(p=>p.speaker==="a"), b=positions.filter(p=>p.speaker==="b"), crowd=positions.find(p=>p.speaker==="crowd");
  assert.equal(a.length,2);
  assert.equal(b.length,2);
  assert.equal(a[0].top,a[1].top,"A remains in the same horizontal slice");
  assert.equal(b[0].top,b[1].top,"B remains in the same horizontal slice after overlap ends");
  assert.ok(a[0].top < b[0].top && b[0].top < crowd.top,"speaker slices follow declaration order");
  await slices.nth(1).locator(".event").last().click();
  assert.equal(await page.locator("#clock").innerText(),"4.400 s");
  assert.match(await page.locator("#inspector").innerText(),/different office/);
  await page.locator('.event[data-status="absent"]').click();
  assert.match(await page.locator("#inspector").innerText(),/absent/);
  assert.equal(await page.locator("#clock").innerText(),"3.300 s");
  await page.locator('.event[data-time="point"]').click();
  assert.match(await page.locator("#inspector").innerText(),/Edit at 8.100 s/);
  await page.locator("#untimed-summary").click();
  assert.match(await page.locator("#untimed").innerText(),/Untimed/);
  assert.deepEqual(errors,[]);
  assert.ok(requestLog.every(url=>url.startsWith(base)||url.startsWith("data:")),"preview must not retrieve source URLs");
});
test("transcript highlights overlapping speech, follows the cursor, and selects timed or untimed lines correctly",async()=>{
  const list=page.locator("#transcript-lines");
  const lines=list.locator(".transcript-line");
  assert.equal(await lines.count(),6);
  const a=lines.filter({hasText:"Did you fix the office printer?"});
  const b=lines.filter({hasText:"Technically, yes."});
  const aEvent=page.locator('.event[data-key="'+await a.getAttribute("data-key")+'"]');
  const bEvent=page.locator('.event[data-key="'+await b.getAttribute("data-key")+'"]');
  const color=locator=>locator.evaluate(node=>getComputedStyle(node).backgroundColor);
  await page.locator("#scrub").evaluate(node=>{node.value="0";node.dispatchEvent(new Event("input",{bubbles:true}));});
  const inactiveA=await color(aEvent), inactiveB=await color(bEvent);
  await b.click();
  assert.equal(await page.locator("#clock").innerText(),"1.800 s");
  assert.equal(await a.getAttribute("data-active"),"true");
  assert.equal(await b.getAttribute("data-active"),"true");
  assert.equal(await b.getAttribute("aria-pressed"),"true");
  assert.equal(await a.getAttribute("aria-pressed"),"false");
  assert.equal(await page.locator("#transcript-status").innerText(),"2 active lines");
  assert.equal(await aEvent.getAttribute("data-active"),"true");
  assert.equal(await bEvent.getAttribute("data-active"),"true");
  assert.notEqual(await color(aEvent),inactiveA,"both timeline speakers visibly highlight");
  assert.notEqual(await color(bEvent),inactiveB);
  assert.equal(await aEvent.getAttribute("aria-pressed"),"false");
  assert.equal(await bEvent.getAttribute("aria-pressed"),"true");
  assert.equal(await a.locator(".line-active").isVisible(),true);
  assert.equal(await b.locator(".line-active").isVisible(),true);
  assert.equal(await a.locator(".line-selected").isVisible(),false);
  assert.equal(await b.locator(".line-selected").isVisible(),true);
  assert.equal(await page.locator('.speech-subtrack[data-speaker="b"]').getAttribute("data-speaker-color"),await b.getAttribute("data-speaker-color"));
  // Exact end of A's half-open interval no longer highlights A.
  await page.locator("#scrub").evaluate(node=>{node.value="2000";node.dispatchEvent(new Event("input",{bubbles:true}));});
  assert.equal(await a.getAttribute("data-active"),"false");
  assert.equal(await b.getAttribute("data-active"),"true");
  assert.equal(await aEvent.getAttribute("data-active"),"false");
  assert.equal(await bEvent.getAttribute("data-active"),"true");
  assert.equal(await color(aEvent),inactiveA);
  const untimed=lines.filter({hasText:"That's one way"});
  assert.match(await untimed.innerText(),/Partial text/);
  await untimed.click();
  assert.equal(await page.locator("#clock").innerText(),"2.000 s");
  assert.equal(await untimed.getAttribute("aria-pressed"),"true");
  const crowd=lines.filter({hasText:"Spoken text omitted"});
  await crowd.click();
  assert.equal(await page.locator("#clock").innerText(),"6.000 s");
  assert.equal(await crowd.getAttribute("data-active"),"true");
  await page.locator("#follow-transcript").uncheck();
  await page.locator("#scrub").evaluate(node=>{node.value="3300";node.dispatchEvent(new Event("input",{bubbles:true}));});
  assert.equal(await list.locator('[data-active="true"]').count(),0);
  assert.equal(await page.locator("#transcript-status").innerText(),"No timed line at the playhead");
  await page.locator("#follow-transcript").check();
});
test("scrubber marker aligns with every red playhead at start, middle and end, even after horizontal scrolling",async()=>{
  const scrub=page.locator("#scrub");
  const max=Number(await scrub.getAttribute("max"));
  async function checkAlignment(ms) {
    await scrub.evaluate((node,ms)=>{node.value=String(ms);node.dispatchEvent(new Event("input",{bubbles:true}));},ms);
    const geometry=await page.evaluate(()=>{
      const thumb=document.querySelector("#scrub-thumb").getBoundingClientRect();
      const lane=document.querySelector("#scrub-lane").getBoundingClientRect();
      return {x:thumb.left+thumb.width/2, left:lane.left, width:lane.width,
        lines:[...document.querySelectorAll("#timeline-tracks .track-lane")].map(node=>
          node.getBoundingClientRect().left+parseFloat(getComputedStyle(node,"::after").left))};
    });
    assert.ok(Math.abs(geometry.x-(geometry.left+geometry.width*ms/max))<=1,"marker maps to source time");
    for(const x of geometry.lines) assert.ok(Math.abs(x-geometry.x)<=1,"red line and blue marker share an axis");
  }
  for(const ms of [0,Math.round(max/2),max]) await checkAlignment(ms);
  await page.locator("#scrub-lane").scrollIntoViewIfNeeded();
  const rect=await page.locator("#scrub-lane").boundingBox();
  await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
  const midpoint=Number(await scrub.inputValue());
  assert.ok(Math.abs(midpoint-max/2)<=Math.ceil(max/rect.width),"pointer maps to plot midpoint within one pixel");
  await scrub.press("ArrowRight");
  assert.equal(Number(await scrub.inputValue()),midpoint+1,"native keyboard increment remains accessible");
  const viewport=page.viewportSize();
  try {
    await page.setViewportSize({width:480,height:900});
    await page.locator(".timeline-scroll").evaluate(node=>{node.scrollLeft=100;});
    assert.ok(await page.locator(".timeline-scroll").evaluate(node=>node.scrollLeft)>0);
    for(const ms of [0,Math.round(max/2),max]) await checkAlignment(ms);
  } finally { await page.setViewportSize(viewport); }
});
test("preview local JML import errors remain visible without replacing current transcript",async()=>{
  await page.locator("#jml-file").setInputFiles({name:"invalid.jml",mimeType:"application/xml",buffer:Buffer.from('<routine version="0.2" id="r"/>')});
  await page.waitForFunction(()=>document.querySelector("#notice").textContent.includes("requires a transcript"));
  assert.match(await page.locator("#title").innerText(),/Dialogue exchange/);
  const src=await xml(examples+"/calendar-a.jml");
  await page.locator("#jml-file").setInputFiles({name:"local.jml",mimeType:"application/xml",buffer:Buffer.from(src)});
  await page.waitForFunction(()=>document.querySelector("#title").textContent.includes("Calendar rehearsal A"));
  assert.equal(await page.locator('.event[data-track="timing"]').count(),1);
});
test("attached local media can seek to the selected annotation without retrieving source URI",async()=>{
  // An original silent 6.5-second PCM test file, not an actual performance.
  const rate=8000, samples=Math.round(rate*6.5), pcm=Buffer.alloc(44+samples*2);
  pcm.write("RIFF",0); pcm.writeUInt32LE(pcm.length-8,4); pcm.write("WAVEfmt ",8);
  pcm.writeUInt32LE(16,16); pcm.writeUInt16LE(1,20); pcm.writeUInt16LE(1,22);
  pcm.writeUInt32LE(rate,24); pcm.writeUInt32LE(rate*2,28); pcm.writeUInt16LE(2,32); pcm.writeUInt16LE(16,34);
  pcm.write("data",36); pcm.writeUInt32LE(samples*2,40);
  await page.locator("#media-file").setInputFiles({name:"silent-test.wav",mimeType:"audio/wav",buffer:pcm});
  await page.waitForFunction(()=>Number.isFinite(document.querySelector("#media").duration));
  await page.locator('.event[data-track="timing"]').click();
  await page.waitForFunction(()=>Math.abs(document.querySelector("#media").currentTime-1.8)<.1);
  assert.match(await page.locator("#media-status").innerText(),/exact referenced recording edition/);
  await page.locator("#transcript-lines .transcript-line").first().click();
  await page.waitForFunction(()=>Math.abs(document.querySelector("#media").currentTime)<.1);
  assert.equal(await page.locator("#transcript-lines .transcript-line").first().getAttribute("data-active"),"true");
  await page.locator("#detach").click();
  assert.equal(await page.locator("#media-panel").isVisible(),false);
});

test("explicit YouTube connect rejects mismatches and follows delayed player metadata", async () => {
  await page.evaluate(() => {
    window.YT = { Player: class {
      constructor(node, options) {
        window.mock = this;
        this.seconds = 0;
        this.duration = 0;
        this.events = options.events;
        queueMicrotask(() => this.events.onReady());
      }
      getCurrentTime() { return this.seconds; }
      getDuration() { return this.duration; }
      seekTo(s) { this.seconds = s; }
      destroy() { this.destroyed = true; }
    }};
  });
  await page.click(".video-choice summary");
  await page.fill("#video-url", "https://youtu.be/TwcfDa0gEPQ?t=1");
  await page.selectOption("#mode", "attach");
  await page.check("#confirm");
  await page.click("#connect button");
  assert.match(await page.innerText("#video-error"), /does not cite/);
  assert.equal(await page.evaluate(() => !!window.mock), false);
  await page.selectOption("#mode", "new");
  await page.check("#confirm");
  await page.click("#connect button");
  await page.waitForFunction(() => document.querySelector("#title").textContent === "take-TwcfDa0gEPQ");
  assert.equal(await page.isDisabled("#scrub"), true);
  await page.evaluate(() => { window.mock.duration = 240; window.mock.seconds = 83.875; });
  await page.waitForFunction(() => document.querySelector("#clock").textContent === "83.875 s");
  assert.equal(await page.getAttribute("#scrub", "max"), "240000");
  assert.equal(await page.innerText("#player-time"), "1:23");
  assert.deepEqual(await page.locator(".tick-time").allTextContents(), ["0:00","1:00","2:00","3:00","4:00"]);
  assert.equal(await page.locator(".event").count(), 0);
  await page.locator("#scrub").press("End");
  await page.waitForFunction(() => window.mock.seconds === 240);
  assert.equal(await page.innerText("#player-time"), "4:00");
  await page.selectOption("#fixture", "duo");
  await page.waitForFunction(() => window.mock.destroyed);
  await page.evaluate(() => window.mock.events.onError({ data: 150 }));
  assert.equal(await page.isVisible("#media-panel"), false);
  assert.match(await page.innerText("#title"), /Dialogue exchange/);
});

test("manual drafts respect focus, undo, dirty replacement and download round trips", async () => {
  await page.selectOption("#fixture","calendar-a");
  await page.waitForFunction(()=>document.querySelector("#title").textContent.includes("Calendar rehearsal A"));
  await page.focus("#author");
  await page.keyboard.press("i");
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("o");
  assert.equal(await page.inputValue("#start"),"0");
  assert.equal(await page.inputValue("#end"),"1000");
  await page.selectOption("#who","");
  await page.fill("#person","New speaker");
  await page.focus("#speech");
  await page.keyboard.type("point in time");
  assert.equal(await page.inputValue("#speech"),"point in time");
  await page.click("#commit");
  assert.equal(await page.locator(".transcript-line").filter({hasText:"point in time"}).count(),1);
  await page.keyboard.press("Control+z");
  assert.equal(await page.locator(".transcript-line").filter({hasText:"point in time"}).count(),0);
  await page.keyboard.press("Control+Shift+z");
  await page.keyboard.press("p");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator('.event[data-time="point"][aria-pressed=true]').count(),1);
  page.once("dialog", dialog=>dialog.dismiss());
  await page.selectOption("#fixture","duo");
  await page.waitForFunction(()=>document.querySelector("#fixture").value==="calendar-a");
  await page.evaluate(()=>{ window.originalClick=HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click=()=>{throw new Error("simulated failure");}; });
  await page.click("#save-source");
  assert.match(await page.innerText("#revision"),/Unsaved/);
  await page.evaluate(()=>{ HTMLAnchorElement.prototype.click=window.originalClick; });
  const [download]=await Promise.all([page.waitForEvent("download"),page.click("#save-source")]);
  const buffer=await readFile(await download.path());
  assert.match(buffer.toString(),/at-ms="1000"/);
  await page.locator("#jml-file").setInputFiles({name:"edited.jml",mimeType:"application/xml",buffer});
  await page.waitForFunction(()=>document.querySelector("#fixture").value==="local");
  assert.equal(await page.locator(".transcript-line").filter({hasText:"point in time"}).count(),1);
  assert.equal(await page.isDisabled("#undo"),true);
});
