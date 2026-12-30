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
    keyHandlers:[],document:{...element(),addEventListener:(name,fn,o)=>{if(name==="keydown" && o?.capture)scope.keyHandlers.push(fn)},getElementById:id=>ids.get(id)||null,createElement:element,
      createDocumentFragment:element,createTextNode:element,body:element(),documentElement:element()},
    t:100, navigator:{},location:{protocol:"http:"},resizeHandlers:[],addEventListener:(name,fn)=>{if(name==="resize")scope.resizeHandlers.push(fn)},HTMLElement:class {},HTMLTableElement:class {},HTMLCanvasElement:class {},HTMLTextAreaElement:class {},HTMLTemplateElement:class {},HTMLInputElement:class {},HTMLButtonElement:class {},HTMLSelectElement:class {},
    setInterval:noop,clearInterval:noop,setTimeout:noop,clearTimeout:noop, requestAnimationFrame:noop,
    structuredClone,URL,URLSearchParams,TextEncoder,TextDecoder,atob,btoa,Blob};
  scope.window=scope;
  const ctx=vm.createContext(scope);
  const run=code=>vm.runInContext(code,ctx);
  run(fs.readFileSync("analysis.js","utf8"));
  run(fs.readFileSync("display-clock.js","utf8"));
  run(fs.readFileSync("review-ui.js","utf8"));
  run(source);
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
  fresh()(`(()=>{
    elements.runType.value="8";elements.dayStartTimeInput.value="07:00";
    setSimulationMode(true);setSimulationRunLengthMode("test5");startRun();
    assert.equal(getCurrentRunDurationSeconds(),300);
    advance(4);
    let a=dashboardTimingView.timingAnchor;
    assert.equal(a.phase,"catch");assert.equal(a.sample.total,4);
    t+=53;paintDashboardTimers(a,DisplayClock.now());
    assert.equal(elements.currentCatch.textContent,"4.053s");
    assert.equal(elements.currentTotalSheepTime.textContent,"4.053s");
    assert.equal(liveTvSnapshot().current,4.053);
    handleMotorOn();a=dashboardTimingView.timingAnchor;assert.equal(a.phase,"shear");
    t+=75;paintDashboardTimers(a,DisplayClock.now());
    assert.equal(elements.currentCatch.textContent,"4.053s");assert.equal(elements.currentShear.textContent,"0.075s");
    assert.equal(liveTvSnapshot().shearNow,"0.075s");
    correctClock(2);
    assert.equal(dashboardTimingView.timingAnchor.sample.total,4.128);
    assert.equal(dashboardTimingView.timingAnchor.clock,25206.128);
    setPaused(true);a=dashboardTimingView.timingAnchor;
    assert.equal(a.phase,null);assert.ok(!DisplayClock.moving(a));
    const frozen=liveTvSnapshot();t+=60000;
    assert.equal(liveTvSnapshot().current,frozen.current);
    const saved=JSON.parse(JSON.stringify(getAutosavePayload()));
    setPaused(false);assert.equal(dashboardTimingView.timingAnchor.phase,"shear");
    advance(3);handleMotorOff();assert.equal(dashboardTimingView.timingAnchor.phase,"catch");
    assert.equal(dashboardTimingView.timingAnchor.sample.total,0);
    assert.ok(restoreSessionPayload(saved,{forcePaused:true,source:"manual"}));
    assert.equal(liveTvSnapshot().current,frozen.current);
    assert.equal(liveTvSnapshot().clock,frozen.clock);
    assert.ok(Math.abs(dashboardTimingView.timingAnchor.at-DisplayClock.now())<1);
    setPaused(false);advance(1);assert.equal(liveTvSnapshot().current,5.128);
    handleMotorOff();
    advance(getRunCountdownSeconds()+1);
    a=dashboardTimingView.timingAnchor;assert.ok(a.breakActive);assert.equal(a.phase,null);
    const left=a.remaining;t+=250;paintDashboardTimers(a,DisplayClock.now());
    assert.equal(elements.breakRemaining.textContent,DisplayClock.countdown(left-.25));
    setPaused(true);assert.ok(!DisplayClock.moving(dashboardTimingView.timingAnchor));
  })()`);
  fresh()(`(()=>{
    elements.targetSheepInput.value="720";begin();
    const req=calculateTargetMetrics().requiredCycle;
    assert.ok(req>0);
    assert.equal(liveTvSnapshot().runAheadSeconds,null);
    assert.equal(liveTvSnapshot().dailyExtremes.fastest,null);
    cycle(4,req-6);
    let tv=liveTvSnapshot();
    assert.ok(Math.abs(tv.runAheadSeconds-2)<1e-8);
    assert.equal(tv.timePosition.text,"2.000 s gained");assert.equal(tv.timePosition.tone,"good");
    assert.equal(tv.dailyExtremes.fastest.dayNumber,1);
    assert.equal(tv.dailyExtremes.fastest.run,1);
    assert.equal(tv.fastestHighlight,null);
    cycle(4,req-7);
    tv=liveTvSnapshot();
    assert.ok(Math.abs(tv.runAheadSeconds-5)<1e-8);
    assert.equal(tv.dailyExtremes.fastest.dayNumber,2);
    assert.equal(tv.dailyExtremes.slowest.dayNumber,1);
    assert.equal(tv.fastestHighlight.improvement,1);
    assert.equal(tv.fastestHighlight.seconds,tv.dailyExtremes.fastest.seconds);
    assert.equal(tv.fastestHighlight.expiresAt-DisplayClock.now(),5000);
    assert.equal(tv.timePosition.text,document.getElementById("runTargetPosition").textContent);
    const before=tv.timePosition.text;
    correctClock(3);assert.equal(liveTvSnapshot().timePosition.text,before);
    advance(4);handleMotorOn();advance(req+1);
    assert.equal(liveTvSnapshot().timePosition.text,before);
    assert.equal(liveTvSnapshot().fastestHighlight,null);
    handleMotorOff();tv=liveTvSnapshot();
    assert.equal(tv.timePosition.text,"0.000 s");
    assert.equal(tv.timePosition.tone,"");
    assert.equal(tv.dailyExtremes.slowest.dayNumber,3);
    cycle(4,req+1);tv=liveTvSnapshot();
    assert.equal(tv.timePosition.text,"5.000 s lost");assert.equal(tv.timePosition.tone,"bad");
    assert.equal(tv.fastestHighlight,null);
    cycle(4,req-7);assert.equal(liveTvSnapshot().fastestHighlight,null); // equal best
    cycle(4,req-8);
    assert.equal(liveTvSnapshot().fastestHighlight.dayNumber,6);
    const saved=JSON.parse(JSON.stringify(getAutosavePayload()));
    assert.ok(restoreSessionPayload(saved,{forcePaused:true,source:"manual"}));
    assert.equal(liveTvSnapshot().fastestHighlight,null);
    assert.equal(liveTvSnapshot().dailyExtremes.fastest.dayNumber,6);
    assert.equal(liveTvSnapshot().dailyExtremes.slowest.dayNumber,3);
    setPaused(false);
    advance(getRunCountdownSeconds()+1);
    assert.equal(liveTvSnapshot().phase,"break");
    assert.equal(liveTvSnapshot().dailyExtremes.fastest.dayNumber,6);
    advance(getBreakDisplayDetails().remainingSeconds+1);
    tv=liveTvSnapshot();assert.equal(tv.run,2);
    assert.equal(tv.timePosition.seconds,null);
    assert.equal(tv.dailyExtremes.fastest.run,1);
    cycle(4,req-12);tv=liveTvSnapshot();
    assert.equal(tv.dailyExtremes.fastest.run,2);
    assert.equal(tv.dailyExtremes.fastest.dayNumber,7);
    assert.equal(tv.fastestHighlight.run,2);
    startNewDay();
    assert.equal(liveTvSnapshot().dailyExtremes.fastest,null);
    assert.equal(liveTvSnapshot().fastestHighlight,null);
  })()`);
  await fresh()(`(async()=>{
    elements.targetSheepInput.value="720";begin();cycle(4,30);cycle(4,29);
    assert.ok(liveTvSnapshot().fastestHighlight);
    confirmModal=async()=>true;
    const undone=await undoLastSheep();
    assert.ok(undone.success);assert.equal(liveTvSnapshot().fastestHighlight,null);
    assert.equal(liveTvSnapshot().dailyExtremes.fastest.dayNumber,1);
    setPaused(false);cycle(4,28);
    assert.ok(liveTvSnapshot().fastestHighlight);
    const result=mergeAdjacentSheepEntries(appState.sheep[0],appState.sheep[1]);
    assert.ok(result.success);refreshAfterSheepEntry();
    assert.equal(liveTvSnapshot().fastestHighlight,null);
    assert.equal(liveTvSnapshot().dailyExtremes.fastest.dayNumber,1);
    appState.sheep=[{fullCycle:0},{fullCycle:NaN},{fullCycle:null},{fullCycle:38}];
    assert.equal(runTargetPosition({requiredCycle:40}).seconds,2);
    assert.equal(runTargetPosition({requiredCycle:0}).seconds,null);
    for(const [fullCycle,expected,tone] of [[39.622,"0.378 s gained","good"],[40.001,"0.001 s lost","bad"],[39.999,"0.001 s gained","good"],[40.0004,"0.000 s",""],[40,"0.000 s",""],[40.378,"0.378 s lost","bad"],[150.123,"110.123 s lost","bad"]]){
      appState.sheep=[{fullCycle}];
      const result=runTargetPosition({requiredCycle:40});
      assert.equal(result.text,expected);assert.equal(result.tone,tone);
      assert.ok(Math.abs(result.seconds-(40-fullCycle))<1e-10);
    }
    appState.sheep=[];assert.equal(runTargetPosition({requiredCycle:40}).text,"N/A");
  })()`);
  console.log("Completed-only pace, daily best/worst, celebration, pause/recovery, run transition, undo and merge passed");
  for(const [mode,minutes] of [["test5",5],["test10",10],["test15",15],["custom",17]]){
    fresh()(`elements.runType.value="8";setSimulationMode(true);setSimulationCustomMinutes(${minutes});
      setSimulationRunLengthMode("${mode}");startRun();assert.equal(getCurrentRunDurationSeconds(),${minutes*60});
      t+=250;const projected=DisplayClock.project(dashboardTimingView.timingAnchor);
      assert.equal(projected.total,.25);assert.equal(projected.remaining,${minutes*60}-.25);`);
  }
  console.log("Shared dashboard timing anchor, all test run modes, motor edges, clock correction, manual restore and break passed");
  const legacy=new Map([["sheariq.penFillFinalTargetByRecordType",'{"strongWoolEwes":120,"strongWoolLambs":180}'],["unrelated","keep"]]);
  fresh(legacy)('migrateLegacyFinalRefillSettings();migrateLegacyFinalRefillSettings();assert.equal("finalFillTargetByRecordType" in appState,false)');
  assert.equal(legacy.has("sheariq.penFillFinalTargetByRecordType"),false);
  assert.equal(legacy.get("unrelated"),"keep");
  const corrupt=new Map([["sheariq.penFillFinalTargetByRecordType","{bad"]]);
  fresh(corrupt)('migrateLegacyFinalRefillSettings()');
  assert.equal(corrupt.has("sheariq.penFillFinalTargetByRecordType"),false);

  await fresh()(`(()=>{
    const rule=getPenRule("strongWoolEwes");
    const profile={available:true,useful:3,gain:2,shear:35,catchAt:(stock)=>stock>=8?5:7};
    const input={rule,profile,penState:{physicalSheepTakenFromPen:125,currentPenCount:5,sheepTakenSinceLastFill:5},
      avgCycleSeconds:42,effectiveElapsedSeconds:5621,runDurationSeconds:6300,activeShear:true,shearElapsed:17,catchElapsed:0};
    const normal=simulateRefillSequence(input), reduced=simulateRefillSequence(input,[2,2]);
    assert.equal(normal.points[0].sheepNumber,128);
    assert.equal(reduced.points[0].sheepNumber,128);
    assert.equal(reduced.points[0].effectiveElapsedSeconds,normal.points[0].effectiveElapsedSeconds);
    assert.equal(reduced.points[1].sheepNumber,134);
    assert.equal(normal.points[1].sheepNumber,136);
    const due={...input,penState:{physicalSheepTakenFromPen:128,currentPenCount:2,sheepTakenSinceLastFill:8}};
    assert.equal(simulateRefillSequence(due,[1]).points[0].secondsFromNow,0);
    assert.equal(simulateRefillSequence(due,[1]).points[1].sheepNumber,135);
    const noGain=chooseRefillSequence({...input,profile:{...profile,useful:0}});
    assert.equal(noGain.reductions.length,0);
    const missing=chooseRefillSequence({...input,profile:{...profile,available:false}});
    assert.equal(missing.reductions.length,0);
    const late={...due,runDurationSeconds:due.effectiveElapsedSeconds+30};
    const lateResult=chooseRefillSequence(late);
    assert.equal(lateResult.reductions.length,0);
    assert.ok(lateResult.result.afterCount<=1);
    const boundary={...input,activeShear:false,catchElapsed:0,runDurationSeconds:input.effectiveElapsedSeconds+10};
    assert.equal(simulateRefillSequence(boundary).safeCount,1);
    assert.equal(simulateRefillSequence({...boundary,runDurationSeconds:boundary.runDurationSeconds-.01}).safeCount,0);
    // Safe opportunities are discrete: 32s can be the best available margin,
    // even with an internal 10s minimum. No unnecessary refill reduction.
    const marginInput={...boundary,runDurationSeconds:boundary.effectiveElapsedSeconds+32};
    const marginPlan=chooseRefillSequence(marginInput);
    assert.equal(marginPlan.result.safeCount,1);
    assert.equal(marginPlan.reductions.length,0);
    assert.equal(marginInput.runDurationSeconds-marginPlan.result.finalCatch.time,32);
    const selection={elapsed:marginInput.effectiveElapsedSeconds,duration:marginInput.runDurationSeconds,
      averageCatch:marginInput.runDurationSeconds-15,cycle:42,active:true,reliableTiming:true};
    const known={profileAvailable:true,timingKnown:true,finalCatch:marginPlan.result.finalCatch};
    assert.equal(selectFinalCatchPrediction(known,selection).time,marginInput.effectiveElapsedSeconds);
    assert.equal(selectFinalCatchPrediction(known,selection).source,"Pen refill forecast");
    assert.equal(selectFinalCatchPrediction({...known,profileAvailable:false},selection).time,selection.averageCatch);
    assert.equal(selectFinalCatchPrediction(known,{...selection,reliableTiming:false}).source,"Average pace estimate");
    assert.equal(selectFinalCatchPrediction({...known,finalCatch:null},selection).time,null);
    assert.equal(selectFinalCatchPrediction(known,{...selection,active:false}).time,null);
    assert.equal(selectFinalCatchPrediction(null,{...selection,averageCatch:selection.duration-9}).time,null);
    assert.equal(selectFinalCatchPrediction(null,{...selection,averageCatch:selection.duration-10}).time,selection.duration-10);
    let spread=false, changed=false;
    for(let remaining=400;remaining<=1800;remaining+=13){
      const result=chooseRefillSequence({...input,runDurationSeconds:input.effectiveElapsedSeconds+remaining});
      assert.ok(result.result.safeCount>=result.base.safeCount);
      if(result.reductions.length){
        changed=true;
        assert.equal(result.result.points.at(-1).reduction,0);
        assert.equal(result.result.points[0].sheepNumber,128);
        assert.ok(result.result.finalCatch.time<=input.effectiveElapsedSeconds+remaining-10);
        if(result.reductions.filter(Boolean).length>=2&&Math.max(...result.reductions)===1)spread=true;
      }
    }
    assert.ok(changed);assert.ok(spread);
    const lamb=getPenRule("strongWoolLambs");
    const lambPlan=simulateRefillSequence({...input,rule:lamb,penState:{physicalSheepTakenFromPen:20,currentPenCount:7,sheepTakenSinceLastFill:13}},[1]);
    assert.equal(lambPlan.points[0].sheepNumber,22);
    assert.equal(lambPlan.points[1].sheepNumber,36);
    assert.ok(lambPlan.points.every(p=>p.resultingPenCount<=20));
    const sheep=[],events=[];
    for(let i=0;i<3;i++){
      events.push({runIndex:0,recordType:"strongWoolEwes",physicalSheepTakenFromPen:i*8,actualFillAmount:8,resultingPenCount:10,source:i===2?"assumedFull":"full"});
      for(let k=1;k<=8;k++)sheep.push({number:i*8+k,catchDuration:i===2?100:k<=3?4+i:8,shearDuration:35,fullCycle:43});
    }
    const learned=buildRefillPaceProfile(rule,sheep,events,{avgCatch:7,avgShear:35});
    assert.equal(learned.useful,3);
    assert.equal(learned.catchAt(10,10,1),4.5);
    assert.equal(learned.catchAt(8,8,1),4.5);
    begin();appState.recordType="strongWoolEwes";appState.sheep=sheep;appState.penFillEvents=events;
    appState.currentStats.avgCycle=42;appState.currentStats.avgShear=35;appState.currentStats.avgCatch=7;
    // Actual dashboard and TV agree on visibility and advice at the
    // screenshot countdowns; underlying sheep data are synthetic.
    advance(getCurrentRunDurationSeconds()-2588);updatePenFillForecastDisplay();
    assert.equal(tvRead("penFillForecastFinal"),"Forecast in final 30 min");
    assert.equal(liveTvSnapshot().finalRefill,"Forecast in final 30 min");
    assert.equal(liveTvSnapshot().refillAdvice,"Normal refills");
    advance(2588-1800);updatePenFillForecastDisplay();
    assert.notEqual(tvRead("penFillForecastFinal"),"Forecast in final 30 min");
    assert.equal(liveTvSnapshot().finalRefill,tvRead("penFillForecastFinal"));
    advance(1800-686);updatePenFillForecastDisplay();
    assert.equal(liveTvSnapshot().finalRefill,tvRead("penFillForecastFinal"));
    assert.equal(liveTvSnapshot().refillAdvice,tvRead("penFillCrewAdvice"));
    assert.equal(liveTvSnapshot().nextFillAmount,tvRead("penFillNextAmount"));
    updatePenFillForecastDisplay();
    const tv=liveTvSnapshot();
    assert.equal(tv.nextFillAmount,tvRead("penFillNextAmount"));
    assert.match(tv.nextFillAmount,/sheep/);
    assert.match(tv.finalRefill,/AM/);
    assert.match(tv.penFinalCatch,/before bell/);
    assert.equal(tv.finalRefill,tvRead("penFillForecastFinal"));
    assert.equal(tv.penFinalCatch,tvRead("penFillLastCatchOpportunity"));
    assert.equal(tvRead("finalCatchBasis"),"Final catch margin");assert.equal(document.getElementById("finalCatchBasis").title,"Pen refill forecast");
    assert.equal(tv.finalCatch+" · "+tv.finalCatchMargin,tv.penFinalCatch);
    assert.equal(tv.finalCatch,tvRead("maxCatchTime"));
    assert.equal(tv.finalCatchMargin,tvRead("finalCatchMargin"));
    assert.equal(tv.finalCatchMarginTone,"good");
    appState.predictedCatchClockMode="run";updatePenFillForecastDisplay();
    assert.match(liveTvSnapshot().finalCatch,/into run/);
    assert.equal(liveTvSnapshot().finalCatch+" · "+liveTvSnapshot().finalCatchMargin,liveTvSnapshot().penFinalCatch);
    appState.predictedCatchClockMode="day";updatePenFillForecastDisplay();
    assert.equal(liveTvSnapshot().finalCatch,tv.finalCatch);
    correctClock(2);updatePenFillForecastDisplay();
    const synced=liveTvSnapshot();
    assert.equal(synced.finalCatch+" · "+synced.finalCatchMargin,synced.penFinalCatch);
    setPaused(true);updatePenFillForecastDisplay();
    const held=liveTvSnapshot();advance(120);updatePenFillForecastDisplay();
    assert.equal(liveTvSnapshot().finalCatch,held.finalCatch);
    assert.equal(liveTvSnapshot().finalCatchMargin,held.finalCatchMargin);
    setPaused(false);
    appState.penFillEvents=[];updatePenFillForecastDisplay();
    assert.equal(tvRead("finalCatchBasis"),"Final catch margin");assert.equal(document.getElementById("finalCatchBasis").title,"Average pace estimate");
    assert.equal(liveTvSnapshot().finalRefill,"Waiting for catch data");
    assert.equal(liveTvSnapshot().refillAdvice,"Normal refills");
    assert.equal(liveTvSnapshot().finalCatch,tvRead("maxCatchTime"));
    const correctedInput={...input,penState:{physicalSheepTakenFromPen:125,currentPenCount:4,sheepTakenSinceLastFill:4}};
    assert.equal(simulateRefillSequence(correctedInput).points[0].sheepNumber,127);
    assert.equal(simulateRefillSequence({...input,runDurationSeconds:input.effectiveElapsedSeconds}).points.length,0);
    // The screenshot specifies 11:26 remaining, stock 5 and sheep #125
    // on board. The profile below is synthetic, not the original session.
    const shot={...input,effectiveElapsedSeconds:5614,shearElapsed:9.555,
      avgCycleSeconds:45.134,profile:{available:true,useful:1,gain:.535,shear:37.836,
        catchAt:stock=>stock===10?6.299:6.834}};
    {
      const forecast=planFinalFillStrategy({...shot,recordType:"strongWoolEwes",runActive:true});
      const normalShot=simulateRefillSequence(shot);
      assert.equal(forecast.forecastPoints[0].sheepNumber,128);
      assert.ok(forecast.finalCatchMargin>=10);
      assert.ok(forecast.afterCount>0);
      assert.equal(forecast.forecastPoints.at(-1).reduction,0);
      assert.ok(chooseRefillSequence(shot).result.safeCount>=normalShot.safeCount);
      assert.match(forecast.crewAdvice,/Normal|Reduced/);
      const early=planFinalFillStrategy({...shot,effectiveElapsedSeconds:6300-2588,recordType:"strongWoolEwes",runActive:true});
      assert.equal(early.planning,false);
      assert.equal(early.projectedFinalFillEffectiveElapsedSeconds,null);
      assert.equal(early.crewAdvice,"Normal refills");
      assert.equal(early.reductionAmount,0);
      assert.equal(planFinalFillStrategy({...shot,effectiveElapsedSeconds:4500,recordType:"strongWoolEwes",runActive:true}).planning,true);
    }
    // Reaching the refill threshold after the last safe door opportunity
    // must not create a fictitious final refill.
    const phantom={...boundary,penState:{physicalSheepTakenFromPen:127,currentPenCount:3,sheepTakenSinceLastFill:7},
      runDurationSeconds:boundary.effectiveElapsedSeconds+20};
    const noPhantom=simulateRefillSequence(phantom);
    assert.equal(noPhantom.safeCount,1);
    assert.equal(noPhantom.points.length,0);
    // Count useful catches even if the final opportunity lies beyond them.
    const beyond={...due,activeShear:false,shearElapsed:0,runDurationSeconds:due.effectiveElapsedSeconds+160};
    const afterWindow=simulateRefillSequence(beyond);
    assert.equal(afterWindow.usefulUsed,3);
    assert.equal(afterWindow.afterCount,4);
    assert.equal(afterWindow.finalCatchInUsefulWindow,false);
    // Enumerate all vectors independently for the 11:26 fixture. With
    // these cycle times there can be at most three future refills.
    {
      const chosen=chooseRefillSequence(shot);
      const all=[];
      for(let i=0;i<=2;i++)for(let j=0;j<=2;j++)for(let k=0;k<=2;k++){
        const candidate=simulateRefillSequence(shot,[i,j,k]);
        if(candidate.points.length&&candidate.points.at(-1).reduction===0&&candidate.afterCount)all.push(candidate);
      }
      const highest=Math.max(...all.map(x=>x.safeCount));
      assert.equal(chosen.result.safeCount,highest);

    }
    // Independent oracle: absolute door/ON schedule, with stock tracked at ON.
    // Do not call simulateRefillSequence to generate the reference results.
    function reference(input,vector){
      const {rule,profile,penState,runDurationSeconds:end,effectiveElapsedSeconds:now}=input;
      let stock=penState.currentPenCount,number=penState.physicalSheepTakenFromPen;
      let offset=penState.sheepTakenSinceLastFill,initial=stock+offset;
      let door=now+(input.activeShear?Math.max(0,profile.shear-input.shearElapsed):0);
      let underway=input.catchElapsed, fills=[],safe=[];
      const add=(on,nextDoor)=>{
        if(stock>rule.refillTriggerLeft||nextDoor>end-10)return;
        const amount=rule.defaultRefillAmount-(vector[fills.length]||0);
        if(stock+amount>rule.maxPen||amount<=0)return;
        fills.push({number,time:on,amount});
        initial=stock+=amount;offset=0;
      };
      if(!underway)add(now,door);
      while(door<end&&stock>0){
        if(!underway&&door<=end-10)safe.push({time:door,number:number+1,fill:fills.length,offset:offset+1,initial});
        const on=door+Math.max(0,profile.catchAt(stock,initial,offset+1)-underway);
        underway=0;
        stock--;number++;offset++;
        door=on+profile.shear;
        add(on,door);
      }
      const last=safe.at(-1);
      const after=fills.length?safe.filter(c=>c.fill===fills.length):[];
      const useful=after.filter(c=>c.initial===rule.maxPen&&c.offset<=profile.useful).length;
      return {fills,safe,last,after,useful,inside:!!(last&&after.includes(last)&&last.initial===rule.maxPen&&last.offset<=profile.useful)};
    }
    function score(r,vector,rule){
      const used=vector.slice(0,r.fills.length);
      return [r.safe.length,r.useful,+r.inside,r.inside?r.last.time:0,-used.reduce((a,b)=>a+b,0),-Math.max(0,...used),-used.filter(Boolean).length];
    }
    function betterScore(a,b){for(let i=0;i<a.length;i++){if(Math.abs(a[i]-b[i])>=.001)return a[i]>b[i];}return false;}
    function verifyOracle(input,slots){
      const chosen=chooseRefillSequence(input),normal=reference(input,[]);
      let bestScore=score(normal,[],input.rule);
      function visit(v){
        if(v.length<slots){for(let x=0;x<=2;x++)visit([...v,x]);return;}
        const r=reference(input,v);
        if(!r.fills.length||r.fills.at(-1).amount!==input.rule.defaultRefillAmount||!r.after.length)return;
        const rank=score(r,v,input.rule);if(betterScore(rank,bestScore))bestScore=rank;
      }
      visit([]);
      const expected=reference(input,chosen.reductions);
      assert.equal(chosen.result.safeCount,expected.safe.length);
      assert.equal(chosen.result.afterCount,expected.after.length);
      assert.equal(chosen.result.usefulUsed,expected.useful);
      assert.equal(chosen.result.finalCatchInUsefulWindow,expected.inside);
      assert.ok(Math.abs((chosen.result.finalCatch?.time||0)-(expected.last?.time||0))<1e-6);
      assert.equal(chosen.result.points.length,expected.fills.length);
      chosen.result.points.forEach((p,i)=>{const f=expected.fills[i];assert.equal(p.sheepNumber,f.number);assert.equal(p.fillAmount,f.amount);assert.ok(Math.abs(p.effectiveElapsedSeconds-f.time)<1e-6);});
      assert.ok(!betterScore(bestScore,score(expected,chosen.reductions,input.rule)));
      assert.ok(!chosen.searchLimited);
    }
    verifyOracle(shot,4);
    verifyOracle({...shot,effectiveElapsedSeconds:5615,shearElapsed:10.263},4);
    for(const remaining of [10,32,80,330,500,680,900]){
      for(const stock of [2,3,5,9]){
        const fixture={...input,penState:{physicalSheepTakenFromPen:125,currentPenCount:stock,sheepTakenSinceLastFill:10-stock},
          runDurationSeconds:input.effectiveElapsedSeconds+remaining};
        verifyOracle(fixture,5);
      }
    }
    // Already in the catching pen at the threshold: no phantom refill
    // or faster catch before the next ON, which removes that sheep.
    const underway={...input,activeShear:false,shearElapsed:0,catchElapsed:2,
      penState:{physicalSheepTakenFromPen:128,currentPenCount:2,sheepTakenSinceLastFill:8}};
    const underwayPlan=simulateRefillSequence(underway);
    assert.equal(underwayPlan.points[0].sheepNumber,129);
    assert.equal(underwayPlan.points[0].secondsFromNow,5);
    assert.equal(underwayPlan.points[0].resultingPenCount,9);
    verifyOracle(underway,4);
    verifyOracle({...underway,catchElapsed:9},4);
    // The clocks display 9:44:28 and 9:45:00: the displayed margin
    // must be 32 seconds even when the raw interval is 31.2 seconds.
    const display=formatFinalCatchForecast(6268.8,5615,6300,9*3600+33*60+35);
    assert.equal(display.text,"9:44:28 AM");assert.equal(display.margin,"32s before bell");
    assert.equal(formatFinalCatchForecast(6290,5615,6300,34415).margin,"10s before bell");
    const midnight=formatFinalCatchForecast(100.8,0,132,86300);
    assert.equal(midnight.text,"12:00:00 AM");assert.equal(midnight.margin,"32s before bell");
    const day=outlookText({buffer:22,required:44.31,projected:723,target:732,remaining:18000,recent:null});
    assert.match(day,/22s ahead at this point/);assert.match(day,/723 \\/ 732 \\(9 short\\)/);
    // Confirmed actual quantity (not recommendation) controls next trigger.
    const confirmed={runIndex:0,recordType:"strongWoolEwes",physicalSheepTakenFromPen:120,
      resultingPenCount:9,actualFillAmount:7,recommendedFillAmount:8,source:"custom"};
    const actualPen=getCurrentPenStateFromEvents({recordType:"strongWoolEwes",physicalSheepTakenFromPen:125,events:[confirmed]});
    assert.equal(actualPen.currentPenCount,4);
    assert.equal(formatPenStateModel(actualPen),"Using confirmed refills");
    const assumedPen=getCurrentPenStateFromEvents({recordType:"strongWoolEwes",physicalSheepTakenFromPen:125,events:[{...confirmed,source:"assumedFull"}]});
    assert.equal(assumedPen.source,"assumedFull");
    assert.match(formatPenStateLastConfirmedFill(assumedPen),/assumed/);
    assert.equal(simulateRefillSequence({...shot,penState:actualPen}).points[0].sheepNumber,127);
    // Stress more than six refill positions; include shortened cycles creating new fills.
    const oracleInput={...input,profile:{...profile,shear:23},avgCycleSeconds:30,
      runDurationSeconds:input.effectiveElapsedSeconds+1700};
    const selected=chooseRefillSequence(oracleInput);
    const baseline=simulateRefillSequence(oracleInput);
    assert.ok(baseline.points.length>6);
    assert.ok(selected.evaluations>1);
    assert.ok(selected.result.safeCount>=baseline.safeCount);
    assert.ok(selected.evaluations<=MAX_REFILL_PLAN_EVALUATIONS);
    console.log("Refill anchor, reductions, full final fill, safe catch margin, confirmed samples, automatic and TV parity passed");
  })()`);
  console.log("Refill planner: independent exhaustive event-clock oracle, 11:25/11:26, in-progress catch, margin display and day progress passed");
  await fresh()(`(async()=>{
    begin();appState.simulationMode=false;
    let motor=false;
    fetchShellyState=async()=>({ok:true,parsedState:motor,responseTimeMs:15});
    async function hold(value,seconds){
      motor=value;
      for(let n=0;n<seconds*5;n++){t+=200;await pollShelly()}
    }
    await hold(false,4);await hold(true,30);await hold(false,4);
    const first=appState.sheep[0];
    await hold(true,28);
    openSheepLogMarkerNoteEditor(first.id);
    const popover=sheepLogMarkerNotePopoverEl;
    assert.ok(isShortcutBlockedByOpenModal());
    const editor=createSheepLogMarkerNoteEditor(first,[],"");
    const fields={
      note:Object.assign(new HTMLTextAreaElement(),{value:"Sheep missed the porthole"}),
      "custom-label":Object.assign(new HTMLInputElement(),{value:"Porthole"}),
      "custom-toggle":Object.assign(new HTMLInputElement(),{checked:true})
    };
    editor.querySelector=selector=>fields[selector.split('"')[1]];
    document.contains=()=>false;
    await hold(true,2);await hold(false,4);await hold(true,3);
    assert.equal(appState.sheep.length,2);assert.ok(appState.currentCycle.motorOn);
    assert.equal(sheepLogMarkerNotePopoverEl,popover);
    await saveSheepLogMarkerNoteFromEditor(editor);
    assert.equal(first.note,"Sheep missed the porthole");
    assert.equal(first.manualMarkers[0].label,"Porthole");
    setActiveTopTab("settings");await hold(true,27);await hold(false,4);
    setActiveTopTab("dashboard");openQualityRatingModal();
    elements.qualityRatingOfficialCountInput.value="2";
    await hold(true,30);await hold(false,1);
    assert.equal(elements.qualityRatingOfficialCountInput.value,"2");
    assert.equal(appState.sheep.length,4);
    assert.ok(appState.sheep.slice(1).every(s=>!s.note && s.shearDuration===30 && s.catchDuration===4));
    assert.equal(appState.daySheep[0].note,first.note);
    assert.ok(!appState.paused);
  })()`);
  console.log("Mock Shelly cord pulls during a custom porthole note, Settings and referee entry passed");
  fresh()(`
    elements.farmInput.value="Te Pā · Simon Goss";
    elements.targetSheepInput.value="720";
    appState.recordType="strongWoolLambs";
    elements.recordType.value=appState.recordType;
    begin();cycle(5,35);cycle(5,35);updateStatsPanel();updatePenStateDisplay();updatePenFillForecastDisplay();
    const before=JSON.stringify(appState.sheep);
    const live=liveTvSnapshot();
    assert.equal(live.event,"Te Pā · Simon Goss");
    assert.equal(live.timed,2);assert.equal(live.dayTimed,2);
    assert.equal(live.official,null);assert.equal(live.rating,null);
    assert.equal(live.targetCatch,tvRead("estimatedLastCatchTime"));
    assert.equal(live.finalCatch,tvRead("maxCatchTime"));
    assert.equal(live.finalCatchMargin,tvRead("finalCatchMargin"));
    assert.equal(tvRead("finalCatchBasis"),"Final catch margin");assert.equal(document.getElementById("finalCatchBasis").title,"Average pace estimate");
    assert.match(live.finalCatchMargin,/before bell/);
    assert.equal(live.finalCatchMarginTone,"good");
    assert.equal(live.runProjected,Number(tvRead("projectedTotal")));
    assert.equal(live.hourly,appState.currentStats.sheepPerHour);
    assert.equal(live.projected,dashboardDayOutlook.projected);
    assert.equal(live.timePosition.text,document.getElementById("runTargetPosition").textContent);
    assert.equal(live.clock,elements.dayClock.textContent);
    assert.equal(live.countdown,elements.runCountdown.textContent);
    assert.equal(live.graphRows.length,getRunPaceGraphPoints().length);
    const points=getRunPaceGraphPoints([{fullCycle:44,effectiveElapsedSeconds:1},{fullCycle:45,effectiveElapsedSeconds:2},{fullCycle:40,effectiveElapsedSeconds:null},{fullCycle:0,effectiveElapsedSeconds:3},{fullCycle:30,effectiveElapsedSeconds:-1}]);
    assert.equal(points.length,3);
    assert.equal(pacePointCounts(points,44).on,2);
    assert.equal(pacePointCounts(points,44).over,1);
    assert.equal(paceTone(44.02,44,.05),"");
    assert.equal(paceTone(44.02,44),"bad");

    assert.equal(live.pen,Math.max(0,Math.floor(getCurrentPenStateFromEvents().currentPenCount)));
    assert.ok(live.penSource.includes("assumed")||live.penSource.includes("recorded"));
    assert.ok(Number.isFinite(live.runAhead));assert.notEqual(live.paceDifference,"—");
    setPaused(true);updateStatsPanel();updatePenStateDisplay();updatePenFillForecastDisplay();
    const paused=liveTvSnapshot();
    assert.equal(paused.state,"Paused");assert.equal(paused.active,false);
    assert.equal(paused.pen,live.pen);assert.equal(paused.hourly,live.hourly);
    assert.equal(paused.drink,tvRead("nextDrinkCountdown"));assert.equal(paused.alert,tvRead("timingAlert"));assert.equal(paused.refill,"—");
    assert.equal(paused.targetCatch,tvRead("estimatedLastCatchTime"));
    assert.equal(JSON.stringify(appState.sheep),before);
    setPaused(false);updateStatsPanel();
    const publishedProjection=liveTvSnapshot().projected;
    advance(30);
    assert.equal(liveTvSnapshot().projected,publishedProjection);
    updateStatsPanel();
    assert.equal(liveTvSnapshot().projected,dashboardDayOutlook.projected);

  `);
  fresh()(`
    elements.recordType.value="strongWoolEwes";appState.recordType="strongWoolEwes";begin();
    for(let i=0;i<5;i++)cycle();
    const [a,b,c,d,e]=appState.sheep;
    a.manualMarkers=[{type:"drink"},{type:"cutter"}];
    b.manualMarkers=[{type:"comb"},{type:"cutter"}];b.note="Drink";
    c.manualMarkers=[{type:"custom",label:"Awkward catch"}];
    appState.penFillEvents=[
      {id:"confirmed",sheepId:b.id,physicalSheepTakenFromPen:2,resultingPenCount:10,actualFillAmount:8,source:"full",runIndex:0},
      {id:"assumed",sheepId:d.id,physicalSheepTakenFromPen:4,resultingPenCount:10,actualFillAmount:8,source:"assumedFull",runIndex:0},
      {id:"undone",sheepId:e.id,physicalSheepTakenFromPen:5,resultingPenCount:10,actualFillAmount:8,source:"full",runIndex:0,undone:true}
    ];
    let alertClass="cutter";
    elements.timingAlert.closest=()=>({classList:{contains:k=>k==="timing-alert-"+alertClass,add(){},remove(){}}});
    let tv=liveTvSnapshot();
    assert.deepEqual(Array.from(tv.rows[0].events),["drink","cutter"]);
    assert.deepEqual(Array.from(tv.rows[1].events),["drink","comb","penRefill"]);
    assert.deepEqual(Array.from(tv.rows[2].events),[]);
    assert.deepEqual(Array.from(tv.rows[3].events),[]);
    assert.deepEqual(Array.from(tv.rows[4].events),[]);
    assert.equal(tv.alertType,"cutter");assert.equal("simulation" in tv,false);
    alertClass="comb";assert.equal(liveTvSnapshot().alertType,"comb");
    alertClass="drink";assert.equal(liveTvSnapshot().alertType,"drink");
    dashboardPenAlert="now";
    assert.equal(liveTvSnapshot().penAlert,"now"); // operator may latch after assumed refill
    dashboardPenAlert="soon";
    assert.equal(liveTvSnapshot().penAlert,"soon");
    dashboardPenAlert="";
    assert.equal(liveTvSnapshot().penAlert,""); // expired operator alert must not be recreated on TV
    const before=JSON.stringify(appState.sheep);
    advance(240); // 410 s elapsed, next planned drink at 450 s
    assert.equal(liveTvSnapshot().drinkSoon,true);
    assert.equal(JSON.stringify(appState.sheep),before);
    setPaused(true);tv=liveTvSnapshot();
    assert.equal(tv.penAlert,"");assert.equal(tv.alertType,"");assert.ok(!tv.drinkSoon);
  `);
  fresh()(`
    begin();advance(410);
    const live=liveTvSnapshot();assert.equal(live.drink,"in 00:40");assert.equal(live.alert,"Drink in 40s");
    setPaused(true);const held=liveTvSnapshot();assert.equal(held.drink,live.drink);assert.equal(held.alert,live.alert);
    assert.equal(held.drinkSoon,false);advance(120);
    assert.equal(liveTvSnapshot().drink,held.drink);assert.equal(liveTvSnapshot().alert,held.alert);
    setPaused(false);advance(40);
    assert.equal(liveTvSnapshot().alert,"Drink now");
    setPaused(true);advance(120);assert.equal(liveTvSnapshot().alert,"Drink now");
    setPaused(false);advance(36);assert.notEqual(liveTvSnapshot().alert,"Drink now");
  `);
  console.log("TV activity icons, confirmed refill attribution, dashboard reminder cues and pause passed");
  fresh()(`
    elements.targetSheepInput.value="720";
    begin();
    for(let i=0;i<5;i++)cycle(5,30);
    for(let i=0;i<5;i++)cycle(7,28);
    updateStatsPanel();
    const live=liveTvSnapshot();
    assert.equal(live.phase,"live");
    assert.equal(live.catchTrend.tone,"bad");assert.equal(live.shearTrend.tone,"good");
    assert.ok(Math.abs(live.catchTrend.delta-2)<0.01);
    assert.equal(tvRecentTrend(appState.sheep.slice(0,9),"catchDuration"),null);
    advance(1);
    let tv=liveTvSnapshot();
    assert.equal(formatSeconds(tv.current),elements.currentTotalSheepTime.textContent);
    assert.equal(tv.catchNow,elements.currentCatch.textContent);
    assert.equal(tv.shearNow,elements.currentShear.textContent);
    handleMotorOn();advance(1);
    tv=liveTvSnapshot();
    assert.equal(formatSeconds(tv.current),elements.currentTotalSheepTime.textContent);
    assert.equal(tv.catchNow,elements.currentCatch.textContent);
    assert.equal(tv.shearNow,elements.currentShear.textContent);
    assert.equal(tv.currentTone,"good");assert.ok(tv.current<tv.required);
    assert.equal(tv.catchNow,"1.000s");
    assert.equal(tv.shearNow,"1.000s");
    assert.equal(tv.current,2);
    const precise=formatLiveSheepTimingComponents({total:17.692,catchTime:7.429,shearTime:10.263});
    assert.equal(precise.catchTime,"7.429s");assert.equal(precise.shearTime,"10.263s");
    const fractional=formatLiveSheepTimingComponents({total:17.6928,catchTime:7.4294,shearTime:10.2634});
    assert.equal(fractional.catchTime,"7.429s");assert.equal(fractional.shearTime,"10.264s");
    advance(60);tv=liveTvSnapshot();
    assert.equal(tv.currentTone,"bad");assert.ok(tv.current>tv.required);
    assert.equal(formatSeconds(tv.current),elements.currentTotalSheepTime.textContent);
    // Receiver request can reconnect after dashboard reload without a saved popup reference.
    window.location.origin="http://localhost:8080";window.location.href="http://localhost:8080/index.html";
    let replies=[];
    const source={opener:window,location:{pathname:"/tv.html"},postMessage:(msg,origin)=>replies.push({msg,origin})};
    const request={origin:window.location.origin,source,data:{type:"sheariq-tv-request-v5",id:1}};
    const beforeRequest=JSON.stringify(appState.sheep);
    handleLiveTvRequest(request);
    assert.equal(replies.length,1);assert.equal(replies[0].msg.id,1);
    assert.equal(replies[0].msg.data.current,tv.current);
    handleLiveTvRequest({...request,origin:"http://other.invalid"});
    handleLiveTvRequest({...request,source:{...source,opener:null}});
    handleLiveTvRequest({...request,source:{...source,location:{pathname:"/index.html"}}});
    // A responsive message handler cannot certify an old operator clock.
    t+=2000;
    handleLiveTvRequest({...request,data:{...request.data,id:2}});
    t-=2000;
    assert.equal(replies.length,1);assert.equal(JSON.stringify(appState.sheep),beforeRequest);
    // A responding dashboard cannot make an old motor reading appear current.
    appState.simulationMode=false;appState.lastMotorState=true;lastSample=performance.now()-5000;
    assert.equal(liveTvSnapshot().current,null);
    updateLivePanel();assert.equal(elements.currentTotalSheepTime.textContent,"N/A");
    appState.simulationMode=true;lastSample=null;
    handleMotorOff();
    const completed=appState.sheep.length;
    advance(getCurrentRunDurationSeconds()-getEffectiveElapsedSeconds()+1);
    tv=liveTvSnapshot();
    assert.equal(tv.phase,"break");assert.equal(tv.elapsed,tv.duration);
    assert.equal(tv.timed,completed);assert.equal(tv.dayTimed,completed);
    assert.ok(Math.abs(tv.runAheadSeconds-appState.sheep.reduce((sum,e)=>sum+tv.required-e.fullCycle,0))<1e-8);
    assert.equal(tv.runProjected,completed);assert.equal(tv.current,null);
    assert.equal(tv.finalCatch,"—");assert.equal(tv.finalCatchMargin,"—");assert.equal(tv.finalCatchMarginTone,"");
    assert.equal(tv.alert,"—");assert.equal(tv.drink,"—");
    appState.autoStartRuns=false;
    advance(getBreakDisplayDetails().remainingSeconds+1);
    assert.equal(liveTvSnapshot().breakWarning,"Waiting for manual start");
    assert.equal(liveTvSnapshot().dayTimed,completed);
    appState.autoStartRuns=true;advance(1);
    tv=liveTvSnapshot();assert.equal(tv.run,2);assert.equal(tv.phase,"live");
    assert.equal(tv.timed,0);assert.equal(tv.dayTimed,completed);
    assert.equal(tv.rows.length,0);assert.equal(tv.catchTrend,null);
    assert.equal(tv.finalCatch,"—");assert.equal(tv.finalCatchMargin,"—");assert.equal(tv.finalCatchMarginTone,"");
  `);
  console.log("TV live current cycle, sustained change, break accuracy and next-run reset passed");
  console.log("TV operator predictions, pen count, unavailable results and paused feed passed");

  fresh()(`
    function press(key,tag="BUTTON",props={}){
      const event={key,target:Object.assign(new HTMLElement(),{tagName:tag}),
        preventDefault(){this.defaultPrevented=true},stopPropagation(){},...props};
      for(const fn of keyHandlers)fn(event);
      return !!event.defaultPrevented;
    }
    begin();setActiveTopTab("settings");
    assert.ok(!press("0","INPUT"));assert.ok(!appState.currentCycle.motorOn);
    advance(4);assert.ok(press("0"));advance(30);
    assert.ok(!press("Enter","TEXTAREA"));assert.ok(appState.currentCycle.motorOn);
    assert.ok(press("Enter"));assert.equal(appState.sheep.length,1);
    setActiveTopTab("dashboard");selectGraphMode("both");
    advance(4);press("0","CANVAS");advance(30);
    document.querySelector=q=>q==="dialog[open]"?{}:null;
    assert.ok(press("Enter"));assert.equal(appState.sheep.length,2);
    advance(4);press("0");press("Enter","BUTTON",{repeat:true});
    assert.ok(appState.currentCycle.motorOn);advance(30);
    document.querySelector=()=>null;
    openSheepLogMarkerNoteEditor(appState.sheep[0].id);
    assert.ok(press("Enter"));assert.equal(appState.sheep.length,3);
    assert.ok(!press("P"));assert.ok(!appState.paused);
    appState.keyboardShortcuts.motorOn="Q";appState.keyboardShortcuts.motorOff="W";
    advance(4);press("q");advance(30);press("w");assert.equal(appState.sheep.length,4);
    appState.simulationMode=false;assert.ok(!press("q"));assert.ok(!appState.currentCycle.motorOn);
  `);
  console.log("Simulation keyboard routing through Settings, graph, dialogs, edits and custom keys passed");
  fresh()(`
    begin();cycle();
    assert.equal(dayProgress().reported,0);
    assert.equal(elements.officialSheepCount.textContent,"N/A");
    assert.ok(!document.getElementById("qualityRatingPhysicalCountInput"));
    openQualityRatingModal();
    elements.qualityRatingOfficialCountInput.value="30";
    document.getElementById("resultRejects").value="3";
    showRejectReasons();
    reasonInputs[0].input.value="Cut";
    reasonInputs[2].input.value="Wool left";
    saveQualityRatingFromForm();
    assert.equal(dayProgress().accepted,30);
    assert.equal(rejectionText(receipts(0)[0]),"Reject 1 - Cut; Reject 3 - Wool left");
    editQualityRating(receipts(0)[0].id);
    assert.equal(reasonInputs[2].input.value,"Wool left");
    document.getElementById("resultRejects").value="1";showRejectReasons();
    reasonInputs[0].input.value="";
    saveQualityRatingFromForm();
    assert.equal(dayProgress().rejected,1);
    assert.equal(rejectionText(receipts(0)[0]),"");
    const legacy=sanitizeQualityRatingRecord({...receipts(0)[0],through:5,reason:"Earlier notes"});
    assert.ok(legacy.manualResult);assert.equal(rejectionText(legacy),"Earlier notes");
    assert.equal(appState.sheep.length,1);
  `);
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
    assert.equal(appState.sheep.length,3);assert.ok(appState.timingNotes.length>=1)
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
  // Screenshot-shaped checkpoint: Run 3 is already active/paused, not in the
  // break. The captured run start is correct but the saved display clock and
  // its real anchor are 15 seconds behind. The original exported file is not available.
  for (const [type,start,run3,duration,break1,break2] of [
    ["9","05:00",36900,6300,3600,1800], ["8","07:00",45000,7200,1800,3600]
  ]) {
    await fresh()(`(async()=>{
      begin("${type}","${start}");cycle();advance(7200-34);
      assert.ok(skipBreakForTesting());cycle();advance(getCurrentRunDurationSeconds()-34);
      assert.ok(skipBreakForTesting());assert.equal(appState.currentRunIndex,2);
      assert.equal(getCurrentDayClockSeconds(),${run3});setPaused(true);
      const old=JSON.parse(JSON.stringify(getAutosavePayload()));
      old.state.dayClockSnapshotSeconds-=15;
      old.state.dayClockPausedSecondsFromMidnight-=15;
      old.state.dayClockStartRealMs+=15000;
      const history=JSON.stringify(old.state.daySheep);
      const archived=JSON.stringify(old.state.completedRuns);
      advance(120);
      assert.ok(restoreSessionPayload(old,{source:"manual",forcePaused:true}));
      assert.ok(appState.runActive&&appState.paused&&!appState.breakActive);
      assert.equal(getEffectiveElapsedSeconds(),0);
      assert.equal(getRunCountdownSeconds(),${duration});
      assert.equal(getCurrentDayClockSeconds(),${run3});
      assert.equal(elements.dayClock.textContent,DisplayClock.official(${run3}));
      assert.equal(liveTvSnapshot().clock,elements.dayClock.textContent);
      assert.equal(liveTvSnapshot().countdown,elements.runCountdown.textContent);
      assert.equal(JSON.stringify(appState.daySheep),history);
      assert.equal(JSON.stringify(appState.completedRuns),archived);
      assert.ok(appState.timingNotes.at(-1).message.includes("reconciled"));
      advance(15);assert.equal(getCurrentDayClockSeconds(),${run3});
      setPaused(false);advance(15);
      assert.equal(getEffectiveElapsedSeconds(),15);
      assert.equal(getRunCountdownSeconds(),${duration}-15);
      assert.equal(getCurrentDayClockSeconds(),${run3}+15);
      correctClock(-5);assert.equal(getEffectiveElapsedSeconds(),10);
      assert.equal(getCurrentDayClockSeconds(),${run3}+10);
      assert.equal(liveTvSnapshot().clock,elements.dayClock.textContent);
      advance(${duration}-10);assert.ok(appState.breakActive);
      assert.equal(getCurrentDayClockSeconds(),${run3}+${duration});
      assert.equal(getBreakDisplayDetails().remainingSeconds,${type==="8"?1800:3600});
    })()`);
    // A genuinely still-running break at 15 seconds before Run 3 is left a
    // break, including a saved pause; no phantom catch or early start.
    fresh()(`
      begin("${type}","${start}");advance(7200);skipBreakForTesting();
      advance(getCurrentRunDurationSeconds());advance(${break2}-15);setPaused(true);
      let old=JSON.parse(JSON.stringify(getAutosavePayload()));
      // Legacy physical timestamp anchors disagree with the saved official clock.
      old.state.dayClockStartRealMs+=15000;
      old.state.runStartTime+=15000;
      old.state.breakStartedAtMs+=15000;
      assert.ok(restoreSessionPayload(old,{source:"manual",forcePaused:true}));
      assert.ok(appState.breakActive&&!appState.runActive);
      assert.equal(getCurrentDayClockSeconds(),${run3}-15);
      assert.equal(getBreakDisplayDetails().remainingSeconds,15);
      advance(60);assert.equal(getBreakDisplayDetails().remainingSeconds,15);
      setPaused(false);advance(14);assert.ok(appState.breakActive);
      advance(1);assert.equal(appState.currentRunIndex,2);
      assert.equal(getCurrentDayClockSeconds(),${run3});
      assert.equal(getEffectiveElapsedSeconds(),0);
    `);
    // Undo a completed sheep in simulation, then complete the run and take its
    // break. The rewound timestamp must not cause the following run to start late.
    await fresh()(`(async()=>{
      begin("${type}","${start}");cycle(5,10);confirmModal=async()=>true;
      assert.ok((await undoLastSheep()).success);
      assert.equal(getEffectiveElapsedSeconds(),0);
      assert.equal(appState.runStartTime,appState.pauseStartedAtMs);
      assert.equal(appState.officialRunEndTimeMs,appState.runStartTime+7200000);
      advance(10);setPaused(false);cycle();advance(7200-34);
      assert.ok(appState.breakActive);assert.equal(getBreakDisplayDetails().remainingSeconds,${break1});
      advance(${break1});assert.equal(appState.currentRunIndex,1);
      assert.equal(getEffectiveElapsedSeconds(),0);
      assert.equal(getRunCountdownSeconds(),getCurrentRunDurationSeconds());
    })()`);
    // An explicitly early start must retain its real official starting label,
    // including old saves created before this fix. Do not snap to nominal.
    await fresh()(`(async()=>{
      begin("${type}","${start}");advance(7200);skipBreakForTesting();
      advance(getCurrentRunDurationSeconds());advance(${break2}-15);
      appState.simulationMode=false;confirmModal=async()=>true;
      await requestStartRun();assert.equal(appState.currentRunIndex,2);
      assert.equal(getCurrentDayClockSeconds(),${run3}-15);
      let raw=JSON.parse(JSON.stringify(getAutosavePayload()));
      assert.ok(restoreSessionPayload(raw,{source:"manual",forcePaused:true}));
      assert.equal(getCurrentDayClockSeconds(),${run3}-15);
      assert.equal(getRunCountdownSeconds(),${duration});
      setPaused(false);advance(15);assert.equal(getCurrentDayClockSeconds(),${run3});
      assert.equal(getEffectiveElapsedSeconds(),15);
    })()`);
  }
  // Finishing a run early is also an authorised schedule change. A simulation
  // skip advances to the changed bell and preserves it through an autosave.
  await fresh()(`(async()=>{
    begin("9","05:00");advance(7185);
    confirmModal=async()=>true;await handleFinishRunBreakClick();
    assert.ok(appState.breakActive);assert.ok(skipBreakForTesting());
    assert.equal(getCurrentDayClockSeconds(),28785);
    advance(6300);assert.ok(skipBreakForTesting());
    assert.equal(getCurrentDayClockSeconds(),36885);
    advance(4);await resetCurrentSheepTiming();assert.ok(appState.paused);
    assert.equal(getEffectiveElapsedSeconds(),0);
    assert.equal(getCurrentDayClockSeconds(),36885);
    setPaused(false);advance(15);correctClock(2);
    const raw=JSON.parse(JSON.stringify(getAutosavePayload()));
    raw.state.dayClockSnapshotSeconds-=15;
    raw.state.dayClockStartRealMs+=15000;
    assert.ok(restoreSessionPayload(raw,{source:"autosave"}));
    assert.ok(!appState.paused);assert.equal(getEffectiveElapsedSeconds(),17);
    assert.equal(getCurrentDayClockSeconds(),36902);
    const second=JSON.parse(JSON.stringify(getAutosavePayload()));
    assert.ok(restoreSessionPayload(second,{source:"manual",forcePaused:true}));
    assert.equal(getCurrentDayClockSeconds(),36902);
    assert.equal(getEffectiveElapsedSeconds(),17);
    setPaused(false);advance(1);assert.equal(getCurrentDayClockSeconds(),36903);
  })()`);
  // Old saves without separate elapsed/clock fields must not borrow values
  // from a different save previously open in the browser.
  fresh()(`
    begin("9","05:00");cycle();let old=JSON.parse(JSON.stringify(getAutosavePayload()));
    delete old.state.effectiveElapsedBeforePauseMs;delete old.state.effectiveResumeRealMs;
    delete old.state.dayClockSnapshotSeconds;delete old.state.dayClockPausedSecondsFromMidnight;
    advance(100);setPaused(true);
    assert.ok(restoreSessionPayload(old,{source:"manual",forcePaused:true}));
    assert.equal(getEffectiveElapsedSeconds(),34);
    assert.equal(getCurrentDayClockSeconds(),18034);
    setPaused(false);advance(1);assert.equal(getEffectiveElapsedSeconds(),35);
    assert.equal(getCurrentDayClockSeconds(),18035);
  `);
  console.log("Restored Run 3 clock mismatch, paused break, undo anchors, legacy saves, authorised early start and dashboard/TV parity passed on both schedules");

  await fresh()(`(async()=>{
    begin();cycle();appState.autoStartRuns=false;advance(7200-34);
    assert.ok(appState.breakActive);advance(1812);
    assert.ok(!appState.runActive);assert.equal(getCurrentDayClockSeconds(),34212);
    assert.equal(getBreakDisplayDetails().warningText,"Waiting for manual start");
    await requestStartRun();assert.equal(appState.currentRunIndex,1);
    assert.equal(getEffectiveElapsedSeconds(),12);assert.equal(getCurrentDayClockSeconds(),34212);
    await requestStartRun();assert.equal(appState.currentRunIndex,1);
    cycle();assert.equal(appState.completedRuns[0].sheep.length,1);
    advance(7200-getEffectiveElapsedSeconds());assert.ok(appState.breakActive);
    const before=getCurrentDayClockSeconds();setPaused(true);advance(400);
    assert.equal(getCurrentDayClockSeconds(),before);setPaused(false);
    await requestStartRun();assert.equal(getCurrentDayClockSeconds(),45000);
    assert.equal(getEffectiveElapsedSeconds(),0);
  })()`);
  await fresh()(`(async()=>{
    begin();appState.simulationMode=false;advance(7200);
    confirmModal=async()=>false;await requestStartRun();assert.ok(appState.breakActive);
    confirmModal=async()=>true;advance(30);await requestStartRun();
    assert.equal(getCurrentDayClockSeconds(),32430);assert.equal(appState.currentRunIndex,1);
    assert.ok(appState.timingNotes.some(n=>n.message.includes("early run start")));
  })()`);
  const recoveryStorage=new Map();
  const recoveryStart=fresh(recoveryStorage);
  await recoveryStart(`(async()=>{
    begin();appState.simulationMode=false;
    let motor=false;fetchShellyState=async()=>({ok:true,parsedState:motor,responseTimeMs:12});
    await pollShelly();for(let n=0;n<19;n++){advance(.2);await pollShelly()}
    advance(.2);motor=true;await pollShelly();
    for(let n=0;n<50;n++){advance(.2);await pollShelly()}setPaused(true);
    assert.equal(appState.interruptedSheep.shearMs,10000);
    assert.equal(appState.interruptedSheep.catchMs,4000);
    assert.equal(getCurrentDayClockSeconds(),25214);
    const save=JSON.parse(localStorage.getItem(getAutosaveStorageKey()));
    assert.ok(save.state.paused);assert.equal(save.state.interruptedSheep.shearMs,10000);
    advance(50);motor=false;await pollShelly();assert.equal(appState.sheep.length,0);
    assert.equal(getCurrentDayClockSeconds(),25214);
  })()`);
  await fresh(recoveryStorage)(`(async()=>{
    loadLastSave();assert.ok(appState.paused);assert.equal(appState.interruptedSheep.shearMs,10000);
    setPaused(false);assert.ok(appState.paused);
    setPaused(false,"same");assert.ok(appState.recoveryPending);
    let motor=true;fetchShellyState=async()=>({ok:true,parsedState:motor,responseTimeMs:12});
    await pollShelly();assert.equal(appState.sheep.length,0);
    motor=false;await pollShelly();for(let n=0;n<9;n++){advance(.2);await pollShelly()}
    advance(.2);motor=true;await pollShelly();
    assert.ok(appState.currentCycle.motorOn);
    for(let n=0;n<99;n++){advance(.2);await pollShelly()}
    advance(.2);motor=false;await pollShelly();
    assert.equal(appState.sheep.length,1);
    assert.equal(appState.sheep[0].shearDuration,30);
    assert.equal(appState.sheep[0].catchDuration,4);
    assert.equal(appState.sheep[0].startDayClockSeconds,25204);
    assert.equal(appState.sheep[0].endDayClockSeconds,25236);
    assert.ok(appState.sheep[0].note.includes("Interrupted sheep"));
    advance(1);motor=true;await pollShelly();for(let n=0;n<25;n++){advance(.2);await pollShelly()}setPaused(true);
    setPaused(false,"discard");assert.equal(appState.sheep.length,1);
    motor=false;await pollShelly();for(let n=0;n<19;n++){advance(.2);await pollShelly()}
    advance(.2);motor=true;await pollShelly();for(let n=0;n<149;n++){advance(.2);await pollShelly()}
    advance(.2);motor=false;await pollShelly();assert.equal(appState.sheep.length,2);
  })()`);
  fresh()(`
    begin();cycle();advance(7200-34);const snap=appState.completedRuns[0];
    const saved=JSON.stringify(snap);const rows=reviewQuarterRows(snap);
    assert.equal(rows.length,8);assert.equal(rows[0][1],1);
    assert.equal(rows.reduce((n,r)=>n+r[1],0),1);
    renderCompletedRunReport(document.createElement("div"),snap);
    assert.equal(JSON.stringify(appState.completedRuns[0]),saved);
    localStorage.setItem(REVIEW_PANELS_KEY,JSON.stringify({"Sheep Log":false}));
    assert.equal(readReviewPanelPreferences()["Sheep Log"],false);
    advance(1800);cycle();assert.equal(JSON.stringify(appState.completedRuns[0]),saved);
  `);
  console.log("Manual starts, frozen break, pause checkpoint, resumed/discarded sheep and independent review passed");
  fresh()(`
    const snapshot={runIndex:0,runLengthSeconds:1800,effectiveElapsedSeconds:1809,reviewTarget:{cycle:300},
      recordType:"strongWoolLambs",targetSheep:800,
      sheep:[{number:1,effectiveElapsedSeconds:400,catchDuration:6,shearDuration:40,fullCycle:46},
        {number:2,effectiveElapsedSeconds:900,catchDuration:7,shearDuration:40,fullCycle:47},
        {number:3,effectiveElapsedSeconds:1200,catchDuration:4,shearDuration:39,fullCycle:43},
        {number:4,effectiveElapsedSeconds:1809,catchDuration:5,shearDuration:39,fullCycle:44}],
      penFillEvents:[
        {id:"A",physicalSheepTakenFromPen:2,actualFillAmount:8,source:"manual",runIndex:0},
        {id:"B",physicalSheepTakenFromPen:3,actualFillAmount:5,source:PEN_FILL_EVENT_SOURCE.ASSUMED_FULL,runIndex:0},
        {id:"C",physicalSheepTakenFromPen:4,actualFillAmount:7,undone:true,runIndex:0},
        {id:"D",physicalSheepTakenFromPen:4,actualFillAmount:null,runIndex:0}]};
    const before=JSON.stringify(snapshot);
    const model=reviewRunModel(snapshot);
    assert.equal(model.duration,1800);assert.equal(model.intervals.length,2);
    assert.deepEqual(Array.from(model.intervals,q=>q.count),[2,2]);
    assert.ok(Math.abs(model.intervals[0].progress-2)<1e-9);
    assert.ok(Math.abs(model.intervals[1].progress-(1+30/39))<1e-9);
    const crossing=[{effectiveElapsedSeconds:920,shearDuration:40}];
    assert.equal(reviewQuarterProgress(crossing,0,900),.5);
    assert.equal(reviewQuarterProgress(crossing,900,1800),.5);
    assert.equal(reviewQuarterProgress([{...crossing[0],note:"Interrupted sheep"}],0,900),null);
    assert.equal(reviewQuarterProgress([{effectiveElapsedSeconds:null,shearDuration:40}],0,900),null);
    assert.equal(clampReviewZoom(77),75);assert.equal(clampReviewZoom(1000),150);
    assert.equal(formatReviewRunSnapshotEntryClock({}, {endDayClockSeconds:18009},"end"),"5:00:09 AM");
    const marked={sheep:[
      {number:1,catchDuration:8,startDayClockSeconds:18008,endDayClockSeconds:18040,manualMarkers:[{type:"drink"}]},
      {number:2,catchDuration:12,startDayClockSeconds:18052,endDayClockSeconds:18082,manualMarkers:[{type:"drink"},{type:"cutter"}]},
      {number:3,catchDuration:5,note:"Awkward catch"}]};
    const activity=reviewActivityModel(marked);
    assert.equal(activity.routine[0].entries.length,2);
    assert.equal(activity.routine[0].average,8);
    assert.equal(activity.routine[1].average,null);
    assert.equal(activity.shared[0].average,12);
    assert.equal(activity.other[0].label,"Observation");
    assert.equal(activity.routine[0].entries[1].start,"5:00:52 AM");
    assert.equal(activity.routine[0].entries[1].average,10);
    assert.equal(activity.routine[0].entries[1].clock,"5:01:22 AM");
    assert.equal(activity.routine[0].entries[1].clockSource,"Sheep finish");
    // Full gear changes replace the cutter, and a literal Drink note on a
    // gear-change sheep counts once without mutating or allocating shared time.
    const gearEntries=[
      {number:63,effectiveElapsedSeconds:2747,shearDuration:41,catchDuration:15.748,manualMarkers:[{type:"cutter"}],note:"Drink"},
      {number:83,effectiveElapsedSeconds:3621,shearDuration:33,catchDuration:13.451,manualMarkers:[{type:"comb"},{type:"cutter"},{type:"drink"}],note:"Drink"},
      {number:105,effectiveElapsedSeconds:4573,shearDuration:36,catchDuration:18.061,manualMarkers:[{type:"cutter"}],note:"Drink"},
      {number:126,effectiveElapsedSeconds:5476,shearDuration:32,catchDuration:14.752,manualMarkers:[{type:"cutter"}],note:"Drink"},
      {number:147,effectiveElapsedSeconds:6412,shearDuration:34,catchDuration:14.709,manualMarkers:[{type:"cutter"}],note:"Sheep did not go down porthole cleanly"}];
    const gearSnap={sheep:gearEntries,reviewMarkerSettings:{drink:{plannedTimingMinutes:7.5},cutter:{plannedTimingMinutes:15},comb:{plannedTimingMinutes:60}}};
    const gearBefore=JSON.stringify(gearSnap),gear=reviewActivityModel(gearSnap);
    const cutters=gear.routine.find(g=>g.label==="Cutter Change"),drinks=gear.routine.find(g=>g.label==="Drink");
    assert.equal(cutters.entries.length,5);assert.equal(cutters.entries.filter(e=>e.replacement).length,1);
    assert.equal(cutters.entries[1].sheep,83);assert.equal(cutters.entries[1].interval,882);
    assert.equal(cutters.measured,1);assert.equal(cutters.average,14.709);assert.equal(cutters.sheepSpacing.average,21);
    assert.equal(drinks.entries.length,4);assert.equal(drinks.measured,0);assert.equal(drinks.planned,450);
    assert.equal(drinks.entries[0].clockSource,"Drink note / sheep finish");
    assert.equal(gear.other.length,1);assert.equal(gear.other[0].note,"Sheep did not go down porthole cleanly");
    assert.equal(gear.shared.reduce((sum,g)=>sum+g.entries.length,0),4);
    assert.equal(reviewEventRow(cutters.entries[0]).at(-1),"Cutter Change + Drink");
    assert.equal(reviewEventRow(cutters.entries.at(-1)).at(-1),"Sheep did not go down porthole cleanly");
    assert.equal(JSON.stringify(gearSnap),gearBefore);
    const metrics=reviewMetricCards({tally:{reported:1,accepted:160,rejected:3}},{sheep:Array(166),target:163,scheduled:7200,duration:7200});
    assert.equal(metrics.map(m=>m.label).join("|"),"Total Sheep Shorn|Rejects|Official Count|Latest Quality Rating|Run Target Status|Average Sheep / Hour");
    assert.equal(metrics[0].tone,"good");assert.equal(metrics[3].value,"Not confirmed");assert.equal(metrics[4].value,"+3");
    const legacyQuality={periodNumber:3,qualityRating:"10.8",officialCountForPeriod:7};
    assert.equal(reviewQualityCard({qualityRatings:[legacyQuality]}).value,"Not confirmed");
    const received=(periodNumber,qualityRating,extra={})=>({manualResult:true,runIndex:0,periodNumber,qualityRating,officialCountForPeriod:40,rejected:0,...extra});
    const qualities={tally:{reported:3},qualityRatings:[legacyQuality,received(2,"11",{officialWarning:true}),received(3,""),received(1,"10.8")]};
    const beforeQuality=JSON.stringify(qualities),q=reviewQualitySummary(qualities);
    assert.equal(q.mean,10.9);assert.equal(q.rated,2);assert.equal(q.reported,3);assert.equal(q.warnings,1);
    assert.equal(reviewQualityCard(qualities).value,"11");
    assert.equal(reviewQualityCard(qualities).detail,"Day average: 10.90");
    assert.equal(reviewQualityRows(qualities)[0][2],"N/A");
    assert.ok(reviewQualityRows(qualities)[0][5].includes("unconfirmed"));
    assert.equal(reviewQualityRows(qualities)[1][2],40);
    assert.equal(reviewQualityRows(qualities)[2][4],"N/A");
    assert.equal(reviewQualityCard({qualityRatings:[received(1,"0")]}).value,"0");
    assert.equal(JSON.stringify(qualities),beforeQuality);
    const savedRatings=appState.qualityRatings;
    appState.qualityRatings=[received(1,"10"),received(2,"12"),received(1,"11",{runIndex:1})];
    const dayCard=reviewQualityCard({qualityRatings:appState.qualityRatings.slice(0,2)});
    assert.equal(dayCard.value,"12");assert.equal(dayCard.detail,"Day average: 11.00");
    assert.equal(reviewQualitySummary({qualityRatings:appState.qualityRatings}).latest.r.qualityRating,"11");
    const tv=liveTvSnapshot();
    assert.equal(tv.rating,"11");assert.equal(tv.dayRating,11);
    assert.equal(tv.rows.length,appState.sheep.length);
    assert.equal(tvPaceDifference("On pace: 0.41s spare per sheep. Projected run total: 142 sheep, on target.").text,"0.41 s faster");
    assert.equal(tvPaceDifference("Behind: 0.45s slow per sheep.").tone,"bad");
    appState.qualityRatings=savedRatings;

    assert.equal(reviewAveragePace({sheep:Array(166),target:163,scheduled:7200,duration:7200},15).value,"20.75");
    assert.equal(reviewAveragePace({sheep:Array(160),target:163,scheduled:7200,duration:7200},5).tone,"bad");
    const markedAt=reviewActivityModel({sheep:[{...marked.sheep[0],manualMarkers:[{type:"drink",recordedOfficialClock:18045}]}]});
    assert.equal(markedAt.routine[0].entries[0].clock,"5:00:45 AM");
    assert.equal(markedAt.routine[0].entries[0].clockSource,"Marker entered");
    assert.equal(reviewTone(43.429,44.172),"good");
    assert.equal(reviewTone(44.199,44.172),"bad");
    assert.equal(reviewTone(20.348,20.375,false),"bad");
    assert.equal(reviewTone(null,20.375,false),"neutral");
    assert.equal(reviewRunModel({runLengthSeconds:7200,effectiveElapsedSeconds:7200,display:{targetPaceRows:[["Required average total time per sheep","44.172 s"]]}}).target,163);
    assert.notEqual(reviewRunModel({runLengthSeconds:7200,effectiveElapsedSeconds:7200,reviewTarget:{cycle:44.172}}).target,163);
    assert.equal(reviewAlert(["Catch time Sheep 162 to 166 : 1.384s faster per sheep Block net : gained about 6.919 seconds"]).tone,"good");
    assert.equal(reviewAlert(["Shear time Sheep 1 to 5 : 1.384s slower per sheep"]).tone,"bad");

    assert.equal(model.target,6);assert.equal(model.intervals[0].target,3);
    assert.equal(model.metrics[0].label,"Average Catch Time");
    assert.equal(model.metrics[0].tone,"good");assert.equal(model.metrics[0].first,6.5);
    assert.equal(model.fills.length,1);assert.equal(model.totalAdded,8);
    assert.equal(model.paired,1);assert.equal(model.averageBefore,6.5);assert.equal(model.averageAfter,4.5);
    assert.equal(JSON.stringify(snapshot),before);
    const legacy={...snapshot,reviewTarget:null,penFillEvents:[],sheep:[...snapshot.sheep,{number:5,catchDuration:10}]};
    const old=reviewRunModel(legacy);assert.equal(old.target,null);assert.equal(old.missing,1);
    assert.equal(old.best,null);assert.equal(reviewText("\u2014"),"N/A");
    saveReviewPanelConfig("Performance / Run Summary",{span:2,height:"tall",collapsed:true});
    assert.equal(reviewPanelConfig("Performance / Run Summary").span,2);
    assert.equal(reviewPanelConfig("Performance / Run Summary").collapsed,true);
    const rect=clampReviewGeometry({x:10000,y:-200,w:10000,h:10000},{w:800,h:600});
    assert.ok(rect.x>=0&&rect.y>=0&&rect.x+rect.w<=800&&rect.y+rect.h<=600);
  `);
  fresh()(`
    begin();cycle();const entry=appState.sheep[0];const markedTime=getCurrentDayClockSeconds();
    assert.ok(updateSheepEntryMarkerNoteById(entry.id,[buildManualMarker("drink")],"Test note"));
    assert.equal(entry.manualMarkers[0].recordedOfficialClock,markedTime);
    assert.equal(entry.noteRecordedOfficialClock,markedTime);
    advance(3);
    updateSheepEntryMarkerNoteById(entry.id,[buildManualMarker("drink"),buildManualMarker("cutter")],"Test note");
    assert.equal(entry.manualMarkers[0].recordedOfficialClock,markedTime);
    assert.equal(entry.manualMarkers[1].recordedOfficialClock,getCurrentDayClockSeconds());
    assert.equal(entry.noteRecordedOfficialClock,markedTime);
    assert.equal(sanitizeManualMarker(entry.manualMarkers[0]).recordedOfficialClock,markedTime);
  `);
  fresh()(`
    begin();cycle(8,30);
    const e=appState.sheep[0], drink=buildManualMarker("drink"),kick=buildManualMarker("custom","Kicked on long blow");
    updateSheepEntryMarkerNoteById(e.id,[drink,kick],"Observed incident");
    const legacy=reviewActivityModel({sheep:[e]});
    assert.equal(legacy.routine[0].average,8);assert.equal(legacy.shared.length,0);
    assert.equal(legacy.other[0].label,"Kicked on long blow");assert.equal(legacy.other[0].shear,30);assert.equal(legacy.other[0].total,38);
    assert.equal(buildResolvedMarkerStats([e]).buckets.drink.catchCount,1);
    assert.equal(buildResolvedMarkerStats([e]).buckets.custom.catchCount,0);
    assert.equal([...buildResolvedMarkerStats([e]).combinations.values()][0].label,"Drink");
    updateSheepEntryMarkerNoteById(e.id,[drink,buildManualMarker("cutter"),kick],"Observed incident");
    assert.equal(reviewActivityModel({sheep:[e]}).shared[0].label,"Cutter Change + Drink");
    assert.equal(buildResolvedMarkerStats([e]).buckets.drink.catchCount,0);
    assert.ok(incidentMemory().labels.includes("Kicked on long blow"));
    assert.ok(savedObservationNotes().includes("Observed incident"));
    assert.ok(savedCustomLabels().includes("Handpiece kicked off"));
    appState.daySheep=[];assert.ok(savedCustomLabels().includes("Kicked on long blow"));
    const entries=[{number:1,effectiveElapsedSeconds:35,fullCycle:35,shearDuration:30,catchDuration:5,endDayClockSeconds:25235},
    {number:2,effectiveElapsedSeconds:73,fullCycle:38,shearDuration:32,catchDuration:6,endDayClockSeconds:25273},
    {number:3,effectiveElapsedSeconds:120,fullCycle:47,shearDuration:40,catchDuration:7,endDayClockSeconds:25320,manualMarkers:[kick]},
    {number:4,effectiveElapsedSeconds:170,fullCycle:50,shearDuration:40,catchDuration:10,endDayClockSeconds:25370},
    {number:6,effectiveElapsedSeconds:220,fullCycle:50,shearDuration:40,catchDuration:10,endDayClockSeconds:25420}];
    const snapshot={sheep:entries,runLengthSeconds:900,effectiveElapsedSeconds:900,reviewTarget:{cycle:40}};
    const saved=JSON.stringify(snapshot),m=reviewRunModel(snapshot),stats=m.paceStats;
    assert.equal(stats.good,2);assert.equal(stats.bad,3);assert.equal(stats.goodMean,36.5);
    assert.equal(stats.longest.good.rows.length,2);assert.equal(stats.longest.good.net,7);
    assert.equal(stats.longest.bad.rows.length,2);assert.equal(stats.longest.bad.net,-17);
    assert.equal(m.extremes.fast.number,1);assert.equal(m.extremes.slow.number,4);assert.equal(m.extremes.fast.clock,"7:00:35 AM");
    assert.equal(m.paceChart.rows[2].markerStyles[0].key,"custom");
    assert.equal(m.differenceChart.rows[0].values[0],m.intervals[0].progress-m.intervals[0].target);
    assert.equal(m.cumulativeChart.rows[0].values[0],m.differenceChart.rows[0].values[0]);
    assert.equal(reviewDifferenceScale({rows:[{values:[.78]}]}),1);
    const spacing=reviewSpacing([{t:10},{t:20},{t:null},{t:50},{t:80}],e=>e.t);
    assert.equal(spacing.average,20);assert.equal(spacing.count,2);
    const trendEntries=Array.from({length:15},(_,i)=>({number:i+1,effectiveElapsedSeconds:40*(i+1),catchDuration:i<5?5:i<10?9:3,shearDuration:30,fullCycle:i<5?35:i<10?39:33}));
    const trends=reviewSustainedTrends(trendEntries,{sheep:trendEntries});
    assert.ok(trends.some(t=>t.tone==="bad"&&t.type==="Catch time slowdown"));
    assert.ok(trends.some(t=>t.tone==="good"&&t.type==="Catch time improvement"));
    const spike=Array.from({length:15},(_,i)=>({number:i+1,effectiveElapsedSeconds:40*(i+1),catchDuration:i===4?34:6,shearDuration:30,fullCycle:i===4?64:36,manualMarkers:i===4?[{type:"stitch"}]:[]}));
    assert.equal(reviewSustainedTrends(spike,{sheep:spike}).length,0);
    assert.equal(reviewIncidentRows(spike,{sheep:spike}).length,1);
    assert.match(reviewIncidentRows(spike,{sheep:spike})[0].text,/Next five unmarked sheep averaged 36.000 s/);
    const unmarked=spike.map(e=>({...e,manualMarkers:[]}));
    assert.equal(reviewSustainedTrends(unmarked,{sheep:unmarked}).length,0);
    assert.equal(spacing.min,10);assert.equal(spacing.max,30);
    assert.equal(reviewPaceStats(m.paceChart.rows,null).longest.good,null);
    assert.equal(JSON.stringify(snapshot),saved);
    const alert=reviewAlert(["Catch time Sheep 162 to 166 · 06:56:52 to 07:00:09 · Window: last 5 · 1.384s faster per sheep gained about 6.919 seconds"]);
    assert.equal(alert.first,162);assert.equal(alert.last,166);assert.equal(alert.clock,"06:56:52 to 07:00:09");
  `);
  console.log("Review metrics, late final sheep, explicit target, confirmed refill pairs, missing data and preferences passed");


  const saved=new Map();
  run=fresh(saved);
  await run(`(async()=>{
    elements.targetSheepInput.value="800";begin();
    for(let n=0;n<53;n++)cycle();
    function submit(index,accepted,rejected) {
      setupResultRun(index);resetQualityRatingForm();
      elements.qualityRatingOfficialCountInput.value=String(accepted);
      document.getElementById("resultRejects").value=String(rejected);
      showRejectReasons();
      if(rejected) reasonInputs[0].input.value="Cut";
      if(rejected>1) reasonInputs[1].input.value="Wool left";
      elements.qualityRatingInput.value="1.2";
      saveQualityRatingFromForm();
      assert.equal(elements.qualityRatingValidation.textContent,"");
    }
    const old=calculateTargetMetrics();
    submit(0,50,2);
    assert.equal(appState.sheep.length,53);assert.equal(getOfficialDaySheepCount(),50);
    assert.equal(getRejectedDaySheepCount(),2);
    assert.equal(calculateTargetMetrics().projectedTotal,old.projectedTotal-2);
    assert.ok(calculateTargetMetrics().requiredCycleRemaining<old.requiredCycleRemaining);
    cycle();cycle();assert.equal(appState.sheep.length,55);assert.equal(dayProgress().accepted,50);
    advance(7200-getEffectiveElapsedSeconds());advance(1800);cycle();
    submit(0,2,0);
    assert.equal(receipts(0)[1].periodNumber,2);
    assert.equal(getRejectedRunSheepCount(),0);
    assert.equal(calculateTargetMetrics().requiredRunSheep,249);
    submit(1,1,0);
    editQualityRating(receipts(0)[0].id);
    elements.qualityRatingOfficialCountInput.value="51";
    saveQualityRatingFromForm();
    assert.equal(appState.completedRuns[0].tally.accepted,53);
    assert.equal(reviewQualitySummary(appState.completedRuns[0]).reported,2);
    assert.equal(appState.completedRuns[0].sheep.length,55);
    assert.equal(dayProgress().accepted,54);
    confirmModal=async()=>true;
    await deleteQualityRating(receipts(0)[1].id);
    assert.ok(!("pending" in dayProgress()));assert.equal(dayProgress().accepted,52);
  })()`);
  fresh(saved)(`loadLastSave();assert.equal(dayProgress().accepted,52);
    assert.equal(rejectionText(receipts(0)[0]),"Reject 1 - Cut; Reject 2 - Wool left");
    const report=JSON.stringify(recordDayReport());
    assert.ok(report.includes("Reject 2 - Wool left"));
    assert.ok(!/unreported|through #|unexplained difference|estimated tally/i.test(report));
    assert.equal(appState.completedRuns[0].tally.accepted,51);
    assert.equal(reviewQualityCard(appState.completedRuns[0]).value,"1.2")`);
  console.log("Referee periods, separate reasons, pace, late results, correction, deletion and restore passed");
  fresh()(`
    elements.targetSheepInput.value="700";begin();
    for(let i=0;i<10;i++)cycle(4,30+(i%2)*0.1);
    assert.equal(paceChange(appState.sheep,"fullCycle").sustained,false);
    cycle(4,37);assert.equal(paceChange(appState.sheep,"fullCycle").sustained,false);
    for(let i=0;i<5;i++)cycle(4.5,31.5);
    assert.ok(dayOutlook().buffer>0);
    assert.ok(dayOutlook().recent<dayOutlook().projected);
    for(const metric of ["catchDuration","shearDuration","fullCycle"])
      assert.ok(paceChange(appState.sheep,metric).sustained);
  `);
  fresh()(`begin();cycle(4,20);setPaused(true);advance(40);setPaused(false);cycle(3,10);cycle();
    assert.ok(mergeAdjacentSheepEntries(...appState.sheep.slice(0,2)).success);
    assert.equal(appState.sheep[0].shearDuration,33);
    assert.equal(appState.sheep[0].fullCycle,37);assert.equal(appState.daySheep[1].number,2)`);
  console.log("Noise, single delay, sustained changes ahead of target and paused merge passed");
  fresh()(`
    begin();
    const chart=document.getElementById("activityChart");
    selectGraphMode("activities");
    assert.match(chart.innerHTML,/No timed/);
    function marked(catchTime,...names){
      cycle(catchTime,30);
      updateSheepEntryMarkerNoteById(appState.sheep.at(-1).id,names.map(n=>buildManualMarker(n)),"");
    }
    marked(6,"drink");marked(8,"drink");marked(13,"cutter");marked(17,"comb");
    marked(21,"drink","cutter");
    const saved=JSON.stringify(appState.sheep);
    selectGraphMode("both");
    assert.equal(chart.hidden,false);
    assert.equal(appState.trendGraphRenderPoints.length,5);
    for(const label of ["7.0 s","2 catches","13.0 s","17.0 s","Cutter + Drink","21.0 s"])
      assert.ok(chart.innerHTML.includes(label),label);
    selectGraphMode("activities");
    assert.equal(appState.trendGraphRenderPoints.length,0);
    assert.equal(JSON.stringify(appState.sheep),saved);
    advance(300);marked(9,"comb");
    appState.runPaceGraphView="5";drawRunPaceGraph();
    assert.ok(chart.innerHTML.includes("9.0 s"));
    assert.ok(!chart.innerHTML.includes("Cutter + Drink"));
    selectGraphMode("pace");assert.ok(chart.hidden);
    assert.equal(appState.trendGraphRenderPoints.length,1);
  `);
  console.log("Activity chart, shared catches, time filter and pace switching passed");
  fresh()(`
    begin();cycle();cycle();cycle();cycle(12,30);
    const drink=buildManualMarker("drink"),cutter=buildManualMarker("cutter");
    const last=appState.sheep.at(-1);
    assert.ok(eventReviewRows(0).at(-1).unresolved);
    updateSheepEntryMarkerNoteById(last.id,[drink,cutter,drink],"");
    const stats=buildResolvedMarkerStats(appState.sheep);
    assert.equal(stats.buckets.drink.count,1);
    assert.equal(stats.buckets.cutter.catchTotal,0);
    assert.equal([...stats.combinations.values()][0].catchTotal,12);
    assert.equal(eventReviewRows(0).at(-1).unresolved,false);
    advance(9000-getEffectiveElapsedSeconds());
    updateSheepEntryMarkerNoteById(last.id,[drink,cutter,buildManualMarker("custom","Gate")],"Checked");
    assert.equal(savedCustomLabels()[0],"Gate");
    assert.equal(appState.completedRuns[0].sheep.at(-1).note,"Checked");
    assert.equal(appState.latestCompletedRunSnapshot.sheep.at(-1).fullCycle,42);
    assert.equal(appState.sheep.length,0);
    cycle();cycle();
    updateSheepEntryMarkerNoteById(appState.sheep[0].id,[drink],"");
    updateSheepEntryMarkerNoteById(appState.sheep[1].id,[cutter],"");
    assert.ok(mergeAdjacentSheepEntries(...appState.sheep).success);
    assert.equal(getConfirmedManualMarkersForEntry(appState.sheep[0]).length,2)
  `);
  console.log("Shared event intervals, duplicates, retrospective notes, custom reuse and merged markers passed");
  fresh()(`
    begin("9","05:00");cycle();advance(6400);cycle();
    advance(10800-getEffectiveElapsedSeconds());cycle();advance(26);
    const frozen=JSON.stringify(appState.completedRuns);
    const live=comparePeriods(recordRuns());
    assert.equal(live[0].end,60);assert.equal(live[0].rows.length,1);
    assert.equal(live[1].run.live,true);
    assert.ok(periodTable(live).rows.length>10);
    assert.throws(()=>comparePeriods(recordRuns(),"custom",[{start:0,end:7201}]));
    assert.equal(JSON.stringify(appState.completedRuns),frozen);
    advance(6240);
    const complete=recordRuns();
    assert.equal(comparePeriods(complete)[0].end,6300);
    assert.equal(comparePeriods(complete,"full")[0].rows.length,2);
    assert.equal(comparePeriods(complete,"custom",[{start:6300,end:7200},{start:0,end:60}])[0].rows.length,1);
    const payload=JSON.parse(JSON.stringify(getAutosavePayload()));
    payload.state.completedRuns.push(payload.state.completedRuns[0]);
    assert.ok(restoreSessionPayload(validateImportedSessionJson(payload).payload,{source:"manual",forcePaused:true}));
    assert.equal(appState.completedRuns.length,2);
    appState.completedRuns.push({...appState.completedRuns[0],runIndex:4,sessionDate:"1999-01-01"});
    assert.equal(recordRuns().length,2);
    startNewDay();assert.equal(recordRuns().length,0);
  `);
  console.log("Live, matched, whole, custom, read-only, dedupe, JSON recovery and new day passed");
  run=fresh(saved);
  run(`loadLastSave();updateSheepEntryMarkerNoteById(appState.sheep[0].id,
    [buildManualMarker("drink"),buildManualMarker("comb")],"Example note");
    receipts(1)[0].officialWarning=true;receipts(1)[0].warningReason="Quality";
    correctClock(1);elements.farmInput.value="Trial";`);
  const report=run("recordDayReport()");
  assert.equal(report.sections[0].body[1][1],52);
  assert.ok(report.sections.some(section=>section.title==="Equal elapsed comparison"));
  const pdfScope={atob,btoa,Blob,TextEncoder,TextDecoder,console};
  pdfScope.self=pdfScope;
  const pdfVM=vm.createContext(pdfScope);
  const execute=file=>vm.runInContext(fs.readFileSync(file,"utf8"),pdfVM);
  pdfScope.importScripts=(...files)=>files.forEach(execute);
  let bytes;
  pdfScope.postMessage=data=>{bytes=Buffer.from(data)};
  execute("day-pdf.js");
  pdfScope.onmessage({data:report});
  assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
  assert.ok(bytes.length>5000);
  if(process.env.TRIAL_PDF)fs.writeFileSync(process.env.TRIAL_PDF,bytes);
  console.log("Offline PDF generation with local jsPDF passed",bytes.length,"bytes");
  const custom=run(`
    const exportSnap=getCompletedRunsForHistory()[0];
    const beforeExport=JSON.stringify(appState.completedRuns);
    const result=buildReviewExport("run",["overview","quarters","pace","pen","penDetail","markers","markerDetail","log"],exportSnap);
    assert.ok(result.sections.some(s=>s.title.includes("Individual sheep log")));
    assert.ok(result.sections.some(s=>s.charts?.some(c=>c.kind==="line")));
    assert.ok(result.sections.some(s=>s.charts?.some(c=>c.kind==="targetBars")));
    assert.ok(result.sections.some(s=>s.columns.includes("Sheep (incl. part)")));
    assert.ok(result.sections.some(s=>s.body.some(row=>row[0]==="Total Sheep Shorn")));
    assert.ok(result.sections.some(s=>s.body.some(row=>row[0]==="Latest Quality Rating"&&row[1].includes("Day average:"))));
    assert.ok(!result.sections.some(s=>s.title.includes("Refereeing")));
    assert.equal(JSON.stringify(appState.completedRuns),beforeExport);
    result
  `);
  custom.logo={ram:"data:image/png;base64,"+fs.readFileSync("assets/ram-head.png").toString("base64"),word:"data:image/png;base64,"+fs.readFileSync("assets/shear-text.png").toString("base64")};
  pdfScope.onmessage({data:custom});
  assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
  if(process.env.REVIEW_PDF)fs.writeFileSync(process.env.REVIEW_PDF,bytes);
  const fullQuarterReport=run(`
    const snap={...getCompletedRunsForHistory()[0],runLengthSeconds:7200,effectiveElapsedSeconds:7200,runStartDayClockSeconds:18000,reviewTarget:{cycle:44.172},
      display:{reviewRows:Array.from({length:8},(_,i)=>[String(5+Math.floor(i/4)).padStart(2,"0")+":"+String(i%4*15).padStart(2,"0"),"","","","Strong recovery"])},
      sheep:Array.from({length:166},(_,i)=>({number:i+1,effectiveElapsedSeconds:(i+1)*43.4,shearDuration:36,catchDuration:7.4,fullCycle:43.4}))};
    snap.qualityRatings=[{periodNumber:3,qualityRating:"10.8",officialCountForPeriod:7},{periodNumber:4,qualityRating:"11",officialCountForPeriod:17}];
    snap.tally={reported:0};
    const qualityFixtureReport=buildReviewExport("run",["overview","timing","quarters","pace","refereeing"],snap);
    assert.ok(qualityFixtureReport.sections[0].body.find(r=>r[0]==="Latest Quality Rating")[1].startsWith("Not confirmed"));
    assert.ok(qualityFixtureReport.sections.find(s=>s.title.includes("Refereeing Results")).body.every(r=>r[5].includes("unconfirmed")));
    qualityFixtureReport
  `);
  pdfScope.onmessage({data:fullQuarterReport});
  assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
  if(process.env.QUARTER_PDF)fs.writeFileSync(process.env.QUARTER_PDF,bytes);
  const compare=run(`
    const periods=comparePeriods(recordRuns().filter(r=>r.duration>0));
    captureReviewComparison(periods,periodTable(periods));
    const frozen=JSON.stringify(reviewComparisonCapture);
    cycle();
    const report=buildReviewExport("comparison",["overview","comparison","timing"]);
    assert.equal(JSON.stringify(reviewComparisonCapture),frozen);
    assert.ok(report.sections.some(s=>s.charts?.length));assert.ok(!report.sections.some(s=>s.title.includes("Referee")));
    report
  `);
  pdfScope.onmessage({data:compare});
  assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
  if(process.env.COMPARE_PDF)fs.writeFileSync(process.env.COMPARE_PDF,bytes);
  const selectedDay=run('buildReviewExport("day",["overview","timing","pace"])');
  assert.ok(selectedDay.sections.some(s=>s.title==="Record day"));
  assert.ok(!selectedDay.sections.some(s=>s.title.includes("Individual sheep log")));
  pdfScope.onmessage({data:selectedDay});
  assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
  if(process.env.CUSTOM_DAY_PDF)fs.writeFileSync(process.env.CUSTOM_DAY_PDF,bytes);
  console.log("Custom run, day and frozen comparison PDF exports passed");

  const full=fresh();
  const day=full(`
    elements.targetSheepInput.value="995";begin("9","05:00");
    for (let i=0;i<5;i++) {
      const count=i===0 ? 220 : 195;
      const duration=getCurrentRunDurationSeconds();
      // Generate a representative day without rendering 1,000 individual graphs.
      const refresh=refreshAfterSheepEntry;
      const render=updateLivePanel;
      refreshAfterSheepEntry=()=>{};
      updateLivePanel=()=>{};
      appState.autosaveEnabled=false;
      for(let n=0;n<count;n++){
        t+=4000;handleMotorOn();t+=28000;handleMotorOff();
        if(n%30===0)updateSheepEntryMarkerNoteById(appState.sheep.at(-1).id,[buildManualMarker("drink")],"");
      }
      refreshAfterSheepEntry=refresh;updateLivePanel=render;
      appState.autosaveEnabled=true;refresh();
      setupResultRun(i);resetQualityRatingForm();
      elements.qualityRatingOfficialCountInput.value=String(count-1);
      document.getElementById("resultRejects").value="1";
      elements.qualityRatingInput.value="1.7";
      saveQualityRatingFromForm();
      advance(duration-getEffectiveElapsedSeconds());
      if(i<4)advance(getBreakInfoForCompletedRun(i).durationSeconds);
    }
    assert.ok(appState.dayComplete);
    assert.equal(dayProgress().accepted,995);
    assert.equal(getCurrentDayClockSeconds(),17*3600);
    assert.ok(JSON.stringify(getAutosavePayload()).length<2500000);
    recordDayReport()
  `);
  pdfScope.onmessage({data:day});
  assert.equal(day.sections[0].body[1][1],995);
  if(process.env.DAY_PDF)fs.writeFileSync(process.env.DAY_PDF,bytes);
  console.log("Five-run 1,000 sheep schedule, 995 accepted, final clock, save size and full PDF passed");
  await fresh()(`(async()=>{
    begin();advance(4);handleMotorOn();window.innerWidth=1366;window.innerHeight=768;
    resizeHandlers.forEach(fn=>fn());window.innerWidth=1920;resizeHandlers.forEach(fn=>fn());
    advance(15);handleMotorOff();assert.equal(appState.sheep[0].fullCycle,19);
    toggleSimulationModeShortcut();assert.ok(appState.simulationMode);
    showInputModal=async()=>{cycle();return "Manual checkpoint"};
    await saveManualSessionAsNew();
    const manual=readManualSave(loadManualSaveIndex()[0].id);
    assert.equal(manual.state.sheep.length,2);
    advance(10);assert.ok(restoreSessionPayload(manual,{forcePaused:true,source:"manual"}));
    assert.equal(getEffectiveElapsedSeconds(),53);
    setPaused(false);cycle();assert.equal(getEffectiveElapsedSeconds(),87);
    assert.ok(!restoreSessionPayload({state:{sheep:[]},savedAt:123}));
    localStorage.setItem=()=>{throw Error("Quota")};
    cycle();assert.ok(storageError);assert.equal(appState.sheep.length,4);
  })()`);
  await fresh()(`(async()=>{
    begin();appState.simulationMode=false;
    assert.equal(getMotorStateFromResponse({"switch:0":{output:false}},"rpcStatus"),false);
    assert.equal(getMotorStateFromResponse({components:{"light:1":{output:true}}},"rpcStatus"),null);
    let reply;
    fetchShellyState=()=>new Promise(resolve=>{reply=resolve});
    const waiting=pollShelly();advance(7200);
    reply({ok:true,parsedState:true,responseTimeMs:10});await waiting;
    assert.equal(appState.sheep.length,0);assert.equal(appState.lastMotorState,null);
    const raw=JSON.parse(JSON.stringify(getAutosavePayload()));
    delete raw.recordStamp;raw.savedAt=recordNow();
    delete raw.state.completedRuns;
    assert.ok(restoreSessionPayload(raw,{source:"manual",forcePaused:true}));
    assert.equal(appState.completedRuns.length,1);
    advance(1800);assert.equal(appState.currentRunIndex,1);
  })()`);
  await fresh()(`(async()=>{
    begin();cycle();appState.simulationMode=false;
    const seq=[false,true,null,false,true,false,true,false];
    fetchShellyState=async()=>{t+=200;const value=seq.shift();return {ok:value!==null,parsedState:value,responseTimeMs:15}};
    while(seq.length)await pollShelly();
    assert.equal(appState.sheep.length,2);
    assert.ok(appState.timingNotes.some(n=>n.message.includes("shear only")));
    const elapsed=getEffectiveElapsedSeconds();
    confirmModal=async()=>true;await resetCurrentSheepTiming();
    assert.equal(getEffectiveElapsedSeconds(),elapsed);
    assert.ok(!appState.paused);
  })()`);
  fresh()(`begin();wall+=3600000;checkContinuity();assert.ok(appState.timingNotes.length);assert.equal(getEffectiveElapsedSeconds(),0);appState.simulationMode=false; t+=4000;checkContinuity();assert.ok(appState.signalGap);assert.equal(getMotorStateDisplay(),"Unknown")`);
  fresh()(`setSimulationMode(true);setSimulationRunLengthMode("test5");begin();advance(300);assert.ok(appState.breakActive);assert.ok(skipBreakForTesting());assert.equal(getCurrentDayClockSeconds(),27300)`);
  console.log("Display resize, save during naming, quota, late responses, legacy break reload and live reset passed");
}
test().catch(e=>{console.error(e);process.exitCode=1});
