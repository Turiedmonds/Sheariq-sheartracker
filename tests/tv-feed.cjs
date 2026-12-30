// TV receiver test using a controlled monotonic clock and fake browser windows.
// Run: node tests/tv-feed.cjs
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const noop=()=>{};
const nodes=new Map();
function node(id){
 if(!nodes.has(id)){
  const classes=new Set();
  nodes.set(id,{textContent:"",hidden:false,style:{setProperty:noop,getPropertyValue:()=>1},
   classList:{add(c){classes.add(c)},remove(...cs){cs.forEach(c=>classes.delete(c))},toggle(c,b){b?classes.add(c):classes.delete(c)},contains:c=>classes.has(c)},
   setAttribute:noop,addEventListener:noop});
 }
 return nodes.get(id);
}
const messages=[],handlers={};let now=0;
const origin="http://localhost:8080";
const opener={closed:false,postMessage:(msg,target)=>messages.push({msg,target})};
const scope={console,assert,innerWidth:1600,innerHeight:900,devicePixelRatio:1,
 performance:{timeOrigin:1700000000000,now:()=>now},location:{origin},window:{opener},
 document:{getElementById:node,documentElement:{dataset:{}},addEventListener:noop},
 localStorage:{getItem:()=>null,setItem:noop},
 addEventListener:(event,fn)=>handlers[event]=fn,setInterval:noop,requestAnimationFrame:noop};
const ctx=vm.createContext(scope);
vm.runInContext(fs.readFileSync("display-clock.js","utf8"),ctx);
vm.runInContext(fs.readFileSync("tv-display.js","utf8"),ctx);
vm.runInContext("let rendered=[];const actualRender=render;render=d=>rendered.push(d);",ctx);
const screen=node("screen"), title=node("connectionTitle"), detail=node("connectionDetail");
// The chart must render every individual point on the unchanged full-run axis.
const plotArcs=[],plotLabels=[],plotStrokes=[];
const pen={setTransform:noop,clearRect:noop,beginPath:noop,moveTo:noop,lineTo:noop,
 setLineDash:noop,stroke(){plotStrokes.push({width:this.lineWidth,color:this.strokeStyle});},
 arc(x,y,r){plotArcs.push({x,y,r,color:this.fillStyle});},fill:noop,
 fillText(text,x,y){plotLabels.push({text,x,y});}};
