const fs = require("node:fs")
process.env.TEST_PUBLIC_PAGES = "1"
process.env.TEST_SHOTS ||= "reports/design"
fs.mkdirSync(process.env.TEST_SHOTS,{recursive:true})
require("./transfer_browser.cjs")(async ({openPage,size,evaluate,shot,assert,send,sleep,errors})=>{
    await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]})
    await openPage("/")
    const failed = []
    for(const theme of ["dark","light"]) {
        await evaluate(t=>window.setQuickShareTheme(t),theme)
        for(const [w,h] of [[1095,970],[390,920],[1440,900],[390,844],[768,1024],[320,568],[1280,720],[1366,768],[1920,1080],[360,800],[375,812],[412,915],[430,932],[1024,768]]) {
            await size(w,h)
            await sleep(300)
            const state = await evaluate(()=>({
                dock:[...document.querySelectorAll('.mobile-dock > *')].filter(el=>{
                    const box = el.getBoundingClientRect()
                    return box.height >= 44 && box.bottom <= innerHeight && el.contains(
                        document.elementFromPoint(box.x + box.width/2, box.y + box.height/2))
                }).length,
                overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
                missing:[...document.images].filter(i=>i.complete&&!i.naturalWidth).map(i=>i.src),
                grid:[...document.querySelectorAll(".qs-item:not([hidden])")].map(a=>a.dataset.key).join()
            }))
            // The directory now has six primary and three secondary shortcuts at every breakpoint.
            const order = "scan,pdf-merge,image-compressor,image-resizer,qr,photo,pdf-compress,image-converter,qr-scan"
            if(state.dock !== (w < 760 ? 4 : 0)||state.overflow>0||state.missing.length||state.grid!==order) failed.push([w,state])
            await shot(theme+w+(h===920?"tall":""))
            if([390,1440].includes(w) && h!==920) {
                for(const selector of [".ss-qe-banner",".qs-footer"]){
                    await evaluate(s=>document.querySelector(s).scrollIntoView({block:"center",behavior:"instant"}),selector)
                    await sleep(180)
                    await shot(theme+w+selector.slice(1))
                }
                await evaluate("scrollTo({top:0,behavior:'instant'})")
            }
        }
    }
    await size(390,844)
    assert(await evaluate(()=>{
        document.querySelector("#dock-stars").click()
        return !document.querySelector("#qs-shortcuts").hidden
    }))
    await evaluate(() => new Promise((resolve,reject)=>{
        const script=document.createElement('script')
        script.onload=resolve
        script.onerror=reject
        script.src='/static/js/hindi.js'
        document.head.append(script)
    }).then(()=>window.qsTranslate(true)))
    assert(await evaluate(()=> document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector('#dock-stars svg') && document.querySelector('#main-heading').innerText.includes('फ़ाइलें')))
    assert.deepEqual(errors,[])
    console.log({errors,failed})
    assert.deepEqual(failed,[])
})
