"use strict";
const $=id=>document.getElementById(id);
const screenEl=$("screen");
let lastUpdate=0;
const num=(n,d=0)=>typeof n==="number"&&Number.isFinite(n)?n.toFixed(d):"—";
const sec=n=>num(n,2)==="—"?"—":num(n,2)+" s";
function resize(){screenEl.style.setProperty("--scale",Math.min(innerWidth/1600,innerHeight/900));}
addEventListener("resize",resize);resize();
$("fullscreen").addEventListener("click",()=>document.documentElement.requestFullscreen?.().catch(()=>{}));
function put(id,value,tone=""){const el=$(id);el.textContent=value==null||value===""?"—":value;el.classList.remove("good","bad","due","paused","live");if(tone)el.classList.add(tone);}
function sheepDifference(n){
 if(!Number.isFinite(n))return {text:"—",tone:""};
 if(Math.abs(n)<0.05)return {text:"On target",tone:"good"};
 return {text:Math.abs(n).toFixed(1)+" sheep "+(n>0?"ahead":"behind"),tone:n>0?"good":"bad"};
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
 const rows=d.rows.filter(r=>Number.isFinite(r.elapsed)&&Number.isFinite(r.total)&&r.total>0);
 const values=rows.map(r=>r.total);if(d.required>0)values.push(d.required);
 if(!values.length){g.fillStyle="#b3b5bb";g.font="21px Arial";g.textAlign="center";g.fillText("Waiting for completed sheep",w/2,h/2);return;}
 const lo=Math.max(0,Math.floor((Math.min(...values)-2)/5)*5),hi=Math.max(lo+10,Math.ceil((Math.max(...values)+2)/5)*5);
 const x0=51,x1=w-20,y0=12,y1=h-36,span=Math.max(d.duration||1,...rows.map(r=>r.elapsed));
 const x=t=>x0+(x1-x0)*t/span,y=v=>y1-(y1-y0)*(v-lo)/(hi-lo);
 g.font="17px Arial";g.textAlign="right";
 for(let i=0;i<=4;i++){let v=lo+(hi-lo)*i/4;g.strokeStyle="#383b40";g.beginPath();g.moveTo(x0,y(v));g.lineTo(x1,y(v));g.stroke();g.fillStyle="#b3b5bb";g.fillText(v.toFixed(1),x0-6,y(v)+5);}
 g.textAlign="center";for(let t=0;t<=span;t+=900){g.strokeStyle="#303237";g.beginPath();g.moveTo(x(t),y0);g.lineTo(x(t),y1);g.stroke();g.fillStyle="#b3b5bb";g.fillText(Math.round(t/60)+"m",x(t),h-8);}
 if(d.required>0){g.strokeStyle="#e7e7e9";g.lineWidth=2;g.setLineDash([8,5]);g.beginPath();g.moveTo(x0,y(d.required));g.lineTo(x1,y(d.required));g.stroke();g.setLineDash([]);}
 g.lineWidth=1.6;g.strokeStyle="#777b82";g.beginPath();rows.forEach((r,i)=>i?g.lineTo(x(r.elapsed),y(r.total)):g.moveTo(x(r.elapsed),y(r.total)));g.stroke();
 for(const r of rows){g.fillStyle=d.required>0?(r.total<=d.required?"#70e0aa":"#ff747c"):"#b3b5bb";g.beginPath();g.arc(x(r.elapsed),y(r.total),3.4,0,Math.PI*2);g.fill();if(r.marked){g.strokeStyle="#dbdce0";g.beginPath();g.moveTo(x(r.elapsed),y(r.total)-7);g.lineTo(x(r.elapsed)+7,y(r.total));g.lineTo(x(r.elapsed),y(r.total)+7);g.lineTo(x(r.elapsed)-7,y(r.total));g.closePath();g.stroke();}}
}
function render(d){
 put("event",d.event);put("clock",d.clock);put("state",(d.simulation?"SIMULATION  ·  ":"")+"Run "+d.run+" of "+d.runs+"  ·  "+d.state,d.state==="Paused"?"paused":d.active&&!d.simulation?"live":"");
 put("timed",d.timed);put("runTarget","Target: "+num(d.runTarget));put("dayTimed",d.dayTimed);put("dayTarget","Target: "+num(d.dayTarget));
 put("official",d.official);put("rejected","Rejects: "+(d.rejected??"—"));
 put("rating",d.rating);put("dayRating","Day average: "+num(d.dayRating,2)+(d.warnings?" · Warnings: "+d.warnings:""));
 for(const id of ["countdownLabel","countdown","current","catchNow","shearNow","currentLeft","pen","penSource","nextFill","refill","drink","alert"])put(id,d[id]);
 put("currentLeft",d.currentLeft,/over$/.test(d.currentLeft)?"bad":/left$/.test(d.currentLeft)?"good":"");
 put("penStatus",d.penStatus,/refill (now|due)/i.test(d.penStatus)?"due":"");
 const alertText=d.alert==="—"?(d.active?"No timing alerts":"—"):d.alert;put("alert",alertText);
 for(const id of ["drink","alert"]){const val=String(d[id]);$(id).parentElement.classList.toggle("due",/due|now|last quarter|delay|in [0-9]+s/i.test(val));}
 for(const id of ["avgCatch","avgShear","avgTotal","required"])put(id,sec(d[id]),id==="avgTotal"&&d.avgTotal!=null&&d.required>0?(d.avgTotal<=d.required?"good":"bad"):"");
 put("hourly",num(d.hourly,1));
 const ahead=sheepDifference(d.runAhead),projected=projectedDifference(d.runProjected,d.runTarget);
 put("runAhead",ahead.text,ahead.tone);put("runProjected",num(d.runProjected)+(Number.isFinite(d.runTarget)?" / "+num(d.runTarget):""),projected.tone);
 put("projectedStatus",projected.text,projected.tone);const day=projectedDifference(d.projected,d.dayTarget);put("projected",num(d.projected)+(Number.isFinite(d.dayTarget)?" / "+num(d.dayTarget):""),day.tone);
 put("paceDifference",d.paceDifference,d.paceTone);put("targetCatch",d.targetCatch);put("targetMargin",d.targetMargin,d.marginTone);put("finalCatch",d.finalCatch);
 const log=$("log");log.replaceChildren();for(const r of d.rows.slice(-5).reverse()){const tr=document.createElement("tr");for(const v of [r.number,num(r.catch,2),num(r.shear,2),num(r.total,2)]){const td=document.createElement("td");td.textContent=v;tr.append(td);}if(d.required>0)tr.lastElementChild.className=r.total<=d.required?"good":"bad";log.append(tr);}graph(d);
}
addEventListener("message",e=>{if(!window.opener||e.source!==window.opener||e.origin!==location.origin||e.data?.type!=="sheariq-live-tv-v1")return;try{render(e.data.data);lastUpdate=Date.now();screenEl.classList.remove("stale");}catch(err){console.warn("Invalid TV update",err);}});
setInterval(()=>{if(Date.now()-lastUpdate>3500){screenEl.classList.add("stale");$("connection").textContent=lastUpdate?"Display disconnected — check operator dashboard":"Waiting for operator dashboard — open Live TV from the dashboard";}},500);
