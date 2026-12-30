"use strict";

// Read-only review presentation. No recording, motor controls or clock mutations.
const REVIEW_LAYOUT_KEY = "sheariq.reviewLayout.v3";
const REVIEW_WINDOW_KEY = "sheariq.reviewWindow.v2";
const REVIEW_REPORT_KEY = "sheariq.reviewReport.v2";
function reviewRead(key, fallback = {}) {
  try { const value = JSON.parse(localStorage.getItem(key) || "null"); return value && typeof value === "object" ? value : fallback; }
  catch { return fallback; }
}
function reviewWrite(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* UI preferences must not affect recording. */ }
}
function reviewText(value, fallback = "N/A") {
  if (value == null || value === "" || value === "—" || value === "N/A") return fallback;
  return String(value).replace(/\s*—\s*/g, ": ").replace(/\s*–\s*/g, " to ");
}
function reviewNumber(value, digits = 3) {
  return Number.isFinite(value) ? value.toFixed(digits) : "N/A";
}
function reviewMean(rows, key) {
  const values = rows.map(row => getFiniteClockNumber(row?.[key])).filter(n => Number.isFinite(n) && n >= 0);
  return values.length ? values.reduce((sum,n)=>sum+n,0)/values.length : null;
}
function reviewRequired(snapshot) {
  // Older snapshots may contain a day target only. Never treat that as a run target.
  const stored = getFiniteClockNumber(snapshot.reviewTarget?.cycle ?? snapshot.target?.requiredCycle);
  if (stored > 0) return stored;
  const rows = snapshot.display?.targetPaceRows || [];
  const row = rows.find(([label])=>String(label).toLowerCase().includes("required average total time per sheep"));
  const parsed = parseReviewRunSecondsText(row?.[1]);
  if (parsed > 0) return parsed;
  const count = getFiniteClockNumber(snapshot.targetPacePredictionSnapshot?.requiredRunTotalSheep);
  const length = getFiniteClockNumber(snapshot.runLengthSeconds);
  return count > 0 && length > 0 ? length/count : null;
}
function reviewChange(first, second, lowerBetter = true) {
  if (!Number.isFinite(first) || !Number.isFinite(second)) return {tone:"neutral",label:"Insufficient data",delta:null};
  const delta = second-first;
  if (Math.abs(delta) < .0005) return {tone:"neutral",label:"No change",delta};
  return {tone:(lowerBetter ? delta < 0 : delta > 0) ? "good" : "bad",
    label:Math.abs(delta).toFixed(3)+" s "+(delta<0?"faster":"slower"),delta};
}
// Apportion each recorded sheep by its measured shearing interval, never by rounded counts.
function reviewShearInterval(entry) {
  const end=getFiniteClockNumber(entry.effectiveElapsedSeconds), seconds=getFiniteClockNumber(entry.shearDuration);
  if(!(end>0)||!(seconds>0)||end-seconds < -.001)return null;
  const clockStart=getFiniteClockNumber(entry.startDayClockSeconds),clockEnd=getFiniteClockNumber(entry.endDayClockSeconds);
  // Official clock correction or interrupted sheep may make the shear interval discontinuous.
  if(Number.isFinite(clockStart)&&Number.isFinite(clockEnd)){
    const span=(clockEnd-clockStart+86400)%86400;
    if(Math.abs(span-seconds)>1.1)return null;
  }
  if(/Interrupted sheep/i.test(entry.note||""))return null;
  return {start:Math.max(0,end-seconds),end,seconds};
}
function reviewQuarterProgress(sheep,start,end) {
  let progress=0;
  for(const entry of sheep){
    const span=reviewShearInterval(entry);
    if(!span)return null;
    progress+=Math.max(0,Math.min(end,span.end)-Math.max(start,span.start))/span.seconds;
  }
  return progress;
}
function reviewSigned(value,digits=3){return Number.isFinite(value)?(value>0?"+":"")+reviewNumber(value,digits):"N/A";}
function reviewTargetLabel(value){return Number.isInteger(value)?String(value):reviewNumber(value);}
function reviewOfficial(snapshot,key){
  return snapshot.tally?.reported?reviewText(snapshot.tally[key]):"Not confirmed";
}
function reviewPaceStats(rows,required){
  const valid=rows.filter(r=>Number.isFinite(r.values[0]));
  const groups={good:[],bad:[]},longest={good:null,bad:null};
  let streak=[];
  function finish(){
    if(!streak.length)return;
    const tone=streak[0].tone,old=longest[tone];
    const net=streak.reduce((n,r)=>n+required-r.values[0],0);
    if(!old||streak.length>old.rows.length||(streak.length===old.rows.length&&Math.abs(net)>Math.abs(old.net)))longest[tone]={rows:streak,net};
    streak=[];
  }
  if(Number.isFinite(required)&&required>0)for(const r of valid){
    const tone=r.values[0]<=required?"good":"bad";
    groups[tone].push(r);
    // A missing sheep number or timestamp breaks a consecutive stretch.
    if(streak.length&&(streak[0].tone!==tone||Number(r.label)!==Number(streak.at(-1).label)+1))finish();
    streak.push({...r,tone});
  }
  finish();
  const mean=rs=>reviewMean(rs.map(r=>({value:r.values[0]})),"value");
  return {count:valid.length,mean:mean(valid),good:groups.good.length,bad:groups.bad.length,goodMean:mean(groups.good),badMean:mean(groups.bad),longest};
}
function reviewExtremes(snapshot){
  const valid=(snapshot.sheep||[]).filter(e=>getFiniteClockNumber(e.fullCycle)>0);
  const extremum=(direction)=>{
    const e=valid.reduce((best,e)=>!best||direction*(Number(e.fullCycle)-Number(best.fullCycle))>0?e:best,null);
    return e?{number:e.number,total:Number(e.fullCycle),catch:getFiniteClockNumber(e.catchDuration),shear:getFiniteClockNumber(e.shearDuration),clock:formatReviewRunSnapshotEntryClock(snapshot,e,"end"),markers:getManualMarkersDisplayLabel(getConfirmedManualMarkersForEntry(e)),note:e.note||""}:null;
  };
  return {fast:extremum(-1),slow:extremum(1)};
}
function reviewPaceChart(snapshot,required,duration){
  const points=getRunPaceGraphPoints(snapshot.sheep||[]);
  const domain=getRunPaceGraphYDomain(points,required);
  return {kind:"line",title:"Run Pace Graph",unit:"s",required,domain,duration,end:Math.max(duration, ...points.map(p=>p.elapsed),1),
    rows:points.map(p=>{
      const markers=getConfirmedManualMarkersForEntry(p.entry);
      const styleKeys=markers.map(m=>m.type).filter(k=>RUN_PACE_MARKER_DOT_STYLES[k]);
      if((snapshot.penFillEvents||[]).some(e=>!e.undone&&!e.undoneAt&&isPenFillAmountEvent(e)&&e.source!==PEN_FILL_EVENT_SOURCE.ASSUMED_FULL&&Number(e.physicalSheepTakenFromPen??e.sheepNumber)===p.sheepNumber))styleKeys.push("penRefill");
      if(!styleKeys.length&&p.entry.note)styleKeys.push("noteOnly");
      const markerStyles=[...new Set(styleKeys)].map(k=>({key:k,...RUN_PACE_MARKER_DOT_STYLES[k]})).sort((a,b)=>a.priority-b.priority);
      return {label:String(p.sheepNumber),elapsed:p.elapsed,values:[p.fullCycle],
        tone:required>0?(p.fullCycle<=required?"good":"bad"):"neutral",markerStyles,
        clock:formatReviewRunSnapshotEntryClock(snapshot,p.entry,"end"),startClock:formatReviewRunSnapshotEntryClock(snapshot,p.entry,"start"),catch:reviewNumber(getFiniteClockNumber(p.entry.catchDuration)),
        shear:reviewNumber(getFiniteClockNumber(p.entry.shearDuration)),markers:markers.map(m=>getManualMarkerDisplayLabel(m)).join(" + "),note:p.entry.note||""};
    }),series:[{label:"Total time per sheep",color:"charcoal"}]};
}
function reviewTone(actual,reference,lower=true){
  if(!Number.isFinite(actual)||!Number.isFinite(reference))return "neutral";
  return (lower?actual<=reference:actual>=reference)?"good":"bad";
}
function reviewColored(text,tone){return {text,className:tone==="neutral"?"":"review-run-"+tone};}
function reviewQuarterTable(model,styled=false){
  const cell=(text,tone)=>styled?reviewColored(text,tone):text;
  return model.intervals.map(q=>[q.label,q.range,q.count,reviewNumber(q.progress),reviewNumber(q.target),
    cell(reviewSigned(q.progress!=null&&q.target!=null?q.progress-q.target:null),reviewTone(q.progress,q.target,false)),cell(reviewNumber(q.catch),reviewTone(q.catch,model.metrics[0].mean)),cell(reviewNumber(q.shear),reviewTone(q.shear,model.metrics[1].mean)),cell(reviewNumber(q.cycle),reviewTone(q.cycle,model.required)),...(model.hasSavedStatus?[q.savedStatus||""]:[])]);
}
const REVIEW_QUARTER_COLUMNS=["Quarter","Run time","Completed","Sheep (incl. part)","Required","Difference","Catch (s)","Shear (s)","Total (s)"];
function reviewRefillSource(event){
  if(event.source===PEN_FILL_EVENT_SOURCE.ASSUMED_FULL)return "Assumed full";
  if(!isPenFillAmountEvent(event))return "Pen count correction";
  return "Confirmed refill";
}
function reviewSpacing(rows,point){
  let previous=null;const gaps=new Map(),values=[];
  for(const row of rows){
    const time=getFiniteClockNumber(point(row));
    if(Number.isFinite(time)&&time>=0&&previous!=null&&time>previous){const gap=time-previous;gaps.set(row,gap);values.push(gap);}
    previous=Number.isFinite(time)&&time>=0?time:null;
  }
  return {gaps,count:values.length,average:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,min:values.length?Math.min(...values):null,max:values.length?Math.max(...values):null};
}
function reviewInterval(seconds){return Number.isFinite(seconds)?formatCountdown(Math.round(seconds)):"N/A";}
function reviewRefillClockSource(snapshot,e){
  if(["dayClockSecondsFromMidnight","dayClockSeconds","eventDayClockSeconds","timestampDayClockSeconds","createdAtDayClockSeconds"].some(k=>Number.isFinite(getFiniteClockNumber(e[k]))))return "Saved refill time";
  if(Number.isFinite(getFiniteClockNumber(findReviewRunRefillEventSheep(snapshot,e)?.endDayClockSeconds)))return "Sheep finish";
  if(Number.isFinite(getFiniteClockNumber(e.effectiveElapsedSeconds)))return "Run elapsed";
  return "Legacy / unavailable";
}
function reviewRefillRows(snapshot,model){
  return model.penEvents.map(e=>[e.physicalSheepTakenFromPen??e.sheepNumber??"N/A",e.actualFillAmount??e.fillAmount??e.refillAmount??"Correction",
    formatReviewRunSnapshotEventClock(snapshot,e),reviewRefillClockSource(snapshot,e),reviewRefillSource(e),reviewInterval(model.refillSpacing.gaps.get(e)),e.note||e.reason||""]);
}
function reviewActivityLabel(marker){
  return ({drink:"Drink",cutter:"Cutter Change",comb:"Comb / Handpiece Change",stitch:"Stitch"})[marker.type]||getManualMarkerDisplayLabel(marker);
}
// A full gear change includes a fresh cutter. Count the replacement once,
 // while keeping the physical catch duration under its actual activity combination.
