// Real local Chrome downloads. Synthetic data only.
const fs = require("node:fs")
const path = require("node:path")
const os = require("node:os")
require("./transfer_browser.cjs")(async ({size,openPage,evaluate,send,navigate,sleep,assert})=>{
    const wait = async (expression,label)=>{
        for(let i=0;i<180;i++){
            if(await evaluate(expression))return
            await sleep(100)
        }
        throw Error("Timeout "+label)
    }
    await size(1366)
    for(const [start, selector, end, heading] of [
        ["/merge-pdf","[data-tool=pdf-compress]","/compress-pdf","compress"],
        ["/image-compressor","[data-tool=resize]","/image-resizer","resiz"],
        ["/qr-code-scanner","[data-tab=bulk]","/bulk-qr-code-generator","bulk"],
        ["/passport-photo-editor",".passport-tab[data-tab=resizer]","/passport-photo-resizer","resiz"]
    ]){
        await openPage(start)
        const original = await evaluate("document.title")
        await evaluate(s=>document.querySelector(s).click(),selector)
        const check = () => wait("location.pathname==="+JSON.stringify(end)+"&&document.querySelector('"+selector+".active') && !document.getElementById('route-help').hidden && document.querySelector('h1').innerText.toLowerCase().includes('"+heading+"') && !document.querySelector('.seo-breadcrumb')",end)
        await check()
        const title=await evaluate("document.title")
        assert.notEqual(title,original)
        await evaluate("history.back()")
        await wait("document.title==="+JSON.stringify(original),"back "+start)
        await evaluate("history.forward()")
        await check()
        await navigate(()=>send("Page.reload"))
        await check()
        assert.equal(await evaluate("document.title"),title)
        console.log("History, heading, no breadcrumb, refresh",end)
    }
    await openPage("/merge-pdf?test=ignored#private-test")
    await evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async url=>window.copied=url}});document.getElementById('share-tool').click()")
    assert(await evaluate("window.copied===location.origin+'/merge-pdf'"))
    for(const width of [320,768,1366]) {
        await size(width)
        await sleep(120)
        for(const theme of ["dark","light"]){
            const issues=await evaluate(async theme=>{
                window.setQuickShareTheme(theme)
                const button=document.getElementById("tool-toggle"),panel=document.getElementById("tool-menu")
                const menu=document.getElementById("qs-menu")
                if(menu.getClientRects().length){
                    menu.click()
                    // Focus requires the mobile navigation to finish becoming visible.
                    await Promise.all(document.getElementById("qs-nav").getAnimations().map(a=>a.finished))
                }
                button.click()
                const bad=[]
                for(const group of panel.querySelectorAll("details")){
                    if(!group.open) group.querySelector("summary").click()
                    for(const a of group.querySelectorAll("a")){
                        const rect=a.getBoundingClientRect()
                        if(!a.querySelector("svg")?.getBoundingClientRect().width || !rect.height || rect.left<0 || rect.right>innerWidth+1) bad.push(a.pathname)
                    }
                }
                window.document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))
                if(!panel.hidden || document.activeElement!==button) bad.push("Escape")
                document.body.click()
                if(document.documentElement.classList.contains("nav-open")) bad.push("scroll")
                return bad
            },theme)
            assert.deepEqual(issues,[],theme+" menu "+width+" "+issues)
        }
    }
    console.log("Public share link, mobile and desktop category icons, Escape and outside dismissal passed")
    await size(1366)
    const queries=["Merge PDF","PDF Merge","Split PDF","PDF Compressor","Compress PDF","JPG to PDF","JPG to JPEG","PNG to JPG","QR Scanner","Bulk QR","Passport Photo","Background Remover","Image Resize","File Transfer","OCR","Scan Document"]
    const expected=["merge-pdf","merge-pdf","split-pdf","compress-pdf","compress-pdf","jpg-to-pdf","image-converter","png-to-jpg","qr","bulk-qr","passport","remove-image-background","image-resizer","transfer","scan","scan"]
    for(const url of ["/","/all-tools"]){
        await openPage(url)
        if(url==="/all-tools")assert(await evaluate("['merge','split','compress'].every(x=>document.querySelector('#pdf-tools a[href=\"/'+x+'-pdf\"]').offsetWidth>0)"))
        for(const [index,term] of queries.entries()){
            const results=await evaluate(q=>{
                const el=document.querySelector("#qs-query,#directory-query")
                el.value=q
                el.dispatchEvent(new Event("input"))
                return [...document.querySelectorAll(".qs-item,.seo-directory .seo-related-card")].filter(a=>a.offsetWidth).map(a=>a.getAttribute("href"))
            },term)
            console.log(url,term,results.join(" "))
            // Passport search also offers the editor, resizer and print tools.
            // Keep the main task first, as required by discovery.cjs.
            if (term === "Passport Photo") {
                assert.equal(results[0],"/passport-size-photo-maker")
                assert(results.length >= 8 && results.includes("/passport-photo-resizer"))
                continue
            }
            assert(results.length===1&& (results[0].includes(expected[index])||term==="File Transfer"&&results[0]==="/send"||term==="Bulk QR"&&results[0].includes("tab=bulk")),term)
        }
    }
    await openPage("/image-compressor")
    await evaluate(async()=>{
        const canvas=document.createElement("canvas")
        canvas.width=canvas.height=90
        const ctx=canvas.getContext("2d")
        ctx.fillStyle="#9c7ae6";ctx.fillRect(4,4,80,80)
        const png=await new Promise(ok=>canvas.toBlob(ok))
        window.testImage=async variant=>{
            const small=Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="),x=>x.charCodeAt(0))
            const data=variant===0?[png]:variant===1?[png,new Uint8Array(10000)]:[small]
            const dt=new DataTransfer()
            dt.items.add(new File(data,"comparison.png",{type:"image/png"}))
            fileInput.files=dt.files
            fileInput.dispatchEvent(new Event("change"))
        }
    })
    for(const [i,outcome] of ["unchanged","reduced","larger"].entries()){
        await evaluate("clearFiles.click();testImage("+i+")")
        await wait("!convertNow.disabled","compression input")
        await evaluate("convertNow.click()")
        await wait("!downloadOutput.disabled","output")
        const result = await evaluate(()=>({
            outcome:resultHeader.dataset.outcome,
            message:conversionProgress.textContent,
            savings:sizeSavings.textContent,
            hidden:sizeSavings.hidden
        }))
        console.log(result)
        assert.equal(result.outcome,outcome)
        assert.equal(result.hidden,outcome!=="reduced")
        if(outcome==="reduced") assert(result.savings.includes("saved"))
        else {
            assert(result.message.includes("Download returns the original."))
            if(outcome==="larger") assert.match(result.message,/Processed file is [1-9]\d* bytes larger\./)
            else assert(result.message.includes("Size unchanged."))
        }
        assert(await evaluate("!!convertNow.querySelector('svg')"))
    }
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),"shubh-qr-"))
    try {
        await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:dir})
        await openPage("/qr-code-generator")
        await evaluate("websiteUrl.value='https://example.com/';websiteUrl.dispatchEvent(new Event('input'));generateBtn.click()")
        await wait("!!qrPreview.querySelector('canvas')","generate first click")
        for(const type of ["png","svg","jpeg","pdf"]){
            await evaluate(t=>document.querySelector('[data-export="'+t+'"]').click(),type)
            let name
            for(let i=0;i<160;i++){
                name=fs.readdirSync(dir).find(n=>n.toLowerCase().endsWith("."+type)||type==="jpeg"&&n.endsWith(".jpg"))
                if(name)break
                await sleep(100)
            }
            assert(name,type)
            const bytes=fs.readFileSync(path.join(dir,name))
            assert(type==="svg"?bytes.toString().includes("<svg"):bytes.toString("hex",0,4).startsWith({png:"89504e47",jpeg:"ffd8",pdf:"25504446"}[type]))
            console.log("Downloaded",type,bytes.length)
        }
        await evaluate("document.querySelector('[data-tab=scan]').click()")
        const {root}=await send("DOM.getDocument")
        const {nodeId}=await send("DOM.querySelector",{nodeId:root.nodeId,selector:"#qrImageInput"})
        await send("DOM.setFileInputFiles",{nodeId,files:[path.join(dir,fs.readdirSync(dir).find(n=>n.endsWith(".png")))]})
        await wait("!scanResultCard.hidden","scan downloaded PNG")
        assert.equal(await evaluate("scanResultBody.querySelector('pre').textContent"),"https://example.com/")
        assert(await evaluate("qrScanStatus.textContent.includes('successfully') && !document.querySelector('#toastRegion .error')"))
        await evaluate("clearScanResult.click()")
        assert(await evaluate("scanResultCard.hidden && !scanResultBody.textContent"))
        console.log("QR download and exact URL scan passed")
    }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})}
})
