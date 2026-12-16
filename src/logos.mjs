import {readFileSync, writeFileSync, existsSync, readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {catalogs, github} from './catalog.mjs'

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const UA = 'OpenShelf-LogoTool/1.0 (+https://github.com/saivarshithm/openshelf)'
const MAX_LOGO_BYTES = 2 * 1024 * 1024

export function inspectPngBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null
  if (!buf.subarray(0, 8).equals(PNG_SIG)) return null
  if (buf.subarray(12, 16).toString('ascii') !== 'IHDR') return null
  const width = buf.readUInt32BE(16)
  const height = buf.readUInt32BE(20)
  if (!width || !height) return null
  const sha256 = createHash('sha256').update(buf).digest('hex')
  return {width, height, bytes: buf.length, sha256}
}

export function inspectPng(filePath) {
  if (!existsSync(filePath)) return null
  return inspectPngBuffer(readFileSync(filePath))
}

export function verifyAllLogos(data = catalogs, iconsDir = 'site/icons') {
  const used = new Map()
  const missing = []
  const invalid = []
  const lowRes = []
  for (const [os, apps] of Object.entries(data)) {
    for (const app of apps) {
      if (!used.has(app.icon)) used.set(app.icon, [])
      used.get(app.icon).push(os)
    }
  }
  const logos = []
  for (const [icon, platforms] of [...used.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const path = `${iconsDir}/${icon}.png`
    if (!existsSync(path)) {
      missing.push(icon)
      continue
    }
    const meta = inspectPng(path)
    if (!meta) {
      invalid.push(icon)
      continue
    }
    const isLowRes = meta.width < 48 || meta.height < 48
    if (isLowRes) lowRes.push({icon, width: meta.width, height: meta.height})
    logos.push({icon, path: `icons/${icon}.png`, platforms, ...meta, lowRes: isLowRes})
  }
  const orphans = existsSync(iconsDir)
    ? readdirSync(iconsDir)
        .filter(f => f.endsWith('.png'))
        .map(f => f.slice(0, -4))
        .filter(name => !used.has(name))
    : []
  return {logos, missing, invalid, lowRes, orphans}
}

export function extractPngLinks(html, baseUrl) {
  const candidates = []
  const linkTags = html.match(/<link\b[^>]*>/gi) || []
  for (const tag of linkTags) {
    const rel = /\brel=["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase() || ''
    if (!/\b(icon|apple-touch-icon)\b/.test(rel)) continue
    const href = /\bhref=["']([^"']+)["']/i.exec(tag)?.[1]
    if (!href) continue
    const sizes = /\bsizes=["'](\d+)x(\d+)["']/i.exec(tag)
    const size = sizes ? Number(sizes[1]) : (rel.includes('apple-touch-icon') ? 180 : 32)
    try {
      const url = new URL(href, baseUrl)
      if (url.protocol === 'https:' && /\.png($|\?)/i.test(url.href)) {
        candidates.push({url: url.href, score: size})
      }
    } catch { /* ignore malformed URL */ }
  }
  return candidates.sort((a, b) => b.score - a.score).map(c => c.url)
}

async function fetchPngCandidate(url, request) {
  try {
    const res = await request(url, {headers: {'User-Agent': UA, Accept: 'image/png,image/*;q=0.8'}, signal: AbortSignal.timeout(12000)})
    if (!res.ok) return null
    if (res.url && !res.url.startsWith('https://')) return null
    const len = Number(res.headers.get('content-length') || 0)
    if (len > MAX_LOGO_BYTES) return null
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length > MAX_LOGO_BYTES) return null
    const meta = inspectPngBuffer(buf)
    if (!meta) return null
    return {buf, meta, sourceUrl: url}
  } catch {
    return null
  }
}

export async function fetchLogo(app, destPath, request = fetch) {
  const candidates = []
  try {
    if (new URL(app.website).hostname !== 'github.com') {
      const page = await request(app.website, {headers: {'User-Agent': UA, Accept: 'text/html'}, signal: AbortSignal.timeout(10000)})
      if (page.ok && page.headers.get('content-type')?.includes('text/html')) {
        const html = await page.text()
        candidates.push(...extractPngLinks(html, page.url || app.website))
      }
    }
  } catch { /* fall through to repo/favicon candidates */ }

  const gh = app.source ? github(app.source) : null
  if (gh) {
    const owner = gh.split('/')[0]
    candidates.push(`https://github.com/${owner}.png?size=256`)
  }
  try {
    const host = new URL(app.website).hostname
    candidates.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`)
  } catch { /* ignore */ }

  let best = null
  for (const url of [...new Set(candidates)]) {
    const result = await fetchPngCandidate(url, request)
    if (!result) continue
    if (!best || result.meta.width > best.meta.width) best = result
    if (result.meta.width >= 128) break
  }
  if (!best) return null
  if (destPath) writeFileSync(destPath, best.buf)
  return {sourceUrl: best.sourceUrl, ...best.meta}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = new Set(process.argv.slice(2))
  const report = verifyAllLogos()
  if (args.has('--fetch')) {
    for (const [os, apps] of Object.entries(catalogs)) {
      for (const app of apps) {
        const dest = `site/icons/${app.icon}.png`
        if (existsSync(dest) && !args.has('--upgrade-small')) continue
        const current = inspectPng(dest)
        if (current && current.width >= 48 && current.height >= 48) continue
        const res = await fetchLogo(app, dest)
        console.log(res ? `Fetched ${os}/${app.icon}: ${res.width}x${res.height} from ${res.sourceUrl}` : `Failed ${os}/${app.icon}`)
      }
    }
  } else {
    console.log(JSON.stringify({
      total: report.logos.length,
      missing: report.missing,
      invalid: report.invalid,
      lowRes: report.lowRes,
      orphans: report.orphans
    }, null, 2))
    if (report.missing.length || report.invalid.length) process.exit(1)
  }
}
