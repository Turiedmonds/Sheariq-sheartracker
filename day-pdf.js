// The PDF libraries and report data stay on the operating laptop.
"use strict";
importScripts("./vendor/jspdf.umd.min.js","./vendor/jspdf.plugin.autotable.min.js");
self.applyPlugin(self.jspdf.jsPDF);

function buildDayPdf(report) {
  const pdf=new self.jspdf.jsPDF({unit:"mm",format:"a4",compress:true});
  const ink=[20,51,71],teal=[18,102,106];
  // Built-in Helvetica only supports Western Latin characters.
  const text=value=>String(value??"—").replaceAll("−","-").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .replace(/[^\x20-\xff\n–—‘’“”•…]/g,"?");
  let y=30;
  for (const section of report.sections) {
    if (section.newPage || y>250) {
      pdf.addPage();
      y=30;
    }
    pdf.setFont("helvetica","bold").setFontSize(14).setTextColor(...ink);
    pdf.text(text(section.title),14,y);
    pdf.autoTable({
      startY:y+3,head:[section.columns.map(text)],body:section.body.map(row=>row.map(text)),
      margin:{top:27,left:14,right:14,bottom:18},theme:"striped",rowPageBreak:"avoid",
      styles:{fontSize:8.5,cellPadding:1.7,overflow:"linebreak",textColor:ink},
      alternateRowStyles:{fillColor:[240,246,247]},
      headStyles:{fillColor:teal,textColor:255},
      columnStyles:section.columns.length===2 ? {0:{cellWidth:55,fontStyle:"bold"}} : {}
    });
    y=pdf.lastAutoTable.finalY+9;
  }
  const pages=pdf.getNumberOfPages();
  for(let i=1;i<=pages;i++) {
    pdf.setPage(i);
    pdf.setFillColor(...ink).rect(0,0,210,20,"F");
    pdf.setFont("helvetica","bold").setFontSize(11).setTextColor(255);
    pdf.text("SHEAR iQ    /    "+text(report.event).slice(0,54),14,9);
    pdf.text(text(report.date),196,9,{align:"right"});
    pdf.setFont("helvetica","normal").setFontSize(8);
    pdf.text(text(report.heading),14,15);
    pdf.setTextColor(...ink);
    pdf.text("Shear Tracker   /   Record day     ·     Times use the record clock",14,288);
    pdf.text(i+" / "+pages,196,288,{align:"right"});
  }
  return pdf.output("arraybuffer");
}

self.onmessage=event=>{
  const bytes=buildDayPdf(event.data);
  self.postMessage(bytes,[bytes]);
};
