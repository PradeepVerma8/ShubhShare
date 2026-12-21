// Use only in-memory PDFs and read the actual downloaded bytes back with PDF.js.
require("./transfer_browser.cjs")(async ({openPage, evaluate, assert, size, sleep}) => {
    const wait = async test => {
        for (let n=0; n<300; n++) {
            if (await evaluate(test)) return
            await sleep(100)
        }
        throw Error(test + " " + await evaluate("conversionProgress.textContent"))
    }
    await size(360)
    await openPage("/compress-pdf")
    assert(await evaluate("pdfCompression.value==='auto' && document.querySelector('.advanced-settings').hidden"))
    const original = await evaluate(async () => {
        const {PDFDocument, PDFString} = await toolLibrary("PDFLib")
        const doc = await PDFDocument.create()
        const canvas = document.createElement("canvas")
        canvas.width = 1100
        canvas.height = 1700
        const ctx = canvas.getContext("2d")
        const pixels = ctx.createImageData(canvas.width,canvas.height)
        let seed = 941
        for (let i=0; i<pixels.data.length; i+=4) {
            const v = 210 + ((seed = seed * 16807 % 2147483647) % 46)
            pixels.data.set([v,v,v,255],i)
        }
        ctx.putImageData(pixels,0,0)
        ctx.fillStyle = "#1533cc"
        ctx.fillRect(300,500,500,700)
        const jpeg = await doc.embedJpg(canvas.toDataURL("image/jpeg",0.95))
        const page = doc.addPage([440,720])
        page.drawImage(jpeg,{x:0,y:40,width:440,height:680})
        page.drawText("Searchable text",{x:12,y:14,size:16})
        page.node.addAnnot(doc.context.register(doc.context.obj({
            Type:"Annot", Subtype:"Link", Rect:[12,12,170,34],
            A:{Type:"Action", S:"URI", URI:PDFString.of("https://example.org/")}
        })))
        window.selectPdf = bytes => {
            const dt = new DataTransfer()
            dt.items.add(new File([bytes],"sample.pdf",{type:"application/pdf"}))
            fileInput.files = dt.files
            fileInput.dispatchEvent(new Event("change",{bubbles:true}))
        }
        window.changeMode = mode => {
            pdfCompression.value = mode
            for (const event of ["input","change"]) pdfCompression.dispatchEvent(new Event(event,{bubbles:true}))
        }
        HTMLAnchorElement.prototype.click = function () {
            if (this.download) window.downloaded = fetch(this.href).then(r => r.arrayBuffer())
        }
        const bytes = await doc.save()
        selectPdf(bytes)
        return bytes.length
    })
    const convert = async mode => {
        await wait("!convertNow.disabled")
        await evaluate(mode => {
            if (pdfCompression.value !== mode) changeMode(mode)
            if (!downloadOutput.disabled) throw Error("Stale download")
            window.downloaded = null
            convertNow.click()
        },mode)
        await wait("!convertNow.disabled")
    }
    const inspect = async mode => {
        await convert(mode)
        assert(await evaluate("!downloadOutput.disabled"),await evaluate("conversionProgress.innerText"))
        const result = await evaluate(async () => {
            downloadOutput.click()
            const data = await downloaded
            const bytes = data.byteLength
            const reader = await import("/static/vendor/pdfjs/pdf.min.mjs")
            reader.GlobalWorkerOptions.workerSrc = "/static/vendor/pdfjs/pdf.worker.min.mjs"
            const doc = await reader.getDocument({data,useWorkerFetch:false,isEvalSupported:false}).promise
            try {
                const page = await doc.getPage(1)
                const viewport = page.getViewport({scale:1})
                const canvas = document.createElement("canvas")
                canvas.width = viewport.width
                canvas.height = viewport.height
                const ctx = canvas.getContext("2d")
                await page.render({canvasContext:ctx,viewport}).promise
                const [r,g,b] = ctx.getImageData(220,340,1,1).data
                return {bytes, pages:doc.numPages, width:viewport.width, height:viewport.height,
                    blue:b>150 && r<70 && g<100, text:(await page.getTextContent()).items.map(item=>item.str).join(""),
                    links:(await page.getAnnotations()).map(a=>a.url)}
            } finally { await doc.destroy() }
        })
        assert(result.bytes < original)
        assert(result.blue)
        assert.equal(result.pages,1)
        assert.equal(result.width,440)
        assert.equal(result.height,720)
        const flattened = mode === "screen"
        assert.equal(result.text,flattened ? "" : "Searchable text")
        assert.deepEqual(result.links,flattened ? [] : ["https://example.org/"])
        return result.bytes
    }
    const auto = await inspect("auto")
    const strong = await inspect("strong")
    assert(strong < auto)
    const screen = await inspect("screen")
    console.log({original,auto,strong,screen})
    await convert("lossless")
    assert(await evaluate("downloadOutput.disabled && sizeSavings.hidden && !document.querySelector('.toast.error')"))
    assert.match(await evaluate("conversionProgress.textContent"),/Keep your original/)
    await evaluate("changeMode('strong')")
    assert.equal(await evaluate("conversionProgress.textContent"),"")
    await evaluate("resetConversion.click()")
    assert(await evaluate("pdfCompression.value==='auto' && pdfHint.textContent.startsWith('Auto') && convertNow.disabled"))
    await evaluate(async () => {
        const script = document.createElement("script")
        script.src = "/static/js/hindi.js"
        await new Promise((resolve,reject) => {script.onload=resolve;script.onerror=reject;document.head.append(script)})
        window.qsTranslate(true)
        changeMode("strong")
    })
    assert(await evaluate("pdfHint.innerText.includes('कंप्रेशन') && convertNow.innerText.includes('कंप्रेस') && convertNow.querySelector('svg').getBoundingClientRect().width>0"))
    assert(await evaluate("document.documentElement.scrollWidth <= innerWidth+1"))
    console.log("Compression, image rendering, text, links, explicit flattening, no savings, reset and Hindi labels passed")
})
