const $ = selector => document.querySelector(selector)
// One public API budget per IP. Share short-lived results within the tab.
const repoStats = (() => {
  const prefix = 'openshelf:stats:'
  const freshFor = 90000
  let pauseUntil = 0
  function cached(repo) {
    try {
      const value = JSON.parse(sessionStorage.getItem(prefix+repo))
      if (value && Number.isSafeInteger(value.stars) && Date.now()-value.at>=0 &&
          Date.now()-value.at<freshFor) return value
    } catch {}
  }
  function resumeTime() {
    try { return Math.max(pauseUntil, Number(localStorage.getItem(prefix+'resume'))||0) }
    catch { return pauseUntil }
  }
  async function check(repo) {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return
    const saved = cached(repo)
    if (saved) return saved
    if (resumeTime()>Date.now() || !navigator.onLine) return
    const res = await fetch('https://api.github.com/repos/'+repo,{
      referrerPolicy:'no-referrer',credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(9000)
    })
    const remaining = res.headers.get('x-ratelimit-remaining')
    if (res.status===403 || res.status===429 || (remaining!==null && Number(remaining)<=3)) {
      const reset = Number(res.headers.get('x-ratelimit-reset'))*1000 || 0
      const delay = Number(res.headers.get('retry-after'))*1000 || 0
      pauseUntil = Math.max(reset+1000,Date.now()+Math.max(delay,90000))
      try { localStorage.setItem(prefix+'resume',String(pauseUntil)) } catch {}
    }
    if (!res.ok) return
    const data = await res.json()
    if (!Number.isSafeInteger(data.stargazers_count) || data.stargazers_count<0) return
    const value = {at:Date.now(),stars:data.stargazers_count,forks:data.forks_count,
      issues:data.open_issues_count,pushed:data.pushed_at}
    try { sessionStorage.setItem(prefix+repo,JSON.stringify(value)) } catch {}
    return value
  }
  return {check,cached,resumeTime,freshFor}
})()

function watchStats(panel) {
  const list = panel.previousElementSibling
  const status = panel.querySelector('span')
  const button = panel.querySelector('button')
  let checked = 0, next = 0, busy = false, failed = false, timer
  function update(label,text) {
    if (!text) return
    let term = [...list.querySelectorAll('dt')].find(el=>el.textContent===label)
    if (!term) {
      const row = document.createElement('div')
      term = document.createElement('dt')
      term.textContent=label
      row.append(term,document.createElement('dd'))
      list.append(row)
    }
    term.nextElementSibling.textContent=text
  }
  function paint() {
    const now = Date.now()
    const paused = repoStats.resumeTime()>now
    const age = checked ? 'Checked '+Math.floor((now-checked)/1000)+'s ago' : 'Saved counts'
    status.textContent = busy ? 'Checking…' : age+(paused?' · Rate limited':failed?' · Refresh unavailable':'')
    button.hidden = !failed || paused
    button.disabled = busy
  }
  async function tick() {
    if (document.hidden || busy) return
    if (Date.now()<next || repoStats.resumeTime()>Date.now()) return paint()
    busy=true
    paint()
    try {
      const data=await repoStats.check(panel.dataset.repo)
      if (!data) throw Error('Unavailable')
      for (const [label,value] of [['Stars',data.stars],['Forks',data.forks],['Issues + PRs',data.issues]]) {
        if (Number.isSafeInteger(value) && value>=0) update(label,value.toLocaleString('en'))
      }
      if (typeof data.pushed==='string' && /^\d{4}-\d\d-\d\dT/.test(data.pushed)) update('Last push',data.pushed.slice(0,10))
      checked=data.at
      next=checked+repoStats.freshFor
      failed=false
    } catch {
      failed=true
      next=Date.now()+repoStats.freshFor
    } finally {busy=false;paint()}
  }
  function resume() {
    clearInterval(timer)
    if (document.hidden) return
    tick()
    timer=setInterval(tick,1000)
  }
  button.onclick=()=>{next=0;tick()}
  document.addEventListener('visibilitychange',resume)
  window.addEventListener('online',()=>{next=0;tick()})
  window.addEventListener('pagehide',()=>clearInterval(timer))
  window.addEventListener('pageshow',resume)
  panel.hidden=false
  resume()
}
if ($('.repoCheck') && location.protocol!=='file:') watchStats($('.repoCheck'))

