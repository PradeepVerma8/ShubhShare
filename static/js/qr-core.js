export const $ = id=>document.getElementById(id)
export const counted = (n,word)=>n+" "+word+(n===1?"":"s")
export const {mode,ref}=$("primary-content").dataset
export const panel=$("panel"), out=$("results"), msg=$("message")
export function node(tag,text="",cls="") {
    const n=document.createElement(tag)
    n.className=cls
    n.textContent=text
    return n
}
export function box(parent,cls="row",tag="div"){
    const n=node(tag,"",cls)
    parent.append(n)
    return n
}
export function field(parent,title,type="text",value="",attrs={}) {
    const label=node("label",title)
    const el=node(Array.isArray(type)?"select":type==="textarea"?"textarea":"input")
    if(Array.isArray(type)) type.forEach(v=>el.add(new Option(v,v)))
    else if(el.tagName==="INPUT")el.type=type
    if(value!=="")el.value=value
    Object.assign(el,attrs)
    label.append(el)
    parent.append(label)
    return el
}
let pending=0
export async function run(fn) {
    $("busy").hidden=false
    pending++
    msg.value=""
    try {await fn()} catch(e){msg.value=e.message || "Please check your input."}
    finally { $("busy").hidden=--pending===0 }
}
export function button(parent,title,fn,icon="arrow",primary=false){
    const b=node("button","",primary?"btn":"btn secondary")
    b.type="button"
    b.append($("studioIcons").content.querySelector('[data-icon="'+icon+'"] svg').cloneNode(true),title)
    b.onclick=()=>run(async()=>{b.disabled=true;try{await fn()}finally{b.disabled=false}})
    parent.append(b)
    return b
}
export function link(parent,label,url){
    const a=node("a",label)
    a.href=url
    a.rel="noreferrer noopener"
    parent.append(a)
    return a
}
export function save(name,data,type="text/plain"){
    const a=node("a")
    a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}))
    a.download=name
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
export const blob=(canvas,type="image/png",quality)=>new Promise((resolve,reject)=>
    canvas.toBlob(b=>b?resolve(b):reject(Error("Image export failed.")),type,quality))
export function canvas(w,h=w) {
    const c=node("canvas")
    c.width=w;c.height=h
    const ctx=c.getContext("2d",{willReadFrequently:true})
    ctx.fillStyle="white";ctx.fillRect(0,0,w,h)
    return c
}
export async function picture(file,max=1800) {
    if(!file || file.size>10485760 || !/^image\/(png|jpeg|webp)$/.test(file.type))throw Error("Choose a PNG, JPEG or WebP up to 10 MB.")
    const image=await createImageBitmap(file)
    const scale=Math.min(1,max/Math.max(image.width,image.height))
    const c=canvas(Math.max(1,Math.round(image.width*scale)),Math.max(1,Math.round(image.height*scale)))
    c.getContext("2d").drawImage(image,0,0,c.width,c.height)
    image.close()
    return c
}
export async function decode(c) {
    const scan=await toolLibrary("jsQR")
    return scan(c.getContext("2d").getImageData(0,0,c.width,c.height).data,c.width,c.height)
}
export async function qr(value,size=512) {
    if(!value || value.length>3000)throw Error("Enter a shorter, non-empty value.")
    const data=Array.from(new TextEncoder().encode(value),b=>String.fromCharCode(b)).join("")
    const code=new QRCodeStyling({data,width:size,height:size,margin:Math.ceil(size*.15),
        qrOptions:{mode:"Byte",errorCorrectionLevel:"M"}})
    const png=await code.getRawData("png")
    const c=await picture(png)
    if((await decode(c))?.data!==value)throw Error("Could not verify the QR. Try shorter content.")
    return c
}
