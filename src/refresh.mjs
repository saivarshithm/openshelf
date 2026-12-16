// Only run against reviewed data on the default branch. No requests on PR builds.
import {writeFileSync} from 'node:fs'
import {updateTrends} from './trending.mjs'
import {pathToFileURL} from 'node:url'
import {catalogs, github, gitlab, json, isFile, previewsList, appStoreId} from './catalog.mjs'

const UA = 'OpenShelf-LinkCheck/1.0 (+https://github.com/saivarshithm/openshelf)'

function summarizeNotes(raw) {
  if (!raw) return null
  const clean = String(raw)
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/^#+\s*/gm, '')
    .replace(/\r?\n{2,}/g, '\n')
    .trim()
  if (!clean) return null
  return clean.length > 420 ? clean.slice(0, 417).trimEnd() + '…' : clean
}

export function platformAssets(assets, os) {
  if (!Array.isArray(assets)) return []
  const keep = a => {
    // Sidecars belong to the same platform as the package they sign.
    const file = (a.name || '').toLowerCase().replace(/\.(?:sig|asc)$/, '')
    if (/(?:^|[-_])(?:checksums?|sha(?:256|512)(?:sums?)?)(?:\.txt)?$/.test(file)) return true
    const n = file.replace(/\.(?:sha256|sha512|checksum)s?$/, '')
    if (os === 'windows') return /\.(exe|msi|msixbundle|zip)$/i.test(n) && !/(mac|darwin|linux|ubuntu|appimage|dmg|apk|deb|rpm)/i.test(n)
    if (os === 'macos') return /\.(dmg|pkg|zip)$/i.test(n) && !/(win32|win64|windows|win[_-]|linux|ubuntu|exe|msi|apk|deb|rpm)/i.test(n)
    if (os === 'android') return /\.apk$/i.test(n)
    if (os === 'ios') return /\.ipa$/i.test(n)
    return false
  }
  return assets
    .filter(keep)
    .slice(0, 6)
    .map(a => ({name: a.name, size: a.size || 0, url: a.browser_download_url}))
}

