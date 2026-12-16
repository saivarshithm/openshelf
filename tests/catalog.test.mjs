import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, existsSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {catalogs,validate,warnings,blockedDownload,appTags,previewsList,appStoreId} from '../src/catalog.mjs'
import {refresh,platformAssets} from '../src/refresh.mjs'
import {inspectPngBuffer, extractPngLinks, verifyAllLogos, fetchLogo} from '../src/logos.mjs'
import {extractPreviewCandidates, isValidPreviewImage, discoverPreviews} from '../src/previews.mjs'
import {parseIssueBody} from '../src/parse-issue.mjs'
import {inferLabel, pickReleaseAsset, enrichFromSource} from '../src/add-app.mjs'

const root = process.env.CHECK_PUBLISH ? '_site/' : 'site/'
const read = file => readFileSync(root+file,'utf8')
const app = catalogs.windows[0]
test('release signatures follow their package platform and shared checksums remain available',()=>{
  const names = ['sky-win64.exe','sky-win64.exe.asc','sky.AppImage.asc','sky.dmg.sig','sky.apk.sha256','SHA256SUMS.asc','sky-checksums.txt']
  const files = os=>platformAssets(names.map(name=>({name})),os).map(a=>a.name)
  assert.deepEqual(files('windows'),[names[0],names[1],...names.slice(5)])
  assert.deepEqual(files('macos'),[names[3],...names.slice(5)])
  assert.deepEqual(files('android'),[names[4],...names.slice(5)])
})
test('contributors are available without a client-side API request',()=>{
  const page = read('contributors.html')
  const readme = readFileSync('README.md','utf8')
  assert.ok(!readme.includes('## Repository map'))
  assert.ok(!readme.includes('## JSON API'))
  assert.ok(readme.includes('## Contributors'))
  for(const login of JSON.parse(readFileSync('data/contributors.json','utf8'))) {
    assert.ok(page.includes('href="https://github.com/'+login+'"'))
    assert.ok(page.includes('@'+login))
    assert.ok(readme.includes('@'+login))
  }
  assert.ok(!page.includes('loadPeople'))
  assert.ok(page.includes('class="peopleLink" aria-current="page"'))
})
test('platform previews and API use alphabetical catalog order',()=>{
  const home = read('index.html')
  for (const [os,apps] of Object.entries(catalogs)) {
    const sorted = [...apps].sort((a,b)=>a.name.localeCompare(b.name,'en'))
    const feed = JSON.parse(read('api/v1/'+os+'.json'))
    assert.deepEqual(feed.apps.map(a=>a.icon),sorted.map(a=>a.icon))
    const preview=home.split('data-shelf="'+os+'"')[1].split('</a>\n    </div>')[0]
    const links=[...preview.matchAll(/href="([^"]+)"/g)].map(m=>m[1]).filter(link=>link.startsWith(os+'/'))
    assert.deepEqual(links,sorted.slice(0,4).map(a=>os+'/'+a.icon+'.html'))
    const guide=readFileSync(os+'/README.md','utf8')
    for (const app of apps) assert.ok(guide.includes('icons/'+app.icon+'.png'))
  }
})
test('an API outage keeps previous stars and a missing file loses its button',async()=>{
  const key = 'windows/'+app.icon
  const previous = {checkedAt:'2026-10-01',apps:{[key]:{source:app.source,stars:42}}}
  const request = async url => {
    if (url.startsWith('https://api.github.com/')) throw Error('offline')
    return new Response(null,{status:url===app.download?404:200})
  }
  const snapshot = await refresh({windows:[app]},previous,request)
  const info = snapshot.apps[key]
  assert.equal(info.stars,42)
  assert.equal(info.stale,previous.checkedAt)
  assert.ok(blockedDownload(app,info))
  assert.ok(!blockedDownload({...app,download:'https://example.org/new'},info))
  await assert.rejects(refresh({windows:[app]},previous,async()=>{throw Error('offline')}),/Network unavailable/)
})
test('refresh supports GitLab metadata and falls back to Range GET when HEAD returns 403',async()=>{
  const glApp = catalogs.windows.find(a=>a.icon==='inkscape')
  const request = async (url, opts={}) => {
    if (url.includes('gitlab.com/api/v4/projects/')) {
      return new Response(JSON.stringify({
        star_count: 1234,
        forks_count: 456,
        archived: false,
        created_at: '2015-01-01T00:00:00Z',
        last_activity_at: '2026-12-01T00:00:00Z',
        topics: ['svg','vector'],
        license: {key: 'gpl-2.0'}
      }), {status: 200, headers: {'content-type': 'application/json'}})
    }
    if (opts.method === 'HEAD' && url === glApp.website) return new Response(null, {status: 403})
    return new Response(null, {status: 200})
  }
  const snapshot = await refresh({windows:[glApp]}, {checkedAt:'2026-10-01',apps:{}}, request)
  const info = snapshot.apps['windows/inkscape']
  assert.equal(info.stars, 1234)
  assert.equal(info.forks, 456)
  assert.equal(info.license, 'GPL-2.0')
  assert.equal(info.http.website, 200)
})
test('reject a direct mobile file labeled as a store listing',()=>{
  assert.throws(()=>validate([{...catalogs.android[0],label:'Google Play'}],'android'),/Store label/)
})
test('reject duplicates, missing artwork and unsafe links',()=>{
  assert.throws(()=>validate([app,app],'windows'),/Duplicate/)
  for(const patch of [{icon:'missing-artwork'},{download:'http://example.org/'},{download:app.source},{source:'javascript:alert(1)'}])
    assert.throws(()=>validate([{...app,...patch}],'windows'))
})
test('distinguish missing, blocked, and unchecked links',()=>{
  const info = {...app,http:{website:403,source:200,download:404}}
  assert.match(warnings(app,info).join(' '),/blocked.*missing/)
  assert.match(warnings({...app,website:'https://example.org/'},info)[0],/Not checked/)
})
test('every catalog entry has a verified license or snapshot license and valid version',()=>{
  const snapshot = JSON.parse(readFileSync('data/snapshot.json','utf8'))
  for (const [os, apps] of Object.entries(catalogs)) {
    for (const a of apps) {
      const snap = snapshot.apps[os+'/'+a.icon]
      assert.ok(a.license || snap?.license, 'Missing license for '+os+'/'+a.icon)
      if (a.version && a.download.includes('/releases/download/')) {
        assert.ok(a.download.includes(a.version), 'Version mismatch in download URL for '+os+'/'+a.icon)
      }
      const tags = appTags(a).map(t=>t.label)
      assert.ok(tags.includes('Open Source'))
    }
  }
})
for(const [os,apps] of Object.entries(catalogs)){
  test(os+' listings match catalog and use unified Open Source / Free / Paid tags',()=>{
    const page = read(os+'/index.html')
    const guide = readFileSync(os+'/README.md','utf8')
    assert.equal(page.match(/<article /g)?.length, apps.length)
    assert.ok(!page.includes('Outside store'))
    assert.ok(!guide.includes('Outside store'))
    assert.ok(guide.includes('badges/free.svg'))
    assert.ok(guide.includes('badges/oss.svg'))
    for(const a of apps) {
      assert.ok(page.includes('data-name="'+a.name+'"'))
      assert.equal(readFileSync(root+'icons/'+a.icon+'.png').toString('hex',0,8),'89504e470d0a1a0a')
  const profileHtml = read(os+'/'+a.icon+'.html')
      assert.ok(!profileHtml.includes('Outside store'))
      assert.ok(profileHtml.includes('>Open Source<'))
      assert.ok(!profileHtml.includes('>See source<'))
    }
  })
}
test('static JSON API files exist and reflect catalog, updates and logos',()=>{
  const apiIndex = JSON.parse(read('api/index.json'))
  const catalogApi = JSON.parse(read('api/v1/catalog.json'))
  const updatesApi = JSON.parse(read('api/v1/updates.json'))
  const logosApi = JSON.parse(read('api/v1/logos.json'))
  const categoriesApi = JSON.parse(read('api/v1/categories.json'))
  assert.equal(apiIndex.schemaVersion, 1)
  assert.equal(apiIndex.endpoints.appPattern, 'api/v1/apps/{platform}/{icon}.json')
  assert.equal(catalogApi.totalApps, Object.values(catalogs).reduce((n, list)=>n+list.length, 0))
  assert.ok(Array.isArray(updatesApi.outdated) && Array.isArray(updatesApi.broken))
  assert.equal(logosApi.missing.length, 0)
  assert.equal(logosApi.invalid.length, 0)
  assert.ok(categoriesApi.categories.length > 0)
  for (const os of Object.keys(catalogs)) {
    const plat = JSON.parse(read(`api/v1/${os}.json`))
    assert.equal(plat.count, catalogs[os].length)
    assert.equal(plat.apps.length, catalogs[os].length)
    for (const entry of plat.apps) {
      assert.ok(Array.isArray(entry.previews))
      const appDetail = JSON.parse(read(entry.apiUrl))
      assert.equal(appDetail.id, entry.id)
      assert.ok(Array.isArray(appDetail.release.assets))
      assert.ok(Array.isArray(appDetail.related))
    }
  }
})
test('preview discovery filters sponsor/icon noise, validates images, and gathers App Store screenshots',async()=>{
  assert.equal(appStoreId('https://apps.apple.com/app/kiwix/id997079563'), '997079563')
  const html = `
    <meta property="og:image" content="https://example.org/images/hero-shot.png">
    <img src="/assets/screenshot-main.png" alt="Main workspace">
    <img src="/contribute/sponsor-lockup.png" alt="Sponsor">
    <img src="/img/app-icon.png" alt="App icon">
  `
  const found = extractPreviewCandidates(html, 'https://example.org/')
  assert.ok(found.includes('https://example.org/assets/screenshot-main.png'))
  assert.ok(found.includes('https://example.org/images/hero-shot.png'))
  assert.ok(!found.some(u => u.includes('sponsor-lockup') || u.includes('app-icon')))
  const validHead = async () => new Response(null, {status: 200, headers: {'content-type': 'image/png', 'content-length': '25000'}})
  assert.equal(await isValidPreviewImage('https://example.org/shot.png', validHead), true)
  const tinyHead = async () => new Response(null, {status: 200, headers: {'content-type': 'image/png', 'content-length': '512'}})
  assert.equal(await isValidPreviewImage('https://example.org/tiny.png', tinyHead), false)
  const iosSample = catalogs.ios[0]
  const discovered = await discoverPreviews({...iosSample, preview: undefined, previews: undefined}, 'ios', async url => {
    if (url.startsWith('https://itunes.apple.com/lookup')) {
      return new Response(JSON.stringify({results: [{screenshotUrls: ['https://is1-ssl.mzstatic.com/shot1.png', 'https://is1-ssl.mzstatic.com/shot2.png']}]}), {status: 200})
    }
    if (url === iosSample.website) return new Response('', {status: 404})
    return new Response(null, {status: 200, headers: {'content-type': 'image/png', 'content-length': '42000'}})
  })
  assert.deepEqual(discovered, ['https://is1-ssl.mzstatic.com/shot1.png', 'https://is1-ssl.mzstatic.com/shot2.png'])
})
test('refresh captures release notes, official assets, open issues and multi-screenshot profile gallery',async()=>{
  const ghApp = catalogs.windows.find(a=>a.icon==='obs')
  const snap = await refresh({windows:[ghApp]}, {checkedAt:'2026-10-01', apps:{}}, async url => {
    if (url.endsWith('/repos/obsproject/obs-studio')) {
      return new Response(JSON.stringify({
        stargazers_count: 99,
        forks_count: 10,
        open_issues_count: 42,
        default_branch: 'master',
        language: 'C',
        created_at: '2013-01-01T00:00:00Z',
        pushed_at: '2026-12-01T00:00:00Z',
        topics: ['video'],
        license: {spdx_id: 'GPL-2.0'}
      }), {status: 200})
    }
    if (url.endsWith('/releases/latest')) {
      return new Response(JSON.stringify({
        tag_name: '33.1.0',
        name: 'OBS Studio 33.1.0',
        published_at: '2026-12-10T00:00:00Z',
        body: '## Highlights\n- Improved encoder stability',
        assets: [{name: 'OBS-Studio-33.1.0-Windows-x64-Installer.exe', browser_download_url: 'https://github.com/obsproject/obs-studio/releases/download/33.1.0/OBS-Studio-33.1.0-Windows-x64-Installer.exe', size: 134217728, download_count: 5000}]
      }), {status: 200})
    }
    return new Response(null, {status: 200})
  })
  const entry = snap.apps['windows/obs']
  assert.equal(entry.openIssues, 42)
  assert.equal(entry.defaultBranch, 'master')
  assert.equal(entry.latestTag, '33.1.0')
  assert.match(entry.latestNotes, /Improved encoder stability/)
  assert.equal(entry.latestAssets.length, 1)
  assert.ok(previewsList(ghApp).length >= 2)
  const obsHtml = read('windows/obs.html')
  assert.ok(obsHtml.includes('class="gallery"'))
  assert.ok(obsHtml.includes('class="galThumbs"'))
  assert.ok(obsHtml.includes('data-api="../api/v1/apps/windows/obs.json"'))
  assert.ok(read('ios/kiwix.html').includes('class="releaseNotes"'))
})
test('logo verifier and PNG link extractor validate headers and extract highest size',async()=>{
  const report = verifyAllLogos(catalogs, root+'icons')
  assert.equal(report.missing.length, 0)
  assert.equal(report.invalid.length, 0)
  assert.equal(inspectPngBuffer(Buffer.from('not-a-png')), null)
  const links = extractPngLinks('<link rel="icon" sizes="32x32" href="/a.png"><link rel="apple-touch-icon" sizes="180x180" href="/b.png">', 'https://example.org/')
  assert.deepEqual(links, ['https://example.org/b.png', 'https://example.org/a.png'])
  const validPng = readFileSync(root+'icons/obs.png')
  const fetched = await fetchLogo({website:'https://obsproject.com/', source:'https://github.com/obsproject/obs-studio'}, null, async url => {
    if (url === 'https://obsproject.com/') return new Response('<link rel="icon" sizes="128x128" href="/logo.png">', {status:200, headers:{'content-type':'text/html'}})
    return new Response(validPng, {status:200, headers:{'content-type':'image/png'}})
  })
  assert.ok(fetched && fetched.width > 0 && fetched.sha256.length === 64)
})
test('issue parser and add-app helpers infer labels, pick release assets, and enrich metadata',async()=>{
  const parsed = parseIssueBody(`
**App and platform**
IINA for macOS
**Official website**
https://iina.io/
**Source code and license**
https://github.com/iina/iina (GPL-3.0)
**Official installer, store listing or download page**
https://github.com/iina/iina/releases/download/v1.5.2/IINA.v1.5.2.dmg
**What does it help you do?**
Play videos cleanly on macOS.
  `)
  assert.equal(parsed.platform, 'macos')
  assert.equal(parsed.name, 'IINA')
  assert.equal(parsed.license, 'GPL-3.0')
  assert.equal(inferLabel('https://example.org/app-x64.msi'), 'MSI · x64')
  assert.equal(inferLabel('https://apps.apple.com/app/id123'), 'App Store')
  const picked = pickReleaseAsset([{name:'app-linux.tar.gz'},{name:'app-win-x64.exe'},{name:'app-arm64.exe'}], 'windows')
  assert.equal(picked?.name, 'app-win-x64.exe')
  const macPicked = pickReleaseAsset([{name:'HandBrake-1.11.2-arm64-Win_GUI.zip'},{name:'HandBrake-1.11.2.dmg'}], 'macos')
  assert.equal(macPicked?.name, 'HandBrake-1.11.2.dmg')
  const enriched = await enrichFromSource({platform:'macos', source:'https://github.com/example/macapp'}, async url => {
    if (url.endsWith('/releases/latest')) return new Response(JSON.stringify({tag_name:'v2.1.0', assets:[{name:'MacApp.dmg', browser_download_url:'https://github.com/example/macapp/releases/download/v2.1.0/MacApp.dmg'}]}), {status:200})
    return new Response(JSON.stringify({name:'MacApp', description:'Tidy tool', homepage:'https://macapp.example', license:{spdx_id:'MIT'}}), {status:200})
  })
  assert.equal(enriched.label, 'DMG')
  assert.equal(enriched.version, '2.1.0')
  assert.equal(enriched.license, 'MIT')
})
test('SEO, web manifest, favicon, header star badge, and clean footer are present on generated pages',()=>{
  const home = read('index.html')
  assert.ok(existsSync(root+'robots.txt'))
  assert.ok(existsSync(root+'sitemap.xml'))
  assert.ok(existsSync(root+'manifest.webmanifest'))
  assert.ok(existsSync(root+'assets/favicon.svg'))
  assert.ok(existsSync(root+'assets/icon-192.png'))
  assert.ok(existsSync(root+'assets/fonts/ibm-plex-sans-400.woff2'))
  assert.ok(home.includes('rel="canonical"'))
  assert.ok(home.includes('property="og:title"'))
  assert.ok(home.includes('class="ghStar"'))
  assert.ok(!home.includes('class="footerMark"'))
  assert.ok(!home.includes('JSON API'))
  assert.ok(!home.includes('Cabin Sketch'))
  assert.ok(read('windows/index.html').includes('Education ('))
  assert.ok(read('windows/index.html').includes('Development ('))
  assert.ok(read('windows/index.html').includes('class="quickPill"'))
  assert.ok(read('windows/obs.html').includes('class="topicChip"'))
  assert.ok(read('macos/index.html').includes('Education ('))
  assert.ok(read('android/index.html').includes('Education ('))
  assert.ok(read('ios/index.html').includes('Education ('))
})
for(const path of ['index.html','404.html','contributors.html','terms.html','copyright.html','privacy.html',...Object.keys(catalogs).map(os=>os+'/index.html'),...Object.entries(catalogs).flatMap(([os,apps])=>apps.map(a=>os+'/'+a.icon+'.html'))]){
  test(path+' has unique IDs, CSP-safe markup, and working internal links',()=>{
    const page = read(path)
    const ids = [...page.matchAll(/ id="([^"]+)"/g)].map(m=>m[1])
    assert.equal(ids.length,new Set(ids).size)
    assert.ok(!page.includes('{{'))
    assert.ok(!/ style="/i.test(page), 'Inline style attribute violates CSP')
    for(const [,url] of page.matchAll(/(?:src|href)="([^"]+)"/g)) {
      if (url.startsWith('https://')) continue
      const [pathAndQuery,fragment]=url.split('#')
      const [file]=pathAndQuery.split('?')
      const target = file ? resolve(root,dirname(path),file) : resolve(root,path)
      assert.ok(existsSync(target),url)
      if(fragment && !/^(?:c|q)=/.test(fragment)) assert.ok(readFileSync(target,'utf8').includes('id="'+fragment+'"'),fragment)
    }
  })
}