Object.assign(node("pace"),{clientWidth:1100,clientHeight:136,getContext:()=>pen});
scope.getComputedStyle=()=>({getPropertyValue:key=>key});
for(const [n,duration] of [[1,7200],[112,7200],[177,7200],[142,6300],[200,7200]]){
 plotArcs.length=plotLabels.length=plotStrokes.length=0;
 scope.graphSample={duration,required:40,graphRows:Array.from({length:n},(_,i)=>({elapsed:(i+1)*duration/(n===112?177:n),total:i%2?45:35,tone:i%2?"bad":"good"}))};
 vm.runInContext("graph(graphSample)",ctx);
 assert.equal(plotArcs.length,n);
 assert.ok(plotArcs.every((p,i)=>p.r===2.8&&p.color===(i%2?"--bad":"--good")));
 assert.ok(plotArcs.every((p,i)=>p.x===59+(1100-24-59)*scope.graphSample.graphRows[i].elapsed/duration));
 assert.ok(plotArcs.every(p=>p.y>=9&&p.y<=136-26));
 assert.ok(plotLabels.some(p=>p.text===duration/60+"m"));
 assert.ok(plotStrokes.filter(p=>p.color==="--grid").every(p=>p.width===1));
 assert.ok(plotStrokes.some(p=>p.color==="--reference"&&p.width===2));
}
console.log("Full-run graph: every individual sheep, fixed full-run time axis, smaller points and subtle gridlines passed.");
function tick(ms){now+=ms;vm.runInContext("refreshFeed()",ctx);}
function answer(i,source=opener,srcOrigin=origin){
 const request=messages[i].msg;
 handlers.message({source,origin:srcOrigin,data:{type:"sheariq-tv-response-v5",id:request.id,data:{id:request.id,timingAnchor:{at:1700000000000+now}}}});
}
assert.equal(messages[0].target,origin);
assert.ok(screen.classList.contains("stale"));
answer(0);assert.ok(!screen.classList.contains("stale"));
tick(200);answer(1);assert.ok(!screen.classList.contains("stale"));
// A late, superseded or unrelated reply cannot hide a genuinely stale screen.
tick(2200);assert.ok(screen.classList.contains("stale"));assert.match(title.textContent,/delayed/i);
answer(1);assert.ok(screen.classList.contains("stale"));
answer(2,{});assert.ok(screen.classList.contains("stale"));
answer(2,opener,"http://other.invalid");assert.ok(screen.classList.contains("stale"));
tick(9000);assert.match(title.textContent,/disconnected/i);
answer(2);assert.ok(screen.classList.contains("stale"));
answer(3);assert.ok(!screen.classList.contains("stale"));
tick(200);tick(200);answer(5);answer(4);
assert.equal(vm.runInContext("rendered.at(-1).id",ctx),messages[5].msg.id);
opener.closed=true;tick(1);
assert.match(title.textContent,/closed/i);assert.match(detail.textContent,/Open Live TV again/i);
opener.closed=false;tick(200);answer(messages.length-1);
assert.ok(!screen.classList.contains("stale"));
// Receiver visual cue state: only pen refill pulses; paused or recovered counts do not.
node("penUntil").parentElement=node("refillBox");
function cue(d){scope.sample=d;vm.runInContext("renderRefillCue(sample);renderActivityCues(sample)",ctx);}
cue({active:true,penUntil:3,penAlert:"",refill:"—",alertType:"",drinkSoon:false});
assert.equal(node("penUntil").textContent,"3");assert.equal(node("penUntilLabel").textContent,"Sheep till refill");assert.ok(!node("refillBox").classList.contains("refill-soon"));
cue({active:true,penUntil:2,penAlert:"soon",refill:"—",alertType:"cutter",drinkSoon:true});
assert.ok(node("refillBox").classList.contains("refill-soon"));assert.ok(node("alertBox").classList.contains("activity-active"));assert.ok(node("drinkBox").classList.contains("activity-active"));
cue({active:true,penUntil:8,penAlert:"now",refill:"—",alertType:"comb"});
assert.equal(node("penUntil").textContent,"REFILL NOW");assert.equal(node("penUntilLabel").textContent,"Refill due");assert.ok(node("refillBox").classList.contains("refill-due"));assert.ok(!node("refillBox").classList.contains("refill-soon"));
cue({active:false,penUntil:0,penDue:true,penAlert:"",refill:"—",alertType:"drink",drinkSoon:true});
assert.equal(node("penUntil").textContent,"Due");assert.ok(!node("refillBox").classList.contains("refill-due"));assert.ok(!node("alertBox").classList.contains("activity-active"));
cue({active:true,penUntil:0,penDue:true,penAlert:"",refill:"—"});
assert.ok(!node("refillBox").classList.contains("refill-due"));
cue({active:true,penUntil:8,penAlert:"",refill:"—"});
assert.equal(node("penUntil").textContent,"8");assert.equal(node("penUntilLabel").textContent,"Sheep till refill");assert.ok(!node("refillBox").classList.contains("refill-due"));
console.log("TV requests, late replies, disconnection/recovery, opener closure, graph counts and activity/refill cues passed.");

