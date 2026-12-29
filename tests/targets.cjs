process.env.TEST_PUBLIC_PAGES = "1"
require("./transfer_browser.cjs")(async ({openPage, evaluate, size, shot, assert, sleep}) => {
    await openPage("/")
    for (const width of [320,360,390,412,768,1024,1366,1440]) {
        await size(width,850)
        for (const theme of ["light","dark"]) {
            await evaluate(t => window.setQuickShareTheme(t),theme)
            await sleep(300)
            assert(await evaluate("document.documentElement.scrollWidth <= innerWidth+1"),width+" "+theme)
            if (process.env.TEST_SHOTS && [390,768,1366].includes(width)) await shot("home-"+theme+width)
        }
    }
    assert.equal(await evaluate("document.querySelectorAll('.qs-item:not([hidden])').length"),9)
    for (const path of ["/","/all-tools"]) {
        await openPage(path)
        const search = q => evaluate(q=>{
            const input=document.querySelector("#qs-query,#directory-query")
            input.value=q
            input.dispatchEvent(new Event("input"))
            return [...document.querySelectorAll(".qs-item,.seo-directory .seo-related-card")]
                .filter(a=>a.offsetWidth).map(a=>a.pathname+a.search)
        },q)
        for(const [expected,terms] of Object.entries({
            "/image-compressor":["photo chota karo","photo ka size kam karo","फोटो कम करें"],
            "/merge-pdf":["pdf jodna","pdf jodo","merge pdf","पीडीएफ जोड़ें"],
            "/image-resizer":["photo resize","300x400","photo ka size badlo"],
            "/remove-image-background":["background hatao","remove background"],
            "/qr/it-support":["IT Support"]
        })) for(const term of terms) assert.equal((await search(term))[0],expected,path+" "+term)
        for(const term of ["OCR","image to text","फोटो से टेक्स्ट"]) assert.match((await search(term))[0],/scanner/,term)
        for(const term of ["file bhejna","file bhejo","फाइल भेजें"]) assert.match((await search(term))[0],/send|file-transfer/,term)
        for(const kb of [50,100,200]) assert.equal((await search(kb+"kb"))[0],"/image-compressor?target="+kb*1024)
        assert.equal((await search("50 KB photo"))[0],"/image-compressor?target=51200")
    }
    console.log("Responsive home and search passed")
    await openPage("/image-compressor?target=51200")
    assert.equal(await evaluate("targetSize.value"),"51200")
    await evaluate(async ()=>{
        const c=document.createElement("canvas")
        c.width=512;c.height=600
        const ctx=c.getContext("2d")
        for(let y=0;y<600;y++){
            ctx.fillStyle="rgb("+y%255+",100,10)"
            ctx.fillRect(0,y,512,1)
        }
        const dt=new DataTransfer()
        dt.items.add(new File([await new Promise(r=>c.toBlob(r))],"source.png",{type:"image/png"}))
        fileInput.files=dt.files
        fileInput.dispatchEvent(new Event("change"))
        const urls=new Map(),create=URL.createObjectURL.bind(URL)
        URL.createObjectURL=b=>{const url=create(b);urls.set(url,b);return url}
        HTMLAnchorElement.prototype.click=function(){window.outputBlob=urls.get(this.href)}
    })
    for(const kb of [1,10,50]) {
        for(let i=0;i<100 && await evaluate("convertNow.disabled");i++)await sleep(100)
        await evaluate(k=>{
            window.outputBlob=null
            targetSize.value=k*1024
            targetSize.dispatchEvent(new Event("change",{bubbles:true}))
            convertNow.click()
        },kb)
        for(let i=0;i<100 && await evaluate("downloadOutput.disabled");i++)await sleep(100)
        const result=await evaluate(async ()=>{
            downloadOutput.click()
            const bitmap=await createImageBitmap(outputBlob)
            return [bitmap.width,bitmap.height,outputBlob.size,conversionProgress.textContent]
        })
        console.log(kb,result)
        assert.deepEqual(result.slice(0,2),[512,600])
        assert.equal(result[3].includes("Target size not reached"),result[2]>kb*1024)
        if (/unchanged|larger/.test(result[3])) {
            const expected = result[2] > kb * 1024
                ? /Keep the original.*smaller dimensions/
                : /Within target.*Original ready to download/
            assert.match(result[3], expected)
        }
    }
    await openPage("/pdf-to-image")
    await evaluate(async ()=>{
        const lib=await toolLibrary("PDFLib")
        const doc=await lib.PDFDocument.create()
        doc.addPage([432,576])
        const dt=new DataTransfer()
        dt.items.add(new File([await doc.save()],"page.pdf",{type:"application/pdf"}))
        fileInput.files=dt.files
        fileInput.dispatchEvent(new Event("change"))
    })
    for(let i=0;i<200 && await evaluate("convertNow.disabled");i++)await sleep(100)
    await evaluate("pdfDpi.value='150';convertNow.click()")
    for(let i=0;i<200 && await evaluate("!convertedPreview.querySelector('img')?.naturalWidth");i++)await sleep(100)
    assert.deepEqual(await evaluate("[convertedPreview.querySelector('img')?.naturalWidth,convertedPreview.querySelector('img')?.naturalHeight]"),[900,1200])
    console.log("432 × 576 pt at 150 DPI passed")
})