export async function refresh(data,previous,request = fetch) {
const apps = {}
const queue = Object.entries(data).flatMap(([os,list])=>list.map(app=>({...app,os})))
const urls = new Map()
const checkedAt = new Date().toISOString()

async function inspect(url) {
  try {
    let response = await request(url,{method:'HEAD', headers:{'User-Agent':UA, Accept:'*/*'}, signal:AbortSignal.timeout(12000)})
    if (response.status === 403 || response.status === 405) {
      await response.body?.cancel?.()
      response = await request(url,{method:'GET', headers:{'User-Agent':UA, Accept:'*/*', Range:'bytes=0-0'}, signal:AbortSignal.timeout(12000)})
    }
    await response.body?.cancel?.()
    if (response.url && !response.url.startsWith('https://')) return {code:0, downgrade:true}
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
    const gl = gitlab(app.source)
    const storeId = appStoreId(app.download)
    const info = {source:app.source,website:app.website,download:app.download,stars:null,http:{}}
    if (repo) {
      const headers = process.env.GITHUB_TOKEN ? {Authorization:'Bearer '+process.env.GITHUB_TOKEN, 'User-Agent':UA} : {'User-Agent':UA}
      try {
        const r = await request('https://api.github.com/repos/'+repo,{headers,signal:AbortSignal.timeout(10000)})
        if (!r.ok) throw Error('API '+r.status)
        const data = await r.json()
        if (!Number.isSafeInteger(data.stargazers_count)) throw Error('Missing star count')
        info.stars = data.stargazers_count
        info.archived = data.archived
        info.forks = data.forks_count
        if (Number.isSafeInteger(data.open_issues_count)) info.openIssues = data.open_issues_count
        if (data.default_branch) info.defaultBranch = data.default_branch
        const spdx = data.license?.spdx_id
        info.license = (!spdx || spdx === 'NOASSERTION') ? (app.license || null) : spdx
        info.language = data.language
        info.created = data.created_at
        info.pushed = data.pushed_at
        info.topics = data.topics
      } catch {
        if (old?.source === app.source) {
          for (const field of ['stars','forks','openIssues','defaultBranch','license','language','topics','created','pushed','archived']) info[field]=old[field]
          info.stale = old.stale || previous.checkedAt
        }
        if (!info.license && app.license) info.license = app.license
      }
      try {
        const latest = await request('https://api.github.com/repos/'+repo+'/releases/latest',{headers,signal:AbortSignal.timeout(10000)})
        if (!latest.ok && latest.status!==404) throw Error('Release lookup unavailable')
        if (latest.ok) {
          const release = await latest.json()
          if (release.tag_name) info.latestTag = release.tag_name
          if (release.name && release.name !== release.tag_name) info.latestName = release.name
          if (release.published_at) info.latestDate = release.published_at
          const notes = summarizeNotes(release.body)
          if (notes) info.latestNotes = notes
          const assets = platformAssets(release.assets, app.os)
          if (assets.length) info.latestAssets = assets
          if (app.download.startsWith(app.source+'/releases/download/')) {
            info.newRelease = !release.assets?.some(asset=>asset.browser_download_url===app.download)
          }
        }
      } catch {
        if (old?.source === app.source) {
          info.releaseStale = true
          for (const f of ['latestTag','latestName','latestDate','latestNotes','latestAssets','newRelease']) {
            if (old[f] !== undefined) info[f] = old[f]
          }
        }
      }
    } else if (gl) {
      try {
        const apiBase = 'https://'+gl.host+'/api/v4/projects/'+encodeURIComponent(gl.project)
        const r = await request(apiBase+'?license=true',{headers:{'User-Agent':UA},signal:AbortSignal.timeout(10000)})
        if (!r.ok) throw Error('GitLab API '+r.status)
        const data = await r.json()
        if (Number.isSafeInteger(data.star_count)) info.stars = data.star_count
        if (Number.isSafeInteger(data.forks_count)) info.forks = data.forks_count
        info.archived = Boolean(data.archived)
        info.license = data.license?.key?.toUpperCase() || app.license || null
        info.created = data.created_at
        info.pushed = data.last_activity_at
        info.topics = Array.isArray(data.topics) ? data.topics : data.tag_list
        try {
          const relRes = await request(apiBase+'/releases?per_page=1',{headers:{'User-Agent':UA},signal:AbortSignal.timeout(8000)})
          if (relRes.ok) {
            const rels = await relRes.json()
            const rel = Array.isArray(rels) ? rels[0] : null
            if (rel?.tag_name) info.latestTag = rel.tag_name
            if (rel?.released_at) info.latestDate = rel.released_at
            const notes = summarizeNotes(rel?.description)
            if (notes) info.latestNotes = notes
          }
        } catch { /* ignore gitlab release error */ }
      } catch {
        if (old?.source === app.source) {
          for (const field of ['stars','forks','license','language','topics','created','pushed','archived','latestTag','latestDate','latestNotes']) info[field]=old[field]
          info.stale = old.stale || previous.checkedAt
        }
        if (!info.license && app.license) info.license = app.license
      }
    } else if (app.license) {
      info.license = app.license
    }

    if (storeId) {
      try {
        const storeRes = await request('https://itunes.apple.com/lookup?id='+storeId,{headers:{'User-Agent':UA},signal:AbortSignal.timeout(10000)})
        if (storeRes.ok) {
          const storeData = await storeRes.json()
          const item = storeData.results?.[0]
          if (item) {
            if (item.version) info.latestTag = info.latestTag || item.version
            if (item.currentVersionReleaseDate) info.latestDate = info.latestDate || item.currentVersionReleaseDate
            if (item.releaseNotes && !info.latestNotes) info.latestNotes = summarizeNotes(item.releaseNotes)
            if (Number.isFinite(item.averageUserRating)) info.storeRating = Number(item.averageUserRating.toFixed(1))
            if (Number.isSafeInteger(item.userRatingCount)) info.storeRatingCount = item.userRatingCount
            const shots = [...new Set([...(item.screenshotUrls || []), ...(item.ipadScreenshotUrls || [])])].filter(u => u.startsWith('https://')).slice(0, 6)
            if (shots.length) info.storeScreenshots = shots
          }
        }
      } catch {
        if (old?.storeScreenshots) info.storeScreenshots = old.storeScreenshots
      }
    }

    for (const key of ['website','download','source']) {
      const result = await check(app[key])
      info.http[key] = result.code
      if (key === 'download' && result.html && isFile(app) && result.code === 200) info.mismatch = true
    }
    const allPreviews = previewsList(app)
    if (allPreviews.length) {
      const previewCodes = []
      for (const pUrl of allPreviews) {
        const pr = await check(pUrl)
        previewCodes.push(pr.code)
      }
      info.http.preview = previewCodes[0]
      info.http.previews = previewCodes
    }
    apps[key] = info
  }
}
await Promise.all(Array.from({length:5},worker))
if (!Object.values(apps).some(a=>a.http.website===200)) throw Error('Network unavailable, keeping prior snapshot')
const result = {checkedAt, apps}
if (Number.isSafeInteger(previous.repoStars)) result.repoStars = previous.repoStars
return result
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const previous = json('data/snapshot.json')
  const updated = await refresh(catalogs, previous)
  await updateTrends(updated)
  const repository = process.env.GITHUB_REPOSITORY || 'saivarshithm/openshelf'
  const headers = process.env.GITHUB_TOKEN ? {Authorization:'Bearer '+process.env.GITHUB_TOKEN, 'User-Agent':UA} : {'User-Agent':UA}
  try {
    const repoRes = await fetch('https://api.github.com/repos/'+repository, {headers, signal:AbortSignal.timeout(10000)})
    if (repoRes.ok) {
      const repoJson = await repoRes.json()
      if (Number.isSafeInteger(repoJson.stargazers_count)) updated.repoStars = repoJson.stargazers_count
    }
  } catch { /* Keep prior repoStars. */ }
  writeFileSync('data/snapshot.json', JSON.stringify(updated,null,2)+'\n')
  // Fetch at build time so custom domains and offline readers see the same list.
  try {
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
