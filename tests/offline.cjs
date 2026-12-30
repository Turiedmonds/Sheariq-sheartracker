const vm=require("node:vm");
const fs=require("node:fs");
const assert=require("node:assert/strict");
const origin="http://localhost:8080";
const files=new Map(),listeners={};
const cache={
  async addAll(requests){
    for (const request of requests) {
      const path=new URL(request.url).pathname;
      files.set(path,fs.readFileSync(path==="/"?"index.html":"."+path));
    }
  },
  async match(request){return files.get(new URL(request.url||request,origin).pathname)}
};
const code=fs.readFileSync("sw.js","utf8");
const scope={
  self:{addEventListener:(name,f)=>listeners[name]=f,skipWaiting:async()=>{},location:{origin},clients:{claim:async()=>{}}},
  URL,Request:class extends Request { constructor(url,opts){super(new URL(url,origin),opts)} },
  fetch:async()=>{throw Error("server unavailable")},
  caches:{open:async()=>cache,keys:async()=>["unrelated-cache"],delete:()=>assert.fail("unrelated cache deleted")}
};
vm.runInNewContext(code,scope);
async function test(){
  for(const event of ["install","activate"])await new Promise((waitUntil)=>listeners[event]({waitUntil}));
  const main=fs.readFileSync("script.js","utf8");
  assert.ok(main.includes(code.match(/sheariq-shear-tracker-v\d+/)[0]));
  for(const path of ["index.html","connection.html","tv.html","tv-display.js","display-clock.js","tv.css","analysis.js","review-ui.js","day-pdf.js","script.js","styles.css","vendor/jspdf.umd.min.js",
    "vendor/jspdf.plugin.autotable.min.js","assets/SHEAR_iQ_logo_black.png","assets/SHEAR_iQ_logo_white.png","assets/favicon-96x96.png",...JSON.parse(fs.readFileSync("manifest.json")).icons.map(i=>i.src)]){
    let response;
    listeners.fetch({request:new Request(origin+"/"+path),respondWith:promise=>response=promise});
    assert.deepEqual(await response,fs.readFileSync(path));
  }
  listeners.fetch({request:new Request("http://localhost:5000/shelly"),respondWith:()=>assert.fail("Cached motor request")});
  console.log("Offline worker simulation passed. All assets local, PDF available and motor requests uncached.");
}
test().catch(error=>{console.error(error);process.exitCode=1});
