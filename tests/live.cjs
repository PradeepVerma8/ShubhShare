// Run with playwright-core on NODE_PATH and the project's HTTPS fixture.
const {chromium}=require("playwright-core")
const {spawn}=require("node:child_process")
const {createInterface}=require("node:readline")
const fs=require("node:fs"), path=require("node:path"), assert=require("node:assert/strict")
const server=spawn(process.env.TEST_PYTHON||".venv/Scripts/python.exe",["-B","tests/transfer_server.py"],{stdio:["pipe","pipe","inherit"],windowsHide:true})
const messages=createInterface({input:server.stdout})[Symbol.asyncIterator]()
const errors=[]
let browser
async function run(){
 const [port]=JSON.parse((await messages.next()).value)
 const home="https://127.0.0.1:"+port
 // The offline resolver can also block Chrome's local peer names. Keep
 // normal mDNS as the default and allow a same-host diagnostic run.
 const localPeerArgs=process.env.TEST_LOCAL_PEERS==="1"?["--disable-features=WebRtcHideLocalIpsWithMdns"]:[]
 browser=await chromium.launch({channel:"chrome",headless:true,args:[...localPeerArgs,"--disable-extensions","--disable-background-networking","--disable-gpu","--renderer-process-limit=6","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]})
 const metrics=[]
 async function measure(label,pages){
    const values=await Promise.all(pages.map(p=>p.evaluate(()=>performance.memory?.usedJSHeapSize||0)))
    if(values.some(Boolean)) metrics.push([label,Math.round(values.reduce((a,b)=>a+b,0)/1048576)])
 }
 async function page(url,view={}){
    const ctx=await browser.newContext({...view,ignoreHTTPSErrors:true,permissions:["clipboard-read","clipboard-write"]})
    await ctx.route("**/*",route=>route.request().url().startsWith(home)?route.continue():route.abort())
    const p=await ctx.newPage()
    p.setDefaultTimeout(120000)
    p.on("console",message=>{
        if(message.type()==="error" && !message.text().includes("net::ERR_FAILED")) errors.push(message.text().split("https:")[0].slice(0,100))
    })
    p.on("pageerror",e=>{console.error(e.message);errors.push(e.message)})
    p.on("response",r=>{if(r.status()>=400) errors.push("HTTP "+r.status()+" "+new URL(r.url()).pathname)})
    p.on("request",r=>{
        if(r.method()==="POST" && (new URL(r.url()).pathname!=="/transfer/live/api" ||
            r.postData()?.includes("sample0.bin") || r.postDataBuffer().length>16384)) errors.push("unexpected upload")
    })
    await p.goto(url)
    return p
 }
 const audit=async (markers,expire=false)=>{
    server.stdin.write(JSON.stringify({live:true,markers,expire})+"\n")
    return JSON.parse((await messages.next()).value)
 }
 const before=await audit([])
 const s=await page(home+"/send?mode=direct")
 await s.addInitScript(()=>{
    window.tones=[]
    const orig=AudioContext.prototype.createOscillator
    AudioContext.prototype.createOscillator=function(){
        const o=orig.call(this), start=o.start.bind(o)
        o.start=(...args)=>{window.tones.push(o.frequency.value);start(...args)}
        return o
    }
 })
 const data=[Buffer.alloc(Number(process.env.LIVE_MB||2)*1024*1024+13,123),Buffer.from("sample document")]
 await s.waitForSelector("#browseBtn")
 await s.waitForSelector("#secureQR canvas")
 const original=await s.innerText("#pairCode")
 assert.match(original,/^[0-9]{6}$/)
 await s.click("#copyLink")
 const initial=await s.evaluate(()=>navigator.clipboard.readText())
 await s.reload()
 await s.waitForSelector("#secureQR canvas")
 assert.match(await s.innerText("#pairCode"),/^[0-9]{6}$/)
 assert.equal(await s.innerText("#liveNote"),"")
 assert(await s.isVisible("#browseBtn"))
 await s.setInputFiles("#files",data.map((buffer,i)=>({buffer,name:"sample"+i+".bin",mimeType:"application/octet-stream"})))
 assert.equal(await s.locator("#msToggle,#msSingle,#msGenerate").count(),0)
 await s.waitForSelector("#secureQR canvas")
 await s.click('[data-ms="sound"]')
 if((await s.innerText('[data-ms="sound"]')).trim()==="Sound OFF")await s.click('[data-ms="sound"]')
 await s.click('[data-ms="copy"]')
 const link=await s.evaluate(()=>navigator.clipboard.readText())
 assert.notEqual(link,initial)
 assert(link.startsWith(home+"/transfer/live#"))
 await s.addScriptTag({url:home+"/static/vendor/jsqr/jsQR.js"})
 const decoded=await s.evaluate(()=>{
   const c=document.querySelector("#secureQR canvas")
   return jsQR(c.getContext("2d").getImageData(0,0,c.width,c.height).data,c.width,c.height)?.data
 })
 assert(decoded===link)
 console.log("automatic QR decoded")
 if(process.env.TEST_LIVE_LAYOUT){
    await s.evaluate(()=>scrollTo(0,0))
    for(const width of [320,390,768,1366]){
        await s.setViewportSize({width,height:width===768?1024:870})
        for(const mode of ["light","dark"]){
            await s.evaluate(mode=>window.setQuickShareTheme(mode),mode)
            await s.waitForTimeout(400)
            assert(await s.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"overflow "+width)
            for(const id of ["copy","sound","locked","stop"]){
                assert(await s.locator('[data-ms="'+id+'"] svg').isVisible(),id)
            }
            await s.screenshot({path:path.join(process.env.TEST_LIVE_LAYOUT,"send-"+width+"-"+mode+".png"),fullPage:true})
        }
    }
    await s.click('[data-ms="sound"]')
    assert.equal(await s.evaluate(()=>localStorage.getItem("ms-muted")),"yes")
    const receiver=await page(home+"/receive")
    await receiver.fill("#connection-code",original)
    await receiver.click("#connectDevice")
    await receiver.getByText("Connected · Waiting for sender").waitFor()
    await s.waitForFunction(()=>document.querySelectorAll("#msPeople article").length===1)
    await receiver.evaluate(()=>{
        const decrypt=SubtleCrypto.prototype.decrypt
        let once=true
        SubtleCrypto.prototype.decrypt=function(opts,key,bytes){
            if(once && opts.name==="AES-GCM"){
                once=false
                bytes[bytes.length-1]^=1
            }
            return decrypt.call(this,opts,key,bytes)
        }
    })
    await s.click("#uploadBtn")
    await receiver.getByText("File integrity check failed.",{exact:true}).waitFor()
    assert.equal(await s.locator("#msNotice p").count(),0)
    await receiver.click("#msAction")
    await receiver.getByText("Received Successfully",{exact:true}).waitFor()
    assert.equal(await s.locator("#msNotice p").count(),1)
    assert.equal(await s.evaluate(()=>window.tones.filter(f=>f===1320).length),0)
    const restore=()=>s.evaluate(async()=> (await (await fetch("/transfer/live/api",{method:"POST",
      headers:{"Content-Type":"application/json","X-Transfer-CSRF":document.body.dataset.transferCsrf},
      body:JSON.stringify({op:"restore"})})).json()))
    const beforeReload=await restore()
    await s.reload()
    await s.waitForFunction(()=>document.querySelector("#msCount").innerText.includes("0/10"))
    assert.notEqual((await restore()).room,beforeReload.room)
    await s.click('[data-ms="stop"]')
    await s.waitForFunction(()=>document.querySelector("#msLive").hidden)
    assert.equal((await audit([])).active,0)
    assert.deepEqual(errors,[])
    console.log("Layouts, corruption rejection, retry, mute, refresh and stop passed")
    return
 }
 const pages=[]
 const downloads=new Map()
 async function join(i){
    const p=await page(link,i<2?{isMobile:true,hasTouch:true,viewport:{width:i?768:375,height:920}}:{})
    pages.push(p)
    downloads.set(p,0)
    p.on("download",()=>downloads.set(p,downloads.get(p)+1))
    assert.equal(await p.isChecked("#msAuto"),false)
    await p.waitForSelector("#msNote")
    console.log(i,await p.innerText("#msNote"))
    return p
 }
 async function verify(p){
    try{await p.getByText("Received Successfully",{exact:true}).waitFor()}
    catch(e){console.log("state",await p.innerText("#msNote"),await s.innerText("#msStats"),await s.innerText("#msPeople"));throw e}
    assert.equal(downloads.get(p),0)
    if(p===pages[0]){
        for(const theme of ["light","dark"]){
            await p.evaluate(t=>document.documentElement.dataset.theme=t,theme)
            for(const width of [320,360,375,390,414,768,1024,1366,1920]){
                await p.setViewportSize({width,height:850})
                assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
                    document.getElementById("msAuto").offsetWidth>0 &&
                    document.querySelector("#msSaves a svg").getBoundingClientRect().width>0))
            }
        }
    }
    for(let i=0;i<2;i++){
        const a=p.locator("#msSaves a").nth(i)
        assert.equal(await a.getAttribute("download"),"sample"+i+".bin")
        const dl=p.waitForEvent("download")
        await a.click()
        assert(fs.readFileSync(await (await dl).path()).equals(data[i]))
    }
 }
 const last=await page(home+"/receive")
 if(process.env.LIVE_MB){
    const a=await join(0), b=await join(1)
    await s.waitForFunction(()=>document.querySelectorAll("#msPeople article").length===2)
    await a.evaluate(()=>{
        const send=RTCDataChannel.prototype.send
        window.resumedAt=[]
        RTCDataChannel.prototype.send=function(d){
            if(typeof d==="string" && JSON.parse(d).publicKey) window.resumedAt.push(JSON.parse(d).offset)
            if(typeof d==="string" && JSON.parse(d).proof && !window.interrupted){
                window.interrupted=true
                window.dispatchEvent(new Event("offline"))
                this.close()
                return
            }
            return send.call(this,d)
        }
    })
    // Keep signaling unavailable past the old two-retry cutoff.
    await a.evaluate(()=>{
        const fetch=window.fetch.bind(window)
        window.outages=0
        window.fetch=(url,options)=>{
            if(window.interrupted && String(url).endsWith("/live/api") && window.outages<3){
                window.outages++
                return Promise.reject(new TypeError("Offline"))
            }
            return fetch(url,options)
        }
    })
    await s.click("#uploadBtn")
    await a.waitForFunction(()=>window.interrupted)
    await b.waitForSelector("#msProgress:not([hidden])")
    await audit([],true)
    await a.waitForFunction(()=>window.outages===3)
    await a.evaluate(()=>window.dispatchEvent(new Event("online")))
    await last.goto(link)
    await last.getByText(/QR Code Expired/).waitFor()
    await Promise.all([verify(a),verify(b)])
    assert.equal(await a.evaluate(()=>window.resumedAt[1]),1024*1024)
    assert.equal(await s.locator("#msNotice p").count(),2)
    assert.deepEqual(errors,[])
    console.log("Two large transfers, interrupted part recovery and expiry passed")
    return
 }
 const simultaneous=process.env.LIVE_SIMULTANEOUS==="1"
 if(simultaneous){
    await Promise.all(Array.from({length:10},(_,i)=>join(i)))
 }else{
    const first=await join(0)
    await s.waitForSelector("#msPeople article")
    await s.click("#uploadBtn")
    await verify(first)
    assert(await s.isVisible("#secureQR canvas"))
    console.log("first complete")
    for(let i=1;i<10;i++) await join(i)
 }
 await s.waitForFunction(()=>document.querySelectorAll("#msPeople article").length===10)
 if(simultaneous) await s.click("#uploadBtn")
 else assert.equal(await s.isVisible("#msBulk"),false)
 await s.waitForFunction(()=>document.querySelector("#msCount").innerText.includes("10/10"))
 await last.goto(link)
 await last.getByText("Receiver Limit Reached").waitFor()
 await Promise.all(pages.slice(simultaneous?0:1,10).map(verify))
 assert.equal(await s.locator("#msNotice p").count(),10)
 assert.equal(await s.evaluate(()=>window.tones.filter(f=>f===1320).length),12)
 assert(await s.isVisible("#addSelection"))
 assert(await s.isHidden("#uploadSpeed"))
 assert.match(await s.innerText("#sendingName"),/sample1.bin/)
 await measure("after receipt",[s,...pages])
 console.log("10 verified, eleventh blocked",metrics)
 const extra=Buffer.from("independent follow-up files")
 await pages[0].evaluate(()=>document.getElementById("msAuto").click())
 assert.equal(await pages[0].isChecked("#msAuto"),false)
 await pages[0].check("#msAuto")
 const optedIn=pages[0].waitForEvent("download")
 const chooser=s.waitForEvent("filechooser")
 await s.click("#addSelection")
 await (await chooser).setFiles({name:"follow-up.txt",mimeType:"text/plain",buffer:extra})
 await s.click("#uploadBtn")
 await Promise.all(pages.map(async p=>{
    const a=p.locator("#msSaves a").nth(2)
    await a.waitFor()
    assert.equal(await a.getAttribute("download"),"follow-up.txt")
    const dl=p===pages[0]?optedIn:p.waitForEvent("download")
    if(p!==pages[0]){
        assert.equal(downloads.get(p),2)
        await a.click()
    }
    assert(fs.readFileSync(await (await dl).path()).equals(extra))
    await p.getByText("Received Successfully",{exact:true}).waitFor()
    assert.equal(await p.locator("#msSaves a").count(),3)
 }))
 await s.waitForFunction(()=>document.querySelectorAll("#msPeople progress[value='100']").length===10)
 assert.equal(await s.evaluate(()=>window.tones.filter(f=>f===1320).length),24)
 assert.match(await s.innerText("#sendingName"),/follow-up.txt/)
 assert(await s.isHidden("#uploadSpeed"))
 console.log("One opted-in and nine manual follow-up downloads verified")
 const markers=["sample0.bin","sample document",link.split(".").at(-1)]
 const after=await audit(markers)
 assert.equal(after.files,before.files)
 assert.equal(after.uploads,0)
 assert.equal(after.leak,false)
 for(const p of [s,...pages]){
    const stored=await p.evaluate(async()=>JSON.stringify([sessionStorage,localStorage,await indexedDB.databases(),await caches.keys()]))
    assert(!markers.some(m=>stored.includes(m)))
 }
 await audit([],true)
 await s.waitForTimeout(36000)
 assert.equal((await audit(markers)).active,0)
 console.log("No uploads, new stored files, markers in logs or abandoned rooms")
 assert.deepEqual(errors,[])
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server.stdin.end("stop\n")})
