process.env.TEST_LEGACY_TRANSFER = "1" // Exercise the pre-unification client against unchanged legacy routes.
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
 browser=await chromium.launch({channel:"chrome",headless:true,args:["--disable-extensions","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]})
 const metrics=[]
 async function measure(label,pages){
    const values=await Promise.all(pages.map(p=>p.evaluate(()=>performance.memory?.usedJSHeapSize||0)))
    if(values.some(Boolean)) metrics.push([label,Math.round(values.reduce((a,b)=>a+b,0)/1048576)])
 }
 async function page(url,view={}){
    const ctx=await browser.newContext({...view,ignoreHTTPSErrors:true,permissions:["clipboard-read","clipboard-write"]})
    await ctx.route("**/*",route=>route.request().url().startsWith(home)?route.continue():route.abort())
    const p=await ctx.newPage()
    p.setDefaultTimeout(90000)
    p.on("console",message=>{
        if(message.type()==="error" && !message.text().includes("net::ERR_FAILED")) errors.push(message.text().split("https:")[0].slice(0,100))
    })
    p.on("pageerror",e=>{console.error(e.message);errors.push(e.message)})
    p.on("response",r=>{if(r.status()>=400) errors.push("HTTP "+r.status()+" "+new URL(r.url()).pathname)})
    await p.goto(url)
    return p
 }
 const s=await page(home+"/send")
 const data=[Buffer.alloc(8*1024*1024,123),Buffer.from("sample document")]
 await s.waitForSelector("#browseBtn")
 await s.setInputFiles("#files",data.map((buffer,i)=>({buffer,name:"sample"+i+".bin",mimeType:"application/octet-stream"})))
 await s.waitForSelector("#selected li")
 await s.check("#msToggle")
 await s.uncheck("#msSound")
 assert.equal(await s.evaluate(()=>localStorage.getItem("ms-muted")),"yes")
 await s.check("#msSound")
 assert.equal(await s.evaluate(()=>localStorage.getItem("ms-muted")),"no")
 await s.uncheck("#msManual")
 await s.check("#msManual")
 await s.check("#msSingle")
 assert.equal(await s.locator("#selected li").count(),2)
 await s.check("#msToggle")
 await s.click("#msGenerate")
 await s.waitForTimeout(3000)
 console.log(await s.innerText("#msNote"))
 await s.waitForSelector("#msQr canvas")
 await s.click('[data-ms="copy"]')
 const link=await s.evaluate(()=>navigator.clipboard.readText())
 assert(link.startsWith(home+"/transfer/multi#"))
 await s.addScriptTag({url:home+"/static/vendor/jsqr/jsQR.js"})
 const decoded=await s.evaluate(()=>{
   const c=document.querySelector("#msQr canvas")
   return jsQR(c.getContext("2d").getImageData(0,0,c.width,c.height).data,c.width,c.height)?.data
 })
 assert(decoded===link)
 console.log("QR decoded")
 const contexts=[]
 for(let i=0;i<11;i++) {
    const mobile=i<2?{isMobile:true,hasTouch:true,viewport:{width:i?768:375,height:920}}:{}
    const p=await page(link,mobile)
    if(i<2)assert(await p.evaluate(()=>innerWidth>=document.documentElement.scrollWidth))
    contexts.push(p)
 }
 await measure("before join",[s,...contexts])
 await Promise.all(contexts.slice(0,10).map(p=>p.click("#msAction")))
 await s.waitForFunction(()=>document.querySelectorAll("#msPeople article").length===10)
 await s.click('[data-ms="approveAll"]')
 await s.waitForFunction(()=>document.querySelector("#msCount").innerText.includes("10/10"))
 await contexts[10].click("#msAction")
 await contexts[10].getByText(/Receiver Limit Reached/).waitFor()
 console.log("10 accepted, 11th blocked")
 await contexts[0].getByRole("button",{name:"Download",exact:true}).waitFor()
 await contexts[0].reload()
 await contexts[0].waitForSelector("#scanPair")
 await contexts[0].goto(link)
 await contexts[0].getByRole("button",{name:"Reconnect"}).click()
 await contexts[0].getByRole("button",{name:"Download",exact:true}).waitFor()
 assert.equal(await s.innerText("#msCount"),"Receivers: 10/10")
 let lost=false
 const received=[]
 await contexts[1].route("**/transfer/multi/api",async route=>{
    const body=route.request().postDataJSON()
    if(body.op==="chunk" && body.index===0){
        received.push(body.part)
        if(body.part===1 && !lost){lost=true;return route.abort()}
    }
    return route.continue()
 })
 console.log("Refresh restored")
 const out=path.join(require("node:os").tmpdir(),"ms-shots")
 fs.mkdirSync(out,{recursive:true})
 for(const width of [320,375,390,425,768,1024,1366,1920]){
   await s.setViewportSize({width,height:920}); await s.evaluate(()=>window.scrollTo(0,0))
   for(const theme of ["dark","light"]){
     await s.evaluate(t=>document.documentElement.dataset.theme=t,theme)
     await s.screenshot({path:path.join(out,width+theme+".png"),fullPage:true})
     if(!await s.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)) errors.push("overflow "+width)
   }
 }
 console.log("layouts",errors)
 await measure("paired",[s,...contexts])
 // Slow down only one connection and verify that the others still finish.
 let release, otherFinished=false
 const gate=new Promise(resolve=>release=resolve)
 await contexts[9].route("**/transfer/multi/api",async route=>{
    const data=route.request().postDataJSON()
    if(data.op==="chunk" && data.index===0 && data.part===1) {
        await gate
        assert(otherFinished)
    }
    return route.continue()
 })
 await Promise.all(contexts.slice(0,10).map(async(p,i)=>{
    for(const expected of data){
      await p.getByRole("button",{name:"Download",exact:true}).waitFor()
      console.log("starting",i,expected.length)
      const [download]=await Promise.all([p.waitForEvent("download"),p.getByRole("button",{name:"Download",exact:true}).click()]).catch(async err=>{console.error(i,await p.innerText("#msNote"));throw err})
      assert.equal(download.suggestedFilename(),"sample"+data.indexOf(expected)+".bin")
      assert(fs.readFileSync(await download.path()).equals(expected))
    }
    await p.getByText("Transfer Completed Successfully.").waitFor()
    if(i!==9 && !otherFinished){
        otherFinished=true
        await measure("first complete",[s,...contexts])
        release()
    }
    console.log("verified",i)
 }))
 await s.waitForFunction(()=>document.querySelector("#msStats").innerText.includes("10 completed"))
 assert.equal(await s.locator("#msPeople article").count(),0)
 assert(await s.isHidden("#msNames"))
 assert.equal(await s.locator("#msSharedFiles li").count(),0)
 assert(lost)
 assert.deepEqual(received,[0,1,1])
 const originalQR=await s.$eval("#msQr canvas",canvas=>canvas.toDataURL())
 const [picker]=await Promise.all([s.waitForEvent("filechooser"),s.click("#addSelection")])
 const followup=Buffer.from("same room, new file")
 await picker.setFiles({name:"next.txt",mimeType:"text/plain",buffer:followup})
 await s.waitForSelector("#selected li")
 await s.click("#msAppend")
 await s.waitForFunction(()=>document.querySelector("#msNames").textContent.includes("next.txt"))
 assert.equal(await s.$eval("#msQr canvas",canvas=>canvas.toDataURL()),originalQR)
 await Promise.all(contexts.slice(0,10).map(async p=>{
    const button=p.getByRole("button",{name:"Download",exact:true})
    const [download]=await Promise.all([p.waitForEvent("download"),button.click()])
    assert.equal(download.suggestedFilename(),"next.txt")
    assert(fs.readFileSync(await download.path()).equals(followup))
    await p.getByText("Transfer Completed Successfully.").waitFor()
 }))
 console.log("Follow-up file received without rescanning or replaying earlier files")
 await s.reload()
 await s.waitForSelector("#secureQR canvas")
 assert(await s.isChecked("#msSingle"))
 assert(await s.isHidden("#msPanel"))
 await contexts[0].getByText(/Sharing Stopped/).waitFor()
 console.log("Network retry and sender reset on refresh verified")
 await measure("completed",[s,...contexts])
 await Promise.all(contexts.map(p=>p.context().close()))
 assert.equal(browser.contexts().length,1)
 await measure("only sender",[s])
 console.log("Chrome approximate summed window JS heap samples (MiB)",JSON.stringify(metrics))
 assert(await s.isVisible("#browseBtn"))
 await s.setInputFiles("#files",[{buffer:data[1],name:"check.txt",mimeType:"text/plain"}])
 await s.waitForSelector("#selected li")
 await s.check("#msToggle")
 console.log("Selection restored after refresh")
 await s.click("#msSettings summary")
 await s.check("#msProtect")
 await s.click("#msRandom")
 assert.match(await s.inputValue("#msPin"),/^[0-9]{6}$/)
 await s.fill("#msPin","123456")
 await s.selectOption("#msMinutes","2")
 await s.click("#msGenerate")
 await s.waitForSelector("#msQr canvas")
 await s.click('[data-ms="copy"]')
 const second=await s.evaluate(()=>navigator.clipboard.readText())
 assert.notEqual(link,second)
 const guest=await page(second)
 await guest.fill("#msPin","123455")
 await guest.click("#msAction")
 await guest.getByText("Incorrect PIN").waitFor()
 await guest.fill("#msPin","123456")
 await guest.click("#msAction")
 await guest.getByText(/Waiting for sender/).waitFor()
 await s.click('[data-ms="reject"]')
 await guest.getByText(/declined by the sender/).waitFor()
 const next=await page(second)
 await next.fill("#msPin","123456")
 await next.click("#msAction")
 await next.getByText(/Waiting for sender/).waitFor()
 await s.locator('[data-ms="approve"]:visible').click()
 await next.getByRole("button",{name:"Download",exact:true}).waitFor()
 await s.getByText(/QR Code Expired/).waitFor({timeout:150000})
 const late=await page(second)
 await late.getByText(/QR Code Expired/).waitFor()
 const [saved]=await Promise.all([next.waitForEvent("download"),next.click("#msAction")])
 assert(fs.readFileSync(await saved.path()).equals(data[1]))
 await next.getByText("Transfer Completed Successfully.").waitFor()
 console.log("Real 120-second expiry and post-expiry transfer verified")
 s.once("dialog",dialog=>dialog.accept())
 await s.click('[data-ms="stop"]')
 await s.getByText("Sharing Stopped",{exact:true}).waitFor()
 console.log("PIN and rejection verified")
 assert.deepEqual(errors,[])
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server.stdin.end("stop\n")})
