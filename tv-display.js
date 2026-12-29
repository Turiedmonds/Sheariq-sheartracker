"use strict";
const $=id=>document.getElementById(id);
const screenEl=$("screen");
let lastUpdate=null,lastData=null,lastGraphKey="",lastLogKey="";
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
function put(id,value,tone=""){const el=$(id);el.textContent=value==null||value===""?"—":value;el.classList.remove("good","bad","due","paused","live");if(tone)el.classList.add(tone);}
function timeDifference(n){
 if(!Number.isFinite(n))return {text:"—",tone:""};
 const whole=Math.round(Math.abs(n));
 if(!whole)return {text:"On target",tone:"good"};
 const time=whole>=60?Math.floor(whole/60)+"m "+String(whole%60).padStart(2,"0")+"s":whole+"s";
 return {text:time+" "+(n>0?"ahead":"behind"),tone:n>0?"good":"bad"};
}
function trend(id,change,tone){
 if(!change){put(id,"", "");$(id).textContent="";return;}
 put(id,(change.delta<0?"↓ ":"↑ ")+Math.abs(change.delta).toFixed(3)+" s "+(change.delta<0?"faster":"slower")+" · last 5",change.tone);
}
function projectedDifference(n,target){
 if(!Number.isFinite(n)||!Number.isFinite(target))return {text:"—",tone:""};
 const diff=n-target;
 return {text:diff===0?"On target":Math.abs(diff)+" sheep "+(diff>0?"ahead":"behind"),tone:diff>=0?"good":"bad"};
}
function paceGraphRows(rows){return rows.filter(r=>Number.isFinite(r.elapsed)&&Number.isFinite(r.total)&&r.total>0);}
function updatePaceCounts(rows,required){
 const valid=paceGraphRows(rows);
 const on=required>0?valid.filter(r=>r.total<=required).length:null;
 put("paceFast",on);put("paceSlow",on===null?null:valid.length-on);
}
function graph(d){
 const c=$("pace"),w=c.clientWidth||1050,h=c.clientHeight||235;
 const ratio=Math.max(1,devicePixelRatio*Number(screenEl.style.getPropertyValue("--scale")||1));
 if(c.width!==Math.round(w*ratio)||c.height!==Math.round(h*ratio)){c.width=Math.round(w*ratio);c.height=Math.round(h*ratio);}
 const g=c.getContext("2d");g.setTransform(c.width/w,0,0,c.height/h,0,0);g.clearRect(0,0,w,h);
 const colors=getComputedStyle(document.documentElement);const color=k=>colors.getPropertyValue("--"+k).trim();
 const rows=paceGraphRows(d.rows);
 const values=rows.map(r=>r.total);if(d.required>0)values.push(d.required);
 if(!values.length){g.fillStyle=color("muted");g.font="21px Arial";g.textAlign="center";g.fillText("Waiting for completed sheep",w/2,h/2);return;}
 const lo=Math.max(0,Math.floor((Math.min(...values)-2)/5)*5),hi=Math.max(lo+10,Math.ceil((Math.max(...values)+2)/5)*5);
 const x0=51,x1=w-20,y0=12,y1=h-36,span=Math.max(d.duration||1,...rows.map(r=>r.elapsed));
 const x=t=>x0+(x1-x0)*t/span,y=v=>y1-(y1-y0)*(v-lo)/(hi-lo);
 g.font="17px Arial";g.textAlign="right";
 for(let i=0;i<=4;i++){let v=lo+(hi-lo)*i/4;g.strokeStyle=color("grid");g.beginPath();g.moveTo(x0,y(v));g.lineTo(x1,y(v));g.stroke();g.fillStyle=color("muted");g.fillText(v.toFixed(1),x0-6,y(v)+5);}
 g.textAlign="center";for(let t=0;t<=span;t+=900){g.strokeStyle=color("grid");g.beginPath();g.moveTo(x(t),y0);g.lineTo(x(t),y1);g.stroke();g.fillStyle=color("muted");g.fillText(Math.round(t/60)+"m",x(t),h-8);}
 if(d.required>0){g.strokeStyle=color("reference");g.lineWidth=2;g.setLineDash([8,5]);g.beginPath();g.moveTo(x0,y(d.required));g.lineTo(x1,y(d.required));g.stroke();g.setLineDash([]);}
 g.lineWidth=1.6;g.strokeStyle=color("graph-line");g.beginPath();rows.forEach((r,i)=>i?g.lineTo(x(r.elapsed),y(r.total)):g.moveTo(x(r.elapsed),y(r.total)));g.stroke();
 for(const r of rows){g.fillStyle=d.required>0?(r.total<=d.required?color("good"):color("bad")):color("muted");g.beginPath();g.arc(x(r.elapsed),y(r.total),3.4,0,Math.PI*2);g.fill();}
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
 $("penUntilLabel").textContent=due?"Refill due":"Sheep until refill";
 const box=$("penUntil").parentElement;
 box.classList.toggle("refill-due",due&&d.active);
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
function render(d){
 lastData=d;
 const isBreak=d.phase==="break"||d.phase==="finished";
 screenEl.classList.toggle("break-mode",isBreak);
 document.querySelector(".break-panel").hidden=!isBreak;
 const status="Run "+d.run+(d.phase==="paused"||d.phase==="break"||d.phase==="finished"||d.phase==="waiting"?" · "+d.state:"");
 put("event",d.event);put("clock",d.clock);put("state",status);
 put("timed",d.timed,isBreak&&Number.isFinite(d.runTarget)?(d.timed>=d.runTarget?"good":"bad"):"");
 put("runTarget","Target: "+num(d.runTarget));put("dayTimed",d.dayTimed);put("dayTarget","Target: "+num(d.dayTarget));
 const day=projectedDifference(d.projected,d.dayTarget);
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
 for(const id of ["avgCatch","avgShear","avgTotal","required"])put(id,sec(d[id]),id==="avgTotal"&&d.avgTotal!=null&&d.required>0?(d.avgTotal<=d.required?"good":"bad"):"");
 trend("catchTrend",d.catchTrend);trend("shearTrend",d.shearTrend);
 put("hourly",num(d.hourly,2));
 const ahead=timeDifference(d.runAheadSeconds),projected=projectedDifference(d.runProjected,d.runTarget);
 put("runAhead",ahead.text,ahead.tone);put("runProjected",num(d.runProjected)+(Number.isFinite(d.runTarget)?" / "+num(d.runTarget):""),projected.tone);
 put("projectedStatus",projected.text,projected.tone);
 put("paceDifference",d.paceDifference,d.paceTone);put("targetCatch",d.targetCatch);put("targetMargin",d.targetMargin,d.marginTone);put("finalCatch",d.finalCatch);put("finalCatchMargin",d.finalCatchMargin);
 if(isBreak){
  const finished=d.phase==="finished";
  put("breakLabel",finished?"Record day complete":d.breakLabel||"Break");
  put("breakRemaining",finished?num(d.dayTimed):d.breakRemaining);
  $("breakWarning").textContent=finished?"Total sheep shorn today":d.breakWarning||"";
  put("breakNext",finished?"Official count today":d.breakNext+" starts");
  put("breakStarts",finished?d.official:d.breakStarts);
  $("breakStatus").textContent=finished?"":d.breakWarning==="Waiting for manual start"?"Waiting for operator":"";
  put("breakCount",num(d.timed)+" / "+num(d.runTarget));
  const result=projectedDifference(d.timed,d.runTarget);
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
   if(d.required>0&&Number.isFinite(r.total))tr.lastElementChild.className=r.total<=d.required?"good":"bad";log.append(tr);
  }
  lastLogKey=logKey;
 }
 const graphKey=JSON.stringify([d.run,d.rows.map(r=>[r.elapsed,r.total]),d.required,d.duration]);
 if(graphKey!==lastGraphKey){updatePaceCounts(d.rows,d.required);graph(d);lastGraphKey=graphKey;}

}
// The visible TV initiates each update. No extrapolated clocks: a delayed or
// missing response must never make old figures appear live.
const TV_REQUEST_MS=200,TV_REPLY_MAX_MS=1200,TV_DELAY_MS=1800,TV_LOST_MS=8000;
let requestId=0,lastAcceptedId=0,startedAt=performance.now();
const pendingRequests=new Map();
function requestUpdate(){
 const now=performance.now();
 for(const [id,sent] of pendingRequests)if(now-sent>TV_REPLY_MAX_MS)pendingRequests.delete(id);
 if(!window.opener||window.opener.closed)return;
 const id=++requestId;
 pendingRequests.set(id,now);
 try{window.opener.postMessage({type:"sheariq-tv-request-v2",id},location.origin);}catch{pendingRequests.delete(id);}
}
function updateConnectionStatus(){
 const age=performance.now()-(lastUpdate??startedAt),closed=!window.opener||window.opener.closed;
 const delayed=!closed&&age<TV_LOST_MS;
 const waiting=lastUpdate===null;
 const stale=closed||waiting||age>TV_DELAY_MS;
 screenEl.classList.toggle("stale",stale);
 screenEl.classList.toggle("delayed",stale&&delayed);
 if(!stale)return;
 $("connectionTitle").textContent=closed?"Dashboard closed":delayed?(waiting?"Connecting to dashboard…":"Updates delayed — retrying automatically"):"Display disconnected — retrying automatically";
 const ageText=waiting?"No live update received.":"Last update "+Math.floor(age/1000)+"s ago.";
 $("connectionDetail").textContent=closed?"Open Live TV again from your operator dashboard.":ageText+" Keep the dashboard open. If it persists, bring it forward and select Live TV again.";
}
addEventListener("message",e=>{
 if(!window.opener||e.source!==window.opener||e.origin!==location.origin||e.data?.type!=="sheariq-tv-response-v2")return;
 const id=e.data.id,sent=pendingRequests.get(id),now=performance.now();
 pendingRequests.delete(id);
 if(sent===undefined||id<=lastAcceptedId||now-sent>TV_REPLY_MAX_MS)return;
 try{
  render(e.data.data);lastAcceptedId=id;lastUpdate=now;
  updateConnectionStatus();
 }catch(err){console.warn("Invalid TV update",err);}
});
function refreshFeed(){updateConnectionStatus();requestUpdate();}
$("reconnect").addEventListener("click",()=>{if(window.opener&&!window.opener.closed){requestUpdate();}else updateConnectionStatus();});
addEventListener("focus",refreshFeed);
addEventListener("pageshow",refreshFeed);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshFeed();});
setInterval(refreshFeed,TV_REQUEST_MS);refreshFeed();
