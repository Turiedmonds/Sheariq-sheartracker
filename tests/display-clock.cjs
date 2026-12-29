// Independent clocks (as in two browser windows), deterministic refresh/delay.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const source=fs.readFileSync("display-clock.js","utf8");
let epoch=1700000000000;
function window(origin){
  const c=vm.createContext({performance:{timeOrigin:origin,now:()=>epoch-origin}});
  vm.runInContext(source,c);return vm.runInContext("DisplayClock",c);
}
const dash=window(epoch-5678),tv=window(epoch-1234);
function close(a,b){assert.ok(Math.abs(a-b)<0.000001,`${a} != ${b}`);}
let anchor={at:epoch,clock:25199.9,clockMoving:true,remaining:300,countdownMoving:true,
 elapsed:0,runMoving:true,phase:"catch",sample:{total:1.235,catchTime:1.235,shearTime:0},required:44.172};
const original=anchor.at;
for(let i=0;i<60;i++){
 epoch=original+i*16;
 const a=dash.project(anchor),b=tv.project(anchor);
 close(a.total,b.total);close(a.catchTime,b.catchTime);close(a.shearTime,0);
 close(a.total,1.235+(epoch-original)/1000);
}
assert.equal(tv.official(tv.project(anchor).clock),"7:00:00 AM");
// No accumulated frame-to-frame drift across repeated anchors, arbitrary latency and dropped frames.
for(let i=0;i<10000;i++){
 const t=original+1000+i*100;
 anchor={...anchor,at:t,clock:25200+(t-original)/1000,phase:"shear",
  sample:{total:2+(t-original)/1000,catchTime:2,shearTime:(t-original)/1000}};
 epoch=t+37+(i%7)*17;
 const a=dash.project(anchor),b=tv.project(anchor);
 close(a.total,b.total);close(b.total,2+(epoch-original)/1000);close(b.catchTime,2);
 const p=tv.parts(b);close(p.total,p.catchTime+p.shearTime);
}
const final=tv.project(anchor);
const held={...anchor,at:epoch,clock:final.clock,remaining:final.remaining,clockMoving:false,countdownMoving:false,runMoving:false,phase:null,sample:final};
epoch+=20000;
close(tv.project(held).total,final.total);close(tv.project(held).remaining,final.remaining);
assert.ok(tv.fresh(held));
// Stale running sample cannot advance beyond lease; no stale motor sample displayed.
assert.ok(!tv.fresh(anchor));close(tv.project(anchor).total,anchor.sample.total+tv.LEASE_MS/1000);
anchor={...anchor,at:epoch,validUntil:epoch+75,remaining:.04};
assert.ok(tv.fresh(anchor));epoch+=80;
assert.equal(tv.project(anchor).total,null);assert.equal(tv.project(anchor).remaining,0);
assert.equal(tv.countdown(tv.project(anchor).remaining),"00:00");
assert.equal(tv.official(86400),"12:00:00 AM");
assert.equal(tv.official(-1),"11:59:59 PM");
assert.ok(!tv.fresh({...anchor,at:epoch+100}));
console.log("Shared display clock: independent origins, 10,000 samples, phase, rounding, pause, expiry, midnight and countdown passed.");
