import {mkdirSync, writeFileSync} from 'node:fs'
import {appTags, catalogs, alphabetical, github, gitlab, platforms, previewsList, warnings} from './catalog.mjs'
import {verifyAllLogos} from './logos.mjs'

const SITE_URL = 'https://saivarshithm.dev/openshelf/'

function writeJson(path, data) {
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n')
}

function mergedPreviews(app, snap) {
  return [...new Set([...previewsList(app), ...(Array.isArray(snap?.storeScreenshots) ? snap.storeScreenshots : [])])]
}

export function buildApiData(snapshot, iconsDir = 'site/icons') {
  const logoReport = verifyAllLogos(catalogs, iconsDir)
  const logoMap = new Map(logoReport.logos.map(l => [l.icon, l]))
  const platformSummary = {}
  const categoriesMap = new Map()
  const allApps = []
  const byPlatform = {}
  const byApp = {}
  const updates = {outdated: [], broken: [], blocked: [], unchecked: []}

  for (const [os, label] of Object.entries(platforms)) {
    const apps = alphabetical(os)
    const catCounts = new Map()
    const platformApps = []

    for (const app of apps) {
      const key = `${os}/${app.icon}`
      const snap = snapshot.apps[key]?.source === app.source ? snapshot.apps[key] : null
      const logo = logoMap.get(app.icon)
      const issues = warnings(app, snapshot.apps[key])
      const tags = appTags(app).map(t => t.label)
      const hostType = github(app.source) ? 'github' : gitlab(app.source) ? 'gitlab' : 'other'

      catCounts.set(app.category, (catCounts.get(app.category) || 0) + 1)
      if (!categoriesMap.has(app.category)) categoriesMap.set(app.category, {category: app.category, count: 0, platforms: {}})
      const catEntry = categoriesMap.get(app.category)
      catEntry.count += 1
      catEntry.platforms[os] = (catEntry.platforms[os] || 0) + 1

      const previews = mergedPreviews(app, snap)
      const assets = Array.isArray(snap?.latestAssets) ? snap.latestAssets : []
      const entry = {
        id: key,
        platform: os,
        icon: app.icon,
        name: app.name,
        category: app.category,
        description: app.description,
        notes: app.notes || null,
        website: app.website,
        source: app.source,
        download: app.download,
        label: app.label,
        version: app.version || null,
        license: snap?.license || app.license || null,
        tags,
        logoUrl: `icons/${app.icon}.png`,
        logo: logo ? {width: logo.width, height: logo.height, bytes: logo.bytes, sha256: logo.sha256} : null,
        preview: previews[0] || null,
        previews,
        profileUrl: `${os}/${app.icon}.html`,
        apiUrl: `api/v1/apps/${os}/${app.icon}.json`,
        repository: {
          host: hostType,
          stars: Number.isSafeInteger(snap?.stars) ? snap.stars : null,
          forks: Number.isSafeInteger(snap?.forks) ? snap.forks : null,
          openIssues: Number.isSafeInteger(snap?.openIssues) ? snap.openIssues : null,
          language: snap?.language || null,
          defaultBranch: snap?.defaultBranch || null,
          created: snap?.created || null,
          pushed: snap?.pushed || null,
          topics: Array.isArray(snap?.topics) ? snap.topics : [],
          archived: Boolean(snap?.archived)
        },
        store: snap?.storeRating != null ? {
          rating: snap.storeRating,
          ratingCount: Number.isSafeInteger(snap?.storeRatingCount) ? snap.storeRatingCount : 0
        } : null,
        release: {
          currentVersion: app.version || null,
          latestTag: snap?.latestTag || null,
          latestName: snap?.latestName || null,
          latestDate: snap?.latestDate || null,
          assetCount: assets.length,
          updateAvailable: Boolean(snap?.newRelease)
        },
        status: {
          http: snap?.http || {},
          mismatch: Boolean(snap?.mismatch),
          stale: snap?.stale || null,
          warnings: issues
        }
      }

      const related = apps
        .filter(a => a !== app)
        .sort((a, b) => Number(b.category === app.category) - Number(a.category === app.category))
        .slice(0, 3)
        .map(a => ({id: `${os}/${a.icon}`, name: a.name, category: a.category, profileUrl: `${os}/${a.icon}.html`, apiUrl: `api/v1/apps/${os}/${a.icon}.json`}))
      const alsoOn = Object.entries(catalogs)
        .filter(([otherOs, list]) => otherOs !== os && list.some(a => a.icon === app.icon || a.source === app.source))
        .map(([otherOs]) => ({platform: otherOs, label: platforms[otherOs], profileUrl: `${otherOs}/${app.icon}.html`, apiUrl: `api/v1/apps/${otherOs}/${app.icon}.json`}))

      byApp[key] = {
        schemaVersion: 1,
        checkedAt: snapshot.checkedAt,
        ...entry,
        release: {
          ...entry.release,
          notes: snap?.latestNotes || null,
          assets
        },
        related,
        alsoOn
      }

      platformApps.push(entry)
      allApps.push(entry)

      if (entry.release.updateAvailable) {
        updates.outdated.push({
          id: key,
          name: app.name,
          platform: os,
          currentVersion: entry.release.currentVersion,
          latestTag: entry.release.latestTag,
          latestDate: entry.release.latestDate,
          download: app.download
        })
      }
      if (!snap || issues.includes('Not checked yet')) {
        updates.unchecked.push({id: key, name: app.name, platform: os})
      } else if (entry.repository.archived || entry.status.mismatch || [404, 410, 0].some(c => Object.values(entry.status.http).includes(c))) {
        updates.broken.push({id: key, name: app.name, platform: os, warnings: issues, http: entry.status.http})
      } else if (issues.some(w => w.includes('403'))) {
        updates.blocked.push({id: key, name: app.name, platform: os, warnings: issues, http: entry.status.http})
      }
    }

    const categories = [...catCounts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, count]) => ({name, count}))
    platformSummary[os] = {label, count: platformApps.length, url: `${os}/index.html`, apiUrl: `api/v1/${os}.json`}
    byPlatform[os] = {
      schemaVersion: 1,
      platform: os,
      label,
      checkedAt: snapshot.checkedAt,
      count: platformApps.length,
      categories,
      apps: platformApps
    }
  }

  const catalog = {
    schemaVersion: 1,
    project: 'OpenShelf',
    url: SITE_URL,
    checkedAt: snapshot.checkedAt,
    totalApps: allApps.length,
    platforms: platformSummary,
    apps: allApps
  }

  const categories = {
    schemaVersion: 1,
    checkedAt: snapshot.checkedAt,
    categories: [...categoriesMap.values()].sort((a, b) => a.category.localeCompare(b.category))
  }

  const updatesFeed = {
    schemaVersion: 1,
    checkedAt: snapshot.checkedAt,
    counts: {
      outdated: updates.outdated.length,
      broken: updates.broken.length,
      blocked: updates.blocked.length,
      unchecked: updates.unchecked.length
    },
    ...updates
  }

  const logosFeed = {
    schemaVersion: 1,
    checkedAt: snapshot.checkedAt,
    totalLogos: logoReport.logos.length,
    missing: logoReport.missing,
    invalid: logoReport.invalid,
    lowResCount: logoReport.lowRes.length,
    orphans: logoReport.orphans,
    logos: logoReport.logos
  }

  const index = {
    schemaVersion: 1,
    project: 'OpenShelf',
    url: SITE_URL,
    checkedAt: snapshot.checkedAt,
    endpoints: {
      catalog: 'api/v1/catalog.json',
      categories: 'api/v1/categories.json',
      updates: 'api/v1/updates.json',
      trending: 'api/v1/trending.json',
      activity: 'api/v1/activity.json',
      logos: 'api/v1/logos.json',
      appPattern: 'api/v1/apps/{platform}/{icon}.json',
      platforms: Object.fromEntries(Object.keys(platforms).map(os => [os, `api/v1/${os}.json`]))
    }
  }

  return {index, catalog, categories, updatesFeed, logosFeed, byPlatform, byApp}
}

export function writeApiFiles(outDir, snapshot, iconsDir = 'site/icons') {
  const v1 = `${outDir}api/v1/`
  mkdirSync(v1, {recursive: true})
  const data = buildApiData(snapshot, iconsDir)
  writeJson(`${outDir}api/index.json`, data.index)
  writeJson(`${v1}catalog.json`, data.catalog)
  writeJson(`${v1}categories.json`, data.categories)
  writeJson(`${v1}updates.json`, data.updatesFeed)
  writeJson(`${v1}logos.json`, data.logosFeed)
  for (const [os, payload] of Object.entries(data.byPlatform)) {
    writeJson(`${v1}${os}.json`, payload)
  }
  for (const os of Object.keys(platforms)) {
    mkdirSync(`${v1}apps/${os}`, {recursive: true})
  }
  for (const [key, payload] of Object.entries(data.byApp)) {
    writeJson(`${v1}apps/${key}.json`, payload)
  }
  return data
}
