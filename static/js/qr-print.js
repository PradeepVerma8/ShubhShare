import {counted,panel,out,box,node,button,field,save,blob,picture,canvas,decode,qr,run} from "./qr-core.js"

const formats={"A4":[210,297],"A5":[148,210],Letter:[215.9,279.4],"Business card":[90,55],"Table stand":[105,148],"Product label":[70,50],"Shop poster":[297,420],Custom:[210,297]}
const data=field(panel,"One value per line","textarea")
const inputs=box(panel)
const csv=field(inputs,"Single-column CSV, no header","file","",{accept:".csv"})
const image=field(inputs,"Or import a QR image as text","file","",{accept:"image/jpeg,image/webp,image/png"})
const logo=field(inputs,"Optional business logo","file","",{accept:"image/jpeg,image/png,image/webp"})
const settings=box(panel)
const format=field(settings,"Paper",Object.keys(formats))
function mm(label,v,min=0,max=420){return field(settings,label,"number",v,{min,max,step:"0.1",required:true})}
const width=mm("Page width (mm)",210,35),height=mm("Page height (mm)",297,35)
const size=mm("Square QR (mm)",36,15),margin=mm("Margin (mm)",10),gap=mm("Spacing (mm)",3)
const copies=field(settings,"Copies per value","number",1,{min:1,max:100,required:true})
const maxRows=field(settings,"Rows per page (0 auto)","number",0,{min:0,max:100,required:true})
const maxCols=field(settings,"Columns (0 auto)","number",0,{min:0,max:100,required:true})
const border=field(settings,"Frame",["None","Border","Cut marks"])
const serial=field(settings,"Serial numbers",["Off","On"])
const template=field(settings,"Caption template",["Custom",..."Pay|Connect Wi-Fi|Order|Review|Download|Contact|View Photos|Report Issue".split("|").map(x=>"Scan to "+x)])
const caption=field(settings,"Caption or shop name","text","",{maxLength:60})
template.onchange=()=>caption.value=template.selectedIndex?template.value:""
format.onchange=()=>{
    const [w,h]=formats[format.value]
    width.value=w;height.value=h
    margin.value=h<100?2:10
    size.value=h<100?30:36
}
panel.append(node("p","Use 100% scale. Imported codes are rebuilt from decoded text. Use the original issuer for protected codes. Preview and test before printing."))
let version=0,timer
function invalidate(){
    version++
    out.replaceChildren()
    clearTimeout(timer)
    if(data.value.trim() && data.value.length<400 && !data.value.includes("\n"))timer=setTimeout(()=>run(render),650)
}
panel.addEventListener("input",invalidate)
csv.onchange=()=>run(async()=>{
    const f=csv.files[0]
    if(f.size>300000)throw Error("Use a CSV below 300 KB.")
    const rows=(await f.text()).trimEnd().split(/\r?\n/)
    data.value=rows.map(v=>{
        if(/^"(?:[^"]|"")*"$/.test(v))return v.slice(1,-1).replaceAll('""','"')
        if(v.includes(","))throw Error("Use one column or quote values containing commas.")
        return v
    }).join("\n")
    invalidate()
})
image.onchange=()=>run(async()=>{
    const result=await decode(await picture(image.files[0]))
    if(!result||/[\r\n]|^upi:|signature|[?&]sig=/i.test(result.data))throw Error("Choose a readable single-line, unprotected code.")
    data.value=result.data;invalidate()
})
async function render(){
    clearTimeout(timer)
    const id=++version
    out.replaceChildren()
    if([...settings.querySelectorAll("input")].some(i=>!i.reportValidity()))return
    const values=data.value.split(/\r?\n/)
    const count=values.length*Number(copies.value)
    if(values.some(v=>!v.trim())||count>100)throw Error("Use 1–100 labels with no blank rows.")
    const [w,h,s,m,g]=[width,height,size,margin,gap].map(i=>Number(i.value))
    const brand=logo.files[0]?await picture(logo.files[0],480):null
    const header=brand?11:0
    const cell=s+4, row=header+cell+(caption.value||serial.selectedIndex?8:0)
    const availableCols=Math.floor((w-2*m+g)/(cell+g)),availableRows=Math.floor((h-2*m+g)/(row+g))
    const cols=Number(maxCols.value)||availableCols,rows=Number(maxRows.value)||availableRows
    if(cols>availableCols||rows>availableRows)throw Error("The selected rows and columns do not fit.")
    const per=cols*rows
    if(cols<1||rows<1)throw Error("Reduce QR size or margins to fit this page.")
    const pages=Math.ceil(count/per)
    const scale=Math.min(12,Math.sqrt(32000000/(w*h*pages)))
    if(scale<4)throw Error("Use fewer sheets per batch for print quality.")
    const sheets=[]
    let code,ctx
    for(let i=0;i<count;i++){
        const index=Math.floor(i/Number(copies.value))
        if(i%Number(copies.value)===0)code=await qr(values[index],Math.min(1400,Math.max(512,Math.ceil(s*scale))))
        if(id!==version)return
        if(i%per===0){
            const page=canvas(Math.round(w*scale),Math.round(h*scale))
            sheets.push(page)
            ctx=page.getContext("2d")
            ctx.scale(scale,scale)
            ctx.lineWidth=.2;ctx.fillStyle="black";ctx.font="3.5px sans-serif";ctx.textAlign="center"
        }
        const x=m+i%per%cols*(cell+g),y=m+Math.floor(i%per/cols)*(row+g)
        if(border.selectedIndex){
            if(border.selectedIndex===2)ctx.setLineDash([1,1])
            ctx.strokeRect(x,y,cell,row)
        }
        if(brand){
            const fit=Math.min(s/brand.width,9/brand.height)
            ctx.drawImage(brand,x+(cell-brand.width*fit)/2,y+1,brand.width*fit,brand.height*fit)
        }
        ctx.drawImage(code,x+2,y+2+header,s,s)
        const label=(serial.selectedIndex?String(i+1)+" · ":"")+caption.value
        if(label)ctx.fillText(label,x+cell/2,y+header+cell+4,cell-2)
        const pixels=ctx.getImageData(Math.round((x+2)*scale),Math.round((y+2+header)*scale),Math.round(s*scale),Math.round(s*scale))
        if(jsQR(pixels.data,pixels.width,pixels.height)?.data!==values[index])throw Error("Label "+(i+1)+" failed verification. Increase QR size.")
        await new Promise(r=>setTimeout(r,0))
    }
    if(id!==version)return
    out.append(node("p",count+" verified · "+counted(cols,"column")+" × "+counted(rows,"row")+" per sheet · "+counted(pages,"page")))
    const actions=box(out,"actions")
    async function pdf(print){
        const popup=print?window.open("","_blank"):null
        if(print&&!popup)throw Error("Allow the print window or download the PDF.")
        if(popup)popup.opener=null
        const {jsPDF}=await toolLibrary("jspdf")
        const doc=new jsPDF({unit:"mm",format:[w,h],orientation:w>h?"landscape":"portrait",compress:true})
        sheets.forEach((page,i)=>{
            if(i)doc.addPage()
            doc.addImage(page,"PNG",0,0,w,h)
        })
        if(print){
            doc.autoPrint()
            const url=URL.createObjectURL(doc.output("blob"))
            popup.location.replace(url)
            setTimeout(()=>URL.revokeObjectURL(url),120000)
        }
        else save("labels.pdf",doc.output("blob"))
    }
    button(actions,"PDF",()=>pdf(false),"download",true)
    button(actions,"Print PDF",()=>pdf(true),"print")
    sheets.forEach((page,i)=>{
        out.append(page)
        button(out,"PNG · page "+(i+1),async()=>save("labels-"+(i+1)+".png",await blob(page)),"download")
    })
}
button(panel,"Preview and verify",render,"check",true)
