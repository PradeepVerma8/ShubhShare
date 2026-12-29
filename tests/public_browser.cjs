// No external requests, production cookies, real email or real files.
process.env.TEST_PUBLIC_PAGES = "1"
require("./transfer_browser.cjs")(async ({openPage, send, evaluate, assert, sleep, size, key, shot, errors, navigate}) => {
    const wait = async (condition, label) => {
        for (let i=0; i<120; i++) {
            if (await evaluate(condition)) return
            await sleep(100)
        }
        throw Error("Timeout " + label + " " + JSON.stringify(errors))
    }
    const set = (id,value) => evaluate((id,value)=>{
        const input = document.getElementById(id)
        input.value = value
        input.dispatchEvent(new Event(input.tagName === "SELECT" ? "change" : "input", {bubbles:true}))
    },id,value)
    const click = id => evaluate(id=>document.getElementById(id).click(),id)
    const issues=[]
    async function layout(path) {
        for (const width of [320,360,375,390,412,430,768,1024,1366,1440,1920]) {
            await size(width)
            const check=await evaluate(()=>{
                const bad=[]
                for(const mode of ["light","dark"]) {
                    window.setQuickShareTheme(mode)
                    if(document.documentElement.dataset.theme!==mode) bad.push("theme")
                    if(document.documentElement.scrollWidth>innerWidth+1) {
                        bad.push([mode,document.documentElement.scrollWidth,[...document.querySelectorAll("main *,header *,footer *")]
                            .filter(el=>el.getBoundingClientRect().right>innerWidth+1).slice(0,4).map(el=>el.id||el.className||el.tagName)])
                    }
                    const nav=[...document.querySelectorAll("#qs-nav a,.qs-nav-end > *, .qs-footer a")]
                        .map(el=>el.getBoundingClientRect()).filter(r=>r.width>0 && r.height>0)
                    if(nav.some((a,i)=>nav.slice(i+1).some(b=>a.x<b.right-1&&a.right>b.x+1&&a.y<b.bottom-1&&a.bottom>b.y+1)))bad.push("overlap")
                }
                return bad
            })
            if(check.length) issues.push([path,width,check])
            if(process.env.TEST_SHOTS && [390,1366].includes(width) && ["/","/guides","/contact"].includes(path))
                await shot((path.slice(1)||"home")+width)
        }
    }
    const inputImage = async id => evaluate(async id=>{
        const canvas=document.createElement("canvas")
        canvas.width=480;canvas.height=640
        const ctx=canvas.getContext("2d")
        ctx.fillStyle="#fff";ctx.fillRect(0,0,480,640)
        ctx.fillStyle="#5135a1";ctx.fillRect(140,140,160,180)
        ctx.font="25px sans-serif";ctx.fillText("Synthetic example",110,440)
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"))
        const dt=new DataTransfer()
        dt.items.add(new File([blob],"sample.png",{type:"image/png"}))
        const el=document.getElementById(id)
        el.files=dt.files
        el.dispatchEvent(new Event("change",{bubbles:true}))
    },id)

    for(const path of ["/","/about","/contact","/privacy-policy","/terms","/disclaimer","/cookies",
        "/security-policy","/copyright","/report-abuse","/data-deletion","/guides","/guides/transfer-phone-to-laptop",
        "/guides/report-private-sharing","/all-tools","/help","/quickevent/admin/login","/send","/receive","/scanner","/qr-generator","/converter","/passport","/quickevent"]) {
        await openPage(path)
        await layout(path)
        assert(await evaluate(() => !document.querySelector(
            ".adsbygoogle, script[src*=googletagmanager], script[src*=googlesyndication]")), path)
        if (["/contact","/report-abuse","/data-deletion","/copyright"].includes(path)) {
            await size(360)
            const valid = await evaluate(() => {
                const f=document.querySelector(".ticket-form")
                f.elements.name.value="Sample Tester"
                f.elements.email.value="sample@example.org"
                f.elements.subject.value="Synthetic request"
                if (location.pathname==="/report-abuse") {
                    f.elements.category.value="Technical Support"
                    f.elements.category.dispatchEvent(new Event("change"))
                    if(!f.elements.incident.disabled) return false
                }
                f.elements.category.selectedIndex=f.elements.category.options.length-1
                f.elements.category.dispatchEvent(new Event("change"))
                f.elements.message.value="Testing this request in the isolated local environment."
                if(f.elements.incident) {
                    f.elements.incident.value="2026-01-01"
                    f.elements.incident_time.value="10:20"
                    f.elements.zone.value="Kolkata"
                }
                return f.checkValidity()
            })
            assert(valid,path)
            await navigate(()=>evaluate("document.querySelector('.ticket-form').requestSubmit()"))
            assert(await evaluate("/SS-[A-F0-9]{16}/.test(document.querySelector('.ticket-receipt')?.textContent)"),path)
        }
        if(path==="/") {
            await size(390)
            assert(await evaluate("getComputedStyle(qsBackTop).visibility === 'hidden'"))
            await evaluate("scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})")
            await wait("getComputedStyle(qsBackTop).opacity === '1'", "mobile back to top")
            assert(await evaluate(() => {
                const button = document.getElementById("qsBackTop")
                const rect = button.getBoundingClientRect()
                const trigger = document.querySelector(".footer-policies")
                const dock = document.querySelector(".mobile-dock").getBoundingClientRect()
                return trigger.offsetHeight >= 44 && trigger.getBoundingClientRect().bottom <= rect.top + 1 &&
                    document.documentElement.clientWidth - rect.right <= 24 &&
                    dock.top >= rect.bottom && dock.top - rect.bottom <= 24 &&
                    button.contains(document.elementFromPoint(rect.x+22,rect.y+22)) &&
                    button.querySelector("svg") && button.getAttribute("aria-label") === "Back to top"
            }), "Mobile footer links and back-to-top position")
            await evaluate("document.querySelector('.footer-policies').click()")
            assert(await evaluate(() => {
                const legal=document.querySelector("#policy-sheet[open] nav")
                const link=legal?.querySelector('a[href="/security-policy"]')
                return link?.innerText==="Security Policy" && link.offsetHeight>0 &&
                    [...legal.querySelectorAll("a")].every(a=>a.offsetWidth && a.pathname.startsWith("/"))
            }), "Mobile legal links must be visible in the policy dialog")
            await key("Escape")
            await wait("!document.querySelector('#policy-sheet').open","close legal links")
            await click("qs-menu")
            assert(await evaluate("document.getElementById('qs-nav').classList.contains('is-open')"))
            await wait("getComputedStyle(qsBackTop).visibility === 'hidden'", "hide arrow while menu is open")
            assert(await evaluate("document.getElementById('qs-menu').getBoundingClientRect().top >= 0"))
            await key("Escape")
            assert(await evaluate("document.getElementById('qs-menu').getAttribute('aria-expanded')==='false'"))
            await wait("getComputedStyle(qsBackTop).opacity === '1'", "show arrow after closing menu")
            await click("qsBackTop")
            await wait("scrollY === 0 && getComputedStyle(qsBackTop).visibility === 'hidden'", "return to top")
            const fails=await evaluate(()=>{
                const search=document.getElementById("qs-query")
                const keywords="send,receive,transfer,share,upload,download,file sharing,mobile transfer,laptop transfer,scanner,scan,document,OCR,extract text,camera,image scanner,document PDF,QR,QR code,UPI,payment,WhatsApp,WiFi,email,URL,location,contact,SMS,QR scanner,JPG,JPEG,PNG,WebP,PDF,compress,resize,image converter,JPG to PDF,PDF to image,passport,photo,passport size,background remover,photo editor,exam photo,print sheet,wedding,event,gallery,album,photos,Google Drive,guest,invitation,photography,recieve,  uPi  ,U P I,whats  app,merge pdf,split PDF,compress pdf,scaner,passp".split(",")
                return keywords.filter(query=>{
                    search.value=query
                    search.dispatchEvent(new Event("input"))
                    const results=document.querySelectorAll(".qs-item:not([hidden])")
                    return !results.length || parseInt(document.querySelector("#qs-feedback").textContent)!==results.length ||
                        (["upi","payment"].includes(query.toLowerCase().trim()) && !results[0].href.endsWith("/upi-qr-code-generator"))
                })
            })
            assert.deepEqual(fails,[])
            await set("qs-query","nothinglikethis")
            assert(await evaluate("!document.getElementById('qs-no-results').hidden"))
            await set("qs-query","pdf")
            await wait("!document.getElementById('qs-no-results').hidden===false","home search")
            await click("qs-clear")
        } else if(path==="/contact") {
            await evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>window.saved=value}});document.querySelector('[data-copy-email]').click()")
            await wait("window.saved==='inbox@local.invalid'","copy support")
        } else if(path==="/cookies") {
            await evaluate("localStorage.setItem('qs-analytics-consent','yes')")
            await evaluate("const form=document.getElementById('privacy-controls');form.elements.recent.checked=true;form.requestSubmit()")
            assert(await evaluate("localStorage.getItem('qs-recent-consent')==='yes'"))
            assert(await evaluate("localStorage.getItem('qs-analytics-consent')==='yes'"))
            await click("decline-optional")
            assert(await evaluate("localStorage.getItem('qs-recent-consent')==='no'"))
            assert(await evaluate("['analytics','block-ads','block-personalization'].map(k=>localStorage.getItem('qs-'+k+'-consent')).join()==='no,yes,yes'"))
        } else if(path==="/guides") {
            await set("guide-search","50 kb")
            assert(await evaluate("document.querySelectorAll('.guide-grid article:not([hidden])').length===1"))
            await set("guide-category","guides-1")
            assert(await evaluate("document.querySelector('#guide-count').textContent.includes('No matches')"))
            await click("guide-reset")
            assert(await evaluate("document.querySelectorAll('.guide-grid article:not([hidden])').length>=30 && !document.querySelector('.guide-grid article[hidden]')"))
        } else if(path==="/scanner") {
            assert(await evaluate("!window.Tesseract && !document.querySelector('script[src*=tesseract]')"))
            await inputImage("galleryInput")
            await wait("!document.getElementById('generatePdfBtn').disabled","scan import")
            await click("generatePdfBtn")
            await wait("document.getElementById('downloadPdfBtn').href.startsWith('blob:')","PDF preview")
        } else if(path==="/qr-generator") {
            await set("websiteUrl","https://example.org/test")
            await click("generateBtn")
            await wait("!!document.querySelector('#qrPreview canvas, #qrPreview svg') && !document.getElementById('testQrBtn').disabled","QR generation")
            await click("testQrBtn")
            await wait("document.querySelector('#testResult').textContent.includes('passed')","decode QR")
            await set("websiteUrl","")
            const empty = "!document.querySelector('#qrPreview canvas,#qrPreview svg') && document.getElementById('qrStatus').hidden && !document.getElementById('testResult').textContent && !document.querySelector('[data-export]:enabled,#testQrBtn:enabled,#copyPayload:enabled,#copyQrImage:enabled,#sendQuickShare:enabled')"
            assert(await evaluate(empty))
            await set("websiteUrl","https://example.org/second")
            await click("generateBtn")
            assert(await evaluate("!document.getElementById('testResult').textContent"))
            // Inspect invalidation in the same event loop turn, before a valid
            // live preview can regenerate while Chrome waits for the next CDP call.
            assert(await evaluate("document.getElementById('testQrBtn').click(); document.getElementById('foregroundPicker').dispatchEvent(new Event('input')); "+empty))
            await sleep(500)
            assert(await evaluate("!document.getElementById('testResult').textContent"))
            await set("websiteUrl","javascript:alert(1)")
            await click("generateBtn")
            assert(await evaluate(empty))
            await evaluate("document.querySelector('[data-type=upi]').click()")
            await set("upiId","person@@test")
            await set("upiName","Example Person")
            await click("generateBtn")
            assert(await evaluate(empty))
            await set("upiId","person@test")
            await click("generateBtn")
            await click("testQrBtn")
            await wait("document.querySelector('#testResult').textContent.includes('passed')","decode UPI")
            await set("upiId","")
            await sleep(300)
            assert(await evaluate(empty))
        } else if(path==="/converter") {
            await inputImage("fileInput")
            await wait("!document.getElementById('convertNow').disabled","converter import")
            await click("convertNow")
            await wait("!document.getElementById('downloadOutput').disabled","conversion")
        } else if(path==="/passport") {
            await size(375)
            await evaluate(()=>{
                const CropperBase = window.Cropper
                window.Cropper = class extends CropperBase {
                    constructor(image, options) {
                        const ready = options.ready
                        super(image, {...options, ready() {
                            window.cropReadyForTest = () => ready.call(image)
                        }})
                    }
                }
            })
            await inputImage("passportInput")
            await wait("typeof window.cropReadyForTest==='function'","crop ready event")
            assert(await evaluate("document.getElementById('createPassportPhoto').disabled"))
            await evaluate("window.cropReadyForTest()")
            await wait("!document.getElementById('createPassportPhoto').disabled","portrait import")
            await wait("!document.getElementById('mobileGenerate').disabled && document.querySelector('#mobilePhotoPreview #originalPreview').naturalWidth>0","phone action")
            await click("mobileGenerate")
            await wait("!document.getElementById('downloadPassportPdf').disabled","passport PDF")
            await wait("!document.getElementById('mobileDownload').disabled","phone download")
            await click("mobilePreview")
            assert(await evaluate("document.activeElement.id==='mobilePhotoPreview'"))
            await layout("passport-output")
        }
        console.log("Checked",path)
    }
    assert.deepEqual(issues,[])
    console.log("Public navigation, privacy, guide filtering, synthetic exports, both themes and layouts passed")
})