function reviewActivityModel(snapshot){
  const routine=new Map(),other=[],shared=new Map();
  const sheep=Array.isArray(snapshot.sheep)?snapshot.sheep:[];
  let catches=[];
  const add=(map,label,row)=>{const group=map.get(label)||{label,entries:[]};group.entries.push(row);map.set(label,group);};
  for(const entry of sheep){
    const markers=getConfirmedManualMarkersForEntry(entry);
    const duration=getFiniteClockNumber(entry.catchDuration);
    if(Number.isFinite(duration)&&duration>=0)catches.push(duration);
    const routineMarkers=markers.filter(isRoutineActivity);
    // Exact legacy Drink note accompanying gear change is an explicit observation,
    // not a guessed drink from catch time. Retain the saved note and label its source.
    const noteDrink=/^drink$/i.test(String(entry.note||"").trim())&&routineMarkers.some(m=>m.type==="cutter"||m.type==="comb"||m.type==="drink");
    if(noteDrink&&!routineMarkers.some(m=>m.type==="drink"))routineMarkers.push({type:"drink",fromNote:true,recordedOfficialClock:entry.noteRecordedOfficialClock});
    const comb=routineMarkers.find(m=>m.type==="comb");
    const actual=routineMarkers.filter(m=>!comb||m.type!=="cutter");
    const row={sheep:entry.number??"N/A",start:formatReviewRunSnapshotEntryClock(snapshot,entry,"start"),
      end:formatReviewRunSnapshotEntryClock(snapshot,entry,"end"),duration:Number.isFinite(duration)?duration:null,
      average:catches.length?catches.reduce((a,b)=>a+b,0)/catches.length:null,note:entry.note||"",
      elapsed:getFiniteClockNumber(entry.effectiveElapsedSeconds)-getFiniteClockNumber(entry.shearDuration),labels:actual.map(reviewActivityLabel),shared:actual.length>1,shear:getFiniteClockNumber(entry.shearDuration),total:getFiniteClockNumber(entry.fullCycle)};
    const eventRow=marker=>{const recorded=Number.isFinite(marker.recordedOfficialClock);return {...row,
      clock:recorded?formatReviewRunDayClockSeconds(marker.recordedOfficialClock):row.end,
      clockSource:marker.fromNote?(recorded?"Drink note entered":"Drink note / sheep finish"):(recorded?"Marker entered":"Sheep finish")};};
    for(const marker of actual)add(routine,reviewActivityLabel(marker),eventRow(marker));
    if(comb)add(routine,"Cutter Change",{...eventRow(comb),replacement:true,shared:true,clockSource:eventRow(comb).clockSource+" / full gear change"});
    for(const marker of markers.filter(m=>!isRoutineActivity(m)))other.push({...eventRow(marker),label:reviewActivityLabel(marker)});
    if(row.note&&!noteDrink&&!markers.some(m=>!isRoutineActivity(m)))other.push({...row,label:"Observation",clock:Number.isFinite(entry.noteRecordedOfficialClock)?formatReviewRunDayClockSeconds(entry.noteRecordedOfficialClock):row.end,clockSource:Number.isFinite(entry.noteRecordedOfficialClock)?"Note entered":"Sheep finish"});
    if(actual.length>1)add(shared,[...row.labels].sort().join(" + "),row);
  }
  for(const group of [...routine.values(),...shared.values()]){
    const measured=group.entries.filter(e=>Number.isFinite(e.duration)&&(!e.shared||shared.get(group.label)===group));
    group.average=reviewMean(measured,"duration");group.measured=measured.length;
    group.spacing=reviewSpacing(group.entries,e=>e.elapsed);for(const e of group.entries)e.interval=group.spacing.gaps.get(e)??null;
    group.sheepSpacing=reviewSpacing(group.entries,e=>e.sheep);
    const type=({"Drink":"drink","Cutter Change":"cutter","Comb / Handpiece Change":"comb"})[group.label];
    const planned=getFiniteClockNumber(snapshot.reviewMarkerSettings?.[type]?.plannedTimingMinutes);
    group.planned=planned>0?planned*60:null;
  }
  return {routine:[...routine.values()],other,shared:[...shared.values()]};
}
const REVIEW_OTHER_COLUMNS=["Event","Sheep #","Official time","Recorded as","Catch (s)","Shear (s)","Total (s)","Notes"];
function reviewOtherRow(e,model=null){
  const cell=(v,ref)=>model?reviewColored(reviewNumber(v),reviewTone(v,ref)):reviewNumber(v);
  return [e.label==="Observation"?e.note:e.label,e.sheep,e.clock||e.end,e.clockSource||"Sheep finish",cell(e.duration,model?.metrics[0].mean),cell(e.shear,model?.metrics[1].mean),cell(e.total,model?.required),e.label==="Observation"?"":e.note||""];
}
const REVIEW_EVENT_COLUMNS=["Sheep #","Official time","Recorded as","Catch (s)","Run Catch Avg (s)","Since previous*","Notes"];
function reviewEventRow(e){
  const combination=e.shared?e.labels.join(" + "):"";
  const note=combination&&e.labels.includes("Drink")&&/^drink$/i.test(String(e.note||"").trim())?"":e.note;
  return [e.sheep,e.clock||e.end,e.clockSource||"Sheep finish",reviewNumber(e.duration),reviewNumber(e.average),reviewInterval(e.interval),[combination,note].filter(Boolean).join(" / ")];
}
const REVIEW_ACTIVITY_SUMMARY_COLUMNS=["Event","Count","Solo catches","Avg catch (s)","Avg interval","Planned interval","Avg sheep between"];
const REVIEW_SHARED_SUMMARY_COLUMNS=["Combination","Count","Measured catches","Avg catch (s)","Avg interval","Planned interval","Avg sheep between"];
function reviewActivityRows(groups){return groups.map(g=>[g.label,g.entries.length,g.measured,reviewNumber(g.average),reviewInterval(g.spacing.average),reviewInterval(g.planned),reviewNumber(g.sheepSpacing.average,1)]);}
// Receipt order is not a measured judging boundary. Legacy scores are visible
// in the history but do not count as a confirmed liaison result.
function reviewConfirmedReceipt(r){
  return r?.manualResult===true && [r.runIndex,r.officialCountForPeriod,r.rejected].every(v=>Number.isSafeInteger(v)&&v>=0);
}
function reviewQualitySummary(snapshot){
  const all=Array.isArray(snapshot.qualityRatings)?snapshot.qualityRatings:[];
  const confirmed=all.filter(reviewConfirmedReceipt);
  const rated=confirmed.map(r=>({r,value:getFiniteClockNumber(r.qualityRating)}))
    .filter(x=>Number.isFinite(x.value)&&x.value>=0)
    .sort((a,b)=>a.r.runIndex-b.r.runIndex||(Number(a.r.periodNumber)||0)-(Number(b.r.periodNumber)||0));
  const latest=rated.at(-1);
  const mean=rated.length?rated.reduce((sum,x)=>sum+x.value,0)/rated.length:null;
  return {latest,mean,rated:rated.length,reported:confirmed.length,warnings:confirmed.filter(r=>r.officialWarning===true).length,legacy:all.length-confirmed.length};
}
function reviewDayQualityRows(snapshot=null){
  const date=elements.sessionDate?.value || appState.sessionDate;
  if(snapshot?.sessionDate && date && snapshot.sessionDate!==date) return snapshot.qualityRatings||[];
  const rows=new Map();
  const add=list=>(list||[]).filter(reviewConfirmedReceipt).forEach(r=>rows.set(r.runIndex+":"+r.periodNumber,r));
  for(const run of getCompletedRunsForHistory()) add(run.qualityRatings);
  add(snapshot?.qualityRatings);
  add(appState.qualityRatings);
  return [...rows.values()];
}
function reviewQualityCard(snapshot, dayRows=reviewDayQualityRows(snapshot)){
  const q=reviewQualitySummary(snapshot);
  const day=reviewQualitySummary({qualityRatings:dayRows});
  return {label:"Latest Quality Rating",value:q.latest?String(q.latest.r.qualityRating).trim():"Not confirmed",
    detail:"Day average: "+(day.mean==null?"Not confirmed":reviewNumber(day.mean,2))};
}
function reviewQualityRows(snapshot){
  const ratings=Array.isArray(snapshot.qualityRatings)?snapshot.qualityRatings:[];
  return ratings.map(r=>{
    const confirmed=reviewConfirmedReceipt(r);
    return [r.periodNumber??"N/A",formatReviewRunDayClockSeconds(r.enteredClock),
      confirmed?r.officialCountForPeriod:"N/A",confirmed?r.rejected:"N/A",
      reviewText(r.qualityRating),[!confirmed?"Legacy entry (unconfirmed)":"",!confirmed&&r.officialCountForPeriod!=null?"Saved count: "+r.officialCountForPeriod:"",
        rejectionText(r),r.officialWarning?(confirmed?"Official warning: ":"Saved warning (unconfirmed): ")+[r.warningReason,r.warningNotes].filter(Boolean).join(" / "):"",r.notes].filter(Boolean).join(" / ")];
  });
}
const REVIEW_QUALITY_COLUMNS=["Judging period","Result received","Official Count","Rejects","Quality Rating","Notes"];
const REVIEW_QUALITY_EXPLANATION="Judging starts every 30 minutes; results may arrive later. Counts and rejects apply to the reported period. The day average uses the confirmed numeric ratings received so far; it is not an official combined score. Older unconfirmed entries are excluded.";
function reviewQualityContext(snapshot){
  const q=reviewQualitySummary(snapshot);
  const day=reviewQualitySummary({qualityRatings:reviewDayQualityRows(snapshot)});
  return "Latest quality rating: "+(q.latest?q.latest.r.qualityRating:"Not confirmed")+" · Day average: "+(day.mean==null?"Not confirmed":reviewNumber(day.mean,2))+(q.warnings?" · Official warnings: "+q.warnings:"");
}
function reviewObservedEntry(e){return getConfirmedManualMarkersForEntry(e).length>0||Boolean(String(e.note||"").trim());}
function reviewIncidentRows(sheep,snapshot){
  const baseline=medianTiming(sheep.filter(e=>!reviewObservedEntry(e)).map(e=>getFiniteClockNumber(e.fullCycle)).filter(n=>n>0));
  if(!(baseline>0))return [];
  return sheep.flatMap((e,i)=>{
    const markers=getConfirmedManualMarkersForEntry(e),note=String(e.note||"").trim();
    const incident=markers.some(m=>!isRoutineActivity(m))||(note&&!/^drink$/i.test(note));
    const total=getFiniteClockNumber(e.fullCycle);
    if(!incident||!(total>baseline+.2))return [];
    const following=sheep.slice(i+1,i+6),clean=following.length===5&&following.every((r,j)=>!reviewObservedEntry(r)&&Number(r.number)===Number(e.number)+j+1&&getFiniteClockNumber(r.fullCycle)>0);
    const recovery=clean?reviewMean(following,"fullCycle"):null;
    return [{type:"Recorded incident",tone:"neutral",first:e.number,last:e.number,range:String(e.number),clock:formatReviewRunSnapshotEntryClock(snapshot,e,"end"),change:reviewNumber(total)+" s total",net:reviewNumber(total-baseline)+" s above typical sheep",text:[getManualMarkersDisplayLabel(markers),note,"Typical unmarked sheep (median): "+reviewNumber(baseline)+" s",recovery!=null?"Next five unmarked sheep averaged "+reviewNumber(recovery)+" s":""].filter(Boolean).join(" | ")}];
  });
}
function reviewSustainedTrends(sheep,snapshot){
  const result=[];
  for(const [label,key] of [["Catch time","catchDuration"],["Shear time","shearDuration"],["Total time","fullCycle"]]){
    const best={good:null,bad:null};
    for(let i=5;i+5<=sheep.length;i++){
      const ten=sheep.slice(i-5,i+5),before=ten.slice(0,5),block=ten.slice(5);
      if(ten.some((e,j)=>reviewObservedEntry(e)||!(getFiniteClockNumber(e[key])>=0)||!Number.isFinite(getFiniteClockNumber(e.effectiveElapsedSeconds))||(j&&Number(e.number)!==Number(ten[j-1].number)+1)))continue;
      // Reject isolated spikes within either block, including unmarked ones.
      const isolated=rows=>{const vals=rows.map(e=>Number(e[key])),med=medianTiming(vals),mad=medianTiming(vals.map(v=>Math.abs(v-med)));return vals.some(v=>Math.abs(v-med)>Math.max(2,3*mad));};
      if(isolated(before)||isolated(block))continue;
      const base=reviewMean(before,key),mean=reviewMean(block,key),delta=mean-base;
      if(!Number.isFinite(delta)||Math.abs(delta)<.2)continue;
      const tone=delta<0?"good":"bad",direction=delta<0?-1:1;
      if(block.filter(e=>direction*(Number(e[key])-base)>=.2).length<4)continue;
      if(best[tone]&&Math.abs(best[tone].delta)>=Math.abs(delta))continue;
      const first=block[0],last=block.at(-1);
      const notes=block.map(e=>[getManualMarkersDisplayLabel(getConfirmedManualMarkersForEntry(e)),e.note].filter(Boolean).join(" / ")).map((n,j)=>n?"#"+block[j].number+": "+n:"").filter(Boolean);
      best[tone]={type:label+" "+(tone==="good"?"improvement":"slowdown"),tone,delta,first:first.number,last:last.number,range:first.number+" to "+last.number,clock:formatReviewRunSnapshotEntryClock(snapshot,first,"start")+" to "+formatReviewRunSnapshotEntryClock(snapshot,last,"end"),change:reviewChange(base,mean).label+" / sheep",comparison:reviewNumber(base)+" s to "+reviewNumber(mean)+" s",net:reviewNumber(Math.abs(delta)*5)+" s "+(tone==="good"?"gained":"lost"),text:"Five consecutive sheep compared with the previous five (average "+reviewNumber(base)+" s). "+(notes.length?"Recorded observations: "+notes.join("; "):"No recorded observations.")};
    }
    result.push(...Object.values(best).filter(Boolean));
  }
  return result;
}
function reviewRunModel(snapshot) {
  const sheep = Array.isArray(snapshot.sheep) ? snapshot.sheep : [];
  const storedElapsed = getFiniteClockNumber(snapshot.effectiveElapsedSeconds);
  const elapsed=Number.isFinite(storedElapsed)?storedElapsed:getReviewRunCompletedDurationSeconds(snapshot);
  const scheduled = getFiniteClockNumber(snapshot.runLengthSeconds);
  // Legacy late-finish saves may report elapsed past the bell.
  const duration = elapsed >= 0 ? Math.min(elapsed, scheduled > 0 ? scheduled : 86400, 86400) : 0;
  const required = reviewRequired(snapshot);
  const stamped = sheep.filter(e=>Number.isFinite(e.effectiveElapsedSeconds) && e.effectiveElapsedSeconds > 0);
  const missing = sheep.length-stamped.length;
  const intervals = [];
  for(let start=0;start<duration;start+=900) {
    const end=Math.min(start+900,duration);
    const rows=stamped.filter(e=>e.effectiveElapsedSeconds>start && (e.effectiveElapsedSeconds<=end || end===duration));
    intervals.push({label:"Q"+(intervals.length+1),range:formatCountdown(start)+" to "+formatCountdown(end),start,end,count:rows.length,
      progress:reviewQuarterProgress(sheep,start,end),target:required>0?(end-start)/required:null,catch:reviewMean(rows,"catchDuration"),shear:reviewMean(rows,"shearDuration"),cycle:reviewMean(rows,"fullCycle")});
  }
  const storedNotes=snapshot.display?.reviewRows||[];
  const usedNotes=new Set(),clock=getFiniteClockNumber(snapshot.runStartDayClockSeconds);
  for(const q of intervals){
    if(!Number.isFinite(clock))continue;
    const minutes=Math.floor(((clock+q.start)%86400+86400)%86400/60);
    const label=String(Math.floor(minutes/60)).padStart(2,"0")+":"+String(minutes%60).padStart(2,"0");
    const index=storedNotes.findIndex((r,i)=>!usedNotes.has(i)&&String(r[0]).startsWith(label));
    if(index>=0){q.savedStatus=storedNotes[index][4];usedNotes.add(index);}
  }
  const firstProgress=duration>0?reviewQuarterProgress(sheep,0,duration/2):null,secondProgress=duration>0?reviewQuarterProgress(sheep,duration/2,duration):null;
  const first=duration>0?stamped.filter(e=>e.effectiveElapsedSeconds<=duration/2):[], second=duration>0?stamped.filter(e=>e.effectiveElapsedSeconds>duration/2):[];
  const metrics=[["Average Catch Time","catchDuration"],["Average Shear Time","shearDuration"],["Average Total Time Per Sheep","fullCycle"]].map(([label,key])=>{
    const a=reviewMean(first,key),b=reviewMean(second,key);
    return {label,mean:reviewMean(sheep,key),first:a,second:b,tone:reviewChange(a,b).tone,delta:reviewChange(a,b).delta};
  });
  const fullQuarters=intervals.filter(q=>q.end-q.start===900);
  const completeProgress=fullQuarters.length && fullQuarters.every(q=>q.progress!=null);
  const best=completeProgress?Math.max(...fullQuarters.map(q=>q.progress)):null;
  const worst=completeProgress?Math.min(...fullQuarters.map(q=>q.progress)):null;
  const penEvents=(Array.isArray(snapshot.penFillEvents)?snapshot.penFillEvents:[]).filter(e=>e && !e.undone && !e.undoneAt);
  const fills=penEvents.filter(e=>isPenFillAmountEvent(e) && e.source!==PEN_FILL_EVENT_SOURCE.ASSUMED_FULL && getFiniteClockNumber(e.actualFillAmount)>0)
    .slice().sort((a,b)=>getPenFillAnalysisEventSheepNumber(a)-getPenFillAnalysisEventSheepNumber(b));
  // Read-only paired samples using the existing confounder and catch sample helpers.
  // No inferred pen fullness, assumed fills, or modifications to the live planner.
  const boundary=fills.map(e=>getFiniteClockNumber(e.physicalSheepTakenFromPen??e.sheepNumber));
  const cleanMap=new Map(sheep.filter(e=>Number.isFinite(e.number)&&Number.isFinite(e.catchDuration)&&e.catchDuration>=0).map(e=>[
    e.number,{...getSheepEntryAnalysisTiming(e),manualMarkerConfounders:getManualMarkerConfoundersForSheepEntry(e)}
  ]));
  const comparisons=fills.map((event,index)=>{
    const current=boundary[index];
    if(!Number.isFinite(current)||boundary.filter(n=>n===current).length!==1)return null;
    return buildRefillCatchComparison(event,cleanMap,{previousRefillSheepNumber:index>0?boundary[index-1]:NaN,
      nextRefillSheepNumber:index<boundary.length-1?boundary[index+1]:NaN});
  }).filter(Boolean);
  const paired=comparisons.filter(c=>c.before?.last2?.sampleSize>=2 && c.after?.first2?.sampleSize>=2 &&
    Number.isFinite(c.primaryBeforeAverageCatchDuration) && Number.isFinite(c.primaryAfterAverageCatchDuration));
  const fillsChart={title:"Sheep added per confirmed refill",unit:"sheep",series:[{label:"Added",color:"charcoal"}],rows:fills.map((e,i)=>({label:String(i+1),values:[getFiniteClockNumber(e.actualFillAmount)]}))};
  const catchChart={digits:2,pairedColors:true,title:"Catch before and after refill",unit:"s",series:[{label:"Before",color:"slate"},{label:"After",color:"burgundy"}],
    rows:fills.map((e,i)=>{const match=paired.find(c=>c.refillEventId?c.refillEventId===e.id:c.refillSheepNumber===boundary[i]);return {label:String(i+1),values:[match?.primaryBeforeAverageCatchDuration??null,match?.primaryAfterAverageCatchDuration??null]};})};
  const averageBefore=reviewMean(paired,"primaryBeforeAverageCatchDuration"),averageAfter=reviewMean(paired,"primaryAfterAverageCatchDuration");
  const quarterChart={kind:"targetBars",title:"15-Minute Results",unit:"sheep",digits:3,series:[{label:"Sheep (incl. part)",color:"charcoal"},{label:"Required",color:"amber"}],
    rows:intervals.map(q=>({label:q.label,values:[q.progress,q.target],tone:q.progress==null||q.target==null?"neutral":q.progress>=q.target?"good":"bad"}))};
  const paceChart=reviewPaceChart(snapshot,required,duration);
  const paceStats=reviewPaceStats(paceChart.rows,required);
  const differenceChart={kind:"difference",title:"Difference from required pace",unit:"sheep",digits:3,series:[{label:"Difference",color:"charcoal"}],rows:quarterChart.rows.map(r=>({label:r.label,values:[Number.isFinite(r.values[0])&&Number.isFinite(r.values[1])?r.values[0]-r.values[1]:null],tone:r.tone}))};
  let cumulative=0,known=true;
  const cumulativeChart={...differenceChart,title:"Cumulative difference from target",rows:differenceChart.rows.map(r=>{
    known=known&&Number.isFinite(r.values[0]);if(known)cumulative+=r.values[0];
    return {...r,values:[known?cumulative:null],tone:!known?"neutral":cumulative>=0?"good":"bad"};
  })};
  const refillSpacing=reviewSpacing(fills,e=>{const explicit=getFiniteClockNumber(e.effectiveElapsedSeconds);return Number.isFinite(explicit)?explicit:findReviewRunRefillEventSheep(snapshot,e)?.effectiveElapsedSeconds;});
  const refillSheepSpacing=reviewSpacing(fills,e=>getPenFillAnalysisEventSheepNumber(e));
  const refillIntervalChart={title:"Time between refills",unit:"minutes",digits:2,series:[{label:"Interval",color:"charcoal"}],rows:fills.slice(1).map((e,i)=>({label:String(i+2),values:[refillSpacing.gaps.has(e)?refillSpacing.gaps.get(e)/60:null]}))};
  const trends=reviewSustainedTrends(sheep,snapshot);
  const inferred=scheduled>0&&required>0?scheduled/required:null;
  // Only legacy rounded display seconds can introduce a tiny error around a whole sheep.
  const explicitCycle=getFiniteClockNumber(snapshot.reviewTarget?.cycle??snapshot.target?.requiredCycle);
  const target=inferred!=null&&!(explicitCycle>0)&&Math.abs(inferred-Math.round(inferred))<.005?Math.round(inferred):inferred;
  const totalAdded=fills.reduce((sum,e)=>sum+Number(e.actualFillAmount),0);
  return {sheep,duration,scheduled,required,target,missing,intervals,hasSavedStatus:usedNotes.size>0,unmatchedNotes:storedNotes.filter((_,i)=>!usedNotes.has(i)),metrics,firstCount:first.length,secondCount:second.length,
    firstProgress,secondProgress,best,worst,bestLabels:fullQuarters.filter(q=>best!=null&&q.progress===best).map(q=>q.label).join(", "),worstLabels:fullQuarters.filter(q=>worst!=null&&q.progress===worst).map(q=>q.label).join(", "),
    activities:reviewActivityModel(snapshot),fills,penEvents,totalAdded,averageBefore,averageAfter,paired:paired.length,quarterChart,differenceChart,cumulativeChart,refillSpacing,refillSheepSpacing,refillIntervalChart,trends,incidents:reviewIncidentRows(sheep,snapshot),paceChart,paceStats,extremes:reviewExtremes(snapshot),fillsChart,catchChart};
}
function reviewElement(tag, cls, content) {
  const el=document.createElement(tag); if(cls)el.className=cls;
  if(content!==undefined)el.textContent=String(content); return el;
}
function appendReviewMetrics(parent, values) {
  const grid=reviewElement("div","review-metrics");
  for (const metric of values) {
    const card=reviewElement(metric.action?"button":"div","review-metric "+(metric.tone||"neutral"));
    if(metric.action){card.type="button";card.addEventListener("click",metric.action);}
    const value=reviewElement("strong","review-metric-value",metric.value),detail=reviewElement("span","review-metric-detail",metric.detail||"");
    if(metric.periodModel){
      const select=reviewElement("select","review-pace-period");select.setAttribute("aria-label","Average sheep period");
      for(const minutes of [60,30,15,5]){const option=reviewElement("option","",minutes===60?"Average sheep / hour":"Average sheep / "+minutes+" min");option.value=String(minutes);select.appendChild(option);}
      card.append(select,value,detail);
      select.addEventListener("change",()=>{const m=reviewAveragePace(metric.periodModel,Number(select.value));value.textContent=m.value;detail.textContent=m.detail;card.className="review-metric "+m.tone;});
    }else{
      card.append(reviewElement("span","review-metric-label",metric.label),value);
      if(metric.detail)card.appendChild(detail);
    }
    grid.appendChild(card);
  }
  parent.appendChild(grid);
}
function reviewAveragePace(model,minutes){
  const seconds=minutes*60,count=model.sheep.length;
  const value=model.duration>0?count*seconds/model.duration:null;
  const required=model.target!=null&&model.scheduled>0?model.target*seconds/model.scheduled:null;
  const delta=value!=null&&required!=null?value-required:null;
  return {label:minutes===60?"Average Sheep / Hour":"Average Sheep / "+minutes+" min",value:reviewNumber(value,2),tone:reviewTone(value,required,false),
    detail:required==null?"": "Required "+reviewNumber(required,2)+" · "+reviewSigned(delta,2)+" sheep"};
}
function reviewMetricCards(snapshot,model){
  const count=model.sheep.length,target=model.target,delta=target==null?null:count-target;
  const status=delta;
  return [
    {label:"Total Sheep Shorn",value:count,tone:reviewTone(count,target,false),detail:target==null?"": "Run target: "+reviewTargetLabel(target)},
    {label:"Rejects",value:reviewOfficial(snapshot,"rejected")},
    {label:"Official Count",value:reviewOfficial(snapshot,"accepted")},
    reviewQualityCard(snapshot),
    {label:"Run Target Status",value:reviewSigned(status,Number.isInteger(status)?0:3),tone:status==null?"neutral":status>=0?"good":"bad",detail:status==null?"": "Timed sheep "+(status===0?"on target":status>0?"ahead of target":"behind target")},
    reviewAveragePace(model,60)
  ];
}
function appendReviewOverview(parent,snapshot,model){
  const cards=reviewMetricCards(snapshot,model);
  cards.at(-1).periodModel=model;
  appendReviewMetrics(parent,cards);
}
function appendReviewPace(parent,chart,onSelection=()=>{},viewLog=()=>{}){
  if(!chart.rows.length){parent.appendChild(reviewElement("p","","No recorded sheep pace."));return;}
  const controls=reviewElement("div","review-pace-controls");
  const mode=reviewElement("select","review-panel-size");mode.setAttribute("aria-label","Run pace view");
  for(const [value,label] of [["full","Full run"],["15","Last 15 minutes"],["30","Last 30 minutes"],["custom","Custom period"],["compare","Compare periods"]]){
    const option=reviewElement("option","",label);option.value=value;mode.appendChild(option);
  }
  const range=reviewElement("div","review-pace-range");
  const fields=[],wraps=[];
  for(const label of ["From (min)","To (min)","Compare from (min)","Compare to (min)"]){
    const wrap=reviewElement("label","",label), input=reviewElement("input","");input.type="number";input.min="0";input.step=".01";input.value=label.includes("To")||label.includes("to")?String(Math.ceil(chart.end/60)):"0";
    wrap.appendChild(input);range.appendChild(wrap);fields.push(input);wraps.push(wrap);
  }
  const apply=reviewElement("button","review-panel-size","Apply");apply.type="button";range.appendChild(apply);range.hidden=true;
  const activities=reviewElement("label","");const toggle=reviewElement("input","");toggle.type="checkbox";toggle.checked=true;activities.append(toggle,reviewElement("span","","Show event markers"));
  function check(label,checked){const wrap=reviewElement("label",""),input=reviewElement("input","");input.type="checkbox";input.checked=checked;wrap.append(input,reviewElement("span","",label));controls.appendChild(wrap);return input;}
  controls.append(mode,activities);
  const averageToggle=check("Run average",true),groupToggle=check("Faster / slower averages",false),quarterToggle=check("Quarter boundaries",true);
  const clear=reviewElement("button","review-panel-size","Clear selection");clear.type="button";clear.hidden=true;
  const log=reviewElement("button","review-panel-size","View selected sheep");log.type="button";log.hidden=true;
  controls.append(clear,log,range);parent.appendChild(controls);
  const canvas=reviewElement("canvas","review-pace-canvas");canvas.width=900;canvas.height=300;canvas.setAttribute("aria-label","Individual sheep pace with required time per sheep");
  const detail=reviewElement("div","review-pace-detail","Select a sheep on the graph.");
  const summary=reviewElement("div","review-pace-summary");
  const legend=reviewElement("div","review-chart-legend");
  for(const [label,color] of [...(chart.required>0?[["On / faster","good"],["Slower","bad"],["Required","amber"]]:[["Recorded time","charcoal"]]),["Event marker (ring)","slate"]]){const item=reviewElement("span","",label);item.dataset.color=color;legend.appendChild(item);}
  const markerLegend=reviewElement("div","review-marker-legend");
  for(const style of Object.values(RUN_PACE_MARKER_DOT_STYLES).sort((a,b)=>a.priority-b.priority)){
    const chip=reviewElement("span","review-marker-key");const dot=reviewElement("i",style.shape==="square"?"square":"");
    dot.style.background=style.color;dot.style.borderColor=style.borderColor||"#555";chip.append(dot,reviewElement("span","",style.label));markerLegend.appendChild(chip);
  }
  const streaks=reviewElement("div","review-pace-streaks");
  const fullStats=reviewPaceStats(chart.rows,chart.required);
  const selectionKey=reviewElement("p","review-selection-key","Shaded area: selected sheep or selected period");selectionKey.hidden=true;
  parent.append(legend,markerLegend,canvas,selectionKey,summary,streaks,detail);
  let hits=[],selection=null;
  const showDetail=r=>{detail.textContent="Sheep #"+r.label+" | "+r.clock+" | Catch "+r.catch+" s | Shear "+r.shear+" s | Total "+reviewNumber(r.values[0])+" s"+([r.markers,r.note].filter(Boolean).length?" | "+[r.markers,r.note].filter(Boolean).join(" / "):"");};
  function focusSelection(pick){
    const section=parent.closest?.(".review-run-section");
    if(section?.hidden){section.hidden=false;}
    if(section?.classList.contains("is-collapsed"))section.querySelector(".review-run-section-collapse")?.click();
    selection=pick;mode.value="full";redraw();onSelection(pick);
    section?.scrollIntoView?.({block:"start"});
    const selected=chart.rows.filter(r=>Number(r.label)>=pick.first&&Number(r.label)<=pick.last);
    if(selected.length===1)showDetail(selected[0]);
    else if(selected.length){
      const notes=selected.filter(r=>r.markers||r.note).map(r=>"#"+r.label+": "+[r.markers,r.note].filter(Boolean).join(" / "));
      detail.textContent="Sheep "+pick.first+" to "+pick.last+" | "+selected[0].startClock+" to "+selected.at(-1).clock+(notes.length?" | "+notes.join(" · "):" | No recorded markers or notes");
    }else detail.textContent="No plotted timing for this selection.";
  }
  function redraw(){
    markerLegend.hidden=!toggle.checked;clear.hidden=log.hidden=selectionKey.hidden=!selection;
    range.hidden=!["custom","compare"].includes(mode.value);
    wraps.slice(2).forEach(wrap=>wrap.hidden=mode.value!=="compare");
    const ctx=canvas.getContext("2d");if(!ctx)return;
    const rect=canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const width=canvas.clientWidth,height=canvas.clientHeight;
    const dpr=window.devicePixelRatio||1;
    const pixelWidth=Math.round(rect.width*dpr),pixelHeight=Math.round(rect.height*dpr);
    if(canvas.width!==pixelWidth||canvas.height!==pixelHeight){canvas.width=pixelWidth;canvas.height=pixelHeight;}
    ctx.setTransform(pixelWidth/width,0,0,pixelHeight/height,0,0);
    const left=48,right=Math.min(145,Math.floor(width*.28)),top=18,bottom=32,w=width-left-right,h=height-top-bottom;
    canvas.reviewPlotSize={width,height};
    const start=mode.value==="custom"||mode.value==="compare"?Number(fields[0].value)*60:mode.value==="full"?0:Math.max(0,chart.end-Number(mode.value)*60);
    const end=mode.value==="custom"||mode.value==="compare"?Math.min(chart.end,Number(fields[1].value)*60):chart.end;
    ctx.clearRect(0,0,width,height);hits=[];
    if(!(end>start)){summary.textContent="Choose a valid time range.";return;}
    const rows=chart.rows.filter(r=>r.elapsed>=start&&r.elapsed<=end);
    const otherStart=Number(fields[2].value)*60,otherEnd=Number(fields[3].value)*60;
    const other=mode.value==="compare"&&otherEnd>otherStart?chart.rows.filter(r=>r.elapsed>=otherStart&&r.elapsed<=otherEnd):[];
    const yDomain=getRunPaceGraphYDomain([...rows,...other].map(r=>({fullCycle:r.values[0]})),chart.required);
    const x=t=>left+(t-start)/(end-start)*w,y=v=>top+h-(v-yDomain.min)/(yDomain.max-yDomain.min)*h;
    const selected=selection?rows.filter(r=>Number(r.label)>=selection.first&&Number(r.label)<=selection.last):[];
    if(selected.length){const low=x(selected[0].elapsed),high=x(selected.at(-1).elapsed);ctx.fillStyle="#b49a7740";ctx.fillRect(Math.max(left,low-6),top,Math.min(left+w,high+6)-Math.max(left,low-6),h);}
    if(quarterToggle.checked){ctx.strokeStyle="#cbc4b9";ctx.lineWidth=.8;ctx.setLineDash([2,4]);for(let t=Math.ceil(start/900)*900;t<end;t+=900){if(t<=start)continue;ctx.beginPath();ctx.moveTo(x(t),top);ctx.lineTo(x(t),top+h);ctx.stroke();}ctx.setLineDash([]);}
    ctx.font="12px Segoe UI, Arial";ctx.lineWidth=1;ctx.textAlign="right";
    for(let i=0;i<=4;i++){const v=yDomain.min+(yDomain.max-yDomain.min)*i/4,py=y(v);ctx.strokeStyle="#e5e1dc";ctx.beginPath();ctx.moveTo(left,py);ctx.lineTo(left+w,py);ctx.stroke();ctx.fillStyle="#57534e";ctx.fillText(reviewNumber(v,1),left-6,py+4);}
    ctx.textAlign="center";
    const step=[60,120,300,600,900,1800,3600].find(n=>(end-start)/n<=Math.max(2,Math.floor(w/85)))||7200;
    for(let t=Math.ceil(start/step)*step;t<=end;t+=step)ctx.fillText(formatCountdown(t),x(t),height-8);
    const references=[];
    const refLine=(value,color,dashes,label)=>{
      if(!Number.isFinite(value)||value<yDomain.min||value>yDomain.max)return;
      ctx.strokeStyle=color;ctx.setLineDash(dashes);ctx.beginPath();ctx.moveTo(left,y(value));ctx.lineTo(left+w,y(value));ctx.stroke();ctx.setLineDash([]);
      references.push({value,color,label,at:y(value)});
    };
    refLine(chart.required,"#b45309",[5,4],"Required");
    if(averageToggle.checked)refLine(fullStats.mean,"#393532",[6,3],"Run average");
    if(groupToggle.checked){refLine(fullStats.goodMean,"#21865a",[2,4],"Faster avg");refLine(fullStats.badMean,"#be4444",[2,4],"Slower avg");}
    references.sort((a,b)=>a.at-b.at);let lastY=top-15;
    for(const r of references){r.labelY=Math.max(r.at,lastY+14);lastY=r.labelY;}
    if(lastY>top+h)for(const r of references)r.labelY-=lastY-top-h;
    for(const r of references){ctx.strokeStyle=r.color;ctx.beginPath();ctx.moveTo(left+w,r.at);ctx.lineTo(left+w+5,r.labelY);ctx.stroke();ctx.font="11px Segoe UI, Arial";ctx.textAlign="left";ctx.fillStyle=r.color;ctx.fillText((width<650?({"Required":"Req","Run average":"Run","Faster avg":"Fast","Slower avg":"Slow"}[r.label]||r.label):r.label)+" "+reviewNumber(r.value,3),left+w+7,r.labelY+3,Math.max(20,right-10));ctx.textAlign="center";}
    rows.forEach((r,i)=>{const px=x(r.elapsed),py=y(r.values[0]);const color=r.tone==="good"?"#21865a":r.tone==="bad"?"#be4444":"#78716c";
      if(i){ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(x(rows[i-1].elapsed),y(rows[i-1].values[0]));ctx.lineTo(px,py);ctx.stroke();}
      ctx.fillStyle=color;ctx.beginPath();ctx.arc(px,py,rows.length>100?2.5:4,0,Math.PI*2);ctx.fill();
      if(toggle.checked)for(const [j,style] of (r.markerStyles||[]).entries()){
        const radius=5+j*2;ctx.strokeStyle=style.borderColor||style.color;ctx.lineWidth=1.7;
        if(style.shape==="square")ctx.strokeRect(px-radius,py-radius,radius*2,radius*2);
        else{ctx.beginPath();ctx.arc(px,py,radius,0,Math.PI*2);ctx.stroke();}
        ctx.lineWidth=1;
      }
      hits.push({r,x:px,y:py});
    });
    if(other.length){
      const otherX=t=>left+(t-otherStart)/(otherEnd-otherStart)*w;ctx.strokeStyle="#783841";ctx.setLineDash([4,3]);
      other.forEach((r,i)=>{const px=otherX(r.elapsed),py=y(r.values[0]);if(i){ctx.beginPath();ctx.moveTo(otherX(other[i-1].elapsed),y(other[i-1].values[0]));ctx.lineTo(px,py);ctx.stroke();}ctx.fillStyle="#783841";ctx.beginPath();ctx.arc(px,py,3,0,Math.PI*2);ctx.fill();hits.push({r,x:px,y:py});});ctx.setLineDash([]);
    }
    const avg=rs=>reviewMean(rs.map(r=>({value:r.values[0]})),"value");
    const stats=reviewPaceStats(rows,chart.required),pct=n=>stats.count?(100*n/stats.count).toFixed(1)+"%":"N/A";
    summary.replaceChildren();
    summary.appendChild(reviewElement("p","",rows.length+" plotted sheep · Selected period average: "+reviewNumber(avg(rows))+" s"+(mode.value==="compare"?" | Second period (burgundy dashed, relative time): "+other.length+" sheep · "+reviewNumber(avg(other))+" s":"")));
    if(chart.required>0)appendReviewMetrics(summary,[
      {label:"On target / faster",value:stats.good+" sheep",tone:"good",detail:pct(stats.good)+" · Avg "+reviewNumber(stats.goodMean)+" s"},
      {label:"Slower than required",value:stats.bad+" sheep",tone:"bad",detail:pct(stats.bad)+" · Avg "+reviewNumber(stats.badMean)+" s"},
      {label:"Run average",value:reviewNumber(fullStats.mean)+" s",detail:averageToggle.checked?"Charcoal dashed line":"Run average reference hidden"},
      {label:"Required average",value:reviewNumber(chart.required)+" s",detail:"Amber dashed line"}
    ]);
    streaks.replaceChildren();
    if(chart.required>0)appendReviewMetrics(streaks,[["good","Longest faster stretch"],["bad","Longest slower stretch"]].map(([tone,label])=>{
      const st=stats.longest[tone],first=st?.rows[0],last=st?.rows.at(-1);
      return {label,value:st?st.rows.length+" consecutive sheep":"N/A",tone:st?tone:"neutral",
        detail:st?"#"+first.label+" to #"+last.label+" · "+first.startClock+" to "+last.clock+" · "+reviewNumber(Math.abs(st.net))+" s "+(tone==="good"?"gained":"lost")+" against required times":"",
        action:st?()=>focusSelection({first:Number(first.label),last:Number(last.label)}):null};
    }));
  }
  const reset=()=>{selection=null;detail.textContent="Select a sheep on the graph.";onSelection(null);redraw();};
  clear.addEventListener("click",reset);log.addEventListener("click",()=>{if(selection)viewLog(selection);});
  mode.addEventListener("change",reset);
  for(const input of [toggle,averageToggle,groupToggle,quarterToggle])input.addEventListener("change",redraw);
  apply.addEventListener("click",reset);
  canvas.addEventListener("click",e=>{const rect=canvas.getBoundingClientRect(),x=(e.clientX-rect.x)*(canvas.reviewPlotSize?.width||900)/rect.width,y=(e.clientY-rect.y)*(canvas.reviewPlotSize?.height||300)/rect.height;
    const nearest=hits.slice().sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
    if(nearest){selection={first:Number(nearest.r.label),last:Number(nearest.r.label)};if(mode.value==="compare")mode.value="full";onSelection(selection);redraw();showDetail(nearest.r);}
  });
  if(typeof ResizeObserver!=="undefined"){
    const observer=new ResizeObserver(()=>{if(!canvas.isConnected){observer.disconnect();return;}redraw();});
    observer.observe(canvas);
  }
  redraw();
  return focusSelection;
}
function reviewRunTimingRows(snapshot,model){
  return [
    ["Run start",formatReviewRunSnapshotDayClock(snapshot,"runStartDayClockDisplay","runStartDayClockSeconds","runStartTime")],
    ["Scheduled run end",formatReviewRunSnapshotDayClock(snapshot,"officialScheduledRunEndDayClockDisplay","officialScheduledRunEndDayClockSeconds","officialScheduledRunEndTime")],
    ["Last sheep completed",formatReviewRunSnapshotDayClock(snapshot,"actualLastSheepEndDayClockDisplay","actualLastSheepEndDayClockSeconds","actualLastSheepEndTime")],
    ["Working time",formatCountdown(model.duration)]
  ];
}
function appendReviewActivityPanel(parent,activities,model,edit=()=>{}){
  if(!activities.routine.length&&!activities.shared.length&&!activities.other.length){parent.appendChild(reviewElement("p","","No saved events."));return;}
  if(activities.routine.length)parent.appendChild(reviewElement("h5","review-subheading","Routine activities"));
  for(const group of activities.routine){
    const detail=reviewElement("details","review-detail");
    detail.appendChild(reviewElement("summary","",group.label+"  |  "+group.entries.length+(group.label==="Cutter Change"?" replacements (incl. full gear changes)":"")+"  |  Avg solo catch "+(group.average==null?"N/A":reviewNumber(group.average)+" s")+"  |  Avg interval "+reviewInterval(group.spacing.average)+"  |  Avg sheep between "+reviewNumber(group.sheepSpacing.average,1)+(group.planned?"  |  Planned "+reviewInterval(group.planned):"")));
    appendReviewRunDataTable(detail,REVIEW_EVENT_COLUMNS,group.entries.map(reviewEventRow));detail.appendChild(reviewElement("p","review-caption","* Interval between associated shear starts, not the time of the drink or gear change. "+group.spacing.count+" measured intervals."+(group.label==="Cutter Change"?" Includes a fresh cutter at each full gear change; solo catch average excludes those changes.":"")));parent.appendChild(detail);
  }
  if(activities.shared.length){
    const detail=reviewElement("details","review-detail");detail.appendChild(reviewElement("summary","","Combined routine activities"));
    appendReviewRunDataTable(detail,REVIEW_SHARED_SUMMARY_COLUMNS,reviewActivityRows(activities.shared));parent.appendChild(detail);
  }
  if(activities.other.length){
    const detail=reviewElement("details","review-detail");detail.open=true;
    detail.appendChild(reviewElement("summary","","Other events & notes ("+activities.other.length+")"));
    appendReviewOtherEvents(detail,activities,model,edit);parent.appendChild(detail);
  }
}
function appendReviewOtherEvents(parent,activities,model,edit){
  appendReviewRunDataTable(parent,REVIEW_OTHER_COLUMNS,activities.other.map(e=>reviewOtherRow(e,model)),"No other events or notes recorded.");
  if(activities.other.length){const button=reviewElement("button","review-panel-size","Review / reclassify saved markers");button.type="button";button.addEventListener("click",edit);parent.appendChild(button);}
  parent.appendChild(reviewElement("p","review-caption","Marker / note entered = official clock when saved. Sheep finish = associated sheep completion for older entries, not the exact event time."));
}
function appendReviewQuarterToggle(parent,model){
  const controls=reviewElement("div","review-quarter-controls"),select=reviewElement("select","review-panel-size");
  select.setAttribute("aria-label","15-minute chart view");
  for(const [k,label] of [["count","Sheep per quarter"],["difference","Difference from target"],["cumulative","Cumulative difference from target"]]){const o=reviewElement("option","",label);o.value=k;select.appendChild(o);}
  const chart=reviewElement("div","review-quarter-chart");
  const update=()=>{chart.replaceChildren();appendReviewChart(chart,select.value==="difference"?model.differenceChart:select.value==="cumulative"?model.cumulativeChart:model.quarterChart);};
  controls.appendChild(select);parent.append(controls,chart);select.addEventListener("change",update);update();
}
function reviewDifferenceScale(chart){
  const max=Math.max(.001,...chart.rows.map(r=>Math.abs(r.values[0]??0)));
  const base=10**Math.floor(Math.log10(max));return [1,2,5,10].map(n=>n*base).find(n=>n>=max*(1-1e-12))||10*base;
}
function appendReviewDifference(parent,chart){
  const figure=reviewElement("figure","review-chart review-difference");
  figure.appendChild(reviewElement("figcaption","",chart.title+" (sheep)"));
  const max=reviewDifferenceScale(chart);
  const axis=reviewElement("div","review-diff-row");const ticks=reviewElement("div","review-diff-axis");
  for(const v of [-max,-max/2,0,max/2,max])ticks.appendChild(reviewElement("span","",(v>0?"+":"")+Number(v.toPrecision(5))));
  axis.append(reviewElement("span","",""),ticks,reviewElement("span","","Sheep"));figure.appendChild(axis);
  for(const row of chart.rows){
    const v=row.values[0],line=reviewElement("div","review-diff-row"),plot=reviewElement("div","review-diff-plot");
    const bar=reviewElement("div","review-diff-bar "+(v<0?"bad":"good"));
    bar.style.width=Number.isFinite(v)?Math.abs(v)/max*50+"%":"0%";
    if(v<0)bar.style.right="50%";else bar.style.left="50%";
    plot.appendChild(bar);
    line.append(reviewElement("strong","",row.label),plot,reviewElement("strong","review-diff-value "+(v<0?"bad":v>0?"good":""),reviewSigned(v)));
    figure.appendChild(line);
  }
  figure.appendChild(reviewElement("p","review-caption","Each bar shows sheep above or below target. Zero = on target."));
  parent.appendChild(figure);
}
function appendReviewChart(parent, chart) {
  if(chart.kind==="difference"){appendReviewDifference(parent,chart);return;}
  if(chart.kind==="line"){appendReviewPace(parent,chart);return;}
  if(!chart.rows.length || !chart.rows.some(r=>chart.kind==="targetBars"?Number.isFinite(r.values[0]):r.values.some(Number.isFinite))) {
    parent.appendChild(reviewElement("p","review-caption","No measured data available.")); return;
  }
  const figure=reviewElement("figure","review-chart");
  figure.appendChild(reviewElement("figcaption","",chart.title+" ("+chart.unit+")"));
  const legend=reviewElement("div","review-chart-legend");
  const legendSeries=chart.kind==="targetBars"?[{label:"On / above target",color:"good"},{label:"Below target",color:"bad"},{label:"Required"+(chart.rows.every(r=>r.values[1]===chart.rows[0].values[1])&&Number.isFinite(chart.rows[0].values[1])?": "+reviewNumber(chart.rows[0].values[1]):""),color:"amber"},...(chart.rows.some(r=>r.tone==="neutral")?[{label:"No target",color:"charcoal"}]:[])]:chart.pairedColors?[{label:"Before",color:"slate"},{label:"After: faster",color:"good"},{label:"After: slower",color:"bad"},{label:"After: unchanged / unavailable",color:"charcoal"}]:chart.series;
  legendSeries.forEach(s=>{const label=reviewElement("span","",s.label);label.dataset.color=s.color;legend.appendChild(label);});
  figure.appendChild(legend);
  const max=Math.max(1,...chart.rows.flatMap(r=>r.values).filter(Number.isFinite))*1.12;
  const plot=reviewElement("div","review-chart-scroll");
  const valueDetail=reviewElement("div","review-caption review-chart-selection","");
  const columns=reviewElement("div","review-chart-columns");
  columns.style.minWidth=Math.max(260,chart.rows.length*(chart.kind==="targetBars"?65:chart.series.length>1?92:42))+"px";
  const scale=reviewElement("div","review-chart-scale");scale.append(reviewElement("span","",reviewNumber(max,1)),reviewElement("span","","0"));
  plot.append(scale,columns);
  for (const row of chart.rows) {
    const column=reviewElement("div","review-chart-column");
    const bars=reviewElement("div","review-chart-bar-group");
    row.values.forEach((v,i)=>{
      if(chart.kind==="targetBars"&&i===1){if(Number.isFinite(v)){const line=reviewElement("div","review-target-line");line.style.bottom=(v/max*100)+"%";line.title="Required: "+reviewNumber(v);bars.appendChild(line);}return;}
      const bar=reviewElement("div","review-chart-bar "+(chart.pairedColors&&i===1?(reviewChange(row.values[0],v).tone):i===0&&row.tone?row.tone:chart.series[i].color));
      const val=Number.isFinite(v)?reviewNumber(v,chart.digits??(chart.unit==="sheep"&&Number.isInteger(v)?0:3)):"N/A";
      bar.style.height=Number.isFinite(v)?Math.max(v/max*100,0)+"%":"0%";
      bar.title=chart.series[i].label+": "+(Number.isFinite(v)?reviewNumber(v,chart.unit==="sheep"&&Number.isInteger(v)?0:3):"N/A")+" "+chart.unit;
      bar.appendChild(reviewElement("span","review-chart-value",val));
      if(chart.series.length>1&&chart.kind!=="targetBars"){
        bar.setAttribute("role","button");bar.setAttribute("tabindex","0");bar.setAttribute("aria-label",row.label+" "+bar.title);
        const select=()=>{valueDetail.textContent="Refill "+row.label+" · "+bar.title;};
        bar.addEventListener("click",select);bar.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select();}});
      }
      bars.appendChild(bar);
    });
    column.append(bars,reviewElement("span","review-chart-label",row.label));columns.appendChild(column);
  }
  figure.append(plot,valueDetail);parent.appendChild(figure);
}
function reviewAlert(raw){
  const text=Array.isArray(raw)?raw.join(" "):String(raw);
  const type=text.match(/^(Catch time|Shear time|Total time|Kick style)/i)?.[0]||"Performance alert";
  const match=text.match(/Sheep\s*#?\s*(\d+)\s*(?:to|[-–])\s*#?\s*(\d+)/i);
  const range=match?match[1]+" to "+match[2]:"";
  const clock=text.match(/(\d{1,2}:\d{2}:\d{2}(?:\s*[AP]M)?)\s*(?:to|[-–])\s*(\d{1,2}:\d{2}:\d{2}(?:\s*[AP]M)?)/i);
  const change=text.match(/([\d.]+)s?\s+(faster|slower)\s+per sheep/i);
  const net=text.match(/(gained|lost) about ([\d.]+) seconds/i);
  const steady=/stayed close|no sustained shift|mixed timings/i.test(text)&&!change;
  return {text,type,range,first:match?Number(match[1]):null,last:match?Number(match[2]):null,clock:clock?clock[1]+" to "+clock[2]:"",change:change?change[1]+" s "+change[2]+" / sheep":steady?"No sustained change":"",tone:change&&!/mixed timings|no sustained shift/i.test(text)?change[2].toLowerCase()==="faster"?"good":"bad":"neutral",net:net?net[2]+" s "+net[1]:steady&&/0\.000 seconds net/i.test(text)?"0.000 s":""};
}
function appendReviewAlerts(parent,rows,focusPace=()=>{}){
  if(!rows.length){parent.appendChild(reviewElement("p","review-caption","No saved alerts."));return;}
  for(const raw of rows){
    const a=raw?.type?raw:reviewAlert(raw),card=reviewElement("details","review-alert "+a.tone),summary=reviewElement("summary","");
    summary.append(reviewElement("strong","",a.type),reviewElement("span","review-alert-change",a.change||"View observation"));
    if(a.range||a.net)summary.appendChild(reviewElement("small","",[a.range?"Sheep "+a.range:"",a.clock,a.comparison,a.net].filter(Boolean).join(" · ")));
    card.append(summary,reviewElement("p","",a.text));
    if(a.first!=null){const button=reviewElement("button","review-panel-size","Highlight on pace graph");button.type="button";button.addEventListener("click",()=>focusPace({first:a.first,last:a.last}));card.appendChild(button);}
    parent.appendChild(card);
  }
}
function appendReviewComparison(parent, model, focusPace=()=>{}) {
  const metrics=model.metrics.map((m,i)=>({label:m.label,value:Number.isFinite(m.mean)?reviewNumber(m.mean)+" s":"N/A",
    tone:i===2?reviewTone(m.mean,model.required):"neutral",
    detail:i===2&&model.required>0?"Required "+reviewNumber(model.required)+" s · "+reviewChange(model.required,m.mean).label:""}));
  appendReviewMetrics(parent,metrics);
  appendReviewMetrics(parent,[[model.extremes.fast,"Quickest sheep","good"],[model.extremes.slow,"Slowest sheep","bad"]].map(([e,label,tone])=>({label,value:e?reviewNumber(e.total)+" s":"N/A",tone:e?tone:"neutral",detail:e?"#"+e.number+" · "+e.clock+" · Catch "+reviewNumber(e.catch)+" s / Shear "+reviewNumber(e.shear)+" s"+([e.markers,e.note].filter(Boolean).length?" · "+[e.markers,e.note].filter(Boolean).join(" / "):""):"",action:e?()=>focusPace({first:e.number,last:e.number}):null})));
  const table=model.metrics.map(m=>[m.label,Number.isFinite(m.first)?reviewNumber(m.first)+" s":"N/A",Number.isFinite(m.second)?reviewNumber(m.second)+" s":"N/A",{text:model.missing?"Incomplete elapsed stamps":reviewChange(m.first,m.second).label,
    className:model.missing?"":m.tone==="good"?"review-run-good":m.tone==="bad"?"review-run-bad":""}]);
  appendReviewRunDataTable(parent,["Measurement","First half","Second half","Difference"],table);

}
function appendReviewPen(parent, model) {
  appendReviewMetrics(parent,[{label:"Confirmed refills",value:model.fills.length},{label:"Total sheep added",value:model.totalAdded},
    {label:"Average refill amount",value:model.fills.length?reviewNumber(model.totalAdded/model.fills.length,2):"N/A"},{label:"Average time between refills",value:reviewInterval(model.refillSpacing.average)}]);
  appendReviewMetrics(parent,[{label:"Shortest refill interval",value:reviewInterval(model.refillSpacing.min)},{label:"Longest refill interval",value:reviewInterval(model.refillSpacing.max)},{label:"Average sheep between refills",value:reviewNumber(model.refillSheepSpacing.average,1)}]);
  const charts=reviewElement("details","review-detail");charts.open=true;charts.appendChild(reviewElement("summary","","View refill graphs"));appendReviewChart(charts,model.fillsChart);
  const change=reviewChange(model.averageBefore,model.averageAfter);
  appendReviewMetrics(parent,[{label:"Average catch time before refill",value:Number.isFinite(model.averageBefore)?reviewNumber(model.averageBefore)+" s":"N/A"},{label:"Average catch time after refill",value:Number.isFinite(model.averageAfter)?reviewNumber(model.averageAfter)+" s":"N/A"},
    {label:"Catch time difference",value:change.label,tone:change.tone,detail:model.paired+" paired refills"}]);
  appendReviewChart(charts,model.catchChart);appendReviewChart(charts,model.refillIntervalChart);parent.appendChild(charts);
}

function reviewPanelConfig(title) { return reviewRead(REVIEW_LAYOUT_KEY).panels?.[title] || {}; }
function saveReviewPanelConfig(title,patch) {
  const state=reviewRead(REVIEW_LAYOUT_KEY);state.panels={...state.panels,[title]:{...state.panels?.[title],...patch}};reviewWrite(REVIEW_LAYOUT_KEY,state);
}
function persistReviewOrder(grid) {
  const state=reviewRead(REVIEW_LAYOUT_KEY);
  state.order=Array.from(grid.querySelectorAll(":scope > .review-run-section"),s=>s.dataset.panelTitle);
  reviewWrite(REVIEW_LAYOUT_KEY,state);
}
function applyReviewOrder(grid) {
  const order=reviewRead(REVIEW_LAYOUT_KEY).order;
  if(!Array.isArray(order))return;
  const byName=new Map(Array.from(grid.querySelectorAll(":scope > .review-run-section"),s=>[s.dataset.panelTitle,s]));
  for(const key of order) {const panel=byName.get(key);if(panel){grid.appendChild(panel);byName.delete(key);}}
  for(const panel of byName.values())grid.appendChild(panel);
}
function installReviewPanelSizing(section,actions,title,options) {
  const cfg=reviewPanelConfig(title);
  section.dataset.panelTitle=title;
  section.dataset.span=String([1,2,3].includes(cfg.span)?cfg.span:options.span||1);
  section.dataset.height=["compact","normal","tall"].includes(cfg.height)?cfg.height:"normal";
  const size=reviewElement("select","review-panel-size");size.setAttribute("aria-label",title+" panel width");
  for(const [value,label] of [[1,"1 column"],[2,"2 columns"],[3,"Full width"]]) {const opt=reviewElement("option","",label);opt.value=String(value);size.appendChild(opt);}
  size.value=section.dataset.span;
  size.addEventListener("change",()=>{section.dataset.span=size.value;saveReviewPanelConfig(title,{span:Number(size.value)});});
  const height=reviewElement("select","review-panel-size");height.setAttribute("aria-label",title+" detail height");
  for(const value of ["compact","normal","tall"]) {const opt=reviewElement("option","",value[0].toUpperCase()+value.slice(1));opt.value=value;height.appendChild(opt);}
  height.value=section.dataset.height;
  height.addEventListener("change",()=>{section.dataset.height=height.value;saveReviewPanelConfig(title,{height:height.value});});
  const settings=reviewElement("details","review-panel-menu");const settingsLabel=reviewElement("summary","","⚙");settingsLabel.title="Panel settings";settingsLabel.setAttribute("aria-label",title+" settings");const menu=reviewElement("div","review-panel-menu-content");menu.append(size,height);settings.append(settingsLabel,menu);
  actions.appendChild(settings);
  return typeof cfg.collapsed==="boolean"?cfg.collapsed:!!options.collapsedByDefault;
}

// Browser workspaces mimic desktop windows without opening another tab.
const reviewWindows = new Map();
function reviewViewport() {return {w:Math.max(320,window.innerWidth||1280),h:Math.max(240,window.innerHeight||800)};}
function clampReviewGeometry(rect, viewport=reviewViewport()) {
  const w=Math.min(viewport.w-16,Math.max(Math.min(440,viewport.w-16),Number(rect?.w)||viewport.w*.9));
  const h=Math.min(viewport.h-20,Math.max(Math.min(320,viewport.h-20),Number(rect?.h)||viewport.h*.86));
  return {w,h,x:Math.max(0,Math.min(viewport.w-w,Number.isFinite(rect?.x)?rect.x:(viewport.w-w)/2)),
    y:Math.max(0,Math.min(viewport.h-h,Number.isFinite(rect?.y)?rect.y:(viewport.h-h)/2))};
}
function reviewWindowState(id) {return reviewWindows.get(id);}
function saveReviewWindow(state) {
  const prefs=reviewRead(REVIEW_WINDOW_KEY);prefs[state.id]={rect:state.rect,max:state.max,zoom:state.zoom};reviewWrite(REVIEW_WINDOW_KEY,prefs);
}
function applyReviewWindow(state) {
  const rect=state.rect=clampReviewGeometry(state.rect);
  state.win.classList.toggle("review-maximized",state.max);
  if(state.max)Object.assign(state.win.style,{left:"8px",top:"8px",width:"calc(100% - 16px)",height:"calc(100% - 16px)"});
  else Object.assign(state.win.style,{left:rect.x+"px",top:rect.y+"px",width:rect.w+"px",height:rect.h+"px"});
  state.maxButton.textContent=state.max?"❐":"□";state.maxButton.title=state.max?"Restore window":"Maximise window";
  state.maxButton.setAttribute("aria-label",state.maxButton.title);
}
function setReviewMax(state,max=!state.max) {state.max=max;applyReviewWindow(state);saveReviewWindow(state);}
function leaveReviewFullscreen(state) {
  if(document.fullscreenElement===state.win && document.exitFullscreen) return document.exitFullscreen().catch(()=>{});
  return Promise.resolve();
}
function showReviewWindow(id,restore=false) {
  const state=reviewWindowState(id);if(!state)return;
  state.overlay.hidden=false;state.dock.hidden=true;state.minimized=false;applyReviewWindow(state);
  updateReviewWindowStatus();
  document.body.classList.toggle("review-window-visible",true);
  if(restore)state.win.focus?.();
}
function hideReviewWindow(id,minimize=false) {
  const state=reviewWindowState(id);if(!state)return;
  leaveReviewFullscreen(state);state.overlay.hidden=true;state.minimized=minimize;state.dock.hidden=!minimize;
  saveReviewWindow(state);
  document.body.classList.toggle("review-window-visible",[...reviewWindows.values()].some(s=>!s.overlay.hidden));
}
function clampReviewZoom(value){return Math.min(150,Math.max(60,Math.round((Number(value)||100)/5)*5));}
function bindReviewWindow(id) {
  const overlay=document.getElementById(id+"ModalOverlay");
  const win=overlay?.querySelector(".review-workspace");if(!win)return;
  const header=win.querySelector(".connection-help-modal-header");
  const dock=document.getElementById(id+"Restore");
  const maxButton=document.getElementById(id+"Max");
  const saved=reviewRead(REVIEW_WINDOW_KEY)[id]||{};
  const state={id,overlay,win,dock,maxButton,rect:clampReviewGeometry(saved.rect),max:saved.max!==false,minimized:false,zoom:clampReviewZoom(saved.zoom)};
  reviewWindows.set(id,state);
  const zoomControl=reviewElement("div","review-zoom");
  const minus=reviewElement("button","","−"), reset=reviewElement("button","","100%"), plus=reviewElement("button","","+");
  for(const [button,label] of [[minus,"Zoom out review"],[reset,"Reset review zoom"],[plus,"Zoom in review"]]){button.type="button";button.title=label;button.setAttribute("aria-label",label);}
  zoomControl.append(minus,reset,plus);state.zoomControl=zoomControl;
  function zoom(value){state.zoom=clampReviewZoom(value);win.style.setProperty("--review-zoom",String(state.zoom/100));reset.textContent=state.zoom+"%";minus.disabled=state.zoom<=60;plus.disabled=state.zoom>=150;saveReviewWindow(state);}
  minus.addEventListener("click",()=>zoom(state.zoom-5));plus.addEventListener("click",()=>zoom(state.zoom+5));reset.addEventListener("click",()=>zoom(100));zoom(state.zoom);
  maxButton.addEventListener("click",()=>setReviewMax(state));
  dock.addEventListener("click",()=>showReviewWindow(id,true));
  document.getElementById(id+"Min").addEventListener("click",()=>hideReviewWindow(id,true));
  const fs=document.getElementById(id+"Full");
  fs.addEventListener("click",async()=>{
    if(document.fullscreenElement===win){await leaveReviewFullscreen(state);return;}
    if(win.requestFullscreen)try {await win.requestFullscreen();return;} catch {}
    setReviewMax(state,true);
  });
  document.addEventListener("fullscreenchange",()=>{fs.textContent=document.fullscreenElement===win?"Exit full screen":"Full screen";});
  header.addEventListener("dblclick",e=>{if(!e.target.closest("button"))setReviewMax(state);});
  const drag=(event,edge)=>{
    if(event.button!==0 || state.max || document.fullscreenElement===win || (!edge&&event.target.closest("button")))return;
    event.preventDefault();
    const handle=event.currentTarget;handle.setPointerCapture?.(event.pointerId);
    const start={...state.rect},x=event.clientX,y=event.clientY;
    const move=e=>{
      if(e.pointerId!==event.pointerId)return;
      const dx=e.clientX-x,dy=e.clientY-y,view=reviewViewport();
      const next={...start};
      if(!edge){next.x+=dx;next.y+=dy;}
      else {
        if(edge.includes("e"))next.w=Math.min(view.w-start.x,start.w+dx);
        if(edge.includes("s"))next.h=Math.min(view.h-start.y,start.h+dy);
        if(edge.includes("w")){const left=Math.max(0,Math.min(start.x+dx,start.x+start.w-Math.min(440,view.w-16)));next.x=left;next.w=start.w+start.x-left;}
        if(edge.includes("n")){const top=Math.max(0,Math.min(start.y+dy,start.y+start.h-Math.min(320,view.h-20)));next.y=top;next.h=start.h+start.y-top;}
      }
      state.rect=clampReviewGeometry(next);applyReviewWindow(state);
    };
    const end=e=>{if(e.pointerId!==event.pointerId)return;handle.removeEventListener("pointermove",move);handle.removeEventListener("pointerup",end);handle.removeEventListener("pointercancel",end);saveReviewWindow(state);};
    handle.addEventListener("pointermove",move);handle.addEventListener("pointerup",end);handle.addEventListener("pointercancel",end);
  };
  header.addEventListener("pointerdown",e=>drag(e,""));
  for(const edge of ["n","s","e","w","ne","nw","se","sw"]){const handle=reviewElement("div","review-resize review-resize-"+edge);handle.addEventListener("pointerdown",e=>drag(e,edge));win.appendChild(handle);}
  window.addEventListener("resize",()=>{if(!overlay.hidden)applyReviewWindow(state);});
}
function updateReviewWindowStatus() {
  if(!reviewWindows.size)return;
  for(const state of reviewWindows.values()) {
    if(state.overlay.hidden)continue;
    const status=state.win.querySelector(".review-live-status");
    if(!status)continue;
    const info=isPreparedForNextRunBreak()&&!appState.dayComplete?getBreakDisplayDetails():null;
    const label=info?info.label+" · "+info.remaining+" "+info.warningText:appState.dayComplete?"Day complete":appState.runActive?"Live recording continues":"Recording inactive";
    if(status.textContent!==label)status.textContent=label;
  }
}
function resetReviewWindows() {
  for(const state of reviewWindows.values()){hideReviewWindow(state.id,false);state.snapshot=null;state.selectedIndex=null;}
  reviewComparisonCapture=null;reviewExportOptions=null;
}
function bindReviewUI() {
  bindReviewWindow("reviewRun");bindReviewWindow("runHistory");
  bindReviewExport();
}

// Shared report models. The worker receives only the selected data, never app state.
const REVIEW_REPORT_SECTIONS=[
  ["overview","Performance overview"],["timing","Performance Averages"],["quarters","15-Minute Results"],
  ["pace","Run pace graphs"],["pen","Pen refill summary"],["penDetail","Refill graphs & history"],["refereeing","Refereeing results"],
  ["markers","Events & activity summary"],["markerDetail","Individual activity history"],["comparison","Performance comparisons"],
  ["log","Individual sheep log"],["audit","Clock & Interruptions"]
];
const REVIEW_QUICK=["overview","timing","quarters"];
const REVIEW_SUMMARY=["overview","timing","quarters","pace","pen","refereeing","markers","comparison"];
let reviewComparisonCapture=null;
let reviewExportOptions=null;
function captureReviewComparison(periods, table) {
  // The displayed comparison remains the export source until the operator refreshes or changes its scope.
  reviewComparisonCapture=structuredClone({
    date:elements.sessionDate.value,event:getCurrentEventName()||"Unnamed event",
    heading:"Selected comparison at "+formatReviewRunDayClockSeconds(getCurrentDayClockSeconds()),
    columns:table.columns,rows:table.rows,
    chart:{title:"Average Sheep / Hour in selected periods",unit:"sheep/h",series:[{label:"Rate",color:"charcoal"}],
      rows:periods.map(p=>({label:"Run "+(p.run.index+1),values:[p.missing&&!p.full?null:p.rate]}))},
    scope:periods.map(p=>"Run "+(p.run.index+1)+(p.run.live?" (live at refresh)":"")+": "+formatCountdown(p.start)+" to "+formatCountdown(p.end)).join(" | ")
  });
}
function reviewReportRuns() {
  const saved=new Map(getCompletedRunsForHistory().map(s=>[s.runIndex,s]));
  return recordRuns().map(run=>{
    if(!run.live && saved.has(run.index))return {...saved.get(run.index),live:false};
    const target=run.index===appState.currentRunIndex?calculateTargetMetrics().requiredCycle:null;
    return {runIndex:run.index,runNumber:run.index+1,sheep:run.sheep,penFillEvents:run.fills,recordType:appState.recordType,
      sessionDate:elements.sessionDate.value,farm:getCurrentEventName(),runStartDayClockSeconds:run.start,
      actualLastSheepEndDayClockSeconds:run.sheep.at(-1)?.endDayClockSeconds,
      effectiveElapsedSeconds:run.duration,runLengthSeconds:getScheduleSeconds()[run.index]??run.duration,
      reviewMarkerSettings:run.index===appState.currentRunIndex?cloneSnapshotValue(appState.markerSettings,{}):null,
      reviewTarget:{cycle:target},tally:runTally(run.index,run.sheep.length),qualityRatings:receipts(run.index),
      timingNotes:(appState.timingNotes||[]).filter(n=>n.run===run.index+1),live:run.live};
  });
}
function buildReviewExport(type,selected,snapshot=null,comparison=reviewComparisonCapture) {
  const include=new Set(selected);
  const sections=[];
  const add=(key,title,columns,body,charts=[],description="")=>{
    if(include.has(key)&&(body.length||charts.length||key==="refereeing"))sections.push({title,columns,body,charts,description});
  };
  if(type==="comparison") {
    if(!comparison)throw Error("Open Compare runs and select or refresh a valid comparison first.");
    const {columns,rows,chart,scope,date,event,heading}=comparison;
    // Keep the exact selected/matched period and the whole-run referee context.
    const definitions=[
      ["overview","Comparison scope",r=>/Elapsed window|Timing context/.test(r[0])],
      ["comparison","Selected-period performance",r=>/Total Sheep Shorn|Average Sheep \/ Hour/.test(r[0])],
      ["timing","Timing averages and changes",r=>/ mean \(s\)| change$/.test(r[0])],
      ["markers","Activity and catch time",r=>/Markers/.test(r[0])],
      ["refereeing","Whole-run referee context",r=>/^Whole run/.test(r[0])]
    ];
    for(const [key,title,filter] of definitions)add(key,title,columns,rows.filter(filter),key==="comparison"?[chart]:[],key==="overview"?scope:key==="refereeing"?"Referee results cover the whole run; no judging-time boundary is assumed.":"");
    if(!sections.length)throw Error("Select a section available for comparison reports.");
    return {date,event,heading,title:"Run comparison",sections};
  }
  const runs=type==="run"?(snapshot?[snapshot]:[]):reviewReportRuns();
  if(!runs.length)throw Error("No run available to export.");
  const date=runs[0].sessionDate||elements.sessionDate.value,event=runs[0].farm||getCurrentEventName()||"Unnamed event";
  if(type==="day") {
    const baseline=recordDayReport();
    add("overview","Record day",baseline.sections[0].columns,baseline.sections[0].body);
    const compare=baseline.sections.find(s=>s.title==="Equal elapsed comparison");
    if(compare)add("comparison",compare.title,compare.columns,compare.body,[],"Whole-run referee context is separate from elapsed-period timing.");
  }
  for(const run of runs) {
    const m=reviewRunModel(run),prefix="Run "+(run.runIndex+1)+(run.live?" (in progress)":"");
    add("overview",prefix+" | Performance overview",["Measure","Result"],[
      ...reviewMetricCards(run,m).map(x=>[x.label,x.value+(x.detail?" ("+x.detail+")":"")]),
      ...[30,15,5].map(n=>reviewAveragePace(m,n)).map(x=>[x.label,x.value+(x.detail?" ("+x.detail+")":"")]),
      ...(!include.has("timing")?[["Average Total Time Per Sheep",reviewNumber(m.metrics[2].mean)+" s"]]:[]),
      ...reviewRunTimingRows(run,m).filter(([label])=>label!=="Average Sheep / Hour")
    ]);
    add("timing",prefix+" | Performance Averages",["Measurement","Average (s)","Required (s)"],m.metrics.map((x,i)=>[x.label,reviewNumber(x.mean),i===2?reviewNumber(m.required):"N/A"]));
    add("timing",prefix+" | Quickest and Slowest Sheep",["Result","Sheep #","Completed","Catch (s)","Shear (s)","Total (s)","Markers / notes"],[[m.extremes.fast,"Quickest"],[m.extremes.slow,"Slowest"]].filter(([e])=>e).map(([e,label])=>[label,e.number,e.clock,reviewNumber(e.catch),reviewNumber(e.shear),reviewNumber(e.total),[e.markers,e.note].filter(Boolean).join(" / ")]));
    add("comparison",prefix+" | First Half vs Second Half",["Measurement","First half (s)","Second half (s)","Difference"],m.metrics.map(x=>[x.label,reviewNumber(x.first),reviewNumber(x.second),m.missing?"N/A":reviewChange(x.first,x.second).label]),
      [],"Best quarter: "+reviewNumber(m.best)+" ("+(m.bestLabels||"N/A")+") | Lowest: "+reviewNumber(m.worst)+" ("+(m.worstLabels||"N/A")+")");
    add("quarters",prefix+" | 15-Minute Results",[...REVIEW_QUARTER_COLUMNS,...(m.hasSavedStatus?["Saved status"]:[])],reviewQuarterTable(m),[m.quarterChart,m.differenceChart,m.cumulativeChart],
      m.intervals.some(q=>q.progress==null)?"Fractional progress unavailable for this save.":"Sheep (incl. part) uses measured shearing time at each boundary; completed includes late finishers.");
    if(include.has("quarters")&&sections.at(-1)?.title===prefix+" | 15-Minute Results")sections.at(-1).cellTones=reviewQuarterTable(m,true).map(row=>row.map(cell=>typeof cell==="object"?cell.className.replace("review-run-",""):""));
    add("quarters",prefix+" | Unmatched saved interval notes",["Range","Saved status"],m.unmatchedNotes.map(r=>[r[0],r[4]]));
    const stats=m.paceStats;
    add("pace",prefix+" | Run Pace Graph",["Measure","Result"],[
      ["Recorded sheep",stats.count],["Run average (s)",reviewNumber(stats.mean)],["Required (s)",reviewNumber(m.required)],
      ...(m.required>0?[["On target / faster",stats.good+" sheep · Avg "+reviewNumber(stats.goodMean)+" s"],["Slower than required",stats.bad+" sheep · Avg "+reviewNumber(stats.badMean)+" s"],
      ...["good","bad"].map(tone=>{const st=stats.longest[tone];return [tone==="good"?"Longest faster stretch":"Longest slower stretch",st?st.rows.length+" sheep (#"+st.rows[0].label+" to #"+st.rows.at(-1).label+"), "+st.rows[0].startClock+" to "+st.rows.at(-1).clock+", "+reviewNumber(Math.abs(st.net))+" s "+(tone==="good"?"gained":"lost"):"N/A"];})]:[])
    ],[m.paceChart]);
    add("pace",prefix+" | Performance Trends",["Observation","Sheep / period","Change","Time gained / lost"],[...m.trends,...m.incidents,...(run.display?.trendFlagRows||[]).map(reviewAlert)].map(a=>[a.type,[a.range,a.clock].filter(Boolean).join(" / ")||"N/A",[a.change,a.comparison,a.type==="Recorded incident"?a.text:""].filter(Boolean).join(" | ")||a.text,a.net||"N/A"]));
    add("pen",prefix+" | Pen Refill Performance",["Measure","Result"],[
      ["Confirmed Refills",m.fills.length],["Total Sheep Added",m.totalAdded],["Average Refill Amount",m.fills.length?reviewNumber(m.totalAdded/m.fills.length,2):"N/A"],["Average time between refills",reviewInterval(m.refillSpacing.average)],["Shortest refill interval",reviewInterval(m.refillSpacing.min)],["Longest refill interval",reviewInterval(m.refillSpacing.max)],["Average sheep between refills",reviewNumber(m.refillSheepSpacing.average,1)],
      ["Average Catch Time Before Refill (s)",reviewNumber(m.averageBefore)],["Average Catch Time After Refill (s)",reviewNumber(m.averageAfter)],["Paired Refills",m.paired],
      ["Difference",reviewChange(m.averageBefore,m.averageAfter).label]
    ],[],"Confirmed fills; paired clean catches.");
    add("penDetail",prefix+" | Refill Graphs",[],[],[m.fillsChart,m.catchChart,m.refillIntervalChart]);
    add("penDetail",prefix+" | Refill and Correction Log",["Sheep #","Added","Official Time","Recorded as","Type","Since previous refill","Note"],reviewRefillRows(run,m));
    add("refereeing",prefix+" | Refereeing Results",REVIEW_QUALITY_COLUMNS,reviewQualityRows(run),[],reviewQualityContext(run)+" "+REVIEW_QUALITY_EXPLANATION);
    add("markers",prefix+" | Markers & Events: Drink, Cutter & Comb",REVIEW_ACTIVITY_SUMMARY_COLUMNS,reviewActivityRows(m.activities.routine),[],"Solo catch averages exclude combined activities. Cutter count includes fresh cutters at full gear changes. Explicit Drink notes on gear changes are counted once. Intervals use associated shear starts; planned intervals are captured settings where available.");
    for(const group of m.activities.routine)add("markerDetail",prefix+" | "+group.label,REVIEW_EVENT_COLUMNS,group.entries.map(reviewEventRow));
    add("markers",prefix+" | Combined markers",REVIEW_SHARED_SUMMARY_COLUMNS,reviewActivityRows(m.activities.shared));
    add("markers",prefix+" | Other Events & Notes",REVIEW_OTHER_COLUMNS,m.activities.other.map(e=>reviewOtherRow(e)),[],"Marker / note entered is save time. Sheep finish is the associated completion, not exact event time.");
    if(include.has("markers")&&sections.at(-1)?.title===prefix+" | Other Events & Notes")sections.at(-1).cellTones=m.activities.other.map(e=>reviewOtherRow(e,m).map(c=>typeof c==="object"?c.className.replace("review-run-",""):""));
    add("log",prefix+" | Individual sheep log",["Sheep","Start","Finish","Catch (s)","Shear (s)","Total (s)","Markers / notes"],m.sheep.map(e=>[
      e.number,formatReviewRunSnapshotEntryClock(run,e,"start"),formatReviewRunSnapshotEntryClock(run,e,"end"),reviewNumber(e.catchDuration),reviewNumber(e.shearDuration),reviewNumber(e.fullCycle),
      [getManualMarkersDisplayLabel(getConfirmedManualMarkersForEntry(e)),e.note].filter(Boolean).join(" / ")]));
    if(include.has("log")&&sections.at(-1)?.title===prefix+" | Individual sheep log")sections.at(-1).cellTones=m.sheep.map(e=>["","","",reviewTone(getFiniteClockNumber(e.catchDuration),m.metrics[0].mean),reviewTone(getFiniteClockNumber(e.shearDuration),m.metrics[1].mean),reviewTone(getFiniteClockNumber(e.fullCycle),m.required),""]);
    add("audit",prefix+" | Clock & Interruptions",["Official clock","Observation"],(run.timingNotes||[]).map(n=>[formatReviewRunDayClockSeconds(n.clock),n.message]));
  }
  if(!sections.length)throw Error("Select at least one report section.");
  return {date,event,heading:type==="day"?"Complete day to date":runs[0].live?"Run in progress":"Completed run",
    title:type==="day"?"Record day performance":"Run "+(runs[0].runIndex+1)+" performance",sections};
}
function availableReviewSections(type) {
  return type==="comparison"?REVIEW_REPORT_SECTIONS.filter(([key])=>["overview","comparison","timing","refereeing","markers"].includes(key)):REVIEW_REPORT_SECTIONS;
}
function reviewExportSelection() {return Array.from(document.getElementById("reviewExportSections").querySelectorAll("input:checked"),e=>e.value);}
function renderReviewExportOptions() {
  const type=document.getElementById("reviewExportType").value;
  const field=document.getElementById("reviewExportSections");
  const available=availableReviewSections(type),saved=reviewRead(REVIEW_REPORT_KEY)[type];
  const selected=Array.isArray(saved)?saved:REVIEW_SUMMARY;
  field.replaceChildren(reviewElement("legend","","Include in report"));
  for(const [key,label] of available){const wrap=reviewElement("label","","");const check=reviewElement("input");check.type="checkbox";check.value=key;check.checked=selected.includes(key);wrap.append(check,reviewElement("span","",label));field.appendChild(wrap);}
  document.getElementById("reviewExportRunLabel").hidden=type!=="run";
  document.getElementById("reviewExportContext").textContent=type==="comparison"?(reviewComparisonCapture?.scope||"Open Compare runs and refresh a valid comparison first."):
    type==="day"?"Uses all runs from this record day, including a live run to date.":"Uses the selected saved run or live run to date.";
}
async function openReviewExport(type="day",snapshot=null) {
  // Native full screen uses a top layer. Leave it before opening system-style export dialog.
  for(const state of reviewWindows.values())if(document.fullscreenElement===state.win)await leaveReviewFullscreen(state);
  const options=reviewReportRuns();
  if(snapshot){const i=options.findIndex(r=>r.runIndex===snapshot.runIndex);if(i>=0)options[i]=snapshot;else options.push(snapshot);}
  reviewExportOptions=structuredClone(options);
  const select=document.getElementById("reviewExportRun");select.replaceChildren();
  options.forEach((run,i)=>{const opt=reviewElement("option","","Run "+(run.runIndex+1)+(run.live?" (in progress)":""));opt.value=String(i);select.appendChild(opt);});
  select.value=String(snapshot?options.findIndex(r=>r===snapshot):Math.max(0,options.length-1));
  document.getElementById("reviewExportType").value=type;
  document.getElementById("reviewExportStatus").textContent="";
  renderReviewExportOptions();
  document.getElementById("reviewExportDialog").showModal();
}
function bindReviewExport() {
  const field=id=>document.getElementById(id);
  field("dayPdf").onclick=()=>openReviewExport("day");
  field("comparePdf").onclick=()=>openReviewExport("comparison");
  field("reviewExportType").onchange=renderReviewExportOptions;
  const toggle=preset=>{
    field("reviewExportSections").querySelectorAll("input").forEach(input=>{input.checked=!preset||preset.includes(input.value);});
  };
  field("reviewExportAll").onclick=()=>toggle(false);
  field("reviewExportSummary").onclick=()=>toggle(REVIEW_SUMMARY);
  field("reviewExportQuick").onclick=()=>toggle(REVIEW_QUICK);
  field("reviewExportGenerate").onclick=async()=>{
    const status=field("reviewExportStatus"),button=field("reviewExportGenerate");
    let worker;
    const finish=message=>{worker?.terminate();button.disabled=false;status.textContent=message;};
    try {
      const type=field("reviewExportType").value,selected=reviewExportSelection();
      if(!selected.length)throw Error("Select at least one section.");
      const snapshot=reviewExportOptions?.[Number(field("reviewExportRun").value)];
      const report=buildReviewExport(type,selected,snapshot);
      const prefs=reviewRead(REVIEW_REPORT_KEY);prefs[type]=selected;reviewWrite(REVIEW_REPORT_KEY,prefs);
      button.disabled=true;status.textContent="Preparing PDF locally...";
      worker=new Worker("./day-pdf.js");
      worker.onerror=()=>finish("PDF generation failed. Check the local app files and retry.");
      worker.onmessage=({data})=>{
        if(!(data instanceof ArrayBuffer)){finish("PDF generation returned an invalid file.");return;}
        const link=document.createElement("a");link.href=URL.createObjectURL(new Blob([data],{type:"application/pdf"}));
        link.download="SHEAR-iQ-"+report.date+"-"+(type==="run"?"run-"+(snapshot.runIndex+1):type)+".pdf";
        document.body.appendChild(link);link.click();link.remove();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);finish("PDF generated. Check your browser downloads.");
      };
      try{
        const load=async url=>{const res=await fetch(url);if(!res.ok)throw Error("Logo unavailable");const data=new Uint8Array(await res.arrayBuffer());return "data:image/png;base64,"+btoa(Array.from(data,b=>String.fromCharCode(b)).join(""));};
        const [ram,word]=await Promise.all([load("./assets/ram-head.png"),load("./assets/shear-text.png")]);report.logo={ram,word};
      }catch{/* Local report remains available even if a logo asset is missing. */}
      worker.postMessage(report);
    }catch(error){finish(error.message);}
  };
}

