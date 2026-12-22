process.env.TEST_EVENT_GALLERY = "1"
require("./transfer_browser.cjs")(async ({openPage, evaluate, assert, size, sleep, shot}) => {
    await openPage("/fixture-organizer")
    await evaluate(() => {
        document.querySelector('[data-do="new-album"]').click()
        document.querySelector('#actionForm [name=name]').value = "hpy"
    })
    for (const width of [1366,768,390]) {
        await size(width)
        for (const theme of ["light","dark"]) {
            await evaluate(mode=>window.setQuickShareTheme(mode),theme)
            await sleep(250)
            assert(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
            if (process.env.TEST_SHOTS) await shot("album"+width+theme)
        }
    }
    await evaluate(() => {
        const original = window.fetch
        window.keys = []
        window.fetch = async (path, options) => {
            if (path.endsWith("/album")) {
                keys.push(options.body.get("idempotency_key"))
                if (keys.length === 1) throw new Error("Synthetic network interruption")
            }
            return original(path, options)
        }
        const form = document.getElementById("actionForm")
        form.requestSubmit()
        form.requestSubmit()
    })
    await sleep(350)
    assert(await evaluate("keys.length===1 && !document.querySelector('#actionForm [type=submit]').disabled"))
    await evaluate("document.querySelector('#actionForm').requestSubmit()")
    for (let i=0;i<100 && await evaluate("document.querySelector('#actionDialog').open");i++) await sleep(100)
    assert(await evaluate("keys.length===2 && !!keys[0] && keys[0]===keys[1] && !document.querySelector('#actionDialog').open"))
    console.log("Album form retry and double submit passed")
})
