process.env.TEST_EVENT_GALLERY = "1"
require("./transfer_browser.cjs")(async ({openPage, size, evaluate, sleep, shot, assert}) => {
    await openPage("/fixture-organizer")
    await evaluate("location.hash='my-events'")
    for(let i=0;i<60 && !await evaluate("!!document.querySelector('[data-do=create]')");i++) await sleep(100)
    assert(await evaluate(() => {
        const click = key => document.querySelector('[data-do='+key+']').click()
        click('edit')
        const f = document.querySelector('#newEventForm')
        if (!f.elements.name.value) return false
        f.elements.location.value = "Previous venue"
        f.elements.guest_download.checked = true
        document.querySelector('#eventDialog').close()
        click('create')
        return !f.elements.name.value && !f.elements.location.value && !f.elements.guest_download.checked &&
            !f.elements.ai_search.checked && !f.elements.default_albums.checked && !f.elements.name.readOnly
    }))
    await evaluate("eventDialog.close();document.querySelector('[data-do=delete-event]').click()")
    assert(await evaluate("actionDialog.open && !actionForm.elements.trash_drive.checked && !actionForm.elements.trash_drive.disabled"))
    for(const w of [1366,820,390]){
        await size(w)
        for(const t of ['light','dark']){
            await evaluate(theme=>document.documentElement.dataset.theme=theme,t)
            await sleep(700)
            assert(await evaluate("actionDialog.scrollWidth<=actionDialog.clientWidth+1"))
            if(process.env.TEST_SHOTS) await shot("deleteqe"+w+t)
        }
    }
    await evaluate("actionForm.elements.trash_drive.click();actionDialog.close();document.querySelector('[data-do=delete-event]').click()")
    assert(await evaluate("!actionForm.elements.trash_drive.checked"))
    console.log("Fresh event form and explicit Drive consent passed")
})
