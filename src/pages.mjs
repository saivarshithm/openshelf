import {catalogs,platforms,github,isFile,blockedDownload,warnings,alphabetical,appTags,previewsList} from './catalog.mjs'

const esc = text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt = n=>Number.isSafeInteger(n)?n.toLocaleString('en'):null
const bytesFmt = n => !Number.isSafeInteger(n) || n <= 0 ? null : n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(n >= 10485760 ? 0 : 1) + ' MB'
const pict = id=>`<svg aria-hidden="true"><use href="#${id}"/></svg>`
function chart(trends) {
  const stamp = date => date.slice(0,16).replace('T',' ')
  const range = trends.from && trends.to ? stamp(trends.from)+' – '+stamp(trends.to)+' UTC' : 'Waiting for observations'
  const rows = Object.entries(trends.platforms).flatMap(([os,list])=>list.map((a,i)=>
    `<li data-os="${os}" data-group="${esc(a.category)}" ${os!=='windows'||i>=5?'hidden':''}>
      <a href="${os}/${a.icon}.html">
        <span class="position">${i+1}</span><img loading="lazy" src="icons/${a.icon}.png" width="42" height="42" alt="">
        <span class="trendApp"><strong>${esc(a.name)}</strong><small>${esc(a.category)}</small></span>
        <progress aria-hidden="true" max="${list[0].gain}" value="${a.gain}"></progress>
        <span class="gain">+${fmt(a.gain)}<small>${fmt(a.stars)} total</small></span>${pict('external')}
      </a></li>`)).join('')
  const groups=Object.fromEntries(Object.entries(catalogs).map(([os,apps])=>[os,[...new Set(apps.map(a=>a.category))].sort()]))
  return `<section id="trending" data-groups="${esc(JSON.stringify(groups))}" aria-labelledby="chartTitle">
    <div class="chartHead"><div><h2 id="chartTitle">Trending apps</h2>
      <p>Ranked by net GitHub stars gained</p></div>
      <div class="chartFilters"><select id="chartOS" aria-label="Trending platform">${Object.entries(platforms).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select>
      <select id="chartGroup" aria-label="Trending category"><option value="">All categories</option></select></div></div>
    <ol>${rows}</ol>
    <p id="noGain" hidden>No measured gains here yet. Try another category or check back after the next refresh.</p>
    <div class="chartFoot"><div><output id="chartCount"></output> <button type="button" id="chartMore" hidden></button></div>
    <div><time>${range}</time><br>Data from the <a href="https://docs.github.com/en/rest/repos/repos#get-a-repository">GitHub API</a> · <a href="api/v1/trending.json">OpenShelf rankings</a></div></div>
  </section>`
}

export function home(trends) {
  const options=Object.entries(platforms)
  const drawers=options.map(([os,name])=>`<a class="drawer" href="${os}/index.html">
    ${pict(os)}<strong>${name}</strong><i></i><span>${catalogs[os].length} apps</span>${pict('external')}</a>`).join('')
  const shelfPreview=options.map(([os,name])=>`<div data-shelf="${os}" ${os==='windows'?'':'hidden'}>
    ${alphabetical(os).slice(0,4).map(app=>`<a href="${os}/${app.icon}.html">
      <div class="previewHead"><span class="logoFrame"><img width="44" height="44" alt="" src="icons/${app.icon}.png"></span>${pict('external')}</div>
      <h3>${esc(app.name)}</h3><p>${esc(app.description)}</p></a>`).join('')}
    </div>`).join('')
  const categoryIndex=new Map()
  for (const os of Object.keys(platforms)) {
    for (const app of catalogs[os]) {
      if (!categoryIndex.has(app.category)) categoryIndex.set(app.category,{count:0,os})
      categoryIndex.get(app.category).count+=1
    }
  }
  const catChips=[...categoryIndex.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([cat,meta])=>
    `<a class="homeCat" href="${meta.os}/index.html#c=${encodeURIComponent(cat)}"><strong>${esc(cat)}</strong><span>${meta.count} ${meta.count===1?'app':'apps'}</span></a>`).join('')
  return `<section class="front" id="platforms">
    <div class="welcome">
      <h1>A shelf of free,<br>open-source apps.</h1>
      <p>Find software for your device. See what each app does, explore its source code and download it from the publisher.</p>
      <div class="findWrap">
        <form id="find"><select aria-label="Search platform">${options.map(([os,name])=>`<option value="${os}">${name}</option>`).join('')}</select>
          <input aria-label="Search apps" type="search" maxlength="80" placeholder="Search apps across platforms…">
          <button type="submit" aria-label="Search">${pict('search')}</button>
        </form>
        <div id="quickResults" hidden role="listbox" aria-label="Matching apps"></div>
      </div>
      <div class="examples">Try <button type="button">music</button><button type="button">files</button><button type="button">notes</button></div>
      <div class="invite">Know an app we’re missing? <button class="suggest" type="button">Recommend it</button></div>
    </div>
    <div class="cabinet"><img src="assets/cabinet.svg" alt=""><div class="drawers">${drawers}</div></div>
  </section>
  ${chart(trends)}
  <section class="shelfPreview"><div class="shelfTitle"><h2>From the <span>Windows</span> shelf</h2><a id="browse" href="windows/index.html">Browse all ${pict('external')}</a></div>${shelfPreview}</section>
  <section class="homeCats"><div class="shelfTitle"><h2>Browse by category</h2><a href="windows/index.html">Explore directory ${pict('external')}</a></div><div class="homeCatGrid">${catChips}</div></section>`
}

