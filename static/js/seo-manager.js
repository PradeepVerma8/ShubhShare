"use strict"
const $=s=>document.querySelector(s)
const h=v=>String(v??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]))
const root="/quickevent/admin/seo", view=$("#view")
let state, section=0, selected="/", days=28, current=0, timer, pending=false, search="", filter="", subset=[], display, historyOnly=""
const btn=(action,label,icon="arrow",value="",primary=false)=>`<button type="button" data-action="${action}" data-value="${h(value)}" class="${primary?"primary":""}">${$("#i-"+icon).innerHTML}${h(label)}</button>`
const row=(...parts)=>`<div class="row">${parts.join("")}</div>`
const line=(a,b,c="")=>`<div class="line"><div>${a}</div><div>${b}</div><div>${c}</div></div>`
const panel=(title,html)=>`<section class="panel"><h2>${h(title)}</h2>${html}</section>`
const cards=obj=>`<div class="cards">${Object.entries(obj).map(([k,v])=>`<article><small>${h(k)}</small><b>${h(v??"—")}</b></article>`).join("")}</div>`
const json=obj=>`<pre>${h(obj?JSON.stringify(obj,null,2):"No Data")}</pre>`
const field=(name,label,val="",max=250,placeholder="")=>`<label>${h(label)}<input name="${name}" value="${h(val)}" maxlength="${max}" placeholder="${h(placeholder)}"></label>`
const check=(name,label,on)=>`<label><input type="checkbox" name="${name}" ${on?"checked":""}> ${h(label)}</label>`
const options=(arr,pick)=>arr.map(x=>`<option value="${h(x)}" ${String(x)===String(pick)?"selected":""}>${h(x)}</option>`).join("")
const select=(name,label,arr,pick)=>`<label>${label}<select name="${name}" id="${name}">${options(arr,pick)}</select></label>`
const setting=path=>state.config.pages[path]||{}
const report=p=>state.scan?.pages[p]
const paths=()=>Object.keys(state.pages)
const edit=p=>btn("edit","Edit","settings",p)
const noData="<p>No Data</p>"
const clock=d=>d?new Date(d).toLocaleString():"Not scanned"
const metrics=r=>r?`${r.clicks} clicks · ${r.impressions} impressions · ${(100*r.ctr).toFixed(2)}% CTR · ${r.position.toFixed(1)} avg. position`:"No Data"
const dayMenu=()=>select("days","Days",[7,28,90],days)
function notify(msg){$("#notice").textContent=msg}
function table(items,render,filters=[]){
    subset=items
    display=render
    return row(field("search","Search",search),filters.length?select("filter","Filter",["All",...filters],filter):"")+'<div id="rows"></div>'
}
function paginate(){
    if(!$("#rows"))return
    const list=subset.filter(r=>JSON.stringify(r).toLowerCase().includes(search.toLowerCase())&&(!filter||filter==="All"||r.group===filter))
    const pages=Math.max(1,Math.ceil(list.length/10))
    current=Math.min(current,pages-1)
    $("#rows").innerHTML=(list.slice(current*10,current*10+10).map(display).join("")||noData)+row(current?btn("prev","Previous","back"):"",`${list.length} records · ${current+1} / ${pages}`,current+1<pages?btn("next","Next"):"")
}
function guidance(issue){
    if(/canonical/i.test(issue))return "Use the final HTTPS URL on this domain."
    if(/index|robots/i.test(issue))return "Check deployment, review status and indexing preference."
    if(issue.includes("Schema"))return "Review the JSON-LD and visible content."
    if(issue.includes("alt"))return "Describe what this image contributes."
    if(issue.includes("Link")||issue.includes("HTTP"))return "Replace or repair the destination."
    return "Write a unique page-specific title or description."
}
function overview(){
    const list=Object.values(state.scan?.pages||{})
    const count=k=>list.length?list.filter(r=>r.issues.some(x=>x.toLowerCase().includes(k))).length:null
    const score=list.length?Math.round(list.reduce((s,x)=>s+x.score,0)/list.length):null
    const blocked=!state.production||!state.indexing
    return panel("Internal SEO health",`<strong>${score??"—"} / 100</strong>${score!==null?`<progress aria-label="Internal SEO health" value="${score}" max="100"></progress>`:""}
    <p>Last scan · ${clock(state.scan?.date)} · Search Console ${state.google.connected?"connected":"disconnected"}</p>
    <p>Nine checks per page. Each passing check has equal weight. Google indexing is reported separately.</p>
    ${state.scan&&state.scan.version!==state.config.version?"<p>Settings changed. Run a fresh scan.</p>":""}
    ${blocked?"<p class='tag'>Preview only. Public indexing is off on this origin. Counts below show eligible URLs.</p>":""}`)+
    cards({"Public candidates":paths().length,"Sitemap URLs":state.sitemap.count,"Indexing issues":count("noindex"),"Missing titles":count("missing title"),"Missing descriptions":count("missing description"),"Missing canonicals":count("missing canonical"),"Broken links":list.length?list.flatMap(x=>x.links).filter(x=>x.status!=="Redirect").length:null,"Missing alt text":list.length?list.flatMap(x=>x.images).filter(x=>x.issue==="Missing alt").length:null,"Duplicate metadata":count("duplicate"),"Schema errors":count("schema")})+
    (list.length?panel("Page scores",table(paths().map(p=>({p,...report(p)})),r=>line(h(r.p),`${r.score??"—"} / 100 <progress aria-label="Score" value="${r.score||0}" max="100"></progress>`,edit(r.p)))):panel("Ready for your first scan","<p>Run a scan to evaluate the signed-out HTML on this installation.</p>"))
}
function preview(){
    const item=draft(), page=state.pages[selected], def=page.defaults
    const title=item.title||def.title, desc=item.description||def.description
    const url=item.canonical||state.origin+selected
    return `<div class="preview"><small>${h(url)}</small><h2>${h(title)}</h2><p>${h(desc)}</p>
    <small>${title.length} title characters · ${desc.length} description characters. Aim for concise, descriptive copy. Snippet length varies.</small></div>`+
    ["WhatsApp","Facebook","LinkedIn","X/Twitter"].map(x=>`<article class="preview"><b>${x}</b><img src="${h(item.image||state.social)}" alt="Sharing image preview"><small>${h(url)}</small><h2>${h(item.og_title||title)}</h2><p>${h(item.og_description||desc)}</p></article>`).join("")
}
function keywords(x){return [x.focus,...(x.secondary||"").split(",")].map(v=>v?.trim().toLowerCase()).filter(Boolean)}
function editor(){
    const page=state.pages[selected], s=setting(selected), def=page.defaults
    const canon=s.canonical?state.origin+s.canonical:""
    const parts={
        1:field("title","SEO title",s.title,180,def.title)+field("description","Description",s.description,400,def.description),
        2:field("focus","Focus keyword",s.focus,100)+field("secondary","Secondary keywords · comma separated",s.secondary,500),
        6:check("schema","Render applicable structured data",s.schema!==false),
        7:field("canonical","Canonical URL",canon,300,state.origin+selected)+check("index","Allow indexing",s.index!==false)+check("sitemap","Include in sitemap",s.sitemap!==false),
        10:check("linking","Show related links",s.linking!==false)+field("pin","Pinned paths in order · comma separated",(s.pin||[]).join(", "),2000)+field("exclude","Excluded paths · comma separated",(s.exclude||[]).join(", "),2000),
        13:field("og_title","Social title",s.og_title,180,def.title)+field("og_description","Social description",s.og_description,400,def.description)+select("image","Sharing image · blank uses brand",["",...state.assets],s.image)
    }
    let extra=""
    const r=report(selected)
    if(section===2)extra=dayMenu()+`<p>From page content · ${h(page.keywords.join(" · "))}</p>`+btn("clearKeywords","Clear keywords","delete")
    if(section===6)extra=`<p>Last rendered graph · ${clock(state.scan?.date)}</p>${json(r?.schema)}${r?.errors?.length?json(r.errors):""}`
    if(section===7)extra=`<p>Rendered canonical · ${h(r?.actual?.join(", ")||"No Data")}</p>`
    if(section===10)extra=`<p>Suggestions · ${h(page.suggested.join(", ")||"None")}</p><div id="relations"></div>`
    const form=panel(page.heading,`<form id="edit"><div class="fields">${section===1?Object.values(parts).join(""):parts[section]}</div>${extra}
        ${row(btn("save","Save","check","",true),[1,13].includes(section)?btn("preview","Preview","image"):"",btn("reset","Reset page","convert"),btn("pageHistory","History","clock"))}</form><div id="preview"></div>`)
    const rows=paths().map(p=>{
        const st=setting(p), page=state.pages[p], diag=report(p)
        const conflict=keywords(st).filter(k=>paths().some(q=>p!==q&&keywords(setting(q)).includes(k)))
        return {p,title:page.title,keys:keywords(st),conflict,group:section===2?(conflict.length?"Conflicts":st.focus?"Targeted":"Unassigned"):page.kind,
                status:page.blocked||"Eligible",issues:diag?.issues||[]}
    })
    return select("page","Public page",paths(),selected)+form+panel("Public pages",table(rows,x=>{
        let detail=x.status
        if(section===2){
            const performance=state.google.ranking?.current.query.filter(r=>x.keys.includes(r.keys[0].toLowerCase()))
            detail=(x.keys.join(", ")||"No keywords")+(x.conflict.length?" · Conflict on "+x.conflict.join(", "):"")+" · "+(performance?.map(r=>r.keys[0]+" "+metrics(r)).join("; ")||"No Data")
        }
        if(section===7)detail=[x.status,...x.issues.filter(i=>/canonical/i.test(i))].join(" · ")
        if(section===6)detail=report(x.p)?report(x.p).errors.join(", ")||"No schema issues":"Not scanned"
        return line(`${h(x.title)}<small>${h(x.p)}</small>`,h(detail),btn("choose","Select","arrow",x.p))
    },[...new Set(rows.map(r=>r.group))]))
}
function draft(){
    const item={...setting(selected)}
    for(const el of $("#edit").elements){
        const key=el.name
        if(!key)continue
        if(el.type==="checkbox")item[key]=el.checked
        else if(["pin","exclude"].includes(key))item[key]=el.value.split(",").map(x=>x.trim()).filter(Boolean)
        else item[key]=el.value.trim()
    }
    return item
}
function relations(){
    const x=draft(), page=state.pages[selected]
    const links=[...new Set([...(x.pin||[]),...page.existing,...(state.config.auto_links?page.suggested:[])])]
    $("#relations").textContent="Preview · "+(x.linking?links.filter(p=>state.pages[p]&&!state.pages[p].blocked&&!(x.exclude||[]).includes(p)).slice(0,8).join(" → ")||"None":"Disabled")
}
function audit(){
    const pages=Object.entries(state.scan?.pages||{})
    const items=pages.flatMap(([p,r])=>section===8?r.links.map(x=>({p,...x,group:x.status})):section===9?r.images.map(x=>({p,...x,group:x.issue||"Pass"})):[{p,...r,group:r.issues.length?"Needs attention":"Pass"}])
    return panel("Last scan · "+clock(state.scan?.date),table(items,x=>{
        if(section===8)return line(h(x.p),h(x.destination),h(x.status))
        if(section===9)return line(h(x.p)+`<small>${h(x.src)}</small>`,h(x.issue||x.alt)+`<small>${h(x.suggestion)}</small>`,x.editable?btn("alt","Edit alt","image",JSON.stringify([x.p,x.src,x.alt])):"Read only")
        return line(h(x.p)+`<small>${x.score}/100</small>`,x.issues.map(i=>`<p><b>${h(i)}</b> · ${guidance(i)}</p>`).join("")+`<small>${h(x.excluded)} · Passed · ${h(x.passed.join(", "))}</small>`,edit(x.p))
    },[...new Set(items.map(x=>x.group))]))
}
function sitemap(){
    const s=state.sitemap
    return cards({"Eligible URLs":s.count,"Excluded paths & prefixes":Object.keys(s.excluded).length,"Validation errors":s.errors.length})+
    panel("XML preview",`<p>Generated ${clock(s.generated)} · ${state.production&&state.indexing?"Publishing enabled":"Preview only"}</p>${s.errors.map(h).join(" ")}
    ${row(btn("regenerate","Regenerate and validate","convert"),btn("xml","Export XML","download"))}<pre>${h(s.xml)}</pre>`)+
    panel("Exclusions",table(Object.entries(s.excluded),([p,reason])=>line(h(p),h(reason))))
}
function rules(){
    return panel("Crawler rules",`<p>Keep protected paths. Add a plain Disallow path before the last Allow line. The sitemap is appended automatically in production.</p>
    <label>Rules<textarea id="rules" rows="14">${h(state.config.robots||state.defaultRules)}</textarea></label>
    ${row(btn("robots","Validate and save","check"),btn("defaults","Load defaults","convert"),btn("robotHistory","History","clock"))}
    ${field("url","Test a local path","/",500)}${btn("test","Test Googlebot","search")}`)+panel("Production preview",'<pre id="rulePreview"></pre>')
}
function consoleView(){
    const google=state.google
    const setup=panel("Search Console setup",`<p>${google.configured?"Credentials configured":"Set SEO_GSC_CLIENT_ID, SEO_GSC_CLIENT_SECRET and SEO_GSC_TOKEN_KEY on the server. Enable Search Console API for a separate web OAuth client."}</p>
    <p>Authorized redirect URI</p><pre>${h(google.callback)}</pre><p>Connect read-only first. Reauthorize for submission only when you need to submit a sitemap. After consent, reload properties and select the site again.</p>
    ${row(google.configured?btn("google_connect","Connect read-only","cloud"):"",google.connected?btn("google_disconnect","Disconnect","close"):"")}`)
    if(!google.connected)return setup
    return setup+panel("Property",row(btn("google_properties","Load properties","convert"),google.properties.length?select("property","Verified property",google.properties,google.property)+btn("google_select","Select","check"):"")+`<p>${h(google.property||"Choose a property")}</p>`)+
    (google.property?panel("Sitemap",row(btn("google_sitemap_status","Refresh status","convert"),btn("google_authorize_submit","Authorize submission","cloud"),btn("google_submit","Submit sitemap","upload"))+json(google.sitemap))+
    panel("URL inspection",select("inspect","Eligible path",paths().filter(p=>!state.pages[p].blocked),selected)+btn("google_inspect","Inspect URL","search")+json(google.inspection)+`<a href="https://search.google.com/search-console" target="_blank" rel="noreferrer">Request indexing manually in Search Console ↗</a>`):"")
}
function bars(rows){
    const max=Math.max(1,...rows.map(r=>r.clicks))
    return `<div class="bars" aria-label="Daily clicks">${rows.map(r=>`<i title="${h(r.keys.at(-1))} · ${r.clicks} clicks" style="height:${Math.round(r.clicks/max*100)}%"></i>`).join("")}</div>`
}
function ranked(){
    const g=state.google, data=g.ranking
    const head=panel("Google Search Analytics",row(dayMenu(),g.property?btn("google_sync","Refresh","convert"):btn("console","Connect Search Console","cloud"),data?btn("csv","Export CSV","download"):"")+`<p>Property totals · Final web search data with a three-day delay. Tables show top rows returned by Google. Page rows are limited to eligible URLs.</p>`)
    if(!data)return head+noData
    const a=data.current,b=data.previous,t=a.total[0]
    const rows=["query","page","country","device","date","query,date"].flatMap(group=>a[group].map(r=>({...r,group})))
    return head+panel(`${a.start} – ${a.end}`,`<p>Last sync · ${clock(data.synced)}</p>`+(t?cards({"Clicks":t.clicks,"Impressions":t.impressions,"CTR":(100*t.ctr).toFixed(2)+"%","Avg. position":t.position.toFixed(2)}):noData)+`<p>Previous ${b.start} – ${b.end} · ${metrics(b.total[0])}</p>`+bars(a.date)+`<p>Daily clicks</p>`)+
    panel("Keyword trend",select("trend","Query",[...new Set(a["query,date"].map(x=>x.keys[0]))],"")+'<div id="plot"></div>')+
    panel("Performance",table(rows,x=>line(h(x.keys.join(" · ")),metrics(x)+(x.group==="query"?`<small>Previous · ${metrics(b.query.find(y=>y.keys[0]===x.keys[0]))}</small>`:""),h(x.group)),["query","page","country","device","date","query,date"]))
}
function settings(){
    return panel("Publishing",`<p>${h(state.origin)} · ${state.production?"Production origin":"Preview origin"} · Indexing flag ${state.indexing?"on":"off"} · Policy review ${state.reviewed?"complete":"pending"}</p>
    ${check("auto","Suggest links automatically across public pages",state.config.auto_links)}
    ${check("org","I verified the reviewed operator is an organization. Publish Organization schema.",state.config.organization)}
    ${btn("settings","Save settings","check")}`)+panel("Backup & restore",`<p>Contains public SEO settings only. No tokens, reports or account data.</p>${btn("backup","Download settings","download")}<label>Settings backup<input id="file" type="file" accept=".json"></label>${btn("import","Restore settings","upload")}`)
}
function historyView(){
    const list=state.history.filter(x=>!historyOnly||x.version===0||x.action==="page "+historyOnly||x.action===historyOnly||["restore","import"].includes(x.action))
    return panel("Revision history · "+(historyOnly||"All settings"),table(list,x=>line(`#${x.version} · ${h(x.action)}`,`${h(x.actor)} · ${clock(x.created)}`,btn("restore","Restore","clock",x.version))))
}
function plot(){
    const rows=state.google.ranking.current["query,date"].filter(r=>r.keys[0]===$("#trend").value).sort((a,b)=>a.keys[1].localeCompare(b.keys[1]))
    $("#plot").innerHTML=rows.length?bars(rows)+`<p>Clicks · ${rows[0].keys[1]} – ${rows.at(-1).keys[1]}</p>`:noData
}
function render(){
    $("#jump").value=section
    $("#heading").textContent=$("#jump").selectedOptions[0].textContent
    document.querySelectorAll("[data-section]").forEach(x=>x.toggleAttribute("aria-current",+x.dataset.section===section))
    view.innerHTML=[overview,editor,editor,audit,sitemap,rules,editor,editor,audit,audit,editor,consoleView,ranked,editor,settings,historyView][section]()
    paginate()
    if($("#rules"))rulePreview()
    if($("#relations"))relations()
    if($("#trend"))plot()
    if(section===13)$("#preview").innerHTML=preview()
}
function rulePreview(){$("#rulePreview").textContent=$("#rules").value.trim()+"\n\nSitemap: "+state.origin+"/sitemap.xml"}
function go(index,only=""){
    section=+index;current=0;search=filter="";historyOnly=only;notify("");render();window.scrollTo(0,0)
}
function download(filename,text){
    const a=document.createElement("a")
    a.href=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}))
    a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function csv(){
    const rows=[["Period","Dimension","Value","Clicks","Impressions","CTR","Position"]]
    for(const period of ["current","previous"])for(const [key,data] of Object.entries(state.google.ranking[period])){
        if(Array.isArray(data))data.forEach(r=>rows.push([period,key,(r.keys||[]).join(" / "),r.clicks,r.impressions,r.ctr,r.position]))
    }
    const cell=x=>'"'+String(x).replace(/^\s*[=+\-@]/,"'$&").replaceAll('"','""')+'"'
    download("search-"+days+".csv",rows.map(r=>r.map(cell).join(",")).join("\r\n"))
}
async function api(endpoint,data){
    const r=await fetch(root+"/"+endpoint,data?{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":$('meta[name="csrf-token"]').content},body:JSON.stringify(data)}:{})
    if(!r.headers.get("content-type")?.includes("application/json"))throw Error("Request failed. Check your admin session and reload.")
    const value=await r.json()
    if(!r.ok)throw Error(value.error||"Request failed")
    return value
}
async function load(){
    state=await api("state?days="+days)
    render()
    if(state.progress?.running)watch()
}
function watch(){
    clearTimeout(timer)
    timer=setTimeout(async()=>{
        try{
            const x=await api("progress")
            if(x.running){
                $("#busy").innerHTML=`Scanning ${x.done} / ${x.total||"…"} <progress aria-label="Scan progress" value="${x.done}" max="${x.total||100}"></progress>`
                watch()
            }else{
                $("#busy").textContent=""
                if([0,3,6,7,8,9].includes(section)&&!$("#edit"))await load()
                else state=await api("state?days="+days)
                notify(x.error||"Scan complete. Open SEO Overview for results.")
            }
        }catch(e){notify(e.message)}
    },1600)
}
async function work(fn){
    if(pending)return
    pending=true;$("#busy").textContent="Working…";notify("")
    try{await fn()}catch(e){notify(e.message)}
    finally{pending=false;$("#busy").textContent=""}
}
async function act(action,value){
    const payload={action,version:state.config.version}
    switch(action){
        case "edit":selected=value;return go(1)
        case "choose":selected=value;return go(section)
        case "prev":current--;return paginate()
        case "next":current++;return paginate()
        case "preview":$("#preview").innerHTML=preview();return
        case "console":return go(11)
        case "clearKeywords":$("#edit").elements.namedItem("focus").value="";$("#edit").elements.secondary.value="";return notify("Save to remove these keywords.")
        case "save":case "reset":
            if(action==="reset"&&!confirm("Reset all overrides on this page?"))return
            Object.assign(payload,{action:"page",path:selected,settings:action==="reset"?{}:draft()})
            break
        case "alt":{
            const [path,src,old]=JSON.parse(value)
            const item=setting(path)
            const alt=prompt("Describe this public image. Leave blank to use the template.",item.alts?.[src]||old)
            if(alt===null)return
            Object.assign(payload,{action:"page",path,settings:{...item,alts:{...item.alts,[src]:alt}}})
            break
        }
        case "defaults":$("#rules").value=state.defaultRules;return rulePreview()
        case "pageHistory":return go(15,selected)
        case "robotHistory":return go(15,"robots")
        case "restore":
            if(!confirm("Restore revision "+value+" for "+(historyOnly||"all settings")+"?"))return
            Object.assign(payload,{revision:value,only:historyOnly,path:historyOnly.startsWith("/")?historyOnly:""})
            break
        case "robots":case "test":payload.robots=$("#rules").value;payload.url=$('[name="url"]').value;break
        case "settings":payload.auto_links=$("[name=auto]").checked;payload.organization=$("[name=org]").checked;break
        case "xml":return download("sitemap.xml",state.sitemap.xml)
        case "backup":return download("seo-settings.json",JSON.stringify(state.config,null,2))
        case "import":{
            const file=$("#file").files[0]
            if(!file||file.size>550000)throw Error("Choose a settings JSON file under 550 KB.")
            if(!confirm("Restore all SEO settings?"))return
            payload.config=JSON.parse(await file.text());break
        }
        case "csv":return csv()
        case "google_select":payload.property=$("#property").value;break
        case "google_sync":payload.days=days;break
        case "google_inspect":payload.path=$("#inspect").value;break
        case "google_disconnect":if(!confirm("Remove local credentials and cached reports? Revoke access separately in your Google account."))return;break
        case "google_submit":if(!confirm("Submit the production sitemap to Google now?"))return;payload.confirm=true;break
    }
    const result=await api("action",payload)
    if(result.redirect){location.assign(result.redirect);return}
    if(action==="test")return notify(result.message)
    await load()
    notify(action==="scan"?"Scan started.":action==="alt"?"Saved. Run a scan to refresh the image report.":"Done.")
}
document.addEventListener("click",e=>{
    const button=e.target.closest("button")
    if(!button)return
    if(button.id==="theme")return setQuickShareTheme(document.documentElement.dataset.theme==="dark"?"light":"dark")
    if(!state||pending)return
    if(button.dataset.section!==undefined)return go(button.dataset.section)
    if(button.dataset.action)work(()=>act(button.dataset.action,button.dataset.value))
})
view.addEventListener("submit",e=>{e.preventDefault();work(()=>act("save"))})
document.addEventListener("change",e=>{
    const el=e.target
    if(!state)return
    if(el.id==="jump")go(el.value)
    if(el.id==="page"){selected=el.value;go(section)}
    if(el.id==="filter"){filter=el.value;current=0;paginate()}
    if(el.id==="days"){days=+el.value;work(load)}
    if(el.id==="trend")plot()
})
view.addEventListener("input",e=>{
    if(e.target.name==="search"){search=e.target.value;current=0;paginate()}
    if(e.target.id==="rules")rulePreview()
    if(e.target.closest("#edit")){
        if($("#relations"))relations()
        if([1,13].includes(section))$("#preview").innerHTML=preview()
    }
})
work(async()=>{
    await load()
    if(location.hash==="#failed"||location.hash==="#connected"){
        go(11);notify(location.hash==="#failed"?"Google consent failed. Check the callback, scopes and OAuth configuration.":"Connected. Load your properties.")
        history.replaceState(null,"",root)
    }
})