if ($('#grid')) setupDirectory()

function setupDirectory() {
  const cards = [...document.querySelectorAll('article')]
  const search = $('input[type=search]')
  const clearBtn = $('#clearInput')
  const pills = [...document.querySelectorAll('.catPill')]
  const sortPills = [...document.querySelectorAll('.sortPill')]
  const quickPills = [...document.querySelectorAll('.quickPill')]
  let activeCat = ''
  let activeSort = 'az'
  let activeQuick = ''

  function show() {
    const rawQuery = search.value.trim().toLowerCase()
    const words = rawQuery ? rawQuery.split(/\s+/) : []
    if (clearBtn) clearBtn.hidden = !search.value.length
    const sorted = [...cards]
    if (activeSort === 'stars') sorted.sort((a,b)=>Number(b.dataset.stars)-Number(a.dataset.stars))
    if (['az','za'].includes(activeSort)) sorted.sort((a,b)=>
      a.dataset.name.localeCompare(b.dataset.name,'en')*(activeSort === 'az'?1:-1))
    let count = 0
    for (const card of sorted) {
      const searchable = (card.dataset.search || '') + ' ' + card.textContent.toLowerCase()
      const matchesQuick = !activeQuick ||
        (activeQuick === 'direct' && card.dataset.direct === '1')
      card.hidden = (activeCat && activeCat !== card.dataset.category) ||
        !matchesQuick ||
        !words.every(word => searchable.includes(word))
      if (!card.hidden) count++
    }
    const link = $('#trendLink')
    if (link) {
      const url = new URL(link.href)
      if (activeCat) url.searchParams.set('category',activeCat)
      else url.searchParams.delete('category')
      link.href=url.href
    }
    $('#grid').append(...sorted)
    $('#count').textContent = count+(count===1?' app':' apps')
    $('#empty').hidden = count !== 0
  }
  function syncPills() {
    pills.forEach(p => p.setAttribute('aria-pressed', String(p.dataset.cat === activeCat)))
    sortPills.forEach(p => p.setAttribute('aria-pressed', String(p.dataset.sort === activeSort)))
    quickPills.forEach(p => p.setAttribute('aria-pressed', String(p.dataset.quick === activeQuick)))
  }
  function syncHash() {
    const params = new URLSearchParams()
    if (search.value.trim()) params.set('q', search.value.trim())
    if (activeCat) params.set('c', activeCat)
    if (activeQuick) params.set('f', activeQuick)
    if (activeSort !== 'az') params.set('s', activeSort)
    const qs = params.toString()
    const target = qs ? '#' + qs : location.pathname + location.search
    if (location.protocol !== 'file:') history.replaceState(null,'',target)
  }
  if (location.hash.length > 1) {
    const params = new URLSearchParams(location.hash.slice(1))
    if (params.get('q')) search.value = params.get('q')
    const cat = params.get('c')
    if (cat && pills.some(p => p.dataset.cat === cat)) activeCat = cat
    const quick = params.get('f')
    if (quick && quickPills.some(p => p.dataset.quick === quick)) activeQuick = quick
    const sort = params.get('s')
    if (sort && sortPills.some(p => p.dataset.sort === sort)) activeSort = sort
  }
  syncPills()
  let ignoreNextSlash = false
  search.addEventListener('beforeinput', e => {
    if (ignoreNextSlash && e.data === '/') {
      e.preventDefault()
      ignoreNextSlash = false
    }
  })
  search.oninput = () => {
    if (ignoreNextSlash && search.value.startsWith('/')) {
      search.value = search.value.slice(1)
      ignoreNextSlash = false
    }
    show()
    syncHash()
  }
  search.addEventListener('keydown', e => {
    if (e.key === 'Escape' && search.value) {
      search.value = ''
      show()
      syncHash()
    }
  })
  if (clearBtn) {
    clearBtn.onclick = () => {
      search.value = ''
      show()
      syncHash()
      search.focus()
    }
  }
  pills.forEach(pill => pill.onclick = () => {
    activeCat = pill.dataset.cat
    syncPills()
    show()
    syncHash()
  })
  sortPills.forEach(pill => pill.onclick = () => {
    activeSort = pill.dataset.sort
    syncPills()
    show()
    syncHash()
  })
  quickPills.forEach(pill => pill.onclick = () => {
    activeQuick = activeQuick === pill.dataset.quick ? '' : pill.dataset.quick
    syncPills()
    show()
    syncHash()
  })
  $('#clear').onclick = () => {
    search.value = ''
    activeCat = ''
    activeQuick = ''
    activeSort = 'az'
    syncPills()
    show()
    syncHash()
    search.focus()
  }
  document.addEventListener('keydown', e => {
    const tag = e.target?.tagName
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !$('dialog[open]') &&
      tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !e.target?.isContentEditable) {
      e.preventDefault()
      ignoreNextSlash = true
      search.focus()
      setTimeout(() => { ignoreNextSlash = false }, 80)
    }
  })
  const repos = cards.filter(card=>card.querySelector('.stars'))
  const pathFor = card=>new URL(card.querySelector('.source').href).pathname.slice(1)
  function applyCount(card,data) {
    const stars=card.querySelector('.stars')
    stars.querySelector('span').textContent = new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(data.stars)
    stars.title = data.stars.toLocaleString('en')+' GitHub stars · '+new Date(data.at).toLocaleString()
    stars.setAttribute('aria-label',stars.title)
    card.dataset.stars = data.stars
  }
  for (const card of repos) {
    const data=repoStats.cached(pathFor(card))
    if (data) applyCount(card,data)
  }
  $('#refresh').onclick = async () => {
    const button = $('#refresh')
    button.disabled = true
    const pending = repos.filter(card=>!card.hidden)
    let updated = 0
    for (const card of pending) {
      if (repoStats.resumeTime()>Date.now() || document.hidden) break
      $('#result').textContent = 'Checking GitHub… '+updated+' of '+pending.length
      try {
        const data=await repoStats.check(pathFor(card))
        if (!data) continue
        applyCount(card,data)
        updated++
      } catch { /* Keep the last known count. */ }
    }
    $('#result').textContent = 'Updated '+updated+' of '+pending.length+' matching repositories.'+
      (repoStats.resumeTime()>Date.now()?' GitHub rate limit reached.':'')+
      (updated<pending.length?' Other counts left unchanged.':'')
    button.disabled = false
    show()
  }
  show()
}

