import {readFileSync, existsSync} from 'node:fs'

export const platforms = {windows:'Windows', macos:'macOS', ios:'iOS', android:'Android'}
export const json = file => JSON.parse(readFileSync(file, 'utf8'))
export function previewsList(app) {
  const list = []
  if (Array.isArray(app.previews)) list.push(...app.previews)
  if (app.preview && !list.includes(app.preview)) list.unshift(app.preview)
  return list
}
export function validate(apps, os) {
  const seen = new Set()
  if (!Array.isArray(apps) || !apps.length) throw Error('Empty directory '+os)
  for (const app of apps) {
    if (app.preview && (!/^https:\/\//.test(app.preview) || !URL.canParse(app.preview) ||
      new URL(app.preview).username || new URL(app.preview).password)) throw Error('Invalid preview for '+app.name)
    if (app.previews !== undefined) {
      if (!Array.isArray(app.previews) || !app.previews.length) throw Error('Invalid previews array for '+app.name)
      const uniq = new Set()
      for (const p of app.previews) {
        if (typeof p !== 'string' || !/^https:\/\//.test(p) || !URL.canParse(p) ||
          new URL(p).username || new URL(p).password || uniq.has(p))
          throw Error('Invalid preview item for '+app.name)
        uniq.add(p)
      }
    }
    if (app.notes !== undefined && (typeof app.notes !== 'string' || !app.notes.trim() || /[<>|\r\n\[\]"]/.test(app.notes)))
      throw Error('Invalid notes for '+app.name)
    if (app.license !== undefined && (typeof app.license !== 'string' || !app.license.trim() || /[<>|\r\n\[\]"]/.test(app.license)))
      throw Error('Invalid license for '+app.name)
    for (const flag of ['openSource','free','paid']) {
      if (app[flag] !== undefined && typeof app[flag] !== 'boolean')
        throw Error('Invalid '+flag+' flag for '+app.name)
    }
    for (const key of ['name','description','category','label','icon','website','source','download']) {
      const value = app[key]
      if (typeof value !== 'string' || !value.trim() || /[<>|\r\n\[\]"]/.test(value))
        throw Error('Invalid '+key+' in '+os+': '+app.name)
    }
    for (const key of ['website','source','download']) {
      const url = new URL(app[key])
      if (url.protocol !== 'https:' || url.username || url.password || /[\s()\\]/.test(app[key]))
        throw Error('Invalid '+key+' link for '+app.name)
      if (key === 'download' && /^(www\.)?github\.com$/.test(url.hostname) &&
        (!app.download.startsWith(app.source+'/releases/download/') || !/\.(exe|zip|msi|msixbundle|apk|dmg|ipa|pkg|appimage)$/i.test(url.pathname)))
        throw Error('Expected a release file for '+app.name)
    }
    const host = new URL(app.download).hostname
    const store = {'apps.apple.com':'App Store','play.google.com':'Google Play'}[host]
    if ((store || ['Google Play','App Store'].includes(app.label)) && store !== app.label)
      throw Error('Store label mismatch for '+app.name)
    if (os === 'android' && app.label !== 'Google Play' && (app.label !== 'APK' || !new URL(app.download).pathname.endsWith('.apk')))
      throw Error('Expected Google Play or an APK for '+app.name)
    if (!/^[a-z0-9-]+$/.test(app.icon) || !existsSync('site/icons/'+app.icon+'.png'))
      throw Error('Missing logo for '+app.name)
    for (const key of ['name','icon','source','website']) {
      const id = key+':'+app[key].toLowerCase().replace(/\/$/,'')
      if (seen.has(id)) throw Error('Duplicate '+id+' in '+os)
      seen.add(id)
    }
  }
  return apps
}
export const catalogs = Object.fromEntries(Object.keys(platforms).map(os => [os, validate(json(os+'/apps.json'),os)]))
// Featured picks marked as OpenShelf favorites in the Windows catalog.
const picks = ['obs','sharex','zed','libreoffice','mpv','vscodium']
export const featured = os => os === 'windows'
  ? picks.map(id=>catalogs.windows.find(app=>app.icon===id)).filter(Boolean)
  : catalogs[os].slice(0,4)
export const favorite = (os,app) => os === 'windows' && picks.includes(app.icon)
export const isFile = app => !['App Store','Google Play','Get app'].includes(app.label)
export const github = source => /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)$/.exec(source)?.[1]
export const appStoreId = url => /^https:\/\/apps\.apple\.com\/.*\/id(\d+)/i.exec(url)?.[1] || null
export const gitlab = source => {
  const m = /^https:\/\/(gitlab\.com|invent\.kde\.org)\/(.+?)\/?$/.exec(source)
  return m ? {host: m[1], project: m[2]} : null
}
export function appTags(app) {
  const tags = []
  if (app.openSource !== false) tags.push({id: 'open-source', label: 'Open Source', icon: 'code'})
  if (app.free !== false) tags.push({id: 'free', label: 'Free', icon: 'tag-free'})
  if (app.paid) tags.push({id: 'paid', label: 'Paid', icon: 'tag-paid'})
  return tags
}
export const blockedDownload = (app, info) => info?.download === app.download &&
  (info.mismatch || [404,410].includes(info.http.download))
export function warnings(app, info) {
  if (!info || ['website','source','download'].some(key=>info[key] !== app[key])) return ['Not checked yet']
  const results = []
  if (info.archived) results.push('Archived repository')
  if (info.http.website === 403 && info.http.download === 403 && info.http.source === 200)
    return [...results, 'Publisher blocked automated checks (403)']
  for (const [key, label] of [['website','Website'],['download','Download'],['source','Source']]) {
    if (key === 'download' && app.download === app.website) continue
    const code = info.http[key]
    if (code >= 200 && code < 300) continue
    results.push(label + (code === 404 || code === 410 ? ' missing' : code === 403 ? ' blocked automated checks' : ' unverified') + (code ? ' ('+code+')' : ''))
  }
  if (info.mismatch) results.push('Expected a file, received a web page')
  return results
}
