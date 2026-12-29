// Only the local fixture and a simulated bridge. No real vendor or publisher account.
process.env.TEST_PUBLIC_PAGES = "1"
require("./transfer_browser.cjs")(async ({openPage, evaluate, assert, size, sleep, send, home}) => {
    const {targetId} = await send("Target.createTarget", {url:home+"cookies",background:true})
    const {sessionId} = await send("Target.attachToTarget", {targetId,flatten:false})
    // The second tab changes the preference via the real form. Observe the storage event in the first tab.
    await openPage("/cookies")
    const change = async checked => {
        const expression = `(() => {
            const sync = () => {
                const form = document.querySelector("#privacy-controls")
                if (!form || form.hidden) return setTimeout(sync,100)
                form.elements.blockAds.checked = ${checked}
                form.requestSubmit()
            }
            sync()
        })()`
        await send("Target.sendMessageToTarget",{sessionId,message:JSON.stringify({
            id:checked?1:2,method:"Runtime.evaluate",params:{expression}
        })})
        for(let i=0;i<100;i++){
            if(await evaluate("document.querySelector('[name=blockAds]').checked")===checked)return
            await sleep(100)
        }
        assert.fail("Cross-tab update did not reach the first tab")
    }
    await change(true)
    await change(false)
    await send("Target.closeTarget",{targetId})
    for (const width of [375, 1366]) {
        await size(width)
        await openPage("/cookies")
        await evaluate(() => {
            const form = document.querySelector("#privacy-controls")
            form.elements.blockAds.checked = true
            form.requestSubmit()
        })
        for (const path of ["/cookies", "/", "/guides/transfer-phone-to-laptop",
            "/wifi-qr-code-generator", "/contact", "/qr/one-time"]) {
            await openPage(path)
            assert.equal(await evaluate(() => localStorage.getItem("qs-block-ads-consent")), "yes")
            if (path === "/cookies") assert(await evaluate("document.querySelector('[name=blockAds]').checked"))
            if (path.startsWith("/guides/")) {
                await evaluate(async () => {
                    for (const id of ["guide-unit","guide-privacy","guide-consent-status"]) {
                        const el = document.createElement("div")
                        el.id = id
                        document.body.append(el)
                    }
                    const script = document.createElement("script")
                    script.dataset.adapter = "/static/js/guide-ad.js?blocked-bridge"
                    script.src = "/static/js/guide-ad.js"
                    await new Promise((resolve,reject) => {
                        script.onload = resolve
                        script.onerror = reject
                        document.head.append(script)
                    })
                })
            }
            await sleep(120)
            assert.equal(await evaluate(() => performance.getEntriesByType("resource")
                .filter(r => /blocked-bridge|googlesyndication|doubleclick|googleadservices|adsbygoogle/.test(r.name)).length), 0, path)
        }
        await openPage("/cookies")
        await evaluate(() => {
            const form = document.querySelector("#privacy-controls")
            form.elements.blockAds.checked = false
            form.requestSubmit()
        })
        await openPage("/guides/transfer-phone-to-laptop")
        assert.equal(await evaluate("document.querySelectorAll('.adsbygoogle,script[src*=googlesyndication]').length"),0)
        for(const [offset,path] of [[-1,"/cookies"],[1,"/guides/transfer-phone-to-laptop"]]){
            await evaluate(n=>{setTimeout(()=>history.go(n),0)},offset)
            for(let i=0;i<100;i++){
                await sleep(100)
                if(await evaluate("location.pathname")===path)break
            }
            assert.equal(await evaluate("location.pathname"),path)
            assert.equal(await evaluate(() => performance.getEntriesByType("resource")
                .filter(r=>/googlesyndication|doubleclick|googleadservices|adsbygoogle/.test(r.name)).length),0)
        }
        console.log(width,"opt-out persisted, no bridge or ad request, no implicit consent")
    }
})
