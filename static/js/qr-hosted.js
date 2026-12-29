import {counted,mode,ref,panel,out,node,box,button,field,link,save,run} from "./qr-core.js"
import {date,api,displayCode} from "./qr-client.js"

const stages=["Before","Event day","During","After"]
const local=t=>t?new Date((t+19800)*1000).toISOString().slice(0,16):""
const stamp=value=>value?Date.parse(value+"+05:30")/1000:0
const temporary=k=>["one-time","smart-form"].includes(k)
function card(target,info,preview=false){
    const area=box(target,"stack","article")
    area.append(node("h2",info.title))
    for(const k of ["role","company","about","address","hours"])if(info[k])area.append(node("p",info[k]))
    const actions=box(area,"actions")
    function action(name,url){
        if(preview)actions.append(node("p",name+" · "+url))
        else link(actions,name,url).className="btn secondary"
    }
    if(info.phone)action(info.phone,"tel:"+info.phone)
    if(info.email)action(info.email,"mailto:"+info.email)
    if(info.website)action("Website",info.website)
    for(const {label,url} of info.actions)action(label,url)
    if(!preview&&info.kind==="digital-card"){
        button(actions,"Save contact",()=>save("contact.vcf",window.buildQRCard({...info,first:info.title}),"text/vcard"),"user")
        if(navigator.share)button(actions,"Share",()=>navigator.share({url:location.href,title:info.title}),"arrow")
    }
}
async function access(){
    const token=location.hash.slice(1)
    history.replaceState(null,"",location.pathname)
    if(!token&&!ref){
        const input=field(panel,"Access code","password")
        button(panel,"Connect",()=>open({token:input.value.trim()}),"arrow",true)
        return
    }
    await open(token?{token}:{id:ref,action:"visit"})
}
async function open(args){
    const info=await api("open",args)
    panel.replaceChildren();out.replaceChildren()
    if(info.kind==="smart-form")return (await import("./qr-form.js")).sender(args.token,info)
    if(info.kind==="one-time"){
        panel.append(node("p","Expires "+date(info.expires)+". Revealing consumes one access."))
        const pin=info.pin?field(panel,"PIN","password"):null
        button(panel,info.format?"Download "+info.format:"Reveal",async()=>{
            const result=await api("open",{...args,action:"reveal",pin:pin?.value||""})
            if(info.format){
                save("private."+info.format.toLowerCase(),result)
                panel.replaceChildren(node("p","Download requested. This access has been used."))
                return
            }
            panel.replaceChildren(node("pre",result.message))
            if(/^https:\/\/[^\s]+$/i.test(result.message))link(panel,"Open shared HTTPS link",result.message)
            button(panel,"Clear",()=>panel.replaceChildren(),"close")
        },"check",true)
        window.addEventListener("pagehide",()=>panel.replaceChildren())
        return
    }
    if(info.actions)card(panel,info)
    else panel.append(node("h2",info.title))
    if(info.kind==="dynamic"){
        panel.append(node("strong","Destination · "+new URL(info.url).hostname))
        link(panel,info.url,info.url)
        link(panel,"Continue to site",info.url).className="btn"
    }else if(info.kind==="smart-event"){
        panel.append(node("h3",info.stage),node("p",date(info.start)),node("pre",info.note))
        if(info.start>Date.now()/1000){
            const count=node("output")
            panel.append(count)
            const tick=()=>count.value=Math.max(0,Math.ceil((info.start-Date.now()/1000)/60))+" minutes until the event"
            tick();const interval=setInterval(tick,60000)
            window.addEventListener("pagehide",()=>clearInterval(interval))
        }
        if(info.event){
            if(info.invite_required)panel.append(node("p","Use the current private invitation from your organizer to access the gallery."))
            else link(panel,"Open QuickEvent gallery","/quickevent/event/"+encodeURIComponent(info.event))
            const photo=box(panel,"stack","article")
            photo.append(node("h3","Request a missing photo"),node("p","Unlock the gallery first. Requests expire 30 days after the last update."))
            const category=field(photo,"Photo category")
            const approximate=field(photo,"Approximate event time")
            const note=field(photo,"Optional description","textarea")
            button(photo,"Request photo",async()=>{
                await api("open",{...args,action:"photo",category:category.value,approximate:approximate.value,note:note.value})
                photo.replaceChildren(node("p","Request sent to the organizer."))
            },"plus")
        }
    }else if(info.kind==="it-support"){
        const fields=box(panel)
        const category=field(fields,"Issue",["Hardware","Network","Software","Printer","Other"])
        const priority=field(fields,"Priority",["Normal","High","Low"])
        const note=field(panel,"Describe the issue without passwords or private details","textarea")
        button(panel,"Report issue",async()=>{
            const result=await api("open",{...args,action:"report",category:category.value,priority:priority.value,note:note.value})
            panel.replaceChildren(node("p",result.duplicate?"An issue in this category is already open.":"Ticket created."))
            receipt.value=result.ticket
            panel.append(tracking)
        },"plus",true)
        const tracking=box(panel,"stack","article")
        const receipt=field(tracking,"Ticket ID · save to check status later")
        const status=node("output")
        tracking.append(status)
        button(tracking,"Check status",async()=>{
            const result=await api("open",{...args,action:"status",ticket:receipt.value})
            status.value=result.status
        },"search")
    }
    link(out,"Report abuse","/contact")
}
function editor(existing){
    const record=existing||{},cfg=record.config||{}
    const inputs={},form=box(panel,"stack")
    const add=(key,label,type="text",value=cfg[key]??"",target=form)=>inputs[key]=field(target,label,type,value)
    add("title",mode==="one-time"?"Private dashboard label":"Public name","text",record.title||"")
    let attachment
    if(mode==="one-time"){
        form.append(node("p","Messages and files are stored on the server until expiry cleanup or final reveal. Recipients can copy them. Use a separate channel for the PIN."))
        add("message","Message or link","textarea")
        attachment=field(form,"Or choose a PNG, JPEG or simple PDF up to 2 MB","file","",{accept:"image/png,image/jpeg,application/pdf"})
        attachment.onchange=()=>inputs.message.disabled=!!attachment.files.length
        const limits=box(form)
        add("minutes","Minutes (1–1440)","number",10,limits)
        add("cap","Reveals (1–20)","number",1,limits)
        add("pin","Optional PIN (4–12 digits)","password","",limits)
    }else{
        const limits=box(form)
        add("expires","Expiry in India time (optional)","datetime-local",local(record.expires),limits)
        add("cap","Maximum visits (0 for unlimited)","number",record.cap||0,limits)
    }
    let actions,schedule
    if(mode==="dynamic"){
        add("url","HTTPS destination","url")
        add("fallback","Fallback URL after expiry or visit limit (optional)","url")
        add("later","Next destination (optional)","url")
        add("switch","Change at (India time)","datetime-local",local(cfg.switch))
        schedule=box(form,"stack")
        function change(item={}){
            const row=box(schedule,"row")
            const time=field(row,"Next change (IST)","datetime-local",local(item.at))
            const url=field(row,"New HTTPS destination","url",item.url)
            row.read=()=>({at:stamp(time.value),url:url.value})
            button(row,"Remove",()=>{row.remove();invalidate()},"delete")
        }
        ;(cfg.schedule||[]).forEach(change)
        button(form,"Add later change",()=>{change();invalidate()},"clock")
        if(record.versions)form.append(node("pre",record.versions.map(v=>date(v.changed)+" · "+v.destination).join("\n")))
    }else if(mode==="it-support"){
        form.append(node("p","Only the public name appears on the issue page. Asset details below are private."))
        for(const k of ["model","serial","location"])add(k,"Private "+k)
    }else if(mode==="smart-event"){
        add("event","Your QuickEvent event ID (optional)")
        const times=box(form)
        ;["day","start","end"].forEach((k,i)=>add(k,["Event day begins","Event starts","Event ends"][i]+" (IST)","datetime-local",local(cfg.times?.[i]),times))
        add("override","Stage",["Auto",...stages])
        stages.forEach((s,i)=>add(s,s+" · public message","textarea",cfg.notes?.[i]||""))
        link(form,"Manage private gallery in QuickEvent","/quickevent")
    }else if(mode==="multi-action"||mode==="digital-card"){
        if(mode==="digital-card"){
            link(form,"Create an offline vCard instead","/qr-generator?type=contact")
            const row=box(form)
            for(const [key,title] of Object.entries({company:"Company",role:"Role",phone:"Phone",email:"Email",address:"Address",website:"HTTPS website",hours:"Working hours"}))add(key,title,"text",cfg[key]||"",row)
        }
        add("about","About and services","textarea")
        form.append(node("p","Use HTTPS, tel: or mailto: links. Publish only contact details you have permission to share."))
        actions=box(form,"stack")
        function append(value={}){
            const row=box(actions,"row","article")
            const label=field(row,"Action name","text",value.label)
            const url=field(row,"Destination","text",value.url)
            row.read=()=>({label:label.value,url:url.value})
            const buttons=box(row,"actions")
            button(buttons,"Move up",()=>{if(row.previousElementSibling)actions.insertBefore(row,row.previousElementSibling)},"back")
            button(buttons,"Remove",()=>row.remove(),"delete")
        }
        ;(cfg.actions|| (mode==="multi-action"?[{}]:[])).forEach(append)
        button(form,"Add action",()=>append(),"plus")
    }
    // Preview rendering is synchronous. Never keep a second copy of private inputs.
    let previewVisible=false
    function invalidate(){
        if(previewVisible)out.replaceChildren()
        previewVisible=false
    }
    for(const event of ["input","change","paste","reset","drop","animationstart"])
        form.addEventListener(event,e=>{
            invalidate()
            if(e.target.type==="url"){
                e.target.removeAttribute("aria-invalid")
                e.target.parentElement.querySelector(".url-error")?.remove()
            }
            if(attachment)queueMicrotask(()=>inputs.message.disabled=!!attachment.files.length)
        },true)
    function validateDestinations(){
        for(const field of form.querySelectorAll('input[type="url"]')){
            const value=field.value
            if(!value&&(field===inputs.fallback||field===inputs.later))continue
            try{
                const parsed=new URL(value)
                if(/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::443)?(?:[/?#]|$)/i.test(value)
                    &&parsed.hostname.length<=253&&!/\.(local|internal|localhost|lan)$/i.test(parsed.hostname)
                    &&!/[\s\\\x00-\x1f\x7f]|%0[ad]/i.test(value))continue
            }catch{}
            const message="Enter a valid HTTPS address, such as https://example.com."
            field.parentElement.querySelector(".url-error")?.remove()
            field.parentElement.append(node("small",message,"url-error"))
            field.setAttribute("aria-invalid","true")
            field.focus()
            throw Error(message)
        }
    }
    function read(){
        if(schedule)validateDestinations()
        const result={kind:mode,id:record.id||""}
        for(const [k,v] of Object.entries(inputs))result[k]=v.type==="number"?Number(v.value):v.type==="datetime-local"?stamp(v.value):v.value
        if(schedule){
            result.schedule=[...schedule.children].map(c=>c.read())
            if(!!result.switch!==!!result.later)throw Error("Set both the scheduled URL and time.")
            let previous=result.switch
            for(const item of result.schedule){
                if(!previous||!(item.at>previous))throw Error("Enter destinations in chronological order.")
                previous=item.at
            }
        }
        if(actions)result.actions=[...actions.children].map(c=>c.read())
        return result
    }
    function validatePrivateCode(){
        const {minutes,cap,pin,message}=inputs
        if(!Number.isInteger(+minutes.value)||+minutes.value<1||+minutes.value>1440)
            throw Error("Choose 1 to 1440 whole minutes.")
        if(!Number.isInteger(+cap.value)||+cap.value<1||+cap.value>20)
            throw Error("Choose 1 to 20 whole reveals.")
        if(pin.value&&!/^[0-9]{4,12}$/.test(pin.value))throw Error("Use 4 to 12 digits for the PIN.")
        const file=attachment.files[0]
        if(file){
            if(!file.size||file.size>2097152)throw Error("Choose a non-empty file up to 2 MB.")
            if(!["image/png","image/jpeg","application/pdf"].includes(file.type))
                throw Error("Select a PNG, JPEG or PDF.")
        }else if(!message.value.trim())throw Error("Enter a message or choose a file.")
        else if([...message.value.trim()].length>4000)throw Error("Use up to 4000 characters.")
    }
    if(mode==="one-time")button(form,"Preview",()=>{
        const minutes=Number(inputs.minutes.value), cap=Number(inputs.cap.value)
        out.replaceChildren()
        validatePrivateCode()
        previewVisible=true
        const hi=document.documentElement.lang==="hi"
        if(cap>1)out.append(node("strong",hi?"सीमित उपयोग वाला QR":"Limited-use QR"))
        out.append(node("p",hi
            ? "बनाने के बाद अवधि: "+minutes+" मिनट · पिन: "+(inputs.pin.value?"हाँ":"नहीं")+" · पढ़ने की सीमा: "+cap
            : "Expires "+minutes+(minutes===1?" minute":" minutes")+" after creation · PIN: "+
              (inputs.pin.value?"enabled":"off")+" · Permitted reveals: "+cap))
    },"search")
    if(actions||mode==="dynamic")button(form,"Preview",()=>{
        out.replaceChildren()
        if(actions)card(out,read(),true)
        else {
            const data=read()
            out.append(node("pre",data.title+"\n"+data.url))
        }
        previewVisible=true
    },"search")
    form.append(node("p",temporary(mode)
        ? "This saves data on the server. Share the private link only with intended recipients."
        : "Publishing saves these details on the server. Anyone with the link can access the published information. Manage or delete it in My QR Dashboard."))
    button(form,record.id?"Save changes":temporary(mode)?"Create private code":"Publish QR",async()=>{
        if(mode==="one-time")validatePrivateCode()
        const recordData=read()
        invalidate()
        const file=attachment?.files[0]
        if(file){
            if(file.size>2097152)throw Error("Maximum file size is 2 MB.")
            recordData.format=({"image/png":"PNG","image/jpeg":"JPEG","application/pdf":"PDF"})[file.type]
            if(!recordData.format)throw Error("Select a PNG, JPEG or PDF.")
            delete recordData.message
            recordData.attachment=await new Promise((resolve,reject)=>{
                const reader=new FileReader()
                reader.onload=()=>resolve(reader.result.split(",")[1])
                reader.onerror=()=>reject(Error("File could not be read."))
                reader.readAsDataURL(file)
            })
        }
        const result=await api("save",recordData)
        if(!temporary(mode))record.id=result.id
        else panel.replaceChildren()
        await displayCode(result)
    },"qr",true)
}
async function dashboard(){
    const controls=box(panel)
    const term=field(controls,"Search name or type"),sort=field(controls,"Order",["Newest","Name"])
    let page=0
    button(controls,"Search",()=>{page=0;return list()},"search")
    button(panel,"Assets shared with me",async()=>{
        const {items}=await api("manage",{action:"staff-assets"})
        out.replaceChildren(node("h2",counted(items.length,"shared asset")))
        for(const asset of items)button(out,asset.title+" · "+asset.role,()=>tickets(asset.id),"settings")
    },"user")
    link(panel,"Visit analytics","/qr/analytics")
    link(panel,"QuickEvent account settings","/quickevent")
    async function list(){
        const data=await api("manage",{action:"list",term:term.value,page,sort:sort.value})
        out.replaceChildren()
        if(!data.items.length)out.append(node("p","No matching records."))
        for(const item of data.items){
            const {id,kind}=item
            const row=box(out,"stack","article")
            row.append(node("h3",item.title+" · "+kind),
                node("p",[item.blocked?"Disabled":item.active?"Active":item.enabled?"Expired or exhausted":"Paused",
                    date(item.created),"Expiry · "+date(item.expires),counted(item.visits,kind==="one-time"?"reveal":"visit")].join(" · ")))
            const actions=box(row,"actions")
            if(!temporary(kind)){
                link(actions,"Edit","/qr/"+kind+"?edit="+id)
                link(actions,"Duplicate","/qr/"+kind+"?copy="+id)
                button(actions,"View QR",()=>displayCode(item),"qr")
            }
            if(kind==="smart-form"&&item.active)button(actions,"Review documents",async()=>{
                const forms=await import("./qr-form.js")
                panel.replaceChildren();out.replaceChildren()
                await forms.operator(id)
            },"file")
            if(kind==="smart-event")button(actions,"Photo requests",async()=>{
                const info=await api("manage",{id,action:"details"})
                out.replaceChildren(node("h2",info.photos.length+" recent requests"))
                for(const photo of info.photos){
                    const entry=box(out,"stack","article")
                    entry.append(node("h3",photo.category+" · "+photo.approximate),node("pre",photo.note))
                    const status=node("p",photo.status)
                    entry.append(status)
                    for(const state of ["Processing","Completed"])button(entry,state,async()=>{
                        await api("manage",{id,action:"photo-status",photo:photo.id,status:state})
                        status.textContent=state
                    },"check")
                }
            },"user")
            if(kind==="it-support")button(actions,"Service history",()=>tickets(id),"settings")
            if(!item.blocked)button(actions,item.enabled?"Pause":"Resume",async()=>{
                await api("manage",{id,action:item.enabled?"pause":"resume"});await list()
            },"clock")
            button(actions,"Delete",async()=>{
                if(confirm("Permanently delete this record and associated data?")){
                    await api("manage",{id,action:"delete"});await list()
                }
            },"delete")
        }
        const nav=box(out,"actions")
        if(page)button(nav,"Previous",()=>{page--;return list()},"back")
        if(data.more)button(nav,"Next",()=>{page++;return list()})
    }
    await list()
}
async function tickets(id){
    const data=await api("manage",{id,action:"details"})
    out.replaceChildren(node("h2",data.title),node("p","Asset "+id+" · "+Object.values(data.config).join(" · ")))
    const manager=["IT Manager","Administrator"].includes(data.role)
    out.append(node("p","Your role · "+data.role))
    if(data.staff){
        const team=box(out,"stack","article")
        team.append(node("h3","Asset team"),node("p","Grant access to an existing QuickEvent account. Assign tickets using the technician's exact email."))
        for(const person of data.staff)team.append(node("p",person.email+" · "+person.role))
        const controls=box(team)
        const email=field(controls,"Organizer email","email")
        const role=field(controls,"Role",["Junior Engineer","Senior Engineer","IT Manager","Remove"])
        button(controls,"Update access",async()=>{
            if(!confirm("Set "+role.value+" for "+email.value+" on this asset?"))return
            await api("manage",{id,action:"staff",email:email.value,role:role.value})
            await tickets(id)
        },"user")
    }
    if(!data.tickets.length)out.append(node("p","No issues reported."))
    for(const t of data.tickets){
        const row=box(out,"stack","article")
        row.append(node("h3",t.category+" · "+t.priority),node("p",t.id+" · "+date(t.created)),node("pre",t.note))
        for(const h of JSON.parse(t.history))row.append(node("p",[date(h.time),h.status,h.agent,h.note].join(" · ")))
        const controls=box(row)
        const agent=field(controls,"Technician email","text",t.agent,{readOnly:!manager})
        const status=field(controls,"Status",["Open","Assigned","In Progress","Waiting for User","Resolved","Closed","Reopened"],t.status)
        if(!manager)for(const option of status.options)option.disabled=["Assigned","Closed"].includes(option.value)
        const note=field(row,"Resolution or handoff notes","textarea")
        button(row,"Update ticket",async()=>{
            await api("manage",{id,action:"assign",ticket:t.id,status:status.value,agent:agent.value,note:note.value})
            await tickets(id)
        },"check")
    }
}
run(async()=>{
    if(mode==="access")return access()
    if(mode==="dashboard")return dashboard()
    if(mode==="analytics")return (await import("./qr-stats.js")).stats()
    if(mode==="smart-form")return (await import("./qr-form.js")).createForm()
    const params=new URLSearchParams(location.search)
    const id=params.get("edit")||params.get("copy")
    const record=id?await api("manage",{action:"details",id}):null
    if(record&&record.kind!==mode)throw Error("Wrong record type.")
    if(record&&params.has("copy"))delete record.id
    editor(record)
})
