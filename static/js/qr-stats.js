import {panel,out,field,node,box,button,save} from "./qr-core.js"
import {api} from "./qr-client.js"

export async function stats(){
    panel.append(node("p","Recorded hosted page visits in UTC. Excludes static codes, document sessions and private reveals. Includes reloads and automated traffic. Device categories are estimates. No unique visitor tracking."))
    const filters=box(panel)
    const day=86400000,iso=t=>new Date(t).toISOString().slice(0,10)
    const start=field(filters,"From","date",iso(Date.now()-29*day))
    const end=field(filters,"Through","date",iso(Date.now()))
    button(filters,"Apply",load,"search")
    async function load(){
        const {rows,codes}=await api("stats",{start:start.valueAsNumber/1000,end:(end.valueAsNumber+day)/1000})
        const total=rows.reduce((n,r)=>n+r.total,0)
        out.replaceChildren(node("h2",total+" recorded visits"))
        out.append(node("p",codes.filter(c=>c.active).length+" active codes · "+codes.filter(c=>c.expired).length+" expired codes"))
        if(!total){out.append(node("p","No retained visits in this period."));return}
        const today=Math.floor(Date.now()/day)
        const summary=box(out)
        for(const [name,days] of [["Today",1],["Last 7 days",7],["Last 30 days",30]]){
            const visits=rows.filter(r=>Math.floor(r.hour/24)>today-days).reduce((n,r)=>n+r.total,0)
            summary.append(node("article",name+" · "+visits+" in range"))
        }
        const report=[]
        const sections=box(out)
        for(const [title,label] of Object.entries({
            Daily:r=>iso(r.hour*3600000),
            "Week starting":r=>iso(r.hour*3600000-((new Date(r.hour*3600000).getUTCDay()+6)%7)*day),
            Hour:r=>String(r.hour%24).padStart(2,"0")+":00",
            Device:r=>r.device,Browser:r=>r.browser,Platform:r=>r.platform,
            Code:r=>r.title+" · "+r.id.slice(-6)
        })){
            const totals=new Map(title==="Code"?codes.map(c=>[c.title+" · "+c.id.slice(-6),0]):[])
            for(const row of rows)totals.set(label(row),(totals.get(label(row))||0)+row.total)
            const area=box(sections,"stack","article")
            area.append(node("h3",title))
            const entries=[...totals.entries()]
            if(!["Daily","Week starting"].includes(title))entries.sort((a,b)=>b[1]-a[1])
            for(const [name,count] of entries){
                const bar=node("progress")
                bar.max=total;bar.value=count;bar.setAttribute("aria-label",name)
                area.append(node("span",name+" · "+count),bar)
                report.push([title,name,count])
            }
        }
        const actions=box(out,"actions")
        button(actions,"CSV",()=>{
            const quote=x=>'"'+String(x).replace(/^(\s*[=+\-@])/,"'$1").replaceAll('"','""')+'"'
            save("visits.csv","Group,Label,Visits\r\n"+report.map(r=>r.map(quote).join(",")).join("\r\n"),"text/csv")
        },"download")
        button(actions,"Print or save PDF",()=>window.print(),"print")
    }
    await load()
}