// Layout contract plus actual summary/forecast rendering, with canvas stubbed.
const html=fs.readFileSync("tv.html","utf8");
assert.match(html,/class="day-target-row"[^>]*><small id="dayTarget"[^]*?Predicted total:/);
assert.match(html,/Predicted final catch<\/label><strong id="finalCatch"[^]*?id="finalCatchMargin"/);
assert.doesNotMatch(html,/id="(?:penFinalCatch|lastRefill)"|10s margin|Final catch at average pace/);
scope.document.querySelector=()=>node("breakPanel");
node("log").replaceChildren=noop;
vm.runInContext('graph=()=>{};actualRender({phase:"live",run:2,rows:[],dayTarget:732,projected:723,dayPosition:{tone:"bad"},graphCounts:{on:55,over:69},graphRows:[],finalCatch:"9:44:28 AM",finalCatchMargin:"32s before bell",finalCatchMarginTone:"good",nextFillAmount:"7 sheep · 1 less than normal",refillAdvice:"Reduced refill"})',ctx);
assert.equal(node("projected").textContent,"723");
assert.equal(node("paceFast").textContent,55);assert.equal(node("paceSlow").textContent,69);
assert.ok(node("projected").classList.contains("bad"));
assert.equal(node("finalCatch").textContent,"9:44:28 AM");
assert.equal(node("finalCatchMargin").textContent,"32s before bell");
assert.ok(node("finalCatchMargin").classList.contains("good"));
assert.ok(!node("finalCatch").classList.contains("good"));
assert.equal(node("nextFillAmount").textContent,"7 sheep (−1)");
assert.equal(node("refillAdvice").textContent,"Reduced refill");
vm.runInContext('actualRender({phase:"live",run:2,rows:[],dayTarget:732,projected:745,dayPosition:{tone:"good"},nextFillAmount:"8 sheep",refillAdvice:"Normal refills",finalRefill:"Forecast in final 30 min"})',ctx);
assert.ok(node("projected").classList.contains("good"));
assert.equal(node("nextFillAmount").textContent,"8 sheep");
assert.equal(node("refillAdvice").textContent,"Normal refills");
assert.equal(node("finalRefill").textContent,"Forecast in final 30 min");
assert.equal(node("finalCatchMargin").textContent,"—");
assert.ok(!node("finalCatchMargin").classList.contains("good"));
for (const [text,tone] of [["42.336 s gained","good"],["0.001 s lost","bad"],["0.000 s",""],["N/A",""]]){
 scope.paceSample={phase:"live",run:2,rows:[],timePosition:{text,tone}};
 vm.runInContext("actualRender(paceSample)",ctx);
 assert.equal(node("runAhead").textContent,text);
 assert.equal(node("runAhead").classList.contains("good"),tone==="good");
 assert.equal(node("runAhead").classList.contains("bad"),tone==="bad");
}
console.log("TV simplified tally, final catch/margin, and next refill rendering passed.");

// Paused crew still see the operator's text, with no active cue emphasis.
vm.runInContext('actualRender({phase:"paused",state:"Paused",active:false,run:2,rows:[],graphRows:[],alert:"Drink in 40s",drink:"in 00:40",alertType:"drink",drinkSoon:false,penUntil:2,penAlert:"soon",refill:"—"})',ctx);
assert.equal(node("alert").textContent,"Drink in 40s");
assert.equal(node("drink").textContent,"in 00:40");
assert.ok(!node("alertBox").classList.contains("activity-active"));
assert.ok(!node("drinkBox").classList.contains("activity-active"));
assert.ok(!node("refillBox").classList.contains("refill-soon"));
console.log("Paused TV text retained without active cues.");

// Real receiver/frame painter under an independent TV monotonic clock.
function frame(ms){now+=ms;vm.runInContext("timerFrame()",ctx);}
function reply(a){
 vm.runInContext("requestUpdate()",ctx);
 const r=messages.at(-1).msg;
 handlers.message({source:opener,origin,data:{type:"sheariq-tv-response-v5",id:r.id,data:{id:r.id,timingAnchor:a}}});
}
const at=()=>1700000000000+now;
let a={at:at(),clock:25200,clockMoving:true,remaining:300,countdownMoving:true,inRun:true,
 phase:"catch",sample:{total:4,catchTime:4,shearTime:0},required:44};