document.querySelectorAll('.aboutTrigger').forEach(b => b.onclick = () => $('#info').showModal())
document.querySelectorAll('.close').forEach(b => b.onclick = () => b.closest('dialog').close())
function openSuggestion() {
  $('#info').close()
  const current = $('.platforms [aria-current]')
  if (current) $('#proposal select').value = current.textContent.trim()
  const selected = $('#find select')
  if (selected) $('#proposal select').value = selected.selectedOptions[0].textContent
  $('#proposal').showModal()
}
document.querySelectorAll('.suggest').forEach(b => b.onclick = openSuggestion)
function checkSuggestionLink() {
  if (location.hash === '#suggest') openSuggestion()
}
window.addEventListener('hashchange',checkSuggestionLink)
window.addEventListener('DOMContentLoaded',checkSuggestionLink)
$('#proposal').addEventListener('close',()=>{
  if (location.hash === '#suggest') history.replaceState(null,'',location.pathname+location.search)
})
$('#proposal form').addEventListener('invalid',e=>{
  const group = e.target.closest('details')
  if (group) group.open = true
},true)
const owner = location.hostname.match(/^([\w-]+)\.github\.io$/i)?.[1]
const project = location.pathname.split('/')[1]
const repo = location.protocol === 'file:' ? '' : location.hostname === 'saivarshithm.dev' && project === 'openshelf'
  ? 'https://github.com/saivarshithm/openshelf'
  : owner && /^[\w.-]+$/.test(project) && project !== 'index.html'
    ? 'https://github.com/' + owner + '/' + project : ''
