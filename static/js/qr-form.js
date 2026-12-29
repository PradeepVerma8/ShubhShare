import {counted,panel,out,msg,node,box,field,button,link,save,canvas,blob,picture} from "./qr-core.js"
import {api,date,displayCode} from "./qr-client.js"

let timer,delay=4000
function watch(fn){
    clearTimeout(timer)
    timer=setTimeout(async()=>{
        if(document.hidden){watch(fn);return}
        try{await fn();delay=Math.min(30000,delay*1.35);watch(fn)}
        catch(e){msg.value=e.message}
    },delay)
}
window.addEventListener("pagehide",()=>clearTimeout(timer))
export function createForm(){
    const title=field(panel,"Recipient or office name")
    panel.append(node("p","Editable examples only. Use KB (1024 bytes), up to 2048 KB per file. Zero means no minimum or unrestricted dimensions. Uploads are stored on this server for 30 minutes after creation or the latest successful upload. Expired data is removed at cleanup."))
    const source=field(panel,"Paste one requirement per line for manual review","textarea","",{placeholder:"Photo JPG 20 KB to 50 KB 200 × 230"})
    if(document.getElementById("primary-content").dataset.ocr==="1"){
        const file=field(panel,"English instructions screenshot · processed locally","file","",{accept:"image/jpeg,image/png,image/webp"})
        button(panel,"Read screenshot",async()=>{
            const image=await picture(file.files[0],2000)
            const root=location.origin+"/qr/ocr/"
            if(!window.Tesseract){
                const lib=document.createElement("script")
                lib.src=root+"tesseract.min.js"
                await new Promise((resolve,reject)=>{
                    lib.onload=resolve;lib.onerror=()=>reject(Error("Local OCR unavailable. Paste instructions instead."))
                    document.head.append(lib)
                })
            }
            const worker=await Tesseract.createWorker("eng",1,{langPath:root.slice(0,-1),
                workerPath:root+"worker.min.js",corePath:root+"tesseract-core-simd-lstm.wasm.js",cacheMethod:"none"})
            try{
                source.value=(await worker.recognize(image)).data.text.trim()
                msg.value="Review OCR text and select Suggest from text. Verify every field."
            }finally{await worker.terminate()}
        },"search")
    }else link(panel,"Extract text with QuickScan, then paste it here","/scanner").target="_blank"
    const templateName=field(panel,"Template name on this device","text","Default",{maxLength:50})
    const templateKey=()=>"qr.rules."+templateName.value.trim()
    const actions=box(panel,"actions"),list=box(panel,"stack")
    function add(rule={}){
        if(list.children.length>=8)throw Error("Use up to 8 documents.")
        const item=box(list,"stack","article"),row=box(item)
        const fields={}
        for(const [key,label,type,v] of [
            ["name","Document","text",""],["format","Format",["JPEG","PNG","PDF"],"JPEG"],
            ["required","Requirement",["Required","Optional"],"Required"],["min","Minimum KB","number",0],
            ["max","Maximum KB","number",200],["width","Width in px","number",0],["height","Height in px","number",0],
            ["pages","PDF page limit","number",10],["filename","Output filename","text",""],["instructions","Instructions","textarea",""]
        ]){
            fields[key]=field(row,label,type,key==="required"?(rule.required===false?"Optional":"Required"):rule[key]??v)
        }
        function sync(){
            const pdf=fields.format.value==="PDF"
            for(const key of ["pages","width","height"]){
                const input=fields[key]
                input.disabled=input.closest("label").hidden=key==="pages"?!pdf:pdf
            }
        }
        fields.format.addEventListener("change",sync)
        sync()
        item.read=()=>{
            sync()
            const data=Object.fromEntries(Object.entries(fields).filter(([,e])=>!e.disabled)
                .map(([k,e])=>[k,k==="required"?e.value==="Required":e.type==="number"?Number(e.value):e.value]))
            for(const [key,min,max] of [["max",1,2048],["min",0,data.max],["width",0,4000],["height",0,4000],["pages",1,30]]){
                if(key in data&&(!Number.isInteger(data[key])||data[key]<min||data[key]>max)){
                    fields[key].focus()
                    throw Error("Enter "+key+" between "+min+" and "+max+".")
                }
            }
            return data
        }
        button(item,"Remove",()=>item.remove(),"delete")
    }
    add({name:"Passport photo",min:20,max:50,width:200,height:230})
    add({name:"Signature",min:10,max:20})
    add({name:"Marksheet",format:"PDF"})
    button(actions,"Add document",()=>add(),"plus")
    button(actions,"Suggest from text",()=>{
        if(!source.value.trim())throw Error("Paste instructions first.")
        list.replaceChildren()
        for(const line of source.value.trim().split("\n").slice(0,8)){
            const sizes=[...line.matchAll(/(\d+)\s*KB/gi)].map(m=>Number(m[1]))
            const dimensions=line.match(/(\d+)\s*[x×]\s*(\d+)/i)
            add({name:line.split(/\d|JPEG|JPG|PNG|PDF/i)[0].trim(),format:line.match(/PDF|PNG/i)?.[0].toUpperCase()||"JPEG",
                min:sizes.length>1?sizes[0]:0,max:sizes.at(-1)||200,width:dimensions?.[1],height:dimensions?.[2]})
        }
        msg.value="Suggestions only. Check every value before creating the request."
    },"search")
    const rows=()=>[...list.children].map(n=>n.read())
    button(actions,"Save template",()=>{localStorage.setItem(templateKey(),JSON.stringify(rows()));msg.value="Requirements saved on this device. Do not include applicant details."},"star")
    button(actions,"Reuse template",()=>{
        const rules=JSON.parse(localStorage.getItem(templateKey()))
        if(!rules?.length)throw Error("Save a template first.")
        list.replaceChildren();rules.forEach(add)
    },"clock")
    link(actions,"Join by code","/qr/access")
    button(panel,"Create request",async()=>{
        const record=await api("save",{title:title.value,kind:"smart-form",rows:rows()})
        panel.replaceChildren()
        await displayCode(record)
        await operator(record.id)
    },"qr",true)
}
const ext=rule=>rule.format==="JPEG"?"jpg":rule.format.toLowerCase()
export async function operator(id){
    const area=box(out,"stack")
    let latest=""
    async function refresh(){
        const info=await api("manage",{action:"details",id})
        const signature=JSON.stringify(info.docs)
        if(latest===signature)return
        latest=signature
        area.replaceChildren(node("h2",info.title+" · "+date(info.expires)))
        for(const d of info.docs){
            const rule=info.config.rows[d.slot],card=box(area,"stack","article")
            card.append(node("strong",rule.name+" · "+d.status+" · v"+d.version),node("p",d.feedback))
            if(!d.version)continue
            const args={id,slot:d.slot,version:d.version}
            const feedback=field(card,"Feedback")
            const row=box(card,"actions")
            button(row,"Download",async()=>{
                const file=await api("manage",{...args,action:"download"})
                save((rule.filename||rule.name).replace(/[^\p{L}\p{N}_ -]/gu,"_")+"."+ext(rule),file)
            },"download")
            for(const [name,action] of [["Approve","approve"],["Request correction","correct"]]){
                button(row,name,async()=>{
                    await api("manage",{...args,action,feedback:feedback.value})
                    await refresh()
                },action==="approve"?"check":"back")
            }
        }
        button(area,"Delete request and files",async()=>{
            if(!confirm("Delete this request and all its documents?"))return
            await api("manage",{id,action:"delete"})
            clearTimeout(timer);out.replaceChildren(node("p","Deleted."))
        },"delete")
    }
    await refresh()
    watch(refresh)
}
async function prepare(file,rule,angle,light,crop,position){
    if(file.size>10485760)throw Error("Use a source under 10 MB.")
    if(rule.format==="PDF"){
        if(file.type!=="application/pdf")throw Error("Choose a PDF.")
        const lib=await toolLibrary("PDFLib")
        const pdf=await lib.PDFDocument.load(await file.arrayBuffer())
        if(pdf.getPageCount()>rule.pages)throw Error("Too many pages.")
        return {file,info:counted(pdf.getPageCount(),"page")}
    }
    const original=await picture(file,4000)
    const swap=angle%180!==0
    const src=canvas(swap?original.height:original.width,swap?original.width:original.height)
    const ctx=src.getContext("2d")
    ctx.translate(src.width/2,src.height/2);ctx.rotate(angle*Math.PI/180)
    ctx.filter="brightness("+light+"%)"
    ctx.drawImage(original,-original.width/2,-original.height/2)
    const w=rule.width||Math.round(src.width*(rule.height||src.height)/src.height)
    const h=rule.height||Math.round(src.height*w/src.width)
    if(!w||!h||w*h>12000000||w>8000||h>8000)throw Error("Dimensions too large or invalid.")
    const scale=Math.max(w/src.width,h/src.height)
    if(Math.abs(src.width*scale-w)>1||Math.abs(src.height*scale-h)>1){
        if(!crop)throw Error("Aspect ratio differs. Approve crop or select another file.")
    }
    const result=canvas(w,h)
    result.getContext("2d").drawImage(src,(w-src.width*scale)*position,(h-src.height*scale)*position,src.width*scale,src.height*scale)
    let converted
    for(let q=.98;q>=.32;q-=.04){
        converted=await blob(result,"image/"+rule.format.toLowerCase(),q)
        if(converted.size<=rule.max*1024||rule.format==="PNG")break
    }
    return {file:converted,preview:result,info:src.width+"×"+src.height+" → "+w+"×"+h+(scale>1?" · Enlarging may reduce quality":"")}
}
export function sender(token,info){
    out.replaceChildren(node("h2","Send to "+info.title),node("p","Only Send uploads a document. Files are stored temporarily on this server. Access expires 30 minutes after the latest upload. Cleanup follows expiry."))
    const tools=box(out,"actions")
    for(const [name,url] of [["Scan","/scanner"],["Convert","/converter"],["Passport","/passport"],["File transfer","/send"]])link(tools,name,url).target="_blank"
    const cards=box(out,"stack")
    const slots=[]
    function update(data){
        for(const d of data.docs){
            const rule=data.rows[d.slot]
            if(slots[d.slot]?.key===JSON.stringify(d))continue
            const card=slots[d.slot]?.card||box(cards,"stack","article")
            slots[d.slot]={card,key:JSON.stringify(d)}
            card.replaceChildren(node("h3",rule.name+" · "+d.status+" · v"+d.version),
                node("p",[rule.required?"Required":"Optional",rule.format,rule.min+"–"+rule.max+" KB",
                rule.format==="PDF"?counted(rule.pages,"page")+" maximum":(rule.width||"Auto")+" × "+(rule.height||"Auto"),rule.instructions,d.feedback].filter(Boolean).join(" · ")))
            if(!["Waiting","Correction Requested"].includes(d.status))continue
            const pdf=rule.format==="PDF"
            const controls=box(card)
            const input=field(controls,"Select file","file","",{accept:pdf?"application/pdf":"image/png,image/jpeg,image/webp"})
            const angle=!pdf&&field(controls,"Rotate clockwise",["0","90","180","270"])
            const light=!pdf&&field(controls,"Brightness %","range",100,{min:50,max:160})
            const crop=!pdf&&field(controls,"Allow crop",["No","Yes"])
            const position=!pdf&&field(controls,"Crop position · start to end","range",50,{min:0,max:100})
            const status=node("output"),preview=box(card,"stack")
            card.append(status)
            let prepared,revision=0
            controls.oninput=()=>{revision++;prepared=null;send.hidden=true;preview.replaceChildren();status.value="Selected · prepare to check"}
            button(card,"Prepare locally",async()=>{
                const file=input.files[0],v=revision
                if(!file)throw Error("Select a document.")
                status.value="Processing…"
                try{
                    const result=await prepare(file,rule,Number(angle.value),light.value,crop.value==="Yes",Number(position.value)/100)
                    if(v!==revision)return
                    prepared=result.file
                    preview.replaceChildren(node("p",file.size+" → "+prepared.size+" bytes · "+result.info))
                    if(result.preview)preview.append(result.preview)
                    if(prepared.size<rule.min*1024||prepared.size>rule.max*1024)throw Error("Size outside limits. Adjust the source file.")
                    status.value="Ready for server checks"
                    send.hidden=false
                }catch(e){status.value="Failed · "+e.message;send.hidden=true}
            },"check")
            const send=button(card,"Send to "+info.title,async()=>{
                await api("document",{token,slot:d.slot},prepared)
                status.value="Sent";send.hidden=true
                await refresh()
            },"upload",true)
            send.hidden=true
        }
    }
    async function refresh(){update(await api("open",{token}))}
    update(info);watch(refresh)
    button(out,"Disconnect",()=>location.replace("/qr/access"),"close")
}
