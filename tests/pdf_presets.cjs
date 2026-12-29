require("./transfer_browser.cjs")(async ({openPage, evaluate, assert, sleep}) => {
    for (const path of ["jpg-to-pdf", "png-to-pdf", "pdf-to-jpg", "pdf-to-png"]) {
        const [from, to] = path.split("-to-")
        await openPage("/"+path)
        const mime = ext => ({jpg:"image/jpeg", png:"image/png", pdf:"application/pdf"})[ext]
        await evaluate(async (ext, type) => {
            let data
            if (ext === "pdf") {
                const {PDFDocument} = await toolLibrary("PDFLib")
                const doc = await PDFDocument.create()
                doc.addPage([144,72])
                data = await doc.save()
            } else {
                const canvas = document.createElement("canvas")
                canvas.width = 144
                canvas.height = 72
                canvas.getContext("2d").fillRect(0,0,50,60)
                data = await new Promise(resolve => canvas.toBlob(resolve,type))
            }
            const dt = new DataTransfer()
            dt.items.add(new File([data],"example."+ext,{type}))
            fileInput.files = dt.files
            fileInput.dispatchEvent(new Event("change"))
            HTMLAnchorElement.prototype.click = function() {
                if (this.download) window.downloaded = fetch(this.href).then(r=>r.blob())
            }
        }, from, mime(from))
        for (const [ready, action] of [
            ["!convertNow.disabled", "convertNow.click()"],
            ["!downloadOutput.disabled", "downloadOutput.click()"],
            ["!!window.downloaded", "true"]
        ]) {
            for (let i=0;i<200 && !await evaluate(ready);i++) await sleep(100)
            assert(await evaluate(ready),path+" "+ready+" "+await evaluate("conversionProgress.textContent"))
            await evaluate(action)
        }
        const result = await evaluate(async () => {
            const file = await window.downloaded
            if (file.type==="application/pdf") {
                const {PDFDocument} = await toolLibrary("PDFLib")
                return [file.type,(await PDFDocument.load(await file.arrayBuffer())).getPageCount()]
            }
            const image = await createImageBitmap(file)
            return [file.type,image.width/image.height]
        })
        console.log(path,result)
        assert.deepEqual(result,[mime(to),to==="pdf"?1:2])
    }
})
