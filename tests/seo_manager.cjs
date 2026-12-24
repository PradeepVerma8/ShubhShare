process.env.TEST_SEO_ADMIN="1"
require("./transfer_browser.cjs")(async({openPage,navigate,evaluate,size,assert,sleep,shot})=>{
    await openPage("/quickevent/admin/login")
    await navigate(()=>evaluate("document.querySelector('[name=username]').value='admin';document.querySelector('[name=password]').value='fixture-only-admin';document.querySelector('form').requestSubmit()"))
    await navigate(()=>evaluate("document.querySelector('a[href*=\u0022admin/seo\u0022]').click()"))
    const wait=async expression=>{
        for(let i=0;i<160;i++){if(await evaluate(expression))return;await sleep(100)}
        throw Error(expression+" "+await evaluate("document.body.innerText.slice(-400)"))
    }
    await wait("!!document.querySelector('#view .panel')")
    await evaluate("document.querySelector('[data-action=scan]').click()")
    for(let i=0;i<250;i++){
        if(await evaluate("document.querySelector('#notice').textContent.includes('Scan complete')"))break
        await sleep(500)
    }
    assert(await evaluate("!!document.querySelector('#view progress')"), "Background scan completed")
    for(const width of [360,768,1440]){
        await size(width,920)
        for(const theme of ["light","dark"]){
            await evaluate(theme=>window.setQuickShareTheme(theme),theme)
            for(let i=0;i<16;i++){
                const result=await evaluate(i=>{
                    const select=document.querySelector("#jump")
                    select.value=i;select.dispatchEvent(new Event("change",{bubbles:true}))
                    return [document.documentElement.scrollWidth-innerWidth,document.querySelector("h1").textContent,document.querySelector("#view").children.length]
                },i)
                assert(result[0]<=1 && result[2]>0,width+" "+theme+" "+result)
                if(process.env.TEST_SHOTS && [0,1].includes(i)){await sleep(400);await shot("seo"+i+"-"+width+theme)}
            }
        }
    }
    await evaluate("document.querySelector('[data-section=\"1\"]').click();document.querySelector('[name=title]').value='SEO fixture';document.querySelector('[data-action=save]').click()")
    await wait("document.querySelector('#notice').innerText==='Done.'")
    const section = async number => evaluate(n => document.querySelector('[data-section="'+n+'"]').click(),number)
    const click = async action => evaluate(a => document.querySelector('[data-action="'+a+'"]').click(),action)
    await section(2)
    await evaluate("document.querySelector('[name=focus]').value='Quick files'")
    await click("save")
    await wait("document.querySelector('#notice').textContent==='Done.'")
    assert.equal(await evaluate("document.querySelector('[name=focus]').value"),"Quick files")
    await click("clearKeywords")
    assert.equal(await evaluate("document.querySelector('[name=focus]').value"),"")
    await section(4)
    await click("regenerate")
    await wait("document.querySelector('#notice').textContent==='Done.'")
    assert(await evaluate("document.querySelector('#view pre').textContent.includes('<loc>')"))
    await section(5)
    await evaluate("document.querySelector('[name=url]').value='/send'")
    await click("test")
    await wait("document.querySelector('#notice').textContent==='Blocked'")
    await section(13)
    assert.equal(await evaluate("document.querySelectorAll('#preview img').length"),4)
    await section(15)
    assert(await evaluate("document.querySelectorAll('[data-action=restore]').length>=3"))
    await openPage("/");assert.equal(await evaluate("document.title"),"SEO fixture")
    console.log("Admin login, 16 sections, six viewports/themes and page persistence passed")
})
