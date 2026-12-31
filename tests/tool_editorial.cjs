// Run after scripts/audit_tool_content.py. Uses the isolated browser fixture.
const fs = require("node:fs")
process.env.TEST_SHOTS = "reports/content-quality"
process.env.TEST_PUBLIC_PAGES = "1"
const paths = fs.readFileSync(process.env.TEST_SHOTS + "/page-inventory.csv","utf8")
    .trim().split(/\r?\n/).slice(1).map(row => row.split(",")[0])
require("./transfer_browser.cjs")(async ({openPage, evaluate, size, assert, shot, send}) => {
    assert.equal(paths.length,29)
    await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]})
    for (const path of paths) {
        await openPage(path)
        await evaluate(() => {
            document.querySelector(".qs-task-help").open = true
            document.querySelector("[data-output-check]").closest("details").open = true
        })
        for (const width of [320,360,375,390,412,768,1024,1366,1440]) {
            await size(width,900)
            for (const theme of ["light","dark"]) {
                await evaluate("document.documentElement.dataset.theme=" + JSON.stringify(theme))
                const issues = await evaluate(() => {
                    const block = document.querySelector("#route-help")
                    const rect = block.getBoundingClientRect()
                    return [rect.left < -1,rect.right > innerWidth+1,block.scrollWidth > block.clientWidth+1,
                        document.documentElement.scrollWidth > innerWidth+1,
                        !block.querySelector("[data-output-check]")?.offsetHeight,
                        performance.getEntriesByType("resource").some(r=>/googlesyndication|google-analytics|googletagmanager|doubleclick/.test(r.name))]
                })
                assert(!issues.some(Boolean), [path,width,theme,issues].join(" "))
                if (["/passport-size-photo-maker","/png-to-pdf"].includes(path) && [390,768,1366].includes(width)) {
                    await evaluate("document.querySelector('.qs-task-help').scrollIntoView({behavior:'instant'})")
                    await shot(path.slice(1)+"-"+width+"-"+theme)
                }
            }
        }
        console.log(path,"18 layouts passed")
    }
})
