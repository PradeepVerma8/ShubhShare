// Local fixtures only. Exercise the production converter bundle.
const locked = process.env.LOCKED_PDF && require("node:fs").readFileSync(process.env.LOCKED_PDF,"base64")
require("./transfer_browser.cjs")(async ({openPage, evaluate, assert}) => {
    for (const path of ["/merge-pdf", "/split-pdf", "/compress-pdf", "/pdf-to-image"]) {
        await openPage(path)
        const results = await evaluate(async encrypted => {
            const {PDFDocument} = await toolLibrary("PDFLib")
            const pdf = await PDFDocument.create()
            pdf.addPage([100, 200])
            const data = await pdf.save()
            const input = document.querySelector("#fileInput")
            const progress = document.querySelector("#conversionProgress")
            const wait = async predicate => {
                for (let i = 0; i < 200 && !predicate(); i++) await new Promise(r => setTimeout(r, 50))
                if (!predicate()) throw Error(location.pathname + " " + progress.textContent)
            }
            async function choose(method, content, name, type) {
                const dt = new DataTransfer()
                dt.items.add(new File([content], name, {type}))
                if (method === "paste") document.dispatchEvent(new ClipboardEvent("paste", {clipboardData:dt}))
                else if (method === "drop") document.querySelector("#dropzone").dispatchEvent(new DragEvent("drop", {dataTransfer:dt}))
                else {
                    input.files = dt.files
                    input.dispatchEvent(new Event("change"))
                }
            }
            await choose("picker", data, "keep.pdf", "application/pdf")
            await wait(() => document.querySelector(".selected-file"))
            const checks = []
            for (const args of [
                ...(encrypted ? [["picker", Uint8Array.from(atob(encrypted), c => c.charCodeAt(0)), "locked.pdf", "application/pdf"]] : []),
                ["paste", await new Promise(r=>document.createElement("canvas").toBlob(r)), "bad.png", "image/png"],
                ["drop", data, "wrong.png", "application/pdf"],
                ["picker", data, "fake.pdf", "image/png"],
                ["paste", "", "empty.pdf", "application/pdf"],
                ["picker", "%PDF-1.4\nbroken\n%%EOF", "broken.pdf", "application/pdf"]
            ]) {
                progress.removeAttribute("role")
                await choose(...args)
                await wait(() => progress.getAttribute("role") === "alert")
                checks.push(document.querySelectorAll(".selected-file").length === 1 &&
                    document.querySelector(".selected-file").textContent.includes("keep.pdf"))
            }
            return checks
        }, locked)
        assert.deepEqual(results, Array(locked ? 6 : 5).fill(true), path)
        console.log(path, "accepted PDF retained for all invalid inputs")
    }
})