function starChart(series) {
  if (series.length<2) return '<p>Star history needs two saved counts. Check back after the next refresh.</p>'
  const first=series[0], last=series.at(-1)
  const delta=last.stars-first.stars
  const low=Math.min(...series.map(p=>p.stars)), high=Math.max(...series.map(p=>p.stars))
  const coords=series.map(({at,stars})=>{
    const x=4+592*(Date.parse(at)-Date.parse(first.at))/(Date.parse(last.at)-Date.parse(first.at))
    const y=high===low?54:96-84*(stars-low)/(high-low)
    return x.toFixed(2)+','+y.toFixed(2)
  })
  const stamp=p=>p.at.slice(0,16).replace('T',' ')
  return `<figure class="historyPlot">
    <figcaption>GitHub stars <strong>${delta>0?'+':''}${fmt(delta)} net</strong></figcaption>
    <svg viewBox="0 0 600 108" preserveAspectRatio="none" role="img" aria-label="${fmt(first.stars)} to ${fmt(last.stars)} GitHub stars">
      <path d="M0 12H600 M0 54H600 M0 96H600" stroke="var(--line)" stroke-dasharray="3 6"/>
      <polyline vector-effect="non-scaling-stroke" points="${coords.join(' ')}"/>
    </svg>
    <div class="plotEnds">${[first,last].map(p=>`<span><b>${fmt(p.stars)}</b>${stamp(p)}</span>`).join('')}</div>
    <details><summary>${series.length} observations · UTC</summary>
      <ol>${series.map(p=>`<li>${stamp(p)}<b>${fmt(p.stars)}</b></li>`).join('')}</ol>
    </details>
  </figure>`
}

function projectPanel(item,source) {
  if (!item.provider && !item.releaseDate) return ''
  const status=item.provider?`<p><strong>${item.activity}</strong> · ${item.provider} as of ${item.observedAt?.slice(0,10) || 'unknown'}${item.stale?' (saved data)':''}</p>`:''
  const release=item.releaseDate
    ? `Latest release${item.releaseTag?' '+esc(item.releaseTag):''} · ${item.releaseDate.slice(0,10)}${item.releaseStale?' (saved data)':''}`
    : 'Release date unavailable'
  return `<section class="projectActivity"><h2>Project activity</h2>${status}
    <p>${release}${item.provider==='GitHub'?` · <a href="${esc(source)}/releases">Release history ↗</a>`:''}</p>
    ${item.provider==='GitHub'?starChart(item.series):''}
  </section>`
}

