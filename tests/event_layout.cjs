process.env.TEST_EVENT_GALLERY = "1"
require("./transfer_browser.cjs")(async ({openPage, size, evaluate, sleep, shot, assert}) => {
    for (const [name, path] of [["overview", "/quickevent"], ["album", "/fixture-empty-gallery"]]) {
        await openPage(path)
        for (const width of [1366, 820, 390, 320]) {
            await size(width)
            for (const theme of ["light", "dark"]) {
                await evaluate(t => document.documentElement.dataset.theme = t, theme)
                await sleep(650)
                const diff = await evaluate(page => {
                    const rect = selector => document.querySelector(selector).getBoundingClientRect()
                    const overview = page === "overview"
                    const outer = rect(overview ? ".qs-nav-wrap" : "#emptyGallery")
                    const inner = rect(overview ? ".qe-hero" : "#firstAlbum")
                    return [Math.abs(outer.left + outer.right - inner.left - inner.right),
                        overview ? Math.abs(outer.width - inner.width) : 0,
                        document.documentElement.scrollWidth - innerWidth, inner.width]
                }, name)
                console.log(name, width, theme, diff)
                assert(diff.slice(0,3).every(value => value <= 1) && diff[3] > 0)
                if (process.env.TEST_SHOTS && width > 320) await shot(name + width + theme)
            }
        }
    }
})
