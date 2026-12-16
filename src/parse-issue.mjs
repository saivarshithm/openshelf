import {pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'

const LABELS = {
  appAndPlatform: /^\*\*App and platform\*\*$/i,
  website: /^\*\*Official website\*\*$/i,
  sourceAndLicense: /^\*\*Source code and license\*\*$/i,
  download: /^\*\*Official installer, store listing or download page\*\*$/i,
  description: /^\*\*What does it help you do\?\*\*$/i
}

function detectPlatform(text) {
  const lower = text.toLowerCase()
  for (const os of ['windows', 'macos', 'android', 'ios']) {
    if (new RegExp(`\\b${os}\\b`, 'i').test(lower)) return os
  }
  return ''
}

function firstHttpsUrl(text) {
  return /https:\/\/[^\s)>\]]+/i.exec(text)?.[0] || ''
}

export function parseSuggestion(body) {
  const result = {}
  for (const line of body.split(/\r?\n/)) {
    const field = /^(App|Platform|Project|Description|Category|Source|Download|License|Logo):\s*(.*)$/i.exec(line.trim())
    if (!field) continue
    const key = field[1].toLowerCase()
    if (Object.hasOwn(result,key)) throw Error('Repeated field: '+key)
    result[key]=field[2].trim()
  }
  const project=result.project || ''
  const source=(result.source || (/^https:\/\/github\.com\//i.test(project)?project:'')).replace(/\/$/,'')
  return {name:result.app,platform:result.platform?.toLowerCase(),website:project||source,
    description:result.description,category:result.category,source,license:result.license,
    download:result.download,logo:result.logo}
}

export function parseIssueBody(body) {
  if (/^App:/im.test(body)) return parseSuggestion(body)
  const lines = String(body || '').split(/\r?\n/)
  const sections = {}
  let current = ''
  for (const line of lines) {
    const trimmed = line.trim()
    const matched = Object.entries(LABELS).find(([, re]) => re.test(trimmed))
    if (matched) {
      current = matched[0]
      sections[current] = []
      continue
    }
    if (current) sections[current].push(line)
  }

  const get = key => (sections[key] || []).join('\n').trim()
  const appLine = get('appAndPlatform')
  const sourceBlock = get('sourceAndLicense')
  const websiteLine = get('website')
  const downloadLine = get('download')
  const description = get('description').replace(/\s+/g, ' ').trim()

  const platform = detectPlatform(appLine)
  const name = appLine
    .replace(/\b(?:for\s+)?(windows|macos|android|ios)\b/gi, '')
    .replace(/[()\-–—:]+$/g, '')
    .trim()

  const source = firstHttpsUrl(sourceBlock)
  const spdxMatch = /\b(MIT|Apache-2\.0|GPL-2\.0|GPL-3\.0|AGPL-3\.0|LGPL-2\.1|BSD-2-Clause|BSD-3-Clause|MPL-2\.0|ISC|Unlicense)\b/i.exec(sourceBlock)
  const website = firstHttpsUrl(websiteLine)
  const download = firstHttpsUrl(downloadLine)

  return {
    platform,
    name,
    website,
    source,
    download: download || website,
    license: spdxMatch ? spdxMatch[1] : '',
    description
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2]
  if (!file) {
    console.error('Usage: node src/parse-issue.mjs <issue-body.md>')
    process.exit(1)
  }
  console.log(JSON.stringify(parseIssueBody(readFileSync(file, 'utf8')), null, 2))
}
