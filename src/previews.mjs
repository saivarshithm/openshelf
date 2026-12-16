import {readFileSync, writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {appStoreId, catalogs, github, platforms, previewsList, validate} from './catalog.mjs'

const UA = 'OpenShelf-PreviewTool/1.0 (+https://github.com/saivarshithm/openshelf)'
const IGNORE_IMG = /(shields\.io|badge|favicon|sprite|spacer|pixel|avatar|sponsor|donate|paypal|patreon|twitter|facebook|youtube|google-play|app-store|apple-touch-icon|\/icons?\/|contribute|partner|placeholder\.mill|competitor|floating-icon|macstadium|lockup|sitelogo|app-icon|appicon|social-media-share|audiocom-placeholder)/i
const LOGO_OR_ICON = /(logo|icon|brandmark|avatar|badge|banner-ad)/i
const GOOD_IMG = /\.(png|jpe?g|webp)(\?.*)?$/i

export function extractPreviewCandidates(html, baseUrl) {
  const found = []
  const og = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1]
  if (og) {
    try {
      const u = new URL(og.replaceAll('&amp;', '&'), baseUrl)
      if (u.protocol === 'https:' && GOOD_IMG.test(u.pathname) && !IGNORE_IMG.test(u.href) && !LOGO_OR_ICON.test(u.pathname)) found.push(u.href)
    } catch { /* ignore */ }
  }
  const tags = html.match(/<img\b[^>]*>/gi) || []
  for (const tag of tags) {
    const src = /\b(?:src|data-src)=["']([^"']+)["']/i.exec(tag)?.[1]
    if (!src || src.startsWith('data:')) continue
    const alt = /\balt=["']([^"']*)["']/i.exec(tag)?.[1] || ''
    try {
      const u = new URL(src.replaceAll('&amp;', '&'), baseUrl)
      if (u.protocol !== 'https:') continue
      if (!GOOD_IMG.test(u.pathname) || IGNORE_IMG.test(u.href)) continue
      if (LOGO_OR_ICON.test(u.pathname) || /\b(logo|icon|sponsor|partner)\b/i.test(alt)) continue
      const score = (/(screenshot|screen|preview|gallery|slide|hero|ui|demo)/i.test(u.href + ' ' + alt) ? 2 : 1)
      found.push({url: u.href, score})
    } catch { /* ignore */ }
  }
  const normalized = found.map(item => typeof item === 'string' ? {url: item, score: 1} : item)
  normalized.sort((a, b) => b.score - a.score)
  return [...new Set(normalized.map(i => i.url))]
}

export async function isValidPreviewImage(url, request = fetch) {
  try {
    let res = await request(url, {method: 'HEAD', headers: {'User-Agent': UA, Accept: 'image/*'}, signal: AbortSignal.timeout(10000)})
    if (res.status === 403 || res.status === 405) {
      await res.body?.cancel?.()
      res = await request(url, {method: 'GET', headers: {'User-Agent': UA, Accept: 'image/*', Range: 'bytes=0-0'}, signal: AbortSignal.timeout(10000)})
    }
    await res.body?.cancel?.()
    if (!res.ok) return false
    if (res.url && !res.url.startsWith('https://')) return false
    const ct = res.headers.get('content-type') || ''
    if (ct && !ct.startsWith('image/')) return false
    const len = Number(res.headers.get('content-length') || 0)
    if (len > 0 && len < 12000) return false
    return true
  } catch {
    return false
  }
}

export async function discoverPreviews(app, os, request = fetch) {
  const existing = previewsList(app).filter(u => !IGNORE_IMG.test(u) && !LOGO_OR_ICON.test(new URL(u).pathname))
  const candidates = [...existing]
  const headers = process.env.GITHUB_TOKEN ? {Authorization: 'Bearer ' + process.env.GITHUB_TOKEN, 'User-Agent': UA} : {'User-Agent': UA}

  const storeId = appStoreId(app.download)
  if (storeId) {
    try {
      const r = await request(`https://itunes.apple.com/lookup?id=${storeId}`, {headers: {'User-Agent': UA}, signal: AbortSignal.timeout(10000)})
      if (r.ok) {
        const d = await r.json()
        const item = d.results?.[0]
        if (item) {
          for (const u of [...(item.screenshotUrls || []), ...(item.ipadScreenshotUrls || [])]) {
            if (u.startsWith('https://')) candidates.push(u)
          }
        }
      }
    } catch { /* ignore */ }
  }

  const gh = github(app.source)
  if (gh && os === 'android') {
    for (const dir of [
      'fastlane/metadata/android/en-US/images/phoneScreenshots',
      'metadata/en-US/images/phoneScreenshots'
    ]) {
      try {
        const r = await request(`https://api.github.com/repos/${gh}/contents/${dir}`, {headers, signal: AbortSignal.timeout(8000)})
        if (r.ok) {
          const files = await r.json()
          if (Array.isArray(files)) {
            for (const f of files) {
              if (f.download_url && GOOD_IMG.test(f.name || '')) candidates.push(f.download_url)
            }
          }
        }
      } catch { /* ignore */ }
    }
  }

  try {
    const page = await request(app.website, {headers: {'User-Agent': UA, Accept: 'text/html'}, signal: AbortSignal.timeout(10000)})
    if (page.ok && page.headers.get('content-type')?.includes('text/html')) {
      const html = await page.text()
      candidates.push(...extractPreviewCandidates(html, page.url || app.website))
    }
  } catch { /* ignore */ }

  if (gh) {
    try {
      const rm = await request(`https://api.github.com/repos/${gh}/readme`, {
        headers: {...headers, Accept: 'application/vnd.github.html+json'},
        signal: AbortSignal.timeout(9000)
      })
      if (rm.ok) {
        const readmeHtml = await rm.text()
        candidates.push(...extractPreviewCandidates(readmeHtml, `https://raw.githubusercontent.com/${gh}/HEAD/`))
      }
    } catch { /* ignore */ }
  }

  const verified = []
  for (const url of [...new Set(candidates)]) {
    if (verified.length >= 5) break
    if (existing.includes(url) || await isValidPreviewImage(url, request)) {
      verified.push(url)
    }
  }
  return verified
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = new Set(process.argv.slice(2))
  if (args.has('--discover')) {
    for (const os of Object.keys(platforms)) {
      const file = `${os}/apps.json`
      const apps = JSON.parse(readFileSync(file, 'utf8'))
      let changed = 0
      for (const app of apps) {
        if (Array.isArray(app.previews) && app.previews.length >= 3 && !args.has('--force')) continue
        const found = await discoverPreviews(app, os)
        if (found.length > 1 || (found.length === 1 && !app.preview)) {
          delete app.preview
          app.previews = found
          changed++
          console.log(`${os}/${app.icon}: ${found.length} previews`)
        }
      }
      if (changed) {
        validate(apps, os)
        writeFileSync(file, JSON.stringify(apps, null, 2) + '\n')
      }
    }
  } else {
    const summary = Object.fromEntries(
      Object.entries(catalogs).map(([os, apps]) => [
        os,
        {
          total: apps.length,
          multi: apps.filter(a => previewsList(a).length > 1).length,
          single: apps.filter(a => previewsList(a).length === 1).length,
          none: apps.filter(a => previewsList(a).length === 0).length
        }
      ])
    )
    console.log(JSON.stringify(summary, null, 2))
  }
}
