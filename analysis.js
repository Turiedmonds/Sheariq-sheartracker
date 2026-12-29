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
  for (const [key,label] of [["catchDuration","Catch"],["shearDuration","Shear"],["fullCycle","Total Time"]]) {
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

function reportNumber(value,digits=3) {
  return Number.isFinite(value) ? value.toFixed(digits) : "N/A";
}

function signedNumber(value, digits=3) {
  return Number.isFinite(value) ? (value>0?"+":"")+value.toFixed(digits) : "N/A";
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
    const cells=values.map(v=>digits===null ? String(v??"N/A") : reportNumber(v,digits));
    if (periods.length===2) {
      const [a,b]=values;
      cells.push(digits!==null && Number.isFinite(a) && Number.isFinite(b) ? signedNumber(b-a,digits) : "N/A");
    }
    rows.push([name,...cells]);
  };
  const columns=["Measure",...periods.map(p=>"Run "+(p.run.index+1)+(p.run.live?" · live":""))];
  if (periods.length===2) columns.push("Second minus first");
  line("Elapsed window",p=>formatCountdown(p.start)+" to "+formatCountdown(p.end));
  line("Total Sheep Shorn",p=>p.missing && !p.full ? null : p.rows.length,0);
  line("Average Sheep / Hour",p=>p.missing && !p.full ? null : p.rate,2);
  for (let i=0;i<3;i++) {
    const label=periods[0].metrics[i].label;
    line(label+" mean (s)",p=>p.metrics[i].mean,3);
    line(label+" change",p=>trendDescription(p.metrics[i].change));
  }
  line("Markers and catch times",p=>eventLines(p.markers).join("\n"));
  line("Timing context",p=>p.missing ? p.missing+" missing elapsed stamps" :
    p.full ? "Whole run to date" : "By completion time");
  line("Whole run · timed",p=>p.run.sheep.length,0);
  line("Whole run · accepted",p=>p.tally.reported ? p.tally.accepted : null,0);
  line("Whole run · rejected",p=>p.tally.reported ? p.tally.rejected : null,0);
  line("Whole run · quality mean",p=>p.quality,2);
  line("Whole run · warnings",p=>p.tally.reported ? p.warnings : null,0);
  line("Whole run · referee notes",p=>p.ratings.map(r=>[rejectionText(r),r.notes,r.warningReason,r.warningNotes].filter(Boolean).join(" ")).filter(Boolean).join("\n")||"N/A");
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
  reviewComparisonCapture=null;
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
    captureReviewComparison(periods,{columns,rows});
    const table=document.createElement("table");
    for (const [i,row] of [columns,...rows].entries()) {
      const tr=document.createElement("tr");
      row.forEach((value,j)=>{
        const cell=document.createElement(!i || !j ? "th":"td");
        cell.textContent=reviewText(value);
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
  document.getElementById("dayPdf").onclick=downloadDayReport;
  for (const id of ["compareBtn","historyCompare"]) document.getElementById(id).onclick=openComparison;
  document.getElementById("comparison").onchange=renderRunComparison;
  document.getElementById("compareRefresh").onclick=()=>refreshComparison();
}

function recordDayReport() {
  const runs=recordRuns();
  if (!runs.length) throw Error("Start a run before saving a report.");
  const target=getRequiredDaySheep();
  const progress=dayProgress();
  const rows=runs.flatMap(run=>run.sheep);
  const ratings=runs.flatMap(run=>receipts(run.index));
  const duration=runs.reduce((sum,r)=>sum+r.duration,0);
  const completed=appState.dayComplete && runs.length===getScheduleSeconds().length;
  const sections=[];
  const add=(title,columns,body,newPage=false)=>sections.push({title,columns,body,newPage});
  const timing=items=>["catchDuration","shearDuration","fullCycle"].map(key=>reportNumber(meanTiming(items,key))).join(" / ");
  const quality=averageQuality(ratings);
  const warnings=ratings.filter(r=>r.officialWarning);
  const status=completed ? "Day finished" : "Day in progress";
  add("Record day",["Measure","Result"],[
    ["Status",status],
    ["Accepted by referees",progress.reported ? progress.accepted : "N/A"],
    ["Rejected",progress.reported ? progress.rejected : "N/A"],
    ["Sheep timed",rows.length],
    ["Day target",target||"Not set"],
    ["Accepted minus target",target && progress.reported ? signedNumber(progress.accepted-target,0) : "Unavailable"],
    ["Pace outlook",outlookText() || "Unavailable"],
    ["Runs / working time",runs.length+" of "+getScheduleSeconds().length+" / "+formatCountdown(duration)],
    ["Physical sheep per hour",duration ? reportNumber(rows.length*3600/duration) : "Unavailable"],
    ["Average catch / shear / total time (s)",timing(rows)],
    ["Latest quality rating",reviewQualitySummary({qualityRatings:ratings}).latest?.r.qualityRating||"Not confirmed"],
    ["Day average quality rating",reportNumber(quality)],
    ["Official warnings",ratings.length ? warnings.length : "Not confirmed"],
    ["Timing notices",(appState.timingNotes||[]).length+" - see timing log"],
    ["Reading the figures","Official totals include only the results entered. Lower quality is better. Means use numeric ratings only, unweighted. N/A means unavailable."],
    ["Forecast basis","Timed sheep less recorded rejects, at current run pace. Changes compare the last five with earlier sheep. Positive seconds mean slower. Shared events use one full catch interval, not attributed delay."],
    ...(getOfficialRejectedAdjustmentCount() ? [["Legacy rejects",getOfficialRejectedAdjustmentCount()+" day adjustment "+(ratings.length?"superseded":"recorded")]]:[])
  ]);
  add("Markers for the day",["Confirmed counts and catch intervals"],eventLines(buildResolvedMarkerStats(rows)).map(text=>[text]));
  if (runs.length>1 && runs.every(r=>r.duration>0)) {
    const periods=comparePeriods(runs);
    const {columns,rows:body}=periodTable(periods);
    add("Equal elapsed comparison",columns,body,true);
    sections[0].body.push(["Comparison scope","Partial periods count completions. Whole runs include late finishers. Refereeing times are unknown. Referee figures apply to whole runs only."]);
  }
  for (const run of runs) {
    const title="Run "+(run.index+1)+(run.live?" - in progress":"");
    const batch=receipts(run.index);
    const tally=runTally(run.index,run.sheep.length);
    const activity=buildResolvedMarkerStats(run.sheep);
    add(title,["Measure","Full run to date"],[
      ["Official start / last sheep",formatReviewRunDayClockSeconds(run.start)+" / "+formatReviewRunDayClockSeconds(run.sheep.at(-1)?.endDayClockSeconds)],
      ["Working time",formatCountdown(run.duration)],
      ["Physical / per hour",tally.physical+" / "+(run.duration ? reportNumber(tally.physical*3600/run.duration) : "N/A")],
      ["Accepted / rejected",batch.length ? tally.accepted+" / "+tally.rejected : "N/A"],
      ["Run average quality rating",reportNumber(averageQuality(batch))],
      ["Official warnings",batch.length ? batch.filter(r=>r.officialWarning).length : "Not confirmed"],
      ["Average catch / shear / total time (s)",timing(run.sheep)],
      ...["catchDuration","shearDuration","fullCycle"].map((key,i)=>[["Catch change","Shear change","Total time change"][i],trendDescription(paceChange(run.sheep,key))]),
      ["Pen fill entries",run.fills.length],
      ["Markers",eventLines(activity).join("\n")]
    ],true);
    if (batch.length) add("Refereeing",["Period","Entered","Accepted","Rejected","Rating","Reasons, warnings and notes"],
      batch.map(r=>[r.periodNumber,formatReviewRunDayClockSeconds(r.enteredClock),r.officialCountForPeriod,r.rejected,r.qualityRating||"N/A",
        [rejectionText(r),r.officialWarning?"Warning: "+[r.warningReason,r.warningNotes].filter(Boolean).join(" - "):"",r.notes].filter(Boolean).join("\n")||"N/A"]));
    const logged=run.sheep.filter(row=>row.note || getConfirmedManualMarkersForEntry(row).length || row.mergedFromIds);
    if (logged.length) add("Event log",["Sheep","Official finish","Catch (s)","Markers / notes"],logged.map(row=>[
      row.number,formatReviewRunDayClockSeconds(row.endDayClockSeconds),reportNumber(row.catchDuration),
      [getManualMarkersDisplayLabel(getConfirmedManualMarkersForEntry(row)),row.mergedFromIds?"Merged motor stops":"",row.note].filter(Boolean).join(" - ")]));
  }
  const legacy=appState.qualityRatings.filter(r=>!r.manualResult);
  if (legacy.length) add("Earlier ratings - counts not confirmed",["Period","Rating","Warning","Notes"],
    legacy.map(r=>[r.periodNumber,r.qualityRating,r.officialWarning?r.warningReason||"Yes":"N/A",[r.warningNotes,r.notes].filter(Boolean).join(" ")]));
  if (appState.timingNotes?.length) add("Timing log",["Run","Official clock","Observation"],
    appState.timingNotes.map(row=>[row.run,formatReviewRunDayClockSeconds(row.clock),row.message]));
  return {date:elements.sessionDate.value,event:getCurrentEventName()||"Unnamed event",
    heading:[getTimeSystemLabel(elements.runType.value),getRecordTypeLabel(appState.recordType),
      appState.simulationMode?"SIMULATION":"Motor monitoring",formatReviewRunDayClockSeconds(getCurrentDayClockSeconds())].join("  /  "),sections};
}

function downloadDayReport() {
  const button=document.getElementById("dayPdf");
  let worker;
  const finish=error=>{
    worker?.terminate();
    button.disabled=false;
    button.textContent="Day PDF";
    if (error) showTimingNote(error);
  };
  try {
    const report=recordDayReport();
    button.disabled=true;
    button.textContent="Preparing PDF…";
    worker=new Worker("./day-pdf.js");
    worker.onerror=()=>finish("PDF unavailable. Check the local web server and updated files.");
    worker.onmessage=({data})=>{
      const link=document.createElement("a");
      link.href=URL.createObjectURL(new Blob([data],{type:"application/pdf"}));
      link.download="ShearTracker-"+report.date+"-day.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      finish();
    };
    worker.postMessage(report);
  } catch(error) {
    finish(error.message);
  }
}
