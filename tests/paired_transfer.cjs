const fs = require("node:fs")
const path = require("node:path")
const os = require("node:os")
require("./transfer_browser.cjs")(async ({browserEndpoint, send, openPage, evaluate, sleep, home, assert, size}) => {
    const socket = new WebSocket(browserEndpoint)
    await new Promise((ok,fail)=>{socket.onopen=ok;socket.onerror=fail})
    let seq=0, sessionId
    const requests = new Map(), errors=[]
    socket.onmessage = event => {
        const msg=JSON.parse(event.data)
        if(msg.method==="Runtime.exceptionThrown") errors.push("receiver exception")
        if(msg.id) requests.get(msg.id)(msg)
    }
    async function call(method,params={},target=sessionId) {
        const id=++seq
        const result=new Promise(resolve=>requests.set(id,resolve))
        socket.send(JSON.stringify({id,method,params,sessionId:target}))
        const msg=await result
        requests.delete(id)
        if(msg.error) throw Error(method+" failed")
        return msg.result
    }
    async function receiver(expression) {
        const result=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true})
        if(result.exceptionDetails) throw Error("Receiver script failed")
        return result.result.value
    }
    async function wait(check,label) {
        for(let i=0;i<220;i++){if(await check())return;await sleep(100)}
        throw Error("Timeout "+label)
    }
    async function checkRow(selector, count) {
        for (const width of [320, 390, 768, 1440]) {
            await size(width)
            assert(await evaluate((selector, count) => {
                const boxes = [...document.querySelectorAll(selector)].map(node => node.getBoundingClientRect())
                return boxes.length === count && boxes.every((box, i) =>
                    box.width > 0 && box.top === boxes[0].top && box.left >= 0 && box.right <= innerWidth &&
                    (!i || boxes[i-1].right <= box.left))
            }, selector, count), selector+" must fit on one row at "+width+"px")
        }
    }
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),"shubh-verify-"))
    const {browserContextId}=await call("Target.createBrowserContext",{disposeOnDetach:true})
    try {
        await call("Browser.setDownloadBehavior",{behavior:"allow",browserContextId,downloadPath:dir})
        const {targetId}=await call("Target.createTarget",{url:"about:blank",browserContextId,background:true})
        sessionId=(await call("Target.attachToTarget",{targetId,flatten:true})).sessionId
        await call("Runtime.enable")
        await call("Emulation.setFocusEmulationEnabled",{enabled:true})
        await send("Emulation.setFocusEmulationEnabled",{enabled:true})
        // Exercise an older template with the current script.
        const hook=await send("Page.addScriptToEvaluateOnNewDocument",{source:`
            document.addEventListener("DOMContentLoaded", () => {
                document.getElementById("uploadLabel")?.remove()
                const row = document.querySelector(".selection-actions")
                row.replaceWith(...row.children)
                document.getElementById("uploadDetails").before(document.getElementById("progress"))
            }, {once:true})`})
        await openPage("/send")
        await wait(()=>evaluate("!workspace.hidden && pairCode.textContent.length===6"),"sender")
        const checkSender = async () => assert(await evaluate(
            "!document.querySelector('#endSession,#disconnectDevice,#connected .end-controls,#connected a[href=\"/\"]') && !document.body.textContent.includes('End Session')"
        ), "No session controls or extra home link under the sender's list")
        await checkSender()
        await send("Page.removeScriptToEvaluateOnNewDocument",{identifier:hook.identifier})
        const samples=await evaluate(async()=>{
            const canvas=document.createElement("canvas")
            canvas.width=canvas.height=30
            canvas.getContext("2d").fillRect(2,2,10,10)
            await new Promise((ok,fail)=>{const script=document.createElement("script");script.src="/static/vendor/jspdf.umd.min.js";script.onload=ok;script.onerror=fail;document.head.append(script)})
            const pdf=new jspdf.jsPDF()
            pdf.text("Synthetic file",10,10)
            return {"sample.png":canvas.toDataURL().split(",")[1],"sample.pdf":btoa(pdf.output()),
                "tiny.txt":btoa("x".repeat(47)), "small.jpg":canvas.toDataURL("image/jpeg").split(",")[1]}
        })
        const select=async names=>evaluate((names,samples)=>{
            const dt=new DataTransfer()
            for(const name of names)dt.items.add(new File([Uint8Array.from(atob(samples[name]),c=>c.charCodeAt(0))],name,{type:name.endsWith("png")?"image/png":"application/pdf"}))
            files.files=dt.files;files.dispatchEvent(new Event("change"))
        },names,samples)
        await select(["sample.png"])
        assert(await evaluate("selected.innerText.includes('sample.png') && / B| KB/.test(selectionSummary.innerText) && !!uploadBtn.querySelector('svg')"))
        await checkRow("#addSelection, #clearSelection", 2)
        await select(["sample.png","sample.pdf"])
        await wait(()=>evaluate("selected.children.length===2"),"add and deduplicate")
        await evaluate("selected.querySelector('button').click()")
        assert(await evaluate("selected.children.length===1"))
        await evaluate("clearSelection.click()")
        assert(await evaluate("!selected.children.length && uploadBtn.disabled"))
        await select(["sample.png"])
        const code=await evaluate("pairCode.textContent")
        await call("Page.navigate",{url:home+"receive"})
        await wait(()=>receiver("!!document.querySelector('#workspace:not([hidden]) #autoDownload')"),"fresh receiver")
        assert(await receiver("!autoDownload.checked"))
        await receiver("localStorage.setItem('autoDownload','true');sessionStorage.setItem('autoDownload','true');document.cookie='autoDownload=true';autoDownload.checked=true")
        await call("Page.navigate",{url:home+"connect"})
        await wait(()=>receiver("location.pathname==='/connect' && !!document.querySelector('#autoDownload') && !autoDownload.checked"),"stored preferences ignored")
        await wait(()=>receiver("!!document.querySelector('#workspace:not([hidden])')"),"pair form")
        assert(await receiver("!autoDownload.checked && !document.querySelector('#secret,#useKey')"))
        await receiver("document.getElementById('connection-code').value="+JSON.stringify(code)+";connectDevice.click()")
        await wait(()=>receiver("!connected.hidden"),"paired")
        assert(await receiver("!!disconnectDevice.querySelector('svg') && !document.querySelector('#connected a[href=\"/\"]')"))
        await wait(()=>evaluate("connection.innerText.includes('Receiver connected')"),"sender detected receiver")
        await evaluate(() => {
            const original = XMLHttpRequest.prototype.send
            XMLHttpRequest.prototype.send = function () {
                XMLHttpRequest.prototype.send = original
                Object.defineProperty(this, "status", {value:507})
                this.onload()
            }
            uploadBtn.click()
            uploadBtn.click()
        })
        await wait(()=>evaluate("connection.textContent==='Insufficient storage'"),"storage error")
        await sleep(2500)
        assert(await evaluate("connection.textContent==='Insufficient storage' && !uploadBtn.disabled && selected.children.length===1"))
        // Pause the first server acknowledgement so even a tiny upload can be inspected.
        await evaluate(() => {
            const send = XMLHttpRequest.prototype.send
            XMLHttpRequest.prototype.send = function (body) {
                XMLHttpRequest.prototype.send = send
                const onload = this.onload
                this.onload = event => { window.finishUpload = () => onload.call(this, event) }
                return send.call(this, body)
            }
        })
        const previous = [...Array.from({length:11}, (_, i) => "pending-"+i+".pdf"), "sample.pdf"]
        const unicodeFile = "मेरी रिपोर्ट 2026.pdf"
        for (const name of [...previous, unicodeFile]) samples[name] = samples["sample.pdf"]
        await wait(()=>receiver("unlock.hidden && !protection.hidden"),"direct pairing")
        assert(await evaluate("!document.querySelector('#accessDialog,#copyKey,#allowDevice')"))
        await wait(()=>evaluate("copyCode.disabled && !renew.hidden"),"one time code consumed")
        assert(await receiver("!document.querySelector('#secret,#useKey')"))
        async function refreshAndPair() {
            await receiver("autoDownload.checked=true")
            await call("Page.reload")
            await wait(()=>receiver("!!document.querySelector('#workspace:not([hidden]) #pairPanel:not([hidden])') && connected.hidden && !liveFiles.children.length"),"refresh clears receiver")
            await evaluate("renew.click()")
            await wait(()=>evaluate("!copyCode.disabled && pairCode.textContent.length===6"),"new pairing code")
            assert(await receiver("!autoDownload.checked"))
            const next=await evaluate("pairCode.textContent")
            await receiver("document.getElementById('connection-code').value="+JSON.stringify(next)+";connectDevice.click()")
            await wait(()=>receiver("!connected.hidden && unlock.hidden && (!protection.hidden || !transferDone.hidden)"),"pair after refresh")
        }
        await refreshAndPair()
        for(const names of [["sample.png"],["sample.pdf"],["tiny.txt"],["small.jpg"],previous,["sample.png","sample.pdf",unicodeFile]]){
            if(names[0]!=="sample.png"||names.length>1){
                assert(await evaluate("!browseBtn.disabled && !browseBtn.hidden && uploadBtn.disabled && uploadLabel.textContent==='Upload Files'"))
                await select(names)
            }
            assert(await evaluate("!uploadBtn.disabled"))
            await evaluate("uploadBtn.click()")
            if (names.length === 1 && names[0] === "sample.png") {
                await wait(()=>evaluate("!!window.finishUpload && !progress.hidden && !uploadDetails.hidden"),"pending upload")
                assert(await evaluate("progress.value < 100"))
                await checkRow("#uploadDetails .upload-stat", 3)
                await evaluate("window.finishUpload()")
            }
            await wait(()=>evaluate("transferDone.hidden && progress.value===100"),"encrypted upload")
            assert.equal(await evaluate("uploadedCount.textContent"), names.length+" / "+names.length)
            assert(await evaluate("progress.hidden && uploadDetails.hidden && !uploadDetails.getClientRects().length && document.getElementById('status').innerText==='Uploaded successfully — Waiting for receiver.'"))
            const pending = names.includes(unicodeFile) ? [...previous,...names] : names
            await wait(()=>receiver("document.querySelectorAll('#liveFiles .file-actions .btn:enabled').length>0 && downloadAll.innerText.includes('("+pending.length+")')"),"files available")
            await wait(async()=>JSON.stringify(await receiver("[...liveFiles.querySelectorAll('.file-name')].map(el=>el.textContent)"))===JSON.stringify(pending),"original filenames before download")
            await wait(()=>evaluate(pending=>liveFiles.children.length===pending.length &&
                pending.every((name,i)=>liveFiles.children[i].textContent.startsWith(name+" · ")),pending),"all pending sender names")
            assert(await receiver("unlock.hidden && pairPanel.hidden && transferDone.hidden && !transferSummary.textContent && !batchStatus.textContent"))
            assert(await evaluate("copyCode.disabled && pairCode.textContent==='Used'"))
            assert.equal(await receiver("liveFiles.children.length"),pending.length)
            if (names[0]==="tiny.txt") {
                await sleep(2000)
                assert(!fs.existsSync(path.join(dir,"tiny.txt")))
                assert(await evaluate("liveFiles.children.length===1 && transferDone.hidden"))
            }
            if (names === previous) continue // Leave twelve pending files and their key on this receiver.
            await receiver(names.length>1?"downloadAll.click()":"document.querySelector('#liveFiles .file-actions .btn:enabled').click()")
            await wait(()=>fs.readdirSync(dir).some(n=>n.endsWith(names.length>1?".zip":names[0])),"saved file")
            const file=fs.readdirSync(dir).find(n=>n.endsWith(names.length>1?".zip":names[0]))
            const bytes=fs.readFileSync(path.join(dir,file))
            if(names.length===1) assert(bytes.equals(Buffer.from(samples[names[0]],"base64")))
            else {
                const zip=await require("../static/vendor/jszip/jszip.min.js").loadAsync(bytes)
                const paths = pending.map((name,i)=>pending.indexOf(name)===i ? name : "Copy 2/"+name)
                assert.deepEqual(Object.keys(zip.files).sort(), [...paths].sort())
                for(const n of paths)assert((await zip.file(n).async("nodebuffer")).equals(Buffer.from(samples[path.basename(n)],"base64")))
            }
            await wait(()=>receiver("downloadAll.disabled && !transferDone.hidden"),"download confirmation")
            await wait(()=>evaluate("!transferDone.hidden && connection.textContent==='Transfer acknowledged'"),"sender acknowledgement")
            assert(await receiver("!liveFiles.children.length && !emptyFiles.hidden"))
            assert(await evaluate("!liveFiles.children.length && !emptyFiles.hidden"))
            await checkSender()
            console.log("Verified",names.join(", "))
        }
        await receiver("disconnectDevice.click()")
        await wait(()=>receiver("!restartTransfer.hidden && connection.innerText==='Disconnected'"),"receiver disconnected")
        await wait(()=>evaluate("connection.innerText==='Transfer acknowledged' && !browseBtn.disabled && uploadBtn.disabled"),"sender still ready")
        await receiver("restartTransfer.querySelector('a').click()")
        await wait(()=>receiver("!!document.querySelector('#workspace:not([hidden]) #connectDevice')"),"reconnect")
        await openPage("/send")
        await wait(()=>evaluate("!workspace.hidden && pairCode.textContent.length===6"),"new sender for cancellation")
        const cancelCode=await evaluate("pairCode.textContent")
        await receiver("document.getElementById('connection-code').value="+JSON.stringify(cancelCode)+";connectDevice.click()")
        await wait(()=>receiver("!connected.hidden && !protection.hidden"),"paired for cancellation")
        samples["keep.pdf"]=samples["skip.pdf"]=samples["sample.pdf"]
        await select(["keep.pdf","skip.pdf"])
        await evaluate("uploadBtn.click()")
        await wait(()=>receiver("liveFiles.children.length===2 && liveFiles.innerText.includes('skip.pdf')"),"two files before cancellation")
        await receiver("liveFiles.querySelector('.btn').click()")
        await wait(()=>evaluate("liveFiles.children.length===1 && batchStatus.textContent==='1 of 2 downloads acknowledged.'"),"one pending")
        await wait(()=>receiver("liveFiles.children.length===1 && liveFiles.innerText.includes('skip.pdf')"),"only second file left")
        assert(await receiver("!!liveFiles.querySelector('.cancel-file[aria-label*=everyone] svg')"))
        await receiver("liveFiles.querySelector('.cancel-file').click()")
        const mixed="!liveFiles.children.length && !transferDone.hidden && transferSummary.textContent==='1 download acknowledged · 1 cancelled'"
        await wait(()=>evaluate(mixed),"sender cleared after receiver cancellation")
        await wait(()=>receiver(mixed),"distinct receipt and cancellation on receiver")
        assert(!fs.existsSync(path.join(dir,"skip.pdf")))
        await refreshAndPair()
        await wait(()=>receiver(mixed),"cancelled item stays removed after pairing again")
        await select(["skip.pdf"])
        await evaluate("uploadBtn.click()")
        await wait(()=>receiver("liveFiles.children.length===1 && liveFiles.innerText.includes('skip.pdf')"),"same name can be shared again")
        await receiver("liveFiles.querySelector('.cancel-file').click()")
        // Renewing the code starts a new sender summary. The receiver still sees the batch history.
        await wait(()=>evaluate("!liveFiles.children.length && transferSummary.textContent==='1 cancelled'"),"repeat cancel after renewal")
        await wait(()=>receiver("!liveFiles.children.length && transferSummary.textContent==='1 download acknowledged · 2 cancelled'"),"receiver cancellation history")
        await receiver("disconnectDevice.click()")
        await wait(()=>receiver("!restartTransfer.hidden"),"disconnect after cancellation")
        await receiver("restartTransfer.querySelector('a').click()")
        await wait(()=>receiver("!!document.querySelector('#workspace:not([hidden]) #connectDevice')"),"reconnect after cancellation")
        console.log("Receiver cancellation sync, reload and same-name resend passed")
        await openPage("/send")
        assert(await evaluate("!document.querySelector('#sessionClock,#expiryMinutes')"))
        await wait(()=>evaluate("!!document.querySelector('#workspace:not([hidden]) #pairCode') && pairCode.textContent.length===6"),"new session")
        await checkSender()
        await select(["sample.png"])
        await evaluate("uploadBtn.click()")
        await wait(()=>evaluate("liveFiles.children.length===1"),"upload before pairing")
        const nextCode=await evaluate("pairCode.textContent")
        assert(await receiver("!autoDownload.checked"))
        await receiver("autoDownload.focus()")
        async function toggleDownload() {
            for(const type of ["keyDown","keyUp"])
                await call("Input.dispatchKeyEvent",{type,key:" ",code:"Space",windowsVirtualKeyCode:32})
        }
        await toggleDownload()
        assert(await receiver("autoDownload.checked"))
        await receiver("document.getElementById('connection-code').value="+JSON.stringify(nextCode)+";connectDevice.click()")
        assert(await evaluate("!document.querySelector('#accessDialog,#copyKey')"))
        await wait(()=>receiver("!transferDone.hidden && !liveFiles.children.length && unlock.hidden"),"automatic download and receipt")
        await wait(()=>fs.existsSync(path.join(dir,"sample.png")),"automatic save")
        assert(fs.readFileSync(path.join(dir,"sample.png")).equals(Buffer.from(samples["sample.png"],"base64")))
        samples["next.pdf"]=samples["sample.pdf"]
        await select(["next.pdf"])
        await evaluate("uploadBtn.click()")
        await wait(()=>fs.existsSync(path.join(dir,"next.pdf")),"next automatic save")
        assert(fs.readFileSync(path.join(dir,"next.pdf")).equals(Buffer.from(samples["sample.pdf"],"base64")))
        await receiver("autoDownload.focus()")
        await toggleDownload()
        assert(await receiver("!autoDownload.checked"))
        samples["manual.txt"]=samples["tiny.txt"]
        await select(["manual.txt"])
        await evaluate("uploadBtn.click()")
        await wait(()=>receiver("!!document.querySelector('#liveFiles .file-actions .btn:enabled')"),"return to manual")
        await sleep(2000)
        assert(!fs.existsSync(path.join(dir,"manual.txt")))
        assert(await evaluate("liveFiles.children.length===1 && transferDone.hidden"))
        await receiver("document.querySelector('#liveFiles .file-actions .btn:enabled').click()")
        await wait(()=>fs.existsSync(path.join(dir,"manual.txt")),"manual after disabling")
        assert(fs.readFileSync(path.join(dir,"manual.txt")).equals(Buffer.from(samples["tiny.txt"],"base64")))
        console.log("Explicit opt-in, repeated downloads and manual mode after opt-out passed")
        assert.deepEqual(errors,[])
        console.log("Mixed template, two contexts, repeated transfers, disconnect and reconnect passed")
    } finally {
        socket.close()
        fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})
    }
})
