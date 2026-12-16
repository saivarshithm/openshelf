import {home,profile} from './pages.mjs'
import {readFileSync, writeFileSync, mkdirSync, cpSync} from 'node:fs'
import {platforms, catalogs, json, warnings, isFile, github, blockedDownload, favorite, featured} from './catalog.mjs'

const read = file => readFileSync(file,'utf8')
const template = read('src/templates/template.html')
const snapshot = json('data/snapshot.json')
const esc = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`
const entries = Object.entries(platforms)
const compact = n => new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(n)
const publish = process.argv.includes('--publish')
const out = publish ? '_site/' : 'site/'
mkdirSync(out || '.', {recursive:true})
if (publish) for (const asset of ['assets','icons']) cpSync('site/'+asset,out+asset,{recursive:true})
function write(path,s) { writeFileSync(out+path,s.replace(/[ \t]+$/gm,'').trimEnd()+'\n') }

function render(path,title,content,os='',description=title+' on OpenShelf, an independent open-source app directory.') {
  const base = path.includes('/') ? '../' : ''
  const tabs = entries.map(([id,label]) =>
    `<a href="${base}${id}/index.html" ${os===id?'aria-current="page"':''}>${icon(id)}${label}</a>`).join('')
  const peopleState = path==='contributors.html' ? 'aria-current="page"' : ''
  const fields = {tabs,title:esc(title),description:esc(description),os,base,content,peopleState}
  write(path, template.replace(/{{(\w+)}}/g,(_,key)=>fields[key]))
}
const tag = (app,os) => ['ios','android'].includes(os) && isFile(app)
function card(app,os,base) {
  const {name,source,website,category,description,download,label} = app
  const info = snapshot.apps[os+'/'+app.icon]
  const stars = info?.source === source ? info.stars : null
  const count = Number.isSafeInteger(stars)
  const issues = warnings(app,info)
  const repo = github(source)
  const blocked = blockedDownload(app, info)
  const tooltip = count ? stars.toLocaleString('en')+' GitHub stars as of '+(info.stale||snapshot.checkedAt).slice(0,10) : 'Star count unavailable'
  return `<article id="app-${app.icon}" data-category="${esc(category)}" data-stars="${count?stars:-1}" data-name="${esc(name)}">
    <div class="identity"><a class="logo" href="${app.icon}.html" aria-label="${esc(name)} details"><img src="${base}icons/${app.icon}.png" width="48" height="48" alt=""></a>
      <div><h2><a href="${app.icon}.html">${esc(name)}</a></h2><div class="category">${esc(category)} ${favorite(os,app)?'<span class="favorite" title="Awesome Windows editor’s favorite">★ Favorite</span>':''} ${tag(app,os)?`<a href="${base}terms.html#distribution" class="tag">Outside store</a>`:''}</div></div>
      ${repo?`<a class="stars" href="${esc(source)}/stargazers" title="${tooltip}" aria-label="${tooltip}">${icon('star')}<span>${count?compact(stars):'—'}${info?.stale?'*':''}</span></a>`:''}
    </div>
    <p>${esc(description)}</p>
    ${issues.length?`<p class="notice">${esc(issues.join('. '))}</p>`:''}
    <a class="readMore" href="${app.icon}.html">App info ${icon("external")}</a>
    <div class="actions"><a href="${esc(source)}" class="source" aria-label="${esc(name)} source code">${icon('code')}Source</a>
    ${blocked?'<span>Link unavailable</span>':`<a class="download" href="${esc(download)}" aria-label="${esc(name)} · ${esc(label.replace(' · ',' '))}">${icon(isFile(app)?'down':'external')}${label==='Get app'?'Download page':esc(label.replace(' · ',' '))}</a>`}</div>
  </article>`
}

const intro = {windows:'Free, open-source software for your PC.',macos:'Free, open-source software for your Mac.',ios:'Open-source apps for iPhone and iPad.',android:'Open-source apps for Android phones and tablets.'}
render('index.html','Open-source apps for every device',home(),'home')
for (const [os,platform] of entries) {
  const apps = [...new Set([...featured(os),...catalogs[os]])]
  const categories = [...new Set(apps.map(a=>a.category))].sort()
  mkdirSync(out+os,{recursive:true})
  for (const app of apps) render(os+'/'+app.icon+'.html',app.name+' for '+platform,profile(app,os,snapshot),os,app.description)
  {
    const path = os+'/index.html'
    const base = '../'
    render(path,platform+' apps',`
    <div class="strip"><a href="../index.html#platforms">← Platform index</a><span>${platform} directory</span></div>
    <section class="hero"><div><h1>${platform} apps</h1><p>${intro[os]}</p></div>
    <img src="${base}assets/${os==='windows'?'desktop':os}.svg" alt=""></section>
    <div class="bar">
    <label class="search">${icon('search')}<input type="search" aria-label="Search ${platform} apps" placeholder="Search ${platform} apps…" autocomplete="off"><kbd>/</kbd></label>
    <select id="filter" aria-label="Category"><option value="">All categories</option>${categories.map(c=>'<option>'+esc(c)+'</option>').join('')}</select>
    <label class="sort">${icon('sort')}<select id="order" aria-label="Sort apps"><option value="featured">Featured</option><option value="stars">Most stars</option><option value="az">Name A–Z</option><option value="za">Name Z–A</option></select></label>
    </div>
    <div class="summary"><output id="count">${apps.length} apps</output>
    <details><summary>Checked ${snapshot.checkedAt.slice(0,10)} / GitHub stars</summary>
    <p>Link checks use HTTP headers. A blocked check doesn’t mean the site is down. Stars reflect GitHub projects only. An asterisk marks an older count. Refreshing sends a request to GitHub for each listed repository on this platform.</p>
    <button id="refresh">${icon('refreshIcon')}Refresh GitHub stars</button><output id="result"></output></details></div>
    <div id="grid">${apps.map(a=>card(a,os,base)).join('\n')}</div>
    <div hidden id="empty"><h2>No matching apps</h2><button id="clear">Clear search and filters</button></div>
    <p class="hint">Check device compatibility on the app’s website before downloading. <a href="${base}terms.html#distribution">Download policies</a></p>`,os,intro[os])
  }
  if (!publish) {
    let md = '# '+platform+' apps\n\n'+intro[os]+' [All platforms](../README.md) · [Download policies](../docs/TERMS.md)\n\n'
    md += '![Open source](../docs/badges/oss.svg) links to the source code. '
    if(os==='windows') md += '![Favorite](../docs/badges/star.svg) marks picks from [Awesome Windows](https://github.com/0PandaDEV/awesome-windows), independent of GitHub stars. '
    md += '![Paid](../docs/badges/paid.svg) marks a paid distribution option where applicable.\n\n'
    for (const category of categories) {
      md += '## '+category+'\n\n| Logo | Website | What it does | Install | Code |\n|---|---|---|---|---|\n'
      for (const a of apps.filter(a=>a.category===category).sort((a,b)=>a.name.localeCompare(b.name,'en'))) {
        md += `| <img src="../site/icons/${a.icon}.png" width="32" alt=""> | [${a.name}](${a.website})${favorite(os,a)?' ![Favorite](../docs/badges/star.svg)':''} | ${a.description} | [${a.label}](${a.download})${tag(a,os)?' · Outside store':''}${a.paid?' ![Paid](../docs/badges/paid.svg)':''} | [![Open source](../docs/badges/oss.svg)](${a.source}) |\n`
      }
      md+='\n'
    }
    writeFileSync(os+'/README.md',md.trimEnd()+'\n')
  }
}
const profiles = json('data/contributors.json').map(login=>{
  if (!/^[a-z\d-]{1,39}$/i.test(login)) throw Error('Invalid contributor login')
  return `<li><a href="https://github.com/${login}"><img width="60" height="60" loading="eager" alt="" src="https://github.com/${login}.png?size=120">@${login} ${icon('external')}</a></li>`
})
render('contributors.html','Contributors',read('src/templates/people.html').replace('<!--authors-->',profiles.join('')))
for(const page of ['terms','privacy','copyright']) {
  const [title,...text] = read('docs/'+page.toUpperCase()+'.md').trim().split(/\r?\n\r?\n/)
  const html = text.map(raw=>{
    const s = esc(raw).replace(/\[([^\]]+)\]\((https:\/\/[^)]+)\)/g,'<a href="$2">$1</a>')
    return s.startsWith('## ') ? '<h2 id="'+s.slice(3).toLowerCase().replaceAll(' ','-')+'">'+s.slice(3)+'</h2>' : '<p>'+s+'</p>'
  }).join('\n')
  render(page+'.html',title.slice(2),'<section class="document"><h1>'+title.slice(2)+'</h1>'+html+'</section>')
}
