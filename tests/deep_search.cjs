const fs = require("node:fs")
const expected = {
    "image-compressor":"Photo size reducer|image size reducer|compress photo|photo compressor|reduce image size|reduce photo size|image chota karo|photo ko chota karo|photo ka size kam karo|photo kb kam karo|50kb photo|100kb image|फोटो का साइज कम करें|comprss photo|COMPRES   IMAGE",
    "remove-image-background":"Remove bg|bg remover|remove background|transparent background|photo background remove|background hatao|photo ka background hatao|बैकग्राउंड हटाएं|remove backround",
    "image-resizer":"resize photo|change dimensions|change resolution|resize pixels|photo width height|photo dimension change",
    "pdf-compress":"pdf compressor|compress pdf|reduce pdf size|pdf size kam karo|pdf kb reducer|pdf chota karo",
    scan:"scan document|pdf scanner|document scanner|OCR|Hindi OCR|image to text|extract text|photo se text|camera scanner",
    "qr-scan":"Scan QR|qr reader|qr decode|read qr image|qr screenshot scanner",
    "image-to-pdf":"images to pdf|photo to pdf|photo se pdf|multiple photos to pdf",
    "pdf-to-image":"pdf to photo|extract pdf pages as images",
    jpg_to_pdf:"jpeg to pdf|jpg to pdf",png_to_pdf:"png to pdf",
    pdf_to_jpg:"pdf to jpg",pdf_to_png:"pdf to png"
}
require("./transfer_browser.cjs")(async ({openPage,evaluate,assert})=>{
    await openPage("/")
    const rows=await evaluate(expected=>{
        const cards=[...document.querySelectorAll(".qs-item")]
        const cases=new Map(cards.map(c=>[c.dataset.name,c.dataset.key]))
        for(const [id,list] of Object.entries(expected))for(const q of list.split("|"))cases.set(q,id)
        const input=document.querySelector("#qs-query")
        const rows=[]
        for(const [query,target] of cases){
            input.value=query
            input.dispatchEvent(new Event("input"))
            const visible=[...document.querySelectorAll(".qs-item:not([hidden])")].map(c=>c.dataset.key)
            rows.push([query,target,visible[0]||"",visible.length===new Set(visible).size,visible.join("|")])
        }
        return rows
    },expected)
    const quote=v=>'"'+String(v).replaceAll('"','""')+'"'
    fs.writeFileSync("docs/reports/deep-audit-final-fixes/search-keyword-test-results.csv",
        "query,expected,actual,unique,results\n"+rows.map(r=>r.map(quote).join(",")).join("\n"))
    console.log(rows.length)
    assert(rows.length>=100)
    assert.deepEqual(rows.filter(([,expected,actual,unique])=>expected!==actual||!unique),[])
})
