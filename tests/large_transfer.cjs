require("./transfer_browser.cjs")(async ({openPage,evaluate,size,send,assert,sleep,shot,errors})=>{
    async function wait(test) {
        for(let i=0;i<600;i++){
            if(await evaluate(test)) return
            if(errors.length) throw Error(JSON.stringify(errors))
            await sleep(100)
        }
        throw Error(test+" "+await evaluate("document.getElementById('secureError').textContent"))
    }
    async function layout(name) {
        for (const width of [1366,768,390,320]) {
            await size(width)
            for (const theme of ["light","dark"]) {
                await evaluate(theme=>window.setQuickShareTheme(theme),theme)
                if (["pending-","all-"].includes(name)) {
                    await evaluate("document.querySelector('.available-files').scrollIntoView({block:'center',behavior:'instant'})")
                }
                assert(await evaluate("document.documentElement.scrollWidth<=innerWidth && !document.querySelector('#sessionClock,#expiryMinutes')"))
                if(process.env.TEST_SHOTS && width!==320) await shot(name+theme+width)
            }
        }
    }
    await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]})
    await openPage("/send")
    await wait("!workspace.hidden && !!document.querySelector('#secureQR canvas')")
    await layout("empty-")
    const hash = await evaluate(async()=>{
        Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.copied=text}}})
        copyLink.click()
        const dt = new DataTransfer()
        for(const n of [12,36]){
            const data = new Uint8Array(n*1024*1024+13)
            for(let i=0;i<data.length;i++) data[i]=i%251
            dt.items.add(new File([data],"sample-"+n+".bin"))
        }
        files.files=dt.files
        files.dispatchEvent(new Event("change"))
        return new URL(window.copied).hash
    })
    await wait("!uploadBtn.disabled && selected.children.length===2")
    await layout("selected-")
    await evaluate("uploadBtn.click()")
    await wait("document.querySelector('#status').textContent.includes('Uploaded successfully') && transferDone.hidden")
    await openPage("/about")
    await send("Network.clearBrowserCookies")
    await openPage("/receive"+hash)
    await wait("liveFiles.children.length===2")
    await layout("receive-")
    await evaluate(()=>{
        const create=URL.createObjectURL.bind(URL)
        URL.createObjectURL=b=>{window.saved=b;return create(b)}
        HTMLAnchorElement.prototype.click=function(){window.filename=this.download}
        window.written=0
        window.showSaveFilePicker=async ({suggestedName})=>({
            createWritable:async()=>({
                async write(blob) {
                    const bytes=new Uint8Array(await blob.arrayBuffer())
                    for(let i=0;i<bytes.length;i++) if(bytes[i]!==((window.written+i)%251)) throw Error("wrong bytes")
                    window.written+=bytes.length
                },
                async close(){ window.closedFile=suggestedName },
                async abort(){window.failed=true}
            })
        })
        liveFiles.querySelector(".btn").click()
    })
    await wait("window.filename==='sample-12.bin'")
    assert(await evaluate(async()=> {
        const data = new Uint8Array(await saved.arrayBuffer())
        return data.length===12*1024*1024+13 && data.every((v,i)=>v===i%251)
    }))
    await wait("liveFiles.children.length===1")
    await evaluate('liveFiles.querySelector(".btn").click()')
    await wait("liveFiles.textContent.includes('Save as')")
    await evaluate('liveFiles.querySelector(".btn").click()')
    await wait("window.closedFile==='sample-36.bin' && !window.failed")
    assert.equal(await evaluate("window.written"),36*1024*1024+13)
    await wait("!liveFiles.children.length")
    console.log("Multi-part browser transfer, byte checks, save confirmation and responsive checks passed")

    await openPage("/send")
    await wait("!workspace.hidden && !!document.querySelector('#secureQR canvas')")
    const original = await evaluate(()=>{
        Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.copied=text}}})
        copyLink.click()
        return new URL(window.copied).hash
    })
    for (const index of [1,2]) {
        await evaluate(index=>{
            const dt = new DataTransfer()
            dt.items.add(index===1 ? new File([new Uint8Array(33*1024*1024).fill(23)],"Holiday Video.bin") :
                new File(["hello from the second upload"],"मेरी रिपोर्ट 2026.txt"))
            files.files=dt.files
            files.dispatchEvent(new Event("change"))
        },index)
        await wait("!uploadBtn.disabled")
        await evaluate("uploadBtn.click()")
        await wait("liveFiles.children.length==="+index+" && !browseBtn.disabled")
    }
    await layout("pending-")
    await openPage("/about")
    await send("Network.clearBrowserCookies")
    await openPage("/receive"+original)
    await wait("liveFiles.innerText.includes('मेरी रिपोर्ट 2026.txt') && downloadAll.innerText.includes('(2)')")
    await evaluate(async()=>{
        const script=document.createElement("script")
        script.src="/static/js/hindi.js"
        await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=reject;document.head.append(script)})
        window.qsTranslate(true)
    })
    await size(320)
    assert(await evaluate(`downloadAll.innerText.includes("सभी डाउनलोड करें (2)") &&
        liveFiles.innerText.includes("मेरी रिपोर्ट 2026.txt") && liveFiles.innerText.includes("डाउनलोड करें") &&
        document.documentElement.scrollWidth<=innerWidth &&
        [...document.querySelectorAll(".available-files button")].every(btn=>btn.querySelector("svg")?.getBoundingClientRect().width>=14)`))
    await evaluate("window.qsTranslate(false)")
    await wait("downloadAll.innerText.includes('Download All (2)')")
    await layout("all-")
    await evaluate(()=>{
        const create=URL.createObjectURL.bind(URL)
        URL.createObjectURL=b=>{window.saved=b;return create(b)}
        window.downloadsStarted=[]
        HTMLAnchorElement.prototype.click=function(){downloadsStarted.push(this.download)}
        window.showSaveFilePicker=()=>{throw Error("Individual picker during ZIP")}
        downloadAll.click()
    })
    await wait("downloadsStarted.length && !liveFiles.children.length && !transferDone.hidden")
    assert.deepEqual(await evaluate("downloadsStarted"),["QuickShare.zip"])
    assert(await evaluate(async()=>{
        const zip=await JSZip.loadAsync(saved,{checkCRC32:true})
        const video=await zip.file("Holiday Video.bin").async("uint8array")
        return video.length===33*1024*1024 && video.every(n=>n===23) &&
            await zip.file("मेरी रिपोर्ट 2026.txt").async("string")==="hello from the second upload"
    }))
    console.log("One ZIP across two uploads over 32 MiB, original link, Unicode names, CRC and bytes passed")
})
