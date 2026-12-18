"use strict";

// Read-only views over this session. Preserve a live run's identity when
// the scheduler replaces it with its completed snapshot during review.
function recordRuns() {
  const date=elements.sessionDate?.value || appState.sessionDate;
  const runs=new Map();
  for (const saved of appState.completedRuns) {
    if (date && saved.sessionDate && saved.sessionDate!==date) continue;
    if (!Number.isInteger(saved.runIndex) || !Array.isArray(saved.sheep)) continue;
    runs.set(saved.runIndex,{
      index:saved.runIndex, sheep:saved.sheep, start:saved.runStartDayClockSeconds,
      duration:Number.isFinite(saved.effectiveElapsedSeconds) ? saved.effectiveElapsedSeconds :
        getReviewRunCompletedDurationSeconds(saved), live:false, fills:saved.penFillEvents || []
    });
  }
  const index=appState.currentRunIndex;
  if (appState.runActive || (appState.runStartTime!==null && !runs.has(index))) {
    runs.set(index,{index, sheep:appState.sheep, start:appState.dayClockStartSecondsFromMidnight,
      live:appState.runActive,duration:appState.breakActive ? getCurrentRunDurationSeconds() :
        getEffectiveElapsedSeconds(),fills:getCurrentRunPenFillEvents()});
  }
  return [...runs.values()].sort((a,b)=>a.index-b.index);
}

function averageQuality(rows) {
  const values=rows.map(r=>getFiniteClockNumber(r.qualityRating)).filter(Number.isFinite);
  return values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
}

function runPeriod(run, start=0, end=run.duration) {
  if (!(start>=0 && end>start && end<=run.duration)) throw Error("Choose a period within Run "+(run.index+1)+
    " (up to "+formatRunPaceRangeInput(run.duration)+").");
  const full=start===0 && end===run.duration;
  // Partial windows count completions in (start,end]. Full results retain
  // an allowed last sheep completed after the bell.
  const rows=full ? run.sheep : run.sheep.filter(row=>
    Number.isFinite(row.effectiveElapsedSeconds) && row.effectiveElapsedSeconds>start && row.effectiveElapsedSeconds<=end);
  const ratings=receipts(run.index);
  const tally=runTally(run.index,run.sheep.length);
  const markers=buildResolvedMarkerStats(rows);
  const period={run,start,end,full,rows,ratings,tally,markers,
    quality:averageQuality(ratings),warnings:ratings.filter(row=>row.officialWarning).length,
    rate:rows.length*3600/(end-start),metrics:[],missing:run.sheep.filter(r=>!Number.isFinite(r.effectiveElapsedSeconds)).length};
  for (const [key,label] of [["catchDuration","Catch"],["shearDuration","Shear"],["fullCycle","Cycle"]]) {
    period.metrics.push({label,mean:meanTiming(rows,key),change:paceChange(rows,key)});
  }
  return period;
}

function comparePeriods(runs,mode="matched",ranges=[]) {
  if (!runs.length) throw Error("Start a run to see results.");
  const common=Math.min(...runs.map(r=>r.duration));
  if (common<=0 && mode!=="full") throw Error("Waiting for elapsed time in each selected run.");
  return runs.map((run,i)=>{
    if (mode==="custom") return runPeriod(run,ranges[i].start,ranges[i].end);
    return runPeriod(run,0,mode==="matched" ? common : run.duration);
  });
}

function reportNumber(value,digits=2) {
  return Number.isFinite(value) ? value.toFixed(digits) : "—";
}

function signedNumber(value, digits=2) {
  return Number.isFinite(value) ? (value>0?"+":"")+value.toFixed(digits) : "—";
}

function trendDescription(change) {
  if (!change) return "Need 10 timings";
  return signedNumber(change.delta)+" s/sheep · "+signedNumber(change.net)+" s over five"+
    (change.sustained ? " · sustained" : " · mixed or small");
}

