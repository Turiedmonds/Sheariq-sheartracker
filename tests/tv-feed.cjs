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
 performance:{now:()=>now},location:{origin},window:{opener},
 document:{getElementById:node,documentElement:{dataset:{}},addEventListener:noop},
 localStorage:{getItem:()=>null,setItem:noop},
 addEventListener:(event,fn)=>handlers[event]=fn,setInterval:noop};
const ctx=vm.createContext(scope);
vm.runInContext(fs.readFileSync("tv-display.js","utf8"),ctx);
vm.runInContext("let rendered=[];const actualRender=render;render=d=>rendered.push(d);",ctx);
const screen=node("screen"), title=node("connectionTitle"), detail=node("connectionDetail");
function tick(ms){now+=ms;vm.runInContext("refreshFeed()",ctx);}
function answer(i,source=opener,srcOrigin=origin){
 const request=messages[i].msg;
 handlers.message({source,origin:srcOrigin,data:{type:"sheariq-tv-response-v3",id:request.id,data:{id:request.id}}});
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
assert.equal(node("penUntil").textContent,"3");assert.ok(!node("refillBox").classList.contains("refill-soon"));
cue({active:true,penUntil:2,penAlert:"soon",refill:"—",alertType:"cutter",drinkSoon:true});
assert.ok(node("refillBox").classList.contains("refill-soon"));assert.ok(node("alertBox").classList.contains("activity-active"));assert.ok(node("drinkBox").classList.contains("activity-active"));
cue({active:true,penUntil:8,penAlert:"now",refill:"—",alertType:"comb"});
assert.equal(node("penUntil").textContent,"REFILL NOW");assert.ok(node("refillBox").classList.contains("refill-due"));assert.ok(!node("refillBox").classList.contains("refill-soon"));
cue({active:false,penUntil:0,penDue:true,penAlert:"",refill:"—",alertType:"drink",drinkSoon:true});
assert.equal(node("penUntil").textContent,"Due");assert.ok(!node("refillBox").classList.contains("refill-due"));assert.ok(!node("alertBox").classList.contains("activity-active"));
cue({active:true,penUntil:0,penDue:true,penAlert:"",refill:"—"});
assert.ok(!node("refillBox").classList.contains("refill-due"));
cue({active:true,penUntil:8,penAlert:"",refill:"—"});
assert.equal(node("penUntil").textContent,"8");assert.ok(!node("refillBox").classList.contains("refill-due"));
console.log("TV requests, late replies, disconnection/recovery, opener closure, graph counts and activity/refill cues passed.");

// Layout contract plus actual summary/forecast rendering, with canvas stubbed.
const html=fs.readFileSync("tv.html","utf8");
assert.match(html,/class="day-target-row"[^>]*><small id="dayTarget"[^]*?Predicted total:/);
assert.match(html,/Predicted final catch<\/label><strong id="finalCatch"[^]*?id="finalCatchMargin"/);
assert.doesNotMatch(html,/id="(?:penFinalCatch|lastRefill)"|10s margin|Final catch at average pace/);
scope.document.querySelector=()=>node("breakPanel");
node("log").replaceChildren=noop;
vm.runInContext('graph=()=>{};actualRender({phase:"live",run:2,rows:[],dayTarget:732,projected:723,dayPosition:{tone:"bad"},graphCounts:{on:55,over:69},graphRows:[],finalCatch:"9:44:28 AM",finalCatchMargin:"32s before bell",nextFillAmount:"7 sheep · 1 less than normal",refillAdvice:"Reduced refill"})',ctx);
assert.equal(node("projected").textContent,"723");
assert.equal(node("paceFast").textContent,55);assert.equal(node("paceSlow").textContent,69);
assert.ok(node("projected").classList.contains("bad"));
assert.equal(node("finalCatch").textContent,"9:44:28 AM");
assert.equal(node("finalCatchMargin").textContent,"32s before bell");
assert.equal(node("nextFillAmount").textContent,"7 sheep (−1)");
assert.equal(node("refillAdvice").textContent,"Reduced refill");
vm.runInContext('actualRender({phase:"live",run:2,rows:[],dayTarget:732,projected:745,dayPosition:{tone:"good"},nextFillAmount:"8 sheep",refillAdvice:"Normal refills",finalRefill:"To be determined"})',ctx);
assert.ok(node("projected").classList.contains("good"));
assert.equal(node("nextFillAmount").textContent,"8 sheep");
assert.equal(node("refillAdvice").textContent,"Normal refills");
assert.equal(node("finalRefill").textContent,"To be determined");
assert.equal(node("finalCatchMargin").textContent,"—");
console.log("TV simplified tally, final catch/margin, and next refill rendering passed.");

// Paused crew still see the operator's text, with no active cue emphasis.
vm.runInContext('actualRender({phase:"paused",state:"Paused",active:false,run:2,rows:[],graphRows:[],alert:"Drink in 40s",drink:"in 00:40",alertType:"drink",drinkSoon:false,penUntil:2,penAlert:"soon",refill:"—"})',ctx);
assert.equal(node("alert").textContent,"Drink in 40s");
assert.equal(node("drink").textContent,"in 00:40");
assert.ok(!node("alertBox").classList.contains("activity-active"));
assert.ok(!node("drinkBox").classList.contains("activity-active"));
assert.ok(!node("refillBox").classList.contains("refill-soon"));
console.log("Paused TV text retained without active cues.");
