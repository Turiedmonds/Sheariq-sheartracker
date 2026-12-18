// node tests/trial.cjs — no packages or network. Exercise the app's real
// state, calculations, rendering calls and storage with a minimal DOM.
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const html = fs.readFileSync("index.html","utf8");
const source = fs.readFileSync("script.js","utf8");
const noop = ()=>{};
function element() {
  return {value:"", textContent:"", innerHTML:"", style:{setProperty:noop,removeProperty:noop},
    hidden:true, dataset:{}, classList:{toggle:noop,add:noop,remove:noop,contains:()=>false},
    querySelector:()=>null,querySelectorAll:()=>[],closest:()=>null,children:[],options:[],
    addEventListener:noop, removeEventListener:noop, setAttribute:noop, removeAttribute:noop,
    getAttribute:()=>null,appendChild:noop,append:noop,replaceChildren:noop,remove:noop,
    getBoundingClientRect:()=>({width:0,height:0}),focus:noop,scrollIntoView:noop,
    getContext:()=>new Proxy({measureText:()=>({width:0})},{get:(o,k)=>o[k]||noop})};
}
function fresh(storage=new Map()) {
  const ids = new Map();
  for(const [tag,id] of html.matchAll(/<[^>]*\sid="([^"]+)"[^>]*>/g))
    ids.set(id,{...element(),id,value:tag.match(/value="([^"]*)"/)?.[1]||""});
  const scope = {assert,console:{...console,log:noop,debug:(m,e)=>{if(e instanceof Object || e?.stack)throw e}},getComputedStyle:()=>({getPropertyValue:noop}),performance:{timeOrigin:1700000000000,now:()=>scope.t},
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    document:{...element(),getElementById:id=>ids.get(id)||null,createElement:element,
      createTextNode:element,body:element(),documentElement:element()},
    t:100, navigator:{},location:{protocol:"http:"},addEventListener:noop,HTMLElement:class {},
    setInterval:noop,clearInterval:noop,setTimeout:noop,clearTimeout:noop, requestAnimationFrame:noop,
    structuredClone,URLSearchParams,TextEncoder,TextDecoder,atob,btoa,Blob};
  scope.window=scope;
  const ctx=vm.createContext(scope);
  const run=code=>vm.runInContext(code,ctx);
  run(source.split("\ninitialize();")[0]);
  run(`
    let wall=Date.UTC(2026,11,19,15);
    Date.now=()=>wall+t;
    appState.autosaveEnabled=true;
    function advance(s){t+=s*1000;updateLivePanel();updateDayClockDisplay()}
    function begin(type='8',start='07:00'){
      elements.runType.value=type;elements.dayStartTimeInput.value=start;
      setSimulationMode(true);startRun()
    }
    function cycle(c=4,s=30){advance(c);handleMotorOn();advance(s);handleMotorOff()}
  `);
  return run;
}
async function test(){
  const storage=new Map();
  let run=fresh(storage);
  run(`
    begin();advance(4);handleMotorOn();wall+=3600000;advance(30);handleMotorOff();
    assert.equal(formatSheepLogClock(appState.sheep[0],"end"),"07:00:34");
    advance(3);handleMotorOn();correctClock(2);advance(30);handleMotorOff();
    assert.equal(getEffectiveElapsedSeconds(),69);
    assert.equal(appState.sheep[1].shearDuration,30);
    assert.equal(appState.sheep[0].fullCycle,34);
    setPaused(true);advance(20);setPaused(false);correctClock(-1);
    assert.equal(getCurrentDayClockSeconds(),25268)
  `);
  fresh(storage)(`autosaveState();loadLastSave();
    assert.equal(appState.sheep.length,2);assert.equal(getEffectiveElapsedSeconds(),68)`);
  await fresh()(`(async()=>{
    begin('8','23:59');cycle(4,60);
    assert.equal(formatClock(appState.sheep[0].endTime),"00:00:04");
    appState.simulationMode=false;
    const seq=[false,true,null,true,false,true,false,true,false];
    fetchShellyState=async()=>{t+=200;let value=seq.shift();return {ok:value!==null,parsedState:value,responseTimeMs:10}};
    while(seq.length)await pollShelly();
    assert.equal(appState.sheep.length,2);assert.ok(appState.timingNotes.length>=1)
  })()`);
  console.log("Clock, pause, midnight, reload and mocked Shelly interruption passed");
  for(const type of ["8","9"]){
    run=fresh();
    run(`begin("${type}");`);
    const runs=type==="8"?[7200,7200,7200,7200]:[7200,6300,6300,6300,6300];
    const breaks=type==="8"?[1800,3600,1800]:[3600,1800,3600,1800];
    let clock=25200;
    for(const [index,length] of runs.entries()){
      run(`
        assert.equal(appState.currentRunIndex,${index});
        assert.equal(getCurrentDayClockSeconds(),${clock});
        advance(${length}-2);handleMotorOn();advance(2);
        assert.ok(appState.pendingBreakAfterCurrentSheep);
        advance(5);handleMotorOff();
        assert.equal(appState.completedRuns.length,${index+1});
        assert.equal(appState.completedRuns.at(-1).sheep[0].shearDuration,7);
        assert.equal(appState.completedRuns.at(-1).effectiveElapsedSeconds,${length});
        hideBreakBannerForCurrentBreak();handleMotorOn();handleMotorOff();
        assert.equal(appState.sheep.length,1);
      `);
      if(index<breaks.length){
        run(`
          assert.equal(getBreakDisplayDetails().remainingSeconds,${breaks[index]-5});
          elements.runHistoryModalOverlay.hidden=false;
          advance(${breaks[index]-65});assert.equal(getBreakDisplayDetails().warningText,"1 minute left");
          advance(50);assert.equal(getBreakDisplayDetails().warningText,"Get ready");
          advance(10);assert.ok(appState.runActive);
          assert.equal(elements.runHistoryModalOverlay.hidden,false);
        `);
        clock+=length+breaks[index];
      }
    }
    run('advance(30);assert.ok(appState.dayComplete);assert.equal(appState.runActive,false)');
  }
  fresh()('begin();t+=7200000;handleMotorOn();assert.ok(appState.breakActive);assert.equal(appState.daySheep.length,0)');
  fresh()('begin();cycle();correctClock(7166);assert.ok(appState.breakActive);correctClock(1800);assert.equal(getCurrentDayClockSeconds(),34200)');
  fresh()('begin();advance(7200+1800+12);assert.equal(getEffectiveElapsedSeconds(),12)');
  console.log("Both schedules, cutoff, late finishes, break warnings, history and delayed restart passed");
}
test().catch(e=>{console.error(e);process.exitCode=1});
