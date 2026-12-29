// Synthetic images only. Exercise the production bundle and reopen the actual download.
process.env.TEST_SWITCH_CONFIRM="1"
require("./transfer_browser.cjs")(async ({openPage, evaluate, assert, size}) => {
    await size(390)
    await openPage("/image-compressor")
    const summary = await evaluate(async () => {
        const byId = id => document.getElementById(id)
        const check = (condition,label) => {
            if (!condition) throw Error(label+" "+byId("conversionProgress").textContent)
        }
        async function wait(predicate,label){
            // High-resolution WebP encoding may exceed ten seconds on a busy host.
            const deadline=performance.now()+(label==="result"?90000:10000)
            while(performance.now()<deadline){
                if(predicate()) return
                await new Promise(resolve=>setTimeout(resolve,20))
            }
            check(false,label)
        }
        const output = byId("downloadOutput"), header = byId("resultHeader")
        const progress = byId("conversionProgress"), button = byId("convertNow")
        function change(id,value){
            const el=byId(id)
            el.value=value
            el.dispatchEvent(new Event("input",{bubbles:true}))
            el.dispatchEvent(new Event("change",{bubbles:true}))
        }
        let download
        HTMLAnchorElement.prototype.click=function(){
            if(this.download) download=fetch(this.href).then(r=>r.blob())
        }
        async function fixture(type,w,h,quality){
            const canvas=document.createElement("canvas")
            canvas.width=w
            canvas.height=h
            const ctx=canvas.getContext("2d")
            for(let y=0;y<h;y++){
                ctx.fillStyle="rgb("+y%255+",100,10)"
                ctx.fillRect(0,y,w,1)
            }
            ctx.clearRect(0,0,25,25)
            const blob=await new Promise(resolve=>canvas.toBlob(resolve,type,quality))
            return new File([blob],"same."+type.split("/")[1],{type})
        }
        const png=await fixture("image/png",1024,1024)
        function pick(...files){
            const dt=new DataTransfer()
            files.forEach(f=>dt.items.add(f))
            byId("fileInput").files=dt.files
            byId("fileInput").dispatchEvent(new Event("change"))
        }
        async function select(file){
            byId("clearFiles").click()
            pick(file)
            await wait(()=>!button.disabled && !!document.querySelector(".selected-file"),"input")
        }
        const seen=new Set()
        async function run(file,kb,resize=false){
            change("compressDimensions",resize?"smaller":"original")
            change("customTarget",kb)
            check(header.hidden && output.disabled,"stale output")
            button.click()
            await wait(()=>!output.disabled || progress.getAttribute("role")==="alert","result")
            check(!output.disabled,"disabled")
            const state=header.dataset.outcome
            seen.add(state)
            check(!header.hidden&&!/conversion successful/i.test(header.innerText),"generic success")
            check((progress.dataset.tone==="success")===["within","reduced"].includes(state),"color")
            download=null
            output.click()
            const blob=await download
            const bitmap=await createImageBitmap(blob)
            check(blob.type===file.type && bitmap.width===bitmap.height,"type or ratio")
            if(file===png && !resize)check(bitmap.width===1024,"keep dimensions")
            if(file===png && !resize){
                const ctx=document.createElement("canvas").getContext("2d")
                ctx.drawImage(bitmap,0,0)
                check(ctx.getImageData(0,0,1,1).data[3]===0,"alpha")
            }
            bitmap.close()
            check(progress.textContent.includes(file.size+" bytes"),"source bytes")
            if(kb)check(progress.textContent.includes(Math.floor(kb*1024)+" bytes"),"target bytes")
            if(["within","larger","unchanged"].includes(state)){
                check(blob.size===file.size,"original size")
                const original=new Uint8Array(await file.arrayBuffer())
                check(new Uint8Array(await blob.arrayBuffer()).every((b,i)=>b===original[i]),"original bytes")
            }else{
                check(blob.size<file.size && (state==="partial")===(blob.size>kb*1024),"target state")
                check(progress.textContent.includes(blob.size+" bytes"),"output bytes")
                const pct=Number((100*(file.size-blob.size)/file.size).toFixed(2))
                check(progress.textContent.includes(pct+"%"),"percent")
            }
            return state
        }
        await select(png)
        for(const kb of [1,5,10,20,50,100,200,500,1024,1.25])await run(png,kb)
        check(await run(png,10,true)==="reduced","resize")
        for(const n of [0,-1,0.001]){
            change("customTarget",n)
            button.click()
            await wait(()=>progress.getAttribute("role")==="alert","validation")
            check(header.hidden && output.disabled,"invalid")
        }
        change("customTarget",1)
        const encode=HTMLCanvasElement.prototype.toBlob
        let release
        HTMLCanvasElement.prototype.toBlob=function(cb){release=()=>cb(null)}
        button.click()
        await wait(()=>release,"encoding")
        byId("cancelConversion").click()
        release()
        check(header.hidden && output.disabled && !button.disabled,"cancel")
        HTMLCanvasElement.prototype.toBlob=cb=>cb(null)
        button.click()
        await wait(()=>progress.getAttribute("role")==="alert","failed encode")
        check(header.hidden && output.disabled,"failure")
        HTMLCanvasElement.prototype.toBlob=encode
        await run(png,100)
        change("compressQuality",75)
        check(output.disabled && header.hidden,"quality change")
        pick(png,png)
        await wait(()=>progress.getAttribute("role")==="alert","multiple files")
        pick(new File(["bad"],"broken.png",{type:"image/png"}))
        await wait(()=>progress.getAttribute("role")==="alert","corrupt")
        check(document.querySelectorAll(".selected-file").length===1 && !button.disabled,"original retained")
        for(const type of ["image/jpeg","image/webp"]){
            const f=await fixture(type,2048,2048,1)
            await select(f)
            await run(f,1)
            await run(f,100,true)
            for(const kb of [10,20,50,200,500,1024]) await run(f,kb,true)
        }
        const small=await fixture("image/jpeg",256,256,0.1)
        await select(small)
        change("compressQuality",100)
        change("targetSize",0)
        await run(small,"")
        byId("clearFiles").click()
        check(output.disabled && header.hidden,"clear")
        byId("resetConversion").click()
        check(output.disabled && header.hidden,"reset")
        return [...seen].sort()
    })
    console.log(summary)
    assert.deepEqual(summary,["larger","partial","reduced","unchanged","within"])
})
