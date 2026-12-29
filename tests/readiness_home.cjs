// Exercise real theme and scroll changes in the loopback fixture.
process.env.TEST_PUBLIC_PAGES="1"
require("./transfer_browser.cjs")(async ({openPage,evaluate,size,shot,assert,sleep})=>{
    await openPage("/")
    for (const width of [375,768,1366]) {
        await size(width,844)
        for (const theme of ["light","dark"]) {
            await evaluate(t=>window.setQuickShareTheme(t),theme)
            await evaluate("window.scrollTo({top:0,behavior:'instant'})")
            await sleep(550)
            assert(await evaluate("document.documentElement.scrollWidth <= innerWidth+1"))
            if (process.env.TEST_SHOTS) await shot(theme+width)
            await evaluate("document.getElementById('tools').scrollIntoView({behavior:'instant'})")
            await sleep(350)
            const state=await evaluate(()=>{
                const threshold=document.querySelector('.qs-top').offsetHeight+90
                const rect=document.getElementById('tools').getBoundingClientRect()
                const section=rect.top<=threshold && rect.bottom>threshold?'tools':'home'
                return [section, document.querySelector('#qs-nav [aria-current]')?.dataset.section]
            })
            assert.equal(state[0],state[1])
        }
    }
    console.log("Home width, themes and active navigation passed")
})
