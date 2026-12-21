// Harmless local examples for the instructions and optional guide screenshots.
const fs=require("node:fs")
require("./transfer_browser.cjs")(async ({openPage,assert,evaluate,size,sleep,send,errors}) => {
    const wait=async(test,label)=>{
        for(let n=0;n<150;n++){if(await evaluate(test)) return; await sleep(100)}
        throw Error(label+" "+JSON.stringify(errors))
    }
    async function capture(selector,name) {
        if(!process.env.GUIDE_SHOTS) return
        if(process.env.GUIDE_SHOTS !== "1" && process.env.GUIDE_SHOTS !== name) return
        await evaluate(selector=>document.querySelector(selector).scrollIntoView({behavior:"instant",block:"center"}),selector)
        await sleep(4600)
        const clip=await evaluate(selector=>{
            const el=document.querySelector(selector)
            const {x,y,width,height}=el.getBoundingClientRect()
            return {x:x+scrollX,y:y+scrollY,width,height,scale:1}
        },selector)
        const shot=await send("Page.captureScreenshot",{clip,captureBeyondViewport:true,format:"webp",quality:88})
        fs.mkdirSync("static/images/guides",{recursive:true})
        fs.writeFileSync("static/images/guides/"+name+".webp",Buffer.from(shot.data,"base64"))
        console.log(name,clip.width,clip.height)
    }
    const imageInput=async(id,count=1)=>evaluate(async(id,count)=>{
        const dt=new DataTransfer()
        for(let i=0;i<count;i++) {
            const c=document.createElement("canvas"); c.width=640;c.height=480
            const ctx=c.getContext("2d")
            ctx.fillStyle=i?"#eef5ff":"#f4eaff";ctx.fillRect(20,20,600,440)
            ctx.fillStyle="#47248d"; ctx.font="bold 42px system-ui";ctx.fillText("Sample "+(i+1),80,150)
            ctx.font="26px system-ui";ctx.fillText("Monday   09:30",80,230)
            ctx.fillRect(80,285,360,6)
            const blob=await new Promise(r=>c.toBlob(r,"image/png"))
            dt.items.add(new File([blob],"sample-"+i+".png",{type:blob.type}))
        }
        const input=document.getElementById(id);input.files=dt.files;input.dispatchEvent(new Event("change",{bubbles:true}))
    },id,count)
    await size(390,850)
    await openPage("/send")
    await wait("!workspace.hidden && !browseBtn.disabled","sender ready")
    const choose = count => evaluate(count => {
        const dt = new DataTransfer()
        for (let i=0; i<count; i++) {
            const name = count === 1 ? "practice.txt" : "extra-" + i + ".txt"
            dt.items.add(new File(["transfer check"],name,{type:"text/plain"}))
        }
        const input = document.getElementById("files")
        input.files = dt.files
        input.dispatchEvent(new Event("change"))
    }, count)
    await choose(1)
    await wait("selected.children.length === 1 && !uploadBtn.disabled","practice file")
    await choose(1000)
    await wait("document.getElementById('status').textContent.includes('Choose up to 1,000 files')","selection limit")
    assert(await evaluate("selected.children.length === 1 && selected.textContent.includes('practice.txt')"))
    // Capture only the picker. Invitations, keys and pairing codes stay out of the guide.
    await capture("#dropzone","transfer-selection")
    console.log("Transfer guide practice file and rejection of 1,001 files passed")
    await size(1500,1050)
    await openPage("/report-abuse")
    assert(await evaluate("document.querySelector('.ticket-form [name=category]').options.length > 8"))
    await capture("#support-form","report-form")
    await openPage("/png-to-webp")
    assert(await evaluate("document.getElementById('imageFormat').value==='image/webp'"))
    await imageInput("fileInput")
    await wait("!document.getElementById('convertNow').disabled","input")
    await evaluate("document.getElementById('convertNow').click()")
    await wait("document.querySelector('#convertedPreview img')?.naturalWidth===640","WebP")
    assert(await evaluate(async()=> (await (await fetch(document.querySelector('#convertedPreview img').src)).blob()).type==="image/webp"))
    await capture("#convertedPanel","webp")
    await openPage("/image-compressor")
    await imageInput("fileInput")
    await wait("!document.getElementById('convertNow').disabled","compress input")
    await evaluate("document.getElementById('customTarget').value='48';document.getElementById('convertNow').click()")
    await wait("!!document.querySelector('#convertedPreview img')","compression")
    assert(await evaluate(async()=> (await (await fetch(document.querySelector('#convertedPreview img').src)).blob()).size<=48*1024))
    await openPage("/qr-generator?type=url")
    await evaluate("document.getElementById('websiteUrl').value='https://example.org/';document.getElementById('generateBtn').click();document.getElementById('testQrBtn').click()")
    await wait("document.querySelector('#testResult').textContent.includes('passed')","local decode")
    await capture(".quickqr-preview-card","test-qr")
    await openPage("/scanner")
    await imageInput("galleryInput",2)
    await wait("document.querySelectorAll('.page-card').length===2","multi-page import")
    assert(await evaluate(()=>{
        const cards=[...document.querySelectorAll('.page-card')]
        const src=cards[0].querySelector('img').src
        const dataTransfer=new DataTransfer()
        cards[0].dispatchEvent(new DragEvent('dragstart',{dataTransfer}))
        cards[1].dispatchEvent(new DragEvent('drop',{dataTransfer}))
        return document.querySelectorAll('.page-card img')[1].src===src
    }))
    await evaluate("document.querySelector('.page-card .page-actions button:nth-child(2)').click()")
    await wait("document.querySelector('#applyPageBtn').textContent==='Update Page'","editor")
    await evaluate("document.querySelector('#applyPageBtn').click()")
    await wait("!document.querySelector('#editorWrap').classList.contains('active')","edit")
    assert(await evaluate("document.querySelectorAll('.page-card').length===2 && !document.querySelector('#emptyPages').offsetWidth"))
    await capture("#pageList","page-order")
    await evaluate("document.getElementById('generatePdfBtn').click()")
    await wait("document.getElementById('downloadPdfBtn').href.startsWith('blob:')","document PDF")
    assert(await evaluate(async()=>{
        const file=await (await fetch(downloadPdfBtn.href)).blob()
        return (await file.slice(0,5).text())==="%PDF-" && pdfPreview.src===downloadPdfBtn.href
    }))
    await evaluate(()=>{
        const confirm=window.confirm
        window.confirm=msg=>msg==="Delete this scanned page?"
        try{document.querySelector(".page-card [data-page-action=delete]").click()}
        finally{window.confirm=confirm}
    })
    await wait("document.querySelectorAll('.page-card').length===1 && !downloadPdfBtn.hasAttribute('href')","delete invalidates PDF")
    console.log("Image format, compression, verification, drag reordering and PDF preview passed")
    await size(360)
    await openPage("/8-passport-size-photos")
    await evaluate(()=>{
        const urls = new Map()
        const create = URL.createObjectURL.bind(URL)
        URL.createObjectURL = blob => {
            const url = create(blob)
            urls.set(url, blob)
            return url
        }
        HTMLAnchorElement.prototype.click = function() {
            if (this.download) window.sheet = urls.get(this.href)
        }
        passportSheetMargin.value = "3"
        passportSheetMargin.dispatchEvent(new Event("change"))
    })
    await imageInput("passportInput")
    await wait("!mobileGenerate.disabled && !mobileGenerate.parentElement.hidden","mobile crop")
    await evaluate("mobileGenerate.click()")
    await wait("!mobileDownload.disabled","mobile sheet ready")
    const status=await evaluate("passportSheetStatus.textContent")
    assert.match(status,/8 photos arranged 4 across × 2 down on one/)
    await evaluate("mobileDownload.click()")
    await wait("window.sheet?.type==='application/pdf'","mobile PDF export")
    assert.equal(await evaluate("sheet.slice(0,5).text()"),"%PDF-")
    console.log("Eight photos, 3 mm margin and mobile PDF export passed")
})
