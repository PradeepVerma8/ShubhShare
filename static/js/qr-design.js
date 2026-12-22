(() => {
    const el = id => document.getElementById(id)
    const fields = "foregroundPicker backgroundPicker dotStyle cornerStyle cornerDotStyle gradientType gradientStart gradientEnd qrMargin errorCorrection resolution logoMargin logoSize".split(" ")
    const templates = ["Minimal","Business","Modern","Restaurant","Wedding","Payment","Social Media","Wi-Fi","Technology","Print Friendly"]
    const colors = ["111827","153465","5033a0","753208","8c2352","004433","682499","125480","153a56","000000"]
    const preset = el("designPreset")
    const styles = ()=>Object.fromEntries(fields.map(id=>[id,el(id).value]))
    function apply(values) {
        for (const id of fields) {
            const input = el(id)
            if(typeof values[id] !== 'string') continue
            const old = input.value
            input.value = values[id]
            if(!input.value || !input.validity.valid) input.value = old
            input.dispatchEvent(new Event("input",{bubbles:true}))
            input.dispatchEvent(new Event("change",{bubbles:true}))
        }
    }
    templates.forEach((name,i)=>preset.add(new Option(name,String(i))))
    preset.onchange=()=>{
        if(!preset.value)return
        const i=Number(preset.value)
        apply({foregroundPicker:"#"+colors[i],backgroundPicker:"#ffffff",gradientType:"solid",
            dotStyle:["square","rounded","dots"][i%3],cornerStyle:i%2?"square":"extra-rounded",
            cornerDotStyle:"square",qrMargin:"32",errorCorrection:"H"})
    }
    el("resetSettings").addEventListener("click",()=>preset.value="")
    el("saveDesign").onclick=()=>{
        try {localStorage.setItem("qr.style",JSON.stringify(styles()));el("presetStatus").value="Style saved on this device."}
        catch {el("presetStatus").value="Local storage is unavailable."}
    }
    el("loadDesign").onclick=()=>{
        try {apply(JSON.parse(localStorage.getItem("qr.style")));preset.value="";el("presetStatus").value="Style restored."}
        catch {el("presetStatus").value="Save a style first."}
    }
    function save(name,text,type){
        const a=document.createElement("a")
        a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    }
    el("exportDesign").onclick=()=>save("style.json",JSON.stringify(styles(),null,2),"application/json")
    el("sampleBatch").onclick=()=>save("labels.csv","Item 001\r\nItem 002\r\n","text/csv")
    el("checkBatch").onclick=()=>{
        const seen=new Set()
        const rows=el("bulkInput").value.split(/\r?\n/).slice(0,100).map((line,i)=>{
            const value=line.trim()
            const status=!value?"Empty":seen.has(value)?"Duplicate":value.length>7089?"Too long":"Unique"
            seen.add(value)
            return [i+1,status]
        })
        el("batchReport").value=rows.map(row=>row.join(" · ")).join("\n")
        save("rows.csv","Row,Status\r\n"+rows.map(row=>row.join(",")).join("\r\n"),"text/csv")
    }
})()