// TV feed: read the operator's current state; never start timing or poll hardware here.
function tvRead(id){
  const text=getSafeText(id,"—");
  return /^(?:N\/A|—|Not confirmed)$/i.test(text)?"—":text;
}
function tvPaceDifference(text){
  const match=text.match(/([\d.]+)s (spare|slow) per sheep/i);
  if(match) return {text:match[1]+" s "+(match[2]==="spare"?"faster":"slower"),tone:match[2]==="spare"?"good":"bad"};
  return /^On target/i.test(text)?{text:"On target",tone:"good"}:{text:"—",tone:""};
}
function tvRecentTrend(rows,key){
  const change=paceChange(rows,key);
  return change && change.sustained ? {delta:change.delta,tone:change.delta<0?"good":"bad"} : null;
}
// TV uses the same confirmed marker associations as the sheep log. Full gear
// changes already include a cutter; an exact legacy Drink note beside gear is
// treated the same way as the Run Review. No suggested/inferred refill icons.
function tvSheepEvents(entry,penEventsByRow){
  const types=new Set(getSheepLogDisplayMarkersForEntry(entry,penEventsByRow).map(m=>m.type));
  if((types.has("comb")||types.has("cutter"))&&/^drink$/i.test(String(entry.note||"").trim()))types.add("drink");
  if(types.has("comb"))types.delete("cutter");
  return ["drink","cutter","comb","penRefill"].filter(type=>types.has(type));
}
function tvTimingAlertType(){
  const row=elements.timingAlert?.closest(".timing-alert-row");
  return ["drink","cutter","comb","last-quarter"].find(type=>row?.classList.contains("timing-alert-"+type))||"";
}
// All pace classifications belong to the operator feed, not the TV renderer.
function tvTallyPosition(n,target){
  if(!Number.isFinite(n)||!Number.isFinite(target))return {text:"—",tone:""};
  const diff=n-target;
  return {text:diff===0?"On target":Math.abs(diff)+" sheep "+(diff>0?"ahead":"behind"),tone:diff>=0?"good":"bad"};
}
function liveTvSnapshot(){
  const outlook=dashboardDayOutlook,progress=dayProgress();
  const inRun=appState.runActive&&!appState.breakActive&&!appState.dayComplete;
  const active=inRun&&!appState.paused;
  const view=dashboardTimingView?.run===appState.currentRunIndex?dashboardTimingView:null;
  const stats=dashboardStatsTarget?.run===appState.currentRunIndex?dashboardStatsTarget:null;
  const m=(stats&&(!view||stats.updatedAt>=view.updatedAt)?stats:view)?.target||calculateTargetMetrics();
  const duration=getCurrentRunDurationSeconds(),elapsed=appState.breakActive||appState.dayComplete?duration:view?.elapsed??0;
  const breakInfo=view?.breakInfo||getBreakDisplayDetails();
  const quality=reviewQualitySummary({qualityRatings:appState.qualityRatings});
  const state=appState.dayComplete?"Day finished":appState.breakActive?(breakInfo.label||"Break"):appState.paused?"Paused":active?"Live":"Waiting to start";
  const penEventsByRow=getPenFillMarkerEventsBySheepRow();
  const rows=appState.sheep.map((e,i)=>({number:e.number??i+1,catch:e.catchDuration,shear:e.shearDuration,total:e.fullCycle,tone:paceTone(e.fullCycle,m.requiredCycle),elapsed:e.effectiveElapsedSeconds,events:i>=appState.sheep.length-5?tvSheepEvents(e,penEventsByRow):[]}));
  const points=getRunPaceGraphPoints();
  const graphRows=points.map(p=>({elapsed:p.elapsed,total:p.fullCycle,tone:paceTone(p.fullCycle,m.requiredCycle)}));
  const graphCounts=pacePointCounts(points,m.requiredCycle);
  const havePace=rows.length>0&&m.requiredCycle>0&&appState.currentStats.avgCycle>0;
  const runTarget=m.requiredRunSheep||null;
  // Copy the actual operator predictions, including its held target prediction
  // during a shear and its independently updating final-catch prediction.
  const projectedText=tvRead("projectedTotal");
  const runProjected=(appState.breakActive||appState.dayComplete)?m.paceSheepDoneThisRun:havePace&&/^\d+$/.test(projectedText)?Number(projectedText):null;
  const pace=havePace?tvPaceDifference(tvRead("catchPrediction")):{text:"—",tone:""};
  const position=dashboardRunPosition?.run===appState.currentRunIndex?dashboardRunPosition.position:runTargetPosition(m);
  const runAhead=position.ahead,runAheadSeconds=position.seconds;
  const timingAnchor=view?.timingAnchor;
  const projectedTiming=DisplayClock.project(timingAnchor);
  const sheepTiming=projectedTiming&&isLiveSheepTimingKnown()?projectedTiming:{total:null,catchTime:null,shearTime:null};
  const parts=formatLiveSheepTimingComponents(sheepTiming);
  const currentSeconds=inRun?sheepTiming.total:null;
  const currentTone=paceTone(currentSeconds,timingAnchor?.required??m.requiredCycle);
  const lastRefill=getLatestPenFillEvent(getActivePenFillMarkerEventsForCurrentRun());
  const lastRefillText=lastRefill?("Sheep "+getPenFillDisplaySheepNumber(lastRefill)+" · +"+lastRefill.actualFillAmount):"—";
  const penState=inRun?getCurrentPenStateFromEvents():null;
  const penCount=penState&&Number.isFinite(penState.currentPenCount)?Math.max(0,Math.floor(penState.currentPenCount)):null;
  const assumed=penState&&(penState.source==="assumedFull"||penState.lastFillEvent?.source===PEN_FILL_EVENT_SOURCE.ASSUMED_FULL);
  const penSource=penState?(assumed?"Based on assumed refills":penState.source==="manualCorrection"?"Based on corrected count":"Based on recorded refills"):"—";
  const drinkState=active?dashboardDrinkCountdown:null;
  return {event:getCurrentEventName()||"Record event",state,active,run:appState.currentRunIndex+1,runs:getScheduleSeconds().length,
    phase:appState.dayComplete?"finished":appState.breakActive?"break":appState.paused?"paused":active?"live":"waiting",
    breakLabel:appState.breakActive&&appState.paused?(breakInfo.label||"Break")+" · Paused":breakInfo.label,breakRemaining:breakInfo.remaining,breakNext:breakInfo.nextRun,breakStarts:breakInfo.nextRunStarts,breakWarning:breakInfo.warningText,
    clock:projectedTiming?DisplayClock.official(projectedTiming.clock):tvRead("dayClock"),duration,elapsed,timingAnchor,
    countdown:appState.breakActive||inRun?DisplayClock.countdown(projectedTiming?.remaining):"—",
    countdownLabel:appState.breakActive?"Break remaining":"Run remaining",
    timed:m.physicalSheepDoneThisRun,dayTimed:getPhysicalDaySheepCount(),official:progress.reported?progress.accepted:null,rejected:progress.reported||progress.rejected?progress.rejected:null,
    rating:quality.latest?quality.latest.r.qualityRating:null,dayRating:quality.mean,warnings:quality.warnings,
    current:Number.isFinite(currentSeconds)?Math.round(currentSeconds*1000)/1000:null,currentTone,catchNow:inRun&&Number.isFinite(sheepTiming.catchTime)?parts.catchTime:"—",shearNow:inRun&&Number.isFinite(sheepTiming.shearTime)?parts.shearTime:"—",
    currentLeft:Number.isFinite(currentSeconds)&&timingAnchor?.required>0?formatSeconds(Math.abs(timingAnchor.required-currentSeconds))+" "+(currentSeconds<=timingAnchor.required?"left":"over"):"—",
    avgCatch:rows.length?appState.currentStats.avgCatch:null,avgShear:rows.length?appState.currentStats.avgShear:null,avgTotal:rows.length?appState.currentStats.avgCycle:null,
    hourly:rows.length?appState.currentStats.sheepPerHour:null,avgTotalTone:rows.length?paceTone(appState.currentStats.avgCycle,m.requiredCycle,0.05):"",
    runTarget,dayTarget:m.requiredDaySheep||null,required:m.requiredCycle||null,
    runAhead,runAheadSeconds,runProjected,catchTrend:tvRecentTrend(appState.sheep,"catchDuration"),shearTrend:tvRecentTrend(appState.sheep,"shearDuration"),projected:outlook?.projected??null,dayPosition:tvTallyPosition(outlook?.projected,m.requiredDaySheep||null),runPosition:tvTallyPosition(runProjected,runTarget),timePosition:position,completedPosition:tvTallyPosition(m.physicalSheepDoneThisRun,runTarget),paceDifference:pace.text,paceTone:pace.tone,
    targetCatch:havePace?tvRead("estimatedLastCatchTime").replace("Not reachable before end of run","Not reachable"):"—",finalCatch:inRun&&rows.length?tvRead("maxCatchTime"):"—",finalCatchMargin:inRun&&rows.length?tvRead("finalCatchMargin"):"—",finalCatchMarginTone:inRun&&rows.length?document.getElementById("finalCatchMargin")?.dataset.tone||"":"",
    targetMargin:havePace?tvRead("timeSpareToBell").replace(/^Projected to catch target sheep /,"").replace(/end of run/,"the bell"):"—",
    marginTone:havePace&&/before end of run/.test(tvRead("timeSpareToBell"))?"good":havePace&&/after end of run/.test(tvRead("timeSpareToBell"))?"bad":"",
    pen:penCount,penSource,penUntil:penState&&Number.isFinite(penState.nextRefillAllowedInSheep)?Math.max(0,penState.nextRefillAllowedInSheep):null,penDue:!!penState?.refillAllowedNow,lastRefill:lastRefillText,penStatus:penState?(penState.refillAllowedNow?(active?"Refill now":"Refill due"):(penState.nextRefillAllowedInSheep+" sheep until refill")):"—",
    nextFill:penState?tvRead("penFillForecastNext").replace("Next refill in ","in "):"—",
    nextFillAmount:penState?tvRead("penFillNextAmount"):"—",refillAdvice:penState?tvRead("penFillCrewAdvice"):"—",finalRefill:penState?tvRead("penFillForecastFinal"):"—",penFinalCatch:penState?tvRead("penFillLastCatchOpportunity"):"—",
    refill:active?tvRead("penFillEarlyReminder"):"—",
    penAlert:active?dashboardPenAlert:"",
    drink:inRun?tvRead("nextDrinkCountdown"):"—",drinkSoon:drinkState?.mode==="due-now"||drinkState?.mode==="countdown"&&drinkState.secondsUntilNextDrink<=60,
    alert:inRun?tvRead("timingAlert"):"—",alertType:active?tvTimingAlertType():"",dailyExtremes:dashboardDailyExtremes,fastestHighlight:liveFastestHighlight(),rows,graphRows,graphCounts};
}
// Pull updates from the visible TV. This does not rely on a timer in the
// background operator window; a reloaded dashboard can answer again.
let liveTvWindow=null;
function handleLiveTvRequest(e){
  if(e.origin!==window.location.origin||e.data?.type!=="sheariq-tv-request-v5"||
     !Number.isSafeInteger(e.data.id)||e.data.id<1||!e.source)return;
  try{
    if(e.source.opener!==window||e.source.location.pathname!==new URL("./tv.html",window.location.href).pathname)return;
    // A live but stalled operator must not keep sending old readings as fresh.
    if(!appState.paused&&(appState.runActive||appState.breakActive)&&!DisplayClock.fresh(dashboardTimingView?.timingAnchor))return;
    e.source.postMessage({type:"sheariq-tv-response-v5",id:e.data.id,data:liveTvSnapshot()},e.origin);
  }catch(err){console.warn("TV feed unavailable",err);}
}
window.addEventListener("message",handleLiveTvRequest);
function openLiveTv(){
  liveTvWindow=window.open("./tv.html","sheariq-tv","popup,width=1280,height=720");
  if(!liveTvWindow){window.alert("Allow pop-ups for SHEAR iQ to open the Live TV display.");return;}
  liveTvWindow.focus();
}
document.getElementById("tvDisplayBtn")?.addEventListener("click",openLiveTv);