function periodTable(periods) {
  const rows=[];
  const line=(name,read,digits=null)=>{
    const values=periods.map(read);
    const cells=values.map(v=>digits===null ? String(v??"—") : reportNumber(v,digits));
    if (periods.length===2) {
      const [a,b]=values;
      cells.push(digits!==null && Number.isFinite(a) && Number.isFinite(b) ? signedNumber(b-a,digits) : "—");
    }
    rows.push([name,...cells]);
  };
  const columns=["Measure",...periods.map(p=>"Run "+(p.run.index+1)+(p.run.live?" · live":""))];
  if (periods.length===2) columns.push("Second minus first");
  line("Elapsed window",p=>formatCountdown(p.start)+" to "+formatCountdown(p.end));
  line("Timed sheep",p=>p.missing && !p.full ? null : p.rows.length,0);
  line("Physical pace / hour",p=>p.missing && !p.full ? null : p.rate,1);
  for (let i=0;i<3;i++) {
    const label=periods[0].metrics[i].label;
    line(label+" mean (s)",p=>p.metrics[i].mean,2);
    line(label+" change",p=>trendDescription(p.metrics[i].change));
  }
  line("Activities and catch intervals",p=>eventLines(p.markers).join("\n"));
  line("Timing context",p=>p.missing ? p.missing+" missing elapsed stamps" :
    p.full ? "Whole run to date" : "By completion time");
  line("Whole run · timed",p=>p.run.sheep.length,0);
  line("Whole run · accepted",p=>p.tally.reported ? p.tally.accepted : null,0);
  line("Whole run · unreported",p=>p.tally.pending,0);
  line("Whole run · rejected",p=>p.tally.reported ? p.tally.rejected : null,0);
  line("Whole run · difference",p=>p.tally.reported ? p.tally.difference : null,0);
  line("Whole run · quality mean",p=>p.quality,2);
  line("Whole run · warnings",p=>p.tally.reported ? p.warnings : null,0);
  line("Whole run · referee notes",p=>p.ratings.map(r=>[r.reason,r.notes,r.warningReason,r.warningNotes].filter(Boolean).join(" ")).filter(Boolean).join("\n")||"—");
  return {columns,rows};
}

function renderRunComparison() {
  const field=id=>document.getElementById(id);
  const mode=field("compareMode").value;
  const all=field("compareAll").checked && mode!=="custom";
  field("compareAll").disabled=mode==="custom";
  field("comparePair").hidden=all;
  field("customPeriods").hidden=mode!=="custom";
  const view=field("compareOutput");
  view.replaceChildren();
  try {
    const available=recordRuns();
    const runs=all ? available : ["A","B"].map(k=>available.find(r=>String(r.index)===field("compare"+k).value));
    if (!all && (!runs[0] || !runs[1] || runs[0]===runs[1])) throw Error("Choose two different runs from this day.");
    const ranges=["A","B"].map(k=>({
      start:parseRunPaceRangeTime(field("from"+k).value),
      end:parseRunPaceRangeTime(field("to"+k).value)
    }));
    const periods=comparePeriods(runs,mode,ranges);
    const {columns,rows}=periodTable(periods);
    const table=document.createElement("table");
    for (const [i,row] of [columns,...rows].entries()) {
      const tr=document.createElement("tr");
      row.forEach((value,j)=>{
        const cell=document.createElement(!i || !j ? "th":"td");
        cell.textContent=value;
        tr.appendChild(cell);
      });
      table.appendChild(tr);
    }
    view.appendChild(table);
  } catch(error) {
    view.textContent=error.message;
  }
}

function refreshComparison(reset=false) {
  const runs=recordRuns();
  for (const key of ["A","B"]) {
    const select=document.getElementById("compare"+key);
    const previous=select.value;
    select.replaceChildren();
    for (const run of runs) {
      const opt=document.createElement("option");
      opt.value=String(run.index);
      opt.textContent="Run "+(run.index+1)+(run.live?" · live":"")+" ("+formatCountdown(run.duration)+")";
      select.appendChild(opt);
    }
    if (!reset && runs.some(r=>String(r.index)===previous)) select.value=previous;
    else select.value=String((key==="A"?runs[0]:runs.at(-1))?.index);
  }
  renderRunComparison();
}

function openComparison() {
  document.getElementById("compareMode").value="matched";
  document.getElementById("compareAll").checked=true;
  refreshComparison(true);
  document.getElementById("comparison").showModal();
}

function bindAnalysis() {
  for (const id of ["compareBtn","historyCompare"]) document.getElementById(id).onclick=openComparison;
  document.getElementById("comparison").onchange=renderRunComparison;
  document.getElementById("compareRefresh").onclick=()=>refreshComparison();
}