export function profile(app,os,snapshot,activity) {
  const {name,icon,source,website,description,label,download,category,version,notes}=app
  const raw=snapshot.apps[os+'/'+icon]
  const data=raw?.source===source?raw:{}
  const date=(data.stale||snapshot.checkedAt).slice(0,10)
  const repo=github(source)
  const previews=[...new Set([...previewsList(app),...(Array.isArray(data.storeScreenshots)?data.storeScreenshots:[])])]
  const related=catalogs[os].filter(a=>a!==app).sort((a,b)=>Number(b.category===category)-Number(a.category===category)).slice(0,3)
  const alsoOn=Object.entries(catalogs).filter(([otherOs,list])=>otherOs!==os && list.some(a=>a.icon===icon || a.source===source))
  const info=warnings(app,data)
  const mobile=['android','ios'].includes(os)&&isFile(app)
  const action=label==='Get app'?'Download page':isFile(app)?'Download '+label:label
  const assets=Array.isArray(data.latestAssets)?data.latestAssets:[]
  const matchedAsset=assets.find(a=>a.url===download||download.endsWith('/'+a.name))
  const actionSize=matchedAsset?bytesFmt(matchedAsset.size):null
  const license=data.license||app.license
  const latestRelease=data.latestTag||(version?'v'+version:null)
  const ratingLabel=data.storeRating!=null?`${data.storeRating.toFixed(1)} / 5 (${fmt(data.storeRatingCount)||'0'})`:null
  const stats=[['Stars',fmt(data.stars)],['Forks',fmt(data.forks)],['License',license],['Last push',data.pushed?.slice(0,10)],['Language',data.language],[repo?'Issues + PRs':'Open issues',fmt(data.openIssues)],['App Store',ratingLabel]]
  const fileLabel=version?'Version '+version:label==='Get app'?'Publisher download page':label
  const packageLink=download.startsWith(source+'/releases/download/') ? download.slice(source.length+19).split('/').slice(0,-1).join('/') : ''
  const tags=appTags(app).map(t=>`<span class="tag">${pict(t.icon)}${esc(t.label)}</span>`).join('')
  const reportHref=`https://github.com/saivarshithm/openshelf/issues/new?template=broken.md&title=${encodeURIComponent(`Correction for ${name} (${os})`)}`
  const galleryHtml=previews.length?`<h2>${previews.length>1?'Screenshots':'Preview'}</h2>
      <figure class="gallery" data-count="${previews.length}" tabindex="0" aria-label="${esc(name)} screenshots">
        <div class="galStage">
          <a class="galMain" href="${esc(previews[0])}" target="_blank" rel="noopener noreferrer"><img class="galHero" decoding="async" referrerpolicy="no-referrer" src="${esc(previews[0])}" alt="${esc(name)} screenshot 1 of ${previews.length}"></a>
          ${previews.length>1?'<button type="button" class="galNav galPrev" aria-label="Previous screenshot">&#8249;</button><button type="button" class="galNav galNext" aria-label="Next screenshot">&#8250;</button>':''}
        </div>
        ${previews.length>1?`<div class="galThumbs" role="group" aria-label="Choose screenshot">${previews.map((u,i)=>`<button type="button" class="galThumb" data-src="${esc(u)}" data-index="${i}" aria-pressed="${i===0?'true':'false'}" aria-label="Show screenshot ${i+1} of ${previews.length}"><img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(u)}" alt=""></button>`).join('')}</div>`:''}
        <figcaption class="galMeta"><span class="galHost">Source: ${esc(new URL(previews[0]).hostname)}</span>${previews.length>1?`<span class="galCount" aria-live="polite">1 / ${previews.length}</span>`:''}<a class="galOpen" href="${esc(previews[0])}" target="_blank" rel="noopener noreferrer">Open full size ${pict('external')}</a></figcaption>
      </figure>`:''
  const releaseHtml=data.latestNotes?`<h2>What’s new${data.latestTag?` <span class="relBadge">${esc(data.latestTag)}</span>`:''}</h2><p class="releaseNotes">${esc(data.latestNotes)}</p>`:''
  const assetsHtml=assets.length?`<details class="assetsBox"><summary>All release files &amp; checksums (${assets.length})</summary><ul class="assetList">${assets.map(a=>`<li><a href="${esc(a.url)}" rel="noopener noreferrer">${esc(a.name)}</a>${a.size?`<span>${esc(bytesFmt(a.size))}</span>`:''}</li>`).join('')}</ul></details>`:''
  return `<div class="profile" data-api="../api/v1/apps/${os}/${icon}.json">
    <div class="strip"><a href="index.html">← All ${platforms[os]} apps</a><div class="stripActions"><button type="button" id="share" class="stripBtn">${pict('shareIcon')}<span>Copy link</span></button><a class="correction stripBtn" href="${esc(reportHref)}">${pict('flag')}<span>Report issue</span></a></div></div>
    <section class="overview"><span class="logoFrame profileLogo"><img src="../icons/${icon}.png" alt=""></span><div><div class="category">${platforms[os]} / ${esc(category)}</div>
      <div class="tagRow">${tags}</div>
      <h1>${esc(name)}</h1><p>${esc(description)}</p>
      <div class="buttons">${blockedDownload(app,data)?'<strong>Link unavailable</strong>':`<a class="primary" href="${esc(download)}">${pict(isFile(app)?'down':'external')}${esc(action)}${actionSize?` (${esc(actionSize)})`:''}</a>`}
      <a class="outline" href="${esc(source)}">${pict('code')}Source</a><a class="outline" href="${esc(website)}">Website ${pict('external')}</a></div>
      ${info.length?`<p class="notice">${esc(info.join('. '))}</p>`:''}</div></section>
    <div class="infoGrid"><div class="mainInfo">
      <dl class="stats">${stats.filter(([,v])=>v).map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      ${repo?`<div class="repoCheck" data-repo="${esc(repo)}" hidden><a href="${esc(source)}">GitHub stats</a><span></span><button type="button" hidden>Retry</button></div>`:''}
      ${projectPanel(activity,source)}
      ${galleryHtml}
      ${releaseHtml}
      <h2>Installation</h2><p>${esc(fileLabel)} for ${platforms[os]}. ${mobile?'This package is distributed directly by the publisher outside an app store. Check the publisher and file signature before installation.':isFile(app)?'Check the supported architecture and file signature on the publisher’s site before installation.':label==='Get app'?'Choose the correct installer for your device on the publisher’s site.':'Check availability and system requirements in the store.'}</p>
      ${notes?`<p class="notice">${esc(notes)}</p>`:''}
      <p><a href="../terms.html#distribution">Download policies</a>${packageLink?` / <a href="${esc(source)}/releases/tag/${esc(packageLink)}">Release notes</a>`:''}</p>
      ${data.newRelease?`<p class="notice">A newer release${data.latestTag?' ('+esc(data.latestTag)+')':''} is available. <a href="${esc(source)}/releases/latest">Compare releases</a> before installing.</p>`:''}
      ${assetsHtml}
    </div>
    <aside><h2>Information</h2>
      <dl>${[['Platform',platforms[os]],['Category',category],['Download',fileLabel],['Latest release',latestRelease],['Branch',data.defaultBranch],['Created',data.created?.slice(0,10)],['Data as of',date]].filter(([,v])=>v).map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}
      <div><dt>Repository</dt><dd><a href="${esc(source)}">${esc(repo||new URL(source).hostname)}</a></dd></div>
      ${!license?`<div><dt>License</dt><dd><a href="${esc(source)}">See source</a></dd></div>`:''}</dl>
      ${alsoOn.length?`<h2>Also on</h2><p class="alsoOn">${alsoOn.map(([otherOs])=>`<a href="../${otherOs}/${icon}.html">${platforms[otherOs]}</a>`).join(' · ')}</p>`:''}
      ${data.topics?.length?`<h2>Topics</h2><div class="topicRow">${data.topics.slice(0,8).map(t=>`<a class="topicChip" href="index.html#q=${encodeURIComponent(t)}">${esc(t)}</a>`).join('')}</div>`:''}
    </aside></div>
    <div class="strip">More for ${platforms[os]}</div><div class="related">${related.map(a=>`<a href="${a.icon}.html"><span class="logoFrame relatedLogo"><img width="36" height="36" alt="" src="../icons/${a.icon}.png"></span><span>${esc(a.name)}</span> ${pict('external')}</a>`).join('')}</div>
  </div>`
}
