require("./transfer_browser.cjs")(async ({openPage, evaluate, assert, sleep}) => {
    await openPage("/passport-photo-compressor")
    const wait = async condition => {
        for (let i=0; i<300; i++) {
            if (await evaluate(condition)) return
            await sleep(100)
        }
        throw Error(condition + " " + await evaluate("passportError.textContent"))
    }
    await evaluate(async () => {
        const c = document.createElement("canvas")
        c.width = 500
        c.height = 600
        const ctx = c.getContext("2d")
        for (let i=0;i<600;i++) {
            ctx.fillStyle = "rgb("+(i%255)+",60,155)"
            ctx.fillRect(0,i,500,1)
        }
        const dt = new DataTransfer()
        dt.items.add(new File([await new Promise(r=>c.toBlob(r))], "sample.png", {type:"image/png"}))
        passportInput.files = dt.files
        passportInput.dispatchEvent(new Event("change", {bubbles:true}))
        HTMLAnchorElement.prototype.click = function() {
            if (this.download) window.resultBytes = fetch(this.href).then(r=>r.blob())
        }
    })
    await wait("!createCompressedPhoto.disabled")
    await evaluate("targetBytes.value='102400';compressFormat.value='image/jpeg';createCompressedPhoto.click()")
    await wait("!downloadPhoto.disabled")
    await evaluate("downloadPhoto.click()")
    await wait("!!window.resultBytes")
    const result = await evaluate(async () => {
        const blob = await window.resultBytes
        const bitmap = await createImageBitmap(blob)
        return [blob.type, blob.size, bitmap.width, bitmap.height, compressInfo.textContent]
    })
    console.log(result)
    assert.equal(result[0],"image/jpeg")
    assert(result[1] > 0 && result[1] <= 102400)
    assert.deepEqual(result.slice(2,4), [500,600])
    assert.match(result[4], /target reached/i)
})
