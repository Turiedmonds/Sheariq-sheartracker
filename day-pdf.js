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
      const pick=label=>overview.body.find(r=>r[0]===label);
      const highlights=[pick("Timed sheep")||pick("Sheep timed"),pick("Official accepted")||pick("Accepted by referees"),pick("Run target")||pick("Day target")].filter(Boolean);
      if(highlights.length) {
        room(20);const width=(182-4*(highlights.length-1))/highlights.length;
        highlights.forEach(([label,value],i)=>{
          const x=14+i*(width+4);
          pdf.setFillColor(240,244,248).roundedRect(x,y,width,18,2,2,"F");
          pdf.setFont("helvetica","normal").setFontSize(8).setTextColor(...muted);pdf.text(text(label),x+3,y+5);
          pdf.setFont("helvetica","bold").setFontSize(17).setTextColor(...ink);pdf.text(text(value),x+3,y+13);
        });y+=24;
      }
    }
  }
  function drawChart(chart) {
    const values=chart.rows.flatMap(row=>row.values).filter(Number.isFinite);
    if(!values.length){line(chart.title+": No measured data available.",9,false,muted);return;}
    const maximum=Math.max(1,...values);
    const perPage=chart.series.length>1?9:14;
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
        pdf.setTextColor(...muted).text(text(series.label),legendX+5,y+1);
        legendX+=pdf.getTextWidth(text(series.label))+14;
      }
      for(const fraction of [0,.5,1]){
        const pos=bottom-fraction*plotHeight;
        pdf.setDrawColor(220,227,234).setLineWidth(.2).line(startX,pos,startX+plotWidth,pos);
        pdf.setFontSize(7).setTextColor(...muted).text((maximum*fraction).toFixed(1),23,pos+1,{align:"right"});
      }
      const col=plotWidth/chunk.length;
      for(const [i,row] of chunk.entries()){
        const bw=Math.min(8,(col-3)/chart.series.length);
        const middle=startX+(i+.5)*col;
        for(const [j,value] of row.values.entries()){
          const x=middle-(chart.series.length*bw)/2+j*bw;
          const color=j===0&&row.tone?colors[row.tone]:colors[chart.series[j].color];
          if(Number.isFinite(value)) {
            const height=Math.max(0,value/maximum*plotHeight);
            if(height>0)pdf.setFillColor(...(color||blue)).rect(x+.4,bottom-height,bw-.8,height,"F");
            pdf.setFontSize(6.5).setTextColor(...ink).text(String(Number(value.toFixed(1))),x+bw/2,bottom-height-1,{align:"center"});
          } else pdf.setFontSize(6).setTextColor(...muted).text("N/A",x+bw/2,bottom-1,{align:"center"});
        }
        pdf.setFontSize(7).setTextColor(...muted).text(text(row.label),middle,bottom+4,{align:"center"});
      }
      y=bottom+10;
    }
  }
  for(const section of report.sections) {
    if(section.newPage && y>30)page();
    room(section.charts?.length ? 90 : 25);
    line(section.title,13,true);
    if(section.description)line(section.description,9,false,muted);
    for(const chart of section.charts||[])drawChart(chart);
    if(section.columns?.length) {
      room(18);
      pdf.autoTable({
        startY:y-1,head:[section.columns.map(text)],
        body:section.body.length?section.body.map(row=>row.map(text)):[["No recorded data",...Array(section.columns.length-1).fill("")]],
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
