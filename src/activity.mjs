import {catalogs,github,gitlab} from './catalog.mjs'

const day = 86400000
const date = value => typeof value==='string' && Number.isFinite(Date.parse(value))
  ? new Date(value).toISOString() : null

export function activityFor(app, snapshot, key, history) {
  const saved = snapshot.apps[key]
  const info = saved?.source===app.source ? saved : {}
  const observedAt = date(info.stale || snapshot.checkedAt)
  const pushed = date(info.pushed)
  const age = pushed && observedAt ? Date.parse(observedAt)-Date.parse(pushed) : null
  const activity = info.archived ? 'Archived'
    : age===null || age<0 ? 'Activity unknown'
    : age<=90*day ? 'Activity within 90 days'
    : age<=365*day ? 'Activity within a year' : 'No activity in over a year'
  const series = []
  for (const sample of history) {
    const stars=sample.stars[app.source]
    const at=date(sample.at)
    if (at && Number.isSafeInteger(stars) && stars>=0 && (!series.length || at>series.at(-1).at))
      series.push({at,stars})
  }
  return {activity,observedAt,stale:Boolean(info.stale),lastActivity:pushed,
    provider:github(app.source)?'GitHub':gitlab(app.source)?'GitLab':null,
    releaseDate:date(info.latestDate),releaseTag:info.latestTag || null,
    releaseStale:Boolean(info.releaseStale || info.stale),series}
}

export function activityFeed(snapshot,history) {
  const apps={}, releases=[]
  for (const [os,list] of Object.entries(catalogs)) {
    for (const app of list) {
      const key=os+'/'+app.icon
      const item=activityFor(app,snapshot,key,history)
      apps[key]=item
      if (item.releaseDate) releases.push({id:key,name:app.name,platform:os,category:app.category,
        publishedAt:item.releaseDate,tag:item.releaseTag,stale:item.releaseStale,profileUrl:key+'.html'})
    }
  }
  releases.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt))
  return {schemaVersion:1,checkedAt:snapshot.checkedAt,apps,releases}
}
