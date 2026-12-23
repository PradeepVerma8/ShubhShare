// Synthetic, loopback-only UI checks. No valid pairing code is submitted.
require("./transfer_browser.cjs")(async ({openPage, evaluate, send, sleep, assert}) => {
    const viewport = (width,height) => send("Emulation.setDeviceMetricsOverride",
        {width,height,deviceScaleFactor:1,mobile:false})
    await viewport(1280,720)
    await openPage("/receive")
    for (let n=0; n<100 && await evaluate("workspace.hidden"); n++) await sleep(100)
    assert(await evaluate("connectDevice.offsetHeight && connectDevice.getBoundingClientRect().bottom<=innerHeight"))
    await viewport(320,568)
    assert(await evaluate(() => {
        const input = document.getElementById("connection-code")
        input.value = "12"
        connectDevice.click()
        const valid = input === document.activeElement && input.value === "12" &&
            input.getAttribute("aria-invalid") === "true" && input.getAttribute("aria-describedby") === "secureError" &&
            input.nextElementSibling === secureError && !secureError.hidden
        input.dispatchEvent(new Event("input"))
        return valid && secureError.hidden && !input.hasAttribute("aria-invalid")
    }))
    for (const path of ["/","/all-tools"]) {
        await openPage(path)
        const search = term => evaluate(term => {
            const field = document.querySelector("#qs-query,#directory-query")
            field.value = term
            field.dispatchEvent(new Event("input"))
            return [...document.querySelectorAll(".qs-item,.seo-directory .seo-related-card")]
                .filter(card=>card.offsetWidth).map(card=>card.getAttribute("href"))
        },term)
        const results = await search("  PdF  ")
        assert.deepEqual(results.slice(0,3),["/merge-pdf","/split-pdf","/compress-pdf"])
        console.log(path,results)
        for (const url of ["/merge-pdf","/split-pdf","/compress-pdf","/jpg-to-pdf","/png-to-pdf","/pdf-to-jpg","/pdf-to-png"])
            assert(results.includes(url),url)
        assert(!results.some(url=>url.includes("qr") || url==="/image-converter"))
        assert.equal((await search("QR scanner"))[0],"/qr-code-scanner")
        const convert = await search("convert")
        assert.equal(convert.filter(url=>url==="/image-converter"||url==="/converter").length,1)
    }
    await openPage("/converter")
    await evaluate(async () => {
        const files = new DataTransfer()
        const png = await new Promise(resolve => document.createElement("canvas").toBlob(resolve))
        files.items.add(new File([png],"valid.png",{type:"image/png"}))
        files.items.add(new File(["invalid"],"broken.png",{type:"image/png"}))
        fileInput.files = files.files
        fileInput.dispatchEvent(new Event("change"))
    })
    for (let n=0; n<100 && await evaluate("convertNow.disabled"); n++) await sleep(100)
    assert(await evaluate("!convertNow.disabled && !!conversionProgress.textContent && conversionProgress.getAttribute('role')==='alert'"))
    await openPage("/converter")
    for (const [tool,label] of Object.entries({
        "pdf-merge":"Merge PDF","pdf-split":"Split PDF","pdf-compress":"Compress PDF",
        "image-pdf":"Create PDF","pdf-image":"Convert to Images",resize:"Resize Image",
        crop:"Crop Image",rotate:"Rotate Image",compress:"Compress Image",bulk:"Convert All"
    })) {
        assert(await evaluate((tool,label)=>{
            const button = document.querySelector('[data-tool="'+tool+'"]')
            button.click()
            return convertNow.textContent.trim()===label && !!convertNow.querySelector("svg") &&
                button.getAttribute("aria-pressed")==="true"
        },tool,label),tool)
    }
    await viewport(768,1024)
    await openPage("/passport")
    await evaluate(async () => {
        const canvas = document.createElement("canvas")
        canvas.width = 512
        canvas.height = 600
        const files = new DataTransfer()
        files.items.add(new File([await new Promise(r=>canvas.toBlob(r))],"fixture.png",{type:"image/png"}))
        passportInput.files = files.files
        passportInput.dispatchEvent(new Event("change"))
    })
    for (let n=0; n<150 && await evaluate("createPassportPhoto.disabled"); n++) await sleep(100)
    await evaluate("scrollTo({top:0,behavior:'instant'})")
    await sleep(500)
    console.log(await evaluate("[mobileGenerate.disabled,createPassportPhoto.getBoundingClientRect().toJSON(),mobileGenerate.parentElement.getBoundingClientRect().toJSON(),innerHeight]"))
    assert(await evaluate(() => {
        const action = createPassportPhoto.getBoundingClientRect()
        const bar = mobileGenerate.parentElement.getBoundingClientRect()
        return !mobileGenerate.disabled && action.height >= 44 && action.bottom < bar.top && bar.bottom <= innerHeight
    }),"Tablet action must clear the mobile bar")
    await viewport(320,568)
    await openPage("/qr-generator")
    await evaluate("websiteUrl.value='';generateBtn.click()")
    assert(await evaluate("document.activeElement===websiteUrl && websiteUrl.getAttribute('aria-invalid')==='true' && !qrValidation.hidden"))
    await evaluate("document.querySelector('[data-type=wifi]').click(); generateBtn.click()")
    assert(await evaluate("document.activeElement===wifiSsid && wifiSsid.closest('label').nextElementSibling===qrValidation"))
    await evaluate("document.querySelector('[data-type=url]').click()")
    assert(await evaluate("document.querySelectorAll('#qrValidation').length===1 && qrValidation.hidden"))
    console.log("Pairing feedback, search and converter labels passed")
})
