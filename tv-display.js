"use strict";
const $=id=>document.getElementById(id);
const screenEl=$("screen");
let lastUpdate=0;
const num=(n,d=0)=>typeof n==="number"&&Number.isFinite(n)?n.toFixed(d):"—";
const sec=n=>num(n,2)==="—"?"—":num(n,2)+" s";
function resize(){screenEl.style.setProperty("--scale",Math.min(innerWidth/1600,innerHeight/900));}
addEventListener("resize",resize);resize();
$("fullscreen").addEventListener("click",()=>document.documentElement.requestFullscreen?.().catch(()=>{}));
function put(id,value,tone=""){const el=$(id);el.textContent=value==null||value===""?"—":value;el.className=tone;}
function countdownText(n){if(!Number.isFinite(n))return "—";const s=Math.round(Math.abs(n));return Math.floor(s/60)+":"+String(s%60).padStart(2,"0")+(n<0?" behind":" ahead");}
function graph(d){
 const c=$("pace"),g=c.getContext("2d"),w=c.width,h=c.height;
 g.clearRect(0,0,w,h);
 const rows=d.rows.filter(r=>Number.isFinite(r.elapsed)&&Number.isFinite(r.total)&&r.total>0);
 const values=rows.map(r=>r.total);if(d.required>0)values.push(d.required);
 if(!values.length){g.fillStyle="#625c57";g.font="21px Arial";g.textAlign="center";g.fillText("Waiting for completed sheep",w/2,h/2);return;}
 const lo=Math.max(0,Math.floor((Math.min(...values)-2)/5)*5),hi=Math.max(lo+10,Math.ceil((Math.max(...values)+2)/5)*5);
 const x0=51,x1=w-20,y0=12,y1=h-36,span=Math.max(d.duration||1,...rows.map(r=>r.elapsed));
 const x=t=>x0+(x1-x0)*t/span,y=v=>y1-(y1-y0)*(v-lo)/(hi-lo);
 g.font="17px Arial";g.textAlign="right";
 for(let i=0;i<=4;i++){let v=lo+(hi-lo)*i/4;g.strokeStyle="#ddd8d2";g.beginPath();g.moveTo(x0,y(v));g.lineTo(x1,y(v));g.stroke();g.fillStyle="#625c57";g.fillText(v.toFixed(1),x0-6,y(v)+5);}
 g.textAlign="center";for(let t=0;t<=span;t+=900){g.strokeStyle="#e5e0db";g.beginPath();g.moveTo(x(t),y0);g.lineTo(x(t),y1);g.stroke();g.fillStyle="#625c57";g.fillText(Math.round(t/60)+"m",x(t),h-8);}
 if(d.required>0){g.strokeStyle="#986522";g.lineWidth=2;g.setLineDash([8,5]);g.beginPath();g.moveTo(x0,y(d.required));g.lineTo(x1,y(d.required));g.stroke();g.setLineDash([]);}
 g.lineWidth=1.6;g.strokeStyle="#9b948c";g.beginPath();rows.forEach((r,i)=>i?g.lineTo(x(r.elapsed),y(r.total)):g.moveTo(x(r.elapsed),y(r.total)));g.stroke();
 for(const r of rows){g.fillStyle=d.required>0?(r.total<=d.required?"#21674e":"#a72d35"):"#625c57";g.beginPath();g.arc(x(r.elapsed),y(r.total),3.4,0,Math.PI*2);g.fill();if(r.marked){g.strokeStyle="#625c57";g.beginPath();g.moveTo(x(r.elapsed),y(r.total)-7);g.lineTo(x(r.elapsed)+7,y(r.total));g.lineTo(x(r.elapsed),y(r.total)+7);g.lineTo(x(r.elapsed)-7,y(r.total));g.closePath();g.stroke();}}
}
function render(d){
 put("event",d.event);put("clock",d.clock);put("state",(d.simulation?"SIMULATION · ":"")+"Run "+d.run+" / "+d.runs+" · "+d.state);
 put("timed",d.timed);put("runTarget","Run target: "+num(d.runTarget));put("dayTimed",d.dayTimed);put("dayTarget","Day target: "+num(d.dayTarget));
 put("official",d.official??"Not confirmed");put("rejected","Rejects: "+(d.rejected??"Not confirmed"));
 put("rating",d.rating??"Not confirmed");put("dayRating","Day average: "+num(d.dayRating,2)+(d.warnings?" · Warnings: "+d.warnings:""));
 for(const id of ["countdownLabel","countdown","current","catchNow","shearNow","motor","pen","penStatus","penModel","lastFill","drink","cutter","comb","refill","alert"])put(id,d[id]);
 for(const id of ["drink","cutter","comb","refill","alert"]){const val=String(d[id]);const p=val.match(/^(?:in )?(?:(\d+):)?(\d+):(\d+)$/);$(id).parentElement.classList.toggle("due",/due|now|last quarter|delay/i.test(val)||!!(p&&Number(p[1]||0)*3600+Number(p[2])*60+Number(p[3])<=60));}
 for(const id of ["avgCatch","avgShear","avgTotal","required","requiredRemaining"])put(id,sec(d[id]),id==="avgTotal"&&d.avgTotal!=null&&d.required>0?(d.avgTotal<=d.required?"good":"bad"):"");
 put("hourly",num(d.hourly,1));put("runProjected",num(d.runProjected));put("projected",num(d.projected));put("buffer",countdownText(d.buffer),d.buffer==null?"":d.buffer>=0?"good":"bad");
 const log=$("log");log.replaceChildren();for(const r of d.rows.slice(-5).reverse()){const tr=document.createElement("tr");for(const v of [r.number,num(r.catch,2),num(r.shear,2),num(r.total,2)]){const td=document.createElement("td");td.textContent=v;tr.append(td);}if(d.required>0)tr.lastElementChild.className=r.total<=d.required?"good":"bad";log.append(tr);}graph(d);
}
addEventListener("message",e=>{if(!window.opener||e.source!==window.opener||e.origin!==location.origin||e.data?.type!=="sheariq-live-tv-v1")return;try{render(e.data.data);lastUpdate=Date.now();screenEl.classList.remove("stale");}catch(err){console.warn("Invalid TV update",err);}});
setInterval(()=>{if(Date.now()-lastUpdate>3500){screenEl.classList.add("stale");$("connection").textContent=lastUpdate?"Display disconnected — check operator dashboard":"Waiting for operator dashboard — open Live TV from the dashboard";}},500);
