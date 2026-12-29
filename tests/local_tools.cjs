// These scenarios intentionally replace incompatible inputs after checking the saved outputs.
process.env.TEST_SWITCH_CONFIRM='1'
// Exercises generated files in memory. No browser downloads, remote APIs or real data.
require("./transfer_browser.cjs")(async ({openPage, evaluate, assert, size, sleep, errors}) => {
    const wait = async (test, label) => {
        for (let i=0; i<180; i++) {
            if (await evaluate(test)) return
            await sleep(100)
        }
        throw Error(label + " " + JSON.stringify([errors,await evaluate("document.querySelector('#conversionProgress')?.textContent")]))
    }
    await size(360)
    await openPage("/converter?tool=pdf-merge")
    await evaluate(async () => {
        window.filesSaved = []
        const blobs = new Map()
        const objectURL = URL.createObjectURL.bind(URL)
        URL.createObjectURL = blob => {
            const url = objectURL(blob)
            blobs.set(url,blob)
            return url
        }
        HTMLAnchorElement.prototype.click = function() {
            if (this.download) filesSaved.push(blobs.get(this.href))
        }
        const {jsPDF} = await toolLibrary("jspdf")
        const doc = new jsPDF({compress:false})
        for (let j=0;j<70;j++) doc.text("Synthetic page for compression test",10,10+j*3)
        window.pdf = doc.output("blob")
        window.choosePdfs = list => {
            const dt = new DataTransfer()
            list.forEach((blob,i)=>dt.items.add(new File([blob],"sample"+i+".pdf",{type:"application/pdf"})))
            const input = document.getElementById("fileInput")
            input.files = dt.files
            input.dispatchEvent(new Event("change",{bubbles:true}))
        }
        choosePdfs([pdf,pdf])
    })
    const convert = async label => {
        await wait("!document.querySelector('#convertNow').disabled", "Select " + label)
        await evaluate("document.querySelector('#convertNow').click()")
        await wait("!document.querySelector('#downloadOutput').disabled", "Export " + label)
        assert(await evaluate("document.documentElement.scrollWidth <= innerWidth+1"),label+" width")
        await evaluate("document.querySelector('#downloadOutput').click()")
    }
    await convert("merge")
    assert.equal(await evaluate(async()=> (await PDFLib.PDFDocument.load(await filesSaved[0].arrayBuffer())).getPageCount()),2)
    await evaluate("document.querySelector('[data-tool=pdf-split]').click();choosePdfs([filesSaved[0]])")
    await convert("split")
    assert.equal(await evaluate("document.querySelectorAll('#individualOutputs a').length"),2)
    assert.equal(await evaluate(async()=> (await PDFLib.PDFDocument.load(await filesSaved[1].arrayBuffer())).getPageCount()),1)
    await evaluate("document.querySelector('#downloadZip').click()")
    await wait("filesSaved.length===3","ZIP")
    assert.equal(await evaluate(async()=>Object.keys((await JSZip.loadAsync(filesSaved[2])).files).length),2)
    await evaluate("document.querySelector('[data-tool=pdf-compress]').click();choosePdfs([pdf])")
    await convert("compress")
    assert(await evaluate("filesSaved[3].size < pdf.size"))
    console.log("PDF merge, individual split, ZIP, size reduction and page counts passed")
    await openPage("/converter?tool=pdf-image")
    await evaluate(async () => {
        const {jsPDF} = await toolLibrary("jspdf")
        const doc = new jsPDF()
        for (let page = 1; page <= 250; page++) doc.addPage()
        const input = document.getElementById("fileInput")
        const files = new DataTransfer()
        files.items.add(new File([doc.output("blob")], "too-many.pdf", {type:"application/pdf"}))
        const terminate = Worker.prototype.terminate
        window.pdfWorkerReleased = false
        Worker.prototype.terminate = function() {
            window.pdfWorkerReleased = true
            return terminate.call(this)
        }
        input.files = files.files
        input.dispatchEvent(new Event("change", {bubbles:true}))
    })
    await wait("document.body.innerText.includes('250-page rendering limit')", "Page limit")
    await wait("window.pdfWorkerReleased", "Rejected PDF worker cleanup")
    assert(await evaluate("document.getElementById('convertNow').disabled"))
    console.log("251-page PDF rejected and worker released")

    await openPage("/qr-generator?type=upi")
    await evaluate(() => {
        window.exportsSaved = []
        const objectURL = URL.createObjectURL.bind(URL)
        URL.createObjectURL = blob => { exportsSaved.push(blob); return objectURL(blob) }
        HTMLAnchorElement.prototype.click = function() {}
        document.getElementById("upiId").value = "sample@test"
        document.getElementById("upiName").value = "Synthetic Example"
        document.getElementById("generateBtn").click()
    })
    for (const [format,mime] of [["png","image/png"],["jpeg","image/jpeg"],["svg","image/svg+xml"],["pdf","application/pdf"]]) {
        await evaluate(format=>document.querySelector('[data-export="'+format+'"]').click(),format)
        await wait("exportsSaved.some(b=>b.size>100&&b.type.startsWith('"+mime+"'))",format+" QR export")
    }
    console.log("Local QR exports passed")
})
