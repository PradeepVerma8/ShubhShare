// Local fixture only. Deny all external navigation, including subresources.
const {spawn}=require("node:child_process")
const {once}=require("node:events")
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict")
const {chromium}=require("playwright-core")
async function run(){
 const output=process.env.TEST_SHOTS
 fs.mkdirSync(output,{recursive:true})
 const server=spawn(".venv/Scripts/python.exe",["-B","tests/transfer_server.py"],{windowsHide:true})
 server.stderr.pipe(process.stderr)
 let browser
 try {
 const url="https://127.0.0.1:"+JSON.parse((await once(server.stdout,"data"))[0])[0]+"/"
 browser=await chromium.launch({channel:"chrome",args:["--proxy-server=http://127.0.0.1:1","--disable-extensions"]})
 const page=await browser.newPage({ignoreHTTPSErrors:true})
 await assert.rejects(page.goto("https://probe.invalid/"),/ERR_PROXY_CONNECTION_FAILED/)
 await page.route("**/*",r=>r.request().url().startsWith(url)?r.continue():r.abort())
 await page.addInitScript(()=>{
   window.shifts=[]
   new PerformanceObserver(l=>l.getEntries().forEach(e=>{if(!e.hadRecentInput)shifts.push([e.value,e.sources.map(s=>s.node?.className)])})).observe({type:"layout-shift",buffered:true})
 })
 await page.goto(url)
 assert.equal(await page.locator("script[src*=googlesyndication]").count(),0)
 for(const theme of ["light","dark"])for(const width of [320,360,375,390,412,480,768,1024,1280,1366,1440,1920]){
   await page.evaluate(t=>localStorage.setItem("quickshare-theme",t),theme)
   await page.setViewportSize({width,height:width===1024?480:850})
   for(const route of ["","passport","image-compressor"]){
    await page.goto(url+route)
    await page.waitForTimeout(340)
    console.log(route||"home",width,theme,JSON.stringify(await page.evaluate(()=>[document.documentElement.scrollWidth,shifts,document.querySelector(".ss-qe-banner img")?.currentSrc?.split("/").pop()])))
    if([360,768,1440].includes(width))await page.screenshot({path:path.join(output,(route||"home")+theme+width+".png")})
   }
 }
 await browser.close()
 for(const device of ["desktop","mobile"])for(let i=0;i<Number(process.argv[2]);i++){
   const file=path.resolve(output,device+i+".json")
   const args=[require.resolve("lighthouse/cli/index.js"),url,"--quiet","--output=json","--output-path="+file,"--chrome-flags=--headless --ignore-certificate-errors --disable-extensions --proxy-server=http://127.0.0.1:1",...(i===0?["--save-assets"]:[]),...(device==="desktop"?["--preset=desktop"]:[])]
   const child=spawn(process.execPath,args,{stdio:"inherit",windowsHide:true,cwd:output})
   assert.equal((await once(child,"exit"))[0],0)
   const result=JSON.parse(fs.readFileSync(file))
   assert(result.audits["network-requests"].details.items.every(r=>r.url.startsWith(url)||r.url.startsWith("data:")))
   console.log(device,i,result.categories.performance.score)
 }
 } finally {await browser?.close();server.stdin.end("stop\n")}
}
run().catch(e=>{console.error(e);process.exitCode=1})
