process.env.TEST_OFFLINE="1"
require("./transfer_browser.cjs")(async ({evaluate,send,openPage,assert,sleep}) => {
    await openPage("/")
    await evaluate(() => Promise.race([
        navigator.serviceWorker.ready.then(()=>true),
        new Promise((_,reject)=>setTimeout(()=>reject(Error("Worker registration timed out")),20000))
    ]))
    for (let i=0;i<50 && !await evaluate("!!navigator.serviceWorker.controller");i++) await sleep(100)
    assert(await evaluate("!!navigator.serviceWorker.controller"))
    await openPage("/receive")
    await openPage("/quickevent/admin/login")
    const cached=await evaluate(async()=> {
        const keys=await caches.keys()
        return (await Promise.all(keys.map(async key => (await (await caches.open(key)).keys()).map(r=>new URL(r.url).pathname)))).flat()
    })
    assert.deepEqual(cached.sort(),["/static/images/app-192.png","/static/images/app-512.png",
        "/static/images/favicon.svg","/static/offline.html","/static/quickevent/inter.woff2"].sort())
    for (const path of ["/help","/image-converter","/passport-size-photo-maker","/qr-code-generator"]) {
        await openPage(path)
        assert(await evaluate("document.title.includes('Offline') && !!document.querySelector('a[href]')"),path)
    }
    console.log("Service worker, exact static cache contents and offline navigation passed")
})
