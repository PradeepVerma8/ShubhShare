process.env.TEST_PUBLIC_PAGES="1"
require("./transfer_browser.cjs")(async ({openPage,evaluate,send,assert,size,sleep})=>{
    for(const [width,height] of [[320,568],[360,800],[375,812],[390,844],[412,915],[430,932]]){
        await size(width,height)
        await openPage("/")
        await evaluate("document.fonts.ready.then(()=>true)")
        await evaluate(()=>{
            window.hits=[]
            document.addEventListener("click",event=>{
                event.preventDefault()
                event.stopPropagation()
                hits.push(event.target.closest("a")?.getAttribute("href"))
            },true)
        })
        for(const scroll of [false,true]){
            const points=await evaluate(scroll=>{
                const links=[...document.querySelectorAll(".ss-qe-banner-actions a")]
                if(scroll) links[0].scrollIntoView({block:"center",behavior:"instant"})
                const dock=document.querySelector(".mobile-dock").getBoundingClientRect()
                return links.map(a=>{
                    const r=a.getBoundingClientRect()
                    const visible=[r.left+8,r.x+r.width/2,r.right-8].every(x=>
                        [r.top+6,r.y+r.height/2,r.bottom-6].every(y=>a.contains(document.elementFromPoint(x,y))))
                    return {x:r.x+r.width/2,y:r.y+r.height/2,top:r.top,bottom:r.bottom,dock:dock.top,
                        visible,href:a.getAttribute("href")}
                })
            },scroll)
            console.log(width,scroll,points)
            for(const p of points){
                if(!scroll && p.top>=height)continue
                assert(p.visible && p.bottom<=p.dock,JSON.stringify(p))
                const point=await evaluate(href=>{
                    const link=[...document.querySelectorAll(".ss-qe-banner-actions a")].find(a=>a.getAttribute("href")===href)
                    const r=link.getBoundingClientRect()
                    return {x:r.left+r.width/2,y:r.top+r.height/2}
                },p.href)
                await send("Input.dispatchMouseEvent",{type:"mouseMoved",...point})
                for(const type of ["mousePressed","mouseReleased"])
                    await send("Input.dispatchMouseEvent",{type,...point,button:"left",clickCount:1})
                await sleep(250)
                assert.equal(await evaluate("hits.pop()"),p.href)
            }
        }
    }
    await openPage("/")
    const urls=await evaluate("[...document.querySelectorAll('.qs-item')].map(a=>a.href)")
    assert.equal(new Set(urls).size,urls.length)
    await evaluate(()=>{
        const field=document.querySelector("#qs-query")
        field.value="Convert Files"
        field.dispatchEvent(new Event("input",{bubbles:true}))
    })
    await sleep(150)
    assert.equal(await evaluate("document.querySelector('.qs-item:not([hidden])')?.pathname"),"/image-converter")
})
