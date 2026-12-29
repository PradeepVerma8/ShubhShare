// The shared Chrome fixture intercepts pagead2 with an empty response and blocks external DNS.
process.env.TEST_PUBLIC_PAGES = "1"
require("./transfer_browser.cjs")(async ({openPage, evaluate, assert, sleep}) => {
    const requests = () => evaluate(() => performance.getEntriesByType("resource")
        .filter(r => /googlesyndication|doubleclick|googleadservices/.test(r.name)).length)
    for (const path of ["/", "/cookies", "/privacy-policy", "/guides", "/qr-code-scanner",
        "/text-qr-code-generator", "/qr/digital-card", "/quickevent", "/send", "/receive", "/merge-pdf"]) {
        await openPage(path)
        assert.equal(await requests(), 0, path)
        assert.equal(await evaluate("!!document.querySelector('#guide-unit,.adsbygoogle,script[src*=googlesyndication]')"), false)
    }
    const guide = "/guides/compress-image-to-target-size"
    for (const scenario of ["missing", "denied", "slow"]) {
        await openPage(guide)
        await evaluate(async scenario => {
            for (const id of ["guide-unit", "guide-consent-status", "guide-privacy"]) {
                const el = document.createElement("div")
                el.id = id
                document.body.append(el)
            }
            if (scenario !== "missing") {
                window.__tcfapi = (_, v, cb) => window.tcfCallback = cb
                window.quickShareCMP = {open(){}, subscribe(cb){window.decision = cb}}
            }
            const script = document.createElement("script")
            script.src = "/static/js/guide-ad.js"
            Object.assign(script.dataset, {account:"test-only", slot:"123"})
            await new Promise((resolve,reject) => {
                script.onload = resolve
                script.onerror = reject
                document.head.append(script)
            })
        }, scenario)
        await sleep(350)
        assert.equal(await requests(), 0)
        if (scenario === "missing") continue
        await evaluate(allowed => {
            window.tcfCallback({cmpStatus:"loaded",eventStatus:"tcloaded",tcString:"mock",purpose:{consents:{1:allowed}}},true)
            window.decision({status:"complete",tcString:"mock",tcfReady:true,googleAdsAllowed:allowed,personalized:false})
        }, scenario === "slow")
        await sleep(500)
        assert.equal(await requests(), scenario === "slow" ? 1 : 0)
        await evaluate("window.tcfCallback({},false)")
        assert.equal(await evaluate("document.querySelectorAll('.adsbygoogle').length"),0)
    }
    await openPage(guide)
    assert.equal(await requests(),0)
    await openPage("/")
    assert.equal(await requests(),0)
    console.log("Excluded pages, mock consent decisions, withdrawal and navigation passed")
})
