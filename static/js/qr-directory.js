(() => {
    const root = document.querySelector('#qrTools')
    const read = key => {
        try { const a = JSON.parse(localStorage.getItem('qr.'+key)); return Array.isArray(a) ? a : [] } catch { return [] }
    }
    const save = (key,list) => { try { localStorage.setItem('qr.'+key,JSON.stringify(list)) } catch {} }
    const favorites = new Set(read('favorites'))
    const tiles = [...root.querySelectorAll('[data-key]')]
    const filter = root.querySelector('input'), group = root.querySelector('select')
    function recent(key) {
        save('recent',[key,...read('recent').filter(k=>k!==key)].slice(0,8))
    }
    function render() {
        const prior = read('recent')
        for(const tile of tiles) {
            const {key,group:category} = tile.dataset
            const fav = favorites.has(key)
            tile.querySelector('button').setAttribute('aria-pressed',String(fav))
            tile.hidden = !(group.value === 'All' || group.value === category ||
                group.value === 'Recent' && prior.includes(key) || group.value === 'Favorites' && fav) ||
                !tile.dataset.search.includes(filter.value.trim().toLowerCase())
            tile.style.order = group.value === 'Recent' ? prior.indexOf(key) : 0
        }
        root.querySelector('p').hidden = tiles.some(t=>!t.hidden)
    }
    for(const tile of tiles) {
        const key = tile.dataset.key
        tile.dataset.search = (tile.textContent+' '+tile.querySelector('strong').dataset.hi+' '+key).toLowerCase()
        tile.querySelector('a').onclick = ()=>recent(key)
        tile.querySelector('button').onclick = ()=>{
            if(favorites.has(key)) favorites.delete(key)
            else favorites.add(key)
            save('favorites',[...favorites]); render()
        }
    }
    document.querySelectorAll('.qr-type-card,.quickqr-tab').forEach(el=>el.addEventListener('click',()=>{
        recent(el.dataset.type ? 'qr-'+el.dataset.type : ({generate:'qr',bulk:'bulk-qr',scan:'qr-scan'})[el.dataset.tab])
        render()
    }))
    function language(hi) {
        if (window.qsTranslate) window.qsTranslate(hi)
        else root.querySelectorAll('[data-hi]').forEach(el=>{
            el.dataset.en ??= el.textContent
            el.textContent = hi ? el.dataset.hi : el.dataset.en
        })
        root.lang = hi ? 'hi' : 'en'
    }
    language(read('language')[0] === 'hi' || document.documentElement.lang === 'hi')
    root.querySelector('#qrLang').onclick = ()=>{language(root.lang!=='hi');save('language',[root.lang])}
    filter.oninput = group.onchange = render
    root.ontoggle = render
    if(location.hash==='#qrTools') root.open=true
    render()
})()
