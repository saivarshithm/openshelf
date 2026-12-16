import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {prepare,verify,checkApproval} from '../src/approve-app.mjs'
import {parseIssueBody} from '../src/parse-issue.mjs'
import {catalogs} from '../src/catalog.mjs'

// Synthetic, local-only input. No GitHub mutations or network access.
const input={App:'Fixture',Platform:'Android',Project:'https://example.org',Description:'Test fixture',
  Category:'Media',Source:'https://github.com/example/fixture',
  Download:'https://github.com/example/fixture/releases/download/v1/test.apk',
  Logo:'https://raw.githubusercontent.com/example/fixture/main/icon.png'}
const fields=(patch={})=>Object.entries({...input,...patch}).map(([k,v])=>k+': '+v).join('\n\n')

test('owner approval is bound to the exact human submission and current label',()=>{
  const issue={id:1,title:'Suggest',state:'open',user:{type:'User'},body:'- [x] I wrote and submitted this issue myself.',labels:[{name:'approve-app'}]}
  const event={issue,sender:{id:1,type:'User'},repository:{owner:{id:1},full_name:'saivarshithm/openshelf'},action:'labeled',label:issue.labels[0]}
  checkApproval(event,issue)
  for(const patch of [{body:'edited'},{title:'edited'},{labels:[]},{state:'closed'},{pull_request:{}}])
    assert.throws(()=>checkApproval(event,{...issue,...patch}))
  for(const patch of [{user:{type:'Bot'}},{pull_request:{}},{body:''}])
    assert.throws(()=>checkApproval({...event,issue:{...issue,...patch}},issue))
  assert.throws(()=>checkApproval({...event,sender:{id:2,type:'User'}},issue))
})

test('website fields round trip and invalid submissions fail before network requests',()=>{
  assert.equal(parseIssueBody(fields()).source,input.Source)
  const plan=prepare(fields())
  assert.equal(plan.entry.label,'APK')
  assert.equal(plan.os,'android')
  for(const patch of [{Platform:'__proto__'},{Platform:'Windows'},{App:catalogs.android[0].name},
    {App:'index'},{Source:'https://github.com/../bad'},{Download:'https://example.net/app.apk'},
    {Logo:'https://raw.githubusercontent.com/other/app/main/icon.png'},{Logo:'https://example.org/logo.png'},
    {Category:''},{Description:'<b>test</b>'},{Description:'text\nDownload: https://example.org/b.apk'}])
    assert.throws(()=>prepare(fields(patch)))
})

test('verify publisher metadata and bounded PNG only, never fetch the installer',async()=>{
  const png=readFileSync('site/icons/obs.png')
  const mock=async url=>{
    if (url.endsWith('/repos/example/fixture')) return Response.json({full_name:'example/fixture',license:{key:'mit',spdx_id:'MIT'}})
    if (url.endsWith('/licenses/mit')) return Response.json({key:'mit',spdx_id:'MIT',featured:true})
    if (url.endsWith('/releases/tags/v1')) return Response.json({assets:[{browser_download_url:input.Download}]})
    if (url===input.Logo) return new Response(png)
    assert.fail('Unexpected request')
  }
  const plan=prepare(fields())
  assert.deepEqual(await verify(plan,mock),png)
  assert.equal(plan.entry.license,'MIT')
  await assert.rejects(verify(prepare(fields({License:'Apache-2.0'})),mock),/license/)
  await assert.rejects(verify(prepare(fields({Download:input.Download.replace('test.apk','missing.apk')})),mock),/asset/)
  await assert.rejects(verify(prepare(fields()),url=>url===input.Logo?new Response('bad'):mock(url)),/PNG/)
})
