// Local worker: shared run, day and comparison report models. No network calls.
"use strict";
importScripts("./vendor/jspdf.umd.min.js","./vendor/jspdf.plugin.autotable.min.js");
self.applyPlugin(self.jspdf.jsPDF);

function buildDayPdf(report) {
  const pdf=new self.jspdf.jsPDF({unit:"mm",format:"a4",compress:true});
  const ink=[31,43,57],muted=[82,98,113],red=[165,48,62],blue=[72,120,166];
  const colors={blue,good:[35,128,95],bad:[192,68,68],amber:[198,154,64],slate:[135,151,170],teal:[37,131,119],neutral:blue};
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
      const highlights=[pick("Total Sheep Shorn","Timed sheep","Sheep timed"),pick("Run Target Status","Run target","Day target"),pick("Official Count","Official accepted","Accepted by referees"),pick("Rejects")].filter(Boolean);
      if(highlights.length) {
        room(24);const width=(182-4*(highlights.length-1))/highlights.length;
        highlights.forEach(([label,value],i)=>{
          const x=14+i*(width+4),parts=text(value).split(" (");
          pdf.setFillColor(240,244,248).roundedRect(x,y,width,22,2,2,"F");
          pdf.setFont("helvetica","normal").setFontSize(7.5).setTextColor(...muted);pdf.text(text(label),x+3,y+5);
          pdf.setFont("helvetica","bold").setFontSize(14).setTextColor(...(label==="Run Target Status"&&parts[0].startsWith("+")?colors.good:label==="Run Target Status"&&parts[0].startsWith("-")?colors.bad:ink));
          pdf.text(pdf.splitTextToSize(parts[0],width-6),x+3,y+12);
          if(parts[1]){pdf.setFont("helvetica","normal").setFontSize(7).setTextColor(...muted);pdf.text(pdf.splitTextToSize(parts[1].replace(/\)$/,""),width-6),x+3,y+18);}
        });y+=28;
      }
    }
  }
  function drawPace(chart){
    if(!chart.rows.length){line("No recorded sheep pace.",9,false,muted);return;}
    room(66);line(chart.title+" (seconds per sheep)",10,true);
    const left=25,w=170,top=y+5,h=44,bottom=top+h;
    const min=chart.domain.min,max=chart.domain.max;
    const px=t=>left+t/chart.end*w,py=v=>bottom-(v-min)/(max-min)*h;
    for(let i=0;i<=4;i++){const v=min+(max-min)*i/4,p=py(v);pdf.setDrawColor(220,227,234).setLineWidth(.2).line(left,p,left+w,p);pdf.setFontSize(7).setTextColor(...muted).text(v.toFixed(1),23,p+1,{align:"right"});}
    for(let i=0;i<=4;i++){const t=chart.end*i/4;pdf.setTextColor(...muted).text(Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0"),px(t),bottom+4,{align:"center"});}
    if(chart.required>0){pdf.setDrawColor(...colors.amber).setLineDashPattern([1.5,1],0).line(left,py(chart.required),left+w,py(chart.required)).setLineDashPattern([],0);}
    chart.rows.forEach((r,i)=>{
      const color=colors[r.tone]||blue;
      if(i){const prev=chart.rows[i-1];pdf.setDrawColor(...color).setLineWidth(.18).line(px(prev.elapsed),py(prev.values[0]),px(r.elapsed),py(r.values[0]));}
      pdf.setFillColor(r.markerColor||("#"+color.map(n=>n.toString(16).padStart(2,"0")).join(""))).circle(px(r.elapsed),py(r.values[0]),chart.rows.length>120?.48:.7,"F");
    });
    pdf.setFontSize(8).setTextColor(...colors.good).text("On / faster",left,bottom+9);
    pdf.setTextColor(...colors.bad).text("Slower",left+29,bottom+9);
    pdf.setTextColor(...colors.amber).text("Required",left+49,bottom+9);
    y=bottom+15;
  }
  function drawChart(chart) {
    if(chart.kind==="line"){drawPace(chart);return;}
    const values=chart.rows.flatMap(row=>row.values).filter(Number.isFinite);
    if(!values.length){line(chart.title+": No measured data available.",9,false,muted);return;}
    const maximum=Math.max(1,...values);
    const perPage=chart.kind==="targetBars"?12:chart.series.length>1?10:20;
    for(let offset=0;offset<chart.rows.length;offset+=perPage) {
      const chunk=chart.rows.slice(offset,offset+perPage);
      room(64);
      line(chart.title+" ("+chart.unit+")"+(chart.rows.length>perPage?" | "+(offset+1)+" to "+(offset+chunk.length):""),10,true);
      // Shared zero-baseline scale across continuation charts.
      const startX=25,plotWidth=170,top=y+5,plotHeight=36,bottom=top+plotHeight;
      let legendX=25;
      pdf.setFontSize(8);
      for(const series of chart.series) {
        pdf.setFillColor(...(colors[series.color]||blue)).rect(legendX,y-1,3,3,"F");
        const legendLabel=chart.kind==="targetBars"&&series.label==="Required"&&chunk.every(r=>r.values[1]===chunk[0].values[1])&&Number.isFinite(chunk[0].values[1])?"Required: "+chunk[0].values[1].toFixed(3):series.label;
        pdf.setTextColor(...muted).text(text(legendLabel),legendX+5,y+1);
        legendX+=pdf.getTextWidth(text(legendLabel))+14;
      }
      for(const fraction of [0,.5,1]){
        const pos=bottom-fraction*plotHeight;
        pdf.setDrawColor(220,227,234).setLineWidth(.2).line(startX,pos,startX+plotWidth,pos);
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
          const color=j===0&&row.tone?colors[row.tone]:colors[chart.series[j].color];
          if(Number.isFinite(value)) {
            const height=Math.max(0,value/maximum*plotHeight);
            if(height>0)pdf.setFillColor(...(color||blue)).rect(x+.4,bottom-height,bw-.8,height,"F");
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
        body:section.body.length?section.body.filter(row=>section!==report.sections.find(s=>s.title.includes("Performance overview"))||!["Total Sheep Shorn","Run Target Status","Official Count","Rejects"].includes(row[0])).map(row=>row.map(text)):[["No recorded data",...Array(section.columns.length-1).fill("")]],
        margin:{top:27,left:14,right:14,bottom:18},theme:"striped",rowPageBreak:"avoid",
        styles:{fontSize:8.5,cellPadding:1.8,overflow:"linebreak",textColor:ink},
        alternateRowStyles:{fillColor:[242,246,249]},headStyles:{fillColor:ink,textColor:255},
        columnStyles:section.columns.length===2?{0:{cellWidth:55,fontStyle:"bold"}}:{},
        didParseCell(data){
          if(data.section!=="body")return;
          const value=String(data.cell.raw||"");
          // Direction only when explicitly reported as a measured timing change.
          if(/^[\d.]+ s faster$/.test(value))data.cell.styles.textColor=colors.good;
          if(/^[\d.]+ s slower$/.test(value))data.cell.styles.textColor=colors.bad;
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
    pdf.text("SHEAR iQ",14,9);pdf.setFontSize(9).text("PERFORMANCE REPORT",196,9,{align:"right"});
    pdf.setFont("helvetica","normal").setFontSize(8);
    pdf.text(text(report.event).slice(0,72),14,15);
    pdf.text(text(report.date),196,15,{align:"right"});
    pdf.setDrawColor(210,219,226).line(14,282,196,282);
    pdf.setTextColor(...muted);pdf.text("Shear Tracker | Official record clock | N/A means unavailable",14,288);
    pdf.text("Page "+i+" of "+pages,196,288,{align:"right"});
  }
  return pdf.output("arraybuffer");
}

self.onmessage=event=>{
  const bytes=buildDayPdf(event.data);
  self.postMessage(bytes,[bytes]);
};
