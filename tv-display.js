"use strict";
const $=id=>document.getElementById(id);
const screenEl=$("screen");
let lastUpdate=0,lastData=null;
function applyTheme(mode){
 document.documentElement.dataset.theme=mode;
 $("theme").textContent=mode==="light"?"Dark mode":"Light mode";
 $("theme").setAttribute("aria-label",mode==="light"?"Switch to dark mode":"Switch to light mode");
 if(lastData)graph(lastData);
}
let theme="dark";try{if(localStorage.getItem("sheariq-tv-theme")==="light")theme="light";}catch{}
applyTheme(theme);
$("theme").addEventListener("click",()=>{theme=theme==="dark"?"light":"dark";try{localStorage.setItem("sheariq-tv-theme",theme);}catch{}applyTheme(theme);});
const num=(n,d=0)=>typeof n==="number"&&Number.isFinite(n)?n.toFixed(d):"—";
const sec=n=>num(n,2)==="—"?"—":num(n,2)+" s";
function resize(){screenEl.style.setProperty("--scale",Math.min(innerWidth/1600,innerHeight/900));}
addEventListener("resize",resize);resize();
$("fullscreen").addEventListener("click",()=>document.documentElement.requestFullscreen?.().catch(()=>{}));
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
 put(id,(change.delta<0?"↓ ":"↑ ")+Math.abs(change.delta).toFixed(2)+" s "+(change.delta<0?"faster":"slower")+" · last 5",change.tone);
}
function projectedDifference(n,target){
 if(!Number.isFinite(n)||!Number.isFinite(target))return {text:"—",tone:""};
 const diff=n-target;
 return {text:diff===0?"On target":Math.abs(diff)+" sheep "+(diff>0?"ahead":"behind"),tone:diff>=0?"good":"bad"};
}
function graph(d){
 const c=$("pace"),w=c.clientWidth||1050,h=c.clientHeight||235;
 const ratio=Math.max(1,devicePixelRatio*Number(screenEl.style.getPropertyValue("--scale")||1));
 if(c.width!==Math.round(w*ratio)||c.height!==Math.round(h*ratio)){c.width=Math.round(w*ratio);c.height=Math.round(h*ratio);}
 const g=c.getContext("2d");g.setTransform(c.width/w,0,0,c.height/h,0,0);g.clearRect(0,0,w,h);
 const colors=getComputedStyle(document.documentElement);const color=k=>colors.getPropertyValue("--"+k).trim();
 const rows=d.rows.filter(r=>Number.isFinite(r.elapsed)&&Number.isFinite(r.total)&&r.total>0);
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
function render(d){
 lastData=d;
 const isBreak=d.phase==="break"||d.phase==="finished";
 screenEl.classList.toggle("break-mode",isBreak);
 document.querySelector(".break-panel").hidden=!isBreak;
 $("simulation").hidden=!d.simulation;
 const status="Run "+d.run+(d.phase==="paused"||d.phase==="break"||d.phase==="finished"||d.phase==="waiting"?" · "+d.state:"");
 put("event",d.event);put("clock",d.clock);put("state",status);
 put("timed",d.timed,isBreak&&Number.isFinite(d.runTarget)?(d.timed>=d.runTarget?"good":"bad"):"");
 put("runTarget","Target: "+num(d.runTarget));put("dayTimed",d.dayTimed);put("dayTarget","Target: "+num(d.dayTarget));
 const day=projectedDifference(d.projected,d.dayTarget);
 put("projected",num(d.projected)+(Number.isFinite(d.dayTarget)?" / "+num(d.dayTarget):""),day.tone);
 $("dayProjectionLine").hidden=d.phase==="finished";
 put("official",d.official);put("rejected","Rejects: "+(d.rejected??"—"));
 put("rating",d.rating);put("dayRating","Day average: "+num(d.dayRating,2)+(d.warnings?" · Warnings: "+d.warnings:""));
 for(const id of ["countdownLabel","countdown","catchNow","shearNow","currentLeft","pen","nextFill","lastRefill","drink","alert"])put(id,d[id]);
 put("current",sec(d.current),d.currentTone);
 put("currentLeft",d.currentLeft,d.currentTone);
 put("penUntil",d.penDue?"REFILL NOW":num(d.penUntil),d.penDue?"bad":"");
 $("penUntilLabel").textContent=d.penDue?"Refill due":"Sheep until refill";
 $("penUntil").parentElement.classList.toggle("due",d.penDue);
 if(d.penDue&&!d.active){put("penUntil","Due");$("penUntil").parentElement.classList.remove("due");}
 $("refill").textContent=d.active&&d.refill!=="—"&&!d.penDue?d.refill:"";
 const alertText=d.alert==="—"?(d.active?"No timing alerts":"—"):d.alert;put("alert",alertText);
 for(const id of ["drink","alert"]){const val=String(d[id]);$(id).parentElement.classList.toggle("due",/due|now|last quarter|delay|in [0-9]+s/i.test(val));}
 for(const id of ["avgCatch","avgShear","avgTotal","required"])put(id,sec(d[id]),id==="avgTotal"&&d.avgTotal!=null&&d.required>0?(d.avgTotal<=d.required?"good":"bad"):"");
 trend("catchTrend",d.catchTrend);trend("shearTrend",d.shearTrend);
 put("hourly",num(d.hourly,1));
 const ahead=timeDifference(d.runAheadSeconds),projected=projectedDifference(d.runProjected,d.runTarget);
 put("runAhead",ahead.text,ahead.tone);put("runProjected",num(d.runProjected)+(Number.isFinite(d.runTarget)?" / "+num(d.runTarget):""),projected.tone);
 put("projectedStatus",projected.text,projected.tone);
 put("paceDifference",d.paceDifference,d.paceTone);put("targetCatch",d.targetCatch);put("targetMargin",d.targetMargin,d.marginTone);put("finalCatch",d.finalCatch);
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
 const log=$("log");log.replaceChildren();for(const r of d.rows.slice(-5).reverse()){const tr=document.createElement("tr");for(const v of [r.number,num(r.catch,2),num(r.shear,2),num(r.total,2)]){const td=document.createElement("td");td.textContent=v;tr.append(td);}if(d.required>0&&Number.isFinite(r.total))tr.lastElementChild.className=r.total<=d.required?"good":"bad";log.append(tr);}graph(d);
}
addEventListener("message",e=>{if(!window.opener||e.source!==window.opener||e.origin!==location.origin||e.data?.type!=="sheariq-live-tv-v1")return;try{render(e.data.data);lastUpdate=Date.now();screenEl.classList.remove("stale");}catch(err){console.warn("Invalid TV update",err);}});
setInterval(()=>{if(Date.now()-lastUpdate>3500){screenEl.classList.add("stale");$("connection").textContent=lastUpdate?"Display disconnected — check operator dashboard":"Waiting for operator dashboard — open Live TV from the dashboard";}},500);