if (repo) {
  $('.repo').hidden = false
  $('.repo').href = repo
  if ($('.correction')) {
    $('.correction').hidden = false
    $('.correction').href = repo+'/issues/new?'+new URLSearchParams({template:'broken.md',title:'Correction for '+$('h1').textContent+' ('+document.body.dataset.platform+')'})
  }
  $('.report').hidden = false
  $('.report').href = repo+'/issues/new?template=broken.md'
  $('#instructions').textContent = 'No coding needed. Review and submit on GitHub with your account. The issue is public and the draft appears in the URL. Leave out private details.'
  $('#submit').textContent = 'Continue to GitHub ↗'
}
$('#proposal form').onsubmit = e => {
  e.preventDefault()
    const {platform,app,website,source,description,download,license,category,logo} = Object.fromEntries(new FormData(e.target))
  const title = 'Suggest ' + app + ' for '+platform
    const fields = {App:app,Platform:platform,Project:website,Description:description,Category:category,Source:source,Download:download,License:license,Logo:logo}
    const body = ['- [x] I wrote and submitted this issue myself.',...Object.entries(fields)
      .map(([label,value])=>label+': '+value.replace(/\s+/g,' ').trim())].join('\n\n')
  if (repo) {
    location.href = repo + '/issues/new?' + new URLSearchParams({template:'suggest.md',title,body})
  } else {
    $('#draft').hidden = false
    $('#draft').value = title+'\n\n'+body
    $('#draft').select()
  }
}

const repoStarsEl = $('#repoStars')
if (repoStarsEl && location.protocol !== 'file:') {
  const starEndpoint = 'https://api.github.com/repos/saivarshithm/openshelf'
  try {
    const cached = JSON.parse(sessionStorage.getItem('openshelf-repo-stars') || 'null')
    if (cached && Date.now() - cached.at < 900000 && Number.isSafeInteger(cached.stars)) {
      repoStarsEl.textContent = new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(cached.stars)
    } else {
      fetch(starEndpoint, {signal: AbortSignal.timeout(6000)})
        .then(r => r.ok ? r.json() : null)
        .then(d => {
          if (d && Number.isSafeInteger(d.stargazers_count)) {
            repoStarsEl.textContent = new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(d.stargazers_count)
            try { sessionStorage.setItem('openshelf-repo-stars', JSON.stringify({stars: d.stargazers_count, at: Date.now()})) } catch {}
          }
        }).catch(() => {})
    }
  } catch {}
}

