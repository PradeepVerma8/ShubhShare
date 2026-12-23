// Run with node tests/icons.cjs using the isolated Chrome fixture.
process.env.TEST_PUBLIC_PAGES = "1"
require("./transfer_browser.cjs")(async ({openPage, evaluate, size, assert, send}) => {
    const pages = {
        "/": ".qs-actions a, .qs-item, .qs-suggestions a, .qs-search, .ss-explore :is(a,button), .qs-filters button",
        "/all-tools": ".seo-directory .seo-related-card, .seo-category h3",
        "/send": "#browseBtn, #uploadBtn, .qs-switch a",
        "/receive": "#scanPair, #connectDevice, .qs-switch a",
        "/scanner": "#openCameraBtn, #galleryBtn, #generatePdfBtn",
        "/converter": ".tool-card, #convertNow, #browseFiles, #downloadOutput",
        "/passport": ".passport-tab, #browsePassport, #createPassportPhoto",
        "/qr-generator": ".quickqr-tab, .qr-type-card",
        "/quickevent": "#organizer-login, .qe-kicker",
        "/security-policy": ".notice-nav a",
        "/help": "h1, #help-filter label, #help-tasks summary, #faq .qs-question > summary"
    }
    await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]})
    const issues = []
    for (const path of Object.keys(pages)) {
        await openPage(path)
        if (path === "/") await evaluate("if(document.getElementById('ss-filters').hidden)document.getElementById('ss-categories').click();document.querySelector('[data-category=all]').click()")
        if (!["/", "/all-tools", "/security-policy", "/help"].includes(path)) {
            assert(await evaluate(() => {
                const panels = document.querySelectorAll("details.qs-task-help")
                if (panels.length !== 1 || panels[0].open) return false
                const summary = panels[0].querySelector("summary")
                summary.click()
                for (const question of panels[0].querySelectorAll(".qs-question")) question.open = true
                return panels[0].open && summary.querySelectorAll("svg").length === 2 &&
                    panels[0].querySelector(".qs-help-body").getBoundingClientRect().height > 0
            }), "Expandable help on "+path)
            pages[path] += ", .qs-task-help > summary, .qs-task-help :is(.qs-help-links a,.qs-question summary)"
        }
        for (const width of [1440,768,390,320]) {
            await size(width)
            const result = await evaluate(selectors => {
                const bad = []
                const menu = document.getElementById("qs-menu")
                const visible = node => node.getClientRects().length && node.checkVisibility({opacityProperty:true,visibilityProperty:true})
                if (visible(menu) && menu.getAttribute("aria-expanded") !== "true") menu.click()
                for (const mode of ["dark","light"]) {
                    window.setQuickShareTheme(mode)
                    if (document.documentElement.scrollWidth > innerWidth + 1) bad.push("overflow")
                    const footer = document.querySelector(".qs-footer")
                    if (!footer || footer.querySelector("svg") || footer.querySelectorAll(".qs-footer-tools a").length !== 6 ||
                        [...footer.querySelectorAll(".qs-footer-grid a")].some(a => !visible(a) || !a.innerText.trim()))
                        bad.push(mode+" footer text links")
                    for (const selector of ["#qs-nav > a","#qs-theme",...selectors.split(", ")]) {
                        const nodes = document.querySelectorAll(selector)
                        if (!nodes.length) bad.push("missing "+selector)
                        for (const node of nodes) {
                            if (!visible(node) && !["#qs-nav > a","#qs-theme",".qs-item"].includes(selector)) continue
                            const icons = [...node.querySelectorAll("svg")].filter(visible)
                            if (!icons.length || icons.some(svg => !svg.children.length || svg.getBoundingClientRect().width < 14 || !svg.getBBox().width))
                                bad.push(mode+" "+selector+" "+node.innerText.slice(0,25))
                        }
                    }
                }
                return bad
            },pages[path])
            if (result.length) issues.push([path,width,result])
        }
    }
    assert.deepEqual(issues,[])
    console.log("Icon checks passed")
})
