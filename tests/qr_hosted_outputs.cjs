// The owner and every published record exist only inside this test's loopback fixture.
process.env.TEST_QR_OWNER = "1"
require("./transfer_browser.cjs")(async ({openPage, evaluate, sleep, assert}) => {
    async function wait(condition) {
        for (let i=0; i<120; i++) {
            if (await evaluate(condition)) return
            await sleep(120)
        }
        throw Error(condition+" "+await evaluate("document.body.innerText.slice(0,420)"))
    }
    await openPage("/fixture-qr")
    await wait("document.body.innerText.includes('No matching records')")
    await openPage("/qr/one-time")
    await wait("!!panel.querySelector('textarea')")
    assert.equal(await evaluate(() => {
        const buttons = [...panel.querySelectorAll("button")].filter(b=>b.textContent.trim()==="Preview")
        if(buttons.length!==1 || /About and services|Add action/.test(panel.innerText))return false
        panel.querySelector("textarea").value="fixture secret"
        panel.querySelectorAll("input[type=number]")[1].value="2"
        buttons[0].click()
        return true
    }), true)
    await wait("results.innerText.includes('Limited-use QR')")
    assert.equal(await evaluate("results.innerText.includes('fixture secret')"), false)
    for (const mode of ["multi-action","digital-card","smart-event"]) {
        await openPage("/qr/"+mode)
        await wait("!busy.hidden === false && panel.querySelector('input')")
        await evaluate(mode => {
            panel.querySelector("input").value = "Fixture "+mode
            if (mode === "multi-action") {
                const fields=panel.querySelectorAll("article input")
                fields[0].value="Sample action"
                fields[1].value="https://example.org/"
            } else if (mode === "smart-event") {
                panel.querySelectorAll("[type=datetime-local]").forEach((el,i)=>el.value="2035-02-01T0"+i+":00")
                panel.querySelectorAll("textarea").forEach(el=>el.value="Sample activity")
            } else panel.querySelector("textarea").value="Sample profile"
            Array.from(panel.querySelectorAll("button")).find(b=>b.textContent.trim()==="Publish QR").click()
        },mode)
        await wait("results.querySelector('canvas')")
        const url = await evaluate("results.querySelector('a').href")
        assert.equal(await evaluate(url=>new URL(url).origin===location.origin,url),true)
        await openPage(url)
        await wait("panel.innerText.includes('Sample')")
        console.log(mode,"published and reopened")
    }
    await openPage("/qr/analytics")
    await wait("results.innerText.includes('3 recorded visits')")
    await evaluate("panel.querySelectorAll('input[type=date]').forEach(el=>el.value='2020-01-01');panel.querySelector('button').click()")
    await wait("results.innerText.includes('0 recorded visits')")
    console.log("Three visits and empty date range verified")
})
