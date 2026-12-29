// Local worker: shared run, day and comparison report models. No network calls.
"use strict";
importScripts("./vendor/jspdf.umd.min.js","./vendor/jspdf.plugin.autotable.min.js");
self.applyPlugin(self.jspdf.jsPDF);

function buildDayPdf(report) {
  const pdf=new self.jspdf.jsPDF({unit:"mm",format:"a4",compress:true});
  const ink=[41,38,36],muted=[104,97,93],red=[165,48,62],charcoal=[98,90,84];
  const colors={charcoal,blue:charcoal,good:[35,128,95],bad:[192,68,68],amber:[173,118,31],slate:[170,161,154],burgundy:[134,60,71],teal:[134,60,71],neutral:charcoal};
  const text=value=>String(value??"N/A").replace(/^—$/,"N/A").replaceAll("−","-").replace(/\s*—\s*/g,": ").replace(/\s*–\s*/g," to ")
    .normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^\x20-\xff\n‘’“”•…]/g,"?");
  let y=30;
  const page=()=>{pdf.addPage();y=30;};
  const room=height=>{if(y+height>271)page();};
  const line=(value,size=10,bold=false,color=ink)=>{
    pdf.setFont("helvetica",bold?"bold":"normal").setFontSize(size).setTextColor(...color);
    const lines=pdf.splitTextToSize(text(value),182);
    room(lines.length*size*.43+2);pdf.text(lines,14,y);y+=lines.length*size*.43+2;
  };
  if(report.title) {
    line(report.title,24,true);
    line(report.event+" | "+report.date,11,false,muted);
    line(report.heading,9,false,muted);
    const overview=report.sections.find(s=>s.title.includes("Performance overview")||s.title==="Record day");
    if(overview) {
      const pick=(...labels)=>overview.body.find(r=>labels.includes(r[0]));
      const highlights=[pick("Total Sheep Shorn","Timed sheep","Sheep timed"),pick("Rejects"),pick("Official Count","Official accepted","Accepted by referees"),pick("Latest Quality Rating"),pick("Run Target Status","Run target","Day target")].filter(Boolean);
      if(highlights.length) {
        room(24);const width=(182-4*(highlights.length-1))/highlights.length;
        highlights.forEach(([label,value],i)=>{
          const x=14+i*(width+4),parts=text(value).split(" (");
          pdf.setFillColor(245,242,239).roundedRect(x,y,width,22,2,2,"F");
          pdf.setFont("helvetica","normal").setFontSize(7.5).setTextColor(...muted);
          while(pdf.getTextWidth(text(label))>width-6&&pdf.getFontSize()>6)pdf.setFontSize(pdf.getFontSize()-.25);
          pdf.text(text(label),x+3,y+5);
          const targetStatus=pick("Run Target Status"),delta=targetStatus?Number(String(targetStatus[1]).split(" (")[0]):NaN;
          const tone=(label==="Run Target Status"||label==="Total Sheep Shorn")&&Number.isFinite(delta)?(delta>=0?colors.good:colors.bad):ink;
          pdf.setFont("helvetica","bold").setFontSize(14).setTextColor(...tone);
          while(pdf.getTextWidth(parts[0])>width-6&&pdf.getFontSize()>8)pdf.setFontSize(pdf.getFontSize()-.5);
          pdf.text(pdf.splitTextToSize(parts[0],width-6),x+3,y+12);
          if(parts[1]){pdf.setFont("helvetica","normal").setFontSize(7).setTextColor(...muted);pdf.text(pdf.splitTextToSize(parts[1].replace(/\)$/,""),width-6),x+3,y+18);}
        });y+=28;
      }
    }
  }
  function drawPace(chart){
    if(!chart.rows.length){line("No recorded sheep pace.",9,false,muted);return;}
    room(83);line(chart.title+" (seconds per sheep)",10,true);
    const left=25,w=134,top=y+5,h=44,bottom=top+h;
    const min=chart.domain.min,max=chart.domain.max;
    const px=t=>left+t/chart.end*w,py=v=>bottom-(v-min)/(max-min)*h;
    for(let i=0;i<=4;i++){const v=min+(max-min)*i/4,p=py(v);pdf.setDrawColor(229,225,220).setLineWidth(.2).line(left,p,left+w,p);pdf.setFontSize(7).setTextColor(...muted).text(v.toFixed(1),23,p+1,{align:"right"});}
    const step=[60,300,900,1800,3600].find(n=>chart.end/n<=6)||7200;for(let t=0;t<=chart.end;t+=step){pdf.setTextColor(...muted).text(Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0"),px(t),bottom+4,{align:"center"});}
    pdf.setDrawColor(208,200,190).setLineWidth(.15).setLineDashPattern([.8,1.2],0);
    for(let t=900;t<chart.end;t+=900)pdf.line(px(t),top,px(t),bottom);
    pdf.setLineDashPattern([],0);
    const average=rows=>rows.length?rows.reduce((sum,r)=>sum+r.values[0],0)/rows.length:null;
    const references=[
      ["Required",chart.required,colors.amber,[1.5,1]],["Run avg",average(chart.rows),ink,[2,1]],
      ["Faster avg",chart.required>0?average(chart.rows.filter(r=>r.values[0]<=chart.required)):null,colors.good,[.8,1]],
      ["Slower avg",chart.required>0?average(chart.rows.filter(r=>r.values[0]>chart.required)):null,colors.bad,[.8,1]]
    ].filter(r=>Number.isFinite(r[1])&&r[1]>=min&&r[1]<=max).sort((a,b)=>py(a[1])-py(b[1]));
    let labelY=top-4;
    for(const r of references){pdf.setDrawColor(...r[2]).setLineWidth(.25).setLineDashPattern(r[3],0).line(left,py(r[1]),left+w,py(r[1])).setLineDashPattern([],0);r[4]=Math.max(py(r[1]),labelY+4);labelY=r[4];}
    for(const r of references){const ly=r[4]-Math.max(0,labelY-bottom);pdf.setDrawColor(...r[2]).line(left+w,py(r[1]),left+w+2,ly);pdf.setFontSize(6.5).setTextColor(...r[2]).text(r[0]+" "+r[1].toFixed(3),left+w+3,ly+1);}
    chart.rows.forEach((r,i)=>{
      const color=colors[r.tone]||charcoal;
      if(i){const prev=chart.rows[i-1];pdf.setDrawColor(...color).setLineWidth(.18).line(px(prev.elapsed),py(prev.values[0]),px(r.elapsed),py(r.values[0]));}
      pdf.setFillColor(...color).circle(px(r.elapsed),py(r.values[0]),chart.rows.length>120?.48:.7,"F");for(const [j,marker] of (r.markerStyles||[]).entries()){
        const rad=.9+j*.32;pdf.setDrawColor(marker.borderColor||marker.color).setLineWidth(.22);
        if(marker.shape==="square")pdf.rect(px(r.elapsed)-rad,py(r.values[0])-rad,rad*2,rad*2,"S");
        else pdf.circle(px(r.elapsed),py(r.values[0]),rad,"S");
      }
    });
    pdf.setFontSize(8).setTextColor(...colors.good).text("On / faster",left,bottom+9);
    pdf.setTextColor(...colors.bad).text("Slower",left+29,bottom+9);
    pdf.setTextColor(...colors.amber).text("Required",left+49,bottom+9);
    pdf.setTextColor(...ink).text("Run average",left+73,bottom+9);
    const markerStyles=[...new Map(chart.rows.flatMap(r=>r.markerStyles||[]).map(m=>[m.key,m])).values()];
    let legendX=left,legendY=bottom+15;
    for(const m of markerStyles){
      const label=text(m.label),length=pdf.getTextWidth(label)+8;
      if(legendX+length>195){legendX=left;legendY+=5;}
      pdf.setDrawColor(m.borderColor||m.color).setLineWidth(.4);
      if(m.shape==="square")pdf.rect(legendX,legendY-2,2,2,"S");else pdf.circle(legendX+1,legendY-1,1,"S");
      pdf.setTextColor(...muted).text(label,legendX+4,legendY);legendX+=length;
    }
    y=legendY+5;
  }
  function drawDifference(chart){
    const maxValue=Math.max(.001,...chart.rows.map(r=>Math.abs(r.values[0]??0)));
    const base=10**Math.floor(Math.log10(maxValue)),max=[1,2,5,10].map(n=>n*base).find(n=>n>=maxValue*(1-1e-12))||10*base;
    const rowHeight=3.5;
    room(20+chart.rows.length*rowHeight);line(chart.title+" (sheep)",10,true);
    const mid=105,span=65,top=y+5;
    for(const fraction of [-1,-.5,0,.5,1]){
      const x=mid+fraction*span,value=max*fraction;
      pdf.setDrawColor(222,217,212).setLineWidth(.15).line(x,top-1,x,top+chart.rows.length*rowHeight);
      pdf.setFontSize(7).setTextColor(...muted).text((value>0?"+":"")+Number(value.toPrecision(5)),x,top-3,{align:"center"});
    }
    pdf.setDrawColor(...colors.amber).setLineWidth(.25).setLineDashPattern([1,1],0).line(mid,top-3,mid,top+chart.rows.length*rowHeight).setLineDashPattern([],0);
    chart.rows.forEach((r,i)=>{
      const v=r.values[0],py=top+i*rowHeight;
      pdf.setFontSize(8).setTextColor(...ink).text(text(r.label),15,py+2);
      if(Number.isFinite(v)){
        const width=Math.abs(v)/max*span;
        pdf.setFillColor(...(v<0?colors.bad:colors.good)).rect(v<0?mid-width:mid,py-1,width,3,"F");
        pdf.setTextColor(...(v<0?colors.bad:colors.good)).text((v>0?"+":"")+v.toFixed(3),190,py+2,{align:"right"});
      }else pdf.setTextColor(...muted).text("N/A",190,py+2,{align:"right"});
    });
    y=top+chart.rows.length*rowHeight+3;line("Zero = on target | Negative: behind | Positive: ahead",8,false,muted);
  }
  function drawChart(chart) {
    if(chart.kind==="difference"){drawDifference(chart);return;}
    if(chart.kind==="line"){drawPace(chart);return;}
    const values=chart.rows.flatMap(row=>row.values).filter(Number.isFinite);
    if(!values.length){line(chart.title+": No measured data available.",9,false,muted);return;}
    const maximum=Math.max(1,...values)*1.12;
    const perPage=chart.kind==="targetBars"?12:chart.series.length>1?10:20;
    for(let offset=0;offset<chart.rows.length;offset+=perPage) {
      const chunk=chart.rows.slice(offset,offset+perPage);
      room(64);
      line(chart.title+" ("+chart.unit+")"+(chart.rows.length>perPage?" | "+(offset+1)+" to "+(offset+chunk.length):""),10,true);
      // Shared zero-baseline scale across continuation charts.
      const startX=25,plotWidth=170,top=y+5,plotHeight=chart.kind==="targetBars"?26:36,bottom=top+plotHeight;
      let legendX=25;
      pdf.setFontSize(8);
      const legend=chart.kind==="targetBars"?[{label:"On / above target",color:"good"},{label:"Below target",color:"bad"},{label:"Required"+(chunk.every(r=>r.values[1]===chunk[0].values[1])&&Number.isFinite(chunk[0].values[1])?": "+chunk[0].values[1].toFixed(3):""),color:"amber"},...(chunk.some(r=>r.tone==="neutral")?[{label:"No target",color:"charcoal"}]:[])]:chart.pairedColors?[{label:"Before",color:"slate"},{label:"After: faster",color:"good"},{label:"After: slower",color:"bad"},{label:"After: unchanged",color:"charcoal"}]:chart.series;
      for(const series of legend) {
        if(series.color==="amber"&&chart.kind==="targetBars")pdf.setDrawColor(...colors.amber).setLineDashPattern([1.5,1],0).line(legendX,y,legendX+4,y).setLineDashPattern([],0);
        else pdf.setFillColor(...(colors[series.color]||charcoal)).rect(legendX,y-1,3,3,"F");
        pdf.setTextColor(...muted).text(text(series.label),legendX+5,y+1);
        legendX+=pdf.getTextWidth(text(series.label))+10;
      }
      for(const fraction of [0,.5,1]){
        const pos=bottom-fraction*plotHeight;
        pdf.setDrawColor(229,225,220).setLineWidth(.2).line(startX,pos,startX+plotWidth,pos);
        pdf.setFontSize(7).setTextColor(...muted).text((maximum*fraction).toFixed(1),23,pos+1,{align:"right"});
      }
      const col=plotWidth/chunk.length;
      for(const [i,row] of chunk.entries()){
        const bw=Math.min(8,(col-3)/(chart.kind==="targetBars"?1:chart.series.length));
        const middle=startX+(i+.5)*col;
        for(const [j,value] of row.values.entries()){
          if(chart.kind==="targetBars"&&j===1){
            if(Number.isFinite(value)){const py=bottom-value/maximum*plotHeight;pdf.setDrawColor(...colors.amber).setLineDashPattern([1.5,1],0).line(startX+i*col,py,startX+(i+1)*col,py).setLineDashPattern([],0);}continue;
          }
          const x=middle-((chart.kind==="targetBars"?1:chart.series.length)*bw)/2+j*bw;
          const color=chart.pairedColors&&j===1?colors[!Number.isFinite(row.values[0])||!Number.isFinite(value)||Math.abs(value-row.values[0])<.0005?"neutral":value<row.values[0]?"good":"bad"]:j===0&&row.tone?colors[row.tone]:colors[chart.series[j].color];
          if(Number.isFinite(value)) {
            const height=Math.max(0,value/maximum*plotHeight);
            if(height>0)pdf.setFillColor(...(color||charcoal)).rect(x+.4,bottom-height,bw-.8,height,"F");
            pdf.setFontSize(6.5).setTextColor(...ink).text(chart.digits!=null?value.toFixed(chart.digits):String(Number(value.toFixed(1))),x+bw/2,bottom-height-1,{align:"center"});
          } else pdf.setFontSize(6).setTextColor(...muted).text("N/A",x+bw/2,bottom-1,{align:"center"});
        }
        pdf.setFontSize(7).setTextColor(...muted).text(text(row.label),middle,bottom+4,{align:"center"});
      }
      y=bottom+10;
    }
  }
  for(const section of report.sections) {
    if(section.newPage && y>30)page();
    room(section.charts?.length ? (section.columns?.length?Math.min(180,82+section.body.length*7):90) : Math.min(90,20+section.body.length*6));
    line(section.title,13,true);
    if(section.description)line(section.description,9,false,muted);
    for(const chart of section.charts||[])drawChart(chart);
    if(section.columns?.length) {
      room(18);
      pdf.autoTable({
        startY:y-1,head:[section.columns.map(text)],
        body:section.body.length?section.body.filter(row=>section!==report.sections.find(s=>s.title.includes("Performance overview")||s.title==="Record day")||!["Total Sheep Shorn","Run Target Status","Official Count","Rejects","Latest Quality Rating"].includes(row[0])).map(row=>row.map(text)):[["No recorded data",...Array(section.columns.length-1).fill("")]],
        margin:{top:27,left:14,right:14,bottom:18},theme:"striped",rowPageBreak:"avoid",
        pageBreak:section.title.includes("15-Minute Results")?"avoid":"auto",
        styles:{fontSize:section.title.includes("Individual sheep log")?8:section.title.includes("15-Minute Results")?7.8:8.5,cellPadding:section.title.includes("Individual sheep log")||section.title.includes("15-Minute Results")?1.15:1.8,overflow:"linebreak",textColor:ink},
        alternateRowStyles:{fillColor:[248,246,243]},headStyles:{fillColor:ink,textColor:255},
        columnStyles:section.columns.length===2?{0:{cellWidth:55,fontStyle:"bold"}}:{},
        didParseCell(data){
          if(data.section!=="body")return;
          const value=String(data.cell.raw||"");
          // Direction only when explicitly reported as a measured timing change.
          if(/^[\d.]+ s faster$/.test(value))data.cell.styles.textColor=colors.good;
          if(/^[\d.]+ s slower$/.test(value))data.cell.styles.textColor=colors.bad;
          const header=section.columns[data.column.index],row=data.row.raw;
          const number=Number(value),ref=Number(row[2]);
          let tone=section.cellTones?.[data.row.index]?.[data.column.index]||null;
          if(section.title.includes("15-Minute Results")&&header==="Difference"&&value!=="N/A"&&Number.isFinite(number))tone=number>=0?"good":"bad";
          if(section.title.includes("Performance Averages")&&header==="Average (s)"&&Number.isFinite(number)&&row[2]!=="N/A"&&ref>0)tone=number<=ref?"good":"bad";
          if(tone==="good"||tone==="bad"){data.cell.styles.textColor=colors[tone];data.cell.styles.fontStyle="bold";data.cell.styles.fillColor=tone==="good"?[225,240,231]:[250,231,229];}
        }
      });
      y=pdf.lastAutoTable.finalY+10;
    }
  }
  const pages=pdf.getNumberOfPages();
  for(let i=1;i<=pages;i++) {
    pdf.setPage(i);
    pdf.setFillColor(...ink).rect(0,0,210,20,"F");pdf.setFillColor(...red).rect(0,20,210,1.2,"F");
    pdf.setFont("helvetica","bold").setFontSize(12).setTextColor(255);
    if(report.logo?.ram&&report.logo?.word){
      pdf.setFillColor(255,255,255).roundedRect(14,2,52,11,1,1,"F");
      pdf.addImage(report.logo.ram,"PNG",15,3,13,9,"ram");
      pdf.addImage(report.logo.word,"PNG",30,5,34,6.74,"word");
    }else pdf.text("SHEAR iQ",14,9);
    pdf.setFontSize(9).text("PERFORMANCE REPORT",196,9,{align:"right"});
    pdf.setFont("helvetica","normal").setFontSize(8);
    pdf.text(text(report.event).slice(0,72),14,17);
    pdf.text(text(report.date),196,17,{align:"right"});
    pdf.setDrawColor(222,217,212).line(14,282,196,282);
    pdf.setTextColor(...muted);pdf.text("Shear Tracker | Official record clock | N/A means unavailable",14,288);
    pdf.text("Page "+i+" of "+pages,196,288,{align:"right"});
  }
  return pdf.output("arraybuffer");
}

self.onmessage=event=>{
  const bytes=buildDayPdf(event.data);
  self.postMessage(bytes,[bytes]);
};