reply(a);frame(17);assert.equal(node("current").textContent,"4.017s");
frame(16);assert.equal(node("catchNow").textContent,"4.033s");
assert.equal(node("shearNow").textContent,"0.000s");
a={...a,at:at(),phase:"shear",sample:{total:4.033,catchTime:4.033,shearTime:0}};
reply(a);frame(47);assert.equal(node("current").textContent,"4.080s");
assert.equal(node("catchNow").textContent,"4.033s");
assert.equal(node("shearNow").textContent,"0.047s");
frame(1300);assert.ok(screen.classList.contains("stale"));
assert.equal(node("current").textContent,"4.080s");
reply(a);assert.ok(screen.classList.contains("stale")); // duplicate stale anchor cannot recover
reply({...a,at:at()+1000});assert.ok(screen.classList.contains("stale"));
a={...a,at:at(),clockMoving:false,countdownMoving:false,phase:null,sample:{total:5,catchTime:4.033,shearTime:.967}};
reply(a);assert.ok(!screen.classList.contains("stale"));
frame(800);assert.equal(node("current").textContent,"5.000s");
a={...a,at:at(),clockMoving:true,countdownMoving:true,phase:"shear",validUntil:at()+50};
reply(a);frame(75);assert.equal(node("current").textContent,"—");
opener.closed=true;frame(1);assert.ok(screen.classList.contains("stale"));
opener.closed=false;
reply({...a,at:at(),validUntil:null,phase:null,breakActive:true,inRun:false,remaining:60,sample:{total:null,catchTime:null,shearTime:null}});
frame(250);assert.equal(node("breakRemaining").textContent,"00:59");
assert.equal(node("current").textContent,"—");
console.log("TV smooth frame updates, phase changes, stale freeze, rejected anchors, pause, motor loss and break recovery passed.");

