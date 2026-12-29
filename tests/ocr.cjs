// Real Tesseract.js with cached English resources. Only loopback requests are allowed.
process.env.TEST_LOCAL_OCR = "1"
require("./transfer_browser.cjs")(async ({openPage, evaluate, assert, sleep, errors}) => {
    await openPage("/scanner")
    const wait = async test => {
        for (let i = 0; i < 240; i++) {
            if (await evaluate(test)) return
            await sleep(125)
        }
        throw Error(JSON.stringify([errors, await evaluate("ocrStatus.textContent")]))
    }
    await evaluate(async () => {
        const root = location.origin + "/fixture-ocr/"
        const lib = document.createElement("script")
        lib.src = root + "tesseract.min.js"
        await new Promise((resolve, reject) => {
            lib.onload = resolve
            lib.onerror = reject
            document.head.append(lib)
        })
        const create = Tesseract.createWorker
        Tesseract.createWorker = (lang, mode, options) => create(lang, mode, {
            ...options, langPath:root.slice(0,-1), workerPath:root+"worker.min.js",
            corePath:root+"tesseract-core-simd-lstm.wasm.js", cacheMethod:"none"
        })
        const files = new DataTransfer()
        for (const text of ["MONDAY 0930","FRIDAY 1545"]) {
            const canvas = document.createElement("canvas")
            canvas.width = 960
            canvas.height = 360
            const ctx = canvas.getContext("2d")
            const dark = text.startsWith("FRIDAY")
            ctx.fillStyle = dark ? "black" : "white"
            ctx.fillRect(0,0,960,360)
            ctx.fillStyle = dark ? "white" : "black"
            ctx.font = "bold 78px Arial"
            ctx.fillText(text,100,180)
            ctx.font = "26px Arial"
            ctx.fillText("Please bring the printed document.",100,250)
            ctx.fillText("The meeting starts on time.",100,290)
            const blob = await new Promise(r=>canvas.toBlob(r))
            files.items.add(new File([blob],"sample.png",{type:blob.type}))
        }
        galleryInput.files = files.files
        galleryInput.dispatchEvent(new Event("change",{bubbles:true}))
    })
    await wait("document.querySelectorAll('.page-card').length===2")
    await evaluate("ocrSelectedBtn.click()")
    await wait("!ocrSelectedBtn.disabled")
    assert.match(await evaluate("ocrText.value"),/MONDAY|FRIDAY/)
    await evaluate("ocrAllBtn.click()")
    await wait("!ocrAllBtn.disabled")
    const result = await evaluate("ocrText.value")
    assert.match(result,/Page 1\s+MONDAY 0930[\s\S]*printed document[\s\S]*Page 2\s+FRIDAY 1545[\s\S]*printed document/i)
    await evaluate(() => {
        window.restoreWorker = Tesseract.createWorker
        Tesseract.createWorker = async () => { throw new TypeError("Network unavailable") }
        ocrSelectedBtn.click()
    })
    await wait("ocrStatus.textContent.includes('OCR failed') && !ocrSelectedBtn.disabled")
    assert.equal(await evaluate("ocrText.value"),result)
    await evaluate(() => { Tesseract.createWorker = window.restoreWorker })
    await evaluate(() => {
        window.confirm = () => true
        clearPagesBtn.click()
    })
    assert.equal(await evaluate("ocrText.value"),"")
    console.log("Real English OCR passed for selected page, ordered pages and clearing.")
    // Optional local Hindi model from @tesseract.js-data/hin, served by the same fixture.
    if (process.env.TEST_HINDI_OCR === "1") {
        await evaluate(async () => {
            const canvas = document.createElement("canvas")
            canvas.width = 1200
            canvas.height = 420
            const ctx = canvas.getContext("2d")
            ctx.fillStyle = "white"
            ctx.fillRect(0,0,1200,420)
            ctx.fillStyle = "black"
            ctx.font = "80px Nirmala UI"
            ctx.fillText("भारत एक देश है",100,170)
            ctx.fillText("भारत एक देश है",100,300)
            const files = new DataTransfer()
            files.items.add(new File([await new Promise(r=>canvas.toBlob(r))],"sample.png",{type:"image/png"}))
            galleryInput.files = files.files
            galleryInput.dispatchEvent(new Event("change",{bubbles:true}))
            ocrLanguage.value = "hin"
        })
        await wait("document.querySelectorAll('.page-card').length===1")
        await evaluate("ocrSelectedBtn.click()")
        await wait("!ocrSelectedBtn.disabled")
        assert.match(await evaluate("ocrText.value"), /भारत.*देश/)
        console.log("Local Hindi OCR passed")
    }
})
