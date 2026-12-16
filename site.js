const $ = selector => document.querySelector(selector)
if ($('#grid')) setupDirectory()

function setupDirectory() {
  const cards = [...document.querySelectorAll('article')]
  const search = $('input[type=search]')
  const filter = $('#filter')
  const sort = $('#order')
  function show() {
    const query = search.value.trim().toLowerCase().split(/\s+/)
    const sorted = [...cards]
    if (sort.value === 'stars') sorted.sort((a,b)=>Number(b.dataset.stars)-Number(a.dataset.stars))
    if (['az','za'].includes(sort.value)) sorted.sort((a,b)=>
      a.dataset.name.localeCompare(b.dataset.name,'en')*(sort.value === 'az'?1:-1))
    let count = 0
    for (const card of sorted) {
      const content = card.textContent.toLowerCase()
      card.hidden = (filter.value && filter.value !== card.dataset.category) ||
        !query.every(word => content.includes(word))
      if (!card.hidden) count++
    }
    $('#grid').append(...sorted)
    $('#count').textContent = count+(count===1?' app':' apps')
    $('#empty').hidden = count !== 0
  }
  if (location.hash.startsWith('#q=')) search.value = new URLSearchParams(location.hash.slice(1)).get('q') || ''
  search.oninput = filter.onchange = sort.onchange = show
  $('#clear').onclick = () => {
    search.value = filter.value = ''
    show()
    search.focus()
  }
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !$('dialog[open]') && e.target !== search) {
      e.preventDefault()
      search.focus()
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

$('#about').onclick = () => $('#info').showModal()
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

if ($('#profiles') && repo) {
  $('#status').textContent = 'Load public commit authors and profile images from GitHub.'
  $('#loadPeople').hidden = false
  $('#loadPeople').onclick = loadContributors
}

async function loadContributors() {
  $('#loadPeople').hidden = true
  const status = $('#status')
  const history = $('#history')
  history.href = repo + '/graphs/contributors'
  history.hidden = false
  status.textContent = 'Loading contributors from GitHub…'
  try {
    const response = await fetch('https://api.github.com/repos/'+owner+'/'+project+'/contributors?per_page=100')
    if (!response.ok) throw Error('GitHub unavailable')
    const authors = response.status === 204 ? [] : await response.json()
    for (const person of authors.filter(a => a.type === 'User')) {
      const item = document.createElement('li')
      const link = document.createElement('a')
      link.href = 'https://github.com/'+encodeURIComponent(person.login)
      const avatar = new Image(44,44)
      avatar.alt = ''
      avatar.onerror = () => avatar.remove()
      avatar.loading = 'lazy'
      avatar.src = 'https://avatars.githubusercontent.com/u/'+person.id+'?s=96'
      link.append(avatar, '@'+person.login)
      item.append(link)
      $('#profiles').append(item)
    }
    status.textContent = $('#profiles').childElementCount ? 'Based on public commits to the directory.' : 'No public contributors to show yet.'
  } catch {
    $('#loadPeople').hidden = false
    status.textContent = 'Couldn’t load profiles. You can still see the contributor list on GitHub.'
  }
}

const theme = $('#theme')
function applyTheme(dark) {
  document.documentElement.classList.toggle('dark',dark)
  theme.setAttribute('aria-pressed',String(dark))
}
try { applyTheme(sessionStorage.getItem('theme')==='dark') } catch {}
theme.onclick = () => {
  const dark = !document.documentElement.classList.contains('dark')
  applyTheme(dark)
  try { sessionStorage.setItem('theme',dark?'dark':'light') } catch {}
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