// A genuine operator event is rendered once, with time and metadata, then expires even without another feed.
const best={id:"sheep-42",seconds:34.808,dayNumber:42,run:2};
const worst={id:"sheep-19",seconds:65.773,dayNumber:19,run:1};
const record={...best,improvement:.500,expiresAt:at()+5000};
scope.recordData={dailyExtremes:{fastest:best,slowest:worst},fastestHighlight:record};
vm.runInContext("renderDailyExtremes(recordData)",ctx);
assert.equal(node("dailyFastest").textContent,"34.808 s");assert.ok(node("dailyFastest").classList.contains("good"));
assert.equal(node("dailySlowest").textContent,"65.773 s");assert.ok(!node("dailySlowest").classList.contains("bad"));
assert.equal(node("dailyFastestDetail").textContent,"Sheep #42 · Run 2");
assert.equal(node("dailySlowestDetail").textContent,"Sheep #19 · Run 1");
assert.equal(node("highlightTime").textContent,"34.808 s");
assert.equal(node("highlightImprovement").textContent,"0.500 s faster");
assert.equal(node("fastestHighlight").hidden,false);
frame(2500);
vm.runInContext("renderDailyExtremes(recordData)",ctx);
assert.equal(node("fastestHighlight").hidden,false);
frame(2500);
assert.equal(node("fastestHighlight").hidden,true);
vm.runInContext("renderDailyExtremes(recordData)",ctx);
assert.equal(node("fastestHighlight").hidden,true);
assert.equal(node("dailyFastest").textContent,"34.808 s");
vm.runInContext("renderDailyExtremes({})",ctx);
assert.equal(node("dailyFastest").textContent,"—");
assert.equal(node("fastestHighlight").hidden,true);
assert.doesNotMatch(html,/Completed sheep only|Time gained \/ lost so far/);
assert.match(html,/<label>Time gained \/ lost<\/label>/);
for(const asset of ["SHEAR_iQ_logo_white.png","SHEAR_iQ_logo_black.png","favicon-96x96.png"]){
 assert.ok(html.includes("assets/"+asset));
 assert.ok(fs.existsSync("assets/"+asset));
}
const css=fs.readFileSync("tv.css","utf8");
assert.match(css,/:root\[data-theme=light\] \.brand-dark\{display:none\}/);
assert.match(css,/:root\[data-theme=light\] \.brand-light\{display:block\}/);
for(const heading of ["Sheep shorn this run","Total sheep shorn","Official count","Quality rating"])assert.ok(html.includes("<h2>"+heading+"</h2>"));
assert.match(html,/>Last five sheep<\/span>/);
assert.match(css,/label\{color:var\(--label\);font-weight:600/);
assert.match(css,/\.summary article>h2,\.panels article>h2,\.bottom article>h2\{[^}]*background:var\(--heading-bg\);[^}]*border-bottom:1px solid var\(--edge\);text-align:center;flex-shrink:0;font-size:23px;font-weight:650;line-height:1.1/);
assert.match(css,/header\{display:grid;grid-template-columns:minmax\(0,1fr\) 80px minmax\(0,1fr\)/);
assert.match(css,/\.clock-block\{text-align:center/);
assert.match(html,/<label title="Estimated pen count; confirm or correct on dashboard">Sheep in pen<\/label>/);
assert.match(html,/<label id="penUntilLabel">Sheep till refill<\/label>/);
assert.match(css,/\.bottom article>h2\{display:flex;justify-content:space-between;[^}]*text-align:left\}/);
assert.match(css,/grid-template-rows:88px 125px 320px 45px minmax\(0,1fr\)/);
assert.match(css,/\.graph\{padding-bottom:8px\}/);
assert.match(html,/<article class="graph"><h2>[^]*?<span class="daily-extremes">[^]*?<\/h2><canvas id="pace"/);
assert.doesNotMatch(css,/\.daily-extremes\{[^}]*flex:0 0 54px/);
assert.match(css,/\.daily-stat\{[^}]*column-gap:7px;[^}]*background:var\(--card\);border:1px solid var\(--edge\);border-radius:5px/);
assert.match(css,/\.daily-stat strong\{font-size:20px/);
assert.match(css,/\.daily-label\{[^}]*font-size:14px/);
assert.match(css,/\.daily-stat small\{font-size:13px;white-space:nowrap;text-align:left/);
// Check both themes' foreground/background contrast from the actual CSS tokens.
const palettes=Array.from(css.matchAll(/:root(?:\[data-theme=light\])?\{([^}]+)\}/g),m=>Object.fromEntries(Array.from(m[1].matchAll(/--([\w-]+):#([0-9a-f]{3}|[0-9a-f]{6})(?=;|$)/gi),v=>[v[1],v[2]])));
function luminance(hex){
 const rgb=(hex.length===3?Array.from(hex,x=>x+x).join(""):hex).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
 return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
}
function contrast(a,b){const [lo,hi]=[luminance(a),luminance(b)].sort((x,y)=>x-y);return (hi+.05)/(lo+.05);}
assert.equal(palettes.length,2);
for(const p of palettes){
 assert.ok(contrast(p["heading-text"],p["heading-bg"])>=7);
 assert.ok(contrast(p.label,p.card)>=7);
 assert.ok(contrast(p.label,p.soft)>=7);
 assert.notEqual(p["heading-bg"],p.card);
}
// Exercise the actual TV scaling and theme functions at common display sizes.
// The fake DOM validates calculations, not browser-rendered text bounds.
let scale;
screen.style.setProperty=(key,value)=>{if(key==="--scale")scale=value;};
for(const theme of ["dark","light"]){
 vm.runInContext('applyTheme("'+theme+'")',ctx);
 assert.equal(scope.document.documentElement.dataset.theme,theme);
 for(const [width,height,expected] of [[1920,1080,1.2],[1280,720,.8],[1024,768,.64],[2560,1440,1.6],[900,1600,.5625]]){
  scope.innerWidth=width;scope.innerHeight=height;
  vm.runInContext("resize()",ctx);
  assert.equal(scale,expected);
  assert.ok(1600*scale<=width+1e-8&&900*scale<=height+1e-8);
 }
}
console.log("Both theme palettes, matching header typography and alignment contract, pen wording and fixed screen scaling passed.");
console.log("Daily extremes, timed fastest highlight, expiry and no replay passed.");
