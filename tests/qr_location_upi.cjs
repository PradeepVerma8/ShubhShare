// Synthetic coordinates and addresses only. No device location or payments.
process.env.TEST_PUBLIC_PAGES = "1"
require("./transfer_browser.cjs")(async ({openPage, navigate, evaluate, send, assert, sleep, size, shot}) => {
    async function fill(id, value) {
        await evaluate((id, value) => {
            const input = document.getElementById(id)
            input.value = value
            input.dispatchEvent(new Event("input", {bubbles:true}))
        }, id, value)
    }
    async function decode() {
        await sleep(400)
        await evaluate("testQrBtn.click()")
        for (let n = 0; n < 80; n++) {
            const data = await evaluate(() => {
                const canvas = qrPreview.querySelector("canvas")
                if (!canvas || !window.jsQR) return
                const pixels = canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height)
                return jsQR(pixels.data, pixels.width, pixels.height)?.data
            })
            if (data) return data
            await sleep(100)
        }
        throw Error(await evaluate("qrValidation.textContent + testResult.textContent"))
    }
    await size(390)
    await openPage("/qr-generator")
    await evaluate(() => {
        document.querySelector('[data-type="location"]').click()
        Object.defineProperty(navigator, "geolocation", {value:{getCurrentPosition: ok => {
            window.finishGPS = () => ok({coords:{latitude:28.61, longitude:77.2}})
        }}})
        useLocation.click()
        finishGPS()
        generateBtn.click()
    })
    assert.equal(new URL(await decode()).searchParams.get("query"),"28.6100000,77.2000000")
    const short = "https://maps.app.goo.gl/TestPlace123?g_st=iw"
    await evaluate("useLocation.click()")
    await fill("locationUrl", short)
    await evaluate("finishGPS();generateBtn.click()")
    assert.equal(await decode(),short)
    await navigate(() => send("Page.reload",{ignoreCache:true}))
    assert(await evaluate("!!document.getElementById('locationUrl')"))
    const place = "https://www.google.com/maps/place/Test/@28.6,77.2,16z"
    await fill("locationUrl",place)
    await evaluate("generateBtn.click()")
    assert.equal(await decode(),place)
    await fill("locationUrl","https://maps.app.goo.gl.example.org/bad")
    await evaluate("generateBtn.click()")
    assert(await evaluate("!qrPreview.firstChild && !qrValidation.hidden"))
    await openPage("/qr-generator?type=upi")
    await fill("upiId","9876543210")
    await fill("upiName","Sample User")
    await evaluate("generateBtn.click()")
    assert(await evaluate("!qrPreview.firstChild && !upiNumberFields.hidden"))
    await fill("upiHandle","@test")
    const result = new URL(await decode())
    assert.equal(result.protocol,"upi:")
    assert.equal(result.searchParams.get("pa"),"9876543210@test")
    assert.equal(result.searchParams.get("pn"),"Sample User")
    if (process.env.TEST_SHOTS) {
        for (const width of [390,768,1366]) {
            await size(width)
            for (const theme of ["dark","light"]) {
                await evaluate(theme => {
                    window.setQuickShareTheme(theme)
                    document.getElementById("payloadHeading").scrollIntoView()
                },theme)
                await sleep(400)
                await shot("quickupi"+width+theme)
            }
        }
    }
    await fill("upiId","another@test")
    assert.equal(new URL(await decode()).searchParams.get("pa"),"another@test")
    console.log("GPS, late callback, Maps links, reload, host validation and UPI QR decoding passed")
})
