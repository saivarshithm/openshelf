import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {github, gitlab, platforms, validate} from './catalog.mjs'
import {fetchLogo} from './logos.mjs'
import {discoverPreviews} from './previews.mjs'
import {parseIssueBody} from './parse-issue.mjs'

const UA = 'OpenShelf-AppAdder/1.0 (+https://github.com/saivarshithm/openshelf)'

export function slugifyIcon(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function inferLabel(downloadUrl) {
  const url = new URL(downloadUrl)
  if (url.hostname === 'apps.apple.com') return 'App Store'
  if (url.hostname === 'play.google.com') return 'Google Play'
  const path = url.pathname.toLowerCase()
  if (path.endsWith('.msixbundle')) return 'MSIX bundle'
  if (path.endsWith('.msi')) return /x64|x86_64|win64/i.test(path) ? 'MSI · x64' : 'MSI'
  if (path.endsWith('.exe')) return /x64|x86_64|win64/i.test(path) ? 'EXE · x64' : 'EXE'
  if (path.endsWith('.dmg')) return 'DMG'
  if (path.endsWith('.pkg')) return 'PKG'
  if (path.endsWith('.apk')) return 'APK'
  if (path.endsWith('.ipa')) return 'IPA'
  if (path.endsWith('.zip')) return 'ZIP'
  return 'Get app'
}

export function pickReleaseAsset(assets, os) {
  if (!Array.isArray(assets) || !assets.length) return null
  const patterns = {
    windows: [
      /\.(msi|exe|msixbundle)$/i,
      /(win64|x86_64|x64|amd64|setup|installer)/i
    ],
    macos: [
      /\.(dmg|pkg|zip)$/i,
      /(universal|arm64|mac|osx|darwin)/i
    ],
    android: [/\.apk$/i, /(universal|arm64|foss|release)/i],
    ios: [/\.ipa$/i, /.*/]
  }[os]
  if (!patterns) return null
  const [extRe, archRe] = patterns
  const filtered = assets.filter(a => {
    const n = (a.name || '').toLowerCase()
    if (!extRe.test(n)) return false
    if (/(sha256|sha512|\.sig$|\.asc$|\.blockmap$|symbols|debug)/i.test(n)) return false
    if (os === 'windows' && /(arm64|linux|mac|darwin|ubuntu)/i.test(n)) return false
    if (os === 'macos' && /(win32|win64|windows|win[_-]|linux|ubuntu|appimage|\.exe$|\.msi$|\.apk$)/i.test(n)) return false
    return true
  })
  if (!filtered.length) return null
  filtered.sort((a, b) => Number(archRe.test(b.name || '')) - Number(archRe.test(a.name || '')))
  return filtered[0]
}

export async function enrichFromSource(input, request = fetch) {
  const item = {...input}
  const gh = item.source ? github(item.source) : null
  const gl = item.source ? gitlab(item.source) : null
  const headers = process.env.GITHUB_TOKEN ? {Authorization: 'Bearer ' + process.env.GITHUB_TOKEN, 'User-Agent': UA} : {'User-Agent': UA}

  if (gh) {
    const repoRes = await request('https://api.github.com/repos/' + gh, {headers, signal: AbortSignal.timeout(10000)})
    if (repoRes.ok) {
      const repo = await repoRes.json()
      if (!item.name && repo.name) item.name = repo.name
      if (!item.description && repo.description) item.description = repo.description
      if (!item.website && repo.homepage && repo.homepage.startsWith('https://')) item.website = repo.homepage
      const spdx = repo.license?.spdx_id
      if (!item.license && spdx && spdx !== 'NOASSERTION') item.license = spdx
    }
    if (!item.download && item.platform) {
      const relRes = await request('https://api.github.com/repos/' + gh + '/releases/latest', {headers, signal: AbortSignal.timeout(10000)})
      if (relRes.ok) {
        const rel = await relRes.json()
        const asset = pickReleaseAsset(rel.assets, item.platform)
        if (asset?.browser_download_url) {
          item.download = asset.browser_download_url
          if (!item.version && rel.tag_name) item.version = String(rel.tag_name).replace(/^v/i, '')
        }
      }
    }
  } else if (gl) {
    const apiBase = `https://${gl.host}/api/v4/projects/${encodeURIComponent(gl.project)}`
    const glRes = await request(apiBase + '?license=true', {headers: {'User-Agent': UA}, signal: AbortSignal.timeout(10000)})
    if (glRes.ok) {
      const repo = await glRes.json()
      if (!item.name && repo.name) item.name = repo.name
      if (!item.description && repo.description) item.description = repo.description
      if (!item.license && repo.license?.key) item.license = String(repo.license.key).toUpperCase()
    }
  }

  if (!item.website) item.website = item.source
  if (!item.download) item.download = item.website
  if (!item.icon && item.name) item.icon = slugifyIcon(item.name)
  if (!item.label && item.download) item.label = inferLabel(item.download)
  return item
}

export async function addApp(rawInput, opts = {}) {
  const request = opts.request || fetch
  const dryRun = Boolean(opts.dryRun)
  const os = rawInput.platform
  if (!platforms[os]) throw Error('Invalid or missing platform: ' + os)

  const enriched = await enrichFromSource(rawInput, request)
  const entry = {
    icon: enriched.icon,
    name: enriched.name,
    category: enriched.category || 'Utilities',
    description: enriched.description,
    website: enriched.website,
    source: enriched.source,
    download: enriched.download,
    label: enriched.label
  }
  if (enriched.license) entry.license = enriched.license
  if (enriched.version) entry.version = enriched.version
  if (Array.isArray(enriched.previews) && enriched.previews.length) entry.previews = enriched.previews
  else if (enriched.preview) entry.previews = [enriched.preview]
  if (enriched.paid) entry.paid = true
  if (enriched.free === false) entry.free = false

  if (!entry.previews && !dryRun) {
    const discovered = await discoverPreviews(entry, os, request)
    if (discovered.length) entry.previews = discovered
  }

  const iconPath = `site/icons/${entry.icon}.png`
  let logoResult = null
  if (!existsSync(iconPath) && !dryRun) {
    logoResult = await fetchLogo(entry, iconPath, request)
    if (!logoResult) throw Error('Could not fetch a valid PNG logo for ' + entry.name)
  }

  const catalogPath = `${os}/apps.json`
  const current = JSON.parse(readFileSync(catalogPath, 'utf8'))
  const updated = [...current, entry]
  if (!dryRun) {
    validate(updated, os)
    writeFileSync(catalogPath, JSON.stringify(updated, null, 2) + '\n')
  }
  return {os, entry, logoResult}
}

function parseCliArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (!token.startsWith('--')) continue
    const key = token.slice(2)
    const next = argv[i + 1]
    if (!next || next.startsWith('--')) {
      args[key] = true
    } else {
      args[key] = next
      i++
    }
  }
  return args
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseCliArgs(process.argv.slice(2))
  let items = []
  if (args.file) {
    const parsed = JSON.parse(readFileSync(args.file, 'utf8'))
    items = Array.isArray(parsed) ? parsed : [parsed]
  } else if (args['issue-file']) {
    const parsed = parseIssueBody(readFileSync(args['issue-file'], 'utf8'))
    if (args.category) parsed.category = args.category
    if (args.icon) parsed.icon = args.icon
    if (args.label) parsed.label = args.label
    items = [parsed]
  } else {
    items = [{
      platform: args.platform,
      name: args.name,
      category: args.category,
      description: args.description,
      website: args.website,
      source: args.source,
      download: args.download,
      label: args.label,
      icon: args.icon,
      license: args.license,
      version: args.version,
      preview: args.preview,
      paid: Boolean(args.paid),
      free: args.free === 'false' ? false : undefined
    }]
  }

  for (const item of items) {
    const result = await addApp(item, {dryRun: Boolean(args['dry-run'])})
    console.log(JSON.stringify(result, null, 2))
  }
  if (!args['dry-run'] && !args['skip-build']) {
    execFileSync(process.execPath, ['src/build.mjs'], {stdio: 'inherit'})
  }
}
