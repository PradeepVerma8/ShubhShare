require("./transfer_browser.cjs")(async ({openPage,evaluate,assert,size,send,sleep,key,shot,navigate})=>{
    const wait=async test=>{
        for(let i=0;i<120;i++) {if(await evaluate(test))return; await sleep(100)}
        throw Error(test)
    }
    await size(390)
    await openPage("/")
    assert.equal(await evaluate("document.documentElement.lang"),"en")
    const search=async text=>evaluate(q=>{
        const input=document.getElementById("qs-query")
        input.value=q
        input.dispatchEvent(new Event("input"))
        return [...document.querySelectorAll(".qs-item:not([hidden])")].map(a=>a.pathname+a.search)
    },text)
    for (const [q,expected] of Object.entries({
        "JPG to JPEG":"/image-converter","JPG to PDF":"/jpg-to-pdf","JPEG to pdf":"/jpg-to-pdf",
        "PDF merge":"/merge-pdf","Merge PDF":"/merge-pdf","Split PDF":"/split-pdf","Compress PDF":"/compress-pdf",
        "Background remover":"/remove-image-background","QR scanner":"/qr-code-scanner",
        "Passport photo":"/passport-size-photo-maker","Image compressor":"/image-compressor"
    })) {
        const matches=await search(q)
        assert.equal(matches[0],expected,q)
        assert.equal(new Set(matches).size,matches.length,q)
        if(q==="Passport photo")assert(matches.length>=8,q)
    }
    assert.deepEqual(await search("JPG to DOCX"),[])
    await search("Merge PDF")
    await evaluate("document.getElementById('qs-query').focus()")
    await key("ArrowDown")
    assert(await evaluate("document.activeElement.pathname==='/merge-pdf'"))
    await key("Escape")
    await evaluate("document.getElementById('explore-tools').click()")
    assert(await evaluate(() => {
        const count = document.querySelectorAll(".qs-item:not([hidden])").length
        return count === document.querySelectorAll(".qs-item").length &&
            document.getElementById("qs-feedback").innerText === count + " shortcuts"
    }))
    await evaluate(async () => {
        const script = document.createElement("script")
        script.src = "/static/js/hindi.js"
        await new Promise((resolve,reject) => {script.onload=resolve;script.onerror=reject;document.head.append(script)})
        window.qsTranslate(true)
        document.querySelector('[data-category=sharing]').click()
    })
    await wait("document.getElementById('qs-feedback').textContent === '2 शॉर्टकट'")
    assert(await evaluate(() => ["#explore-tools","#qs-all","[data-category=all]"].every(selector => {
        const item = document.querySelector(selector)
        return item.innerText.includes(selector === "[data-category=all]" ? "सभी टूल" : "शॉर्टकट") && item.querySelector("svg").getBoundingClientRect().width >= 14
    })))
    await evaluate("window.qsTranslate(false)")
    assert.equal(await evaluate("document.getElementById('qs-feedback').textContent"),"2 shortcuts")
    assert.equal(await evaluate("document.querySelectorAll('.qs-item:not([hidden])').length"),2)
    await evaluate("document.getElementById('qs-clear').click();document.querySelector('.qs-favorite').click();localStorage.setItem('qs-recent-consent','yes')")
    await openPage("/scanner")
    await evaluate("Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{throw new DOMException('Denied','NotAllowedError')}}});openCameraBtn.click()")
    await wait("cameraStatus.textContent.includes('gallery') && !galleryBtn.disabled")
    await evaluate("history.back()")
    await wait("location.pathname==='/' && document.readyState==='complete'")
    await wait("!!document.querySelector('#qs-stars a') && document.querySelector('#qs-recents a')?.pathname==='/scanner' ")
    await evaluate("history.forward()")
    await wait("location.pathname==='/scanner' && document.readyState==='complete'")
    assert.equal(await evaluate("location.pathname"),"/scanner")
    await openPage("/")
    await evaluate("localStorage.setItem('quickshare-language','hi')")
    for(const url of ["/","/all-tools","/merge-pdf","/passport","/qr-generator","/scanner","/send","/receive","/quickevent#organizer-login","/contact"]){
        await openPage(url)
        if (url === "/all-tools") {
            assert(await evaluate(() => document.getElementById("directory-count").innerText ===
                document.querySelectorAll(".seo-directory .seo-related-card").length + " directory entries"))
        }
        assert(await evaluate("document.documentElement.lang==='en' && !document.querySelector('#qs-language') && document.querySelector('#qs-nav a').textContent==='Home'"))
        if(url==="/qr-generator"){
            await evaluate("generateBtn.click()")
            await wait("!qrValidation.hidden && qrValidation.textContent.trim().length > 0 && testQrBtn.disabled")
        }
        if(url==="/receive")await wait("!workspace.hidden")
        if(url==="/send")await wait("!workspace.hidden && !document.querySelector('#sessionClock,#expiryMinutes')")
        for(const w of [320,360,375,390,412,430,768,1024,1366,1440,1920]){
            await size(w)
            const overflow=await evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)
            if(overflow)console.log(url,w,await evaluate(()=>[...document.querySelectorAll("main *,header *")].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,4).map(e=>e.id||e.className||e.tagName)))
            assert(!overflow,url+" overflow "+w)
            if(process.env.TEST_SHOTS && url==='/' && [390,1366].includes(w))await shot("en"+w)
        }
    }
    assert.equal(await evaluate("document.querySelector('#qs-nav a').textContent"),"Home")
    await openPage("/help")
    const helpResults = query => evaluate(query => {
        const input = document.querySelector("#help-filter input")
        input.value = query
        input.dispatchEvent(new Event("input"))
        return [...document.querySelectorAll(".qs-question")].filter(item => item.offsetHeight).map(item => item.querySelector("summary").innerText)
    }, query)
    const topics = await helpResults("")
    assert((await helpResults("QR")).some(label => label.includes("wrong page")))
    assert((await helpResults("pairing")).some(label => label.includes("Transfer a file")))
    assert.deepEqual(await helpResults("no-such-help-item"), [])
    assert.deepEqual(await helpResults(""), topics)
    console.log("Help search across headings and answers, no matches and reset passed")
    console.log("Exact search, keyboard, categories, favorites, recents, camera fallback, back/forward, English with legacy preferences and 110 responsive layouts passed")
})
