// Only run against reviewed data on the default branch. No requests on PR builds.
import {writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {catalogs, github, json, isFile} from './catalog.mjs'

export async function refresh(data,previous,request = fetch) {
const apps = {}
const queue = Object.entries(data).flatMap(([os,list])=>list.map(app=>({...app,os})))
const urls = new Map()
const checkedAt = new Date().toISOString()

async function inspect(url) {
  try {
    const response = await request(url,{method:'HEAD', signal:AbortSignal.timeout(12000)})
    return {code:response.status, html:response.headers.get('content-type')?.includes('text/html')}
  } catch { return {code:0} }
}
function check(url) {
  if (!urls.has(url)) urls.set(url,inspect(url))
  return urls.get(url)
}
async function worker() {
  while (queue.length) {
    const app = queue.shift()
    const key = app.os+'/'+app.icon
    const old = previous.apps[key]
    const repo = github(app.source)
    const info = {source:app.source,website:app.website,download:app.download,stars:null,http:{}}
    if (repo) {
      const headers = process.env.GITHUB_TOKEN ? {Authorization:'Bearer '+process.env.GITHUB_TOKEN} : {}
      try {
        const r = await request('https://api.github.com/repos/'+repo,{headers,signal:AbortSignal.timeout(10000)})
        if (!r.ok) throw Error('API '+r.status)
        const data = await r.json()
        if (!Number.isSafeInteger(data.stargazers_count)) throw Error('Missing star count')
        info.stars = data.stargazers_count
        info.archived = data.archived
        info.forks = data.forks_count
        info.license = data.license?.spdx_id === 'NOASSERTION' ? null : data.license?.spdx_id
        info.language = data.language
        info.created = data.created_at
        info.pushed = data.pushed_at
        info.topics = data.topics
      } catch {
        if (old?.source === app.source) {
          for (const field of ['stars','forks','license','language','topics','created','pushed','archived']) info[field]=old[field]
          info.stale = old.stale || previous.checkedAt
        }
      }
      if (app.download.startsWith(app.source+'/releases/download/')) {
        try {
          const latest = await request('https://api.github.com/repos/'+repo+'/releases/latest',{headers,signal:AbortSignal.timeout(10000)})
          if (latest.ok) {
            const release = await latest.json()
            info.newRelease = !release.assets.some(asset=>asset.browser_download_url===app.download)
          }
        } catch { /* Keep the reviewed download unchanged. */ }
      }
    }
    for (const key of ['website','download','source']) {
      const result = await check(app[key])
      info.http[key] = result.code
      if (key === 'download' && result.html && isFile(app) && result.code === 200) info.mismatch = true
    }
    apps[key] = info
  }
}
await Promise.all(Array.from({length:5},worker))
if (!Object.values(apps).some(a=>a.http.website===200)) throw Error('Network unavailable, keeping prior snapshot')
return {checkedAt,apps}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const updated = await refresh(catalogs,json('data/snapshot.json'))
  writeFileSync('data/snapshot.json', JSON.stringify(updated,null,2)+'\n')
  // Fetch at build time so custom domains and offline readers see the same list.
  try {
    const repository = process.env.GITHUB_REPOSITORY || 'saivarshithm/openshelf'
    const headers = process.env.GITHUB_TOKEN ? {Authorization:'Bearer '+process.env.GITHUB_TOKEN} : {}
    const authors = new Set()
    for (let page=1; ;page++) {
      const response = await fetch('https://api.github.com/repos/'+repository+'/contributors?per_page=100&page='+page,
        {headers,signal:AbortSignal.timeout(10000)})
      if (!response.ok) throw Error('GitHub '+response.status)
      const rows = await response.json()
      for (const row of rows) if (row.type==='User') authors.add(row.login)
      if (rows.length<100) break
    }
    if (authors.size) writeFileSync('data/contributors.json',JSON.stringify([...authors],null,2)+'\n')
  } catch (error) {
    console.warn('Using saved contributors:',error.message)
  }
}
