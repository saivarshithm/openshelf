import {test} from 'node:test'
import assert from 'node:assert/strict'
import {historyFor,leaderboard} from '../src/trending.mjs'
import {json,catalogs} from '../src/catalog.mjs'

test('only comparable gains rank, with the category of each listing',()=>{
  const apps=['a','b','c','d'].map(source=>({source,name:source,category:'Files'}))
  const data=leaderboard([{stars:{a:2,b:3,c:100}},{stars:{a:8,b:11,c:99,d:300}}],{ios:apps,android:[{...apps[0],category:'Tools'}]})
  assert.deepEqual(data.platforms.ios.map(x=>x.gain),[8,6])
  assert.equal(data.platforms.android[0].category,'Tools')
  assert.deepEqual(leaderboard([],{ios:apps}).platforms.ios,[])
})

test('ignore stale counts, future observations, unrelated URLs and old baselines',()=>{
  const source='https://github.com/ip7z/7zip'
  const history=['01','07','11'].map(day=>({at:'2026-12-'+day+'T00:00:00Z',stars:{[source]:100,unknown:999}}))
  const snap={checkedAt:'2026-12-10T00:00:00Z',apps:{one:{source,stars:103},two:{source,stars:90,stale:'old'}}}
  assert.deepEqual(historyFor(snap,history).map(p=>p.stars),[{[source]:100},{[source]:103}])
})

test('published charts use the same categories and IDs as each platform',()=>{
  const root=process.env.CHECK_PUBLISH?'_site':'site'
  const chart=json(root+'/api/v1/trending.json')
  assert.deepEqual(chart,leaderboard(json(root+'/api/v1/star-history.json')))
  for (const [os,rows] of Object.entries(chart.platforms))
    for (const row of rows) assert.ok(catalogs[os].some(app=>app.icon===row.icon && app.category===row.category))
})
