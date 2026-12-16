import {home,profile} from './pages.mjs'
import {writeApiFiles} from './api.mjs'
import {readFileSync, writeFileSync, mkdirSync, cpSync} from 'node:fs'
import {platforms, catalogs, json, warnings, isFile, github, blockedDownload, favorite, featured, appTags, previewsList} from './catalog.mjs'

const read = file => readFileSync(file,'utf8')
const template = read('src/templates/template.html')
const snapshot = json('data/snapshot.json')
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`
const entries = Object.entries(platforms)
const compact = n => new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(n)
const SITE_URL = 'https://saivarshithm.dev/openshelf/'
const publish = process.argv.includes('--publish')
const out = publish ? '_site/' : 'site/'
const sitemapPaths = []
mkdirSync(out || '.', {recursive:true})
if (publish) {
  for (const asset of ['assets','icons']) cpSync('site/'+asset,out+asset,{recursive:true})
  cpSync('site/manifest.webmanifest', out+'manifest.webmanifest')
}
function write(path,s) { writeFileSync(out+path,s.replace(/[ \t]+$/gm,'').trimEnd()+'\n') }

const repoStars = String(Number.isSafeInteger(snapshot.repoStars) ? snapshot.repoStars : 1)
const githubIcon = icon('github')
function render(path,title,content,os='',description=title+' on OpenShelf, an independent open-source app directory.',previewImage='') {
  const base = path.includes('/') ? '../' : ''
  const tabs = entries.map(([id,label]) =>
    `<a href="${base}${id}/index.html" ${os===id?'aria-current="page"':''}>${icon(id)}${label}</a>`).join('')
  const peopleState = path==='contributors.html' ? 'aria-current="page"' : ''
  const canonical = SITE_URL + (path==='index.html' ? '' : path)
  const ogImage = previewImage || (SITE_URL + 'assets/icon-192.png')
  const twitterCard = previewImage ? 'summary_large_image' : 'summary'
  const fields = {tabs,title:esc(title),description:esc(description),os,base,content,peopleState,canonical:esc(canonical),ogImage:esc(ogImage),twitterCard,repoStars,githubIcon}
  write(path, template.replace(/{{(\w+)}}/g,(_,key)=>fields[key]))
  if (path !== '404.html') sitemapPaths.push(canonical)
}
function card(app,os,base) {
  const {name,source,category,description,download,label} = app
  const info = snapshot.apps[os+'/'+app.icon]
  const stars = info?.source === source ? info.stars : null
  const count = Number.isSafeInteger(stars)
  const issues = warnings(app,info)
  const repo = github(source)
  const blocked = blockedDownload(app, info)
  const license = info?.license || app.license || ''
  const language = info?.language || ''
  const topics = Array.isArray(info?.topics) ? info.topics.join(' ') : ''
  const tags = appTags(app)
  const isFav = favorite(os,app)
  const direct = isFile(app)
  const tagHtml = tags.map(t=>`<span class="tag">${icon(t.icon)}${esc(t.label)}</span>`).join('')
  const favHtml = isFav ? `<span class="tag tagFavorite" title="OpenShelf favorite">${icon('star')}OpenShelf favorite</span>` : ''
  const tooltip = count ? stars.toLocaleString('en')+' GitHub stars as of '+(info.stale||snapshot.checkedAt).slice(0,10) : 'Star count unavailable'
  return `<article id="app-${app.icon}" data-category="${esc(category)}" data-stars="${count?stars:-1}" data-name="${esc(name)}" data-favorite="${isFav?'1':'0'}" data-direct="${direct?'1':'0'}" data-tags="${esc(tags.map(t=>t.id).join(' '))}" data-search="${esc([name,category,description,license,language,label,topics,tags.map(t=>t.label).join(' '),isFav?'favorite':''].join(' ').toLowerCase())}">
    <div class="identity">
      <a class="logo logoFrame" href="${app.icon}.html" aria-label="${esc(name)} details"><img src="${base}icons/${app.icon}.png" width="44" height="44" alt=""></a>
      <div class="titleBlock">
        <h2><a href="${app.icon}.html">${esc(name)}</a></h2>
        <div class="category">${esc(category)}</div>
      </div>
      ${repo?`<a class="stars" href="${esc(source)}/stargazers" title="${tooltip}" aria-label="${tooltip}">${icon('star')}<span>${count?compact(stars):'—'}${info?.stale?'*':''}</span></a>`:''}
    </div>
    <p class="cardDesc">${esc(description)}</p>
    <div class="tagRow cardTags">${tagHtml}${favHtml}</div>
    ${issues.length?`<p class="notice">${esc(issues.join('. '))}</p>`:''}
    <div class="actions">
      <div class="actionLinks"><a class="readMore" href="${app.icon}.html">App info ${icon("external")}</a><a href="${esc(source)}" class="source" aria-label="${esc(name)} source code">${icon('code')}Source</a></div>
      ${blocked?'<span class="unavailable">Link unavailable</span>':`<a class="download" href="${esc(download)}" aria-label="${esc(name)} · ${esc(label.replace(' · ',' '))}">${icon(isFile(app)?'down':'external')}${label==='Get app'?'Download page':esc(label.replace(' · ',' '))}</a>`}
    </div>
  </article>`
}

const intro = {windows:'Free, open-source software for your PC.',macos:'Free, open-source software for your Mac.',ios:'Open-source apps for iPhone and iPad.',android:'Open-source apps for Android phones and tablets.'}
render('index.html','Open-source apps for every device',home(),'home')
for (const [os,platform] of entries) {
  const apps = [...new Set([...featured(os),...catalogs[os]])]
  const categories = [...new Set(apps.map(a=>a.category))].sort()
  mkdirSync(out+os,{recursive:true})
  for (const app of apps) {
    const heroPreview = previewsList(app)[0] || snapshot.apps[os + '/' + app.icon]?.storeScreenshots?.[0] || ''
    render(os+'/'+app.icon+'.html',app.name+' for '+platform,profile(app,os,snapshot),os,app.description,heroPreview)
  }
  {
    const path = os+'/index.html'
    const base = '../'
    const quickPills = `${apps.some(a=>favorite(os,a))?`<button type="button" class="quickPill" data-quick="favorite" aria-pressed="false">${icon('star')}Favorites</button>`:''}<button type="button" class="quickPill" data-quick="direct" aria-pressed="false">${icon('down')}Direct installer</button>`
    const pills = `<div class="filterRow"><div class="catPills" role="group" aria-label="Categories"><button type="button" class="catPill" data-cat="" aria-pressed="true">All (${apps.length})</button>${categories.map(c=>{const n=apps.filter(a=>a.category===c).length;return `<button type="button" class="catPill" data-cat="${esc(c)}" aria-pressed="false">${esc(c)} (${n})</button>`}).join('')}</div><div class="quickPills" role="group" aria-label="Quick filters">${quickPills}</div></div>`
    render(path,platform+' apps',`
    <div class="strip"><a href="../index.html#platforms">← Platform index</a><span>${platform} directory</span></div>
    <section class="hero"><div><h1>${platform} apps</h1><p>${intro[os]}</p></div>
    <img src="${base}assets/${os==='windows'?'desktop':os}.svg" alt=""></section>
    <div class="bar">
    <label class="search">${icon('search')}<input type="search" aria-label="Search ${platform} apps" placeholder="Search name, license, language, or topic…" autocomplete="off"><button type="button" id="clearInput" hidden aria-label="Clear search">×</button><kbd>/</kbd></label>
    <div class="sortPills" role="group" aria-label="Sort apps">${[['featured','Featured'],['stars','Most stars'],['az','Name A–Z'],['za','Name Z–A']].map(([val,text],i)=>`<button type="button" class="sortPill" data-sort="${val}" aria-pressed="${i===0}">${text}</button>`).join('')}</div>
    </div>
    ${pills}
    <div class="summary"><output id="count" aria-live="polite">${apps.length} apps</output>
    <details><summary>Checked ${snapshot.checkedAt.slice(0,10)} / GitHub stars</summary>
    <p>Link checks inspect HTTP headers without downloading installers. A blocked check doesn’t mean the site is down. Stars reflect GitHub projects only. An asterisk marks an older count. Refreshing sends a request to GitHub for each listed repository on this platform.</p>
    <button type="button" id="refresh">${icon('refreshIcon')}Refresh GitHub stars</button><output id="result"></output></details></div>
    <div id="grid">${apps.map(a=>card(a,os,base)).join('\n')}</div>
    <div hidden id="empty"><h2>No matching apps</h2><p>Try another search or recommend an app for ${platform}.</p><div class="buttons"><button type="button" id="clear">Clear search and filters</button><button type="button" class="suggest outline">Suggest an app</button></div></div>
    <p class="hint">Check device compatibility on the app’s website before downloading. <a href="${base}terms.html#distribution">Download policies</a></p>`,os,intro[os])
  }
  if (!publish) {
    let md = '# '+platform+' apps\n\n'+intro[os]+' [All platforms](../README.md) · [Download policies](../docs/TERMS.md)\n\n'
    md += '![Open source](../docs/badges/oss.svg) Open Source · ![Free](../docs/badges/free.svg) Free · ![Paid](../docs/badges/paid.svg) Paid'
    if(os==='windows') md += ' · ![Favorite](../docs/badges/star.svg) OpenShelf favorite'
    md += '\n\n'
    for (const category of categories) {
      md += '## '+category+'\n\n| Logo | Website | What it does | Install | Tags |\n|---|---|---|---|---|\n'
      for (const a of apps.filter(a=>a.category===category).sort((a,b)=>a.name.localeCompare(b.name,'en'))) {
        const badges = [
          a.openSource !== false ? `[![Open source](../docs/badges/oss.svg)](${a.source})` : '',
          a.free !== false ? '![Free](../docs/badges/free.svg)' : '',
          a.paid ? '![Paid](../docs/badges/paid.svg)' : '',
          favorite(os,a) ? '![Favorite](../docs/badges/star.svg)' : ''
        ].filter(Boolean).join(' ')
        md += `| <img src="../site/icons/${a.icon}.png" width="32" alt=""> | [${a.name}](${a.website}) | ${a.description} | [${a.label}](${a.download}) | ${badges} |\n`
      }
      md+='\n'
    }
    writeFileSync(os+'/README.md',md.trimEnd()+'\n')
  }
}
const logins = json('data/contributors.json')
const profiles = logins.map(login=>{
  if (!/^[a-z\d-]{1,39}$/i.test(login)) throw Error('Invalid contributor login')
  return `<li><a href="https://github.com/${login}"><img width="60" height="60" loading="eager" alt="" src="https://github.com/${login}.png?size=120">@${login} ${icon('external')}</a></li>`
})
render('contributors.html','Contributors',read('src/templates/people.html').replace('<!--authors-->',profiles.join('')))
if (!publish) {
  const readme = read('README.md')
  const rows = []
  for (let i = 0; i < logins.length; i += 6) {
    const chunk = logins.slice(i, i + 6)
    rows.push(
      '| ' + chunk.map(l => `<a href="https://github.com/${l}"><img src="https://github.com/${l}.png?size=96" width="52" height="52" alt="@${l}"></a>`).join(' | ') + ' |',
      '| ' + chunk.map(() => ':---:').join(' | ') + ' |',
      '| ' + chunk.map(l => `[@${l}](https://github.com/${l})`).join(' | ') + ' |'
    )
  }
  const updated = readme.replace(/<!--contributors:start-->[\s\S]*?<!--contributors:end-->/, `<!--contributors:start-->\n${rows.join('\n')}\n<!--contributors:end-->`)
  if (updated !== readme) writeFileSync('README.md', updated)
}
render('404.html','Page not found',`<section class="document notFound"><h1>Page not found</h1><p>That shelf or app entry could not be found. Browse one of the platform directories below or return to the homepage.</p><div class="buttons"><a class="primary" href="index.html">Back to OpenShelf</a>${entries.map(([id,label])=>`<a class="outline" href="${id}/index.html">${icon(id)}${label}</a>`).join('')}</div></section>`)
for(const page of ['terms','privacy','copyright']) {
  const [title,...text] = read('docs/'+page.toUpperCase()+'.md').trim().split(/\r?\n\r?\n/)
  const html = text.map(raw=>{
    const s = esc(raw).replace(/\[([^\]]+)\]\((https:\/\/[^)]+)\)/g,'<a href="$2">$1</a>')
    return s.startsWith('## ') ? '<h2 id="'+s.slice(3).toLowerCase().replaceAll(' ','-')+'">'+s.slice(3)+'</h2>' : '<p>'+s+'</p>'
  }).join('\n')
  render(page+'.html',title.slice(2),'<section class="document"><h1>'+title.slice(2)+'</h1>'+html+'</section>')
}
writeApiFiles(out, snapshot, out+'icons')
write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}sitemap.xml`)
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapPaths.map(u=>`  <url><loc>${esc(u)}</loc></url>`).join('\n')}\n</urlset>`)
