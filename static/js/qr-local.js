import {mode,panel,out,msg,box,node,button,field,link,save,blob,picture,canvas,decode,qr,run} from "./qr-core.js"

function safety(value){
    out.replaceChildren()
    if(!value.trim())throw Error("Paste content or scan a code first.")
    const warnings=[]
    let high=false,url
    let type="Plain text"
    if(/^upi:/i.test(value)){type="UPI";warnings.push("Payment request. Verify the recipient and amount independently.")}
    else if(/^(wifi:|BEGIN:VCARD|mailto:|tel:|smsto:|sms:|geo:)/i.test(value)){
        type=value.split(":")[0].toUpperCase()
        warnings.push("Check contact details and private information before using this code.")
    } else if(/^https?:/i.test(value.trim())){
        try{
            url=new URL(value)
            const h=url.hostname
            type=/^(wa\.me|api\.whatsapp\.com)$/.test(h)?"WhatsApp":/^(maps\.app\.goo\.gl|maps\.google\.com)$/.test(h)?"Map":"Website"
            out.append(node("h3","Host · "+h))
            if(url.username||url.password){high=true;warnings.push("Embedded credentials can hide the actual host.")}
            if(url.protocol==="http:")warnings.push("Unencrypted HTTP connection.")
            if(/(^|\.)(bit\.ly|tinyurl\.com|t\.co|goo\.gl|is\.gd|shorturl\.at)$/i.test(h))warnings.push("Short link hides the final destination.")
            if(/xn--|^\d+\.|:/.test(h)||h.split(".").length>4||/[^\x20-\x7e]|\\/.test(value))warnings.push("Unusual address or characters. Check the spelling.")
            if(/\.(exe|apk|cmd|scr|msi|zip|js|bat|dmg|iso)$/i.test(url.pathname)){high=true;warnings.push("Potential application or archive download.")}
        }catch{warnings.push("Malformed URL.")}
    }else if(/^[a-z][\w+.-]*:/i.test(value.trim())){type="Unknown scheme";high=true;warnings.push("Unsupported link type.")}
    const label=high?"High-risk indicators detected":warnings.length?"Review required":url?"No obvious warning detected":"Unable to determine"
    out.append(node("h2",label),node("p",type+" · Local checks only. These cannot guarantee safety."),node("pre",value))
    warnings.forEach(w=>out.append(node("p",w,"notice")))
    const actions=box(out,"actions")
    button(actions,"Copy content",()=>navigator.clipboard.writeText(value),"copy")
    if(url){
        button(actions,"Copy host",()=>navigator.clipboard.writeText(url.hostname),"copy")
        if(!high)button(actions,"Open after review",()=>{
            if(confirm("Open "+url.hostname+" in another tab?"))window.open(url.href,"_blank","noopener,noreferrer")
        })
    }
    button(actions,"Download review",()=>save("safety.txt",[label,...warnings].join("\n")),"download")
    link(actions,"Report via support","/contact")
}
async function diagnose(c) {
    out.replaceChildren(c)
    const original=await decode(c)
    if(!original)throw Error("Could not decode this image. Use the original content in Create QR or try a clearer image.")
    const {data,location:l,version}=original
    const modules=17+4*version
    const corners=[l.topLeftCorner,l.topRightCorner,l.bottomRightCorner,l.bottomLeftCorner]
    const pitch=Math.hypot(corners[0].x-corners[1].x,corners[0].y-corners[1].y)/modules
    const edge=Math.min(...corners.map(p=>Math.min(p.x,p.y,c.width-p.x,c.height-p.y)))/pitch
    const pixels=c.getContext("2d").getImageData(0,0,c.width,c.height).data
    const levels=[]
    for(let i=0;i<pixels.length;i+=4*Math.max(1,Math.floor(pixels.length/80000))){
        levels.push((pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722)/255)
    }
    levels.sort((a,b)=>a-b)
    const contrast=levels[Math.floor(levels.length*.95)]-levels[Math.floor(levels.length*.05)]
    const checks=[["Original decode",true],["Estimated contrast ≥ 50%",contrast>=.5],["Space for four modules at edges",edge>=3.95],["At least 4 pixels per module",pitch>=4]]
    for(const test of ["Blur","160 px","JPEG compression","Monochrome","Rotation"]){
        const scale=Math.min(1,(test==="160 px"?160:test==="JPEG compression"?480:900)/Math.max(c.width,c.height))
        const w=Math.round(c.width*scale),h=Math.round(c.height*scale)
        let sim=canvas(w,h)
        const ctx=sim.getContext("2d")
        if(test==="Blur")ctx.filter="blur(1.5px)"
        if(test==="Monochrome")ctx.filter="grayscale(1) contrast(300%)"
        if(test==="Rotation"){ctx.translate(w/2,h/2);ctx.rotate(.09);ctx.translate(-w/2,-h/2)}
        ctx.drawImage(c,0,0,w,h)
        if(test==="JPEG compression")sim=await picture(await blob(sim,"image/jpeg",.38))
        checks.push([test,(await decode(sim))?.data===data])
        await new Promise(r=>setTimeout(r,0))
    }
    const score=Math.round(checks.filter(x=>x[1]).length/checks.length*100)
    const report=["Estimated readability "+score+"/100 · equal weight per check",
        c.width+" × "+c.height+" analysis pixels · "+modules+" modules · "+pitch.toFixed(1)+" px/module",
        "Estimated edge space "+edge.toFixed(1)+" modules · brightness range "+Math.round(contrast*100)+"%",
        ...checks.map(([k,v])=>(v?"Pass · ":"Review · ")+k),
        "Simulations only. Keep four clear modules, use dark ink and test a physical print."].join("\n")
    out.append(node("pre",report),node("pre",data))
    const actions=box(out,"actions")
    button(actions,"Download report",()=>save("diagnostics.txt",report),"download")
    if(/^(upi:|bitcoin:|otpauth:|000201)|signature|[?&](sig|token|key)=|^eyJ/i.test(data)){
        out.append(node("p","Potential payment or protected code. Rebuilding disabled."))
        return
    }
    const result=box(out,"stack")
    async function compare(fixed){
        const decoded=await decode(fixed)
        if(!decoded || decoded.data!==data || decoded.binaryData.join()!==original.binaryData.join())throw Error("Content mismatch. Export disabled.")
        result.replaceChildren(node("h3","After · verified against original bytes"),fixed)
        button(result,"Download improved PNG",async()=>save("improved.png",await blob(fixed)),"download")
    }
    button(actions,"Add white border",()=>{
        const pad=Math.ceil(pitch*5),fixed=canvas(c.width+2*pad,c.height+2*pad)
        fixed.getContext("2d").drawImage(c,pad,pad)
        return compare(fixed)
    },"plus")
    button(actions,"Rebuild in black and white",async()=>compare(await qr(data,1024)),"qr")
}
function scanner(){
    const safetyMode=mode==="safety-scanner"
    const file=field(panel,"Choose or drop a QR image","file","",{accept:"image/png,image/jpeg,image/webp"})
    const read=async f=>{
        const c=await picture(f)
        if(!safetyMode)return diagnose(c)
        safety((await decode(c))?.data||"")
    }
    file.onchange=()=>run(()=>read(file.files[0]))
    panel.ondragover=e=>e.preventDefault()
    panel.ondrop=e=>{e.preventDefault();run(()=>read(e.dataTransfer.files[0]))}
    if(!safetyMode){link(panel,"Create from original content","/qr-generator?type=text");return}
    const input=field(panel,"Or paste decoded content","textarea")
    const actions=box(panel,"actions")
    const video=node("video")
    video.playsInline=true;video.muted=true;video.hidden=true;panel.append(video)
    let timer,version=0
    function stop(){
        version++
        clearTimeout(timer)
        video.srcObject?.getTracks().forEach(t=>t.stop())
        video.srcObject=null;video.hidden=true
    }
    window.addEventListener("pagehide",stop)
    document.addEventListener("visibilitychange",()=>{if(document.hidden)stop()})
    file.addEventListener("change",stop)
    button(actions,"Review",()=>{stop();safety(input.value)},"shield",true)
    button(actions,"Camera",async()=>{
        stop()
        const id=version
        if(!navigator.mediaDevices?.getUserMedia)throw Error("Camera unavailable. Use HTTPS or upload a QR image.")
        const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"}})
        if(id!==version){stream.getTracks().forEach(t=>t.stop());return}
        const track=stream.getVideoTracks()[0]
        track?.addEventListener("ended",()=>{if(id===version)stop()},{once:true})
        video.srcObject=stream;video.hidden=false
        try{
            await video.play()
            if(id!==version)return
            if(track?.readyState!=="live"||!video.videoWidth)throw Error("Camera unavailable. Upload a QR image.")
            await toolLibrary("jsQR")
        }catch(e){if(id!==version)return;stop();throw e}
        async function scan(){
            if(id!==version)return
            const c=canvas(640,Math.round(640*video.videoHeight/video.videoWidth))
            c.getContext("2d").drawImage(video,0,0,c.width,c.height)
            const value=await decode(c)
            if(id!==version)return
            if(value){stop();safety(value.data)}
            else timer=setTimeout(scan,400)
        }
        await scan()
    },"camera")
    button(actions,"Stop and clear",()=>{stop();input.value=file.value="";out.replaceChildren()},"close")
}
if(mode==="print-studio")import("./qr-print.js").catch(e=>msg.value=e.message)
else scanner()