const theme = $('#theme')
function applyTheme(dark) {
  document.documentElement.classList.toggle('dark',dark)
  theme.setAttribute('aria-pressed',String(dark))
}
try {
  const saved = localStorage.getItem('openshelf-theme') || sessionStorage.getItem('theme')
  applyTheme(saved === 'dark')
} catch {}
theme.onclick = () => {
  const dark = !document.documentElement.classList.contains('dark')
  applyTheme(dark)
  try { localStorage.setItem('openshelf-theme',dark?'dark':'light') } catch {}
}
function setupTrends(picker) {
  const os = $('#chartOS'), group = $('#chartGroup'), more = $('#chartMore')
  const items = [...document.querySelectorAll('#trending li')]
  const params = new URLSearchParams(location.search)
  let expanded = false
  function render() {
    const list = items.filter(row=>row.dataset.os===os.value && (!group.value || row.dataset.group===group.value))
    const visible = expanded ? list : list.slice(0,5)
    for (const row of items) row.hidden = !visible.includes(row)
    let rank = 0
    visible.forEach((row,i)=>{
      const bar = row.querySelector('progress')
      bar.max = visible[0].querySelector('progress').value
      if (!i || bar.value !== visible[i-1].querySelector('progress').value) rank=i+1
      row.querySelector('.position').textContent=String(rank).padStart(2,'0')
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const options = {duration:370,delay:Math.min(i,6)*47,fill:'backwards',easing:'ease-out'}
        row.animate([{opacity:0,transform:'translateY(9px)'},{opacity:1,transform:'none'}],options)
        bar.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],options)
      }
    })
    $('#noGain').hidden = !!list.length
    $('#chartCount').textContent = visible.length+' of '+list.length+' apps'
    more.hidden = list.length<=5
    more.textContent = expanded ? 'Show less' : 'Show all '+list.length
    more.setAttribute('aria-expanded',String(expanded))
  }
  function loadPlatform(id,category='') {
    os.value=id
    if (!os.value) os.value=picker.value
    const groups = new Set(JSON.parse($('#trending').dataset.groups)[os.value])
    group.replaceChildren(new Option('All categories',''), ...[...groups].sort().map(g=>new Option(g,g)))
    if (groups.has(category)) group.value=category
    expanded=false
    render()
  }
  loadPlatform(params.get('platform')||picker.value,params.get('category'))
  picker.addEventListener('change',()=>loadPlatform(picker.value))
  os.onchange=()=>loadPlatform(os.value)
  group.onchange=()=>{expanded=false;render()}
  more.onclick=()=>{expanded=!expanded;render(); if (!expanded) $('#trending').scrollIntoView()}
}
if ($('#find')) {
  const picker = $('#find select')
  const query = $('#find input')
  const quickBox = $('#quickResults')
  let catalogCache = null
  picker.value = /Android/i.test(navigator.userAgent)?'android':/iPhone|iPad|iPod/i.test(navigator.userAgent)?'ios':/Mac/i.test(navigator.platform)?(navigator.maxTouchPoints>1?'ios':'macos'):'windows'
  if ($('#trending')) setupTrends(picker)
  function updateShelf() {
    document.querySelectorAll('[data-shelf]').forEach(row=>row.hidden=row.dataset.shelf!==picker.value)
    $('.shelfTitle span').textContent=picker.selectedOptions[0].textContent
    $('#browse').href=picker.value+'/index.html'
    const samples={windows:['video','files','education'],android:['music','workouts','education'],ios:['maps','workouts','reading'],macos:['windows','clipboard','education']}
    document.querySelectorAll('.examples button').forEach((button,i)=>{
      button.textContent=samples[picker.value][i]
      button.onclick=()=>{query.value=button.textContent;$('#find').requestSubmit()}
    })
  }
  async function loadCatalog() {
    if (catalogCache || location.protocol === 'file:') return catalogCache
    try {
      const r = await fetch('api/v1/catalog.json', {signal: AbortSignal.timeout(6000)})
      if (r.ok) catalogCache = (await r.json()).apps || []
    } catch {}
    return catalogCache
  }
  function renderQuick(apps) {
    const q = query.value.trim().toLowerCase()
    if (!q || !apps) { quickBox.hidden = true; quickBox.replaceChildren(); return }
    const words = q.split(/\s+/)
    const hits = apps
      .filter(a => {
        const hay = [a.name, a.category, a.description, a.license, a.platform, a.repository?.language, ...(a.repository?.topics || [])].join(' ').toLowerCase()
        return words.every(w => hay.includes(w))
      })
      .sort((a, b) => Number(b.platform === picker.value) - Number(a.platform === picker.value) || (b.repository?.stars || 0) - (a.repository?.stars || 0))
      .slice(0, 6)
    if (!hits.length) {
      quickBox.innerHTML = '<div class="quickEmpty">No matching apps yet. Press Enter to search ' + picker.selectedOptions[0].textContent + '.</div>'
      quickBox.hidden = false
      return
    }
    quickBox.replaceChildren(...hits.map(app => {
      const a = document.createElement('a')
      a.className = 'quickItem'
      a.href = app.profileUrl
      a.setAttribute('role', 'option')
      const img = document.createElement('img')
      img.src = app.logoUrl
      img.width = 28
      img.height = 28
      img.alt = ''
      const info = document.createElement('div')
      info.className = 'quickText'
      const title = document.createElement('strong')
      title.textContent = app.name
      const meta = document.createElement('span')
      meta.textContent = app.platform.toUpperCase() + ' · ' + app.category + (app.license ? ' · ' + app.license : '')
      info.append(title, meta)
      a.append(img, info)
      return a
    }))
    quickBox.hidden = false
  }
  query.addEventListener('focus', () => loadCatalog().then(renderQuick))
  query.addEventListener('input', () => loadCatalog().then(renderQuick))
  query.addEventListener('keydown', e => { if (e.key === 'Escape') quickBox.hidden = true })
  document.addEventListener('click', e => { if (!e.target.closest('.findWrap')) quickBox.hidden = true })
  picker.onchange = () => { updateShelf(); if (catalogCache) renderQuick(catalogCache) }
  updateShelf()
  $('#find').onsubmit=e=>{
    e.preventDefault()
    location.href=picker.value+'/index.html'+(query.value.trim()?'#q='+encodeURIComponent(query.value.trim()):'')
  }
}
if ($('#share')) {
  $('#share').onclick = async () => {
    const label = $('#share span') || $('#share')
    try {
      if (navigator.share && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
        await navigator.share({title: document.title, url: location.href})
        return
      }
      await navigator.clipboard.writeText(location.href)
      label.textContent = 'Link copied'
      setTimeout(()=>label.textContent='Copy link',2200)
    } catch { window.prompt('Copy this app link',location.href) }
  }
}
const gallery = $('.gallery')
if (gallery) {
  const heroImg = $('.galHero', gallery)
  const mainLink = $('.galMain', gallery)
  const openLink = $('.galOpen', gallery)
  const hostEl = $('.galHost', gallery)
  const countEl = $('.galCount', gallery)
  const prevBtn = $('.galPrev', gallery)
  const nextBtn = $('.galNext', gallery)
  const thumbBtns = [...gallery.querySelectorAll('.galThumb')]
  let items = thumbBtns.length ? thumbBtns.map((btn, i) => ({url: btn.dataset.src, btn, i})) : heroImg ? [{url: heroImg.src, btn: null, i: 0}] : []
  let active = 0

  function renderSlide(idx) {
    if (!items.length || !heroImg) {
      gallery.replaceChildren(Object.assign(document.createElement('a'), {
        textContent: 'Preview unavailable. Visit the publisher website.',
        href: $('.overview .outline:last-child').href
      }))
      return
    }
    active = ((idx % items.length) + items.length) % items.length
    const cur = items[active]
    heroImg.src = cur.url
    heroImg.alt = `${document.title.split(' for ')[0]} screenshot ${active + 1} of ${items.length}`
    if (mainLink) mainLink.href = cur.url
    if (openLink) openLink.href = cur.url
    if (hostEl) {
      try { hostEl.textContent = 'Source: ' + new URL(cur.url).hostname } catch {}
    }
    if (countEl) countEl.textContent = `${active + 1} / ${items.length}`
    thumbBtns.forEach(b => b.setAttribute('aria-pressed', String(b === cur.btn)))
    cur.btn?.scrollIntoView?.({block: 'nearest', inline: 'nearest'})
    const multi = items.length > 1
    if (prevBtn) prevBtn.hidden = !multi
    if (nextBtn) nextBtn.hidden = !multi
    if (countEl) countEl.hidden = !multi
  }

  function dropUrl(badUrl) {
    const removed = items.filter(it => it.url === badUrl)
    removed.forEach(it => it.btn?.remove())
    items = items.filter(it => it.url !== badUrl)
    renderSlide(active >= items.length ? 0 : active)
  }

  thumbBtns.forEach(btn => {
    btn.onclick = () => {
      const idx = items.findIndex(it => it.btn === btn)
      if (idx !== -1) renderSlide(idx)
    }
    const tImg = $('img', btn)
    if (tImg) tImg.onerror = () => dropUrl(btn.dataset.src)
  })
  if (prevBtn) prevBtn.onclick = () => renderSlide(active - 1)
  if (nextBtn) nextBtn.onclick = () => renderSlide(active + 1)
  gallery.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); renderSlide(active - 1) }
    if (e.key === 'ArrowRight') { e.preventDefault(); renderSlide(active + 1) }
  })
  if (heroImg) {
    heroImg.onerror = () => dropUrl(heroImg.src)
    if (heroImg.complete && !heroImg.naturalWidth) dropUrl(heroImg.src)
  }
}

document.querySelectorAll('#profiles img').forEach(image=>{
  image.onerror = () => image.remove()
  if (image.complete && !image.naturalWidth) image.remove()
})
