"use strict";

// Read-only review presentation. No recording, motor controls or clock mutations.
const REVIEW_LAYOUT_KEY = "sheariq.reviewLayout.v2";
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
function reviewNumber(value, digits = 2) {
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
  if (Math.abs(delta) < .05) return {tone:"neutral",label:"No material change",delta};
  return {tone:(lowerBetter ? delta < 0 : delta > 0) ? "good" : "bad",
    label:Math.abs(delta).toFixed(2)+" s "+(delta<0?"faster":"slower"),delta};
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
      target:required>0?(end-start)/required:null,catch:reviewMean(rows,"catchDuration"),shear:reviewMean(rows,"shearDuration"),cycle:reviewMean(rows,"fullCycle")});
  }
  const first=duration>0?stamped.filter(e=>e.effectiveElapsedSeconds<=duration/2):[], second=duration>0?stamped.filter(e=>e.effectiveElapsedSeconds>duration/2):[];
  const metrics=[["Average catch","catchDuration"],["Average shear","shearDuration"],["Average cycle","fullCycle"]].map(([label,key])=>{
    const a=reviewMean(first,key),b=reviewMean(second,key);
    return {label,mean:reviewMean(sheep,key),first:a,second:b,tone:reviewChange(a,b).tone,delta:reviewChange(a,b).delta};
  });
  const fullQuarters=intervals.filter(q=>q.end-q.start===900);
  const best=missing || !fullQuarters.length ? null : Math.max(...fullQuarters.map(q=>q.count));
  const worst=missing || !fullQuarters.length ? null : Math.min(...fullQuarters.map(q=>q.count));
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
  const fillsChart={title:"Sheep added per confirmed refill",unit:"sheep",series:[{label:"Added",color:"blue"}],rows:fills.map((e,i)=>({label:String(i+1),values:[getFiniteClockNumber(e.actualFillAmount)]}))};
  const catchChart={title:"Catch before and after refill",unit:"s",series:[{label:"Before",color:"slate"},{label:"After",color:"teal"}],
    rows:fills.map((e,i)=>{const match=paired.find(c=>c.refillEventId?c.refillEventId===e.id:c.refillSheepNumber===boundary[i]);return {label:String(i+1),values:[match?.primaryBeforeAverageCatchDuration??null,match?.primaryAfterAverageCatchDuration??null]};})};
  const averageBefore=reviewMean(paired,"primaryBeforeAverageCatchDuration"),averageAfter=reviewMean(paired,"primaryAfterAverageCatchDuration");
  const quarterChart={title:"15-minute timed sheep",unit:"sheep",series:[{label:"Timed",color:"blue"},{label:"Required",color:"amber"}],
    rows:intervals.map(q=>({label:q.label,values:[q.count,q.target],tone:missing||q.target==null?"neutral":q.count>=q.target?"good":"bad"}))};
  const paceChart={title:"Average cycle by 15-minute block",unit:"s",series:[{label:"Average",color:"blue"},{label:"Required",color:"amber"}],
    rows:intervals.map(q=>({label:q.label,values:[q.cycle,required],tone:q.cycle==null||required==null?"neutral":q.cycle<=required?"good":"bad"}))};
  const target=scheduled>0&&required>0?scheduled/required:null;
  const totalAdded=fills.reduce((sum,e)=>sum+Number(e.actualFillAmount),0);
  return {sheep,duration,scheduled,required,target,missing,intervals,metrics,firstCount:first.length,secondCount:second.length,
    best,worst,bestLabels:fullQuarters.filter(q=>q.count===best).map(q=>q.label).join(", "),worstLabels:fullQuarters.filter(q=>q.count===worst).map(q=>q.label).join(", "),
    fills,penEvents,totalAdded,averageBefore,averageAfter,paired:paired.length,quarterChart,paceChart,fillsChart,catchChart};
}
function reviewElement(tag, cls, content) {
  const el=document.createElement(tag); if(cls)el.className=cls;
  if(content!==undefined)el.textContent=String(content); return el;
}
function appendReviewMetrics(parent, values) {
  const grid=reviewElement("div","review-metrics");
  for (const metric of values) {
    const card=reviewElement("div","review-metric "+(metric.tone||"neutral"));
    card.append(reviewElement("span","review-metric-label",metric.label),reviewElement("strong","review-metric-value",metric.value));
    if(metric.detail)card.appendChild(reviewElement("span","review-metric-detail",metric.detail));
    grid.appendChild(card);
  }
  parent.appendChild(grid);
}
function appendReviewChart(parent, chart) {
  if(!chart.rows.length || !chart.rows.some(r=>r.values.some(Number.isFinite))) {
    parent.appendChild(reviewElement("p","review-caption","No measured data available.")); return;
  }
  const figure=reviewElement("figure","review-chart");
  figure.appendChild(reviewElement("figcaption","",chart.title+" ("+chart.unit+")"));
  const legend=reviewElement("div","review-chart-legend");
  chart.series.forEach(s=>{const label=reviewElement("span","",s.label);label.dataset.color=s.color;legend.appendChild(label);});
  figure.appendChild(legend);
  const max=Math.max(1,...chart.rows.flatMap(r=>r.values).filter(Number.isFinite));
  const plot=reviewElement("div","review-chart-scroll");
  const columns=reviewElement("div","review-chart-columns");
  columns.style.minWidth=Math.max(260,chart.rows.length*(chart.series.length>1?54:35))+"px";
  const scale=reviewElement("div","review-chart-scale");scale.append(reviewElement("span","",reviewNumber(max,1)),reviewElement("span","","0"));
  plot.append(scale,columns);
  for (const row of chart.rows) {
    const column=reviewElement("div","review-chart-column");
    const bars=reviewElement("div","review-chart-bar-group");
    row.values.forEach((v,i)=>{
      const bar=reviewElement("div","review-chart-bar "+(i===0&&row.tone?row.tone:chart.series[i].color));
      const val=Number.isFinite(v)?reviewNumber(v,chart.unit==="sheep"&&Number.isInteger(v)?0:1):"N/A";
      bar.style.height=Number.isFinite(v)?Math.max(v/max*100,0)+"%":"0%";
      bar.title=chart.series[i].label+": "+val+" "+chart.unit;
      bar.appendChild(reviewElement("span","review-chart-value",val));
      bars.appendChild(bar);
    });
    column.append(bars,reviewElement("span","review-chart-label",row.label));columns.appendChild(column);
  }
  figure.appendChild(plot);parent.appendChild(figure);
}
function appendReviewComparison(parent, model) {
  const metrics=model.metrics.map(m=>({label:m.label,value:Number.isFinite(m.mean)?reviewNumber(m.mean)+" s":"N/A",detail:m.label==="Average cycle"&&model.required>0?"Required "+reviewNumber(model.required)+" s":"Measured run average"}));
  appendReviewMetrics(parent,metrics);
  const table=model.metrics.map(m=>[m.label,Number.isFinite(m.first)?reviewNumber(m.first)+" s":"N/A",Number.isFinite(m.second)?reviewNumber(m.second)+" s":"N/A",{text:model.missing?"Incomplete elapsed stamps":reviewChange(m.first,m.second).label,
    className:model.missing?"":m.tone==="good"?"review-run-good":m.tone==="bad"?"review-run-bad":""}]);
  appendReviewRunDataTable(parent,["Measurement","First half","Second half","Observed change"],table);
  appendReviewMetrics(parent,[
    {label:"First quarter",value:model.intervals.length&&!model.missing?model.intervals[0].count:"N/A",detail:"Timed sheep"},
    {label:"First / second half",value:model.missing?"N/A":model.firstCount+" / "+model.secondCount,detail:"Timed sheep"},
    {label:"Best 15-minute block",value:model.best??"N/A",detail:model.bestLabels||"No full interval",tone:model.best==null||model.best===model.worst?"neutral":"good"},
    {label:"Lowest 15-minute block",value:model.worst??"N/A",detail:model.worstLabels||"No full interval",tone:model.worst==null||model.worst===model.best?"neutral":"bad"}
  ]);
  parent.appendChild(reviewElement("p","review-caption","Halves use elapsed time. Best and lowest compare full 15-minute blocks by timed count, not quality. Changes are observations, not explanations of cause."));
}
function appendReviewPen(parent, model) {
  appendReviewMetrics(parent,[{label:"Confirmed refills",value:model.fills.length},{label:"Sheep added",value:model.totalAdded},
    {label:"Average refill",value:model.fills.length?reviewNumber(model.totalAdded/model.fills.length,1):"N/A"}]);
  appendReviewChart(parent,model.fillsChart);
  const change=reviewChange(model.averageBefore,model.averageAfter);
  appendReviewMetrics(parent,[{label:"Before refill",value:Number.isFinite(model.averageBefore)?reviewNumber(model.averageBefore)+" s":"N/A"},{label:"After refill",value:Number.isFinite(model.averageAfter)?reviewNumber(model.averageAfter)+" s":"N/A"},
    {label:"Observed difference",value:change.label,tone:change.tone,detail:model.paired+" paired refills"}]);
  appendReviewChart(parent,model.catchChart);
  parent.appendChild(reviewElement("p","review-caption","Confirmed refills only. Catch comparison requires two clean catches either side; marked catches are excluded by the existing marker rules. Missing pairs are not estimated. No change to pen forecast rules."));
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
  actions.append(size,height);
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
  const prefs=reviewRead(REVIEW_WINDOW_KEY);prefs[state.id]={rect:state.rect,max:state.max};reviewWrite(REVIEW_WINDOW_KEY,prefs);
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
  if(restore)state.win.focus?.();
}
function hideReviewWindow(id,minimize=false) {
  const state=reviewWindowState(id);if(!state)return;
  leaveReviewFullscreen(state);state.overlay.hidden=true;state.minimized=minimize;state.dock.hidden=!minimize;
  saveReviewWindow(state);
}
function bindReviewWindow(id) {
  const overlay=document.getElementById(id+"ModalOverlay");
  const win=overlay?.querySelector(".review-workspace");if(!win)return;
  const header=win.querySelector(".connection-help-modal-header");
  const dock=document.getElementById(id+"Restore");
  const maxButton=document.getElementById(id+"Max");
  const saved=reviewRead(REVIEW_WINDOW_KEY)[id]||{};
  const state={id,overlay,win,dock,maxButton,rect:clampReviewGeometry(saved.rect),max:saved.max!==false,minimized:false};
  reviewWindows.set(id,state);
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
  ["overview","Performance overview"],["timing","Timing averages"],["quarters","15-minute breakdown"],
  ["pace","Run pace graphs"],["pen","Pen refill analysis"],["refereeing","Refereeing results"],
  ["markers","Drink and gear changes"],["comparison","Performance comparisons"],
  ["log","Individual sheep log"],["audit","Interruption history"]
];
const REVIEW_SUMMARY=["overview","timing","quarters","pace","pen","refereeing","markers","comparison"];
let reviewComparisonCapture=null;
let reviewExportOptions=null;
function captureReviewComparison(periods, table) {
  // The displayed comparison remains the export source until the operator refreshes or changes its scope.
  reviewComparisonCapture=structuredClone({
    date:elements.sessionDate.value,event:getCurrentEventName()||"Unnamed event",
    heading:"Selected comparison at "+formatReviewRunDayClockSeconds(getCurrentDayClockSeconds()),
    columns:table.columns,rows:table.rows,
    chart:{title:"Timed sheep per hour in selected periods",unit:"sheep/h",series:[{label:"Rate",color:"blue"}],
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
      reviewTarget:{cycle:target},tally:runTally(run.index,run.sheep.length),qualityRatings:receipts(run.index),
      timingNotes:(appState.timingNotes||[]).filter(n=>n.run===run.index+1),live:run.live};
  });
}
function buildReviewExport(type,selected,snapshot=null,comparison=reviewComparisonCapture) {
  const include=new Set(selected);
  const sections=[];
  const add=(key,title,columns,body,charts=[],description="")=>{
    if(include.has(key))sections.push({title,columns,body,charts,description});
  };
  if(type==="comparison") {
    if(!comparison)throw Error("Open Compare runs and select or refresh a valid comparison first.");
    const {columns,rows,chart,scope,date,event,heading}=comparison;
    // Keep the exact selected/matched period and the whole-run referee context.
    const definitions=[
      ["overview","Comparison scope",r=>/Elapsed window|Timing context/.test(r[0])],
      ["comparison","Selected-period performance",r=>/Timed sheep|Physical pace/.test(r[0])],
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
    const official=run.tally?.reported?run.tally.accepted:"Pending";
    const rejected=run.tally?.reported?run.tally.rejected:"Pending";
    const delta=m.target==null?null:m.sheep.length-m.target;
    add("overview",prefix+" | Performance overview",["Measure","Result"],[
      ["Timed sheep",m.sheep.length],["Official accepted",official],["Rejected",rejected],
      ["Run target",reviewNumber(m.target,1)],["Timed difference vs target",delta==null?"N/A":(delta>0?"+":"")+reviewNumber(delta,1)],
      ["Official start",formatReviewRunDayClockSeconds(run.runStartDayClockSeconds)],
      ["Last sheep end",formatReviewRunDayClockSeconds(run.actualLastSheepEndDayClockSeconds)],
      ["Working time",formatCountdown(m.duration)],["Timed sheep/hour",m.duration>0?reviewNumber(m.sheep.length*3600/m.duration,1):"N/A"]
    ],[],"Timed difference is physical, not official accepted tally. Pending means no referee result entered.");
    add("timing",prefix+" | Timing averages",["Measurement","Run mean (s)","Required (s)"],m.metrics.map((x,i)=>[x.label,reviewNumber(x.mean),i===2?reviewNumber(m.required):"N/A"]));
    add("quarters",prefix+" | 15-minute breakdown",["Block","Elapsed","Timed","Required","Catch (s)","Shear (s)","Cycle (s)"],
      m.intervals.map(q=>[q.label,q.range,q.count,reviewNumber(q.target,1),reviewNumber(q.catch),reviewNumber(q.shear),reviewNumber(q.cycle)]),[m.quarterChart],
      m.missing?m.missing+" sheep lack elapsed timestamps. Block totals are incomplete.":"Late finishing sheep stay in the final block. Partial blocks are labelled by elapsed range.");
    add("pace",prefix+" | Run pace graph",["Block","Average cycle (s)","Required cycle (s)"],m.intervals.map(q=>[q.label,reviewNumber(q.cycle),reviewNumber(m.required)]),[m.paceChart]);
    add("pen",prefix+" | Pen refill analysis",["Measure","Result"],[
      ["Confirmed refills",m.fills.length],["Total added",m.totalAdded],["Mean refill",m.fills.length?reviewNumber(m.totalAdded/m.fills.length):"N/A"],
      ["Catch before (s)",reviewNumber(m.averageBefore)],["Catch after (s)",reviewNumber(m.averageAfter)],["Paired refills",m.paired],
      ["Observed change",reviewChange(m.averageBefore,m.averageAfter).label]
    ],[m.fillsChart,m.catchChart],"Confirmed refill amounts only. Paired comparisons require two clean catches either side. Missing data are not estimated.");
    add("pen",prefix+" | Refill and correction log",["Sheep","Added","Official time","Source / note"],m.penEvents.map(e=>[
      e.physicalSheepTakenFromPen??e.sheepNumber??"N/A",e.actualFillAmount??"Correction",formatReviewRunSnapshotEventClock(run,e),[e.source,e.note,e.reason].filter(Boolean).join(" / ")]));
    const ratings=run.qualityRatings||[];
    const qualityRows=ratings.map(r=>[r.periodNumber,formatReviewRunDayClockSeconds(r.enteredClock),r.officialCountForPeriod??"N/A",r.rejected??"N/A",
      r.qualityRating??"N/A",[rejectionText(r),r.officialWarning?"Warning: "+[r.warningReason,r.warningNotes].filter(Boolean).join(" / "):"",r.notes].filter(Boolean).join(" / ")]);
    add("refereeing",prefix+" | Refereeing",["Period","Entered","Accepted","Rejected","Rating","Notes"],qualityRows.length?qualityRows:[["Pending","","","","","No results entered"]]);
    add("markers",prefix+" | Confirmed activities",["Activity and full catch duration"],eventLines(buildResolvedMarkerStats(m.sheep)).map(line=>[line]));
    add("markers",prefix+" | Event notes",["Sheep","Official finish","Markers / notes"],m.sheep.filter(e=>e.note||getConfirmedManualMarkersForEntry(e).length).map(e=>[
      e.number,formatReviewRunSnapshotEntryClock(run,e,"end"),[getManualMarkersDisplayLabel(getConfirmedManualMarkersForEntry(e)),e.note].filter(Boolean).join(" / ")]));
    add("comparison",prefix+" | First half vs second half",["Measurement","First (s)","Second (s)","Observed change"],m.metrics.map(x=>[x.label,reviewNumber(x.first),reviewNumber(x.second),m.missing?"Incomplete elapsed stamps":reviewChange(x.first,x.second).label]),
      [],"Best full 15-minute block: "+(m.best??"N/A")+" ("+(m.bestLabels||"N/A")+"). Lowest: "+(m.worst??"N/A")+" ("+(m.worstLabels||"N/A")+"). Differences are observations, not attributed causes.");
    add("log",prefix+" | Individual sheep log",["Sheep","Start","Finish","Catch (s)","Shear (s)","Cycle (s)","Markers / notes"],m.sheep.map(e=>[
      e.number,formatReviewRunSnapshotEntryClock(run,e,"start"),formatReviewRunSnapshotEntryClock(run,e,"end"),reviewNumber(e.catchDuration),reviewNumber(e.shearDuration),reviewNumber(e.fullCycle),
      [getManualMarkersDisplayLabel(getConfirmedManualMarkersForEntry(e)),e.note].filter(Boolean).join(" / ")]));
    add("audit",prefix+" | Timing audit",["Official clock","Observation"],(run.timingNotes||[]).map(n=>[formatReviewRunDayClockSeconds(n.clock),n.message]));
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
  const toggle=summary=>{
    field("reviewExportSections").querySelectorAll("input").forEach(input=>{input.checked=!summary||REVIEW_SUMMARY.includes(input.value);});
  };
  field("reviewExportAll").onclick=()=>toggle(false);
  field("reviewExportSummary").onclick=()=>toggle(true);
  field("reviewExportGenerate").onclick=()=>{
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
      worker.postMessage(report);
    }catch(error){finish(error.message);}
  };
}
