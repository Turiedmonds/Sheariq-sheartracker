// Optional real Chromium test: node tests/browser.cjs (requires Playwright + Chromium).
const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const path=require("node:path");
async function main(){
  let chromium;
  try {({chromium}=require("playwright"));} catch {console.log("SKIP: Playwright not installed.");process.exitCode=77;return;}
  let browser;
  try {browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});}
  catch(error){
    if(/Executable doesn't exist|not found|No such file|Failed to launch/i.test(error.message)){console.log("SKIP: Chromium could not launch: "+error.message.split("\n")[0]);process.exitCode=77;return;}
    throw error;
  }
  const root=path.resolve(__dirname,"..");
  const mime={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".png":"image/png",".svg":"image/svg+xml"};
  const server=http.createServer((req,res)=>{
    const file=path.resolve(root,"."+new URL(req.url,"http://localhost").pathname.replace(/^\/$/,"/index.html"));
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
    res.writeHead(200,{"Content-Type":mime[path.extname(file)]||"application/octet-stream"});fs.createReadStream(file).pipe(res);
  });
  try{
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
    const errors=[];page.on("pageerror",error=>errors.push(error.message));
    await page.goto("http://127.0.0.1:"+server.address().port);
    await page.evaluate(()=>{
      elements.runType.value="8";elements.dayStartTimeInput.value="07:00";setSimulationMode(true);startRun();
      const snapshot=buildCompletedRunSnapshot();
      snapshot.sheep=[{number:1,effectiveElapsedSeconds:35,catchDuration:5,shearDuration:30,fullCycle:35}];
      snapshot.runLengthSeconds=7200;snapshot.effectiveElapsedSeconds=7200;snapshot.reviewTarget={cycle:40};
      appState.completedRuns=[snapshot];appState.latestCompletedRunSnapshot=snapshot;
      openReviewRunModal();
    });
    const win=page.locator("#reviewRunModalOverlay .review-workspace");
    await win.waitFor({state:"visible"});
    assert.ok((await win.boundingBox()).width>1300);
    const quality=win.locator(".review-metric").filter({hasText:"Latest Quality Rating"});
    assert.equal(await quality.locator(".review-metric-value").textContent(),"Not confirmed");
    const rate=win.getByRole("combobox",{name:"Average sheep period"});
    await rate.selectOption("15");
    assert.equal(await rate.locator("..").locator(".review-metric-value").textContent(),"0.13");
    await rate.selectOption("60");
    const max=page.locator("#reviewRunMax");await max.click();
    assert.ok(!(await win.evaluate(e=>e.classList.contains("review-maximized"))));
    let box=await win.boundingBox();
    await page.mouse.move(box.x+box.width-5,box.y+box.height-5);await page.mouse.down();
    await page.mouse.move(box.x+box.width-160,box.y+box.height-95,{steps:8});await page.mouse.up();
    assert.ok((await win.boundingBox()).width<box.width-80);
    box=await win.boundingBox();
    await page.mouse.move(box.x+100,box.y+18);await page.mouse.down();await page.mouse.move(box.x+145,box.y+43,{steps:6});await page.mouse.up();
    assert.ok((await win.boundingBox()).x>box.x+20);
    await page.locator("#reviewRunMin").click();await win.waitFor({state:"hidden"});
    await page.locator("#reviewRunRestore").click();await win.waitFor({state:"visible"});
    await max.click();
    const panel=win.locator('[data-panel-title="Performance / Run Summary"]');
    await panel.locator(".review-panel-help summary").click();
    assert.ok(await panel.locator(".review-panel-help p").isVisible());
    await panel.locator(".review-panel-help summary").click();
    await panel.locator(".review-panel-menu:not(.review-panel-help) summary").click();
    await panel.locator('select').first().selectOption("3");
    await panel.locator(".review-panel-menu:not(.review-panel-help) summary").click();
    await win.locator(".completed-review-options summary").click();
    await win.getByRole("button",{name:"Zoom out review"}).click();
    assert.equal(await win.evaluate(e=>e.style.getPropertyValue("--review-zoom")),"0.95");
    await win.getByRole("button",{name:"Reset review zoom"}).click();
    await win.locator(".completed-review-options summary").click();
    assert.equal(await win.evaluate(e=>e.style.getPropertyValue("--review-zoom")),"1");
    assert.equal(await panel.getAttribute("data-span"),"3");
    assert.equal(await page.evaluate(()=>reviewPanelConfig("Performance / Run Summary").span),3);
    const pen=win.locator('[data-panel-title="Pen Refill Planner"]');
    const help=win.locator('[data-panel-title="Trend Flags"] .review-panel-help summary');
    const bounds=await pen.boundingBox();await help.click();
    assert.equal(Math.round((await pen.boundingBox()).width),Math.round(bounds.width));
    await help.click();
    assert.ok(await pen.evaluate(e=>e.scrollWidth<=e.clientWidth+2));
    const quarters=win.locator('[data-panel-title="15-minute results"]');
    await quarters.getByRole("combobox",{name:"15-minute chart view"}).selectOption("difference");
    assert.ok(await quarters.locator(".review-diff-row").count());
    assert.equal(await quarters.locator(".review-diff-axis span").count(),5);
    await quarters.getByRole("combobox",{name:"15-minute chart view"}).selectOption("cumulative");
    assert.ok(await quarters.getByText("Cumulative difference from target (sheep)",{exact:true}).isVisible());
    await quarters.getByRole("combobox",{name:"15-minute chart view"}).selectOption("count");
    await quarters.locator(".review-detail summary").first().click();
    assert.ok(await quarters.locator("table").first().isVisible());
    await quarters.locator(".review-run-section-collapse").click();
    assert.ok(!(await quarters.locator(".review-run-section-body").isVisible()));
    await quarters.locator(".review-run-section-collapse").click();
    assert.equal(await win.locator('[data-panel-title="Other Events & Notes"]').count(),0);
    const canvas=win.locator(".review-pace-canvas");
    await canvas.scrollIntoViewIfNeeded();
    await page.waitForTimeout(100);
    assert.ok(await canvas.evaluate(e=>e.width>=Math.round(e.getBoundingClientRect().width)-1));
    const before=await page.evaluate(()=>JSON.stringify(appState.completedRuns[0]));
    await page.evaluate(()=>{handleMotorOn();});await page.waitForTimeout(150);await page.evaluate(()=>handleMotorOff());
    assert.equal(await page.evaluate(()=>JSON.stringify(appState.completedRuns[0])),before);
    await page.setViewportSize({width:700,height:800});
    assert.equal(await win.locator(".completed-review-grid").evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(" ").length),1);
    await win.getByRole("button",{name:"Export PDF"}).click();
    await page.locator("#reviewExportSummary").click();
    const downloadPromise=page.waitForEvent("download",{timeout:30000});
    await page.locator("#reviewExportGenerate").click();
    const download=await downloadPromise;
    assert.match(download.suggestedFilename(),/run-1\.pdf$/);
    assert.equal(await download.failure(),null);
    const popupPromise=page.waitForEvent("popup");
    await page.evaluate(()=>openLiveTv());
    const tv=await popupPromise;
    await tv.setViewportSize({width:1920,height:1080});
    await tv.waitForFunction(()=>!document.getElementById("screen").classList.contains("stale"));
    assert.equal(await tv.locator("#simulation").count(),0);
    assert.equal(await tv.locator("#theme svg use").getAttribute("href"),"#tv-icon-theme");
    assert.equal(await tv.locator("#fullscreen svg use").getAttribute("href"),"#tv-icon-fullscreen");
    await page.evaluate(()=>{const last=appState.sheep.at(-1);if(last){last.manualMarkers=[{type:"drink"},{type:"cutter"}];}});
    await tv.waitForFunction(()=>document.querySelectorAll("#log .icon-drink,#log .icon-cutter").length>=2);
    assert.equal(await tv.locator("#log .icon-drink").first().getAttribute("aria-label"),"Drink");
    await tv.locator("#theme").click();
    assert.equal(await tv.locator("html").getAttribute("data-theme"),"light");
    assert.equal(await tv.locator("header .brand-light").isVisible(),true);
    assert.equal(await tv.locator("header .brand-dark").isVisible(),false);
    assert.ok(await tv.locator("header .brand-light").evaluate(e=>e.complete&&e.naturalWidth>0));
    await tv.locator("#theme").click();
    assert.equal(await tv.locator("html").getAttribute("data-theme"),"dark");
    assert.equal(await tv.locator(".graph h2").textContent().then(t=>t.includes("Event")),false);
    assert.equal(await tv.locator("header .tv-brand img:visible").count(),1);
    assert.equal(await tv.locator("header .brand-dark").isVisible(),true);
    assert.ok(await tv.locator("header .brand-dark").evaluate(e=>e.complete&&e.naturalWidth>0));
    assert.ok(await tv.locator("#clock").evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>parseFloat(getComputedStyle(document.getElementById("event")).fontSize)*1.7));
    assert.ok(await tv.locator(".summary article>h2").first().evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=21&&parseInt(getComputedStyle(e).fontWeight)>=600));
    assert.match(await tv.locator('link[rel="icon"]').getAttribute("href"),/favicon-96x96.png/);
    assert.equal(await tv.locator(".target-top label").first().textContent(),"Time gained / lost");
    assert.equal(await tv.locator("#official").textContent(),"—");
    assert.ok((await tv.locator("#countdown").getAttribute("class")).includes("hero"));
    assert.equal(await tv.locator(".reminders > div").count(),2);
    assert.ok(await tv.locator("#clock").evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>50));
    assert.ok(await tv.locator(".panels article").evaluateAll(cards=>cards.every(c=>c.scrollHeight<=c.clientHeight+2)));
    assert.ok(await tv.locator(".graph").evaluate(c=>c.scrollHeight<=c.clientHeight+2));
    assert.ok(await tv.locator("#pace").evaluate(c=>c.clientHeight>=110));
    assert.equal(await tv.locator("#runAhead").textContent(),await page.locator("#runTargetPosition").textContent());
    assert.equal(await tv.locator("#dailyFastest").textContent(),await page.evaluate(()=>dashboardDailyExtremes.fastest.seconds.toFixed(3)+" s"));
    // Generate a completed sheep with a known faster total, without waiting for a real shear.
    await page.evaluate(()=>{
      const best=calculateLivePerformanceExtremes().fastest;
      const quicker=best.fullCycle/2;
      const now=recordNow();
      appState.currentCycle.motorOn=true;appState.currentCycle.shearStart=now-quicker*900;
      appState.currentCycle.catchStart=now-quicker*1000;
      handleMotorOff();
    });
    await tv.locator("#fastestHighlight").waitFor({state:"visible"});
    assert.equal(await tv.locator("#dailyFastest").textContent(),await tv.locator("#highlightTime").textContent());
    assert.ok(await tv.locator("#fastestHighlight").evaluate(h=>{
      const r=h.getBoundingClientRect(),strip=h.parentElement.getBoundingClientRect();
      return r.top>=strip.top-1&&r.bottom<=strip.bottom+1;
    }));
    const gained=await tv.locator("#runAhead").textContent();
    await tv.waitForTimeout(300);
    assert.equal(await tv.locator("#runAhead").textContent(),gained);
    await tv.locator("#fastestHighlight").waitFor({state:"hidden",timeout:7000});


    for(const [width,height] of [[1920,1080],[1280,720],[1024,768]]){
      await tv.setViewportSize({width,height});
      await tv.waitForFunction(()=>{const r=document.getElementById("screen").getBoundingClientRect();return r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1;});
    }
    // Check stress content without interfering with the live dashboard/TV pair.
    const preview=await browser.newPage({viewport:{width:1920,height:1080}});
    await preview.goto("http://127.0.0.1:"+server.address().port+"/tv.html");
    await preview.evaluate(()=>{
      put("event","Paerata Whitespurs 2024 — long record attempt title");put("clock","12:59:59 PM");
      put("runAhead","1234.567 s gained","good");put("runProjected","178 / 177");
      put("targetCatch","Not reachable");put("targetMargin","1m 27s after the bell");
      put("finalCatch","12:59:45 PM");put("finalCatchMargin","15s before bell","good");
      put("paceDifference","0.378 s faster");put("pen","16");put("penUntil","REFILL NOW");
      document.querySelector(".refill-count").classList.add("refill-compact");
      put("nextFillAmount","15 sheep (−1)");put("nextFill","Sheep 123: in 6m 45s · 12:51:58 PM");
      put("refillAdvice","Normal refills");put("finalRefill","Forecast in final 30 min");
      put("avgTotal","40.300 s");put("required","40.678 s");put("avgCatch","5.935 s");put("avgShear","34.365 s");
      put("catchTrend","↓ 0.123 s faster · last 5");put("shearTrend","↑ 0.456 s slower · last 5");
      put("timed","112");put("dayTimed","112");put("dayTarget","Target: 706");put("projected","714");
      put("dailyFastest","33.420 s");put("dailyFastestDetail","Sheep #46 · Run 1");
      put("dailySlowest","58.254 s");put("dailySlowestDetail","Sheep #61 · Run 1");
    });
    // Top and middle strips are centered; bottom titles are left aligned, with no overlap and no
    // extra grid rows, at 1080p, 720p and letterboxed non-widescreen sizes.
    await preview.evaluate(()=>{
      document.getElementById("screen").classList.remove("stale");
      put("paceFast",100);put("paceSlow",129);
      put("dayRating","Day average: 10.90 · Warnings: 1");
      document.getElementById("log").innerHTML=Array.from({length:5},(_,i)=>'<tr><td>'+(112-i)+'</td><td>5.579</td><td>33.462</td><td>39.041</td></tr>').join("");
    });
    let graphHeight;
    for(const theme of ["dark","light"]){
      await preview.evaluate(theme=>applyTheme(theme),theme);
      for(const [width,height] of [[1920,1080],[1280,720],[1024,768],[2560,1440]]){
        await preview.setViewportSize({width,height});
        await preview.waitForFunction(()=>{const r=document.getElementById("screen").getBoundingClientRect();return r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1;});
        const layout=await preview.evaluate(()=>{
          const rect=selector=>document.querySelector(selector).getBoundingClientRect();
          const centre=r=>(r.left+r.right)/2;
          const headers=[...document.querySelectorAll(".summary article>h2,.panels article>h2,.bottom article>h2")];
          const centred=headers.slice(0,8).every(h=>{
            const card=h.parentElement.getBoundingClientRect();
            const title=h.querySelector(".panel-title")||h;
            return Math.abs(centre(title.getBoundingClientRect())-centre(card))<2&&
              getComputedStyle(h).textAlign==="center"&&
              getComputedStyle(h).backgroundColor!==getComputedStyle(h.parentElement).backgroundColor&&
              parseFloat(getComputedStyle(h).borderBottomWidth)>0;
          });
          const leftAligned=headers.slice(8).every(h=>{
            const title=h.querySelector(".panel-title");
            const card=h.parentElement;
            const scale=card.getBoundingClientRect().width/card.offsetWidth;
            return getComputedStyle(h).textAlign==="left"&&Math.abs(title.getBoundingClientRect().left-card.getBoundingClientRect().left-16*scale)<2;
          });
          const fontKey=h=>{const s=getComputedStyle(h);return [s.fontFamily,s.fontSize,s.fontWeight,s.lineHeight].join("|");};
          return {centred,leftAligned,sameFont:headers.every(h=>fontKey(h)===fontKey(headers[0])),headerCount:headers.length,
            brandCentered:Math.abs(centre(rect(".tv-brand"))-centre(rect("#screen")))<2,
            clockCentered:Math.abs(centre(rect(".clock-block label"))-centre(rect("#clock")))<2,
            logoSeparate:rect(".event-block").right<=rect(".tv-brand").left&&rect(".tv-brand").right<=rect(".header-right").left,
            graphLegendSeparate:rect(".graph .panel-title").right<=rect(".graph h2>small").left,
            recordsSeparate:rect(".graph .panel-title").right<=rect(".daily-extremes").left&&rect(".daily-extremes").right<=rect(".graph h2>small").left,
            recordsFit:[...document.querySelectorAll(".daily-stat")].every(e=>e.scrollWidth<=e.clientWidth+2),
            recordsInset:[...document.querySelectorAll(".daily-stat")].every(e=>getComputedStyle(e).backgroundColor!==getComputedStyle(e.closest("h2")).backgroundColor&&parseFloat(getComputedStyle(e).borderRadius)>0),
            recordsSecondary:parseFloat(getComputedStyle(document.getElementById("dailyFastest")).fontSize)<parseFloat(getComputedStyle(document.querySelector(".graph h2")).fontSize),
            logLegendSeparate:rect(".log .panel-title").right<=rect(".log h2 small").left,
            graphHeight:document.getElementById("pace").clientHeight,
            clipping:[...document.querySelectorAll(".summary article,.panels article,.bottom article")].filter(c=>c.scrollHeight>c.clientHeight+2||c.scrollWidth>c.clientWidth+2).map(c=>c.className)};
        });
        assert.equal(layout.headerCount,10);
        assert.ok(layout.centred&&layout.leftAligned&&layout.sameFont&&layout.brandCentered&&layout.clockCentered&&layout.logoSeparate&&layout.graphLegendSeparate&&layout.recordsSeparate&&layout.recordsFit&&layout.recordsInset&&layout.recordsSecondary&&layout.logLegendSeparate,JSON.stringify(layout));
        assert.deepEqual(layout.clipping,[],theme+" "+width+"x"+height);
        assert.ok(layout.graphHeight>=150);
        if(graphHeight===undefined)graphHeight=layout.graphHeight;
        assert.equal(layout.graphHeight,graphHeight,"Graph space remains fixed across modes/sizes");
      }
    }
    await preview.close();
    // Exercise both actual browser windows and their independent paint loops.
    await page.evaluate(()=>{if(appState.currentCycle.motorOn)handleMotorOff();});
    await tv.waitForFunction(()=>frameAnchor?.phase==="catch");
    const samples=await tv.evaluate(()=>new Promise(resolve=>{
      const values=[];let frames=0;
      function step(){values.push(document.getElementById("current").textContent);if(++frames<12)requestAnimationFrame(step);else resolve(values);}
      requestAnimationFrame(step);
    }));
    assert.ok(new Set(samples).size>5,"TV digits should move between feed replies");
    await page.evaluate(()=>handleMotorOn());
    await tv.waitForFunction(()=>frameAnchor?.phase==="shear");
    const catchText=await tv.locator("#catchNow").textContent();
    await tv.waitForTimeout(250);
    assert.equal(await tv.locator("#catchNow").textContent(),catchText);
    await page.evaluate(()=>setPaused(true));
    await tv.waitForFunction(()=>lastData?.phase==="paused"&&!DisplayClock.moving(frameAnchor));
    assert.equal(await tv.locator("#current").textContent(),await page.locator("#currentTotalSheepTime").textContent());
    assert.equal(await tv.locator("#catchNow").textContent(),await page.locator("#currentCatch").textContent());
    assert.equal(await tv.locator("#shearNow").textContent(),await page.locator("#currentShear").textContent());
    await page.evaluate(()=>correctClock(3));
    await tv.waitForTimeout(300);
    assert.equal(await tv.locator("#clock").textContent(),await page.locator("#dayClock").textContent());
    await page.evaluate(()=>{setPaused(false);handleMotorOff();});
    await tv.waitForFunction(()=>frameAnchor?.phase==="catch");
    await page.evaluate(()=>finishRunAndEnterBreak());
    await tv.waitForFunction(()=>document.getElementById("screen").classList.contains("break-mode"));
    assert.equal(await tv.locator(".break-panel").isVisible(),true);
    assert.equal(await tv.locator(".reminders").isVisible(),false);
    await page.evaluate(()=>removeEventListener("message",handleLiveTvRequest));
    await tv.waitForFunction(()=>document.getElementById("screen").classList.contains("stale"));
    assert.match(await tv.locator("#connection").textContent(),/delayed/i);
    await tv.waitForFunction(()=>document.getElementById("connectionTitle").textContent.includes("disconnected"),{},{timeout:12000});
    await page.evaluate(()=>addEventListener("message",handleLiveTvRequest));
    await tv.locator("#reconnect").click();
    await tv.waitForFunction(()=>!document.getElementById("screen").classList.contains("stale"));
    await tv.reload();
    await tv.waitForFunction(()=>!document.getElementById("screen").classList.contains("stale"));
    await tv.close();
    assert.deepEqual(errors,[]);
    console.log("Browser review window controls, responsive grid, saved layout, snapshot isolation and PDF download passed.");
  }finally{await browser.close();server.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
