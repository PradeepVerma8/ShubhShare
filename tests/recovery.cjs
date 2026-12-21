// Inject transport failures only into the disposable loopback browser.
require("./transfer_browser.cjs")(async ({openPage, send, evaluate, sleep, assert}) => {
    const wait = async (test,label) => {
        for (let i=0;i<220;i++) {
            if (await evaluate(test)) return
            await sleep(100)
        }
        throw Error("Timeout: "+label)
    }
    const inject = async source => (await send("Page.addScriptToEvaluateOnNewDocument",{source})).identifier
    const remove = identifier => send("Page.removeScriptToEvaluateOnNewDocument",{identifier})
    let id = await inject('('+function () {
        let initial
        window.attempts=0
        const real=fetch
        window.fetch=async(path,options)=>{
            if(path!=="/transfer/start") return real(path,options)
            attempts++
            const response=await real(path,options)
            const body=await response.clone().json()
            if (attempts===1) {
                initial=body
                throw new TypeError("Lost reply")
            }
            window.sameBatch=initial.id===body.id && initial.batch===body.batch
            return response
        }
    }.toString()+')()')
    await openPage("/send")
    await wait("!workspace.hidden && pairCode.textContent.length===6 && !browseBtn.disabled","automatic retry")
    assert(await evaluate("attempts===2 && sameBatch && !secureError.textContent"))
    await remove(id)
    id=await inject('('+function() {
        window.attempts=0
        const real=fetch
        window.fetch=(path,opts)=>{
            if(path==="/transfer/start" && ++attempts<=5) return Promise.reject(new TypeError("Offline"))
            return real(path,opts)
        }
    }.toString()+')()')
    await openPage("/send")
    await wait("!retryConnection.hidden","bounded retries")
    assert(await evaluate("attempts===5 && workspace.hidden"))
    await evaluate("retryConnection.click();retryConnection.click();window.dispatchEvent(new Event('online'))")
    await wait("!workspace.hidden","manual retry")
    assert(await evaluate("attempts===6 && retryConnection.hidden"))
    await remove(id)
    await evaluate("dispatchEvent(new Event('offline'))")
    assert(await evaluate("!retryConnection.hidden"))
    await evaluate("dispatchEvent(new Event('online'))")
    await wait("retryConnection.hidden","online recovery")
    // One stalled request must abort before its single replacement starts.
    id = await inject('('+function () {
        const real=fetch
        window.attempts=0
        window.fetch=(path,opts)=>{
            if(path==="/transfer/start" && ++attempts===1) {
                return new Promise((resolve,reject)=>opts.signal.addEventListener("abort",()=>{
                    window.timedOut=true
                    reject(new DOMException("Aborted","AbortError"))
                }))
            }
            return real(path,opts)
        }
    }.toString()+')()')
    await openPage("/send")
    await wait("window.timedOut && attempts===2 && !workspace.hidden","ten second initialization timeout")
    await remove(id)
    await evaluate(()=>{
        const dt=new DataTransfer()
        for(let i=0;i<1001;i++)dt.items.add(new File(["test"],"sample-"+i+".bin"))
        files.files=dt.files
        files.dispatchEvent(new Event("change"))
    })
    assert(await evaluate("uploadBtn.disabled && document.getElementById('status').textContent.includes('1,000')"))
    console.log("Timeout recovery and oversize selection passed")
    // Decode the actual pairing QR in the receiver using a synthetic camera.
    const qrImage = await evaluate(async()=>{
        await toolDecoderReady()
        async function toolDecoderReady(){
            const script=document.createElement("script")
            script.src="/static/vendor/jsqr/jsQR.js"
            const loaded=new Promise(resolve=>script.onload=resolve)
            document.head.append(script)
            await loaded
        }
        const canvas=document.querySelector("#secureQR canvas")
        const data=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height)
        const decoded=jsQR(data.data,data.width,data.height)
        if(!decoded) throw Error("Synthetic QR decode failed")
        const target=new URL(decoded.data)
        const value=location.origin+target.pathname+target.hash
        const qr=new QRCodeStyling({width:480,height:480,margin:44,data:value})
        const blob=await qr.getRawData("png")
        return new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(blob)})
    })
    await openPage("/receive")
    await wait("!workspace.hidden","receiver")
    await evaluate(()=>{Object.defineProperty(navigator,"mediaDevices",{value:{getUserMedia:async()=>{throw new DOMException("Denied","NotAllowedError")}}});scanPair.click()})
    await wait("scanPairStatus.textContent.includes('unavailable') && !connectDevice.disabled","manual fallback")
    await evaluate(async data=>{
        const image=new Image()
        image.src=data
        await image.decode()
        const canvas=document.createElement("canvas")
        canvas.width=canvas.height=480
        canvas.getContext("2d").drawImage(image,0,0)
        window.camera=canvas.captureStream(10)
        navigator.mediaDevices.getUserMedia=async()=>camera
        scanPair.click()
        const timer=setInterval(()=>{if(!camera.active)clearInterval(timer);else canvas.getContext("2d").drawImage(image,0,0)},100)
    },qrImage)
    await wait("!connected.hidden && !protection.hidden && !camera.active && !location.hash","QR camera pairing and release")
    console.log("Synthetic camera pairing, stream release and fragment privacy passed")
    console.log("Lost response, bounded retries, duplicate clicks, offline recovery and camera denial passed")

    // A development server can serve the updated script while its Python
    // process still rejects a second upload. Preserve both the list and selection.
    await openPage("/send")
    await wait("!workspace.hidden && !browseBtn.disabled","repeat upload sender")
    await evaluate(()=>{
        const request=window.fetch.bind(window)
        const send=XMLHttpRequest.prototype.send
        window.legacy=true
        window.fetch=async(url,opts)=>{
            const response=await request(url,opts)
            if (!window.legacy || !url.startsWith("/file-status")) return response
            const data=await response.json()
            delete data.uploadNumber
            return Response.json(data)
        }
        XMLHttpRequest.prototype.send=function(body) {
            if (window.rejectNext) {
                window.rejectNext=false
                Object.defineProperty(this,"status",{value:409})
                queueMicrotask(()=>this.onload())
                return
            }
            if (window.loseReply) {
                const onload=this.onload
                this.onload=()=>{
                    Object.defineProperty(this,"status",{value:409})
                    onload()
                }
            }
            return send.call(this,body)
        }
        window.chooseSample=name=>{
            const dt=new DataTransfer()
            dt.items.add(new File([name],name))
            files.files=dt.files
            files.dispatchEvent(new Event("change"))
            uploadBtn.click()
        }
        chooseSample("first.txt")
    })
    await wait("liveFiles.innerText.includes('first.txt') && !browseBtn.disabled","first upload")
    await evaluate("window.rejectNext=true;chooseSample('second.txt')")
    await wait("secureError.innerText.includes('Upload interrupted')","interrupted upload identified")
    assert(await evaluate("liveFiles.innerText.includes('first.txt') && selected.innerText.includes('second.txt') && !uploadBtn.disabled"))
    await evaluate("window.legacy=false;uploadBtn.click()")
    await wait("liveFiles.children.length===2 && !selected.children.length && secureError.hidden","retry after restart")
    await evaluate("window.loseReply=true;chooseSample('third.txt')")
    await wait("liveFiles.children.length===3 && !selected.children.length && secureError.hidden","confirmed upload after a lost reply")
    assert(await evaluate("liveFiles.innerText.includes('third.txt') && !!uploadBtn.querySelector('svg')"))
    console.log("Old server detection, second upload retry and recovery of an accepted upload passed")
})
