// Open every task from the visible directory. No production site or ad service.
require("./transfer_browser.cjs")(async ({openPage,assert,evaluate,size}) => {
    await openPage("/all-tools")
    const paths = await evaluate(()=>[...document.querySelectorAll(".seo-directory a.seo-related-card")].map(a=>a.pathname+a.search))
    assert(paths.length >= 40)
    const actions = new Set()
    let inputs=0
    for (const path of paths) {
        await openPage(path)
        for (const width of [320,360,375,390,412,430,768,1024,1366,1440,1920]) {
            await size(width)
            const issues = await evaluate(()=>{
                const issues=[]
                if (document.documentElement.scrollWidth > innerWidth + 1) issues.push("overflow")
                if (document.querySelectorAll("h1").length !== 1) issues.push("main heading")
                const {initialTool,initialTab,initialFormat}=document.body.dataset
                if (initialTool && document.querySelector(".tool-card.active")?.dataset.tool !== initialTool)
                    issues.push("converter preset")
                if (initialTab && document.querySelector(".passport-tab.active")?.dataset.tab !== initialTab)
                    issues.push("portrait preset")
                const format = document.getElementById(initialTool==="pdf-image" ? "pdfOutputFormat" : "imageFormat")
                if(initialFormat && format?.value!==initialFormat) issues.push("output format")
                if(document.querySelector("script[src*='guide-ad'],script[src*='googletagmanager'],.adsbygoogle")) issues.push("tag")
                return issues
            })
            assert.deepEqual(issues,[],path+" "+width+" "+issues)
        }
        const action = await evaluate("document.querySelector('.seo-primary-action')?.getAttribute('href')")
        if (action) actions.add(action)
        else inputs++
    }
    for(const path of actions){
        await openPage(path)
        assert(await evaluate("document.querySelector('main') && !document.querySelector('.qs-error')"),path)
        const target=new URL(path,"https://example.org").searchParams
        if(target.has("tab")) assert.equal(await evaluate("document.querySelector('.quickqr-tab.active')?.dataset.tab"),target.get("tab"))
        if(target.has("type")) assert.equal(await evaluate("document.querySelector('.qr-type-card.active')?.dataset.type"),target.get("type"))
    }
    console.log(paths.length+" directory entries, "+inputs+" workspaces and "+actions.size+" distinct launch links passed at 11 widths (320–1920 px)")
})
