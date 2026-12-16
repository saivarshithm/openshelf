import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, existsSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {catalogs,validate,isFile,warnings,blockedDownload} from '../src/catalog.mjs'
import {refresh} from '../src/refresh.mjs'

const root = process.env.CHECK_PUBLISH ? '_site/' : 'site/'
const read = file => readFileSync(root+file,'utf8')
const app = catalogs.windows[0]
test('contributors are available without a client-side API request',()=>{
  const page = read('contributors.html')
  for(const login of JSON.parse(readFileSync('data/contributors.json','utf8'))) {
    assert.ok(page.includes('href="https://github.com/'+login+'"'))
    assert.ok(page.includes('@'+login))
  }
  assert.ok(!page.includes('loadPeople'))
  assert.ok(page.includes('class="peopleLink" aria-current="page"'))
})
test('featured apps match the Windows favorites in the guide',()=>{
  const home = read('index.html')
  const guide = readFileSync('windows/README.md','utf8')
  for (const id of ['obs','sharex','zed','libreoffice','mpv','vscodium']) {
    assert.ok(home.includes('href="windows/'+id+'.html"'))
    assert.ok(guide.split('\n').some(row=>row.includes('icons/'+id+'.png') && row.includes('badges/star.svg')))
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
for(const [os,apps] of Object.entries(catalogs)){
  test(os+' listings match catalog and tag only direct mobile files',()=>{
    const page = read(os+'/index.html')
    assert.equal(page.match(/<article /g)?.length, apps.length)
    assert.equal(page.match(/class="tag"/g)?.length || 0,['ios','android'].includes(os)?apps.filter(isFile).length:0)
    for(const a of apps) {
      assert.ok(page.includes('data-name="'+a.name+'"'))
      assert.equal(readFileSync(root+'icons/'+a.icon+'.png').toString('hex',0,8),'89504e470d0a1a0a')
    }
  })
}
for(const path of ['index.html','contributors.html','terms.html','copyright.html','privacy.html',...Object.keys(catalogs).map(os=>os+'/index.html'),...Object.entries(catalogs).flatMap(([os,apps])=>apps.map(a=>os+'/'+a.icon+'.html'))]){
  test(path+' has unique IDs and working internal links',()=>{
    const page = read(path)
    const ids = [...page.matchAll(/ id="([^"]+)"/g)].map(m=>m[1])
    assert.equal(ids.length,new Set(ids).size)
    assert.ok(!page.includes('{{'))
    for(const [,url] of page.matchAll(/(?:src|href)="([^"]+)"/g)) {
      if (url.startsWith('https://')) continue
      const [file,fragment]=url.split('#')
      const target = file ? resolve(root,dirname(path),file) : resolve(root,path)
      assert.ok(existsSync(target),url)
      if(fragment) assert.ok(readFileSync(target,'utf8').includes('id="'+fragment+'"'),fragment)
    }
  })
}
