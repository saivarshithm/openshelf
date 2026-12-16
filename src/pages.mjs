import {catalogs,platforms,github,isFile,blockedDownload,warnings,featured,favorite} from './catalog.mjs'

const esc = text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt = n=>Number.isSafeInteger(n)?n.toLocaleString('en'):null
const pict = id=>`<svg aria-hidden="true"><use href="#${id}"/></svg>`
export function home() {
  const options=Object.entries(platforms)
  const drawers=options.map(([os,name])=>`<a class="drawer" href="${os}/index.html">
    ${pict(os)}<strong>${name}</strong><i></i><span>${catalogs[os].length} apps</span>${pict('external')}</a>`).join('')
  const picks=options.map(([os,name])=>`<div data-picks="${os}" ${os==='windows'?'':'hidden'}>
    ${featured(os).map(app=>`<a href="${os}/${app.icon}.html">
      <div><img width="48" height="48" alt="" src="icons/${app.icon}.png">${pict('external')}</div>
      <h3>${esc(app.name)}</h3><p>${esc(app.description)}</p></a>`).join('')}
    </div>`).join('')
  return `<section class="front" id="platforms">
    <div class="welcome">
      <h1>A shelf of free,<br>open-source apps.</h1>
      <p>Find software for your device. See what each app does, explore its source code and download it from the publisher.</p>
      <form id="find"><select aria-label="Search platform">${options.map(([os,name])=>`<option value="${os}">${name}</option>`).join('')}</select>
        <input aria-label="Search apps" type="search" maxlength="80" placeholder="Search apps…">
        <button type="submit" aria-label="Search">${pict('search')}</button>
      </form>
      <div class="examples">Try <button>music</button><button>files</button><button>notes</button></div>
    </div>
    <div class="cabinet"><img src="assets/cabinet.svg" alt=""><div class="drawers">${drawers}</div></div>
  </section>
  <section class="picks"><div class="shelfTitle"><h2>From the <span>Windows</span> shelf</h2><a id="browse" href="windows/index.html">Browse all ${pict('external')}</a></div>${picks}</section>`
}

export function profile(app,os,snapshot) {
  const {name,icon,source,website,description,label,download,category,preview,version}=app
  const raw=snapshot.apps[os+'/'+icon]
  const data=raw?.source===source?raw:{}
  const date=(data.stale||snapshot.checkedAt).slice(0,10)
  const repo=github(source)
  const related=catalogs[os].filter(a=>a!==app).sort((a,b)=>Number(b.category===category)-Number(a.category===category)).slice(0,3)
  const info=warnings(app,data)
  const mobile=['android','ios'].includes(os)&&isFile(app)
  const action=label==='Get app'?'Download page':isFile(app)?'Download '+label:label
  const stats=[['Stars',fmt(data.stars)],['Forks',fmt(data.forks)],['License',data.license],['Last push',data.pushed?.slice(0,10)],['Language',data.language]]
  const fileLabel=version?'Version '+version:label==='Get app'?'Publisher download page':label
  const packageLink=download.startsWith(source+'/releases/download/') ? download.slice(source.length+19).split('/').slice(0,-1).join('/') : ''
  return `<div class="profile">
    <div class="strip"><a href="index.html">← All ${platforms[os]} apps</a><button id="share">Copy link</button></div>
    <section class="overview"><img src="../icons/${icon}.png" alt=""><div><div class="category">${platforms[os]} / ${esc(category)} <a class="tag" href="${esc(source)}">Open source</a> ${favorite(os,app)?'<a class="tag" href="https://github.com/0PandaDEV/awesome-windows">★ Awesome Windows favorite</a>':''} ${mobile?'<a class="tag" href="../terms.html#distribution">Outside store</a>':''}</div>
      <h1>${esc(name)}</h1><p>${esc(description)}</p>
      <div class="buttons">${blockedDownload(app,data)?'<strong>Link unavailable</strong>':`<a class="primary" href="${esc(download)}">${pict(isFile(app)?'down':'external')}${esc(action)}</a>`}
      <a class="outline" href="${esc(source)}">${pict('code')}Source</a><a class="outline" href="${esc(website)}">Website ${pict('external')}</a></div>
      ${info.length?`<p class="notice">${esc(info.join('. '))}</p>`:''}</div></section>
    <div class="infoGrid"><div class="mainInfo">
      <dl class="stats">${stats.filter(([,v])=>v).map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      ${preview?`<h2>Preview</h2><figure class="preview"><a href="${esc(preview)}" target="_blank" rel="noopener noreferrer"><img decoding="async" referrerpolicy="no-referrer" src="${esc(preview)}" alt="${esc(name)} project preview"></a>
      <figcaption>Project image from ${esc(new URL(preview).hostname)}. Interface may vary by version and platform.</figcaption></figure>`:''}
      <h2>Installation</h2><p>${esc(fileLabel)} for ${platforms[os]}. ${mobile?'This Android package is distributed outside Google Play. Check the publisher and signature before installation.':isFile(app)?'Check the supported architecture and file signature on the publisher’s site before installation.':label==='Get app'?'Choose the correct installer for your device on the publisher’s site.':'Check availability and system requirements in the store.'}</p>
      <p><a href="../terms.html#distribution">Download policies</a>${packageLink?` / <a href="${esc(source)}/releases/tag/${esc(packageLink)}">Release notes</a>`:''}</p>
      ${data.newRelease?`<p class="notice">A different release is available. <a href="${esc(source)}/releases/latest">Compare releases</a> before installing.</p>`:''}
    </div>
    <aside><h2>Information</h2>
      <dl>${[['Platform',platforms[os]],['Category',category],['Download',fileLabel],['Created',data.created?.slice(0,10)],['Data as of',date]].filter(([,v])=>v).map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}
      <div><dt>Repository</dt><dd><a href="${esc(source)}">${esc(repo||new URL(source).hostname)}</a></dd></div>
      ${!data.license?`<div><dt>License</dt><dd><a href="${esc(source)}">See source</a></dd></div>`:''}</dl>
      ${data.topics?.length?`<h2>Topics</h2><p class="topics">${data.topics.slice(0,6).map(t=>esc(t)).join(', ')}</p>`:''}
      <a class="correction" hidden>Report outdated information</a>
    </aside></div>
    <div class="strip">More for ${platforms[os]}</div><div class="related">${related.map(a=>`<a href="${a.icon}.html"><img width="36" height="36" alt="" src="../icons/${a.icon}.png">${esc(a.name)} ${pict('external')}</a>`).join('')}</div>
  </div>`
}
