import {catalogs, github, json} from './catalog.mjs'
import {writeFileSync} from 'node:fs'

const sources = new Set(Object.values(catalogs).flat().map(a=>a.source).filter(github))
const valid = n=>Number.isSafeInteger(n) && n>=0
const week = 7*86400000

export function historyFor(snapshot, previous) {
  const stars = {}
  for (const a of Object.values(snapshot.apps)) {
    if (sources.has(a.source) && !a.stale && valid(a.stars)) stars[a.source]=a.stars
  }
  const now=Date.parse(snapshot.checkedAt)
  const history=[]
  for (const item of previous.slice(-200)) {
    const time=Date.parse(item?.at)
    if (!(time>=now-week && time<now) || time<=Date.parse(history.at(-1)?.at)) continue
    const counts={}
    for (const key of sources) if (valid(item?.stars?.[key])) counts[key]=item.stars[key]
    if (Object.keys(counts).length) history.push({at:new Date(time).toISOString(), stars:counts})
  }
  if (Object.keys(stars).length) history.push({at:snapshot.checkedAt, stars})
  return history
}

export async function updateTrends(snapshot) {
  let previous=json('data/trends.json')
  try {
    const response=await fetch('https://saivarshithm.dev/openshelf/api/v1/star-history.json',{
      signal:AbortSignal.timeout(10000), redirect:'error'
    })
    if (!response.ok) throw Error('HTTP '+response.status)
    const saved=await response.json()
    if (Array.isArray(saved) && saved.length) previous=saved
  } catch (err) { console.warn('Using bundled trend history:',err.message) }
  writeFileSync('data/trends.json',JSON.stringify(historyFor(snapshot,previous),null,2)+'\n')
}

export function leaderboard(history, lists=catalogs) {
  const first=history[0], last=history.at(-1)
  const result={schemaVersion:1, source:'GitHub API',metric:'netStars',from:first?.at??null,to:last?.at??null,platforms:{}}
  for (const [os,apps] of Object.entries(lists)) {
    const rows=[]
    for (const {name,category,icon,source} of apps) {
      const before=first?.stars[source], stars=last?.stars[source]
      if (valid(before) && valid(stars) && stars>before)
        rows.push({name,category,icon,source,stars,gain:stars-before})
    }
    result.platforms[os]=rows.sort((a,b)=>b.gain-a.gain || a.name.localeCompare(b.name,'en'))
  }
  return result
}
