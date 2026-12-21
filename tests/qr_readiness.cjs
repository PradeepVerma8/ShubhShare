// Local generated QR images only. No camera, external destination or actual payment.
const fs = require("node:fs")
require("./transfer_browser.cjs")(async ({openPage, evaluate, assert, send, size, sleep, errors}) => {
    const wait = async test => {
        for(let n=0;n<120;n++) {
            if(await evaluate(test)) return
            await sleep(100)
        }
        throw Error(test+" "+JSON.stringify([errors,await evaluate("document.querySelector('#toastRegion')?.textContent")]))
    }
    await size(390)
    for(const path of ["/","/guides","/contact","/qr-generator"]) {
        await openPage(path)
        const metrics=await evaluate(()=>{
            const nav=performance.getEntriesByType("navigation")[0]
            const resources=performance.getEntriesByType("resource")
            return {loadMs:Math.round(nav.loadEventEnd), resources:resources.length,
                encodedBytes:resources.reduce((s,r)=>s+r.encodedBodySize,nav.encodedBodySize)}
        })
        console.log(path,metrics)
        if(path==="/") {
            for (const term of ["UPIQR","QRscanner","Wi‑Fi","file transfer","UPI payment","Whats-App","gpay"]) {
                assert(await evaluate(term=>{
                    const input = document.getElementById("qs-query")
                    input.value = term
                    input.dispatchEvent(new Event("input"))
                    return !!document.querySelector(".qs-item:not([hidden])")
                },term),term)
            }
        }
    }
    await size(1366,930)
    for(const [mode,fields] of Object.entries({
        url:{websiteUrl:"https://example.org/"},text:{plainText:"Workshop 14"},
        wifi:{wifiSsid:"Sample",wifiPassword:"sample-only"},whatsapp:{whatsappNumber:"2025550100"},
        contact:{contactFirst:"Example"},email:{emailAddress:"sample@example.org"},
        phone:{phoneNumber:"2025550100"},sms:{smsNumber:"2025550100"},social:{socialProfile:"sample"},
        location:{locationLat:"0",locationLng:"0"},upi:{upiId:"sample@test",upiName:"Sample"}
    })) {
        await evaluate((mode,fields)=>{
            document.querySelector('[data-type="'+mode+'"]').click()
            for(const [id,value] of Object.entries(fields)) {
                const element=document.getElementById(id)
                element.value=value
                element.dispatchEvent(new Event("input"))
            }
            generateBtn.click()
            testQrBtn.click()
        },mode,fields)
        await wait("document.querySelector('#testResult.success,#testResult.error')")
        assert.match(await evaluate("testResult.textContent"),/passed/,mode)
        if(mode==="url") {
            await evaluate(async ()=>{
                window.sample = await new Promise(r=>qrPreview.querySelector("canvas").toBlob(r))
                window.exportsStarted=0
                HTMLAnchorElement.prototype.click=()=>{exportsStarted++}
                document.querySelector('[data-export="png"]').click()
                websiteUrl.value=""
                websiteUrl.dispatchEvent(new Event("input"))
            })
            await sleep(360)
            assert(await evaluate("!exportsStarted && qrStatus.hidden && !qrStatus.textContent && !testResult.textContent && !qrPreview.firstChild"))
        }
        console.log("Decoded",mode)
    }
    await evaluate(()=>{
        document.querySelector('[data-tab="scan"]').click()
        window.pick = blob=>{
            const dt=new DataTransfer()
            dt.items.add(new File([blob],"code.png",{type:"image/png"}))
            qrImageInput.files=dt.files
            qrImageInput.dispatchEvent(new Event("change"))
        }
        pick(sample)
    })
    await wait("!scanResultCard.hidden && scanResultBody.textContent.includes('https://example.org/')")
    if(process.env.READINESS_CAPTURE) {
        await evaluate("scanResultCard.scrollIntoView({block:'center',behavior:'instant'})")
        await sleep(4500)
        const clip=await evaluate(()=>{
            const r=scanResultCard.getBoundingClientRect()
            return {x:Math.floor(r.left+scrollX), y:Math.floor(r.top+scrollY),
                width:Math.ceil(r.width), height:Math.ceil(r.height),scale:1}
        })
        const shot=await send("Page.captureScreenshot",{clip,captureBeyondViewport:true,format:"webp",quality:90})
        fs.writeFileSync("static/images/guides/scan-result.webp",Buffer.from(shot.data,"base64"))
        console.log("Captured",clip.width,clip.height)
    }
    await evaluate(async()=>{
        clearScanResult.click()
        pick(sample)
        clearScanResult.click()
    })
    await sleep(320)
    assert(await evaluate("scanResultCard.hidden && !scanResultBody.textContent"))
    await evaluate(()=>{
        document.querySelector('[data-tab="bulk"]').click()
        bulkInput.value="ONE\nTWO"
        bulkInput.dispatchEvent(new Event("input"))
        generateBulk.click()
    })
    await wait("!downloadBulkZip.disabled")
    await evaluate("bulkLimit.value=1;bulkLimit.dispatchEvent(new Event('input'))")
    assert(await evaluate("downloadBulkZip.disabled && !bulkResults.firstChild"))
    await evaluate("generateBulk.click()")
    assert(await evaluate("bulkProgress.textContent.includes('exceed') && downloadBulkZip.disabled"))
    await evaluate(()=>{
        window.importRows = rows=>{
            const input = new DataTransfer()
            input.items.add(new File([rows],"labels.csv",{type:"text/csv"}))
            csvInput.files=input.files
            csvInput.dispatchEvent(new Event("change"))
        }
        bulkLimit.value=50
        importRows("A,extra\nB,extra")
    })
    await wait("bulkProgress.textContent.includes('one CSV column')")
    assert(await evaluate("bulkInput.value==='ONE\\nTWO' && downloadBulkZip.disabled"))
    await evaluate(()=>importRows('\uFEFF"Hall A, north"\r\n"Hall B, south"\r\n'))
    await wait("bulkProgress.textContent.includes('CSV imported')")
    await evaluate(()=>{
        HTMLAnchorElement.prototype.click=function(){window.archive=fetch(this.href).then(r=>r.blob())}
        generateBulk.click()
    })
    await wait("!downloadBulkZip.disabled")
    await evaluate("downloadBulkZip.click()")
    await wait("bulkProgress.textContent.includes('ZIP ready')")
    const decoded=await evaluate(async()=>{
        const zip=await JSZip.loadAsync(await window.archive)
        const values=[]
        for (const name of Object.keys(zip.files).sort()) {
            const bitmap=await createImageBitmap(await zip.files[name].async("blob"))
            const canvas=document.createElement("canvas")
            canvas.width=bitmap.width
            canvas.height=bitmap.height
            const ctx=canvas.getContext("2d")
            ctx.drawImage(bitmap,0,0)
            values.push(jsQR(ctx.getImageData(0,0,bitmap.width,bitmap.height).data,bitmap.width,bitmap.height)?.data)
            bitmap.close()
        }
        return values
    })
    assert.deepEqual(decoded,["Hall A, north","Hall B, south"])
    if(process.env.BULK_CAPTURE) {
        await evaluate("bulkResults.scrollIntoView({block:'center',behavior:'instant'})")
        await sleep(1000)
        const clip=await evaluate(()=>{
            const rect=bulkResults.firstElementChild.getBoundingClientRect()
            const last=bulkResults.lastElementChild.getBoundingClientRect()
            return {x:Math.floor(rect.x+scrollX),y:Math.floor(rect.y+scrollY),
                width:Math.ceil(last.right-rect.x),height:Math.ceil(last.bottom-rect.y),scale:1}
        })
        const shot=await send("Page.captureScreenshot",{clip,captureBeyondViewport:true,format:"webp",quality:92})
        fs.writeFileSync("local/cache/bulk-labels.webp",Buffer.from(shot.data,"base64"))
        console.log("Bulk results",clip.width,clip.height)
    }
    console.log("Single-column CSV, row count and both PNGs decoded from ZIP passed.")
    console.log("Saved image, stale export, clear during decode and bulk reset passed.")
})
