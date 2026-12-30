"use strict";
const $=id=>document.getElementById(id);
const screenEl=$("screen");
let lastUpdate=null,lastData=null,lastGraphKey="",lastLogKey="",frameAnchor=null;
function applyTheme(mode){
 document.documentElement.dataset.theme=mode;
 const label=mode==="light"?"Switch to dark mode":"Switch to light mode";
 $("theme").setAttribute("aria-label",label);$("theme").setAttribute("title",label);
 if(lastData)graph(lastData);
}
let theme="dark";try{if(localStorage.getItem("sheariq-tv-theme")==="light")theme="light";}catch{}
applyTheme(theme);
$("theme").addEventListener("click",()=>{theme=theme==="dark"?"light":"dark";try{localStorage.setItem("sheariq-tv-theme",theme);}catch{}applyTheme(theme);});
const num=(n,d=0)=>typeof n==="number"&&Number.isFinite(n)?n.toFixed(d):"—";
const sec=n=>num(n,3)==="—"?"—":num(n,3)+" s";
function resize(){screenEl.style.setProperty("--scale",Math.min(innerWidth/1600,innerHeight/900));if(lastData)graph(lastData);}
addEventListener("resize",resize);resize();
$("fullscreen").addEventListener("click",()=>{
 if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});
 else document.documentElement.requestFullscreen?.().catch(()=>{});
});
document.addEventListener("fullscreenchange",()=>{
 const active=!!document.fullscreenElement,label=active?"Exit full screen":"Full screen";
 $("fullscreen").setAttribute("aria-label",label);$("fullscreen").setAttribute("title",label);
 $("fullscreenIcon").setAttribute("href",active?"#tv-icon-exit":"#tv-icon-fullscreen");
});
function put(id,value,tone=""){const el=$(id),v=value==null||value===""?"—":value;
 if(el.textContent!==String(v))el.textContent=v;
 for(const c of ["good","bad","due","paused","live"])if(el.classList.contains(c)!==(tone===c))el.classList.toggle(c,tone===c);
}
function trend(id,change,tone){
 if(!change){put(id,"", "");$(id).textContent="";return;}
 put(id,(change.delta<0?"↓ ":"↑ ")+Math.abs(change.delta).toFixed(3)+" s "+(change.delta<0?"faster":"slower")+" · last 5",change.tone);
}
function graph(d){
 const c=$("pace"),w=c.clientWidth||1050,h=c.clientHeight||235;
 const ratio=Math.max(1,devicePixelRatio*Number(screenEl.style.getPropertyValue("--scale")||1));
 if(c.width!==Math.round(w*ratio)||c.height!==Math.round(h*ratio)){c.width=Math.round(w*ratio);c.height=Math.round(h*ratio);}
 const g=c.getContext("2d");g.setTransform(c.width/w,0,0,c.height/h,0,0);g.clearRect(0,0,w,h);
 const colors=getComputedStyle(document.documentElement);const color=k=>colors.getPropertyValue("--"+k).trim();
 const rows=d.graphRows||[];
 const values=rows.map(r=>r.total);if(d.required>0)values.push(d.required);
 if(!values.length){g.fillStyle=color("muted");g.font="600 21px Arial";g.textAlign="center";g.fillText("Waiting for completed sheep",w/2,h/2);return;}
 const lo=Math.max(0,Math.floor((Math.min(...values)-2)/5)*5),hi=Math.max(lo+10,Math.ceil((Math.max(...values)+2)/5)*5);
 const x0=59,x1=w-24,y0=9,y1=h-26,span=Math.max(d.duration||1,...rows.map(r=>r.elapsed));
 const x=t=>x0+(x1-x0)*t/span,y=v=>y1-(y1-y0)*(v-lo)/(hi-lo);
 g.font="600 18px Arial";g.textAlign="right";g.lineWidth=1;
 const divisions=h<160?3:4;
 for(let i=0;i<=divisions;i++){let v=lo+(hi-lo)*i/divisions;g.strokeStyle=color("grid");g.beginPath();g.moveTo(x0,y(v));g.lineTo(x1,y(v));g.stroke();g.fillStyle=color("label");g.fillText(v.toFixed(1),x0-6,y(v)+5);}
 g.textAlign="center";for(let t=0;t<=span;t+=900){g.strokeStyle=color("grid");g.beginPath();g.moveTo(x(t),y0);g.lineTo(x(t),y1);g.stroke();g.fillStyle=color("label");g.fillText(Math.round(t/60)+"m",x(t),h-5);}
 if(d.required>0){g.strokeStyle=color("reference");g.lineWidth=2;g.setLineDash([8,5]);g.beginPath();g.moveTo(x0,y(d.required));g.lineTo(x1,y(d.required));g.stroke();g.setLineDash([]);}
 g.lineWidth=1.6;g.strokeStyle=color("graph-line");g.beginPath();rows.forEach((r,i)=>i?g.lineTo(x(r.elapsed),y(r.total)):g.moveTo(x(r.elapsed),y(r.total)));g.stroke();
 for(const r of rows){g.fillStyle=color(r.tone||"muted");g.beginPath();g.arc(x(r.elapsed),y(r.total),2.8,0,Math.PI*2);g.fill();}
}
const EVENT_LABELS=Object.freeze({drink:"Drink",cutter:"Cutter change",comb:"Comb / handpiece change",penRefill:"Pen refill","last-quarter":"Last quarter"});
function createEventIcon(type){
 const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg"),use=document.createElementNS(ns,"use"),title=document.createElementNS(ns,"title");
 svg.setAttribute("class","event-icon icon-"+type);svg.setAttribute("role","img");svg.setAttribute("aria-label",EVENT_LABELS[type]);
 title.textContent=EVENT_LABELS[type];use.setAttribute("href","#tv-icon-"+type);svg.append(title,use);return svg;
}
function renderRefillCue(d){
 const due=!!d.penDue||d.penAlert==="now";
 const soon=d.penAlert==="soon";
 put("penUntil",due?(d.active?"REFILL NOW":"Due"):num(d.penUntil));
 $("penUntilLabel").textContent=due?"Refill due":"Sheep till refill";
 const box=$("penUntil").parentElement;
 box.classList.toggle("refill-due",d.penAlert==="now"&&d.active);
 box.classList.toggle("refill-soon",soon&&d.active&&!due);
 box.classList.toggle("refill-compact",due);
 const reminder=d.active&&d.refill!=="—"&&!due?d.refill:"";
 $("refill").textContent=reminder||"";
}
function renderActivityCues(d){
 const type=d.active&&EVENT_LABELS[d.alertType]&&d.alertType!=="penRefill"?d.alertType:"";
 const icon=$("alertIcon");
 icon.hidden=!type;icon.setAttribute("class","event-icon"+(type?" icon-"+type:""));
 $("alertIconUse").setAttribute("href",type?"#tv-icon-"+type:"");
 $("alertBox").classList.toggle("activity-active",!!type);
 $("drinkBox").classList.toggle("activity-active",!!d.active&&!!d.drinkSoon);
}
let shownHighlightKey="",highlightExpiresAt=0;
function sheepDetail(s){
 return s&&Number.isSafeInteger(s.dayNumber)?"Sheep #"+s.dayNumber+(Number.isSafeInteger(s.run)?" · Run "+s.run:""):"—";
}
function renderDailyExtremes(d){
 const fastest=d.dailyExtremes?.fastest,slowest=d.dailyExtremes?.slowest;
 put("dailyFastest",sec(fastest?.seconds),fastest?"good":"");put("dailyFastestDetail",sheepDetail(fastest));
 put("dailySlowest",sec(slowest?.seconds));put("dailySlowestDetail",sheepDetail(slowest));
 const notice=$("fastestHighlight"),h=d.fastestHighlight,now=DisplayClock.now();
 if(!h||!Number.isFinite(h.expiresAt)||now>=h.expiresAt||h.id!==fastest?.id){
  notice.hidden=true;highlightExpiresAt=0;return;
 }
 const key=h.id+":"+h.expiresAt;
 if(key!==shownHighlightKey){
  shownHighlightKey=key;highlightExpiresAt=h.expiresAt;
  put("highlightTime",sec(h.seconds));put("highlightDetail",sheepDetail(h));
  put("highlightImprovement",sec(h.improvement)+" faster");
  // Align the fade with the operator's event, not the receipt time.
  notice.hidden=true;
  // Restart only for a new record, including rapid simulation completions.
  void notice.offsetWidth;
  notice.style.setProperty("animation-delay",Math.min(0,h.expiresAt-now-5000)+"ms");
  notice.hidden=false;
 }
}
function expireFastestHighlight(now=DisplayClock.now()){
 if(highlightExpiresAt&&now>=highlightExpiresAt){
  $("fastestHighlight").hidden=true;highlightExpiresAt=0;
 }
}
function render(d){
 lastData=d;
 renderDailyExtremes(d);
 const isBreak=d.phase==="break"||d.phase==="finished";
 screenEl.classList.toggle("break-mode",isBreak);
 document.querySelector(".break-panel").hidden=!isBreak;
 const status="Run "+d.run+(d.phase==="paused"||d.phase==="break"||d.phase==="finished"||d.phase==="waiting"?" · "+d.state:"");
 put("event",d.event);put("clock",d.clock);put("state",status);
 put("timed",d.timed,isBreak?d.completedPosition?.tone:"");
 put("runTarget","Target: "+num(d.runTarget));put("dayTimed",d.dayTimed);put("dayTarget","Target: "+num(d.dayTarget));
 const day=d.dayPosition||{};
 put("projected",num(d.projected),day.tone);
 $("dayProjectionLine").hidden=d.phase==="finished";
 put("official",d.official);put("rejected","Rejects: "+(d.rejected??"—"));
 put("rating",d.rating);put("dayRating","Day average: "+num(d.dayRating,2)+(d.warnings?" · Warnings: "+d.warnings:""));
 for(const id of ["countdownLabel","countdown","catchNow","shearNow","currentLeft","pen","nextFill","refillAdvice","finalRefill","drink","alert"])put(id,d[id]);
 put("nextFillAmount",String(d.nextFillAmount??"—").replace(/ · (\d+) less than normal$/, " (−$1)"));
 put("current",Number.isFinite(d.current)?d.current.toFixed(3)+"s":"—",d.currentTone);
 put("currentLeft",d.currentLeft,d.currentTone);
 renderRefillCue(d);
 const alertText=d.alert==="—"?(d.active?"No timing alerts":"—"):d.alert;put("alert",alertText);
 renderActivityCues(d);
 for(const id of ["avgCatch","avgShear","avgTotal","required"])put(id,sec(d[id]),id==="avgTotal"?d.avgTotalTone:"");
 trend("catchTrend",d.catchTrend);trend("shearTrend",d.shearTrend);
 put("hourly",num(d.hourly,2));
 const ahead=d.timePosition||{},projected=d.runPosition||{};
 put("runAhead",ahead.text,ahead.tone);put("runProjected",num(d.runProjected)+(Number.isFinite(d.runTarget)?" / "+num(d.runTarget):""),projected.tone);
 put("projectedStatus",projected.text,projected.tone);
 put("paceDifference",d.paceDifference,d.paceTone);put("targetCatch",d.targetCatch);put("targetMargin",d.targetMargin,d.marginTone);put("finalCatch",d.finalCatch);put("finalCatchMargin",d.finalCatchMargin,d.finalCatchMarginTone);
 if(isBreak){
  const finished=d.phase==="finished";
  put("breakLabel",finished?"Record day complete":d.breakLabel||"Break");
  put("breakRemaining",finished?num(d.dayTimed):d.breakRemaining);
  $("breakWarning").textContent=finished?"Total sheep shorn today":d.breakWarning||"";
  put("breakNext",finished?"Official count today":d.breakNext+" starts");
  put("breakStarts",finished?d.official:d.breakStarts);
  $("breakStatus").textContent=finished?"":d.breakWarning==="Waiting for manual start"?"Waiting for operator":"";
  put("breakCount",num(d.timed)+" / "+num(d.runTarget));
  const result=d.completedPosition||{};
  put("breakResult",result.text,result.tone);
 }
 const recent=d.rows.slice(-5).reverse(), logKey=JSON.stringify([recent,d.required]);
 if(logKey!==lastLogKey){
  const log=$("log");log.replaceChildren();
  for(const r of recent){
   const tr=document.createElement("tr"),number=document.createElement("td"),group=document.createElement("span");
   group.className="sheep-id";const sheep=document.createElement("span");sheep.textContent=r.number;group.append(sheep);
   const icons=document.createElement("span");icons.className="sheep-events";
   for(const type of (r.events||[])){if(EVENT_LABELS[type])icons.append(createEventIcon(type));}
   group.append(icons);number.append(group);tr.append(number);
   for(const v of [num(r.catch,3),num(r.shear,3),num(r.total,3)]){const td=document.createElement("td");td.textContent=v;tr.append(td);}
   if(r.tone)tr.lastElementChild.className=r.tone;log.append(tr);
  }
  lastLogKey=logKey;
 }
 const graphKey=JSON.stringify([d.run,d.graphRows,d.required,d.duration]);
 if(graphKey!==lastGraphKey){put("paceFast",d.graphCounts?.on);put("paceSlow",d.graphCounts?.over);graph(d);lastGraphKey=graphKey;}

}
// Only display digits are projected; the dashboard controls all state changes.
function paintClockFrame(t=DisplayClock.now()){
 if(!frameAnchor||!DisplayClock.fresh(frameAnchor,t)||!window.opener||window.opener.closed)return;
 const a=frameAnchor,s=DisplayClock.project(a,t),p=DisplayClock.parts(s);
 const tone=Number.isFinite(s.total)&&a.required>0?(s.total<=a.required?"good":"bad"):"";
 put("clock",DisplayClock.official(s.clock));
 if(a.inRun||a.breakActive)put("countdown",DisplayClock.countdown(s.remaining));
 if(a.breakActive)put("breakRemaining",DisplayClock.countdown(s.remaining));
 put("current",DisplayClock.seconds(p.total),tone);
 put("catchNow",DisplayClock.seconds(p.catchTime));put("shearNow",DisplayClock.seconds(p.shearTime));
 put("currentLeft",tone?DisplayClock.seconds(Math.abs(a.required-s.total))+" "+(tone==="good"?"left":"over"):"—",tone);
}
function timerFrame(){
 updateConnectionStatus();
 if(highlightExpiresAt)expireFastestHighlight();
 if(!screenEl.classList.contains("stale"))paintClockFrame();
 requestAnimationFrame(timerFrame);
}
// The visible TV initiates each update. Expired anchors cannot appear live.
const TV_REQUEST_MS=200,TV_REPLY_MAX_MS=1200,TV_DELAY_MS=1800,TV_LOST_MS=8000;
let requestId=0,lastAcceptedId=0,startedAt=performance.now();
const pendingRequests=new Map();
function requestUpdate(){
 const now=performance.now();
 for(const [id,sent] of pendingRequests)if(now-sent>TV_REPLY_MAX_MS)pendingRequests.delete(id);
 if(!window.opener||window.opener.closed)return;
 const id=++requestId;
 pendingRequests.set(id,now);
 try{window.opener.postMessage({type:"sheariq-tv-request-v5",id},location.origin);}catch{pendingRequests.delete(id);}
}
function updateConnectionStatus(){
 const age=performance.now()-(lastUpdate??startedAt),closed=!window.opener||window.opener.closed;
 const delayed=!closed&&age<TV_LOST_MS;
 const waiting=lastUpdate===null;
 const stale=closed||waiting||age>TV_DELAY_MS||(frameAnchor&& !DisplayClock.fresh(frameAnchor));
 screenEl.classList.toggle("stale",stale);
 screenEl.classList.toggle("delayed",stale&&delayed);
 if(!stale)return;
 $("connectionTitle").textContent=closed?"Dashboard closed":delayed?(waiting?"Connecting to dashboard…":"Updates delayed — retrying automatically"):"Display disconnected — retrying automatically";
 const ageText=waiting?"No live update received.":"Last update "+Math.floor(age/1000)+"s ago.";
 $("connectionDetail").textContent=closed?"Open Live TV again from your operator dashboard.":ageText+" Keep the dashboard open. If it persists, bring it forward and select Live TV again.";
}
addEventListener("message",e=>{
 if(!window.opener||e.source!==window.opener||e.origin!==location.origin||e.data?.type!=="sheariq-tv-response-v5")return;
 const id=e.data.id,sent=pendingRequests.get(id),now=performance.now();
 pendingRequests.delete(id);
 if(sent===undefined||id<=lastAcceptedId||now-sent>TV_REPLY_MAX_MS)return;
 try{
  const a=e.data.data.timingAnchor;
  if(!DisplayClock.fresh(a))return;
  render(e.data.data);frameAnchor=a;lastAcceptedId=id;lastUpdate=now;
  updateConnectionStatus();paintClockFrame();
 }catch(err){console.warn("Invalid TV update",err);}
});
function refreshFeed(){updateConnectionStatus();requestUpdate();}
$("reconnect").addEventListener("click",()=>{if(window.opener&&!window.opener.closed){requestUpdate();}else updateConnectionStatus();});
addEventListener("focus",refreshFeed);
addEventListener("pageshow",refreshFeed);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshFeed();});
setInterval(refreshFeed,TV_REQUEST_MS);refreshFeed();requestAnimationFrame(timerFrame);
