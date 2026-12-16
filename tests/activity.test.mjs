import test from 'node:test'
import assert from 'node:assert/strict'
import {activityFor} from '../src/activity.mjs'
import {json} from '../src/catalog.mjs'

const source='https://github.com/example/project'
const sample=(info,series=[])=>activityFor({source},{checkedAt:'2026-12-16',apps:{a:{source,...info}}},'a',series)
test('project activity distinguishes missing data, old pushes, and archives',()=>{
  assert.equal(sample({}).activity,'Activity unknown')
  assert.equal(sample({source:'https://github.com/other/app',archived:true}).activity,'Activity unknown')
  assert.equal(sample({archived:true,pushed:'2026-12-15'}).activity,'Archived')
  assert.equal(sample({pushed:'2025-01-01'}).activity,'No activity in over a year')
  assert.equal(sample({pushed:'2026-12-15'}).activity,'Activity within 90 days')
  assert.equal(sample({releaseStale:true}).releaseStale,true)
})
test('history keeps declines and zero, skips missing and duplicate samples',()=>{
  const series=[3,null,0,2].map((stars,i)=>({at:'2026-12-'+[10,11,12,12][i],stars:{[source]:stars}}))
  assert.deepEqual(sample({},series).series.map(p=>p.stars),[3,0])
})
test('release feed is ordered newest first and covers the generated profiles',()=>{
  const root=process.env.CHECK_PUBLISH?'_site/':'site/'
  const feed=json(root+'api/v1/activity.json')
  assert.equal(Object.keys(feed.apps).length,json(root+'api/v1/catalog.json').apps.length)
  for(const [i,item] of feed.releases.entries()){
    assert.equal(feed.apps[item.id].releaseDate,item.publishedAt)
    if(i)assert.ok(item.publishedAt<=feed.releases[i-1].publishedAt)
  }
})
