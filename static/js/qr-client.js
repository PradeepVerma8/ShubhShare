import {out,node,box,button,link,qr,save,blob} from "./qr-core.js"
export const date=t=>t?new Date(t*1000).toLocaleString():"No expiry"
export async function api(endpoint,data,upload){
    const headers={"X-CSRF-Token":document.querySelector('meta[name="qr-csrf"]').content,
        "Content-Type":upload?"application/octet-stream":"application/json"}
    if(upload)Object.assign(headers,{"X-QR-Code":data.token,"X-QR-Slot":String(data.slot)})
    const response=await fetch("/qr/api/"+endpoint,{method:"POST",headers,body:upload||JSON.stringify(data),cache:"no-store"})
    if(response.status===401)throw Error("Sign in with QuickEvent to continue.")
    if(response.ok && response.headers.get("content-type")?.startsWith("application/octet-stream"))return response.blob()
    const result=await response.json().catch(()=>({error:"Request failed. Reload and try again."}))
    if(!response.ok)throw Error(result.error||"Request failed.")
    return result
}
export async function displayCode(item){
    out.replaceChildren()
    const url=new URL(item.token?"/qr/access":"/q/"+item.id,location.origin)
    if(item.token)url.hash=item.token
    out.append(node("h2","Share this code"),node("p",date(item.expires)))
    if(item.token)out.append(node("p","Access code · "+item.token),node("p","Anyone with this link can access the session. Save it now. It cannot be recovered."))
    link(out,url.href,url.href)
    const row=box(out,"actions")
    button(row,"Copy link",()=>navigator.clipboard.writeText(url.href),"copy")
    link(row,"Manage codes","/qr/dashboard")
    const code=await qr(url.href)
    out.append(code)
    button(row,"Download QR",async()=>save("code.png",await blob(code)),"download")
}
