const $ = selector => document.querySelector(selector)
if ($('#grid')) setupDirectory()

function setupDirectory() {
  const cards = [...document.querySelectorAll('article')]
  const search = $('input[type=search]')
  const pills = [...document.querySelectorAll('.catPill')]
  const sortPills = [...document.querySelectorAll('.sortPill')]
  let activeCat = ''
  let activeSort = 'featured'

  function show() {
    const rawQuery = search.value.trim().toLowerCase()
    const words = rawQuery ? rawQuery.split(/\s+/) : []
    const sorted = [...cards]
    if (activeSort === 'stars') sorted.sort((a,b)=>Number(b.dataset.stars)-Number(a.dataset.stars))
    if (['az','za'].includes(activeSort)) sorted.sort((a,b)=>
      a.dataset.name.localeCompare(b.dataset.name,'en')*(activeSort === 'az'?1:-1))
    let count = 0
    for (const card of sorted) {
      const searchable = (card.dataset.search || '') + ' ' + card.textContent.toLowerCase()
      card.hidden = (activeCat && activeCat !== card.dataset.category) ||
        !words.every(word => searchable.includes(word))
      if (!card.hidden) count++
    }
    $('#grid').append(...sorted)
    $('#count').textContent = count+(count===1?' app':' apps')
    $('#empty').hidden = count !== 0
  }
  function syncPills() {
    pills.forEach(p => p.setAttribute('aria-pressed', String(p.dataset.cat === activeCat)))
    sortPills.forEach(p => p.setAttribute('aria-pressed', String(p.dataset.sort === activeSort)))
  }
  function syncHash() {
    const params = new URLSearchParams()
    if (search.value.trim()) params.set('q', search.value.trim())
    if (activeCat) params.set('c', activeCat)
    const qs = params.toString()
    const target = qs ? '#' + qs : location.pathname + location.search
    if (location.protocol !== 'file:') history.replaceState(null,'',target)
  }
  if (location.hash.length > 1) {
    const params = new URLSearchParams(location.hash.slice(1))
    if (params.get('q')) search.value = params.get('q')
    const cat = params.get('c')
    if (cat && pills.some(p => p.dataset.cat === cat)) activeCat = cat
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
  })
  $('#clear').onclick = () => {
    search.value = ''
    activeCat = ''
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
  $('#refresh').onclick = async () => {
    const button = $('#refresh')
    button.disabled = true
    const pending = cards.filter(card=>card.querySelector('.stars'))
    const total = pending.length
    let updated = 0
    $('#result').textContent = 'Checking GitHub…'
    async function worker() {
      while (pending.length) {
        const card = pending.shift()
        const stars = card.querySelector('.stars')
        try {
          const path = new URL(card.querySelector('.source').href).pathname
          const response = await fetch('https://api.github.com/repos'+path,{signal:AbortSignal.timeout(9000),cache:'no-store'})
          if (response.status === 403 || response.status === 429) pending.length=0
          if (!response.ok) continue
          const n = (await response.json()).stargazers_count
          if (!Number.isSafeInteger(n)) continue
          stars.querySelector('span').textContent = new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(n)
          stars.title = n.toLocaleString('en')+' GitHub stars · '+new Date().toLocaleString()
          stars.setAttribute('aria-label',stars.title)
          card.dataset.stars = n
          updated++
        } catch { /* Keep the previous count when GitHub is unavailable. */ }
      }
    }
    await Promise.all([worker(),worker(),worker()])
    $('#result').textContent = 'Updated '+updated+' of '+total+' repositories at '+new Date().toLocaleTimeString()+
      (updated<total?'. Unavailable counts left unchanged.':'')
    button.disabled = false
    show()
  }
  show()
}

document.querySelectorAll('.aboutTrigger').forEach(b => b.onclick = () => $('#info').showModal())
document.querySelectorAll('.close').forEach(b => b.onclick = () => b.closest('dialog').close())
document.querySelectorAll('.suggest').forEach(b => b.onclick = () => {
  $('#info').close()
  const current = $('.platforms [aria-current]')
  if (current) $('#proposal select').value = current.textContent.trim()
  $('#proposal').showModal()
})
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
  $('#instructions').textContent = 'Continue to GitHub to review and submit a public issue. Draft fields go into the URL. Never include personal details or secrets.'
  $('#submit').textContent = 'Continue to GitHub ↗'
}
$('#proposal form').onsubmit = e => {
  e.preventDefault()
  const {platform,app,website,source,description,download,license} = Object.fromEntries(new FormData(e.target))
  const title = 'Suggest ' + app + ' for '+platform
  const body = [description, 'Website: '+website, 'Source: '+source,'License: '+license,'Download: '+download].join('\n\n')
  if (repo) {
    location.href = repo + '/issues/new?' + new URLSearchParams({template:'suggest.md',title,body})
  } else {
    $('#draft').hidden = false
    $('#draft').value = title+'\n\n'+body
    $('#draft').select()
  }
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
if ($('#find')) {
  const picker = $('#find select')
  const query = $('#find input')
  picker.value = /Android/i.test(navigator.userAgent)?'android':/iPhone|iPad|iPod/i.test(navigator.userAgent)?'ios':/Mac/i.test(navigator.platform)?(navigator.maxTouchPoints>1?'ios':'macos'):'windows'
  function updateShelf() {
    document.querySelectorAll('[data-picks]').forEach(row=>row.hidden=row.dataset.picks!==picker.value)
    $('.shelfTitle span').textContent=picker.selectedOptions[0].textContent
    $('#browse').href=picker.value+'/index.html'
    const samples={windows:['video','files','notes'],android:['music','workouts','photos'],ios:['maps','workouts','reading'],macos:['windows','clipboard','video']}
    document.querySelectorAll('.examples button').forEach((button,i)=>{
      button.textContent=samples[picker.value][i]
      button.onclick=()=>{query.value=button.textContent;$('#find').requestSubmit()}
    })
  }
  picker.onchange=updateShelf
  updateShelf()
  $('#find').onsubmit=e=>{
    e.preventDefault()
    location.href=picker.value+'/index.html'+(query.value.trim()?'#q='+encodeURIComponent(query.value.trim()):'')
  }
}
if ($('#share')) {
  $('#share').onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      $('#share').textContent = 'Link copied'
      setTimeout(()=>$('#share').textContent='Copy link',2200)
    } catch { window.prompt('Copy this app link',location.href) }
  }
}
const preview = $('.preview img')
if (preview) {
  const fallback = () => {
    $('.preview').replaceChildren(Object.assign(document.createElement('a'),{
      textContent:'Preview unavailable. Visit the publisher website.',
      href:$('.overview .outline:last-child').href
    }))
  }
  preview.onerror = fallback
  if (preview.complete && !preview.naturalWidth) fallback()
}

document.querySelectorAll('#profiles img').forEach(image=>{
  image.onerror = () => image.remove()
  if (image.complete && !image.naturalWidth) image.remove()
})
