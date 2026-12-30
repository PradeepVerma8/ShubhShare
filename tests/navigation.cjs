process.env.TEST_PUBLIC_PAGES = "1"
require("./transfer_browser.cjs")(async ({openPage, evaluate, assert, size, send, key, shot, sleep, navigate}) => {
    const pages = {
        "/":"Home", "/quickevent":"QuickEvent", "/send":"All Tools", "/receive":"All Tools",
        "/scanner":"All Tools", "/converter":"All Tools", "/passport":"All Tools", "/qr-generator":"All Tools",
        "/all-tools":"All Tools", "/guides":"Guides", "/guides/compress-pdf":"Guides", "/about":"", "/contact":"",
        "/privacy-policy":"", "/terms":"", "/help":""
    }
    await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]})
    const issues = []
    for (const [path, active] of Object.entries(pages)) {
        await openPage(path)
        assert(await evaluate(()=>document.readyState==="complete" &&
            [...document.querySelectorAll('link[rel="stylesheet"]')].every(link=>link.sheet)),
            "Navigation assets missing on "+path)
        const current = await evaluate(() => [...document.querySelectorAll("#qs-nav > [aria-current]")].map(a=>a.textContent).join())
        if (current !== active) issues.push([path,current])
        for (const width of [320,360,390,768,1024,759,760,1366,1440,1920]) {
            await size(width)
            // Wait for the breakpoint listener before measuring every page.
            await evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve(true))))
            for (const theme of ["dark","light"]) {
                const bad = await evaluate(theme => {
                    const find = s => document.querySelector(s)
                    if (document.documentElement.dataset.theme !== theme) find("#qs-theme").click()
                    const menu = find("#qs-menu"), mobile = menu.offsetWidth > 0
                    if (mobile) menu.click()
                    const items = [...document.querySelectorAll("#qs-nav > [data-section]")]
                    const bad = []
                    if (items.map(a=>a.textContent).join() !== "Home,All Tools,Guides,QuickEvent") bad.push("labels")
                    if (find("#qs-language") || document.documentElement.dataset.theme !== theme) bad.push("preferences")
                    const boxes = [find(".qs-top .brand"),...items,...find(".qs-nav-end").children].filter(n=>n.offsetWidth).map(n=>n.getBoundingClientRect())
                    if (boxes.some((a,i)=>a.height<44 || a.left<0 || a.right>innerWidth || boxes.slice(i+1).some(b=>a.x<b.right-1 && b.x<a.right-1 && a.y<b.bottom-1 && b.y<a.bottom-1))) bad.push("bounds")
                    if (document.documentElement.scrollWidth > innerWidth) bad.push("overflow")
                    document.body.click()
                    if (menu.getAttribute("aria-expanded")!=="false") bad.push("outside")
                    return bad
                },theme)
                if (bad.length) {
                    const snapshot=await evaluate(()=>({
                        ready:document.readyState, width:document.documentElement.scrollWidth,
                        theme:document.documentElement.dataset.theme,
                        missingCSS:[...document.querySelectorAll('link[rel="stylesheet"]')].filter(l=>!l.sheet).map(l=>l.pathname),
                        boxes:[...document.querySelectorAll(".qs-top .brand,#qs-nav > [data-section],.qs-nav-end > *")]
                            .map(n=>[n.id||n.className,n.offsetWidth,n.offsetHeight])
                    }))
                    issues.push([path,width,theme,bad,snapshot])
                }
                if (path === "/quickevent" && process.env.TEST_SHOTS && [390,768,1366].includes(width)) await shot("event-"+theme+width)
                if (path === "/" && [390,768,1366].includes(width)) {
                    if (process.env.TEST_SHOTS) await shot(theme+width)
                    await evaluate(() => {
                        const menu=document.querySelector("#qs-menu")
                        if (menu.offsetWidth) menu.click()
                        document.querySelector("#tool-toggle").focus()
                    })
                    await key("ArrowDown")
                    assert(await evaluate("document.activeElement.matches('.qs-directory')"))
                    assert(await evaluate(() => {
                        const group = [...document.querySelectorAll("#tool-menu summary")].find(s=>s.textContent==="QuickEvent")
                        const organization = document.querySelector("[data-section=organization]")
                        return organization.pathname==="/quickevent" && group?.parentElement.querySelector("a").pathname===organization.pathname &&
                            group.getBoundingClientRect().top < innerHeight &&
                            [...document.querySelectorAll("#tool-menu a")].every(a=>a.getBoundingClientRect().right<=innerWidth)
                    }))
                    if (process.env.TEST_SHOTS) await shot(theme+width+"-tools")
                    await key("ArrowDown")
                    assert(await evaluate("document.activeElement.matches('summary')"))
                    await key("Escape")
                    assert(await evaluate("document.activeElement.id==='tool-toggle' && document.querySelector('#tool-menu').hidden"))
                    await key("Escape")
                }
            }
        }
    }
    await openPage("/")
    assert.equal(await evaluate("document.querySelector('.qs-login').getAttribute('href')"),"/quickevent#organizer-login")
    assert.equal(await evaluate("[...document.querySelectorAll('#tool-menu a')].find(a=>a.pathname==='/quickevent').pathname"),"/quickevent")
    if (issues.length) console.error(JSON.stringify(issues.slice(0,2)))
    assert.deepEqual(issues,[])
    await size(390)
    await sleep(150)
    await evaluate("document.querySelector('#qs-menu').focus()")
    for (const type of ["keyDown","keyUp"]) {
        await send("Input.dispatchKeyEvent", {type, key:" ", code:"Space", windowsVirtualKeyCode:32})
    }
    assert(await evaluate("document.activeElement.dataset.section==='home'"))
    await navigate(() => evaluate("document.querySelector('[data-section=home]').click()"))
    assert(await evaluate("document.querySelector('#qs-menu').getAttribute('aria-expanded')==='false'"))
    await sleep(250)
    assert.equal(await evaluate("document.querySelector('#qs-nav > [aria-current]').textContent"),"Home")
    await openPage("/quickevent#organizer-login")
    assert(await evaluate("!!document.querySelector('#organizer-login')"))
    assert(await evaluate("document.querySelector('.qs-login').getAttribute('href') === (document.querySelector('.qe-actions a[href*=google]')?.getAttribute('href') || '/quickevent#organizer-login')"))
    await evaluate("document.querySelector('.event-intro a').click()")
    await sleep(200)
    assert(await evaluate("location.hash==='#guest-help' && document.querySelectorAll('#guest-help li').length===3"))
    assert(await evaluate("document.querySelectorAll('.qs-task-help details').length===4"))
    console.log("Navigation passed on", Object.keys(pages).length, "pages, 10 widths, both themes")
})
