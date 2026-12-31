// Use the same loopback fixture and synthetic portrait as passport_vision.cjs.
const {chromium}=require("playwright-core")
const {spawn}=require("node:child_process")
const {createInterface}=require("node:readline")
const assert=require("node:assert/strict")
const server=spawn(process.env.TEST_PYTHON||".venv/Scripts/python.exe",["-B","tests/transfer_server.py"],{stdio:["pipe","pipe","inherit"],windowsHide:true})
const messages=createInterface({input:server.stdout})[Symbol.asyncIterator]()
let browser
async function run(){
 const [port]=JSON.parse((await messages.next()).value)
 const origin="https://127.0.0.1:"+port
 browser=await chromium.launch({channel:"chrome",headless:true,args:["--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]})
 const ctx=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:"block"})
 const urls=[],unexpected=[],errors=[]
 let missing=false,editing=false
 // Routing disables HTTP cache, including on repeat visits.
 await ctx.route("**/*",route=>{
   const r=route.request(),u=new URL(r.url())
   const asset=/^\/static\/[\w./-]+$/.test(u.pathname)&&(!u.search||/^\?v=[\w.-]+$/.test(u.search))
   if(u.origin!==origin||r.method()!=="GET"||r.postDataBuffer()||u.search.length>120||
      (editing&&!asset)){
     unexpected.push([u.origin,r.method()])
     return route.abort()
   }
   urls.push(u.pathname)
   if(missing&&u.pathname.endsWith("/selfie.tflite"))return route.fulfill({status:404,body:""})
   return route.continue()
 })
 ctx.on("requestfailed",r=>{if(!missing)errors.push(new URL(r.url()).pathname)})
 ctx.on("response",r=>{if(!missing&&r.status()>=400)errors.push(r.status())})
 const p=await ctx.newPage()
 p.on("pageerror",e=>errors.push(e.message))
 p.on("console",m=>{if(!missing&&m.type()==="error")errors.push(m.text().slice(0,100))})
 const cdp=await ctx.newCDPSession(p)
 await cdp.send("Network.enable")
 await cdp.send("Network.setCacheDisabled",{cacheDisabled:true})
 const visit=async path=>{
   editing=false
   await p.goto(origin+path)
   editing=true
   await p.setInputFiles("#passportInput",process.env.TEST_PORTRAIT)
 }
 await visit("/remove-image-background")
 const segment=async()=>{
   await p.click("#removeBackground")
   await p.waitForFunction(()=>!downloadPhoto.disabled&&!afterPreview.hidden)
 }
 await segment()
 const download=async(selector,signature)=>{
   const [file]=await Promise.all([p.waitForEvent("download"),p.click(selector)])
   const data=require("node:fs").readFileSync(await file.path())
   assert(data.length>100)
   if(signature)assert.equal(data.subarray(0,4).toString(),signature)
   console.log(selector,data.length)
 }
 await download("#downloadPhoto")
 const resources=()=>urls.filter(u=>u.includes("passport-vision"))
 console.log("First segmentation",resources())
 const count=resources().length
 await p.setInputFiles("#passportInput",process.env.TEST_PORTRAIT)
 await segment()
 console.log("Repeat segmentation requests",resources().length-count)
 assert.equal(resources().length,count)
 await visit("/passport-size-photo-maker")
 await p.click("#checkQuality")
 await p.waitForFunction(()=>qualityResults.textContent.includes("One face detected"))
 console.log("Detection requests",resources().slice(count))
 await p.click("#createPassportPhoto")
 await download("#downloadPassportSingle")
 await download("#downloadPassportPdf","%PDF")
 for(const name of ["passport-vision.js","index.js","utils.js","face.tflite","selfie.tflite","litert_wasm_compat_internal.js","litert_wasm_compat_internal.wasm"])
   assert(resources().some(x=>x.endsWith("/"+name)),name)
 console.log("Errors before failure injection",errors)
 assert.deepEqual(errors,[])
 missing=true
 await visit("/remove-image-background")
 await p.click("#removeBackground")
 await p.waitForFunction(()=>!maskEditorWrap.hidden&&passportError.innerText.includes("manual"))
 assert.deepEqual(unexpected,[])
 assert.deepEqual(errors,[])
 console.log("Missing model exposed manual correction. No external requests or uploads.")
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server.stdin.end("stop\n")})
